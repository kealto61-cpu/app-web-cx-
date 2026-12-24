import {randomUUID} from 'node:crypto';

export const CONTROL_PERMISSIONS=['CONTROL_REGISTRAR','CONTROL_CARROS','CONTROL_VALIDAR','CONTROL_CONFIGURAR','CONTROL_EXPORTAR'];
export const controlRoles=[{'ID ROL':'AUXILIAR_CONTROL_QX','NOMBRE':'Auxiliar de enfermería · Control operativo','ESTADO':'ACTIVO','PERMISOS JSON':JSON.stringify(['CONTROL_REGISTRAR']),'SISTEMA':'SI'}];
export const controlSchema=`
create table if not exists qx_control_places(key text primary key,name text not null,type text not null,location text not null default '',limits jsonb,check_items jsonb not null default '[]',active boolean not null default true);
create unique index if not exists qx_control_place_name on qx_control_places(type,lower(name)) where active;
create table if not exists qx_control_schedule(id text primary key,place text not null,kind text not null,start_at text not null,window_min integer not null,days jsonb not null,blocking boolean not null,active boolean not null);
create table if not exists qx_control_chiefs(day text primary key,user_id text not null,name text not null);
create table if not exists qx_control_records(id text primary key,kind text not null,place text not null,place_name text not null,day text not null,stamp text not null,actor_id text not null,actor text not null,role text not null,signature text not null,data jsonb not null,photo text not null default '',review jsonb,client_key text not null,slot_key text not null default '',unique(actor_id,client_key));
create unique index if not exists qx_controls_unique_slot on qx_control_records(place,kind,day,slot_key) where slot_key<>'';
create index if not exists qx_controls_month on qx_control_records(day,kind,place);
alter table qx_control_places add column if not exists kinds jsonb not null default '[]';
alter table qx_control_places add column if not exists restricted boolean not null default false;
alter table qx_control_schedule add column if not exists shift text not null default '';
alter table qx_control_records add column if not exists shift text not null default '';
create unique index if not exists qx_controls_unique_shift on qx_control_records(place,kind,day,shift) where shift in ('C','N');
create table if not exists qx_control_grants(place text not null,user_id text not null,actions jsonb not null,primary key(place,user_id));
create table if not exists qx_control_amendments(id text primary key,record_id text not null references qx_control_records(id),actor_id text not null,actor text not null,role text not null,day text not null,stamp text not null,note text not null,signature text not null);
create table if not exists qx_control_inventory_catalog(place text primary key,revision text not null,items jsonb not null default '[]',updated_by text not null,updated_at timestamptz not null default now());
create table if not exists qx_control_bypass(actor_id text not null,schedule text not null,day text not null,note text not null,primary key(actor_id,schedule,day));
`;
const kinds=['ENV_AREA','CLEAN_AREA','CLEAN_CART','CART_CHECK','CART_COUNT','ENV_CART','SERVICE_COUNT'];
const cartKinds=new Set(['CLEAN_CART','CART_CHECK','CART_COUNT','ENV_CART']);
const shifts=new Set(['ENV_AREA','ENV_CART','CART_CHECK','SERVICE_COUNT']);
const threeShifts=new Set(['ENV_AREA','ENV_CART','SERVICE_COUNT']);
const duties=(kind:string)=>threeShifts.has(kind)?['M','T','N']:['C','N'];
const activeShift=(kind:string,shift:string)=>!shifts.has(kind)||duties(kind).includes(shift);
const actionsList=['record','cart','review','export'];
const envKinds=new Set(['ENV_AREA','ENV_CART']);
const countKinds=new Set(['CART_COUNT','SERVICE_COUNT']);
const baseAreas=[{key:'PREPARACION',name:'Preparación',requiresStaff:true},{key:'RECUPERACION',name:'Recuperación',requiresStaff:true},{key:'BODEGA',name:'Bodega de insumos',requiresStaff:false}];
const fmt=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const clean=(v:unknown,max=300)=>typeof v==='string'&&v.trim().length<=max&&!/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/.test(v)?v.trim():'';
const uuid=(v:unknown)=>typeof v==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(v);
const iso=(v:unknown)=>typeof v==='string'&&/^20\d\d-\d\d-\d\d$/.test(v)&&Number.isFinite(Date.parse(v))&&new Date(v).toISOString().slice(0,10)===v;
const hh=(v:unknown)=>typeof v==='string'&&/^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const mm=(t:string)=>Number(t.slice(0,2))*60+Number(t.slice(3,5));
const number=(v:unknown,min:number,max:number)=>typeof v==='number'&&Number.isFinite(v)&&v>=min&&v<=max;
const norm=(s:string)=>s.toLocaleLowerCase('es').normalize('NFKC');
const parseImage=(v:unknown,max:number,photo=false)=>{
 if(typeof v!=='string'||v.length>Math.ceil(max/3)*4+50)return '';
 const m=/^data:image\/(png|jpeg);base64,([a-zA-Z0-9+/]+={0,2})$/.exec(v);
 if(!m||!photo&&m[1]!=='png'||m[2].length%4!==0)return '';
 const bytes=Buffer.from(m[2],'base64');
 if(bytes.length<45||bytes.length>max||bytes.toString('base64')!==m[2])return '';
 if(m[1]==='jpeg')return bytes[0]===255&&bytes[1]===216&&bytes[2]===255&&bytes.at(-2)===255&&bytes.at(-1)===217?v:'';
 if(bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a'||bytes.subarray(12,16).toString()!=='IHDR'||bytes.subarray(-8,-4).toString()!=='IEND')return '';
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 return width>0&&height>0&&width<=4096&&height<=4096?v:'';
};
function limitSet(input:any){
 if(input==null)return null;
 if(!number(input.tempMin,-100,100)||!number(input.tempMax,-100,100)||!number(input.humidityMin,0,100)||!number(input.humidityMax,0,100)||input.tempMin>=input.tempMax||input.humidityMin>=input.humidityMax)return undefined;
 return {tempMin:input.tempMin,tempMax:input.tempMax,humidityMin:input.humidityMin,humidityMax:input.humidityMax};
}
async function body(req:Request){
 const stream=req.body?.getReader();if(!stream)return null;
 let size=0;const chunks:Uint8Array[]=[];
 try{for(;;){const {value,done}=await stream.read();if(done)break;size+=value.length;if(size>2_300_000){await stream.cancel();return null}chunks.push(value)}
 const b=JSON.parse(Buffer.concat(chunks).toString());return b&&typeof b==='object'&&!Array.isArray(b)?b:null}
 catch{return null}finally{stream.releaseLock()}
}
export async function handleOperationalControls(req:Request,url:URL,ctx:any){
 const {sql,s,json,permissions,hasPermission,operationalConfig,site,account,chiefs,audit,users}=ctx;
 const name=clean(account.payload?.['NOMBRE'],160)||clean(s.user,100);
 const role=clean(account.payload?.['CARGO'],100)||s.role;
 const has=(k:string)=>hasPermission(permissions,k);
 const access={record:has('CONTROL_REGISTRAR'),cart:has('CONTROL_CARROS'),review:has('CONTROL_VALIDAR'),config:has('CONTROL_CONFIGURAR'),export:has('CONTROL_EXPORTAR')};
 const canRegister=(kind:string)=>cartKinds.has(kind)?access.cart:access.record;
 const err=(error:string,status=400)=>json({error},status);
 if(!Object.values(access).some(Boolean))return err('No tiene permiso para Control operativo.',403);
 if(!['GET','POST'].includes(req.method))return err('Método no permitido.',405);
 const now=new Date(),[day,time]=fmt.format(now).split(' '),week=new Date(day+'T12:00:00Z').getUTCDay();
 const path=url.pathname.split('/').at(-1);
 const ownGrants=await sql.unsafe('select place,actions from qx_control_grants where user_id=$1',[s.uid]);
 const can=(p:any,a:string)=>!!access[a]&&!!p&&(!p.restricted||s.role==='SUPERADMIN'||ownGrants.some((g:any)=>g.place===p.key&&g.actions.includes(a)));
 const allows=(p:any,kind:string)=>!!p&&(!p.kinds?.length||p.kinds.includes(kind));
 const recorder=(k:string)=>cartKinds.has(k)?'cart':'record';
 let locations:any[]|undefined;
 const listPlaces=async()=>{if(locations)return locations;
  const rooms=(await operationalConfig()).qnos.map((q:string)=>({key:'QNO:'+q,name:q,requiresStaff:true}));
  const rows=await sql.unsafe('select key,name,type,location,limits,check_items as "checkItems",active,kinds,restricted from qx_control_places order by name');
  const byKey=new Map(rows.map((p:any)=>[p.key,p]));
  const defaults=[...rooms,...baseAreas];
  const removed=await sql.unsafe("select distinct on(place) place as key,place_name as name,kind from qx_control_records where place like 'QNO:%' order by place,day desc,stamp desc");
  return locations=[...defaults.map(p=>({...p,type:'AREA',location:'',limits:null,checkItems:[],active:true,...(byKey.get(p.key) as object||{})})),
   ...rows.filter((p:any)=>!defaults.some(d=>d.key===p.key)).map((p:any)=>({...p,requiresStaff:false})),...removed.filter((p:any)=>!defaults.some(d=>d.key===p.key)&&!byKey.has(p.key)).map((p:any)=>({...p,type:'AREA',location:'',limits:null,checkItems:[],active:false,restricted:false,kinds:[],requiresStaff:false}))];
 };
 const getPlace=async(key:string)=>(await listPlaces()).find((p:any)=>p.key===key);
 const catalog=async(place:string)=>(await sql.unsafe('select revision,items from qx_control_inventory_catalog where place=$1',[place]))[0]??{revision:'',items:[]};
 const scope=async(action:string)=>(await listPlaces()).filter((p:any)=>can(p,action)).map((p:any)=>p.key);
 const loadChief=async(d:string)=>(await sql.unsafe('select user_id as id,name from qx_control_chiefs where day=$1',[d]))[0]??null;
 const scheduleRows=async()=>sql.unsafe('select id,place,kind,start_at as at,window_min as window,days,blocking,active,shift from qx_control_schedule order by start_at,id');
 const getRecord=(id:string)=>sql.unsafe('select * from qx_control_records where id=$1',[id]).then((rows:any[])=>rows[0]);
 const visible=async(r:any)=>{
  if(!r)return false;
  const p=await getPlace(r.place);
  return (r.actor_id===s.uid&&can(p,recorder(r.kind)))||can(p,'export')||(r.kind==='CLEAN_AREA'&&can(p,'review')&&(await loadChief(r.day))?.id===s.uid);
 };
 const pack=(r:any,full=false)=>{
  const {coSignature,...safeData}=r.data||{};
  const review=r.review?Object.fromEntries(Object.entries(r.review).filter(([k])=>!['actorId',...(full?[]:['signature'])].includes(k))):null;
  return {id:r.id,kind:r.kind,place:r.place,placeName:r.place_name,day:r.day,time:r.stamp,actor:r.actor,role:r.role,data:full?r.data:safeData,signature:full?r.signature:undefined,review,hasPhoto:!!r.photo};
 };
 const selectRecords=async(q:any,full=false)=>{
  const month=clean(q.month,7),kind=clean(q.kind,20),place=clean(q.place,100);
  if(!iso(month+'-01')||kind&&!kinds.includes(kind))return null;
  if(place&&full&&!can(await getPlace(place),'export'))return 'forbidden';
  const [exports,areas,carts,reviews]=await Promise.all(['export','record','cart','review'].map(scope));
  const readScope=full?'place=any($5::text[])':`(place=any($5::text[]) or (actor_id=$6 and (case when kind in ('CLEAN_CART','CART_CHECK','CART_COUNT','ENV_CART') then place=any($8::text[]) else place=any($7::text[]) end)) or (kind='CLEAN_AREA' and place=any($9::text[]) and day in (select day from qx_control_chiefs where user_id=$6)))`;
  const rows=await sql.unsafe(`select id, kind,place,place_name,day,stamp,actor_id,actor,role,data,review,shift,${full?'signature':"'' as signature"},case when photo='' then false else true end as photo
   from qx_control_records where day between $1 and $2 and ($3='' or kind=$3) and ($4='' or place=$4)
   and ${readScope} order by day,stamp,id limit 601`,[month+'-01',month+'-31',kind,place,exports,...(full?[]:[s.uid,areas,carts,reviews])]);
  if(rows.length>600)return 'limited';
  if(!full||!rows.length)return rows.map((r:any)=>pack(r,full));
  const amended=await sql.unsafe('select id,record_id,actor,role,day,stamp as time,note,signature from qx_control_amendments where record_id=any($1::text[]) order by day,stamp,id',[rows.map((r:any)=>r.id)]);
  return rows.map((r:any)=>({...pack(r,true),amendments:amended.filter((a:any)=>a.record_id===r.id).map(({record_id,...a}:any)=>a)}));
 };
 if(path==='meta'&&req.method==='GET'){
  const places=await listPlaces(),chief=await loadChief(day);
  const schedules=(await scheduleRows()).map((r:any)=>({...r,legacy:!activeShift(r.kind,r.shift)}));
  const registerable=(r:any)=>places.some((p:any)=>p.key===r.place&&p.active&&allows(p,r.kind)&&can(p,recorder(r.kind)));
  const inventoryReady=new Set((await sql.unsafe("select place from qx_control_inventory_catalog where jsonb_array_length(items)>0")).map((r:any)=>r.place));
  const canOpenForm=(r:any)=>r.kind==='SERVICE_COUNT'?inventoryReady.has(r.place):r.kind!=='CART_CHECK'||places.some((p:any)=>p.key===r.place&&p.checkItems?.length>0);
  const eligible=schedules.filter((r:any)=>r.active&&!r.legacy&&r.days.includes(week)&&registerable(r)&&mm(r.at)<=mm(time));
  const [done,skips,pending]=await Promise.all([
   sql.unsafe("select place,kind,slot_key,shift,data->>'frequency' as frequency from qx_control_records where day=$1",[day]),
   sql.unsafe('select schedule from qx_control_bypass where actor_id=$1 and day=$2',[s.uid,day]),
   access.review?sql.unsafe("select count(*)::int as n from qx_control_records where kind='CLEAN_AREA' and review is null and actor_id<>$1 and day in(select day from qx_control_chiefs where user_id=$1) and place=any($2::text[])",[s.uid,await scope('review')]):[{n:0}]
  ]);
  const alerts=eligible.filter((r:any)=>!done.some((d:any)=>d.place===r.place&&d.kind===r.kind&&(r.shift?d.shift===r.shift:d.slot_key===r.id)))
   .map((r:any)=>({id:r.id,place:r.place,kind:r.kind,shift:r.shift,at:r.at,late:mm(time)>mm(r.at)+r.window,blocking:r.blocking&&canOpenForm(r),bypassed:skips.some((b:any)=>b.schedule===r.id)}));
  if(url.searchParams.has('alerts'))return json({alerts,reviewCount:pending[0]?.n||0,access,day});
  return json({site:{id:site.id,name:site.name},name,access,places:places.filter((p:any)=>access.config||actionsList.some(a=>can(p,a))).map((p:any)=>({...p,access:Object.fromEntries(actionsList.map(a=>[a,can(p,a)]))})),schedules:access.config?schedules:schedules.filter((r:any)=>r.active&&!r.legacy&&registerable(r)),users:access.config&&users?await users():[],grants:access.config?await sql.unsafe('select place,user_id as "userId",actions from qx_control_grants order by place,user_id'):[],alerts,reviewCount:pending[0]?.n||0,chief,chiefs:access.config?await chiefs():[],checkItems:[],day,time});
 }
 if(path==='inventory-catalog'&&req.method==='GET'){
  const p=await getPlace(clean(url.searchParams.get('place'),100));
  if(!p?.active||p.type!=='AREA'||!allows(p,'SERVICE_COUNT')||!(can(p,'record')||access.config))return err('Inventario no disponible.',403);
  return json(await catalog(p.key));
 }
 if(path==='indicators'&&req.method==='GET'){
  if(!access.export)return err('No tiene permiso para consultar indicadores.',403);
  const month=clean(url.searchParams.get('month'),7),key=clean(url.searchParams.get('place'),100);
  if(!iso(month+'-01'))return err('Selecciona un mes válido.');
  if(key&&!can(await getPlace(key),'export'))return err('No tiene permiso para esta ubicación.',403);
  const places=(await listPlaces()).filter((p:any)=>can(p,'export')&&(!key||p.key===key));
  const rows=await sql.unsafe(`select id,place,kind,day,stamp,shift,slot_key,data,review from qx_control_records
   where day between $1 and $2 and place=any($3::text[])`,[month+'-01',month+'-31',places.map((p:any)=>p.key)]);
  const applicable=(await scheduleRows()).filter((r:any)=>r.active&&activeShift(r.kind,r.shift)&&places.some((p:any)=>p.active&&p.key===r.place&&allows(p,r.kind)));
  let scheduled=0,onTime=0,pending=0;
  const [year,mo]=month.split('-').map(Number),end=new Date(Date.UTC(year,mo,0)).getUTCDate();
  for(let n=1;n<=end;n++){
   const d=month+'-'+String(n).padStart(2,'0');
   if(d>day)break;
   const dow=new Date(d+'T12:00:00Z').getUTCDay();
   for(const r of applicable){
    if(!r.days.includes(dow)||d===day&&mm(time)<mm(r.at))continue;
    scheduled++;
    const done=rows.find((a:any)=>a.place===r.place&&a.kind===r.kind&&a.day===d&&(r.shift?a.shift===r.shift:a.slot_key===r.id));
    if(!done)pending++;
    else if(mm(done.stamp)>=mm(r.at)&&mm(done.stamp)<=mm(r.at)+r.window)onTime++;
   }
  }
  const cleaned=rows.filter((r:any)=>r.kind==='CLEAN_AREA'),env=rows.filter((r:any)=>envKinds.has(r.kind)&&typeof r.data?.outside==='boolean'),checked=rows.filter((r:any)=>r.kind==='CART_CHECK');
  return json({basis:'Horarios vigentes proyectados al periodo. Los cambios históricos de horario no se reconstruyen.',totals:{scheduled,onTime,pending,
   cleaned:cleaned.length,validated:cleaned.filter((r:any)=>r.review?.status==='VALIDATED').length,measured:env.length,outside:env.filter((r:any)=>r.data.outside).length,checked:checked.length,checkNC:checked.filter((r:any)=>r.data?.sealStatus==='NC'||r.data?.seal?.toUpperCase()==='NC'||r.data?.items?.some((k:any)=>k.status==='NC')).length}});
 }
 if(path==='records'&&req.method==='GET'){
  const id=url.searchParams.get('id');
  if(id){
   const r=uuid(id)?await getRecord(id):null;
   if(!await visible(r))return err('Registro no disponible.',404);
   const amendments=await sql.unsafe('select id,actor,role,day,stamp as time,note,signature from qx_control_amendments where record_id=$1 order by day,stamp,id limit 100',[r.id]);
   return json({record:{...pack(r,true),amendments,canAmend:r.actor_id===s.uid&&can(await getPlace(r.place),recorder(r.kind))}});
  }
  const rows=await selectRecords(Object.fromEntries(url.searchParams));
  return rows==='limited'?err('Filtra por tipo y área para consultar tantos registros.',422):rows?json({records:rows}):err('Selecciona un mes válido.');
 }
 if(path==='evidence'&&req.method==='GET'){
  const id=url.searchParams.get('id');const r=uuid(id)?await getRecord(id!):null;
  if(!await visible(r)||!r.photo)return err('Evidencia no disponible.',404);
  await audit(s,'VER EVIDENCIA CONTROL','CONTROL OPERATIVO',r.id,r.kind);
  return json({photo:r.photo});
 }
 if(req.method!=='POST')return err('Ruta no disponible.',404);
 const b=await body(req);if(!b)return err('Formulario inválido o demasiado grande.');
 if(path==='export'){
  if(!access.export)return err('No tiene permiso para exportar.',403);
  if(!kinds.includes(b.kind))return err('Selecciona un formato.');
  const rows=await selectRecords(b,true);
  if(rows==='forbidden')return err('No tiene permiso para exportar esta ubicación.',403);
  if(!rows||rows==='limited')return err('Selecciona un mes y filtra por ubicación si hay muchos registros.',422);
  await audit(s,'EXPORTAR CONTROL','CONTROL OPERATIVO','',b.kind+' '+b.month);
  return json({records:rows});
 }
 if(path==='amendments'){
  const r=uuid(b.id)?await getRecord(b.id):null;
  if(!r||r.actor_id!==s.uid||!can(await getPlace(r.place),recorder(r.kind)))return err('Solo el autor autorizado puede firmar una rectificación de este registro.',403);
  const note=clean(b.note,1000),signature=parseImage(b.signature,130_000);
  if(!note||!signature)return err('Escribe qué se rectifica y el motivo, y firma manualmente.');
  const count=(await sql.unsafe('select count(*)::int as n from qx_control_amendments where record_id=$1',[r.id]))[0];
  if(count?.n>=100)return err('Se alcanzó el límite de rectificaciones.',409);
  const id=randomUUID();
  await sql.unsafe('insert into qx_control_amendments(id,record_id,actor_id,actor,role,day,stamp,note,signature) values($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id,r.id,s.uid,name,role,day,time,note,signature]);
  await audit(s,'RECTIFICAR CONTROL','CONTROL OPERATIVO',r.id,id);
  return json({ok:true,id},201);
 }
 if(path==='inventory-catalog'){
  if(!access.config)return err('Solo coordinación autorizada puede definir el inventario.',403);
  const p=await getPlace(clean(b.place,100));
  if(!p?.active||p.type!=='AREA'||!allows(p,'SERVICE_COUNT'))return err('Selecciona un área con inventario.');
  if(!Array.isArray(b.items)||!b.items.length||b.items.length>100||(b.revision!==''&&!uuid(b.revision)))return err('Revisa las líneas de inventario y su versión.');
  const old=await catalog(p.key);
  if(old.revision!==b.revision)return err('El inventario cambió. Ábrelo de nuevo antes de guardar.',409);
  const ids=new Set(),keys=new Set(),items=[];
  for(const r of b.items){
   const name=clean(r?.name,140),unit=clean(r?.unit,40),required=r?.required,id=r?.id??randomUUID(),key=norm(name)+'|'+norm(unit);
   if(!name||!unit||!number(required,0,1e7)||!uuid(id)||ids.has(id)||keys.has(key)||(r?.id!=null&&!old.items.some((i:any)=>i.id===id)))return err('Cada insumo requiere nombre, unidad, cantidad esperada y una referencia única.');
   ids.add(id);keys.add(key);items.push({id,name,unit,required});
  }
  const revision=randomUUID();
  const saved=old.revision?await sql.unsafe('update qx_control_inventory_catalog set revision=$2,items=$3::jsonb,updated_by=$4,updated_at=now() where place=$1 and revision=$5 returning revision',[p.key,revision,JSON.stringify(items),s.uid,old.revision]):await sql.unsafe('insert into qx_control_inventory_catalog(place,revision,items,updated_by) values($1,$2,$3::jsonb,$4) on conflict do nothing returning revision',[p.key,revision,JSON.stringify(items),s.uid]);
  if(!saved.length)return err('El inventario cambió. Ábrelo de nuevo.',409);
  await audit(s,'CONFIGURAR CATÁLOGO DE INVENTARIO','CONTROL OPERATIVO',p.key,revision);
  return json({revision,items});
 }
 if(path==='chief'){
  if(!access.config)return err('No puede asignar el jefe del turno.',403);
  const chosen=(await chiefs()).find((p:any)=>p.id===b.userId);
  if(!chosen)return err('Selecciona un enfermero profesional activo.');
  await sql.unsafe('insert into qx_control_chiefs(day,user_id,name) values($1,$2,$3) on conflict(day) do update set user_id=excluded.user_id,name=excluded.name',[day,chosen.id,chosen.name]);
  await audit(s,'ASIGNAR JEFE CONTROL','CONTROL OPERATIVO','',day+' '+chosen.id);
  return json({ok:true});
 }
 if(path==='grants'){
  if(!access.config||!users)return err('No tiene permiso para administrar accesos.',403);
  const place=await getPlace(b.place);
  if(!place||!Array.isArray(b.actions)||b.actions.some((a:any)=>!actionsList.includes(a))||!(await users()).some((u:any)=>u.id===b.userId))return err('Selecciona un usuario activo de esta sede y acciones válidas.');
  const actions=[...new Set(b.actions)];
  if(actions.length)await sql.unsafe('insert into qx_control_grants(place,user_id,actions) values($1,$2,$3::jsonb) on conflict(place,user_id) do update set actions=excluded.actions',[place.key,b.userId,JSON.stringify(actions)]);
  else await sql.unsafe('delete from qx_control_grants where place=$1 and user_id=$2',[place.key,b.userId]);
  await audit(s,'CONFIGURAR PERMISO DE AREA','CONTROL OPERATIVO',place.key,b.userId+' '+actions.join(','));
  return json({ok:true});
 }
 if(path==='places'){
  if(!access.config)return err('No puede configurar lugares.',403);
  const places=await listPlaces(),existing=places.find((p:any)=>p.key===b.key);
  if(b.key&&!existing)return err('Ubicación no disponible.',404);
  const type=existing?.type||b.type,name=clean(b.name,100),location=clean(b.location,100),limits=limitSet(b.limits);
  if(!name||!['AREA','CART'].includes(type)||limits===undefined||type==='CART'&&!location)return err('Verifica nombre, ubicación y límites.');
  const items=Array.isArray(b.checkItems)?b.checkItems.map((x:any)=>clean(x,100)):[];
  if(items.length>25||items.some((x:string)=>!x)||new Set(items.map(norm)).size!==items.length||type==='AREA'&&items.length)return err('Verifica los criterios del carro; no pueden repetirse.');
  const enabled=b.kinds??existing?.kinds??[];
  if(!Array.isArray(enabled)||enabled.some((k:any)=>!kinds.includes(k)||cartKinds.has(k)!==(type==='CART')))return err('Selecciona módulos válidos para la ubicación.');
  if(places.some((p:any)=>p.key!==existing?.key&&p.type===type&&p.active&&norm(p.name)===norm(name)))return err('Ese nombre ya está en uso.',409);
  const key=existing?.key||randomUUID();
  await sql.unsafe(`insert into qx_control_places(key,name,type,location,limits,check_items,active,kinds,restricted)
   values($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7,$8::jsonb,$9) on conflict(key) do update set name=excluded.name,location=excluded.location,limits=excluded.limits,check_items=excluded.check_items,active=excluded.active,kinds=excluded.kinds,restricted=excluded.restricted`,
   [key,name,type,location,limits?JSON.stringify(limits):null,JSON.stringify(items),b.active!==false,JSON.stringify([...new Set(enabled)]),b.restricted===undefined?Boolean(existing?.restricted):b.restricted===true]);
  await audit(s,'CONFIGURAR UBICACION CONTROL','CONTROL OPERATIVO',key,type);
  return json({ok:true,key});
 }
 if(path==='schedules'){
  if(!access.config)return err('No puede programar registros.',403);
  const {place,kind,at,window,days}=b,shift=shifts.has(kind)?b.shift:'',rules=await scheduleRows();
  const match=(await listPlaces()).find((p:any)=>p.key===place&&p.active);
  if(!match||!kinds.includes(kind)||!allows(match,kind)||!activeShift(kind,shift)||cartKinds.has(kind)!==(match.type==='CART')||!hh(at)||!Number.isInteger(window)||window<1||window>720||!Array.isArray(days)||!days.length||days.some((d:any)=>!Number.isInteger(d)||d<0||d>6)||mm(at)+window>=1440)return err('Verifica ubicación, hora, días y ventana (dentro del mismo día).');
  if(b.active!==false&&b.blocking===true&&kind==='SERVICE_COUNT'&&!(await catalog(place)).items.length)return err('Define el inventario antes de activar el aviso obligatorio.');
  if(b.active!==false&&b.blocking===true&&kind==='CART_CHECK'&&!match.checkItems?.length)return err('Configura primero la lista de chequeo del carro.');
  if(b.id&&!rules.some((r:any)=>r.id===b.id))return err('Horario no disponible.',404);
  if(b.active!==false&&rules.some((r:any)=>r.id!==b.id&&r.active&&r.place===place&&r.kind===kind&&days.some((d:number)=>r.days.includes(d))&&(shifts.has(kind)?r.shift===shift:Math.min(mm(at)+window,mm(r.at)+r.window)>=Math.max(mm(at),mm(r.at)))))return err('Hay otra franja activa que coincide.',409);
  const id=b.id||randomUUID();
  await sql.unsafe(`insert into qx_control_schedule(id,place,kind,start_at,window_min,days,blocking,active,shift)
   values($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9) on conflict(id) do update set place=excluded.place,kind=excluded.kind,start_at=excluded.start_at,window_min=excluded.window_min,days=excluded.days,blocking=excluded.blocking,active=excluded.active,shift=excluded.shift`,
   [id,place,kind,at,window,JSON.stringify([...new Set(days)]),b.blocking===true,b.active!==false,shift]);
  await audit(s,'PROGRAMAR REGISTRO CONTROL','CONTROL OPERATIVO',id,kind+' '+at);
  return json({ok:true,id});
 }
 if(path==='bypass'){
  const schedule=(await scheduleRows()).find((r:any)=>r.id===b.id&&r.active&&r.days.includes(week)&&mm(r.at)<=mm(time)&&r.blocking&&activeShift(r.kind,r.shift));
  const note=clean(b.note,500);
  if(!access.config||!schedule||!can(await getPlace(schedule.place),recorder(schedule.kind))||!note)return err('El aplazamiento requiere un horario aplicable y su motivo.');
  const rows=await sql.unsafe('insert into qx_control_bypass(actor_id,schedule,day,note) values($1,$2,$3,$4) on conflict do nothing returning schedule',[s.uid,schedule.id,day,note]);
  if(rows.length)await audit(s,'APLAZAR REGISTRO CONTROL','CONTROL OPERATIVO',schedule.id,note);
  return json({ok:true});
 }
 if(path==='review'){
  if(!access.review)return err('No puede validar aseos.',403);
  const r=uuid(b.id)?await getRecord(b.id):null;
  if(!r||r.kind!=='CLEAN_AREA'||!can(await getPlace(r.place),'review')||(await loadChief(r.day))?.id!==s.uid)return err('La validación corresponde al jefe asignado a esa sede y fecha.',403);
  if(r.actor_id===s.uid)return err('El auxiliar que registra no puede validar su propio aseo.',403);
  const status=b.status,note=clean(b.note,500),signature=status==='VALIDATED'?parseImage(b.signature,130_000):'';
  if(!['VALIDATED','RETURNED'].includes(status)||status==='VALIDATED'&&!signature||status==='RETURNED'&&!note)return err('Para validar se requiere firma; para devolver, motivo.');
  const review={status,note,signature,actorId:s.uid,actor:name,role,day,time};
  const rows=await sql.unsafe('update qx_control_records set review=$2::jsonb where id=$1 and review is null returning id',[r.id,JSON.stringify(review)]);
  if(!rows.length)return err('El aseo ya fue revisado; el registro se conserva.',409);
  await audit(s,status==='VALIDATED'?'VALIDAR ASEO':'DEVOLVER ASEO','CONTROL OPERATIVO',r.id,note);
  return json({ok:true,review:{status,note,actor:name,role,day,time,signature}});
 }
 if(path!=='records')return err('Ruta no disponible.',404);
 const {kind}=b;if(!kinds.includes(kind)||!canRegister(kind))return err('No puede registrar este control.',403);
 const found=(await listPlaces()).find((p:any)=>p.key===b.place&&p.active);
 if(!found||cartKinds.has(kind)!==(found.type==='CART')||!allows(found,kind))return err('Selecciona una ubicación válida.');
 if(!can(found,recorder(kind)))return err('No tiene permiso para registrar en esta ubicación.',403);
 const signature=parseImage(b.signature,130_000),input=b.data;
 if(!signature||!uuid(b.clientKey)||!input||typeof input!=='object'||Array.isArray(input))return err('Verifica el registro y firma manualmente.');
 const replay=await sql.unsafe('select id,place,kind from qx_control_records where actor_id=$1 and client_key=$2',[s.uid,b.clientKey]);
 if(replay.length)return replay[0].place===found.key&&replay[0].kind===kind?json({ok:true,id:replay[0].id}):err('Esa referencia de guardado ya se usó en otro registro.',409);
 const shift=shifts.has(kind)?input.shift:'';
 if(!activeShift(kind,shift))return err('Selecciona el turno '+duties(kind).join(', ')+'.');
 let data:any,photo='',slotKey='';
 const rules=(await scheduleRows()).filter((r:any)=>r.place===found.key&&r.kind===kind&&r.active&&r.days.includes(week)&&(!shifts.has(kind)||r.shift===shift));
 const chosen=rules.find((r:any)=>r.id===input.slot)||(!input.slot&&shift?rules[0]:null);
 if(input.slot&&!chosen)return err('La franja ya no está habilitada.');
 if(chosen&&mm(time)<mm(chosen.at))return err('Todavía no abre la franja.');
 if(chosen)slotKey=chosen.id;
 if(rules.length&&!chosen)return err('Selecciona la franja habilitada.');
 if(envKinds.has(kind)){
  if(!number(input.temp,-100,100)||!number(input.humidity,0,100))return err('Ingresa temperatura y humedad válidas.');
  const limits=found.limits||null,note=clean(input.note,700);
  const outside=limits?(input.temp<limits.tempMin||input.temp>limits.tempMax||input.humidity<limits.humidityMin||input.humidity>limits.humidityMax):null;
  if(outside&&!note)return err('Escribe el reporte de la lectura fuera de rango.');
  data={temp:input.temp,humidity:input.humidity,limits,outside,note,slot:chosen?.at||''};
  slotKey=slotKey||'SIN_FRANJA';
 }else if(kind==='CLEAN_AREA'||kind==='CLEAN_CART'){
  const frequency=input.frequency;
  if(!['RUTINARIO','CIERRE','TERMINAL'].includes(frequency))return err('Selecciona un aseo rutinario, de cierre o terminal.');
  const worker=kind==='CLEAN_AREA'?clean(input.worker,150):name;
  if(!worker)return err('Indica quién hizo el aseo en Servicios Generales.');
  data={worker,frequency};
 }else if(kind==='CART_CHECK'){
  const seal=clean(input.seal,80),sealStatus=input.sealStatus,note=clean(input.note,650);
  const expected=found.checkItems||[],items=input.items;
  if(!expected.length)return err('Configura la lista de chequeo del carro antes de registrar.');
  if(!Array.isArray(items)||items.length!==expected.length||!expected.every((n:string)=>items.filter(x=>x?.name===n&&['C','NC'].includes(x.status)).length===1))return err('Registra C o NC para cada criterio vigente.');
  if(!['C','NC'].includes(sealStatus)||!seal||['C','NC'].includes(seal.toUpperCase())||(sealStatus==='C'&&seal.toUpperCase()==='SIN SELLO')||((sealStatus==='NC'||items.some(x=>x.status==='NC'))&&!note))return err('Registra C/NC del candado, el número de sello (o SIN SELLO si falta) y reporta todo incumplimiento.');
  photo=parseImage(b.photo,1_400_000,true);
  if(!photo)return err('Adjunta una foto válida de la evidencia, en JPG o PNG.');
  data={seal,sealStatus,items:expected.map((n:string)=>({name:n,status:items.find(x=>x.name===n).status})),note};
  slotKey='DIARIO';
 }else if(kind==='SERVICE_COUNT'){
  const inventory=await catalog(found.key);
  if(!inventory.items.length)return err('Coordinación aún no ha definido el inventario de esta área.',409);
  if(input.catalogRevision!==inventory.revision)return err('El inventario cambió. Abre el conteo otra vez antes de firmar.',409);
  if(!Array.isArray(input.items)||input.items.length!==inventory.items.length)return err('Registra la cantidad encontrada de cada insumo.');
  const counts=new Map<string,number>();
  for(const row of input.items){
   if(!uuid(row?.id)||!number(row.count,0,1e7)||counts.has(row.id)||Object.keys(row).some(k=>k!=='id'&&k!=='count'))return err('Registra solo las cantidades encontradas, una por insumo.');
   counts.set(row.id,row.count);
  }
  if(inventory.items.some((row:any)=>!counts.has(row.id)))return err('El conteo no corresponde al catálogo vigente.');
  data={catalogRevision:inventory.revision,items:inventory.items.map((row:any)=>({...row,count:counts.get(row.id),lot:'',expiry:'',note:''}))};
 }else if(countKinds.has(kind)){
  if(!Array.isArray(input.items)||!input.items.length||input.items.length>100)return err('Agrega entre 1 y 100 líneas de inventario.');
  const nextDate=clean(input.nextDate,10),oldSeal=clean(input.oldSeal,80),newSeal=clean(input.newSeal,80),coName=clean(input.coName,150),coSignature=input.coSignature?parseImage(input.coSignature,130_000):'';
  if(nextDate&&(!iso(nextDate)||nextDate<day)||kind==='CART_COUNT'&&(!nextDate||!oldSeal||!newSeal||oldSeal===newSeal)||Boolean(coName)!==Boolean(coSignature)||coName&&norm(coName)===norm(name))return err('Verifica la fecha, el cambio de sello y la firma del segundo responsable.');
  const items=[],pairs=new Set();
  for(const i of input.items){
   const itemName=clean(i?.name,140),lot=clean(i?.lot,80),expiry=clean(i?.expiry,10),note=clean(i?.note,340),unit=clean(i?.unit,40),pair=norm(itemName)+'|'+norm(unit)+'|'+norm(lot);
   if(!itemName||!number(i.count,0,1e7)||!(i.required===null||i.required===undefined||number(i.required,0,1e7))||expiry&&!iso(expiry)||pairs.has(pair))return err('Revisa cantidades, vencimientos y líneas duplicadas por referencia/lote.');
   pairs.add(pair);items.push({name:itemName,count:i.count,required:i.required??null,lot,expiry,note,unit});
  }
  const targets=new Map<string,number>();
  for(const i of items){
   const k=norm(i.name)+'|'+norm(i.unit);
   if(i.required==null)continue;
   if(targets.has(k)&&targets.get(k)!==i.required)return err('Usa una sola cantidad requerida por referencia y unidad.');
   if(targets.has(k))i.required=null;else targets.set(k,i.required);
  }
  data={items,nextDate,oldSeal:kind==='CART_COUNT'?oldSeal:'',newSeal:kind==='CART_COUNT'?newSeal:'',note:clean(input.note,650),coName,coSignature};
 }else return err('Registro no disponible.');
 if(shift){data.shift=shift;if(threeShifts.has(kind))data.shiftScheme='MTN';slotKey='V03:'+shift;}
 const id=randomUUID();
 const rows=await sql.unsafe(`insert into qx_control_records(id,kind,place,place_name,day,stamp,actor_id,actor,role,signature,data,photo,client_key,slot_key,shift)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11::jsonb,$12,$13,$14,$15) on conflict do nothing returning id`,[id,kind,found.key,found.name,day,time,s.uid,name,role,signature,JSON.stringify(data),photo,b.clientKey,slotKey,shift]);
 if(!rows.length){const existing=(await sql.unsafe('select id,place,kind from qx_control_records where actor_id=$1 and client_key=$2',[s.uid,b.clientKey]))[0];return existing&&existing.place===found.key&&existing.kind===kind?json({ok:true,id:existing.id}):err('Esa lectura o revisión diaria ya fue registrada.',409);}
 await audit(s,'REGISTRAR CONTROL','CONTROL OPERATIVO',id,kind);
 return json({ok:true,id},201);
}
