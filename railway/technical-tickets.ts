import {devices,deviceSchema} from './technical-devices.ts';
import {randomUUID} from 'node:crypto';

export const TICKET_PERMISSIONS=['TICKETS_REPORTAR','TICKETS_GESTIONAR','TICKETS_CATALOGO','TICKETS_INDICADORES'];
export const TECH_DEPTS={SISTEMAS:'Sistemas',BIOMEDICOS:'Biomédicos',MANTENIMIENTO:'Mantenimiento'};
export const technicalRoles=Object.entries(TECH_DEPTS).map(([id,name])=>({'ID ROL':id,'NOMBRE':name,'ESTADO':'ACTIVO','PERMISOS JSON':JSON.stringify(['TICKETS_REPORTAR','TICKETS_GESTIONAR']),'SISTEMA':'SI'}));
export const technicalSchema=`
create table if not exists qx_technical_areas(id text primary key, label text not null);
create unique index if not exists qx_tech_area_label on qx_technical_areas(lower(label));
create table if not exists qx_technical_assets(
 id text primary key, area text not null, label text not null, kind text not null check(kind in ('FIJO','EQUIPO','INSUMO')),
 code text not null default '', active boolean not null default true, unique(area,label,code)
);
${deviceSchema}
create table if not exists qx_technical_tickets(
 id text primary key, folio text unique not null, client_key text not null,
 department text not null check(department in ('SISTEMAS','BIOMEDICOS','MANTENIMIENTO')),
 reporter_id text not null, reporter text not null,
 area text not null, area_label text not null, asset text not null, asset_label text not null,
 asset_code text not null, description text not null,
 status text not null default 'ABIERTO' check(status in ('ABIERTO','EN_GESTION','GESTIONADO')),
 referred boolean not null default false, purchase_ack boolean not null default false,
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 closed_at timestamptz, unique(reporter_id,client_key)
);
create index if not exists qx_technical_ticket_dept on qx_technical_tickets(department,status,created_at desc);
create index if not exists qx_technical_ticket_reporter on qx_technical_tickets(reporter_id,created_at desc);
create table if not exists qx_technical_events(
 seq bigserial primary key,ticket text not null references qx_technical_tickets(id), action text not null,
 actor text not null, actor_name text not null, note text not null, created_at timestamptz not null default now()
);
create index if not exists qx_technical_event_ticket on qx_technical_events(ticket,seq);
`;

const BASE_AREAS=[{id:'PREPARACION',label:'Preparación'},{id:'RECUPERACION',label:'Recuperación'},{id:'BODEGA',label:'Bodega de insumos'}];
const clean=(v:unknown,n:number)=>typeof v==='string'&&v.trim().length<=n&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)?v.trim().replace(/\r\n?/g,'\n'):'';
const code=(v:unknown,n:number)=>clean(v,n).replace(/[\n\t]/g,' ');
const validId=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(s);
const dept=(x:unknown)=>typeof x==='string'&&Object.hasOwn(TECH_DEPTS,x)?x:'';
const padDate=()=>new Intl.DateTimeFormat('sv-SE',{year:'numeric',month:'2-digit',day:'2-digit',timeZone:'America/Bogota'}).format().replaceAll('-','');
const iso=(s:unknown)=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!Number.isNaN(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
async function readBody(req:Request,max=8192){
 const reader=req.body?.getReader();if(!reader)return null;
 const parts:Uint8Array[]=[];let count=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;count+=value.length;if(count>max){await reader.cancel();return null}parts.push(value)}
 const x=JSON.parse(Buffer.concat(parts,count).toString('utf8'));return x&&typeof x==='object'&&!Array.isArray(x)?x:null}
 catch{return null}finally{reader.releaseLock()}
}

