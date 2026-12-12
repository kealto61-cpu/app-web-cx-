import {createHash} from 'node:crypto';
// Additive programming workspace; the legacy operational board remains authoritative for cases.
const SESSION_ROLE = 'PROGRAMACION_VER';
const EDIT_ROLE = 'PROGRAMACION_EDITAR';
const formatKey = 'FORMATO PROGRAMA QUIRURGICO';
const gridState = 'PROGRAMADO';
export const programmingSchema = `
create table if not exists qx_program_patient(
 document text primary key, name text not null, phone text not null default '',
 sex text not null default '', updated_at timestamptz not null default now()
);
create table if not exists qx_program_slot(
 id text primary key, day text not null, room text not null, specialist text not null,
 specialty text not null default '', start_time text not null, end_time text not null
);
create index if not exists qx_program_slot_day_idx on qx_program_slot(day, room, start_time);
create table if not exists qx_program_publication_template(
 digest text primary key, data jsonb not null
);
create table if not exists qx_program_publication(
 day text not null, revision integer not null, issued_at text not null,
 issued_by text not null, reason text not null default '', snapshot jsonb not null,
 template_digest text references qx_program_publication_template(digest),
 primary key(day,revision)
);
`;
export const PROGRAM_COLUMNS = ['hora','paciente','documento','procedimiento','cups','especialidad','especialista','qno','tipoAtencion','tiempoQx','estado','recursos','observaciones','cama'];
export const programDefaults = {title:'Programa quirúrgico',institution:'',code:'',version:'',publishedDate:'',gridTitle:'Malla de especialistas',gridCode:'',gridVersion:'',gridPublishedDate:'',orientation:'landscape',color:'#293b55',paper:'letter',includeCancelled:false,separateRooms:true,columns:['hora','paciente','procedimiento','especialista','qno'],template:null,gridTemplate:null};
function bounded(raw: any, n: number) {return typeof raw === 'string' ? raw.trim().slice(0,n) : '';}
export function isProgramDay(day: string) {
 if(!/^\d{4}-\d{2}-\d{2}$/.test(day))return false;
 const d=new Date(day+'T12:00:00Z');return Number.isFinite(+d)&&d.toISOString().slice(0,10)===day;
}
export function programMinute(raw: string) {
 return /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(raw)?Number(raw.slice(0,2))*60+Number(raw.slice(3)):NaN;
}
const upper = (s: string)=>s.toLocaleUpperCase('es-CO');
const insensitive=(s:string)=>upper(s).normalize('NFD').replace(/[\u0300-\u036f]/g,'');
export function normalizeProgramFormat(a: any) {
 if(!a||typeof a!=='object'||Array.isArray(a))return null;
 const col=Array.isArray(a.columns)?[...new Set(a.columns.filter((c:any)=>PROGRAM_COLUMNS.includes(c)))]:null;
 if(!col?.length)return null;
 const fields=['title','institution','code','version','publishedDate','gridTitle','gridCode','gridVersion','gridPublishedDate'];
 const clean={...programDefaults,...Object.fromEntries(fields.map(k=>[k,bounded(a[k],120)])),columns:col,orientation:a.orientation==='portrait'?'portrait':'landscape',color:typeof a.color==='string'&&/^#[0-9a-f]{6}$/i.test(a.color)?a.color:programDefaults.color,paper:a.paper==='a4'?'a4':'letter',includeCancelled:a.includeCancelled===true,separateRooms:a.separateRooms!==false,template:null as any,gridTemplate:null as any};
 clean.title ||= programDefaults.title; clean.gridTitle ||= programDefaults.gridTitle;
 for(const key of ['template','gridTemplate'] as const){
  if(a[key]===undefined||a[key]===null)continue;
  const t=a[key];
  const encoded=bounded(t.base64,2800001);
  if(encoded.length>2796204||!/^JVBERi0[a-zA-Z0-9+/]*={0,2}$/.test(encoded)||encoded.length%4)return null;
  const inset=(v:any,def:number,limit:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(v,limit)):def;
  clean[key]={base64:encoded,name:bounded(t.name,120),top:inset(t.top,38,145),left:inset(t.left,10,45),right:inset(t.right,10,45),bottom:inset(t.bottom,12,65)};
 }
 return clean;
}
export async function schedulingConflict(db:any,mapCase:any,item:any,except='') {
 const day=item.fecha,time=item.hora,room=upper(item.qno||''),start=programMinute(time);
 const duration=(v:any)=>Math.min(1440,Math.max(1,Number(v)||1)),end=start+duration(item.tiempoQx);
 if(end>1440)return 'El procedimiento terminaría después de la medianoche. Revise el horario.';
 const nearby=await db.unsafe('select payload from qx_cases where surgery_date=$1 and case_id<>$2',[day,except]);
 for(const r of nearby){
  const c=mapCase(r.payload),a=programMinute(String(c.hora||'').slice(0,5));
  if(c.estado==='CANCELADO'||!(a<end&&a+duration(c.tiempoQx)>start))continue;
  if(c.documento&&c.documento===item.documento)return 'El paciente ya tiene un caso que se cruza con este horario.';
  if(room&&upper(c.qno)===room)return 'El quirófano ya tiene un caso que se cruza con este horario.';
  if(c.especialista&&item.especialista&&insensitive(c.especialista)===insensitive(item.especialista))return 'El especialista ya tiene un caso en ese horario.';
 }
 const reservations=room?await db.unsafe('select specialist,start_time,end_time from qx_program_slot where day=$1 and room=$2',[day,room]):[];
 if(reservations.length&&!reservations.some((r:any)=>insensitive(r.specialist)===insensitive(item.especialista)&&programMinute(r.start_time)<=start&&programMinute(r.end_time)>=end))return 'El caso no cabe en un bloque del especialista para esa sala.';
 return null;
}
export async function handleProgrammingWorkspace(req:Request,url:URL,d:any) {
 const {sql,s,permissions,hasPermission,permissionDenied,json,body,readSystemConfig,operationalConfig,mapCase,outbox,audit,nowBog,randomUUID}=d;
 const p=url.pathname.split('/').at(-1), read=req.method==='GET';
 const origin=req.headers.get('origin');
 if(!read&&origin){
  let matches=false;
  try {const actual=new URL(origin);matches=(actual.protocol==='https:'||actual.protocol==='http:')&&actual.host===url.host;} catch {}
  if(!matches)return json({error:'Origen de solicitud no autorizado.'},403);
 }
 const canEdit=hasPermission(permissions,EDIT_ROLE);
 if(!(canEdit||hasPermission(permissions,SESSION_ROLE)))return permissionDenied(SESSION_ROLE);
 if(!read&&!canEdit&&p!=='print')return permissionDenied(EDIT_ROLE);
 if(p==='format'){
  if(read)return json({format:await readSystemConfig(formatKey,programDefaults),canConfigure:s.role==='SUPERADMIN'});
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  if(s.role!=='SUPERADMIN')return permissionDenied('SUPERADMIN');
  if(Number(req.headers.get('content-length'))>5800000)return json({error:'Cada PDF debe pesar menos de 2 MB.'},413);
  const format=normalizeProgramFormat(await body(req));
  if(!format)return json({error:'Seleccione columnas o compruebe que la plantilla sea PDF y no supere 2 MB.'},400);
  const stored={'PARÁMETRO':formatKey,'VALOR':JSON.stringify(format),'ACTUALIZADO EN':nowBog(),'ACTUALIZADO POR':s.user||''};
  await sql.unsafe('insert into qx_system_config(param,payload) values($1,$2::jsonb) on conflict(param) do update set payload=excluded.payload,updated_at=now()',[formatKey,JSON.stringify(stored)]);
  await audit(s,'ACTUALIZAR FORMATO','PROGRAMACIÓN','','Identidad y formato de impresión');
  return json({ok:true,format,canConfigure:true});
 }
 if(p==='publication'){
  const b=read?{}:await body(req);
  const day=read?url.searchParams.get('date')||'':bounded(b?.date,16);
  if(!isProgramDay(day))return json({error:'Seleccione una fecha válida.'},400);
  const history=async(db=sql)=>await db.unsafe('select revision,issued_at as "issuedAt",issued_by as "issuedBy",reason from qx_program_publication where day=$1 order by revision desc',[day]);
  if(read){
   const versions=await history(),selected=Number(url.searchParams.get('revision')||versions[0]?.revision||0);
   if(!versions.length)return json({versions,publication:null});
   if(!Number.isSafeInteger(selected)||selected<1)return json({error:'Revisión inválida.'},400);
   const result=await sql.unsafe(`select p.revision,p.issued_at as "issuedAt",p.issued_by as "issuedBy",p.reason,p.snapshot,t.data as template
    from qx_program_publication p left join qx_program_publication_template t on t.digest=p.template_digest where p.day=$1 and p.revision=$2`,[day,selected]);
   const found=result[0];
   if(!found)return json({error:'No existe esa revisión.'},404);
   const {snapshot,template,...metadata}=found;
   return json({versions,publication:{...metadata,...snapshot,format:{...snapshot.format,template:template||null}}});
  }
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const reason=bounded(b?.reason,300),expected=b?.expectedRevision;
  if(!Number.isSafeInteger(expected)||expected<0)return json({error:'Actualice el programa publicado antes de continuar.'},400);
  const current=await readSystemConfig(formatKey,programDefaults),format=normalizeProgramFormat(current)||programDefaults;
  const {template,gridTemplate,...print}=format,rooms=(await operationalConfig()).qnos,issuedAt=nowBog(),issuedBy=bounded(s.name||s.user,120);
  const result:any=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_program_publication in share row exclusive mode');
   const previous=(await history(tx))[0];
   if(Number(previous?.revision||0)!==expected)return {status:409,error:'Ya se publicó otra revisión. Actualice antes de publicar.'};
   if(previous&&!reason)return {status:400,error:'Indique el motivo de la nueva revisión.'};
   const source=await tx.unsafe('select payload from qx_cases where surgery_date=$1 order by surgery_time,case_id',[day]);
   const cases=source.map((r:any)=>mapCase(r.payload)).filter((c:any)=>format.includeCancelled||c.estado!=='CANCELADO');
   if(!cases.length)return {status:400,error:'No hay casos para publicar en esa fecha.'};
   const revision=expected+1;
   // Keep only the print view and stable routing information; never snapshot tracking tokens or attachments.
   const keys=[...new Set(['fecha','hora','paciente','procedimiento','especialista','qno','estado',...print.columns])];
   const rows=cases.map((c:any)=>Object.fromEntries(keys.map(k=>[k,c[k]??''])));
   const snapshot={date:day,rooms,format:{...print,issueLabel:'Rev. '+revision+' · Emitido '+issuedAt},rows};
   const templateJson=template?JSON.stringify(template):null;
   const digest=templateJson?createHash('sha256').update(templateJson).digest('hex'):null;
   if(digest)await tx.unsafe('insert into qx_program_publication_template(digest,data) values($1,$2::jsonb) on conflict do nothing',[digest,templateJson]);
   await tx.unsafe('insert into qx_program_publication(day,revision,issued_at,issued_by,reason,snapshot,template_digest) values($1,$2,$3,$4,$5,$6::jsonb,$7)',[day,revision,issuedAt,issuedBy,reason,JSON.stringify(snapshot),digest]);
   return {revision};
  });
  if(result.error)return json({error:result.error},result.status);
  await audit(s,'PUBLICAR PROGRAMA','PROGRAMACIÓN','',day+' · Rev. '+result.revision);
  return json({ok:true,revision:result.revision},201);
 }
 if(p==='patient'){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const b=read?Object.fromEntries(url.searchParams):await body(req);
  const document=bounded(b.document,64);
  if(!/^[\p{L}\p{N}][\p{L}\p{N} .-]{2,31}$/u.test(document))return json({error:'Ingrese el documento completo.'},400);
  if(read){
   const r=await sql.unsafe('select document,name,phone,sex from qx_program_patient where document=$1',[document]);
   if(r.length)return json({patient:r[0]});
   const archived=await sql.unsafe('select payload from qx_cases where document=$1 order by updated_at desc limit 1',[document]);
   const x=archived[0]?mapCase(archived[0].payload):null;
   return json({patient:x?{document:x.documento,name:x.paciente,phone:x.telefono,sex:x.sexo}:null});
  }
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const name=upper(bounded(b.name,160)),phone=bounded(b.phone,40),sex=bounded(b.sex,24);
  if(!name)return json({error:'Ingrese el nombre completo.'},400);
  await sql.unsafe('insert into qx_program_patient(document,name,phone,sex) values($1,$2,$3,$4) on conflict(document) do update set name=excluded.name,phone=excluded.phone,sex=excluded.sex,updated_at=now()',[document,name,phone,sex]);
  await audit(s,'ACTUALIZAR FICHA','PROGRAMACIÓN','','Ficha de paciente');
  return json({ok:true,patient:{document,name,phone,sex}});
 }
 if(p==='rooms'&&req.method==='POST'){
  if(s.role!=='SUPERADMIN')return permissionDenied('SUPERADMIN');
  const b=await body(req), rooms=Array.isArray(b.rooms)?[...new Set(b.rooms.map((q:any)=>upper(bounded(q,41))).filter(Boolean))] as string[]:null;
  if(!rooms?.length||rooms.length>20||rooms.some(q=>q.length<3||q.length>40))return json({error:'Ingrese entre 1 y 20 nombres de quirófano válidos.'},400);
  await d.writeSystemConfig(s,'QNO HABILITADOS',rooms);
  return json(await operationalConfig());
 }
 if(p==='grid'&&read){
  const month=url.searchParams.get('month')||'';
  if(!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
  const data=await sql.unsafe('select id,day as date,room,specialist,specialty,start_time as start,end_time as end from qx_program_slot where day like $1 order by day,start_time,room',[month+'-%']);
  return json({rows:data,qnos:(await operationalConfig()).qnos});
 }
 if(p==='grid'&&req.method==='POST'){
  const b=await body(req),id=bounded(b.id,60);
  if(id&&!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Bloque inválido.'},400);
  if(b.action==='delete'&&id){
   const deleted=await sql.unsafe('delete from qx_program_slot where id=$1 returning id',[id]);
   if(!deleted.length)return json({error:'El bloque no existe.'},404);
   await audit(s,'ELIMINAR BLOQUE','PROGRAMACIÓN',id,'Malla de especialistas');return json({ok:true});
  }
  const day=bounded(b.date,16),room=upper(bounded(b.room,40)),specialist=upper(bounded(b.specialist,120)),specialty=upper(bounded(b.specialty,100)),start=bounded(b.start,8),end=bounded(b.end,8);
  if(!isProgramDay(day)||!room||!specialist||!(programMinute(start)<programMinute(end)))return json({error:'Complete fecha, sala, especialista y un rango de horas válido.'},400);
  if(!(await operationalConfig()).qnos.includes(room))return json({error:'El quirófano no está habilitado.'},400);
  const days=[day];
  if(!id&&b.repeatWeekly===true){
   const cursor=new Date(day+'T12:00:00Z'),month=day.slice(0,7);
   for(let i=0;i<4;i++){cursor.setUTCDate(cursor.getUTCDate()+7);const next=cursor.toISOString().slice(0,10);if(!next.startsWith(month+'-'))break;days.push(next)}
  }
  const key=id||randomUUID();
  const error=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
   if(id&&!(await tx.unsafe('select id from qx_program_slot where id=$1',[id])).length)return 'El bloque no existe.';
   for(const d of days){
    const rows=await tx.unsafe('select room,specialist from qx_program_slot where id<>$1 and day=$2 and start_time<$3 and end_time>$4',[key,d,end,start]);
    if(rows.some((r:any)=>r.room===room))return d+': el quirófano ya tiene un bloque en ese horario.';
    if(rows.some((r:any)=>insensitive(r.specialist)===insensitive(specialist)))return d+': el especialista ya tiene un bloque en ese horario.';
   }
   for(const [i,d] of days.entries())
    await tx.unsafe('insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time) values($1,$2,$3,$4,$5,$6,$7) on conflict(id) do update set day=excluded.day,room=excluded.room,specialist=excluded.specialist,specialty=excluded.specialty,start_time=excluded.start_time,end_time=excluded.end_time',[i?randomUUID():key,d,room,specialist,specialty,start,end]);
   return null;
  });
  if(error)return json({error},409);
  await audit(s,'GUARDAR BLOQUE','PROGRAMACIÓN',key,day+' · '+room);
  return json({ok:true,id:key,created:days.length});
 }
 if(p==='move'&&req.method==='POST'){
  const b=await body(req),id=bounded(b.id,128),day=bounded(b.date,16),time=bounded(b.time,8),room=upper(bounded(b.room,40));
  if(!id||!isProgramDay(day)||!Number.isFinite(programMinute(time)))return json({error:'Seleccione una fecha y hora válidas.'},400);
  if(!room||!(await operationalConfig()).qnos.includes(room))return json({error:'Seleccione un quirófano habilitado.'},400);
  const result:any=await sql.begin(async(tx:any)=>{
    await tx.unsafe('lock table qx_cases in share row exclusive mode');
    const rows=await tx.unsafe('select payload from qx_cases where case_id=$1 for update',[id]);
    if(!rows.length)return {status:404,error:'Caso no encontrado.'};
    const payload=rows[0].payload,current=mapCase(payload);
    if(current.estado!==gridState||current.operado)return {status:409,error:'Solo se puede mover un caso que aún esté programado.'};
    if(current.fecha!==b.originalDate||current.hora!==b.originalTime||current.qno!==b.originalRoom)return {status:409,error:'El caso cambió. Actualice la agenda y vuelva a intentar.'};
    const conflict=await schedulingConflict(tx,mapCase,{...current,fecha:day,hora:time,qno:room},id);
    if(conflict)return {status:409,error:conflict};
    const next={...payload,'FECHA CIRUGÍA':day,'HORA PROGRAMADA':time,'SALA / QNO':room,'ÚLTIMA ACTUALIZACIÓN WEB':nowBog(),'USUARIO ÚLTIMO MOVIMIENTO':s.user};
    await tx.unsafe('update qx_cases set surgery_date=$2,surgery_time=$3,payload=$4::jsonb,updated_at=now() where case_id=$1',[id,day,time,JSON.stringify(next)]);
    return {next,current};
  });
  if(result.error)return json({error:result.error},result.status);
  await outbox('PACIENTE',id,'EDITAR',result.next);
  await audit(s,'REPROGRAMAR CASO','PROGRAMACIÓN',id,result.current.fecha+' '+result.current.hora+' → '+day+' '+time+' · '+room);
  return json({ok:true,case:mapCase(result.next)});
 }
 if(p==='print'&&req.method==='POST'){
  const b=await body(req),ref=bounded(b.ref,16),mode=b.mode==='grid'?'MALLA':'PROGRAMA';
  if(!(isProgramDay(ref)||mode==='MALLA'&&isProgramDay(ref+'-01')))return json({error:'Seleccione la fecha del documento.'},400);
  await audit(s,'IMPRIMIR '+mode,'PROGRAMACIÓN','',ref);return json({ok:true});
 }
 return json({error:'Acción no disponible.'},404);
}
