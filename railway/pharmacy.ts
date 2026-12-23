import {encodeCase,decodeFile} from './record-vault.ts';
import {createHash,randomUUID} from 'node:crypto';
import {isProgramDay} from './programming-workspace.ts';
import {requireLogisticsSignature} from './logistics-signature.ts';
import {supportColumns} from './programming.ts';

export const pharmacySchema=`
create table if not exists qx_pharmacy_request (
  id bigserial primary key, case_id text not null, category text not null,
  fingerprint text not null, items jsonb not null, requested_by text not null,
  created_at timestamptz not null default now(),
  status text not null default 'NUEVA',
  handled_by text not null default '', handled_at timestamptz,
  unique(case_id,category,fingerprint),
  check(category in ('MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS','CENTRAL')),
  check(status in ('NUEVA','EN_GESTION','ATENDIDA'))
);
alter table qx_pharmacy_request drop constraint if exists qx_pharmacy_request_category_check;
alter table qx_pharmacy_request add constraint qx_pharmacy_request_category_check check(category in ('MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS','CENTRAL'));
alter table qx_pharmacy_request add column if not exists event_type text not null default 'ENVIADA';
alter table qx_pharmacy_request add column if not exists batch_id text not null default '';
alter table qx_pharmacy_request add column if not exists schedule_day text;
alter table qx_pharmacy_request add column if not exists schedule_hour text;
alter table qx_pharmacy_request add column if not exists schedule_room text;
alter table qx_pharmacy_request add column if not exists procedure_snapshot text;
alter table qx_pharmacy_request add column if not exists before_day text not null default '';
alter table qx_pharmacy_request add column if not exists before_hour text not null default '';
alter table qx_pharmacy_request add column if not exists before_room text not null default '';
alter table qx_pharmacy_request add column if not exists sent_signature text references qx_logistics_signature_snapshot(id);
alter table qx_pharmacy_request add column if not exists receipt_signature text references qx_logistics_signature_snapshot(id);
alter table qx_pharmacy_request add column if not exists received_at timestamptz;
alter table qx_pharmacy_request add column if not exists superseded_at timestamptz;
alter table qx_pharmacy_request add column if not exists closure_note text not null default '';
alter table qx_pharmacy_request add column if not exists arrival_day text not null default '';
alter table qx_pharmacy_request add column if not exists closure_supplier text not null default '';
alter table qx_pharmacy_request add column if not exists route_key text not null default '';
alter table qx_pharmacy_request add column if not exists referred_from bigint references qx_pharmacy_request(id);
alter table qx_pharmacy_request add column if not exists supports jsonb not null default '[]'::jsonb;
alter table qx_pharmacy_request add column if not exists referral_note text not null default '';
create unique index if not exists qx_pharmacy_request_referred_from on qx_pharmacy_request(referred_from) where referred_from is not null;
create index if not exists qx_pharmacy_request_inbox on qx_pharmacy_request(category,status,id desc);
create index if not exists qx_pharmacy_request_case on qx_pharmacy_request(case_id,category,id desc) where superseded_at is null;
`;
export const pharmacyCategories=['MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS','CENTRAL'] as const;
type Category=typeof pharmacyCategories[number];
const statusList=['NUEVA','EN_GESTION','GESTIONADA','ATENDIDA'];
const labelText=(raw:unknown,n=180)=>typeof raw==='string'?raw.trim().slice(0,n):'';
const editableStatus:Record<string,string>={NUEVA:'EN_GESTION',EN_GESTION:'ATENDIDA'};
export const pharmacyRole={ 'ID ROL':'COMPRAS','NOMBRE':'Compras','DESCRIPCIÓN':'Bandejas de Farmacia y consulta del programa publicado.','ESTADO':'ACTIVO','PERMISOS JSON':'[]','SISTEMA':'SI' };
export function canUsePharmacy(role:unknown){return typeof role==='string'&&['COMPRAS','FARMACIA','CENTRAL_ESTERILIZACION'].includes(role.trim().toUpperCase())}
export function splitPharmacyRequest(items:unknown,includeCentral=false){
 const groups=new Map<Category,any[]>();
 for(const row of Array.isArray(items)?items:[]){
  let category:Category|undefined;
  if(row?.destination==='Compras')category='COMPRAS';
  else if(includeCentral&&row?.destination==='Central de Esterilización')category='CENTRAL';
  else if(row?.destination==='Farmacia'){
    if(row.type==='Medicamento')category='MEDICAMENTOS';
    else if(row.type==='Insumo')category='INSUMOS';
    else if(['Material','Instrumental','Equipo','Soporte'].includes(row.type))category='MATERIALES';
  }
  if(!category)continue;
  const equipment=row.type==='Equipo';
  const item={type:labelText(row.type,30),description:labelText(row.description),specification:labelText(row.specification,220),quantity:equipment?'':Number(row.quantity),unit:equipment?'':labelText(row.unit,30)};
  if(!item.description||(!equipment&&(!item.unit||!Number.isFinite(item.quantity)||Number(item.quantity)<=0||Number(item.quantity)>100000)))continue;
  if(!groups.has(category))groups.set(category,[]);
  groups.get(category)!.push(item);
 }
 return groups;
}
const hash=(payload:unknown)=>createHash('sha256').update(JSON.stringify(payload)).digest('hex');
const signatureNeeded='Completa documento y cargo con el administrador y guarda la firma en Mi perfil antes de enviar o marcar recibido.';
const pharmacyOnly=['MATERIALES','INSUMOS','MEDICAMENTOS'] as Category[];
const publicStatus=(stored:string)=>stored==='ATENDIDA'?'GESTIONADA':stored; // Existing rows and rollback remain compatible.
const canRefer=(role:string,category:Category)=>role==='FARMACIA'?pharmacyOnly.includes(category):role==='CENTRAL_ESTERILIZACION'&&category==='CENTRAL';
const roleCategories=(s:any,has:any,p:any):Category[]=>{
 if(s.role==='CENTRAL_ESTERILIZACION'&&has(p,'CENTRAL_GESTIONAR'))return ['CENTRAL'];
 if(!has(p,'FARMACIA_GESTIONAR'))return [];
 if(s.role==='FARMACIA')return pharmacyOnly;
 if(s.role==='COMPRAS')return [...pharmacyOnly,'COMPRAS'];
 return [];
};
const categoryOwner=(role:string,category:Category)=>role==='FARMACIA'?pharmacyOnly.includes(category):role==='CENTRAL_ESTERILIZACION'?category==='CENTRAL':role==='COMPRAS'&&category==='COMPRAS';
export const logisticsRoles=[
 pharmacyRole,
 {'ID ROL':'FARMACIA','NOMBRE':'Farmacia','DESCRIPCIÓN':'Recibe materiales, insumos y medicamentos.','ESTADO':'ACTIVO','PERMISOS JSON':'[]','SISTEMA':'SI'},
 {'ID ROL':'CENTRAL_ESTERILIZACION','NOMBRE':'Central de Esterilización','DESCRIPCIÓN':'Recibe los requerimientos de equipos e instrumental.','ESTADO':'ACTIVO','PERMISOS JSON':'[]','SISTEMA':'SI'},
 {'ID ROL':'PROGRAMACION','NOMBRE':'Programación','DESCRIPCIÓN':'Gestiona la agenda y envía requerimientos.','ESTADO':'ACTIVO','PERMISOS JSON':'["PROGRAMACION_VER","PROGRAMACION_EDITAR"]','SISTEMA':'SI'},
];
const logisticsSnapshot=(p:any)=>({day:labelText(p?.['FECHA CIRUGÍA'],10),hour:labelText(p?.['HORA PROGRAMADA'],5),room:labelText(p?.['SALA / QNO'],40),procedure:labelText(p?.PROCEDIMIENTO,240)});
type LogisticsSchedule=ReturnType<typeof logisticsSnapshot>;
const freshBatch=()=>randomUUID();
async function signatureRef(tx:any,uid:string,table='qx_logistics_signature',resolver?:any){
 const signatory=resolver?await resolver(tx,uid):await requireLogisticsSignature(tx,uid,table);if(!signatory)return null;
 const key=hash([uid,signatory.name,signatory.documentType||'',signatory.document,signatory.job,signatory.png]);
 await tx.unsafe('insert into qx_logistics_signature_snapshot(id,user_id,signatory) values($1,$2,$3::jsonb) on conflict do nothing',[key,uid,JSON.stringify(signatory)]);
 return key;
}
function logisticsItemsForCentral(p:any,items:unknown){
 const list=(Array.isArray(items)?items:[]).filter(x=>x?.destination==='Central de Esterilización');
 const equipment=labelText(p?.[supportColumns.equipos],300),instrumental=labelText(p?.[supportColumns.instrumental],300),provider=labelText(p?.[supportColumns.casaComercial],300);
 const result=list.map(x=>({type:labelText(x.type,30),description:labelText(x.description),specification:labelText(x.specification,220),quantity:x.quantity,unit:labelText(x.unit,30)}));
 if(equipment&&!result.some(x=>x.description.toLowerCase()===equipment.toLowerCase()))result.push({type:'Equipo',description:equipment,specification:'',quantity:'',unit:''});
 if(instrumental&&!result.some(x=>x.description.toLowerCase()===instrumental.toLowerCase()))result.push({type:'Instrumental',description:instrumental,specification:provider,quantity:'',unit:''});
 return result;
}
type Support={id:string,name:string,digest:string,category:Category,caseId:string};
async function linkedSupports(db:any,ids:string[]):Promise<Support[]>{
 if(!ids.length)return [];
 return await db.unsafe(`select id::text,case_id as "caseId",original_name as name,sha256 as digest,metadata->>'category' as category from case_attachments
  where case_id=any($1::text[]) and upload_context='LOGISTICS_SUPPORT' order by case_id,created_at,id`,[ids]);
}
const supportFor=(rows:Support[],caseId:string,category:Category)=>rows.filter(r=>r.caseId===caseId&&r.category===category).map(({id,name,digest})=>({id,name,digest}));
async function insertEvent(tx:any,{id,category,items,schedule,before,eventType='ENVIADA',batch,actor,signature,routeKey='',referredFrom=null,referralNote='',supports=[]}:{
 id:string;category:Category;items:any[];schedule:LogisticsSchedule;before?:LogisticsSchedule;eventType?:string;batch:string;actor:string;signature:string|null;routeKey?:string;referredFrom?:string|null;referralNote?:string;supports?:Array<{id:string,name:string,digest:string}>;
}){
 const active=await tx.unsafe(`select id::text as id,event_type,items,supports,schedule_day,schedule_hour,schedule_room from qx_pharmacy_request
  where case_id=$1 and category=$2 and route_key=$3 and superseded_at is null order by id desc limit 1 for update`,[id,category,routeKey]);
 if((eventType==='ENVIADA'||eventType==='REMITIDA')&&active[0]?.event_type!=='CANCELADA'&&active[0]?.event_type!=='SIN_FECHA'){
  const state=active[0];
  const norm=(list:any[])=>list.map(x=>JSON.stringify(Object.entries(x).sort())).sort().join('\n');
  if(state&&state.schedule_day===schedule.day&&state.schedule_hour===schedule.hour&&state.schedule_room===schedule.room&&norm(state.items||[])===norm(items)&&norm(state.supports||[])===norm(supports))return false;
 }
 await tx.unsafe('update qx_pharmacy_request set superseded_at=now() where case_id=$1 and category=$2 and route_key=$3 and superseded_at is null',[id,category,routeKey]);
 await tx.unsafe(`insert into qx_pharmacy_request(case_id,category,fingerprint,items,requested_by,event_type,batch_id,schedule_day,schedule_hour,schedule_room,procedure_snapshot,before_day,before_hour,before_room,sent_signature,route_key,referred_from,referral_note,supports)
  values($1,$2,$3,$4::jsonb,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17::bigint,$18,$19::jsonb)`,[id,category,freshBatch(),JSON.stringify(items),actor,eventType,batch,schedule.day,schedule.hour,schedule.room,schedule.procedure,before?.day||'',before?.hour||'',before?.room||'',signature,routeKey,referredFrom,referralNote,JSON.stringify(supports)]);
 return true;
}
export async function notifyLogisticsChange(tx:any,id:string,prior:any,next:any,eventType:'REPROGRAMADA'|'CANCELADA'|'SIN_FECHA'){
 const before=logisticsSnapshot(prior),after=logisticsSnapshot(next);
 if(eventType==='REPROGRAMADA'&&before.day===after.day&&before.hour===after.hour&&before.room===after.room)return;
 if(prior?.['ESTADO ACTUAL']==='CANCELADO')return;
 const records=await tx.unsafe(`select distinct on(category,route_key) category,route_key,referral_note,items,supports,schedule_day,schedule_hour,schedule_room,before_day,before_hour,before_room from qx_pharmacy_request
  where case_id=$1 and superseded_at is null order by category,route_key,id desc`,[id]);
 const recordedBatch=freshBatch(),notified=eventType==='CANCELADA'?{...after,day:'',hour:'',room:''}:after;
 for(const r of records){
  const priorSchedule=before.day?before:{...before,day:r.schedule_day||r.before_day||'',hour:r.schedule_hour||r.before_hour||'',room:r.schedule_room||r.before_room||''};
  await insertEvent(tx,{id,category:r.category,items:r.items,schedule:notified,before:priorSchedule,eventType,batch:recordedBatch,actor:'Sistema',signature:null,routeKey:r.route_key,referralNote:r.referral_note,supports:eventType==='REPROGRAMADA'?r.supports:[]});
 }
}
export async function receiveSiteTransfer(db:any,id:string,prior:any,next:any,source:string,records:any[]){
 const before=logisticsSnapshot(prior),after=logisticsSnapshot(next),batch=freshBatch();
 for(const r of records){
  const priorRoom=before.room||r.schedule_room||r.before_room||'';
  await insertEvent(db,{id,category:r.category,items:r.items,schedule:after,
   before:{...before,day:before.day||r.schedule_day||r.before_day||'',hour:before.hour||r.schedule_hour||r.before_hour||'',room:source+(priorRoom?' · '+priorRoom:'')},
   eventType:'REPROGRAMADA',batch,actor:'Sistema',signature:null,routeKey:r.route_key,referralNote:r.referral_note});
 }
}
async function planBatch(db:any,day:string,kind:Category,lock=false,publishedOnly=false,savedOnly=false){
 const [publication]=publishedOnly?await db.unsafe('select revision,snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]):[];
 if(publishedOnly&&!publication)return {cases:[],token:hash([]),published:false};
 const published=new Map((Array.isArray(publication?.snapshot?.rows)?publication.snapshot.rows:[]).map((c:any)=>[c.id,c]));
 const rows=await db.unsafe(`select q.case_id,q.payload,m.items from qx_cases q ${savedOnly?'join':'left join'} qx_program_material_request m on m.case_id=q.case_id
  where q.surgery_date=$1 and coalesce(q.payload->>'ESTADO ACTUAL','') not in ('CANCELADO','ALTA','HOSPITALIZACIÓN')
  order by q.surgery_time,q.case_id limit 251${lock?' for update of q':''}`,[day]);
 if(rows.length>250)return null;
 const cases=rows.map((r:any)=>({id:r.case_id,schedule:logisticsSnapshot(r.payload),items:kind==='CENTRAL'&&!savedOnly?logisticsItemsForCentral(r.payload,r.items):splitPharmacyRequest(r.items,savedOnly).get(kind)||[]})).filter((row:any)=>{
  if(!row.items.length)return false;
  if(!publishedOnly)return true;
  const c:any=published.get(row.id);
  return c&&c.hora===row.schedule.hour&&c.qno===row.schedule.room&&c.procedimiento===row.schedule.procedure&&c.estado!=='CANCELADO';
 });
 const supports=await linkedSupports(db,cases.map(c=>c.id));
 const shipments=cases.map(c=>({...c,supports:supportFor(supports,c.id,kind)}));
 return {cases:shipments,token:hash({day,kind,revision:publication?.revision??null,...(savedOnly?{savedOnly}:{}),cases:shipments}),published:Boolean(publication)};
}
export function pharmacyProgram(snapshot:any){
 return (Array.isArray(snapshot?.rows)?snapshot.rows:[]).filter((r:any)=>r?.estado!=='CANCELADO').map((r:any)=>({
  caseId:labelText(r.id,128),hour:labelText(r.hora,5),room:labelText(r.qno,40),
  procedure:labelText(r.procedimiento,240),specialist:labelText(r.especialista,160),
  equipment:labelText(r.equipos,300),instrumental:labelText(r.instrumental,300),supplier:labelText(r.casaComercial,300)
 }));
}
const requestSelect=`select r.id::text as id,r.case_id as "caseId",r.category,r.items,r.status,r.created_at as "createdAt",r.event_type as "eventType",r.batch_id as "batchId",
 r.requested_by as "requestedBy",r.handled_by as "handledBy",r.handled_at as "handledAt",r.received_at as "receivedAt",
 r.route_key as "referralCategory",r.referred_from::text as "referredFrom",r.referral_note as "referralNote",r.closure_note as "closureNote",r.arrival_day as "arrivalDate",r.closure_supplier as "closureSupplier",
 case when exists (select 1 from jsonb_array_elements(r.items) i where i->>'type'='Instrumental')
  then q.payload->>'CASA COMERCIAL DEL INSTRUMENTAL' else '' end as "instrumentSupplier",
 r.before_day as "fromDay" ,r.before_hour as "fromHour",r.before_room as "fromRoom",
 (r.superseded_at is not null) as superseded,(r.receipt_signature is not null) as received,
 coalesce(r.schedule_day,q.surgery_date) as day,coalesce(r.schedule_hour,q.surgery_time) as hour,
 coalesce(r.schedule_room,q.payload->>'SALA / QNO') as room,
 coalesce(r.procedure_snapshot,q.procedure_name) as procedure`;
export async function handlePharmacy(req:Request,url:URL,{sql,s,permissions,hasPermission,json,body,audit,signatureTable,signatureResolver}:any){
 const path=url.pathname.slice('/api/pharmacy/'.length),method=req.method,origin=req.headers.get('origin');
 if(method!=='GET'&&origin){let allowed=false;try{const target=new URL(origin);allowed=['http:','https:'].includes(target.protocol)&&target.host===url.host}catch{}if(!allowed)return json({error:'Origen no autorizado.'},403)}
 const sender=hasPermission(permissions,'PROGRAMACION_EDITAR'),categories=roleCategories(s,hasPermission,permissions);
 if(path==='send'||path==='batch'){
  if(!sender)return json({error:'Solo Programación puede enviar requerimientos.'},403);
  if(path==='batch'){
   if(method!=='GET'&&method!=='POST')return json({error:'Método no permitido.'},405);
   const b=method==='GET'?Object.fromEntries(url.searchParams):await body(req),day=labelText(b.day,10),kind=b.category as Category;
   const publishedOnly=b.publishedOnly==='true'||b.publishedOnly===true||kind==='INSUMOS',savedOnly=b.savedOnly==='true'||b.savedOnly===true;
   if(!isProgramDay(day)||!['CENTRAL','COMPRAS','INSUMOS'].includes(kind))return json({error:'Seleccione fecha y destino.'},400);
   if(method==='GET'){
    const plan=await planBatch(sql,day,kind,false,publishedOnly,savedOnly);
    return plan?json(plan):json({error:'La agenda excede el límite de 250 casos por lote.'},400);
   }
   const result=await sql.begin(async(tx:any)=>{
    if(publishedOnly)await tx.unsafe('lock table qx_program_publication in share mode');
    const plan=await planBatch(tx,day,kind,true,publishedOnly,savedOnly);
    if(!plan||plan.token!==b.token)return {error:'El programa cambió. Actualice la vista previa.',status:409};
    if(!plan.cases.length)return {error:'No hay requerimientos para este destino.',status:400};
    const signature=await signatureRef(tx,s.uid,signatureTable,signatureResolver);
    if(!signature)return {error:signatureNeeded,status:409};
    const batch=freshBatch();let sent=0;
    for(const c of plan.cases)if(await insertEvent(tx,{...c,category:kind,batch,actor:s.user,signature}))sent++;
    return {batch,sent};
   });
   if(result.error)return json({error:result.error},result.status);
   if(result.sent)await audit(s,'ENVIAR LOTE FIRMADO','FARMACIA','',kind+' · '+day+' · '+result.batch);
   return json({ok:true,...result});
  }
  if(method!=='POST')return json({error:'Método no permitido.'},405);
  const b=await body(req),id=labelText(b.id,128),version=b.version,category=b.category;
  const destinations=['COMPRAS','CENTRAL','FARMACIA'];
  const selected:string[]|undefined=b.destinations;
  if((category!==undefined&&!['COMPRAS','CENTRAL','INSUMOS'].includes(category))||
     (selected!==undefined&&(category!==undefined||!Array.isArray(selected)||!selected.length||selected.length>3||new Set(selected).size!==selected.length||selected.some(x=>!destinations.includes(x)))))
   return json({error:'Selecciona destinos válidos: Central, Farmacia o Compras.'},400);
  if(!id||!Number.isSafeInteger(version)||version<1)return json({error:'Guarde los requerimientos antes de enviar.'},400);
  const result=await sql.begin(async(tx:any)=>{
   const cases=await tx.unsafe('select surgery_date,payload from qx_cases where case_id=$1 for update',[id]);
   if(!cases.length)return {error:'Caso no encontrado.',status:404};
   if(!isProgramDay(cases[0].surgery_date))return {error:'Programa el caso para poder enviar la solicitud.',status:409};
   if(b.day!==undefined&&(!isProgramDay(b.day)||cases[0].surgery_date!==b.day))return {error:'La fecha del caso cambió. Abre nuevamente el envío.',status:409};
   if(b.savedOnly===true&&['ALTA','HOSPITALIZACIÓN'].includes(cases[0].payload?.['ESTADO ACTUAL']))return {error:'No se pueden enviar requerimientos de un caso cerrado.',status:409};
   if(cases[0].payload?.['ESTADO ACTUAL']==='CANCELADO')return {error:'No se pueden enviar requerimientos de un caso cancelado.',status:409};
   const [record]=await tx.unsafe('select version,items from qx_program_material_request where case_id=$1',[id]);
   if(record?.version!==version)return {error:'Los requerimientos cambiaron. Vuelva a abrir el caso.',status:409};
   const allGroups=splitPharmacyRequest(record.items,b.savedOnly===true);
   const groups=category===undefined&&selected===undefined?allGroups:new Map<Category,any[]>();
   if(category===undefined&&selected===undefined&&b.savedOnly!==true){
    const central=logisticsItemsForCentral(cases[0].payload,record.items);
    if(central.length)groups.set('CENTRAL',central);
   }
   if(category!==undefined){
    const items=category==='CENTRAL'&&b.savedOnly!==true?logisticsItemsForCentral(cases[0].payload,record.items):allGroups.get(category)||[];
    if(items.length)groups.set(category,items);
   }
   if(selected){
    for(const destination of selected){
     const required:Category[]=destination==='FARMACIA'?pharmacyOnly:[destination as Category];
     const parts=required.map(category=>[category,category==='CENTRAL'&&b.savedOnly!==true?logisticsItemsForCentral(cases[0].payload,record.items):allGroups.get(category)||[]] as const);
     if(!parts.some(([,items])=>items.length))return {error:'Faltan requerimientos para '+({CENTRAL:'Central de Esterilización',FARMACIA:'Farmacia',COMPRAS:'Compras'}[destination])+'. No se envió la solicitud.',status:400};
     for(const [category,items] of parts)if(items.length)groups.set(category,items);
    }
   }
   if(!groups.size)return {error:category===undefined?'Agrega un requerimiento antes de enviar.':category==='CENTRAL'?'Agrega un equipo con destino Central de Esterilización.':'Agrega un requerimiento para el destino seleccionado.',status:400};
   const signature=await signatureRef(tx,s.uid,signatureTable,signatureResolver);
   if(!signature)return {error:signatureNeeded,status:409};
   const sent:Category[]=[],batch=freshBatch(),schedule=logisticsSnapshot(cases[0].payload),supports=await linkedSupports(tx,[id]);
   for(const [category,items] of groups){if(await insertEvent(tx,{id,category,items,schedule,batch,actor:s.user,signature,supports:supportFor(supports,id,category)}))sent.push(category)}
   return {sent};
  });
  if(result.error)return json({error:result.error},result.status);
  if(result.sent.length)await audit(s,'ENVIAR SOLICITUD FIRMADA','LOGÍSTICA',id,result.sent.join(', '));
  return json({ok:true,sent:result.sent});
 }
 if(path==='supports'&&method==='GET'&&sender){
  const id=labelText(url.searchParams.get('case'),128);
  if(!id)return json({error:'Selecciona un caso.'},400);
  const exists=await sql.unsafe('select 1 from qx_cases where case_id=$1',[id]);
  if(!exists.length)return json({error:'Caso no encontrado.'},404);
  return json({rows:(await linkedSupports(sql,[id])).map(({id,name,category})=>({id,name,category}))});
 }
 if(path==='support'&&method==='GET'&&(categories.length||sender)){
  const request=labelText(url.searchParams.get('request'),18),file=labelText(url.searchParams.get('id'),36);
  if(!/^\d{1,18}$/.test(request)||!/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(file))return json({error:'Soporte no disponible.'},404);
  const owned=categories.filter((c:Category)=>categoryOwner(s.role,c));
  const [row]=await sql.unsafe(`select a.case_id,a.original_name,a.mime_type,a.content_base64
   from qx_pharmacy_request r join case_attachments a on a.case_id=r.case_id and a.id=$2::uuid and a.upload_context='LOGISTICS_SUPPORT'
   where r.id=$1::bigint and ($3::boolean or r.category=any($4::text[])) and a.metadata->>'category'=r.category
   and exists(select 1 from jsonb_array_elements(r.supports) f where f->>'id'=a.id::text and f->>'digest'=a.sha256)`,[request,file,sender,owned]);
  if(!row)return json({error:'Soporte no disponible.'},404);
  const name=row.original_name.replace(/[^a-zA-Z0-9._ -]/g,'_').slice(0,140)||'soporte';
  await audit(s,'DESCARGAR SOPORTE','LOGÍSTICA',row.case_id,request);
  return new Response(new Uint8Array(decodeFile(file,row.content_base64,row.case_id)),{headers:{'content-type':row.mime_type,'content-disposition':'attachment; filename="'+name+'"','cache-control':'private, no-store','x-content-type-options':'nosniff'}});
 }
 if(path==='document'&&method==='GET'&&(categories.length||sender)){
  const id=labelText(url.searchParams.get('id'),18);if(!/^\d{1,18}$/.test(id))return json({error:'Solicitud no válida.'},400);
  const [row]=await sql.unsafe(requestSelect+`,ss.signatory as "sentSignature",rs.signatory as "receiptSignature",r.supports
   from qx_pharmacy_request r left join qx_cases q on q.case_id=r.case_id
   left join qx_logistics_signature_snapshot ss on ss.id=r.sent_signature left join qx_logistics_signature_snapshot rs on rs.id=r.receipt_signature
   where r.id=$1::bigint and ($2 or r.category=any($3::text[]))`,[id,sender,categories]);
  return row?json({row:{...row,supports:sender||categoryOwner(s.role,row.category)?(row.supports||[]).map(({id,name})=>({id,name})):[],status:publicStatus(row.status)}}):json({error:'Solicitud no disponible.'},404);
 }
 if(!categories.length)return json({error:'No tiene acceso a las bandejas de logística.'},403);
 if(path==='refer'&&method==='POST'){
  const b=await body(req),id=labelText(b.id,18);
  if(!['FARMACIA','CENTRAL_ESTERILIZACION'].includes(s.role))return json({error:'Solo Central y Farmacia pueden remitir solicitudes a Compras.'},403);
  if(!/^\d{1,18}$/.test(id)||(b.note!==undefined&&(typeof b.note!=='string'||b.note.trim().length>1200)))return json({error:'Revisa la solicitud y la observación.'},400);
  const note=labelText(b.note,1200);
  const result=await sql.begin(async(tx:any)=>{
   const [pointer]=await tx.unsafe('select case_id,category from qx_pharmacy_request where id=$1::bigint',[id]);
   if(!pointer||!categories.includes(pointer.category)||!canRefer(s.role,pointer.category))return {error:'No puede remitir una solicitud de otra bandeja.',status:403};
   const [patient]=await tx.unsafe('select surgery_date,payload from qx_cases where case_id=$1 for update',[pointer.case_id]);
   const [source]=await tx.unsafe('select case_id,category,status,superseded_at,event_type,items from qx_pharmacy_request where id=$1::bigint for update',[id]);
   if(!source||!patient||!isProgramDay(patient.surgery_date)||patient.payload?.['ESTADO ACTUAL']==='CANCELADO'||source.superseded_at||['CANCELADA','SIN_FECHA'].includes(source.event_type)||source.status==='NUEVA')
    return {error:'La remisión requiere una solicitud activa y recibida de un caso programado.',status:409};
   const [prior]=await tx.unsafe('select id::text as id from qx_pharmacy_request where referred_from=$1::bigint',[id]);
   if(prior)return {sent:false,caseId:source.case_id};
   const signature=await signatureRef(tx,s.uid,signatureTable,signatureResolver);
   if(!signature)return {error:signatureNeeded,status:409};
   const sent=await insertEvent(tx,{id:source.case_id,category:'COMPRAS',items:source.items,schedule:logisticsSnapshot(patient.payload),eventType:'REMITIDA',batch:freshBatch(),actor:s.user,signature,routeKey:source.category,referredFrom:id,referralNote:note});
   return {sent,caseId:source.case_id};
  });
  if(result.error)return json({error:result.error},result.status);
  if(result.sent)await audit(s,'REMITIR A COMPRAS','LOGÍSTICA',result.caseId,'Solicitud '+id);
  return json({ok:true,sent:result.sent});
 }
 if(path==='notifications'&&method==='GET'){
  const [counts]=await sql.unsafe(`select coalesce(max(id),0)::text as latest,
    count(*) filter(where status='NUEVA' and superseded_at is null)::int as unread from qx_pharmacy_request where category=any($1::text[])`,[categories]);
  return json({latest:counts.latest,unread:counts.unread});
 }
 if(path==='inbox'&&method==='GET'){
  const category=url.searchParams.get('category') as Category,status=url.searchParams.get('status')||'';
  const page=Math.min(10000,Math.max(0,parseInt(url.searchParams.get('page')||'0',10)||0));
  if(!categories.includes(category))return json({error:'No puede consultar esta bandeja.'},403);
  if(status&&!statusList.includes(status))return json({error:'Estado no válido.'},400);
  const rows=await sql.unsafe(requestSelect+`,exists(select 1 from qx_pharmacy_request target where target.referred_from=r.id) as referred from qx_pharmacy_request r left join qx_cases q on q.case_id=r.case_id
   where r.category=$1 and ($2='' or (r.status=$2 and r.superseded_at is null)) order by r.id desc limit 31 offset $3`,[category,status==='GESTIONADA'?'ATENDIDA':status,page*30]);
  const own=categoryOwner(s.role,category);
  return json({rows:rows.slice(0,30).map((x:any)=>({...x,status:publicStatus(x.status),canReceive:own&&!x.superseded&&x.status==='NUEVA',canManage:own&&!x.superseded&&x.status==='EN_GESTION',canRefer:canRefer(s.role,category)&&!x.superseded&&!x.referred&&x.status!=='NUEVA'&&!['CANCELADA','SIN_FECHA'].includes(x.eventType)})),more:rows.length>30,page});
 }
 if(path==='status'&&method==='POST'){
  const b=await body(req),id=labelText(b.id,18),previous=labelText(b.previous,18);
  if(!/^\d{1,18}$/.test(id)||!Object.hasOwn(editableStatus,previous))return json({error:'Solicitud o estado no válido.'},400);
  const next=editableStatus[previous];
  const closing=next==='ATENDIDA';
  const raw=[b.observation,b.arrivalDate,b.supplier];
  if(raw.some((v,i)=>v!==undefined&&(typeof v!=='string'||v.trim().length>[1200,10,300][i])))
   return json({error:'Revisa la longitud de la observación, la fecha o la casa comercial.'},400);
  const [note,arrival,supplier]=raw.map(v=>typeof v==='string'?v.trim():'');
  if((note||arrival||supplier)&&!closing)return json({error:'Los datos de gestión se guardan al cerrar la solicitud.'},400);
  if(arrival&&!isProgramDay(arrival))return json({error:'La fecha de llegada no es válida.'},400);
  const changed=await sql.begin(async(tx:any)=>{
   // Respect the case → logistics order used by rescheduling and logistics sending.
   const [ref]=await tx.unsafe('select case_id,category from qx_pharmacy_request where id=$1::bigint',[id]);
   if(!ref||!categories.includes(ref.category)||!categoryOwner(s.role,ref.category))return {error:'Solo el área destinataria puede gestionar esta solicitud.',status:403};
   const [patient]=supplier?await tx.unsafe('select payload from qx_cases where case_id=$1 for update',[ref.case_id]):[];
   const [row]=await tx.unsafe('select case_id,category,status,superseded_at,event_type,items from qx_pharmacy_request where id=$1::bigint for update',[id]);
   if(!row||!categories.includes(row.category)||!categoryOwner(s.role,row.category))return {error:'Solo el área destinataria puede firmar el recibido.',status:403};
   if(row.status!==previous||row.superseded_at)return {error:'La solicitud cambió. Actualice la bandeja.',status:409};
   const signature=previous==='NUEVA'?await signatureRef(tx,s.uid,signatureTable,signatureResolver):null;
   if(previous==='NUEVA'&&!signature)return {error:signatureNeeded,status:409};
   if(supplier){
    const tools=(Array.isArray(row.items)?row.items:[]).filter((item:any)=>item?.type==='Instrumental').map((item:any)=>labelText(item.description,180)).filter(Boolean);
    if(!tools.length||['CANCELADA','SIN_FECHA'].includes(row.event_type))return {error:'Solo se puede indicar casa comercial en una solicitud activa de instrumental.',status:400};
    if(!patient)return {error:'No se encuentra la ficha del paciente en esta sede.',status:409};
    const fields={...patient.payload,[supportColumns.casaComercial]:supplier};
    if(!labelText(fields[supportColumns.instrumental],300))fields[supportColumns.instrumental]=[...new Set(tools)].join(' · ').slice(0,300);
    await tx.unsafe('update qx_cases set payload=$2::jsonb,updated_at=now() where case_id=$1',[row.case_id,encodeCase(fields)]);
   }
   await tx.unsafe(`update qx_pharmacy_request set status=$1,handled_by=$2,handled_at=now(),
    receipt_signature=coalesce($3,receipt_signature),received_at=case when $3::text is null then received_at else now() end,
    closure_note=$5,arrival_day=$6,closure_supplier=$7 where id=$4::bigint`,[next,s.user||'',signature,id,note,arrival,supplier]);
   return row;
  });
  if(changed.error)return json({error:changed.error},changed.status);
  await audit(s,previous==='NUEVA'?'RECIBIDO FIRMADO':next,'FARMACIA',changed.case_id,'Solicitud '+id);
  return json({ok:true,status:publicStatus(next)});
 }
 if(path==='program'&&method==='GET'){
  const day=url.searchParams.get('day')||'';if(!isProgramDay(day))return json({error:'Fecha no válida.'},400);
  const [record]=await sql.unsafe('select revision,issued_at,snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]);
  return json({revision:record?.revision??null,issuedAt:record?.issued_at??null,rows:pharmacyProgram(record?.snapshot)});
 }
 return json({error:'Acción de logística no disponible.'},404);
}
