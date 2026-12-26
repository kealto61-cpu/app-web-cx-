import {createHash,randomUUID} from 'node:crypto';
import {isProgramDay} from './programming-workspace.ts';

export const BASKET_CONFIGURATION='CANASTAS_CONFIGURAR';
export const basketGroups=['Medicamentos y soluciones','Insumos médico-quirúrgicos','Instrumental y elementos especiales','Suturas','Hojas de bisturí'];
export const basketSchema=`
create table if not exists qx_basket_catalog(id uuid primary key,name text not null,specialty text not null,version int not null,active boolean not null default false,items jsonb not null default '[]',updated_at timestamptz not null default now());
alter table qx_basket_catalog add column if not exists cups jsonb not null default '[]'::jsonb;
create unique index if not exists qx_basket_unique_name on qx_basket_catalog(lower(name),lower(specialty));
create table if not exists qx_basket_case(case_id text primary key,basket_id uuid not null references qx_basket_catalog(id),basket_version int not null,revision int not null,items_extra jsonb not null default '[]');
alter table qx_basket_case add column if not exists principal_cups text not null default '';
create table if not exists qx_basket_sent(id uuid primary key,case_id text not null,day text not null,fingerprint text not null,surgical_key text not null,payload jsonb not null,sent_at timestamptz not null default now(),sender text not null,superseded boolean not null default false);
create unique index if not exists qx_basket_sent_current on qx_basket_sent(case_id) where not superseded;
create index if not exists qx_basket_sent_day on qx_basket_sent(day,sent_at desc);
create table if not exists qx_basket_print_settings(key int primary key,meta jsonb not null);
`;
const clean=(raw:unknown,n=180)=>typeof raw==='string'?raw.replace(/[\p{Cc}\p{Cf}]/gu,'').trim().slice(0,n):'';
const uuid=(x:unknown):x is string=>typeof x==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(x);
const normalizeCups=(x:unknown)=>{const v=clean(x,32).toUpperCase().replace(/[ .-]+/g,'');return /^[A-Z0-9]{2,32}$/.test(v)?v:'';};
function procedures(c:any){const list=[{cups:c?.cups,procedure:c?.procedimiento},...(Array.isArray(c?.procedimientosAdicionales)?c.procedimientosAdicionales.map(r=>({cups:r?.cups,procedure:r?.procedimiento})):[])];return [...new Map(list.map(r=>[normalizeCups(r.cups),clean(r.procedure,220)] as [string,string]).filter(([code])=>code)).entries()].map(([cups,procedure])=>({cups,procedure}));}
const fingerprint=(x:unknown)=>createHash('sha256').update(JSON.stringify(x)).digest('hex');
const same=(a:unknown,b:unknown)=>clean(a,300)===clean(b,300);
const usable=(c:any)=>!!c&&isProgramDay(c.fecha)&&/^([01]\d|2[0-3]):[0-5]\d$/.test(c.hora||'')&&!!clean(c.qno,70)&&!['CANCELADO','PENDIENTE PROGRAMACIÓN','ALTA','HOSPITALIZACIÓN'].includes(c.estado);
type Item={group:string;name:string;presentation:string;unit:string;quantity:number};
function items(raw:any,limit:number):Item[]|null{
 if(!Array.isArray(raw)||raw.length>limit)return null;
 const result=[],keys=new Set();
 for(const r of raw){
  const group=clean(r?.group,80),name=clean(r?.name,170),presentation=clean(r?.presentation,100),unit=clean(r?.unit,135),quantity=r?.quantity;
  const key=[group,name,presentation,unit].join('|').toLocaleLowerCase('es').normalize('NFKC');
  if(!basketGroups.includes(group)||!name||!unit||typeof quantity!=='number'||!Number.isFinite(quantity)||quantity<=0||quantity>100000||keys.has(key))return null;
  keys.add(key);result.push({group,name,presentation,unit,quantity});
 }
 return result;
}
async function getPublication(db:any,day:string){return (await db.unsafe('select revision,snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]))[0]??null;}
function routing(c:any,p:any,publication:any){
 if(!usable(c)||!p||!publication||!same(p.hora,c.hora)||!same(p.qno,c.qno)||!same(p.procedimiento,c.procedimiento)||!same(p.paciente,c.paciente)||p.estado==='CANCELADO')return null;
 const doc=clean(publication.snapshot?.approvedDocuments?.[p.id]??p.documento,70);
 if(!doc||!same(doc,c.documento)||!clean(p.especialista,160))return null;
 if(JSON.stringify(procedures(c))!==JSON.stringify(procedures(p)))return null;
 const snapshotKey=clean(publication.snapshot?.schedulingKeys?.[p.id],150),key=clean(c.schedulingKey,150);
 if(snapshotKey!==key)return null;
 // The publication already resolves the scheduled surgeon. Never fall back to the person ordering.
 return {day:c.fecha,hour:c.hora,room:c.qno,name:c.paciente,document:doc,procedure:c.procedimiento,surgeon:clean(p.especialista,160),schedulingKey:key,cups:procedures(c)};
}
export async function handleSurgicalBaskets(req:Request,url:URL,d:any){
 const {sql,s,permissions,hasPermission,json,body,audit,mapCase,site}=d;
 const can=(k:string)=>hasPermission(permissions,k),manage=can(BASKET_CONFIGURATION),program=can('PROGRAMACION_EDITAR'),pharmacy=s.role==='FARMACIA'&&can('FARMACIA_GESTIONAR');
 const err=(error:string,status=400)=>json({error},status);
 const path=url.pathname.split('/').at(-1),method=req.method;
 if(!site?.id)return err('Selecciona una sede autorizada.',403);
 if(!['GET','POST'].includes(method))return err('Método no permitido.',405);
 const payload=method==='POST'?await body(req):null;
 const settings=async(db:any)=>(await db.unsafe('select meta from qx_basket_print_settings where key=1'))[0]?.meta??{code:'',version:'',publishedDate:''};
 if(path==='catalog'){
  if(method==='GET'&&(manage||program)){
   const rows=await sql.unsafe('select id::text,name,specialty,version,active,items,cups from qx_basket_catalog where ($1 or active) order by specialty,name limit 300',[manage]);
   return json({rows,groups:basketGroups,format:manage?await settings(sql):null});
  }
  if(method==='POST'&&manage){
   if(Object.hasOwn(payload||{},'batch')){
    if(payload.site!==site.id)return err('Cambió la sede. Carga la plantilla de nuevo.',409);
    const batch=payload.batch;
    if(!Array.isArray(batch)||!batch.length||batch.length>50)return err('Admite entre 1 y 50 canastas por carga.');
    const prepared=[],names=new Set<string>();let count=0;
    for(const [index,b] of batch.entries()){
     const name=clean(b?.name,130),specialty=clean(b?.specialty,80);
     const key=JSON.stringify([name,specialty]).normalize('NFKC').toLowerCase();
     const supplies=items(b?.items,300);
     if(!name||!specialty||name!==b.name||specialty!==b.specialty||names.has(key)||
        !supplies?.length||
        !Number.isSafeInteger(b.expectedVersion)||(b.id!==undefined?(!uuid(b.id)||b.expectedVersion<1):b.expectedVersion!==0))
      return err('Revisa el nombre, los insumos y las cantidades de la canasta '+(index+1)+'.');
     if(supplies.some((i,n)=>i.name!==b.items[n].name||i.unit!==b.items[n].unit||i.presentation!==b.items[n].presentation))
      return err('Hay campos de insumos inválidos en la canasta '+(index+1)+'.');
     count+=supplies.length;
     if(count>5000)return err('Divide la carga en archivos de hasta 5.000 insumos.');
     names.add(key);prepared.push({id:b.id,version:b.expectedVersion,name,specialty,supplies});
    }
    // The request already runs inside the site's transaction. Validate every
    // revision before the first write. Database errors roll back the full batch.
    const imported=await sql.begin(async(tx:any)=>{
     await tx.unsafe('lock table qx_basket_catalog in share row exclusive mode');
     for(const b of prepared){
      const [old]=await tx.unsafe('select id::text,version,items from qx_basket_catalog where lower(name)=lower($1) and lower(specialty)=lower($2)',[b.name,b.specialty]);
      if(old?old.id!==b.id||old.version!==b.version:b.id!==undefined)return false;
      const signature=(i:Item)=>JSON.stringify([i.group,i.name,i.presentation,i.unit]).normalize('NFKC').toLocaleLowerCase('es');
      const keep=new Set(b.supplies.map(signature));
      if(old?.items.some((i:Item)=>!keep.has(signature(i))))return false;
     }
     for(const b of prepared){
      const args=[b.id||randomUUID(),JSON.stringify(b.supplies)];
      if(b.id)await tx.unsafe('update qx_basket_catalog set items=$2::jsonb,version=version+1,updated_at=now() where id=$1::uuid',args);
      else await tx.unsafe('insert into qx_basket_catalog(id,items,name,specialty,active,version) values($1::uuid,$2::jsonb,$3,$4,false,1)',[...args,b.name,b.specialty]);
      await audit(s,'IMPORTAR CANASTA','CANASTAS',args[0],'Versión '+(b.version+1)+' · '+b.supplies.length+' insumos');
     }
     return true;
    });
    if(!imported)return err('El catálogo cambió o hay datos incompatibles. Actualiza la pantalla y vuelve a cargar el archivo. No se guardaron cambios.',409);
    return json({ok:true,total:prepared.length});
   }
   const {id,expectedVersion,active}=payload||{},name=clean(payload?.name,130),specialty=clean(payload?.specialty,80),rows=items(payload?.items,300),rawCups=payload?.cups??[],cups=Array.isArray(rawCups)?[...new Set(rawCups.map(normalizeCups))]:[];
   if(id&&!uuid(id)||!name||!specialty||!rows||!Array.isArray(rawCups)||rawCups.length>250||cups.includes('')||(active===true&&!rows.length)||!Number.isInteger(expectedVersion)||expectedVersion<0)return err('Revisa nombre, especialidad y cantidades. Para activar una canasta debe tener insumos validados.');
   const existing=(await sql.unsafe('select id::text from qx_basket_catalog where lower(name)=lower($1) and lower(specialty)=lower($2)',[name,specialty]))[0];
   if(existing&&existing.id!==id)return err('Ya existe una canasta con ese nombre y especialidad.',409);
   let out;
   if(id)out=await sql.unsafe('update qx_basket_catalog set name=$2,specialty=$3,items=$4::jsonb,active=$5,cups=$7::jsonb,version=version+1,updated_at=now() where id=$1::uuid and version=$6 returning id::text,version',[id,name,specialty,JSON.stringify(rows),active===true,expectedVersion,JSON.stringify(cups)]);
   else if(expectedVersion===0)out=await sql.unsafe('insert into qx_basket_catalog(id,name,specialty,items,active,version,cups) values($1::uuid,$2,$3,$4::jsonb,$5,1,$6::jsonb) on conflict do nothing returning id::text,version',[randomUUID(),name,specialty,JSON.stringify(rows),active===true,JSON.stringify(cups)]);
   if(!out?.length)return err('La canasta cambió. Ábrela de nuevo.',409);
   await audit(s,'GUARDAR CATÁLOGO DE CANASTAS','CANASTAS',out[0].id,'Versión '+out[0].version);
   return json({ok:true,...out[0]});
  }
  return err('No puedes gestionar el catálogo.',403);
 }
 if(path==='format'&&method==='POST'){
  if(!manage)return err('No puedes configurar la hoja de gasto.',403);
  const code=clean(payload?.code,55),version=clean(payload?.version,25),publishedDate=clean(payload?.publishedDate,10);
  if(publishedDate&&!isProgramDay(publishedDate))return err('Fecha de publicación inválida.');
  await sql.unsafe('insert into qx_basket_print_settings(key,meta) values(1,$1::jsonb) on conflict(key) do update set meta=excluded.meta',[JSON.stringify({code,version,publishedDate})]);
  await audit(s,'CONFIGURAR HOJA DE GASTO','CANASTAS','','');
  return json({ok:true});
 }
 if(path==='case'){
  if(!program)return err('Solo Programación puede asignar canastas.',403);
  const id=clean(method==='GET'?url.searchParams.get('id'):payload?.id,128);
  const [record]=await sql.unsafe('select payload from qx_cases where case_id=$1',[id]);
  if(!record)return err('No existe el caso en esta sede.',404);
  const c=mapCase(record.payload);if(!usable(c))return err('La canasta se asigna a un caso programado y vigente.',409);
  const [assigned]=await sql.unsafe('select case_id as id,basket_id::text as basket,basket_version as version,revision,items_extra as extra,principal_cups as "principalCups" from qx_basket_case where case_id=$1',[id]);
  const options=procedures(c);
  if(method==='GET')return json({assignment:assigned??null,procedures:options});
  const {basket,version,expectedRevision}=payload||{},rows=items(payload?.extra,100);
  if(!uuid(basket)||!Number.isInteger(version)||!Number.isInteger(expectedRevision)||!rows)return err('Selecciona la canasta y valida la cantidad de cada insumo adicional.');
  const supplied=normalizeCups(payload?.principalCups),principal=supplied||(options.length===1?options[0].cups:'');
  if((options.length>1&&!supplied)||(principal&&!options.some(x=>x.cups===principal))||(!principal&&options.length))return err('Selecciona el CUPS principal de la cirugía.');
  const [active]=await sql.unsafe('select version,active,items from qx_basket_catalog where id=$1::uuid',[basket]);
  if(!active?.active||active.version!==version||!active.items?.length||(assigned?.revision??0)!==expectedRevision)return err('La canasta o el caso cambió. Carga la versión vigente.',409);
  if(assigned)await sql.unsafe('update qx_basket_case set basket_id=$2::uuid,basket_version=$3,revision=revision+1,items_extra=$4::jsonb,principal_cups=$5 where case_id=$1',[id,basket,version,JSON.stringify(rows),principal]);
  else await sql.unsafe('insert into qx_basket_case(case_id,basket_id,basket_version,revision,items_extra,principal_cups) values($1,$2::uuid,$3,1,$4::jsonb,$5)',[id,basket,version,JSON.stringify(rows),principal]);
  await audit(s,'ASIGNAR CANASTA','PROGRAMACIÓN',id,'Versión '+version);
  return json({ok:true});
 }
 if(path==='send'&&method==='POST'){
  if(!program)return err('Solo Programación puede enviar canastas.',403);
  const day=clean(payload?.day,10);
  if(!isProgramDay(day))return err('Selecciona una fecha de cirugía.');
  const publication=await getPublication(sql,day);
  if(!publication)return err('Publica primero el programa de esta sede y fecha.',409);
  const rows=await sql.unsafe(`select c.case_id,c.payload,a.basket_version,a.items_extra,a.principal_cups,b.name,b.specialty,b.version,b.items,b.active
   from qx_cases c join qx_basket_case a on a.case_id=c.case_id join qx_basket_catalog b on b.id=a.basket_id
   where c.surgery_date=$1 order by c.surgery_time,c.case_id limit 251`,[day]);
  if(rows.length>250)return err('La fecha supera el límite de 250 casos por envío.');
  const published=new Map((Array.isArray(publication.snapshot?.rows)?publication.snapshot.rows:[]).map((p:any)=>[p.id,p]));
  const format=await settings(sql),result={sent:0,already:0,skipped:0};
  for(const r of rows){
   const route=routing(mapCase(r.payload),published.get(r.case_id),publication);
   const picked=route?.cups.find(c=>c.cups===r.principal_cups);
   if(!route||(route.cups.length&&!picked)||!r.active||r.basket_version!==r.version||!r.items?.length){result.skipped++;continue;}
   const sheet={...route,principalCups:picked?.cups||'',principalProcedure:picked?.procedure||route.procedure,basket:r.name,basketSpecialty:r.specialty,basketVersion:r.version,items:r.items,extras:r.items_extra||[],format,site:site.name,programRevision:publication.revision};
   const {programRevision:_rev,...stable}=sheet,key=fingerprint(stable);
   const [existing]=await sql.unsafe('select fingerprint from qx_basket_sent where case_id=$1 and not superseded',[r.case_id]);
   if(existing?.fingerprint===key){result.already++;continue;}
   if(existing)await sql.unsafe('update qx_basket_sent set superseded=true where case_id=$1 and not superseded',[r.case_id]);
   await sql.unsafe('insert into qx_basket_sent(id,case_id,day,fingerprint,surgical_key,payload,sender) values($1::uuid,$2,$3,$4,$5,$6::jsonb,$7)',[randomUUID(),r.case_id,day,key,fingerprint(route),JSON.stringify(sheet),s.uid]);
   result.sent++;
  }
  if(result.sent)await audit(s,'ENVIAR CANASTAS','FARMACIA','',day+' · '+result.sent);
  return json(result);
 }
 if(['inbox','sheet'].includes(path)&&method==='GET'){
  if(!pharmacy)return err('Las canastas enviadas son exclusivas de Farmacia.',403);
  if(path==='sheet'){
   const id=url.searchParams.get('id');if(!uuid(id))return err('Hoja no disponible.',404);
   const [sent]=await sql.unsafe('select id::text,case_id,day,surgical_key,payload,superseded from qx_basket_sent where id=$1::uuid',[id]);
   if(!sent)return err('Hoja no disponible.',404);
   const publication=await getPublication(sql,sent.day),row=publication?.snapshot?.rows?.find((r:any)=>r.id===sent.case_id);
   const [current]=await sql.unsafe('select payload from qx_cases where case_id=$1',[sent.case_id]);
   const route=current?routing(mapCase(current.payload),row,publication):null;
   if(sent.superseded||!route||fingerprint(route)!==sent.surgical_key)return err('El caso cambió. Usa la hoja vigente después de que Programación reenvíe la canasta.',409);
   await audit(s,'CONSULTAR HOJA DE GASTO','FARMACIA',sent.case_id,sent.id);
   return json({sheet:{id:sent.id,...sent.payload}});
  }
  const day=url.searchParams.get('day')||'';if(!isProgramDay(day))return err('Selecciona una fecha válida.');
  const rows=await sql.unsafe(`select id::text,case_id as "caseId",payload->>'hour' as hour,payload->>'room' as room,payload->>'procedure' as procedure,
   payload->>'basket' as basket,payload->>'basketVersion' as version from qx_basket_sent where day=$1 and not superseded order by hour,id limit 250`,[day]);
  return json({rows});
 }
 return err('Ruta no disponible.',404);
}
