import {encodeCase,decodeFile,sealAffiliation,readAffiliation} from './record-vault.ts';
import {caseClinicalFields} from './patient-clinical.ts';
import {createHash} from 'node:crypto';
import {casePreviewMime,casePreviewMimes} from './case-attachment-preview.ts';
import {specialistSchema} from './specialist-availability-schema.ts';
// Additive programming workspace; the legacy operational board remains authoritative for cases.
const SESSION_ROLE = 'PROGRAMACION_VER';
const EDIT_ROLE = 'PROGRAMACION_EDITAR';
const formatKey = 'FORMATO PROGRAMA QUIRURGICO';
const identityKey = 'IDENTIDAD PROGRAMACION';
const gridState = 'PROGRAMADO';
const pendingState = 'PENDIENTE PROGRAMACIÓN';
const undatedCase=(row:any)=>!row.fecha&&!row.operado&&!row.horaInicioCirugia&&!row.horaAnestesia&&[pendingState,gridState].includes(row.estado);
const cancelledState = 'CANCELADO';
export const programmingSchema = `
create table if not exists qx_program_patient(
 document text primary key, name text not null, phone text not null default '',
 sex text not null default '', updated_at timestamptz not null default now()
);
alter table qx_program_patient add column if not exists document_type text not null default '';
alter table qx_program_patient add column if not exists age text not null default '';
alter table qx_program_patient add column if not exists affiliation text;
alter table qx_program_patient add column if not exists affiliation_version integer not null default 0;
alter table qx_program_patient add column if not exists specialty text not null default '';

create table if not exists qx_program_slot(
 id text primary key, day text not null, room text not null, specialist text not null,
 specialty text not null default '', start_time text not null, end_time text not null
);
alter table qx_program_slot add column if not exists specialist_uid text;
create index if not exists qx_program_slot_day_idx on qx_program_slot(day, room, start_time);
${specialistSchema}
create table if not exists qx_program_pending(
 case_id text primary key, prior_day text not null, prior_time text not null, prior_room text not null,
 reason text not null, pending_at text not null
);
create table if not exists qx_program_material_request(
 case_id text primary key, version integer not null,
 items jsonb not null, updated_at text not null, updated_by text not null
);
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
const institutionalFonts=['system','arial','georgia','segoe','verdana','tahoma','trebuchet','times','courier'];
const institutionalTextures=['none','dots','grid','linen','image'];
const maxBackdropBase64=680000,maxIdentityBytes=1050000;
export const identityDefaults={name:'',background:'#F2F7F7',accent:'#17615E',text:'#203638',font:'system',bodySize:13,headingSize:19,logoWidth:168,logo:null as null|{base64:string},texture:'none',backdropOpacity:10,backdrop:null as null|{base64:string}};
const colorHex=(value:unknown)=>typeof value==='string'&&/^#[a-f0-9]{6}$/i.test(value);
function luminance(value:string){
 const c=[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)/255).map(x=>x<=.04045?x/12.92:Math.pow((x+.055)/1.055,2.4));
 return c[0]*.2126+c[1]*.7152+c[2]*.0722;
}
function contrast(a:string,b:string){const x=luminance(a),y=luminance(b);return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);}
export function safeBackdropOpacity(background:string,text:string,accent:string,maximum=24){
 for(let alpha=maximum;alpha>=0;alpha--){
  const worst='#'+[1,3,5].map(i=>Math.floor(parseInt(background.slice(i,i+2),16)*(1-alpha/100)).toString(16).padStart(2,'0')).join('');
  if(contrast(text,worst)>=4.5&&contrast(accent,worst)>=4.5&&luminance(worst)>luminance(text)&&luminance(worst)>luminance(accent))return alpha;
 }
 return 0;
}
function institutionalBackdrop(raw:any){
 if(!raw||typeof raw.base64!=='string')return null;
 const b64=raw.base64;
 if(b64.length>maxBackdropBase64||b64.length%4||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(b64))return null;
 const bytes=Buffer.from(b64,'base64');
 if(bytes.toString('base64')!==b64||bytes.length<57||bytes.readUInt32BE(8)!==13||bytes.toString('ascii',12,16)!=='IHDR')return null;
 const w=bytes.readUInt32BE(16),h=bytes.readUInt32BE(20);
 if(!w||!h||w>1440||h>900||w*h>1296000)return null;
 let pos=8,data=false;
 while(pos+12<=bytes.length){
  const n=bytes.readUInt32BE(pos),tag=bytes.toString('ascii',pos+4,pos+8);
  if(n>bytes.length-pos-12||!['IHDR','IDAT','IEND','sRGB','pHYs','PLTE','tRNS','gAMA','cHRM','sBIT'].includes(tag)||(tag==='IHDR'&&pos!==8))return null;
  pos+=n+12;
  if(tag==='IDAT'&&n)data=true;
  if(tag==='IEND')return n===0&&data&&pos===bytes.length?{base64:b64}:null;
 }
 return null;
}
async function boundedIdentityRequest(req:Request){
 const len=Number(req.headers.get('content-length'));
 if(len>maxIdentityBytes)return {tooLarge:true,input:null};
 const reader=req.body?.getReader();if(!reader)return {input:null};
 const chunks:Uint8Array[]=[];let total=0;
 try{
  for(;;){
   const {done,value}=await reader.read();if(done)break;
   total+=value.byteLength;
   if(total>maxIdentityBytes){await reader.cancel().catch(()=>{});return {tooLarge:true,input:null};}
   chunks.push(value);
  }
  return {input:JSON.parse(Buffer.concat(chunks,total).toString('utf8'))};
 }catch{return {input:null};}finally{reader.releaseLock();}
}
export function normalizeProgrammingIdentity(raw:any){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const {background,accent,text}=raw;
 if(![background,accent,text].every(colorHex)||contrast(text,background)<4.5||contrast(text,'#FFFFFF')<4.5||contrast(accent,'#FFFFFF')<4.5||contrast(accent,background)<4.5||luminance(background)<.76)return null;
 const limited=(value:any,def:number,min:number,max:number)=>Number.isFinite(value)?Math.min(max,Math.max(min,Math.round(value))):def;
 const result={name:bounded(raw.name,100),background,accent,text,
   font:institutionalFonts.includes(raw.font)?raw.font:'system',
   bodySize:limited(raw.bodySize,13,12,18),headingSize:limited(raw.headingSize,19,16,32),logoWidth:limited(raw.logoWidth,168,68,240),logo:null as null|{base64:string},
   texture:institutionalTextures.includes(raw.texture)?raw.texture:'none',
   backdropOpacity:limited(raw.backdropOpacity,10,0,24),backdrop:null as null|{base64:string}};
 result.backdropOpacity=Math.min(result.backdropOpacity,safeBackdropOpacity(background,text,accent));
 if(raw.backdrop!=null){result.backdrop=institutionalBackdrop(raw.backdrop);if(!result.backdrop)return null;}
 if(result.texture==='image'&&!result.backdrop)result.texture='none';
 if(raw.logo!==undefined&&raw.logo!==null){
   const b64=bounded(raw.logo?.base64,350001);
   if(!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(b64)||b64.length%4||b64.length>350000)return null;
   const bytes=Buffer.from(b64,'base64'),width=bytes.length>=24?bytes.readUInt32BE(16):0,height=bytes.length>=24?bytes.readUInt32BE(20):0;
   if(bytes.length<33||bytes.toString('ascii',12,16)!=='IHDR'||width<1||height<1||width>600||height>300)return null;
   result.logo={base64:b64};
 }
 return result;
}
export const PROGRAM_COLUMNS = ['hora','paciente','documento','procedimiento','cups','especialidad','especialista','qno','tipoAtencion','tiempoQx','estado','recursos','observaciones','cama','instrumental','casaComercial','equipos','ayudante'];
export const programDefaults = {title:'Programa quirúrgico',institution:'',code:'',version:'',publishedDate:'',gridTitle:'Malla de especialistas',gridCode:'',gridVersion:'',gridPublishedDate:'',materialsCode:'',materialsVersion:'',materialsPublishedDate:'',purchaseCode:'',purchaseVersion:'',indicatorsCode:'',indicatorsVersion:'',indicatorsPublishedDate:'',orientation:'landscape',color:'#293b55',paper:'letter',includeCancelled:false,separateRooms:true,columns:['hora','paciente','procedimiento','especialista','qno'],template:null,gridTemplate:null,purchaseTemplate:null};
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
 const fields=['title','institution','code','version','publishedDate','gridTitle','gridCode','gridVersion','gridPublishedDate','materialsCode','materialsVersion','materialsPublishedDate','purchaseCode','purchaseVersion','indicatorsCode','indicatorsVersion','indicatorsPublishedDate'];
 const clean={...programDefaults,...Object.fromEntries(fields.map(k=>[k,bounded(a[k],120)])),columns:col,orientation:a.orientation==='portrait'?'portrait':'landscape',color:typeof a.color==='string'&&/^#[0-9a-f]{6}$/i.test(a.color)?a.color:programDefaults.color,paper:a.paper==='a4'?'a4':'letter',includeCancelled:a.includeCancelled===true,separateRooms:a.separateRooms!==false,template:null as any,gridTemplate:null as any,purchaseTemplate:null as any};
 clean.title ||= programDefaults.title; clean.gridTitle ||= programDefaults.gridTitle;
 for(const key of ['template','gridTemplate','purchaseTemplate'] as const){
  if(a[key]===undefined||a[key]===null)continue;
  const t=a[key];
  const encoded=bounded(t.base64,2800001);
  if(encoded.length>2796204||!/^JVBERi0[a-zA-Z0-9+/]*={0,2}$/.test(encoded)||encoded.length%4)return null;
  const inset=(v:any,def:number,limit:number)=>typeof v==='number'&&Number.isFinite(v)?Math.max(0,Math.min(v,limit)):def;
  clean[key]={base64:encoded,name:bounded(t.name,120),top:inset(t.top,38,145),left:inset(t.left,10,45),right:inset(t.right,10,45),bottom:inset(t.bottom,12,65)};
 }
 return clean;
}
export function admissionFields(day:string,time:string){
 const minute=programMinute(time);
 if(!isProgramDay(day)||!Number.isFinite(minute))return {};
 const date=new Date(day+'T00:00:00Z');
 const arrival=(minute+1440-120)%1440;
 if(minute<120)date.setUTCDate(date.getUTCDate()-1);
 const clock=String(Math.floor(arrival/60)).padStart(2,'0')+':'+String(arrival%60).padStart(2,'0');
 return {'HORA INGRESO PROGRAMADO':clock,'FECHA INGRESO PROGRAMADO':date.toISOString().slice(0,10)};
}
const isAnesthesia=(s:unknown)=>['ANESTESIA','ANESTESIOLOGIA'].includes(insensitive(String(s??'').trim()));
function surgeonFromSlots(rows:any[],item:any){
 const room=upper(String(item.qno||'').trim()),start=programMinute(String(item.hora||''));
 const length=Number(item.tiempoQx),end=start+(Number.isFinite(length)&&length>0?length:1);
 if(!room||!Number.isFinite(start)||end>1440)return {slot:null,error:''};
 const covering=rows.filter(r=>upper(String(r.room||'').trim())===room&&!isAnesthesia(r.specialty)
  && String(r.specialist||'').trim()&&programMinute(r.start_time)<=start&&programMinute(r.end_time)>=end);
 if(covering.length>1)return {slot:null,error:'Hay más de un bloque quirúrgico para ese horario. Verifique la malla.'};
 return {slot:covering[0]||null,error:''};
}
export async function resolveScheduledSurgeon(db:any,item:any){
 const day=String(item.fecha||''),room=upper(String(item.qno||'').trim());
 if(!isProgramDay(day)||!room)return {slot:null,error:''};
 const slots=await db.unsafe('select room,specialist,specialty,start_time,end_time from qx_program_slot where day=$1 and room=$2',[day,room]);
 return surgeonFromSlots(slots,item);
}
export async function enrichProgramPrint(db:any,rows:any[]){
 if(!rows.length)return rows;
 const [day]=rows,rooms=await db.unsafe('select room,specialist,specialty,start_time,end_time from qx_program_slot where day=$1',[day.fecha]);
 const requests=await db.unsafe('select case_id,items from qx_program_material_request where case_id=any($1::text[])',[rows.map(x=>x.id)]);
 const tags=new Map<any,any>(requests.map((r:any)=>[r.case_id,Array.isArray(r.items)?r.items:[]]));
 const describe=(items:any[],kinds:string[])=>items.filter(i=>kinds.includes(i.type)).map(i=>i.description).filter(Boolean).join(' · ');
 const combine=(a:string,b:string)=>[...new Set([a,b].filter(Boolean))].join(' · ');
 return rows.map(c=>{
  const start=programMinute(c.hora),end=start+Math.max(1,Number(c.tiempoQx)||1);
  const covering=rooms.filter((r:any)=>upper(r.room)===upper(String(c.qno||''))&&isAnesthesia(r.specialty)&&programMinute(r.start_time)<=start&&programMinute(r.end_time)>=end);
  const assigned=covering.length===1?covering[0]:null;
  const assignment=!c.operado&&c.estado==='PROGRAMADO'?surgeonFromSlots(rooms,c):null;
  const surgeon=assignment?.slot;
  return {...c,especialista:assignment?.error?'':surgeon?.specialist||c.especialista||'',especialidad:surgeon?.specialty||c.especialidad||'',insumos:combine(c.insumos,describe(tags.get(c.id)||[],['Insumo','Material','Medicamento'])),equipos:combine(c.equipos,describe(tags.get(c.id)||[],['Equipo','Soporte'])),anestesiologo:assigned?.specialist||''};
 });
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
 const reservations=room?await db.unsafe('select specialist,specialty,start_time,end_time from qx_program_slot where day=$1 and room=$2',[day,room]):[];
 const surgical=reservations.filter((r:any)=>!isAnesthesia(r.specialty));
 if(surgical.length&&!surgical.some((r:any)=>insensitive(r.specialist)===insensitive(item.especialista)&&programMinute(r.start_time)<=start&&programMinute(r.end_time)>=end))return 'El caso no cabe en un bloque del especialista para esa sala.';
 return null;
}
export function normalizeCaseRequirements(raw:any){
 if(!Array.isArray(raw)||raw.length>30)return null;
 const items=raw.map((r:any)=>{
   const type=bounded(r?.type,30),equipment=type==='Equipo';
   return {type,description:bounded(r?.description,180),specification:equipment?'':bounded(r?.specification,220),
    quantity:equipment?'':Number(r?.quantity),unit:equipment?'':bounded(r?.unit,30)||'unidad',
    destination:bounded(r?.destination,40)||(equipment?'Central de Esterilización':'')};
  });
  if(items.some((r:any)=>!['Equipo','Instrumental','Material','Insumo','Medicamento','Soporte'].includes(r.type)||!r.description||!['Farmacia','Compras','Central de Esterilización'].includes(r.destination)||(r.type!=='Equipo'&&(!Number.isFinite(r.quantity)||r.quantity<=0||r.quantity>100000))))return null;
 return items;
}
export async function saveCaseRequirements(db:any,id:string,version:number,items:any[],at:string,actor:string){
 const [old]=await db.unsafe('select version from qx_program_material_request where case_id=$1',[id]);
 if((old?.version??0)!==version)return null;
 if(!old&&!items.length)return 0;
 const next=version+1;
 await db.unsafe('insert into qx_program_material_request(case_id,version,items,updated_at,updated_by) values($1,$2,$3::jsonb,$4,$5) on conflict(case_id) do update set version=excluded.version,items=excluded.items,updated_at=excluded.updated_at,updated_by=excluded.updated_by',[id,next,JSON.stringify(items),at,actor]);
 return next;
}
export function optionalDuration(raw:any){
 if(raw===undefined||raw===null||raw==='')return '';
 const v=String(raw);
 return /^\d{1,4}$/.test(v)&&Number(v)>=1&&Number(v)<=1440?String(Number(v)):null;
}
async function withdrawalNeedsReason(db:any,id:string){
 const [row]=await db.unsafe(`select exists(
  select 1 from qx_program_publication p
  where (p.snapshot->'rows') @> jsonb_build_array(jsonb_build_object('id',$1::text))
    and not exists(select 1 from qx_program_publication newest where newest.day=p.day and newest.revision>p.revision)
 ) as required`,[id]);
 return row?.required===true;
}
export const blockPatientsError='Hay pacientes programados en esa franja. Reubícalos antes de modificarla.';
export const blockHasStarted=(block:any,now:string)=>block.day<now.slice(0,10)||(block.day===now.slice(0,10)&&block.start_time<=now.slice(11,16));
export async function overlappingBlockCases(db:any,block:any,mapCase:any){
 const rows=await db.unsafe('select payload from qx_cases where surgery_date=$1',[block.day]);
 const first=programMinute(block.start_time),last=programMinute(block.end_time);
 return rows.map((row:any)=>mapCase(row.payload)).filter((c:any)=>{
  const start=programMinute(c.hora);
  return insensitive(String(c.qno||''))===insensitive(block.room)&&!['CANCELADO','CANCELADA','PENDIENTE PROGRAMACION'].includes(insensitive(String(c.estado||'')))
   &&start<last&&start+Math.max(1,Number(c.tiempoQx)||1)>first;
 }).map((c:any)=>({id:c.id,patient:c.paciente,date:c.fecha||block.day,time:c.hora,status:c.estado,canMove:!c.operado&&c.estado===gridState}));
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
 if(p==='identity'&&read)return json({identity:normalizeProgrammingIdentity(await readSystemConfig(identityKey,identityDefaults))||identityDefaults,canConfigure:s.role==='SUPERADMIN'});
 const canEdit=hasPermission(permissions,EDIT_ROLE);
 if(!(canEdit||hasPermission(permissions,SESSION_ROLE)))return permissionDenied(SESSION_ROLE);
 if(!read&&!canEdit&&p!=='print')return permissionDenied(EDIT_ROLE);
 if(p==='specialist-accounts'&&read){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const rows=await sql.unsafe(`select user_id as id,payload->>'NOMBRE' as name,payload->>'SERVICIO' as specialty,payload->>'USUARIO' as username,payload->'SEDES AUTORIZADAS' as grants from ${d.userTable||'qx_users'} where payload->>'ROL'='ESPECIALISTA' and payload->>'ESTADO'='ACTIVO' order by name,id`);
  return json({rows:rows.filter((r:any)=>!d.site||((Array.isArray(r.grants)?r.grants:['principal']).includes(d.site.id))).map(({grants,...r}:any)=>r)});
 }
 if(p==='identity'){

  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  if(s.role!=='SUPERADMIN')return permissionDenied('SUPERADMIN');
  const parsed=await boundedIdentityRequest(req);
  if(parsed.tooLarge)return json({error:'El logo y el fondo exceden el tamaño permitido.'},413);
  const identity=normalizeProgrammingIdentity(parsed.input);
  if(!identity)return json({error:'Revisa el contraste, el logo y la imagen de fondo.'},400);
  const stored={'PARÁMETRO':identityKey,'VALOR':JSON.stringify(identity),'ACTUALIZADO EN':nowBog(),'ACTUALIZADO POR':s.user||''};
  await sql.unsafe('insert into qx_system_config(param,payload) values($1,$2::jsonb) on conflict(param) do update set payload=excluded.payload,updated_at=now()',[identityKey,JSON.stringify(stored)]);
  await audit(s,'ACTUALIZAR IDENTIDAD','PROGRAMACIÓN','','Apariencia del espacio de trabajo');
  return json({ok:true,identity,canConfigure:true});
 }
 if(p==='format'){
  if(read)return json({format:{...await readSystemConfig(formatKey,programDefaults),site:d.site?.name||''},canConfigure:s.role==='SUPERADMIN'});
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  if(s.role!=='SUPERADMIN')return permissionDenied('SUPERADMIN');
  if(Number(req.headers.get('content-length'))>8550000)return json({error:'Cada PDF debe pesar menos de 2 MB.'},413);
  const format=normalizeProgramFormat(await body(req));
  if(!format)return json({error:'Seleccione columnas o compruebe que la plantilla sea PDF y no supere 2 MB.'},400);
  const stored={'PARÁMETRO':formatKey,'VALOR':JSON.stringify(format),'ACTUALIZADO EN':nowBog(),'ACTUALIZADO POR':s.user||''};
  await sql.unsafe('insert into qx_system_config(param,payload) values($1,$2::jsonb) on conflict(param) do update set payload=excluded.payload,updated_at=now()',[formatKey,JSON.stringify(stored)]);
  await audit(s,'ACTUALIZAR FORMATO','PROGRAMACIÓN','','Identidad y formato de impresión');
  return json({ok:true,format,canConfigure:true});
 }
 if(p==='surgeon'&&read){
  const day=url.searchParams.get('date')||'',qno=upper(bounded(url.searchParams.get('room'),40)),time=url.searchParams.get('time')||'';
  if(!isProgramDay(day)||!Number.isFinite(programMinute(time))||!(await operationalConfig()).qnos.includes(qno))return json({error:'Seleccione fecha, hora y quirófano habilitado.'},400);
  const result=await resolveScheduledSurgeon(sql,{fecha:day,qno,hora:time,tiempoQx:url.searchParams.get('duration')||''});
  if(result.error)return json({error:result.error},409);
  return json({surgeon:result.slot?{name:result.slot.specialist,specialty:result.slot.specialty}:null});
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
   const {approvedDocuments,schedulingKeys,...publicView}=snapshot;
   const approved=url.searchParams.get('format')==='FR-CE-002';
   const rows=approved?(publicView.rows||[]).map((r:any)=>({...r,documento:approvedDocuments?.[r.id]??r.documento??''})):publicView.rows;
   return json({versions,publication:{...metadata,...publicView,rows,format:{...snapshot.format,template:template||null}}});
  }
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const reason=bounded(b?.reason,300),expected=b?.expectedRevision;
  if(!Number.isSafeInteger(expected)||expected<0)return json({error:'Actualice el programa publicado antes de continuar.'},400);
  const current=await readSystemConfig(formatKey,programDefaults),format=normalizeProgramFormat(current)||programDefaults;
  const {template,gridTemplate,purchaseTemplate,...print}=format,rooms=(await operationalConfig()).qnos,issuedAt=nowBog(),issuedBy=bounded(s.name||s.user,120);
  const result:any=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_program_publication in share row exclusive mode');
   const previous=(await history(tx))[0];
   if(Number(previous?.revision||0)!==expected)return {status:409,error:'Ya se publicó otra revisión. Actualice antes de publicar.'};
   const source=await tx.unsafe('select payload from qx_cases where surgery_date=$1 order by surgery_time,case_id',[day]);
   const cases=await enrichProgramPrint(tx,source.map((r:any)=>mapCase(r.payload)).filter((c:any)=>format.includeCancelled||c.estado!=='CANCELADO'));
   if(!cases.length)return {status:400,error:'No hay casos para publicar en esa fecha.'};
   const revision=expected+1;
   // Keep only the print view and stable routing information; never snapshot tracking tokens or attachments.
   const keys=[...new Set(['id','fecha','hora','paciente','procedimiento','especialista','qno','estado','equipos','instrumental','casaComercial','cups','edad','horaIngreso','horaIngresoFecha','telefono','anestesia','anestesiologo','asegurador','lateralidad','insumos','procedimientosAdicionales','especialidad','tiempoQx','observaciones',...print.columns])];
   const rows=cases.map((c:any)=>Object.fromEntries(keys.map(k=>[k,c[k]??''])));
   const approvedDocuments=Object.fromEntries(cases.map(c=>[c.id,c.documento||'']));
   const schedulingKeys=Object.fromEntries(source.filter(r=>r.payload['ID REPROGRAMACIÓN']).map(r=>[r.payload['ID CASO'],r.payload['ID REPROGRAMACIÓN']]));
   const snapshot={approvedDocuments,schedulingKeys,site:d.site?.name||'',date:day,rooms,format:{...print,site:d.site?.name||'',issueLabel:'Rev. '+revision+' · Emitido '+issuedAt},rows};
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
  const registry=d.registrySql||sql,registryTable=d.registryTable||'qx_program_patient';
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const b=read?Object.fromEntries(url.searchParams):await body(req);
  const document=bounded(b.document,64);
  if(!/^[\p{L}\p{N}][\p{L}\p{N} .-]{2,31}$/u.test(document))return json({error:'Ingrese el documento completo.'},400);
  if(read){
   const saved=await registry.unsafe('select document,name,phone,sex,document_type as "documentType",age,specialty,affiliation,affiliation_version from '+registryTable+' where document=$1',[document]);
   const archived=await sql.unsafe('select payload from qx_cases where document=$1 order by updated_at desc,case_id limit 1',[document]);
   const x=archived[0]?mapCase(archived[0].payload):null;
   const reference=saved[0];
   const affiliation=affiliationOf(reference,document);
   if(reference)delete reference.affiliation_version;
   const record=reference||(x?{document:x.documento,name:x.paciente,phone:x.telefono,sex:x.sexo}:null);
   return json({patient:record?{...record,affiliation,age:record.age||String(x?.edad??''),specialty:record.specialty||x?.especialidad||''}:null});
  }
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const name=upper(bounded(b.name,160)),phone=bounded(b.phone,40),sex=bounded(b.sex,24);
  if(!name)return json({error:'Ingrese el nombre completo.'},400);
  const documentType=b.documentType===undefined?null:upper(bounded(b.documentType,3));
  const age=b.age===undefined?null:bounded(b.age,8),specialty=b.specialty===undefined?null:upper(bounded(b.specialty,120));
  if(documentType&&!['CC','CE','TI','RC','PA','PPT','PEP','CN','AS','MS','DE'].includes(documentType))return json({error:'Selecciona un tipo de documento válido.'},400);
  if(age&&!/^[0-9]{1,3}$/.test(age)||age&&Number(age)>130)return json({error:'La edad debe estar entre 0 y 130 años.'},400);
  const error=validateAffiliation(b.affiliation);
  if(error)return json({error},400);
  const records=await registry.unsafe(`insert into ${registryTable} as ficha(document,name,phone,sex,document_type,age,specialty)
   values($1,$2,$3,$4,coalesce($5,''),coalesce($6,''),coalesce($7,'')) on conflict(document) do update
   set name=excluded.name,phone=excluded.phone,sex=excluded.sex,document_type=coalesce($5,ficha.document_type),
   age=coalesce($6,ficha.age),specialty=coalesce($7,ficha.specialty),updated_at=now()
   returning document,name,phone,sex,document_type as "documentType",age,specialty`,[document,name,phone,sex,documentType,age,specialty]);
  await saveAffiliation(registry,registryTable,document,b.affiliation);
  const [active]=await registry.unsafe('select affiliation,affiliation_version from '+registryTable+' where document=$1',[document]);
  records[0].affiliation=affiliationOf(active,document);
  await audit(s,'ACTUALIZAR FICHA','PROGRAMACIÓN','','Ficha de paciente');
  return json({ok:true,patient:records[0]});
 }
 if(p==='rooms'&&req.method==='POST'){
  if(s.role!=='SUPERADMIN')return permissionDenied('SUPERADMIN');
  const b=await body(req), rooms=Array.isArray(b.rooms)?[...new Set(b.rooms.map((q:any)=>upper(bounded(q,41))).filter(Boolean))] as string[]:null;
  if(!rooms?.length||rooms.length>20||rooms.some(q=>q.length<3||q.length>40))return json({error:'Ingrese entre 1 y 20 nombres de quirófano válidos.'},400);
  await d.writeSystemConfig(s,'QNO HABILITADOS',rooms);
  return json(await operationalConfig());
 }
 if(p==='block-cases'&&read){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const id=bounded(url.searchParams.get('id'),36);
  if(!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Bloque inválido.'},400);
  const [slot]=await sql.unsafe('select * from qx_program_slot where id=$1',[id]);
  if(!slot)return json({error:'No existe el bloque.'},404);
  return json({cases:await overlappingBlockCases(sql,slot,mapCase)});
 }
 if(p==='grid'&&read){
  const month=url.searchParams.get('month')||'';
  if(!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
  const data=await sql.unsafe(`select sl.id,sl.day as date,sl.room,sl.specialist,sl.specialty,sl.specialist_uid as "specialistUid",sl.start_time as start,sl.end_time as end,
   case when sl.day>$2 or (sl.day=$2 and sl.start_time>$3) then
    (select b.id from qx_specialist_bid b where b.slot_id=sl.id and b.status='APROBADA' order by b.decided_at desc limit 1)
   end as "approvedBidId"
   from qx_program_slot sl where sl.day like $1 order by sl.day,sl.start_time,sl.room` , [month+'-%',nowBog().slice(0,10),nowBog().slice(11,16)]);
  return json({rows:data,qnos:(await operationalConfig()).qnos});
 }
 if(p==='grid'&&req.method==='POST'){
  const b=await body(req),id=bounded(b.id,60);
  if(id&&!/^[0-9a-f-]{36}$/i.test(id))return json({error:'Bloque inválido.'},400);
  if(b.action==='delete'&&id){
   const deleted=await sql.begin(async(tx:any)=>{
    await tx.unsafe('lock table qx_cases in share row exclusive mode');
    await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
    const [slot]=await tx.unsafe('select * from qx_program_slot where id=$1',[id]);
    if(!slot)return [];
    const cases=await overlappingBlockCases(tx,slot,mapCase);if(cases.length)return {error:blockPatientsError,cases};
    if(blockHasStarted(slot,nowBog()))return {error:'El turno ya inició.'};
    const linked=await tx.unsafe("select cancel_status from qx_specialist_bid where slot_id=$1 and status='APROBADA'",[id]);
    if(linked.length)return {hasApproval:true,cancelPending:linked.some((r:any)=>r.cancel_status==='PENDIENTE')};
    const removed=await tx.unsafe('delete from qx_program_slot where id=$1 returning id',[id]);
    return removed;
   });
   if(deleted?.error)return json(deleted,409);
   if(deleted?.cancelPending)return json({error:'Resuelve la solicitud de cancelación o usa Devolver horas.'},409);
   if(deleted?.hasApproval)return json({error:'Usa Devolver horas y registra la observación.'},409);
   if(!deleted.length)return json({error:'El bloque no existe.'},404);
   await audit(s,'ELIMINAR BLOQUE','PROGRAMACIÓN',id,'Malla de especialistas');return json({ok:true});
  }
  const day=bounded(b.date,16),room=upper(bounded(b.room,40));let specialist=upper(bounded(b.specialist,120)),specialty=upper(bounded(b.specialty,100));const start=bounded(b.start,8),end=bounded(b.end,8),uid=bounded(b.specialistUid,128)||null;
  if(uid){
   const list=await sql.unsafe(`select payload from ${d.userTable||'qx_users'} where user_id=$1 and payload->>'ROL'='ESPECIALISTA' and payload->>'ESTADO'='ACTIVO'`,[uid]);
   if(!list.length||d.site&&!(Array.isArray(list[0].payload['SEDES AUTORIZADAS'])?list[0].payload['SEDES AUTORIZADAS']:['principal']).includes(d.site.id))return json({error:'Seleccione una cuenta activa de especialista autorizada para esta sede.'},400);
   specialist=upper(bounded(list[0].payload.NOMBRE,120));specialty=upper(bounded(list[0].payload.SERVICIO,100));
  }
  if(!isProgramDay(day)||!room||!specialist||!(programMinute(start)<programMinute(end)))return json({error:'Complete fecha, sala, especialista y un rango de horas válido.'},400);
  if(!(await operationalConfig()).qnos.includes(room))return json({error:'El quirófano no está habilitado.'},400);
  const checkAcross=d.across;
  const days=[day];
  if(!id&&b.repeatWeekly===true){
   const cursor=new Date(day+'T12:00:00Z'),month=day.slice(0,7);
   for(let i=0;i<4;i++){cursor.setUTCDate(cursor.getUTCDate()+7);const next=cursor.toISOString().slice(0,10);if(!next.startsWith(month+'-'))break;days.push(next)}
  }
  const key=id||randomUUID();
  const error=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_cases in share row exclusive mode');
   await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
   if(id){
    const [slot]=await tx.unsafe('select * from qx_program_slot where id=$1',[id]);
    if(!slot)return 'El bloque no existe.';
    const cases=await overlappingBlockCases(tx,slot,mapCase);if(cases.length)return {error:blockPatientsError,cases};
    if(blockHasStarted(slot,nowBog()))return 'El turno ya inició.';
    const dest={day,room,start_time:start,end_time:end};
    if(blockHasStarted(dest,nowBog()))return 'Selecciona un horario futuro.';
    const destinationCases=await overlappingBlockCases(tx,dest,mapCase);if(destinationCases.length)return {error:blockPatientsError,cases:destinationCases};
   }
   if(id&&(await tx.unsafe("select 1 from qx_specialist_bid where slot_id=$1 and status='APROBADA'",[id])).length)return 'Este bloque viene de una postulación aprobada. Retírelo y solicite una nueva postulación para el horario correcto.';
   for(const d of days){
    const rows=await tx.unsafe('select room,specialist,specialty from qx_program_slot where id<>$1 and day=$2 and start_time<$3 and end_time>$4',[key,d,end,start]);
    if(rows.some((r:any)=>r.room===room&&isAnesthesia(r.specialty)===isAnesthesia(specialty)))return d+': el quirófano ya tiene un bloque en ese horario.';
    if(rows.some((r:any)=>insensitive(r.specialist)===insensitive(specialist)))return d+': el especialista ya tiene un bloque en ese horario.';
    const cross=await checkAcross?.(tx,{fecha:d,hora:start,end,especialista:specialist});if(cross)return d+': '+cross;
   }
   for(const [i,d] of days.entries())
    await tx.unsafe('insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time,specialist_uid) values($1,$2,$3,$4,$5,$6,$7,$8) on conflict(id) do update set day=excluded.day,room=excluded.room,specialist=excluded.specialist,specialty=excluded.specialty,start_time=excluded.start_time,end_time=excluded.end_time,specialist_uid=excluded.specialist_uid',[i?randomUUID():key,d,room,specialist,specialty,start,end,uid]);
   return null;
  });
  if(error)return json(typeof error==='string'?{error}:error,409);
  await audit(s,'GUARDAR BLOQUE','PROGRAMACIÓN',key,day+' · '+room);
  return json({ok:true,id:key,created:days.length});
 }
 if(p==='materials'){
  const summaries=(item:any,r:any)=>({caseId:r.case_id,date:r.surgery_date,qno:r.qno||'',cups:r.cups||'',hour:r.surgery_time||'',procedure:r.procedure_name||'',specialty:r.specialty||'',specialist:r.specialist||'',...item});
  if(read){
   const id=bounded(url.searchParams.get('id'),128),day=bounded(url.searchParams.get('date'),16),destination=bounded(url.searchParams.get('destination'),40),filterCase=bounded(url.searchParams.get('case'),128);
   if(id){
    const rows=await sql.unsafe('select version,items from qx_program_material_request where case_id=$1',[id]);
    return json({version:rows[0]?.version??0,items:rows[0]?.items??[]});
   }
   if(!isProgramDay(day)||!['','Farmacia','Compras','Central de Esterilización'].includes(destination))return json({error:'Fecha o destino inválido.'},400);
   const rows=await sql.unsafe(`select q.case_id,q.surgery_date,q.surgery_time,q.procedure_name,q.payload->>'SALA / QNO' as qno,q.payload->>'CUPS' as cups,q.payload->>'ESPECIALIDAD' as specialty,q.payload->>'ESPECIALISTA' as specialist,m.items
    from qx_cases q join qx_program_material_request m on m.case_id=q.case_id
    where q.surgery_date=$1 and coalesce(q.payload->>'ESTADO ACTUAL','')<>$2 and ($3='' or q.case_id=$3)
    order by q.surgery_time,q.case_id`,[day,'CANCELADO',filterCase]);
   const items=rows.flatMap((r:any)=>(Array.isArray(r.items)?r.items:[]).filter((item:any)=>!destination||item.destination===destination).map((item:any)=>summaries(item,r)));
   return json({date:day,items});
  }
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  const b=await body(req),id=bounded(b?.id,128),version=b?.expectedVersion;
  if(!id||!Number.isSafeInteger(version)||version<0||!Array.isArray(b.items)||b.items.length>30)return json({error:'Revise el caso y registre máximo 30 requerimientos.'},400);
  const items=normalizeCaseRequirements(b.items);
  if(!items)return json({error:'Complete el nombre, la cantidad cuando corresponda y el destino del requerimiento.'},400);
  const result:any=await sql.begin(async(tx:any)=>{
   // Lock the referenced case so two edits, or an edit and a withdrawal, serialize.
   const c=await tx.unsafe('select case_id from qx_cases where case_id=$1 for update',[id]);
   if(!c.length)return {status:404,error:'Caso no encontrado.'};
   const next=await saveCaseRequirements(tx,id,version,items,nowBog(),s.user||'');
   if(next===null)return {status:409,error:'Otro usuario modificó los requerimientos. Vuelva a abrirlos.'};
   return {version:next};
  });
  if(result.error)return json({error:result.error},result.status);
  await audit(s,'GUARDAR REQUERIMIENTOS','PROGRAMACIÓN',id,items.length+' líneas');
  return json({ok:true,version:result.version,items});
 }
 if((p==='case-files'||p==='case-file')&&read){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const id=bounded(url.searchParams.get('case'),128),key=url.searchParams.get('id')||'';
  const contexts=['PATIENT_NEW','PATIENT_UPDATE'];
  const fileType="a.upload_context=any($2::text[])";
  if(!id)return json({error:'Seleccione un caso.'},400);
  if(p==='case-files'){
   const [caseRow]=await sql.unsafe('select case_id from qx_cases where case_id=$1',[id]);
   if(!caseRow)return json({error:'Caso no encontrado en esta sede.'},404);
   const files=await sql.unsafe(`select a.id::text,a.original_name,a.metadata->>'displayName' as display_name,a.mime_type
     from case_attachments a join qx_cases q on q.case_id=a.case_id
     where q.case_id=$1 and ${fileType} order by a.created_at,a.id`,[id,contexts]);
   return json({files:files.map((f:any)=>({id:f.id,name:f.display_name||f.original_name,preview:casePreviewMimes.has(f.mime_type)}))});
  }
  if(!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key))return json({error:'Archivo no disponible.'},404);
  const [file]=await sql.unsafe(`select a.original_name,a.mime_type,a.content_base64 from case_attachments a
    join qx_cases q on q.case_id=a.case_id where q.case_id=$1 and ${fileType} and a.id=$3::uuid`,[id,contexts,key]);
  if(!file)return json({error:'Archivo no disponible.'},404);
  const bytes=decodeFile(key,file.content_base64,id),preview=url.searchParams.get('preview')==='1';
  const mime=preview?casePreviewMime(file.mime_type,bytes):'';
  if(preview&&!mime)return json({error:'Vista previa no disponible. Descargue el archivo si reconoce el formato.'},415);
  await audit(s,preview?'ABRIR SOPORTE':'DESCARGAR SOPORTE','PROGRAMACIÓN',id,key);
  const filename=String(file.original_name||'archivo').replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,160)||'archivo';
  return new Response(bytes,{headers:{
   'content-type':mime||'application/octet-stream','content-disposition':(preview?'inline':'attachment')+'; filename="'+filename+'"',
   'cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer',
   'cross-origin-resource-policy':'same-origin','x-robots-tag':'noindex, nofollow, noarchive',
   'content-security-policy':"default-src 'none'; script-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'"
  }});
 }
 if(p==='registry-case'&&read){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const id=bounded(url.searchParams.get('id'),128);
  if(!id)return json({error:'Seleccione un caso.'},400);
  const [row]=await sql.unsafe('select payload from qx_cases where case_id=$1',[id]);
  if(!row)return json({error:'Caso no encontrado en esta sede.'},404);
  const record=mapCase(row.payload);
  const view=url.searchParams.get('view')==='1';
  if(!view&&(record.operado||![pendingState,gridState].includes(record.estado)))return json({error:'Solo se pueden editar los casos pendientes o programados.'},409);
  const keys=['id','fecha','hora','documento','paciente','telefono','edad','sexo','cups','procedimiento','especialidad','especialista','qno','estado','tipoAtencion','cama','fechaCitaPop','horaCitaPop','tiempoQx','observaciones','ayudante','lateralidad','procedimientosAdicionales','anestesia','asegurador','horaIngreso','insumos','equipos','instrumental','casaComercial','ordenante'];
  const result=Object.fromEntries(keys.map(k=>[k,record[k]??'']));
  Object.assign(result,caseClinicalFields(row.payload,nowBog().slice(0,10)));
  if(undatedCase(record))result.estado=pendingState;
  {
   const [demographics]=await (d.registrySql||sql).unsafe('select document_type,affiliation,affiliation_version from '+(d.registryTable||'qx_program_patient')+' where document=$1',[record.documento]);
   result.tipoDocumento=record.tipoDocumento||demographics?.document_type||'';
   result.affiliation=affiliationOf(demographics,record.documento);
  }
  if(view){
   const [requirements]=await sql.unsafe('select items from qx_program_material_request where case_id=$1',[id]);
   const items=Array.isArray(requirements?.items)?requirements.items:[];
   Object.assign(result,{operado:record.operado,motivoCancelacion:record.motivoEspecificoCancelacion||record.motivoSeleccionadoCancelacion,
    requerimientos:items.map((r:any)=>({type:r.type,description:r.description,quantity:r.quantity,destination:r.destination}))});
   await audit(s,'CONSULTAR FICHA','PROGRAMACIÓN',id,'Ficha del caso');
  }
  return json({case:result});
 }
 if(p==='registry'&&read){
  if(!canEdit)return permissionDenied(EDIT_ROLE);
  const filter=url.searchParams.get('status')||'all';
  if(!['all','pending','reschedule','scheduled'].includes(filter))return json({error:'Selecciona un estado válido.'},400);
  const relevantState=upper(bounded(url.searchParams.get('caseStatus'),40));
  if(relevantState&&!['PROGRAMADO',pendingState,'PREPARACIÓN','QUIRÓFANO','RECUPERACIÓN','ALTA','HOSPITALIZACIÓN','CANCELADO'].includes(relevantState))return json({error:'Selecciona un estado válido.'},400);
  const q=insensitive(bounded(url.searchParams.get('q'),100)).split(/\s+/).filter(Boolean).slice(0,12);
  const specialty=insensitive(bounded(url.searchParams.get('specialty'),100));
  const cups=upper(bounded(url.searchParams.get('cups'),50));
  const procedure=insensitive(bounded(url.searchParams.get('procedure'),100));
  const page=Math.max(0,Math.min(1000,Number.parseInt(url.searchParams.get('page')||'0',10)||0));
  // Read only the selected authorized site's cases. The master registry remains an exact-match ficha lookup.
  const list=await sql.unsafe(`select q.case_id as "id",q.document as "documento",
    q.payload->>'PACIENTE' as "paciente",q.payload->>'TIPO DOCUMENTO PACIENTE' as "tipoDocumento",q.procedure_name as "procedimiento",q.payload->>'CUPS' as "cups",
    q.payload->>'ESPECIALIDAD' as "especialidad",q.payload->>'ESPECIALISTA' as "especialista",
    q.payload->>'TELÉFONO' as "telefono",q.payload->>'EDAD' as "edad",q.payload->>'SEXO' as "sexo",
    q.payload->>'ESTADO ACTUAL' as "estado",q.payload->>'SALA / QNO' as "qno",
    q.surgery_date as fecha,q.surgery_time as hora,
    q.payload->>'TIEMPO QX ESTIMADO (MIN)' as "tiempoQx",p.prior_day as "priorDate",p.prior_time as "priorTime",p.prior_room as "priorRoom",p.reason,
    case when (q.surgery_date='' and q.payload->>'ESTADO ACTUAL' in ($2,'PROGRAMADO') and coalesce(q.payload->>'HORA INICIO CIRUGÍA / INCISIÓN','')='' and coalesce(q.payload->>'HORA INICIO ANESTESIA','')='') then coalesce(p.pending_at,'legacy:'||q.updated_at::text) end as "pendingAt",
    ((q.surgery_date='' and q.payload->>'ESTADO ACTUAL' in ($2,'PROGRAMADO') and coalesce(q.payload->>'HORA INICIO CIRUGÍA / INCISIÓN','')='' and coalesce(q.payload->>'HORA INICIO ANESTESIA','')='') and p.case_id is null) as "legacyPending",
    f.operado,f.eligible_cancel as "eligibleCancel",f.published
    from qx_cases q left join qx_program_pending p on p.case_id=q.case_id
    cross join lateral (select
     upper(coalesce(q.payload->>'OPERADO','')) in ('TRUE','SI','SÍ','1') as operado,
     q.payload->>'ESTADO ACTUAL'='CANCELADO'
       and coalesce(q.payload->>'HORA INICIO CIRUGÍA / INCISIÓN','')=''
       and coalesce(q.payload->>'HORA INICIO ANESTESIA','')=''
       and exists(select 1 from qx_cancellations c where c.case_id=q.case_id) as eligible_cancel,
     exists(select 1 from (
       select snapshot from qx_program_publication where day=q.surgery_date order by revision desc limit 1
     ) revision where revision.snapshot->'rows' @> jsonb_build_array(jsonb_build_object(
       'id',q.case_id,'hora',q.surgery_time,'qno',coalesce(q.payload->>'SALA / QNO',''),'estado','PROGRAMADO'))
       and coalesce(revision.snapshot->'schedulingKeys'->>q.case_id,'')=coalesce(q.payload->>'ID REPROGRAMACIÓN','')) as published
    ) f
    where q.document<>'' and coalesce(q.payload->>'PACIENTE','')<>''
      and ($1='all' or $1='pending' and not f.operado and (
          (q.surgery_date='' and q.payload->>'ESTADO ACTUAL' in ($2,'PROGRAMADO') and coalesce(q.payload->>'HORA INICIO CIRUGÍA / INCISIÓN','')='' and coalesce(q.payload->>'HORA INICIO ANESTESIA','')='')
          or q.surgery_date<>'' and q.payload->>'ESTADO ACTUAL'='PROGRAMADO' and not f.published)
        or $1='reschedule' and f.eligible_cancel and not f.operado
        or $1='scheduled' and q.surgery_date<>'')
      and not exists(select 1 from unnest($3::text[]) as search_terms(term) where position(search_terms.term in translate(upper(concat_ws(' ',q.document,q.payload->>'PACIENTE',q.procedure_name)),'ÁÉÍÓÚÜÑ','AEIOUUN'))=0)
      and position($4 in translate(upper(coalesce(q.payload->>'ESPECIALIDAD','')),'ÁÉÍÓÚÜÑ','AEIOUUN'))>0
      and ($7='' or (case when (q.surgery_date='' and q.payload->>'ESTADO ACTUAL' in ($2,'PROGRAMADO') and coalesce(q.payload->>'HORA INICIO CIRUGÍA / INCISIÓN','')='' and coalesce(q.payload->>'HORA INICIO ANESTESIA','')='') and not f.operado then $2 else q.payload->>'ESTADO ACTUAL' end)=$7)
      and ((($5='' or position($5 in upper(coalesce(q.payload->>'CUPS','')))>0)
        and ($8='' or position($8 in translate(upper(q.procedure_name),'ÁÉÍÓÚÜÑ','AEIOUUN'))>0))
      or exists(select 1 from jsonb_array_elements(case when jsonb_typeof(q.payload->'PROCEDIMIENTOS ADICIONALES')='array'
           then q.payload->'PROCEDIMIENTOS ADICIONALES' else '[]'::jsonb end) extra
         where ($5='' or position($5 in upper(coalesce(extra->>'cups','')))>0)
           and ($8='' or position($8 in translate(upper(coalesce(extra->>'procedimiento','')),'ÁÉÍÓÚÜÑ','AEIOUUN'))>0)))
    order by (q.surgery_date='') asc,q.surgery_date desc,q.surgery_time asc,q.case_id limit 51 offset $6`,
   [filter,pendingState,q,specialty,cups,page*50,relevantState,procedure]);
  const docs=[...new Set(list.slice(0,50).filter((r:any)=>!r.tipoDocumento).map((r:any)=>r.documento))];
  const types=docs.length?await (d.registrySql||sql).unsafe('select document,document_type from '+(d.registryTable||'qx_program_patient')+' where document=any($1::text[])',[docs]):[];
  const known=new Map(types.map((r:any)=>[r.document,r.document_type]));
  const rows=list.slice(0,50).map(({operado,eligibleCancel,published,...row}:any)=>{
   const pending=!operado&&Boolean(row.pendingAt);
   return {...row,estado:pending?pendingState:row.estado,published:published===true,tipoDocumento:row.tipoDocumento||known.get(row.documento)||'',
    canEditCase:!operado&&(row.estado===gridState||pending),
    canSchedule:pending||!operado&&row.estado===gridState&&isProgramDay(row.fecha)&&!published,
    canReschedule:!operado&&eligibleCancel===true};
  });
  return json({rows,hasMore:list.length>50,page});
 }
 if(p==='pending'&&read){
  const id=bounded(url.searchParams.get('id'),128);
  if(id){
   if(!canEdit)return permissionDenied(EDIT_ROLE);
   const [current]=await sql.unsafe('select payload from qx_cases where case_id=$1',[id]);
   if(!current)return json({error:'Caso no encontrado.'},404);
   if(mapCase(current.payload).estado!==gridState||mapCase(current.payload).operado)return json({error:'Solo se puede retirar un caso que aún esté programado.'},409);
   return json({requiresReason:await withdrawalNeedsReason(sql,id)});
  }
  const procedure=insensitive(bounded(url.searchParams.get('procedure'),100));
  const cups=insensitive(bounded(url.searchParams.get('cups'),50));
  const page=Math.max(0,Math.min(10000,Number.parseInt(url.searchParams.get('page')||'0',10)||0));
  const list=await sql.unsafe(`select q.case_id as "id", q.document as "documento",q.procedure_name as "procedimiento",
    q.payload->>'PACIENTE' as "paciente",q.payload->>'CUPS' as "cups",q.payload->>'ESPECIALISTA' as "especialista",
    q.payload->>'TIEMPO QX ESTIMADO (MIN)' as "tiempoQx",p.prior_day as "priorDate",p.prior_time as "priorTime",p.prior_room as "priorRoom",p.reason,p.pending_at as "pendingAt"
    from qx_program_pending p join qx_cases q on q.case_id=p.case_id
    where q.surgery_date='' and q.payload->>'ESTADO ACTUAL'=$1
    and position($2 in translate(upper(coalesce(q.procedure_name,'')),'ÁÉÍÓÚÜÑ','AEIOUUN'))>0
    and position($3 in upper(coalesce(q.payload->>'CUPS','')))>0
    order by p.pending_at desc,p.case_id limit 51 offset $4`,[pendingState,procedure,cups,page*50]);
  return json({rows:list.slice(0,50),hasMore:list.length>50,page});
 }
 if(p==='pending'&&req.method==='POST'){
  const b=await body(req),id=bounded(b.id,128),reason=bounded(b.reason,300);
  if(!id)return json({error:'Seleccione un caso.'},400);
  const result:any=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_program_publication in share mode');
   await tx.unsafe('lock table qx_cases in share row exclusive mode');
   const rows=await tx.unsafe('select payload from qx_cases where case_id=$1 for update',[id]);
   if(!rows.length)return {status:404,error:'Caso no encontrado.'};
   const payload=rows[0].payload,c=mapCase(payload);
   if(c.estado!==gridState||c.operado)return {status:409,error:'Solo se puede retirar un caso que aún esté programado.'};
   if(c.fecha!==b.originalDate||c.hora!==b.originalTime||c.qno!==b.originalRoom)return {status:409,error:'El caso cambió. Actualice antes de retirarlo.'};
   if(!reason&&await withdrawalNeedsReason(tx,id))return {status:400,error:'El caso figura en el programa publicado. Indique el motivo para retirarlo.'};
   const stamp=nowBog(),next={...payload,'FECHA CIRUGÍA':'','HORA PROGRAMADA':'','SALA / QNO':'','HORA INGRESO PROGRAMADO':'','FECHA INGRESO PROGRAMADO':'','ESTADO ACTUAL':pendingState,'ÚLTIMA ACTUALIZACIÓN WEB':stamp,'USUARIO ÚLTIMO MOVIMIENTO':s.user};
   await tx.unsafe('insert into qx_program_pending(case_id,prior_day,prior_time,prior_room,reason,pending_at) values($1,$2,$3,$4,$5,$6)',[id,c.fecha,c.hora,c.qno,reason,stamp]);
   await tx.unsafe("update qx_cases set surgery_date='',surgery_time='',payload=$2::jsonb,updated_at=now() where case_id=$1",[id,encodeCase(next)]);
   await d.notifyLogisticsChange?.(tx,id,payload,next,'SIN_FECHA');
   return {next,c};
  });
  if(result.error)return json({error:result.error},result.status);
  await outbox('PACIENTE',id,'EDITAR',result.next);
  await audit(s,'RETIRAR A PENDIENTES','PROGRAMACIÓN',id,result.c.fecha+' '+result.c.hora+(reason?' · '+reason:' · Borrador'));
  return json({ok:true,id});
 }
 if(['move','restore','reschedule'].includes(p)&&req.method==='POST'){
  const restoring=p==='restore',rescheduling=p==='reschedule';
  const b=await body(req),id=bounded(b.id,128),day=bounded(b.date,16),time=bounded(b.time,8),room=upper(bounded(b.room,40));
  if(!id||!isProgramDay(day)||!Number.isFinite(programMinute(time)))return json({error:'Seleccione una fecha y hora válidas.'},400);
  const requestedDuration=optionalDuration(b.tiempoQx);
  if(requestedDuration===null||(Object.hasOwn(b,'tiempoQx')&&!requestedDuration))return json({error:'Indique una duración válida para programar el caso.'},400);
  if(!room||!(await operationalConfig()).qnos.includes(room))return json({error:'Seleccione un quirófano habilitado.'},400);
  const result:any=await sql.begin(async(tx:any)=>{
    await tx.unsafe('lock table qx_cases in share row exclusive mode');
    const rows=await tx.unsafe('select payload,updated_at::text as version from qx_cases where case_id=$1 for update',[id]);
    if(!rows.length)return {status:404,error:'Caso no encontrado.'};
    const payload=rows[0].payload,current=mapCase(payload);
    if((restoring?!undatedCase(current):current.estado!==(rescheduling?cancelledState:gridState))||current.operado)return {status:409,error:restoring?'Este caso no está pendiente. Actualice la lista.':rescheduling?'Solo se pueden reprogramar casos cancelados en Operativo.':'Solo se puede mover un caso que aún esté programado.'};
    if(rescheduling){
     const [cancelled]=await tx.unsafe('select 1 from qx_cancellations where case_id=$1 limit 1',[id]);
     if(!cancelled||current.horaInicioCirugia||current.horaAnestesia)return {status:409,error:'Este caso no se puede reprogramar desde la Base de pacientes.'};
    }
    if(restoring){
     const pending=await tx.unsafe('select pending_at from qx_program_pending where case_id=$1',[id]);
     const expectedPending=pending[0]?.pending_at??(!current.fecha&&rows[0].version?'legacy:'+rows[0].version:null);
     if(!expectedPending||expectedPending!==b.pendingAt)return {status:409,error:'El pendiente cambió. Actualice la lista.'};
    }else if(current.fecha!==b.originalDate||current.hora!==b.originalTime||current.qno!==b.originalRoom)return {status:409,error:'El caso cambió. Actualice la agenda y vuelva a intentar.'};
    const changed={...current,fecha:day,hora:time,qno:room,tiempoQx:requestedDuration||current.tiempoQx};
    {
     await tx.unsafe('lock table qx_program_slot in share mode');
     const assignment=await resolveScheduledSurgeon(tx,changed);
     if(assignment.error)return {status:409,error:assignment.error};
     if(assignment.slot){changed.especialista=assignment.slot.specialist;changed.especialidad=assignment.slot.specialty||changed.especialidad;}
    }
    const conflict=await d.duplicate?.(tx,payload)||await schedulingConflict(tx,mapCase,changed,id)||await d.across?.(tx,changed);
    if(conflict)return {status:409,error:conflict};
    const next={...payload,...admissionFields(day,time),'FECHA CIRUGÍA':day,'HORA PROGRAMADA':time,'SALA / QNO':room,'TIEMPO QX ESTIMADO (MIN)':changed.tiempoQx||'','ESPECIALISTA':changed.especialista,'ESPECIALIDAD':changed.especialidad,'ESTADO ACTUAL':gridState,'ÚLTIMA ACTUALIZACIÓN WEB':nowBog(),'USUARIO ÚLTIMO MOVIMIENTO':s.user};
    if(rescheduling)Object.assign(next,{'ID REPROGRAMACIÓN':randomUUID(),'ESTADO ANTERIOR':cancelledState,'CANCELAR':'FALSE','MOTIVO SELECCIONADO CANCELACIÓN':'','MOTIVO ESPECÍFICO CANCELACIÓN':'','FECHA/HORA ÚLTIMO MOVIMIENTO':nowBog()});
    await tx.unsafe('update qx_cases set surgery_date=$2,surgery_time=$3,payload=$4::jsonb,updated_at=now() where case_id=$1',[id,day,time,encodeCase(next)]);
    if(restoring)await tx.unsafe('delete from qx_program_pending where case_id=$1',[id]);
   await d.notifyLogisticsChange?.(tx,id,payload,next,'REPROGRAMADA');
    return {next,current};
  });
  if(result.error)return json({error:result.error},result.status);
  await outbox('PACIENTE',id,'EDITAR',result.next);
  await audit(s,restoring?'PROGRAMAR PENDIENTE':rescheduling?'REPROGRAMAR CANCELADO':'CAMBIAR HORARIO','PROGRAMACIÓN',id,result.current.fecha+' '+result.current.hora+' → '+day+' '+time+' · '+room);
  return json({ok:true,case:mapCase(result.next)});
 }
 if(p==='print'&&req.method==='POST'){
  const b=await body(req),ref=bounded(b.ref,16),mode=({grid:'MALLA',materials:'REQUERIMIENTOS',purchase:'SOLICITUD DE COMPRA'} as Record<string,string>)[String(b.mode)]||'PROGRAMA';
  if(!(isProgramDay(ref)||mode==='MALLA'&&isProgramDay(ref+'-01')))return json({error:'Seleccione la fecha del documento.'},400);
  await audit(s,'IMPRIMIR '+mode,'PROGRAMACIÓN','',ref);return json({ok:true});
 }
 return json({error:'Acción no disponible.'},404);
}

export function validateAffiliation(a:any):string{
 if(a===undefined)return '';
 if(!a||typeof a!=='object'||Array.isArray(a)||!Number.isSafeInteger(a.version)||a.version<0)return 'Consulta la ficha de afiliación antes de modificarla.';
 const fields=['eps','regimen','sisben','copago','rango'];
 if(fields.some(k=>typeof a[k]!=='string'||/[\x00-\x1f\x7f]/.test(a[k]))||Object.keys(a).some(k=>k!=='version'&&!fields.includes(k)))return 'Revisa los datos de afiliación.';
 if(a.eps.length>120||a.rango.length>45)return 'Revisa la longitud de la EPS y el rango.';
 if(!['','Contributivo','Subsidiado','Especial o de excepción','Particular','Otro'].includes(a.regimen))return 'Régimen inválido.';
 if(!['','Sin clasificación','No aplica'].includes(a.sisben)&&!/^(A[1-5]|B[1-7]|C([1-9]|1[0-8])|D([1-9]|1[0-9]|2[01]))$/.test(a.sisben))return 'Selecciona un grupo de Sisbén IV válido.';
 if(!['','Sí','No','Exento','No aplica','Por verificar'].includes(a.copago))return 'Revisa si aplica copago.';
 if(a.copago==='Sí'&&!a.rango.trim())return 'Indica el rango de copago confirmado por la entidad.';
 if(a.copago!=='Sí'&&a.rango)return 'Solo se registra rango si hay copago.';
 return '';
}
function affiliationOf(row:any,document:string){
 return {...readAffiliation(document,row?.affiliation),version:row?.affiliation_version||0};
}
export async function saveAffiliation(db:any,table:string,document:string,a:any){
 if(a===undefined)return;
 const error=validateAffiliation(a);
 if(error)throw Object.assign(Error(error),{status:400});
 const {version,eps,rango,...rest}=a;
 const encrypted=sealAffiliation(document,{...rest,eps:eps.trim(),rango:rango.trim()});
 const rows=await db.unsafe(`update ${table} set affiliation=$1,affiliation_version=affiliation_version+1,updated_at=now()
   where document=$2 and affiliation_version=$3 returning document`,[encrypted,document,version]);
 if(!rows.length)throw Object.assign(Error('La afiliación cambió. Consulta la ficha de nuevo antes de guardar.'),{status:409});
}