export async function handleTechnicalTickets(req:Request,url:URL,ctx:any){
 const {sql,s,permissions,hasPermission,json,operationalConfig,site,reporterName}=ctx;
 const has=(key:string)=>hasPermission(permissions,key);
 const admin=s.role==='SUPERADMIN';
 const assigned=has('TICKETS_GESTIONAR')?dept(s.role):'';
 const buying=s.role==='COMPRAS'&&has('FARMACIA_GESTIONAR');
 const reporting=has('TICKETS_REPORTAR')||has('OPERACION_FLUJO')||has('OPERACION_GESTIONAR');
 const config=has('TICKETS_CATALOGO'), indicators=has('TICKETS_INDICADORES');
 const name=code(reporterName,160)||code(s.name,160)||code(s.user,100);
 const path=url.pathname.split('/').pop();
 const err=(message:string,status=400)=>json({error:message},status);
 if(![reporting,assigned,buying,config,indicators,admin].some(Boolean))return err('No puede abrir tickets técnicos.',403);
 if(!['GET','POST'].includes(req.method))return err('Método no permitido.',405);
 const scope=[s.uid,assigned,buying,admin];
 const visible="(reporter_id=$1 or department=$2 or (referred and $3::boolean) or $4::boolean)";
 const listAreas=async()=>{
  const rooms=(await operationalConfig()).qnos.map((q:string)=>({id:'QNO:'+q,label:q}));
  const extra=await sql.unsafe('select id,label from qx_technical_areas order by label limit 200');
  return [...rooms,...BASE_AREAS,...extra];
 };
 if(path==='devices')return devices(req,url,{sql,s,json,config,assigned,listAreas,readBody,site});
 if(path==='meta'&&req.method==='GET'){
  const canRead=Boolean(reporting||assigned||buying||admin);
  const [rows]=canRead?await sql.unsafe(`select count(*)::int as n,coalesce(max(updated_at)::text,'') as latest from qx_technical_tickets where ${visible}
    and (($2<>'' and department=$2 and status='ABIERTO') or ($3::boolean and referred and not purchase_ack))`,scope):[{n:0,latest:''}];
  return json({site:{id:site.id,name:site.name},name,departments:TECH_DEPTS,areas:url.searchParams.has('alerts')?[]:await listAreas(),count:rows.n,latest:rows.latest,canReport:reporting,canRead,canConfig:config,canIndicators:indicators,canInbox:Boolean(assigned),department:assigned,buying});
 }
 if(path==='assets'&&req.method==='GET'){
  if(!reporting&&!config&&!assigned&&!buying)return err('No puede ver el catálogo.',403);
  const area=code(url.searchParams.get('area'),100);
  if(!(await listAreas()).some(a=>a.id===area))return err('Área no disponible.',404);
  return json({rows:await sql.unsafe('select id,label,kind,code from qx_technical_assets where area=$1 and active order by label,id limit 500',[area])});
 }
 if(path==='indicators'&&req.method==='GET'){
  if(!indicators)return err('No tiene permiso para consultar el indicador.',403);
  const start=url.searchParams.get('start')||'',end=url.searchParams.get('end')||'';
  if((start||end)&&(!iso(start)||!iso(end)||end<start||Date.parse(end)-Date.parse(start)>366*86400000))return err('Selecciona un rango válido de hasta un año.');
  const range=start?"where created_at>=($1::date::timestamp at time zone 'America/Bogota') and created_at<(($2::date+1)::timestamp at time zone 'America/Bogota')":'';
  return json({rows:await sql.unsafe(`select department,status,count(*)::int n,count(*) filter(where referred)::int referred,
  count(*) filter(where referred and not purchase_ack)::int awaiting_purchase from qx_technical_tickets ${range} group by department,status order by department,status`,start?[start,end]:[])});
 }
 if(path==='tickets'&&req.method==='GET'){
  if(!reporting&&!assigned&&!buying&&!admin)return err('No puede consultar tickets.',403);
  const id=url.searchParams.get('id')||'';
  if(id){
   if(!validId(id))return err('Ticket no encontrado.',404);
   const [ticket]=await sql.unsafe(`select * from qx_technical_tickets where ${visible} and id=$5`,[...scope,id]);
   if(!ticket)return err('Ticket no encontrado.',404);
   const events=await sql.unsafe('select action,actor_name,note,created_at from qx_technical_events where ticket=$1 order by seq',[id]);
   delete ticket.client_key;delete ticket.reporter_id;
   return json({ticket,events,canManage:admin||assigned===ticket.department,canPurchase:buying&&ticket.referred});
  }
  if(!assigned&&!buying)return err('La bandeja es para los equipos técnicos y las remisiones de Compras.',403);
  const page=Number(url.searchParams.get('page')||0),mode=url.searchParams.get('status')||'';
  if(!Number.isInteger(page)||page<0||page>1000||!['','ABIERTO','EN_GESTION','GESTIONADO'].includes(mode))return err('Filtro inválido.');
  const rows=await sql.unsafe(`select t.id,t.folio,t.department,t.reporter,t.area_label,t.asset_label,t.status,t.referred,t.purchase_ack,t.created_at from qx_technical_tickets t where ((department=$1 and $1<>'') or (referred and $2::boolean)) and ($3='' or t.status=$3) order by created_at desc,id desc limit 31 offset $4`,[assigned,buying,mode,page*30]);
  return json({rows:rows.slice(0,30),next:rows.length>30?page+1:null});
 }
 if(req.method!=='POST')return err('Ruta no disponible.',404);
 const b=await readBody(req);if(!b)return err('Formulario inválido o demasiado grande.');
 if(path==='areas'){
  if(!config)return err('No puede configurar áreas.',403);
  const label=code(b.label,80);if(!label)return err('Escribe el nombre del área.');
  const areas=await listAreas();if(areas.length>=225)return err('Se alcanzó el límite de áreas.');
  if(areas.some(a=>a.label.toLowerCase()===label.toLowerCase()))return err('Esa área ya existe.',409);
  const id=randomUUID(),result=await sql.unsafe('insert into qx_technical_areas(id,label) values($1,$2) on conflict do nothing returning id',[id,label]);
  return result.length?json({ok:true,id}):err('Esa área ya existe.',409);
 }
 if(path==='assets'){
  if(!config)return err('No puede administrar el catálogo.',403);
  const area=code(b.area,100),label=code(b.label,140),tag=code(b.code,60),kind=code(b.kind,20);
  if(!(await listAreas()).some(a=>a.id===area))return err('Selecciona el área.');
  if(b.action==='archive'){
   if(!validId(b.id)||b.revision!=null&&(!Number.isSafeInteger(b.revision)||b.revision<1||b.revision>2147483647))return err('Elemento no disponible.',404);
   const rows=await sql.unsafe('update qx_technical_assets set active=false,revision=revision+1 where id=$1 and area=$2 and active and ($3::int is null or revision=$3) returning id',[b.id,area,b.revision??null]);
   return rows.length?json({ok:true}):err('Elemento no disponible.',404);
  }
  if(!label||!['FIJO','EQUIPO','INSUMO'].includes(kind))return err('Escribe el elemento y selecciona su tipo.');
  const id=randomUUID(),rows=await sql.unsafe('insert into qx_technical_assets(id,area,label,kind,code) values($1,$2,$3,$4,$5) on conflict(area,label,code) do update set active=true,kind=excluded.kind,revision=qx_technical_assets.revision+1 where not qx_technical_assets.active returning id',[id,area,label,kind,tag]);
  return rows.length?json({ok:true,id:rows[0].id}):err('El elemento ya está activo.',409);
 }
 if(path==='tickets'){
  if(!reporting)return err('No tiene permiso para reportar.',403);
  const department=dept(b.department),area=code(b.area,100),asset=code(b.asset,100),description=clean(b.description,1200);
  if(!department||!description||!validId(b.clientKey))return err('Selecciona el destino y escribe la novedad.');
  const record=(await listAreas()).find(a=>a.id===area);if(!record)return err('Selecciona un área disponible.');
  const picked=asset==='OTHER'?{label:code(b.other,140),code:''}:
   validId(asset)?(await sql.unsafe('select label,code from qx_technical_assets where id=$1 and area=$2 and active',[asset,area]))[0]:null;
  if(!picked?.label)return err('Selecciona el elemento o escribe qué fue lo que falló.');
  const id=randomUUID(),folio='QXT-'+padDate()+'-'+id.replaceAll('-','').slice(0,12).toUpperCase();
  const rows=await sql.unsafe('insert into qx_technical_tickets(id,folio,client_key,department,reporter_id,reporter,area,area_label,asset,asset_label,asset_code,description) values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict(reporter_id,client_key) do nothing returning id,folio',[id,folio,b.clientKey,department,s.uid,name,area,record.label,asset,picked.label,picked.code,description]);
  const t=rows[0]||(await sql.unsafe('select id,folio from qx_technical_tickets where reporter_id=$1 and client_key=$2',[s.uid,b.clientKey]))[0];
  return json({ticket:t},rows.length?201:200);
 }
 if(path==='actions'){
  const action=code(b.action,30),note=clean(b.note,1200);
  if(!validId(b.id)||!['START','NOTE','REFER','EXTERNAL','PURCHASE','CLOSE'].includes(action)||!note)return err('Selecciona la acción y escribe una observación.');
  return sql.begin(async(tx:any)=>{
   const [t]=await tx.unsafe(`select * from qx_technical_tickets where ${visible} and id=$5 for update`,[...scope,b.id]);
   if(!t)return err('Ticket no encontrado.',404);
   const receiver=admin||assigned===t.department;
   if(!(receiver||buying&&t.referred&&['NOTE','PURCHASE','EXTERNAL'].includes(action)))return err('No puede gestionar este ticket.',403);
   if(t.status==='GESTIONADO')return err('El ticket ya fue cerrado.',409);
   if(action==='PURCHASE'&&(!buying||!t.referred||t.purchase_ack))return err('No hay remisión pendiente de recibir.',409);
   if(action==='REFER'&&t.referred)return err('El ticket ya fue remitido a Compras.',409);
   if(action==='START'&&t.status!=='ABIERTO')return err('El ticket ya está en gestión.',409);
   if(action==='CLOSE'&&t.referred&&!t.purchase_ack)return err('Compras debe marcar recibido antes de cerrar.',409);
   const status=action==='CLOSE'?'GESTIONADO':(receiver&&['START','NOTE','REFER','EXTERNAL'].includes(action)?'EN_GESTION':t.status);
   await tx.unsafe('update qx_technical_tickets set status=$2,referred=$3,purchase_ack=$4,updated_at=now(),closed_at=case when $2=\'GESTIONADO\' then now() else null end where id=$1',[b.id,status,t.referred||action==='REFER',t.purchase_ack||action==='PURCHASE']);
   await tx.unsafe('insert into qx_technical_events(ticket,action,actor,actor_name,note) values($1,$2,$3,$4,$5)',[b.id,action,s.uid,name,note]);
   return json({ok:true,status});
  });
 }
 return err('Ruta no disponible.',404);
}
