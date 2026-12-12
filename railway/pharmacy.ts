import {createHash} from 'node:crypto';
import {isProgramDay} from './programming-workspace.ts';

export const pharmacySchema=`
create table if not exists qx_pharmacy_request (
  id bigserial primary key, case_id text not null, category text not null,
  fingerprint text not null, items jsonb not null, requested_by text not null,
  created_at timestamptz not null default now(),
  status text not null default 'NUEVA',
  handled_by text not null default '', handled_at timestamptz,
  unique(case_id,category,fingerprint),
  check(category in ('MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS')),
  check(status in ('NUEVA','EN_GESTION','ATENDIDA'))
);
create index if not exists qx_pharmacy_request_inbox on qx_pharmacy_request(category,status,id desc);
`;
export const pharmacyCategories=['MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS'] as const;
type Category=typeof pharmacyCategories[number];
const statusList=['NUEVA','EN_GESTION','ATENDIDA'];
const labelText=(raw:unknown,n=180)=>typeof raw==='string'?raw.trim().slice(0,n):'';
const editableStatus:Record<string,string>={NUEVA:'EN_GESTION',EN_GESTION:'ATENDIDA'};
export const pharmacyRole={ 'ID ROL':'COMPRAS','NOMBRE':'Compras','DESCRIPCIÓN':'Bandejas de Farmacia y consulta del programa publicado.','ESTADO':'ACTIVO','PERMISOS JSON':'[]','SISTEMA':'SI' };
export function canUsePharmacy(role:unknown){return typeof role==='string'&&role.trim().toUpperCase()==='COMPRAS'}
export function splitPharmacyRequest(items:unknown){
 const groups=new Map<Category,any[]>();
 for(const row of Array.isArray(items)?items:[]){
  let category:Category|undefined;
  if(row?.destination==='Compras')category='COMPRAS';
  else if(row?.destination==='Farmacia'){
    if(row.type==='Medicamento')category='MEDICAMENTOS';
    else if(row.type==='Insumo')category='INSUMOS';
    else if(['Material','Instrumental','Soporte'].includes(row.type))category='MATERIALES';
  }
  if(!category)continue;
  const item={type:labelText(row.type,30),description:labelText(row.description),specification:labelText(row.specification,220),quantity:Number(row.quantity),unit:labelText(row.unit,30)};
  if(!item.description||!item.unit||!Number.isFinite(item.quantity)||item.quantity<=0||item.quantity>100000)continue;
  if(!groups.has(category))groups.set(category,[]);
  groups.get(category)!.push(item);
 }
 return groups;
}
function fingerprint(items:unknown[]){
 const lines=items.map(item=>JSON.stringify(item)).sort();
 return createHash('sha256').update(JSON.stringify(lines)).digest('hex');
}
export function pharmacyProgram(snapshot:any){
 return (Array.isArray(snapshot?.rows)?snapshot.rows:[]).filter((r:any)=>r?.estado!=='CANCELADO').map((r:any)=>({
  caseId:labelText(r.id,128),hour:labelText(r.hora,5),room:labelText(r.qno,40),
  procedure:labelText(r.procedimiento,240),specialist:labelText(r.especialista,160),
  equipment:labelText(r.equipos,300),instrumental:labelText(r.instrumental,300),supplier:labelText(r.casaComercial,300)
 }));
}
export async function handlePharmacy(req:Request,url:URL,{sql,s,permissions,hasPermission,json,body,audit}:any){
 const path=url.pathname.slice('/api/pharmacy/'.length),method=req.method;
 const origin=req.headers.get('origin');
 if(method!=='GET'&&origin){
  let allowed=false;
  try{const target=new URL(origin);allowed=['http:','https:'].includes(target.protocol)&&target.host===url.host}catch{}
  if(!allowed)return json({error:'Origen no autorizado.'},403);
 }
 if(path==='send'){
  if(!hasPermission(permissions,'PROGRAMACION_EDITAR'))return json({error:'Solo Programación puede enviar requerimientos.'},403);
  if(method!=='POST')return json({error:'Método no permitido.'},405);
  const b=await body(req),id=labelText(b.id,128),version=b.version;
  if(!id||!Number.isSafeInteger(version)||version<1)return json({error:'Guarde los requerimientos antes de enviar.'},400);
  const result=await sql.begin(async(tx:any)=>{
   const cases=await tx.unsafe('select surgery_date,payload from qx_cases where case_id=$1 for update',[id]);
   if(!cases.length)return {error:'Caso no encontrado.',status:404};
   if(!isProgramDay(cases[0].surgery_date)||cases[0].payload?.['ESTADO ACTUAL']==='CANCELADO')return {error:'El caso debe estar programado y no cancelado.',status:409};
   const rows=await tx.unsafe('select version,items from qx_program_material_request where case_id=$1',[id]);
   if(rows[0]?.version!==version)return {error:'Los requerimientos cambiaron. Vuelva a abrir el caso.',status:409};
   const groups=splitPharmacyRequest(rows[0].items);
   if(!groups.size)return {error:'No hay líneas con destino Farmacia o Compras.',status:400};
   const sent:Category[]=[];
   for(const [category,items] of groups){
    const insert=await tx.unsafe(`insert into qx_pharmacy_request(case_id,category,fingerprint,items,requested_by)
      values($1,$2,$3,$4::jsonb,$5) on conflict (case_id,category,fingerprint) do nothing returning id`,[id,category,fingerprint(items),JSON.stringify(items),s.user||'']);
    if(insert.length)sent.push(category);
   }
   return {sent};
  });
  if(result.error)return json({error:result.error},result.status);
  if(result.sent.length)await audit(s,'ENVIAR A FARMACIA','FARMACIA',id,result.sent.join(', '));
  return json({ok:true,sent:result.sent});
 }
 if(!canUsePharmacy(s.role)||!hasPermission(permissions,'FARMACIA_GESTIONAR'))return json({error:'El módulo de Farmacia es exclusivo del perfil Compras.'},403);
 if(path==='notifications'&&method==='GET'){
  const [counts]=await sql.unsafe(`select coalesce(max(id),0)::text as latest,
    count(*) filter(where status='NUEVA')::int as unread from qx_pharmacy_request`);
  return json({latest:counts.latest,unread:counts.unread});
 }
 if(path==='inbox'&&method==='GET'){
  const category=url.searchParams.get('category') as Category,status=url.searchParams.get('status')||'';
  const page=Math.min(10000,Math.max(0,parseInt(url.searchParams.get('page')||'0',10)||0));
  if(!pharmacyCategories.includes(category)||(status&&!statusList.includes(status)))return json({error:'Bandeja o estado no válido.'},400);
  const rows=await sql.unsafe(`select r.id::text as id,r.case_id as "caseId",r.items,r.status,r.created_at as "createdAt",
     r.requested_by as "requestedBy",r.handled_by as "handledBy",r.handled_at as "handledAt",q.surgery_date as day,q.surgery_time as hour,
     q.payload->>'SALA / QNO' as room, q.procedure_name as procedure,q.payload->>'ESTADO ACTUAL' as "caseStatus"
    from qx_pharmacy_request r join qx_cases q on q.case_id=r.case_id where r.category=$1 and ($2='' or r.status=$2)
    order by r.id desc limit 31 offset $3`,[category,status,page*30]);
  return json({rows:rows.slice(0,30),more:rows.length>30,page});
 }
 if(path==='status'&&method==='POST'){
  const b=await body(req),id=labelText(b.id,18),previous=labelText(b.previous,18);
  if(!/^\d{1,18}$/.test(id)||!Object.hasOwn(editableStatus,previous))return json({error:'Solicitud o estado no válido.'},400);
  const next=editableStatus[previous];
  const changed=await sql.unsafe(`update qx_pharmacy_request set status=$1,handled_by=$2,handled_at=now()
    where id=$3::bigint and status=$4 returning case_id`,[next,s.user||'',id,previous]);
  if(!changed.length)return json({error:'La solicitud cambió. Actualice la bandeja.'},409);
  await audit(s,next,'FARMACIA',changed[0].case_id,'Solicitud '+id);
  return json({ok:true,status:next});
 }
 if(path==='program'&&method==='GET'){
  const day=url.searchParams.get('day')||'';
  if(!isProgramDay(day))return json({error:'Fecha no válida.'},400);
  const [record]=await sql.unsafe('select revision,issued_at,snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]);
  return json({revision:record?.revision??null,issuedAt:record?.issued_at??null,rows:pharmacyProgram(record?.snapshot)});
 }
 return json({error:'Acción de Farmacia no disponible.'},404);
}
