import {encodePasp} from './record-vault.ts';
import {simulationSchema,simulationSql,paspOrigin} from './simulation-schema.ts';
// No patient seed, legacy migration, public-schema fallback, or external messaging.
import { buildCallQueue, followupState } from './followup.ts';
import { searchCare } from './care-search.ts';
import { calculateCallProductivity, callProductivityReport } from './nursing-productivity.ts';
export const PASP_PERMISSION_CATALOG = [
  'PASP_LLAMADAS_REGISTRAR', 'PASP_COORDINACION_GESTIONAR', 'PASP_SEGURIDAD_GESTIONAR', 'PASP_CONFIGURAR'
];
const institutional=paspOrigin==='INSTITUCIONAL';
const P=simulationSchema+'.qx_pasp_';
let FORM_SCHEMA=null;
let INDICATOR_DEFINITIONS={};
const STATUS=['NUEVO','RECIBIDO','EN_ANALISIS','EN_GESTION','REESCALADO','RESUELTO','CERRADO'];
const CASE_STATUS=['Abierto','En seguimiento','Pendiente de asistir a cita','Cerrado por seguimiento completado','Cerrado por imposibilidad de contacto'];
const CONTACT=['Sí','No','No contesta','Número errado','Buzón','No aplica','Hospitalizado','Fallecido'];
const EVENT_CLASSES=['POR_ANALIZAR','INCIDENTE_SIN_DANO','EVENTO_ADVERSO','COMPLICACION','RIESGO','DESCARTADO','INDETERMINADO'];
const PRIORITIES=['INMEDIATA','PRIORITARIA','NO_URGENTE','ADMINISTRATIVA'];
const CLINICAL_KEYS=['feelsWell','painControlled','painScore','fever','bleeding','discharge','rednessSwelling','badOdor','oralTolerance','urinaryElimination','bowelElimination','medicationsTaken','dischargeUnderstood','questions','dyspnea','chestPain','consciousnessChange','uncontrolledBleeding','severeUncontrolledPain','unableToUrinate','neurovascularChange','alteredConsciousness','urinaryRetention','progressiveLimbDeficit','catheterDrainageFailure','woundDeepOpening','persistentVomiting','liquidTolerance','clinicalDeterioration','abdominalDistension','unilateralLegSwelling'];
const PASP_PROTOCOL='POSTOPERATIVE_24H_DAY5';
const DEFAULT_CONFIG={sourceKind:paspOrigin,maxContactAttempts:null,responseTimesMinutes:{},escalationDirectory:[],appointmentExemptProcedures:[],simulationNotice:institutional?'':'Datos SIMULADOS. No corresponde a pacientes reales.',scheduling:{defaultMode:'SHEET_COMPATIBILITY'}};
class PaspError extends Error { constructor(message,status=400){super(message);this.status=status;} }
function fail(message,status=400){throw new PaspError(message,status);}
function object(x){if(typeof x==='string'){try{x=JSON.parse(x);}catch{return {};}}return x&&typeof x==='object'&&!Array.isArray(x)?x:{};}
function norm(x){return String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();}
function txt(x,max=4000){return String(x??'').trim().slice(0,max);}
function id(){return globalThis.crypto.randomUUID();}
function now(){return new Date().toISOString();}
function bogota(){const parts=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date());return {date:parts.slice(0,10),time:parts.slice(11,16)};}
function mode(){return String(globalThis.Bun?.env?.DATA_MODE||'').toUpperCase();}
function checkMode(){
 if(mode()!==(institutional?'PRODUCTION':'SIMULATED'))fail('El entorno de PASP no coincide con el esquema activo.',503);
}
function permission(ctx,p){return Array.isArray(ctx.permissions)&&(ctx.permissions.includes('*')||ctx.permissions.includes(p));}
function admin(ctx){return ['ADMIN','SUPERADMIN'].includes(String(ctx.session?.role||'').toUpperCase());}
function configPermission(ctx){return String(ctx.session?.role||'').toUpperCase()==='SUPERADMIN'||permission(ctx,'PASP_CONFIGURAR');}
function coordinationPermission(ctx){return admin(ctx)||permission(ctx,'PASP_COORDINACION_GESTIONAR')||permission(ctx,'COORDINACION_GESTIONAR');}
function safetyPermission(ctx){return admin(ctx)||permission(ctx,'PASP_SEGURIDAD_GESTIONAR')||permission(ctx,'SEGURIDAD_PACIENTE_GESTIONAR');}
function legacyClinicalPermission(ctx){return admin(ctx)||permission(ctx,'CUIDADOS_POSTOP');}
function callsPermission(ctx){return legacyClinicalPermission(ctx)||permission(ctx,'PASP_LLAMADAS_REGISTRAR');}
function escalationReadPermission(ctx){return admin(ctx)||permission(ctx,'COORDINACION_VER')||coordinationPermission(ctx)||safetyPermission(ctx);}
function requireAccess(ok){if(!ok)fail('No tiene permiso para esta acción PASP.',403);}
function actor(ctx){return {user:txt(ctx.session?.user||ctx.session?.username,100),name:txt(ctx.session?.name||ctx.session?.user||ctx.session?.username,120),role:txt(ctx.session?.role,80)};}
function checkVersion(b,row){if(!Number.isInteger(Number(b.expectedVersion))||Number(b.expectedVersion)<1)fail('Incluya la versión que está revisando.',400);if(Number(b.expectedVersion)!==Number(row.version))fail('Otra persona modificó el registro. Actualice la vista antes de guardar.',409);}
function date(x,label,optional=true){const v=txt(x,10);if(!v&&optional)return '';if(!/^\d{4}-\d{2}-\d{2}$/.test(v)||Number.isNaN(Date.parse(v+'T12:00:00Z'))||new Date(v+'T12:00:00Z').toISOString().slice(0,10)!==v)fail(label+' debe ser una fecha válida.');return v;}
function time(x){const v=txt(x,5);if(v&&!/^([01]\d|2[0-3]):[0-5]\d$/.test(v))fail('Hora inválida.');return v;}
function instant(x,label='Plazo'){const v=txt(x,80);if(v){if(!/^\d{4}-\d{2}-\d{2}T(?:[01]\d|2[0-3]):[0-5]\d(?::[0-5]\d(?:\.\d{1,3})?)?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d)$/.test(v)||Number.isNaN(Date.parse(v)))fail(label+' debe incluir fecha, hora y zona horaria.');date(v.slice(0,10),label,false);}return v?new Date(v).toISOString():'';}
async function body(req){const t=await req.text();if(t.length>65536)fail('Formulario demasiado grande.',413);try{const b=JSON.parse(t);if(!b||typeof b!=='object'||Array.isArray(b))fail('Formulario inválido.');return b;}catch(e){if(e instanceof PaspError)throw e;fail('No se pudo interpretar el formulario.');}}
async function readJson(path,required=false){const f=globalThis.Bun?.file(path);if(f&&await f.exists())return object(await f.json());if(required)throw new Error('Falta el archivo de esquema PASP '+path);return {};}
function seedRows(data,dict=false){const rows=Array.isArray(data.rows)?data.rows:Array.isArray(data.guides)?data.guides:Array.isArray(data.dictionary)?data.dictionary:[];const headers=data.headers||data.dictionaryHeaders||[];return rows.map((row,i)=>Array.isArray(row)?Object.fromEntries(headers.map((h,j)=>[h,row[j]??''])):object(row)).map((p,i)=>({id:txt(p.id||p['ID FICHA']||(dict?'DICT_'+norm(p.concept||p.CONCEPTO).replace(/ /g,'_'):'CARE_'+(i+1)),140),payload:p})).filter(x=>x.id);}
export async function initPasp(sql){
  checkMode();
  const migration=await globalThis.Bun.file('./pasp-migration.sql').text();
  // Bootstrap only the installation schema. Never relabel existing episodes.
  const ddl=simulationSql(migration).replaceAll("'SIMULADO'", "'"+paspOrigin+"'");
  await sql.unsafe(ddl);
  const [meta]=await sql.unsafe(`select pg_get_expr(d.adbin,d.adrelid) as origin
    from pg_attrdef d join pg_attribute a on a.attrelid=d.adrelid and a.attnum=d.adnum
    where d.adrelid='${P}episodes'::regclass and a.attname='source_kind'`);
  if(!meta?.origin?.startsWith("'"+paspOrigin+"'"))throw Error('Origen PASP incompatible con el esquema. No se migraron episodios.');
  FORM_SCHEMA=await readJson('./data/pasp-schema.json',true);
  INDICATOR_DEFINITIONS=await readJson('./data/pasp-indicators.json');
  if(institutional){
    FORM_SCHEMA.sourceKind=INDICATOR_DEFINITIONS.sourceKind=paspOrigin;
    FORM_SCHEMA.audit={...FORM_SCHEMA.audit,simulationOnly:false};
    INDICATOR_DEFINITIONS.implementationNotes=(INDICATOR_DEFINITIONS.implementationNotes||[]).filter(n=>!/datos simulados/i.test(n));
  }
  if(!Array.isArray(FORM_SCHEMA.headers)||FORM_SCHEMA.headers.length!==70)throw new Error('El esquema PASP debe conservar exactamente 70 encabezados.');
  await sql.unsafe(`insert into ${P}config(id,payload) values('SCHEMA',$1::jsonb) on conflict(id) do nothing`,[JSON.stringify(FORM_SCHEMA)]);
  const cfg=Object.assign({},DEFAULT_CONFIG,{scheduling:{...(FORM_SCHEMA.scheduling||DEFAULT_CONFIG.scheduling),defaultMode:PASP_PROTOCOL}});
  await sql.unsafe(`insert into ${P}config(id,payload) values('SETTINGS',$1::jsonb) on conflict(id) do nothing`,[JSON.stringify(cfg)]);
  if(institutional)return; // Only locally approved care materials in production.
  const care=await readJson('./data/care-catalog.json'),dictionary=await readJson('./data/care-dictionary.json');
  for(const x of seedRows(care))await sql.unsafe(`insert into ${P}care_catalog(id,payload) values($1,$2::jsonb) on conflict(id) do nothing`,[x.id,JSON.stringify(x.payload)]);
  for(const x of seedRows(dictionary,true))await sql.unsafe(`insert into ${P}dictionary(id,payload) values($1,$2::jsonb) on conflict(id) do nothing`,[x.id,JSON.stringify(x.payload)]);
}
async function schema(sql){const r=await sql.unsafe(`select payload from ${P}config where id='SCHEMA'`);return r.length?object(r[0].payload):FORM_SCHEMA||{};}
function standardLegacySchedule(r){return (!r.defaultMode||r.defaultMode==='SHEET_COMPATIBILITY')&&Number(r.first?.offsetCalendarDays??2)===2&&Number(r.second?.offsetCalendarDays??3)===3&&(!r.second?.base||r.second.base==='firstCall.realDate')&&r.first?.rollForwardToBusinessDay!==false&&r.second?.rollForwardToBusinessDay!==false;}
async function config(sql){const r=await sql.unsafe(`select version,payload from ${P}config where id='SETTINGS'`);const saved=Object.assign({},DEFAULT_CONFIG,object(r[0]?.payload));const plan=object(saved.scheduling);if(!plan.protocolReviewed&&standardLegacySchedule(plan))saved.scheduling={...plan,defaultMode:PASP_PROTOCOL};return {config:saved,version:Number(r[0]?.version||1)};}
function getPath(o,path){return String(path).split('.').reduce((v,k)=>v&&typeof v==='object'?v[k]:undefined,o);}
function matrix(episode,s){return Object.fromEntries((s.headers||[]).map(h=>{const v=getPath(episode,h.id);return [h.label,v===undefined||v===null?'':typeof v==='boolean'?(v?'Sí':'No'):v];}));}
function holidays(config,s){return new Set((config.scheduling?.holidays||s.scheduling?.holidays||[]).map(x=>typeof x==='string'?x:(x.date||x.fecha||x.iso||'')).filter(Boolean));}
function schedulingConfig(config,s){const original=object(s.scheduling),edited=object(config.scheduling);return Object.assign({},original,edited,{first:Object.assign({},original.first,edited.first),second:Object.assign({},original.second,edited.second)});}
function validateSettings(next,s){const r=schedulingConfig(next,s);if(!['SHEET_COMPATIBILITY','CALENDAR_DAYS',PASP_PROTOCOL].includes(r.defaultMode||'SHEET_COMPATIBILITY'))fail('Seleccione un modo de programación válido.');for(const key of ['first','second'])if(!Number.isInteger(Number(r[key]?.offsetCalendarDays))||Number(r[key].offsetCalendarDays)<0||Number(r[key].offsetCalendarDays)>365)fail('El intervalo de '+key+' debe ser un entero entre 0 y 365 días.');if(r.first.base&&r.first.base!=='surgeryDate')fail('La primera llamada se programa a partir de la fecha de cirugía.');if(!['firstCall.realDate','firstCall.scheduledDate'].includes(r.second.base||'firstCall.realDate'))fail('Base de segunda llamada inválida.');if(r.weekendDays!==undefined&&(!Array.isArray(r.weekendDays)||r.weekendDays.some(x=>!Number.isInteger(Number(x))||Number(x)<0||Number(x)>6)||new Set(r.weekendDays.map(Number)).size===7))fail('Configure al menos un día hábil por semana.');if(r.holidays!==undefined){if(!Array.isArray(r.holidays)||r.holidays.length>1500)fail('Calendario de festivos inválido.');for(const h of r.holidays)date(typeof h==='string'?h:object(h).date,'Fecha del calendario',false);}const attempts=next.maxContactAttempts??next.minimumAttempts;if(attempts!==null&&attempts!==undefined&&(!Number.isInteger(Number(attempts))||Number(attempts)<1||Number(attempts)>100))fail('Número de intentos inválido.');next.maxContactAttempts=attempts===null||attempts===undefined?null:Number(attempts);next.minimumAttempts=next.maxContactAttempts;
 const offsets=approvedFollowupOffsets(r);
 if(!Number.isInteger(offsets.firstHours)||offsets.firstHours<1||offsets.firstHours>336||!Number.isInteger(offsets.secondDay)||offsets.secondDay<1||offsets.secondDay>365)fail('Indique de 1 a 336 horas para la primera llamada y un día posoperatorio entre 1 y 365.');
 if(r.defaultMode===PASP_PROTOCOL&&offsets.firstHours>offsets.secondDay*24)fail('El plazo de la primera llamada no puede quedar después del día de la segunda.');
 next.scheduling={...r,...offsets,protocolReviewed:true};
 if(next.responseTimesMinutes!==undefined){if(!next.responseTimesMinutes||typeof next.responseTimesMinutes!=='object'||Array.isArray(next.responseTimesMinutes))fail('Plazos de respuesta inválidos.');for(const [key,value] of Object.entries(next.responseTimesMinutes))if(!PRIORITIES.includes(key)||!Number.isInteger(value)||value<0||value>525600)fail('Plazo de respuesta inválido.');}
 if(next.escalationDirectory!==undefined){if(!Array.isArray(next.escalationDirectory)||next.escalationDirectory.length>250)fail('Directorio inválido.');for(const item of next.escalationDirectory)if(!item||!['Coordinación de Cirugía','Seguridad del Paciente','Especialista tratante','Dirección Médica','Programación / Consulta Externa','Urgencias'].includes(item.area)||!txt(item.recipient)||txt(item.recipient).length>180)fail('Revise área y receptor del directorio de escalamiento.');}
 return next;}
function scheduled(base,rule,config,s){if(!base)return '';const r=schedulingConfig(config,s),stage=r[rule]||{},offset=Number(stage.offsetCalendarDays??(rule==='first'?2:3)),d=new Date(date(base,'Fecha base',false)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+offset);const h=holidays(config,s),weekends=new Set((r.weekendDays||[0,6]).map(Number));if(r.defaultMode==='CALENDAR_DAYS'||stage.rollForwardToBusinessDay===false)return d.toISOString().slice(0,10);for(let i=0;i<370;i++){const value=d.toISOString().slice(0,10);if(!weekends.has(d.getUTCDay())&&!h.has(value))return value;d.setUTCDate(d.getUTCDate()+1);}fail('No se pudo calcular fecha con el calendario configurado.');}
function approvedFollowupOffsets(r:{firstHours?:number;secondDay?:number}={}){return {firstHours:Number(r.firstHours??24),secondDay:Number(r.secondDay??5)};}
function datePlusDays(base,days){const d=new Date(date(base,'Fecha de cirugía',false)+'T12:00:00Z');d.setUTCDate(d.getUTCDate()+days);return d.toISOString().slice(0,10);}
function actualEnd(source){const t=String(source.horaFinCirugia||'').trim().slice(0,5),start=String(source.horaInicioCirugia||'').trim().slice(0,5);if(!/^([01]\d|2[0-3]):[0-5]\d$/.test(t)||!/^([01]\d|2[0-3]):[0-5]\d$/.test(start))return {};return {surgeryEndTime:t,surgeryEndDate:t<start?datePlusDays(source.fecha,1):source.fecha};}
function firstPlan(episode,config,s){
 if(episode.schedulingPolicy!==PASP_PROTOCOL)return {scheduledDate:scheduled(episode.surgeryDate,'first',config,s)};
 const {firstHours}=approvedFollowupOffsets(episode.followupOffsets);
 const day=episode.surgeryEndDate||episode.surgeryDate;
 if(!episode.surgeryEndTime)return {scheduledDate:datePlusDays(day,Math.ceil(firstHours/24))};
 const scheduledAt=new Date(Date.parse(day+'T'+episode.surgeryEndTime+':00Z')+firstHours*3600000).toISOString();
 return {scheduledDate:scheduledAt.slice(0,10),scheduledTime:scheduledAt.slice(11,16)};
}
function secondScheduled(episode,config,s){if(episode.schedulingPolicy===PASP_PROTOCOL)return episode.call1?.realDate?datePlusDays(episode.surgeryEndDate||episode.surgeryDate,approvedFollowupOffsets(episode.followupOffsets).secondDay):'';const r=schedulingConfig(config,s),base=r.second.base==='firstCall.scheduledDate'?episode.call1?.scheduledDate:episode.call1?.realDate;return scheduled(base,'second',config,s);}
async function history(tx,ctx,episodeId,escalationId,action,details={}){const a=actor(ctx),entry=Object.assign({id:id(),episodeId:episodeId||'',escalationId:escalationId||'',action,actor:a.user,actorName:a.name,actorRole:a.role,timestamp:now(),sourceKind:paspOrigin},details);await tx.unsafe(`insert into ${P}history(id,episode_id,escalation_id,payload) values($1,$2,$3,$4::jsonb)`,[entry.id,episodeId||null,escalationId||null,encodePasp(entry)]);await tx.unsafe(`insert into ${simulationSchema}.qx_event_outbox(entity_type,entity_id,action,payload) values('PASP',$1,$2,$3::jsonb)`,[episodeId||escalationId||'',action,JSON.stringify({episodeId:episodeId||'',escalationId:escalationId||'',version:details.version||null,sourceKind:paspOrigin})]);return entry;}
async function lockEpisode(tx,episodeId){const rows=await tx.unsafe(`select id,version,payload from ${P}episodes where id=$1 for update`,[episodeId]);if(!rows.length)fail('Episodio PASP no encontrado.',404);if(object(rows[0].payload).sourceKind!==paspOrigin)fail('El origen de la ficha no corresponde a esta instalación.',403);return rows[0];}
async function updateEpisode(tx,row,payload){const version=Number(row.version)+1;payload.version=version;payload.updatedAt=now();await tx.unsafe(`update ${P}episodes set version=$1,payload=$2::jsonb,updated_at=now() where id=$3`,[version,encodePasp(payload),row.id]);return payload;}
function redactSafetyEscalation(ctx,item){
  if(safetyPermission(ctx))return item;
  if(norm(item.area)!=='SEGURIDAD DEL PACIENTE')return item;
  return {
    id:item.id,
    episodeId:item.episodeId,
    callId:item.callId||null,
    sourceKind:item.sourceKind,
    version:item.version,
    area:item.area,
    status:item.status,
    priority:item.priority,
    sentAt:item.sentAt,
    deadline:item.deadline,
    safetyRestricted:true
  };
}
async function fullEpisode(sql,episodeId,s,ctx){
  const r=await sql.unsafe(`select version,payload from ${P}episodes where id=$1`,[episodeId]);
  if(!r.length)fail('Episodio PASP no encontrado.',404);
  const e=Object.assign({},object(r[0].payload),{version:Number(r[0].version)});
  const queries=await Promise.all([
    sql.unsafe(`select payload from ${P}calls where episode_id=$1 order by call_number`,[episodeId]),
    sql.unsafe(`select version,payload from ${P}escalations where episode_id=$1 order by created_at,id`,[episodeId]),
    sql.unsafe(`select payload from ${P}history where episode_id=$1 order by created_at,id`,[episodeId]),
    sql.unsafe(`select payload from ${P}addenda where episode_id=$1 order by created_at,id`,[episodeId])
  ]);
  e.addenda=queries[3].map(x=>object(x.payload));
  e.calls=queries[0].map(x=>{const call=object(x.payload);return Object.assign({},call,{addenda:e.addenda.filter(a=>a.callId===call.id)});});
  e.escalations=queries[1].map(x=>Object.assign({},object(x.payload),{version:Number(x.version)})).map(x=>ctx?redactSafetyEscalation(ctx,x):x);
  e.history=queries[2].map(x=>object(x.payload));
  if(ctx&&!safetyPermission(ctx)&&!coordinationPermission(ctx))e.history=[];
  e.matrix=matrix(e,s);
  return e;
}
function validateEpisode(b){if(b.sourceKind!==paspOrigin)fail('El origen del episodio no corresponde a esta instalación.');
 if(!institutional&&b.simulationConfirmed!==true)fail('Confirme que los datos son SIMULADOS.');
 if(institutional&&b.simulationConfirmed===true)fail('No se admiten fichas de simulación.');
 if(b.surgeryConfirmed!==true)fail('Confirme que la cirugía ya fue realizada.');const p={sourceKind:paspOrigin,surgeryConfirmed:true,sourceCaseId:txt(b.sourceCaseId,140)};for(const key of ['patientName','documentNumber','phone','specialist','specialty','procedure'])p[key]=txt(b[key],key==='procedure'?500:180);if(!p.patientName||!p.documentNumber||!p.procedure)fail('Nombre, documento y procedimiento son obligatorios.');p.surgeryDate=date(b.surgeryDate,'Fecha de cirugía',false);p.patientStatus=txt(b.patientStatus)||'Ambulatorio';if(!['Ambulatorio','Hospitalizado','Fallecido'].includes(p.patientStatus))fail('Estado de usuario inválido.');const a=object(b.appointment);p.appointment={date:date(a.date,'Cita POP'),time:time(a.time),sameSpecialist:txt(a.sameSpecialist)||'',status:txt(a.status)||(a.date?'Programada':'Pendiente')};if(!['Pendiente','Programada','Reprogramar cita','Asistió','No aplica','Fallecido'].includes(p.appointment.status))fail('Estado de cita inválido.');return p;}
function initializeEpisode(episode,config,s,ctx){
  const e={...episode,id:id(),registeredAt:bogota().date,createdAt:now(),createdBy:actor(ctx).user,version:1,caseStatus:'Abierto',coordinationStatus:'Activo',coordination:{status:'Activo',spNotified:'No'},safetyAlert:'No',schedulingPolicy:config.scheduling?.defaultMode||'SHEET_COMPATIBILITY'};
  e.paspCode=(institutional?'PASP-':'SIM-PASP-')+e.id.slice(0,8).toUpperCase();
  if(e.schedulingPolicy===PASP_PROTOCOL)e.followupOffsets=approvedFollowupOffsets(config.scheduling);
  e.call1=firstPlan(e,config,s);
  e.call2={scheduledDate:secondScheduled(e,config,s)};
  return e;
}
async function insertEpisode(tx,ctx,e,action){
  // The existing partial unique index serializes creation by surgical case, even
  // if an operator independently starts a manual episode at the same time.
  const rows=await tx.unsafe(`insert into ${P}episodes(id,payload) values($1,$2::jsonb)
    on conflict ((payload->>'sourceCaseId'))
    where payload->>'sourceCaseId' is not null and payload->>'sourceCaseId' <> ''
    do nothing returning id`,[e.id,encodePasp(e)]);
  if(!rows.length)return false;
  await history(tx,ctx,e.id,null,action,{version:1,newState:e.caseStatus});
  return true;
}
// Called only after scoping and authorizing the source surgical case.
export async function syncAdministrativePaspAppointment(tx,session,caseId,appointmentDate,appointmentTime){
 checkMode();
 const [row]=await tx.unsafe(`select id,version,payload from ${P}episodes where payload->>'sourceCaseId'=$1 for update`,[caseId]);
 if(!row)return true;
 const e=object(row.payload),previous=object(e.appointment);
 if(String(e.caseStatus||'').startsWith('Cerrado')||['Asistió','No aplica','Fallecido'].includes(previous.status))return false;
 const appointment={...previous,date:appointmentDate,time:appointmentTime,status:'Programada'};
 await updateEpisode(tx,row,{...e,appointment});
 await history(tx,{session},row.id,null,'CITA_POP_PROGRAMADA',{previousDate:previous.date||'',date:appointmentDate});
 return true;
}
export async function enrollDischargedPasp(tx,session,source){
  checkMode();
  if(source?.estado!=='ALTA'||!source.operado)return false;
  if(!source.id||!txt(source.paciente)||!txt(source.documento)||!txt(source.procedimiento)||!source.fecha)return false;
  // Incomplete legacy records must not prevent a valid operational discharge.
  // Leave them for the existing queue/manual correction path, never invent dates.
  let e;
  try{
    e=validateEpisode({sourceKind:paspOrigin,simulationConfirmed:!institutional,surgeryConfirmed:true,sourceCaseId:source.id,
      patientName:source.paciente,documentNumber:source.documento,phone:source.telefono,specialist:source.especialista,specialty:source.especialidad,
      procedure:source.procedimiento,surgeryDate:source.fecha,patientStatus:'Ambulatorio',
      appointment:{date:source.fechaCitaPop,time:source.horaCitaPop}});
  }catch(error){
    if(error instanceof PaspError&&error.status===400)return false;
    throw error;
  }
  const ctx={session},s=await schema(tx),cfg=(await config(tx)).config;
  const episode=initializeEpisode({...e,...actualEnd(source)},cfg,s,ctx);
  return insertEpisode(tx,ctx,episode,institutional?'EPISODIO_CREADO_AL_ALTA':'EPISODIO_SIMULADO_CREADO_AL_ALTA');
}
function validateClinical(value,connected){const c=object(value),out={};if(!connected&&Object.values(c).some(x=>x!==''&&x!==null&&x!==undefined))fail('No hubo contacto: deje la evaluación clínica sin diligenciar.');if(!connected)return out;for(const key of CLINICAL_KEYS){if(c[key]===null||c[key]===undefined||c[key]==='')continue;const v=typeof c[key]==='boolean'?(c[key]?'Sí':'No'):txt(c[key],500);if(key==='painScore'&&!/^(?:[0-9]|10|No aplica|No contesta|Hospitalizado)$/.test(v))fail('EVA debe estar entre 0 y 10 o indicar que no pudo evaluarse.');out[key]=v;}return out;}
function urgent(c,classification){return norm(classification)==='HALLAZGO CLINICO URGENTE PRIORITARIO'||['dyspnea','chestPain','consciousnessChange','uncontrolledBleeding','severeUncontrolledPain','unableToUrinate','neurovascularChange','alteredConsciousness','urinaryRetention','progressiveLimbDeficit','catheterDrainageFailure','woundDeepOpening','clinicalDeterioration'].some(k=>norm(c[k])==='SI')||(norm(c.persistentVomiting)==='SI'&&norm(c.liquidTolerance)==='NO');}
function safeExtra(raw){const e=object(raw),out={};for(const k of ['identityVerified','authorizationConfirmed','respondent','contactMedium','educationProvided','teachBack','safetyInstruction']){const v=e[k];if(v!==undefined)out[k]=typeof v==='boolean'?v:txt(v,3000);}const details=object(e.details);out.details=Object.fromEntries(Object.entries(details).slice(0,30).filter(([k])=>/^[A-Za-z0-9_-]{1,60}$/.test(k)).map(([k,v])=>[k,txt(v,3000)]));return out;}
function validateCall(b,ctx,s){const c={},a=actor(ctx),stamp=bogota();c.id=id();c.episodeId=txt(b.episodeId,140);c.sourceKind=paspOrigin;c.number=b.number===undefined?null:Number(b.number);if(c.number!==null&&(!Number.isInteger(c.number)||c.number<1||c.number>1000))fail('Número de llamada inválido.');c.realDate=date(b.realDate||stamp.date,'Fecha real',false);
if(c.realDate>stamp.date)fail('La fecha real de una llamada realizada no puede estar en el futuro.');
if(c.realDate!==stamp.date){
  const reason=txt(b.realDateReason||b.dateOverrideReason,4000);
  if(!reason)fail('Documente el motivo cuando la fecha real de la llamada sea diferente a hoy.');
  c.realDateReason=reason;
}
c.time=time(b.time||stamp.time);c.recordedAt=now();c.professional=a.name;c.recordedBy=a.user;c.professionalUserId=txt(ctx.session?.uid,140);c.contactResult=txt(b.contactResult);if(!(s.lists?.['Resultado contacto']||CONTACT).includes(c.contactResult))fail('Resultado del contacto inválido.');const connected=c.contactResult==='Sí';c.clinical=validateClinical(b.clinical,connected);c.extra=safeExtra(b.extra);
const condition=object(b.extra).patientCondition;
if(condition!==undefined&&condition!==''){
 if(!['Ambulatorio','Hospitalizado','No confirmado'].includes(condition))fail('Seleccione una condición actual válida.');
 c.extra.patientCondition=condition;
}
if(connected&&(c.extra.identityVerified!==true||c.extra.authorizationConfirmed!==true))fail('Confirme identidad y autorización del interlocutor para registrar una llamada efectiva.');c.observations=txt(b.observations,10000);const nonContactClass=c.contactResult==='Número errado'?'Hallazgo administrativo':c.contactResult==='No'?'No contesta':CONTACT.includes(c.contactResult)?c.contactResult:'Hallazgo administrativo';c.classification=txt(b.classification)||(!connected?nonContactClass:'');const list=s.lists?.['Clasificación hallazgo']||[];if(c.classification&&!list.includes(c.classification))fail('Clasificación del hallazgo inválida.');if(!connected&&c.classification==='Evolución esperada')fail('Sin contacto no puede concluir evolución esperada.');c.conduct=txt(b.conduct);if(c.conduct&&!(s.lists?.Conducta||[]).includes(c.conduct))fail('Conducta inválida.');for(const k of ['escalationResponsible'])c[k]=txt(b[k],180);for(const k of ['escalationDate','citationDate','scheduledDate'])c[k]=date(b[k],k);for(const k of ['appointmentAttendance','stitchesRemoved','woundReviewed']){const value=txt(b[k]);if(!connected&&value)fail('No hubo contacto: no registre asistencia ni procedimientos como observados.');if(value)c[k]=value;}c.urgentSafety=urgent(c.clinical,c.classification);if(connected&&(!c.classification||!c.conduct))fail('Para una llamada efectiva registre clasificación y conducta. La orientación urgente no debe esperar el formulario.');c.eventAssessment=c.classification==='Evento o incidente'?'SOSPECHA':'NO_DETERMINADO';return c;}
async function createEscalation(tx,ctx,episode,call,raw){
  const b=object(raw),area=txt(b.area)||'Coordinación de Cirugía',safety=norm(area)==='SEGURIDAD DEL PACIENTE';
  const allowed=['Coordinación de Cirugía','Seguridad del Paciente','Especialista tratante','Dirección Médica','Programación / Consulta Externa','Urgencias'];
  if(!allowed.includes(area))fail('Área de escalamiento inválida.');
  if(safety&&!txt(b.reason||b.safetyReason)&&call?.classification!=='Evento o incidente')fail('Describa el criterio de seguridad o la derivación expresa; no basta con que el usuario no conteste.');
  const priority=call?.urgentSafety?'INMEDIATA':call?.classification==='Hallazgo clínico prioritario'?'PRIORITARIA':!call||call.contactResult!=='Sí'||call.classification==='Hallazgo administrativo'?'ADMINISTRATIVA':'NO_URGENTE';
  const sentAt=now();
  const policy=(await config(tx)).config,minutes=policy.responseTimesMinutes?.[priority];
  const deadline=Number.isInteger(minutes)&&minutes>=0?new Date(Date.parse(sentAt)+minutes*60000).toISOString():'';
  const p={
    id:id(),episodeId:episode.id,callId:call?.id||null,sourceKind:paspOrigin,version:1,area,
    recipient:txt(b.recipient||call?.escalationResponsible,180),priority,status:'NUEVO',
    situation:txt(b.situation||call?.observations,10000),background:txt(b.background,4000),
    assessment:txt(b.assessment||call?.classification,4000),recommendation:txt(b.recommendation||call?.conduct,4000),
    channel:txt(b.channel)||'Bandeja interna',sentAt,deadline,
    reason:txt(b.reason||b.safetyReason,4000),eventAssessment:safety?'SOSPECHA':'NO_DETERMINADO',
    eventClassification:'POR_ANALIZAR',causality:'NO_DETERMINADA',createdBy:actor(ctx).user
  };
  await tx.unsafe(`insert into ${P}escalations(id,episode_id,call_id,payload) values($1,$2,$3,$4::jsonb)`,[p.id,p.episodeId,p.callId,encodePasp(p)]);
  await history(tx,ctx,episode.id,p.id,'ESCALAMIENTO_CREADO',{newState:p.status,version:1,area:p.area,priority:p.priority});
  return p;
}
function thirdPlan(episode,raw,ctx,baseDate){
  const plan=object(raw),old=object(episode.call3);
  if(old.id||old.realDate)fail('La tercera llamada ya fue registrada. Su ficha se conserva.',409);
  if(typeof plan.enabled!=='boolean')fail('Indique si desea programar una tercera llamada.');
  if(!plan.enabled){if(old.scheduledDate&&!txt(plan.reason))fail('Documente el motivo para retirar la programación.');return {scheduledDate:'',scheduledTime:'',planningReason:txt(plan.reason,4000),plannedBy:actor(ctx).user,plannedAt:now()};}
  const scheduledDate=date(plan.date,'Fecha de tercera llamada',false),scheduledTime=time(plan.time);
  if(scheduledDate<baseDate)fail('La tercera llamada no puede programarse antes de la segunda.');
  if(!txt(plan.reason))fail('Registre el motivo de la tercera llamada.');
  return {scheduledDate,scheduledTime,planningReason:txt(plan.reason,4000),plannedBy:actor(ctx).user,plannedAt:now(),sourceCallId:episode.call2?.id||''};
}
async function saveThirdPlan(ctx,episodeId,b,s){
  requireAccess(callsPermission(ctx));
  return ctx.sql.begin(async tx=>{
    const row=await lockEpisode(tx,episodeId);checkVersion(b,row);const e=object(row.payload);
    if(String(e.caseStatus||'').startsWith('Cerrado')||e.patientStatus==='Fallecido')fail('Reabra el episodio antes de programar llamadas.',409);
    const calls=await tx.unsafe(`select payload from ${P}calls where episode_id=$1 order by call_number`,[episodeId]);
    const second=calls.map(x=>object(x.payload)).find(c=>c.number===2);
    if(!second)fail('Registre la segunda llamada antes de programar la tercera.',409);
    if(calls.some(x=>Number(object(x.payload).number)>=3))fail('La tercera llamada ya fue registrada.',409);
    e.call3=thirdPlan(e,b,ctx,second.realDate);
    const updated=await updateEpisode(tx,row,e);await history(tx,ctx,e.id,null,e.call3.scheduledDate?'TERCERA_LLAMADA_PROGRAMADA':'AGENDA_TERCERA_LLAMADA_RETIRADA',{...e.call3,version:updated.version});
    return {ok:true,episode:await fullEpisode(tx,e.id,s,ctx)};
  });
}
async function saveCall(ctx,b,s){
  if(b.sourceKind!==undefined&&b.sourceKind!==paspOrigin)fail('El origen de la llamada no corresponde a esta instalación.');
  requireAccess(callsPermission(ctx));const episodeId=txt(b.episodeId,140),clientKey=txt(b.idempotencyKey,140);
  return ctx.sql.begin(async tx=>{
    const row=await lockEpisode(tx,episodeId),episode=object(row.payload);
    if(clientKey){const old=await tx.unsafe(`select payload from ${P}calls where episode_id=$1 and client_key=$2`,[episodeId,clientKey]);if(old.length)return {ok:true,episode:await fullEpisode(tx,episode.id,s,ctx),call:object(old[0].payload),replayed:true};}
    const call=validateCall(b,ctx,s);
    if(norm(b.escalation?.area)==='SEGURIDAD DEL PACIENTE'||norm(call.conduct)==='REPORTE SEGURIDAD DEL PACIENTE')
      fail('El reporte de Seguridad del Paciente se realiza desde Gestión de Coordinación.');
    if(episode.surgeryDate&&call.realDate<episode.surgeryDate)fail('La fecha real de la llamada no puede ser anterior a la cirugía.');
    checkVersion(b,row);if(String(episode.caseStatus||'').startsWith('Cerrado'))fail('Reabra el caso con motivo antes de registrar nuevas llamadas.',409);
    const numbers=await tx.unsafe(`select coalesce(max(call_number),0) as max_number from ${P}calls where episode_id=$1`,[call.episodeId]);const next=Number(numbers[0]?.max_number||0)+1;
    if(call.number!==null&&call.number!==next)fail('Registre una ficha nueva con el próximo número de llamada '+next+'. Las fichas anteriores son inmutables.',409);
    call.number=next;if(call.number===3&&!episode.call3?.scheduledDate)fail('Programe la tercera llamada desde la segunda antes de registrarla.',409);if(b.thirdCall!==undefined&&call.number!==2)fail('La programación de tercera llamada se realiza desde la segunda.');const cfg=(await config(tx)).config,key='call'+call.number,before=object(episode[key]);
    const first=call.number===1?firstPlan(episode,cfg,s):{};const planned=call.number===1?first.scheduledDate:call.number===2?secondScheduled(episode,cfg,s):'';
    call.scheduledDate=call.scheduledDate||before.scheduledDate||planned;
    if(b.scheduledDate&&call.scheduledDate!==(before.scheduledDate||planned)){if(!txt(b.scheduleOverrideReason||b.reason))fail('Una fecha programada manual requiere motivo.');call.scheduleOverrideReason=txt(b.scheduleOverrideReason||b.reason,4000);}
    if(!call.scheduleOverrideReason&&(before.scheduledTime||first.scheduledTime))call.scheduledTime=before.scheduledTime||first.scheduledTime;
    if(call.number<=3)episode[key]=call;
    if(call.number===2&&b.thirdCall!==undefined){episode.call3=thirdPlan(episode,b.thirdCall,ctx,call.realDate);if(episode.call3.scheduledDate)await history(tx,ctx,episode.id,null,'TERCERA_LLAMADA_PROGRAMADA',{...episode.call3,sourceCallId:call.id});}
    if(call.number===1)episode.call2=Object.assign({},object(episode.call2),{scheduledDate:episode.call2?.scheduledDate||secondScheduled(episode,cfg,s)});
    episode.caseStatus='En seguimiento';episode.coordination=Object.assign({},object(episode.coordination),{status:'Activo'});episode.coordinationStatus='Activo';
    const safetyCriterion=call.classification==='Evento o incidente';episode.safetyAlert=safetyCriterion?'Sí':episode.safetyAlert||'No';
    await tx.unsafe(`insert into ${P}calls(id,episode_id,call_number,client_key,payload) values($1,$2,$3,$4,$5::jsonb)`,[call.id,episode.id,call.number,clientKey||null,encodePasp(call)]);
    const raw=object(b.escalation),needsCoord=safetyCriterion||call.contactResult!=='Sí'||call.classification==='Hallazgo administrativo'||call.classification==='Hallazgo clínico no urgente'||call.classification==='Hallazgo clínico prioritario'||call.urgentSafety;
    let escalation=null;if(raw.area||needsCoord)escalation=await createEscalation(tx,ctx,episode,call,Object.assign({},raw,{area:raw.area||'Coordinación de Cirugía'}));
    const updated=await updateEpisode(tx,row,episode);await history(tx,ctx,episode.id,escalation?.id||null,'LLAMADA_REGISTRADA',{callId:call.id,callNumber:call.number,contactResult:call.contactResult,version:updated.version,realDateReason:call.realDateReason||'',scheduleOverrideReason:call.scheduleOverrideReason||''});
    return {ok:true,episode:await fullEpisode(tx,episode.id,s,ctx),call,escalation};
  });
}
async function saveAddendum(ctx,callId,b,s){requireAccess(callsPermission(ctx)||coordinationPermission(ctx)||safetyPermission(ctx));if(!txt(b.reason)||!txt(b.content))fail('La adenda requiere motivo y contenido.');return ctx.sql.begin(async tx=>{const row=await lockEpisode(tx,txt(b.episodeId,140));checkVersion(b,row);const calls=await tx.unsafe(`select payload from ${P}calls where id=$1 and episode_id=$2`,[callId,row.id]);if(!calls.length)fail('Ficha de llamada no encontrada.',404);const original=object(calls[0].payload),a=actor(ctx),entry={id:id(),episodeId:row.id,callId,sourceKind:paspOrigin,reason:txt(b.reason,4000),content:txt(b.content,12000),author:a.name,authorUser:a.user,authorRole:a.role,recordedAt:now()};if(b.clinical!==undefined)entry.clinical=validateClinical(b.clinical,original.contactResult==='Sí');if(b.classification!==undefined){const value=txt(b.classification);if(!(s.lists?.['Clasificación hallazgo']||[]).includes(value))fail('Clasificación de adenda inválida.');if(original.contactResult!=='Sí'&&value==='Evolución esperada')fail('No puede concluir recuperación normal sin contacto.');entry.classification=value;entry.eventAssessment=value==='Evento o incidente'?'SOSPECHA':'NO_DETERMINADO';}if(b.conduct!==undefined){const value=txt(b.conduct);if(!(s.lists?.Conducta||[]).includes(value))fail('Conducta de adenda inválida.');entry.conduct=value;}await tx.unsafe(`insert into ${P}addenda(id,episode_id,call_id,payload) values($1,$2,$3,$4::jsonb)`,[entry.id,row.id,callId,encodePasp(entry)]);const e=object(row.payload),updated=await updateEpisode(tx,row,e);await history(tx,ctx,row.id,null,'ADENDA_LLAMADA_REGISTRADA',{callId,addendumId:entry.id,reason:entry.reason,version:updated.version});return {ok:true,addendum:entry,episode:await fullEpisode(tx,row.id,s,ctx)};});}
async function saveCoordination(ctx,episodeId,b,s){
  requireAccess(coordinationPermission(ctx));
  return ctx.sql.begin(async tx=>{
    const row=await lockEpisode(tx,episodeId);checkVersion(b,row);
    const e=object(row.payload),c=Object.assign({},object(e.coordination)),a=actor(ctx),previousCoordination=c.status||'Activo';
    for(const key of ['initialObservation1','initialObservation2','analysis1','analysis2','status'])if(b[key]!==undefined)c[key]=txt(b[key],10000);
    if(c.status&&!(s.lists?.['Estado pendiente']||['Activo','Cerrado','No aplica']).includes(c.status))fail('Estado de Coordinación inválido.');
    c.reviewer=a.name;c.reviewedAt=now();
    if(b.spNotified!==undefined){
      if(!['Sí','No','No aplica'].includes(b.spNotified))fail('Notificación de Seguridad del Paciente inválida.');
      if(b.spNotified==='Sí'){const evidence=await tx.unsafe(`select id from ${P}escalations where episode_id=$1 and payload->>'area'='Seguridad del Paciente' limit 1`,[episodeId]);if(!evidence.length&&!txt(b.notificationEvidence))fail('Registre derivación real o soporte de notificación; una alarma no equivale a notificación.');c.notificationEvidence=txt(b.notificationEvidence,3000);}
      c.spNotified=b.spNotified;
    }
    if(['Cerrado','No aplica'].includes(c.status)&&c.status!==previousCoordination){
      if(!txt(b.reason))fail('Cerrar o marcar No aplica en Coordinación requiere motivo.');
      const escalations=await tx.unsafe(`select payload from ${P}escalations where episode_id=$1 for update`,[episodeId]);
      const open=escalations.map(x=>object(x.payload)).filter(x=>norm(x.area)!=='SEGURIDAD DEL PACIENTE'&&!['RESUELTO','CERRADO'].includes(x.status)&&x.transfer?.accepted!==true);
      if(open.length)fail('Coordinación tiene hallazgos sin resolución verificada ni transferencia aceptada. Seguridad del Paciente conserva su cierre independiente.');
      for(const number of [1,2]){
        const call=object(e['call'+number]),requiresAnalysis=!!call.id&&(call.contactResult!=='Sí'||!!call.classification&&call.classification!=='Evolución esperada');
        if(requiresAnalysis&&!txt(c['analysis'+number]))fail('Documente análisis y resolución de la llamada '+number+' antes de cerrar Coordinación.');
      }
      if(c.status==='Cerrado'&&!txt(c.analysis1||c.analysis2))fail('Cerrar Coordinación requiere análisis y resolución documentados.');
      c.closedAt=now();c.closedBy=a.user;c.closeReason=txt(b.reason,4000);
    }else if(previousCoordination==='Cerrado'&&c.status!=='Cerrado'){
      if(!txt(b.reason))fail('Reabrir Coordinación requiere motivo.');c.reopenedAt=now();
    }
    const status=txt(b.caseStatus);
    if(status){
      if(!CASE_STATUS.includes(status))fail('Estado del caso inválido.');
      if(status.startsWith('Cerrado')){
        if(!txt(b.reason)||!txt(c.analysis1||c.analysis2))fail('El cierre requiere motivo y análisis/resolución de Coordinación.');
        if(status==='Cerrado por imposibilidad de contacto'){
          const calls=await tx.unsafe(`select payload from ${P}calls where episode_id=$1`,[episodeId]),attempts=calls.map(x=>object(x.payload));
          if(!attempts.length||attempts.some(x=>!['No','No contesta','Número errado','Buzón'].includes(x.contactResult)))fail('El cierre por no contacto requiere intentos de contacto fallidos; no use este motivo para hospitalización, fallecimiento o una llamada efectiva.');
          const cfg=(await config(tx)).config,required=cfg.maxContactAttempts??cfg.minimumAttempts;
          if(required&&attempts.length<Number(required))fail('No se han completado los intentos configurados.');
          if(b.exhaustionVerified!==true)fail('Coordinación debe verificar el agotamiento de la ruta de contacto.');
        }else if(b.activitiesVerified!==true)fail('Verifique que las actividades del seguimiento se completaron.');
        e.closedAt=now();e.closedBy=a.user;e.closeReason=txt(b.reason,4000);
      }else if(String(e.caseStatus||'').startsWith('Cerrado')){if(!txt(b.reason))fail('La reapertura requiere motivo.');e.reopenedAt=now();}
      e.caseStatus=status;
    }
    let safetyEscalation=null;
    if(b.referSafety===true){
      const reason=txt(b.safetyReferralReason,4000);
      if(!reason)fail('Describa el motivo de la derivación a Seguridad del Paciente.');
      const prior=await tx.unsafe(`select id from ${P}escalations where episode_id=$1 and payload->>'area'='Seguridad del Paciente' and coalesce(payload->>'status','') not in ('RESUELTO','CERRADO') limit 1`,[episodeId]);
      if(prior.length)fail('El episodio ya tiene una derivación de seguridad abierta. Consulte la bandeja.',409);
      const calls=await tx.unsafe(`select payload from ${P}calls where episode_id=$1 order by call_number desc`,[episodeId]);
      const items=calls.map(r=>object(r.payload)),source=items.find(r=>r.classification==='Evento o incidente')||items[0];
      safetyEscalation=await createEscalation(tx,ctx,e,source,{area:'Seguridad del Paciente',reason});
      c.safetyReferralId=safetyEscalation.id;c.safetyReferredAt=safetyEscalation.sentAt;
      e.safetyAlert='Sí';
    }
    e.coordination=c;e.coordinationStatus=c.status||e.coordinationStatus||'Activo';const updated=await updateEpisode(tx,row,e);
    await history(tx,ctx,episodeId,null,'COORDINACION_ACTUALIZADA',{reason:txt(b.reason,4000),version:updated.version,newState:e.caseStatus,previousCoordinationState:previousCoordination,newCoordinationState:c.status});
    return {ok:true,episode:await fullEpisode(tx,episodeId,s,ctx),safetyEscalation};
  });
}
const TRANSITIONS={NUEVO:['RECIBIDO','EN_ANALISIS','EN_GESTION','REESCALADO'],RECIBIDO:['EN_ANALISIS','EN_GESTION','REESCALADO'],EN_ANALISIS:['EN_GESTION','REESCALADO','RESUELTO'],EN_GESTION:['EN_ANALISIS','REESCALADO','RESUELTO'],REESCALADO:['RECIBIDO','EN_ANALISIS','EN_GESTION','RESUELTO'],RESUELTO:['CERRADO','EN_ANALISIS','EN_GESTION','REESCALADO'],CERRADO:['EN_ANALISIS','EN_GESTION']};
const ACTIONS={RECIBIR:'RECIBIDO',ANALIZAR:'EN_ANALISIS',GESTIONAR:'EN_GESTION',REESCALAR:'REESCALADO',RESOLVER:'RESUELTO',CERRAR:'CERRADO',REABRIR:'EN_ANALISIS'};
async function escalationAction(ctx,escalationId,b){return ctx.sql.begin(async tx=>{const rows=await tx.unsafe(`select id,episode_id,version,payload from ${P}escalations where id=$1 for update`,[escalationId]);if(!rows.length)fail('Escalamiento no encontrado.',404);const row=rows[0],e=object(row.payload),isSafety=norm(e.area)==='SEGURIDAD DEL PACIENTE';requireAccess(isSafety?safetyPermission(ctx):coordinationPermission(ctx));checkVersion(b,row);const action=txt(b.action).toUpperCase(),next=ACTIONS[action]||action;if(!STATUS.includes(next)||!(TRANSITIONS[e.status]||[]).includes(next))fail('Transición de escalamiento no permitida.',409);if(e.status==='CERRADO'&&!txt(b.reason))fail('La reapertura requiere motivo.');if(next==='REESCALADO'&&(!txt(b.reason)||!txt(b.recipient)))fail('El reescalamiento requiere motivo y nuevo receptor.');if(next==='REESCALADO'){
  const policy=(await config(tx)).config,minutes=policy.responseTimesMinutes?.[e.priority];
  e.deadline=Number.isInteger(minutes)&&minutes>=0?new Date(Date.now()+minutes*60000).toISOString():'';
  e.deadlineSource='REENRUTAMIENTO_PLAZO_SERVIDOR';
}for(const key of ['analysis','resolution','recipient','response','conduct','verification','reason'])if(b[key]!==undefined)e[key]=txt(b[key],10000);if(b.eventClassification!==undefined){if(!isSafety)fail('La clasificación institucional de seguridad requiere su área competente.',403);if(!EVENT_CLASSES.includes(b.eventClassification))fail('Clasificación de seguridad inválida.');if(!txt(e.analysis))fail('Documente análisis antes de clasificar el evento.');e.eventClassification=b.eventClassification;e.eventAssessment=['INCIDENTE_SIN_DANO','EVENTO_ADVERSO'].includes(b.eventClassification)?'CONFIRMADO':b.eventClassification==='POR_ANALIZAR'?'SOSPECHA':'ANALIZADO';e.classifiedBy=actor(ctx).user;e.classifiedAt=now();}if(b.causality!==undefined){if(!isSafety)fail('La causalidad requiere análisis de Seguridad del Paciente.',403);if(!txt(e.analysis))fail('Documente el análisis de causalidad.');if(!['NO_DETERMINADA','ASOCIADA_ATENCION','ENFERMEDAD_BASE','OTRA'].includes(b.causality))fail('Conclusión de causalidad inválida.');e.causality=b.causality;}if(['RESUELTO','CERRADO'].includes(next)){if(!e.recipient||!e.response||!e.analysis||!e.resolution||!e.verification)fail('Resolver o cerrar requiere receptor, respuesta, análisis, resolución y verificación.');if(isSafety&&e.eventClassification==='POR_ANALIZAR')fail('Registre la conclusión del análisis de seguridad antes de cerrar.');if(isSafety&&e.eventClassification==='EVENTO_ADVERSO'&&e.causality!=='ASOCIADA_ATENCION')fail('Para confirmar evento adverso documente la asociación con la atención.');}const previous=e.status;e.status=next;e.version=Number(row.version)+1;e.reviewer=actor(ctx).name;e.reviewedAt=now();if(next==='RECIBIDO')e.acknowledgedAt=now();if(next==='CERRADO')e.closedAt=now();if(previous==='CERRADO')e.reopenedAt=now();await tx.unsafe(`update ${P}escalations set version=$1,payload=$2::jsonb,updated_at=now() where id=$3`,[e.version,encodePasp(e),escalationId]);await history(tx,ctx,row.episode_id,escalationId,'ESCALAMIENTO_'+action,{previousState:previous,newState:next,reason:e.reason||'',version:e.version});return {ok:true,escalation:e,version:e.version};});}
function listValue(x){return Array.isArray(x)?x.map(v=>String(v)):String(x||'').split(/[;\n]+/).map(v=>v.trim()).filter(Boolean);}
function normalizeGuide(raw,idValue,version){const p=object(raw);return {id:idValue,version,title:p.title||p.TITULO||'',state:p.state||p.ESTADO||'',approval:p.approval||p.APROBACION||'',audience:p.audience||p.AUDIENCIA||'',type:p.type||p.TIPO||'',coverage:p.coverage||p.COBERTURA||'',procedures:listValue(p.procedures||p.PROCEDIMIENTOS),anesthesias:listValue(p.anesthesias||p.ANESTESIAS),topics:listValue(p.topics||p.TEMAS),keywords:listValue(p.keywords||p['PALABRAS CLAVE']),recommendations:listValue(p.recommendations||p.RECOMENDACIONES),alarms:listValue(p.alarms||p['SIGNOS DE ALARMA']),restrictions:listValue(p.restrictions||p.RESTRICCIONES),source:p.source||p.FUENTE||'',pages:p.pages||p.PAGINAS||'',contentVersion:p.contentVersion||p.VERSION||'',sourceUrls:listValue(p.sourceUrls||p['ENLACES FUENTES']),reviewNote:p.reviewNote||p['NOTA DE REVISION']||''};}
function normalizeDictionary(raw,idValue,version){const p=object(raw);return {id:idValue,version,concept:p.concept||p.CONCEPTO||'',type:p.type||p.TIPO||'',family:p.family||p.FAMILIA||'',synonyms:listValue(p.synonyms||p.SINONIMOS),state:p.state||p.ESTADO||''};}
async function careGuides(ctx,url){const staff=legacyClinicalPermission(ctx)&&!!ctx.session;const results=await Promise.all([ctx.sql.unsafe(`select id,version,payload from ${P}care_catalog order by id`),ctx.sql.unsafe(`select id,version,payload from ${P}dictionary order by id`)]);const all=results[0].map(x=>normalizeGuide(x.payload,x.id,Number(x.version))),dict=results[1].map(x=>normalizeDictionary(x.payload,x.id,Number(x.version)));if(url.searchParams.get('all')==='1'){requireAccess(!!ctx.session&&configPermission(ctx));return {ok:true,rows:all,checkedAt:now(),educationalOnly:true,sourceKind:paspOrigin};}let found;try{found=searchCare(all,dict,Object.fromEntries(url.searchParams.entries()),!staff);}catch(e){fail(txt(e.message)||'Selección de cuidados inválida.');}const versions=new Map(all.map(x=>[x.id,x.version]));found.rows=found.rows.map(row=>Object.assign({},row,{contentVersion:row.version,version:versions.get(row.id)||1}));return Object.assign({ok:true,educationalOnly:true,sourceKind:paspOrigin},found);}
function validateSchema(next,current){if(!Array.isArray(next.headers)||next.headers.length!==70)fail('Conserve los 70 campos de la Matriz PASP.');for(let i=0;i<70;i++){const before=current.headers[i],after=next.headers[i];if(after.id!==before.id||after.column!==before.column||after.label!==before.label)fail('Los encabezados y las relaciones de la matriz son campos protegidos; edite las etiquetas de los formularios.');}if(!next.forms||!next.lists||!next.scheduling)fail('Conserve formularios, listas y calendario.');const ids=(value,set=new Set())=>{if(Array.isArray(value))value.forEach(v=>ids(v,set));else if(value&&typeof value==='object'){if(typeof value.id==='string')set.add(value.id);Object.values(value).forEach(v=>ids(v,set));}return set;};const original=ids(current.forms),updated=ids(next.forms);if([...original].some(x=>!updated.has(x)))fail('Conserve los identificadores de los campos de formulario; sus etiquetas y ayudas son editables.');const base=current.lists||{};for(const key of ['Estado usuario','Sí / No / No aplica','Estado cita POP','Respuesta clínica','Estado pendiente','Estado caso','Seguridad del paciente','EVA dolor / estados'])if(next.lists[key]&&next.lists[key].length!==base[key]?.length)fail('Las opciones clínicas y estados base conservan su significado. Puede reordenarlas o editar la etiqueta del campo.');for(const key of Object.keys(base))if(!Array.isArray(next.lists[key])||next.lists[key].length>250||base[key].some(value=>!next.lists[key].map(String).includes(String(value)))||new Set(next.lists[key].map(String)).size!==next.lists[key].length)fail('Conserve las opciones base de '+key+' para mantener trazabilidad.');next.sourceKind=paspOrigin;return next;}
async function catalogWrite(ctx,b,kind){requireAccess(configPermission(ctx));if(!txt(b.reason))fail('Documente el motivo de cambio.');const rowId=txt(b.id,140)||id();const fields=kind==='care_catalog'?['title','state','approval','audience','type','coverage','procedures','anesthesias','topics','keywords','recommendations','alarms','restrictions','source','pages','contentVersion','sourceUrls','reviewNote']:['concept','type','family','synonyms','state'];const p={};for(const key of fields)if(b[key]!==undefined)p[key]=Array.isArray(b[key])?b[key].slice(0,100).map(v=>txt(v,5000)):txt(b[key],20000);if(kind==='care_catalog'){if(!p.title||!['ACTIVO','INACTIVO','BORRADOR'].includes(norm(p.state))||!['APROBADO','REVISADO','PENDIENTE'].includes(norm(p.approval))||!['AMBOS','ENFERMERIA','ACOMPANANTES'].includes(norm(p.audience)))fail('Complete título, estado, revisión y audiencia válidos.');if(!['GENERAL','PROCEDIMIENTO','ANESTESIA','TEMA'].includes(norm(p.type))||!['GENERAL','PARCIAL','ESPECIFICA'].includes(norm(p.coverage)))fail('Tipo o cobertura de ficha inválidos.');if(norm(p.approval)==='REVISADO'&&!p.source)fail('Una ficha REVISADA requiere fuente verificable.');}else if(!p.concept||!['REGION','PROCEDIMIENTO','ANESTESIA','TEMA'].includes(norm(p.type))||!['ACTIVO','INACTIVO'].includes(norm(p.state)))fail('Complete concepto, tipo y estado válidos.');return ctx.sql.begin(async tx=>{const rows=await tx.unsafe(`select id,version,payload from ${P}${kind} where id=$1 for update`,[rowId]);let version=1;if(rows.length){checkVersion(b,rows[0]);version=Number(rows[0].version)+1;await tx.unsafe(`update ${P}${kind} set version=$1,payload=$2::jsonb,updated_at=now() where id=$3`,[version,JSON.stringify(p),rowId]);}else await tx.unsafe(`insert into ${P}${kind}(id,payload) values($1,$2::jsonb)`,[rowId,JSON.stringify(p)]);await history(tx,ctx,null,null,kind==='care_catalog'?'CATALOGO_EDITADO':'DICCIONARIO_EDITADO',{entityId:rowId,version,reason:txt(b.reason,4000)});return {ok:true,row:kind==='care_catalog'?normalizeGuide(p,rowId,version):normalizeDictionary(p,rowId,version),version};});}
const INDICATOR_SOURCE='Matriz PASP institucional: definiciones sin identificador del documento privado';
export function calculatePaspIndicators(inputEpisodes,inputCalls,inputEscalations,filters={},definitionFile=INDICATOR_DEFINITIONS,criteria={}){
  const from=date(filters.from||filters.desde,'Desde'),to=date(filters.to||filters.hasta,'Hasta');
  if(from&&to&&from>to)fail('La fecha inicial no puede ser posterior a la final.');
  const episodes=(inputEpisodes||[]).map(object).filter(e=>(!from||e.surgeryDate>=from)&&(!to||e.surgeryDate<=to));
  const cohort=new Map(episodes.map(e=>[e.id,e])),calls=(inputCalls||[]).map(object).filter(c=>cohort.has(c.episodeId)),escalations=(inputEscalations||[]).map(object).filter(e=>cohort.has(e.episodeId));
  const definitions=new Map((definitionFile.definitions||[]).map(d=>[d.id,d])),metrics=[];
  function metric(metricId,label,numerator,denominator,unit,formula,definition,scope='INSTITUCIONAL',valueOverride){
    const source=definitions.get(metricId)||{},fraction=denominator===null?null:denominator>0?numerator/denominator:null;
    const value=valueOverride!==undefined?valueOverride:denominator===null?numerator:fraction===null?null:Math.round(fraction*(unit==='%'?100:1)*100)/100;
    metrics.push({id:metricId,label:['appointment_timeliness','appointment_late','appointment_overdue_without_date'].includes(metricId)&&maxPopDays!==10?label:source.label||label,numerator,denominator,value,ratio:unit==='%'?fraction:null,unit,formula,institutionalFormula:source.institutionalFormula||formula,sheetFormula:source.sheetFormula||'',definition:['appointment_timeliness','appointment_late','appointment_overdue_without_date'].includes(metricId)&&maxPopDays!==10?definition:source.definition||definition,goal:source.goal||'',frequency:source.frequency||'',owner:source.owner||'',source:source.source||{url:INDICATOR_SOURCE,sheet:'Indicadores',reviewedAt:'2026-10-07'},scope,evaluable:denominator===null||denominator>0});
  }
  const maxPopDays=Number(criteria.appointmentMaxDays)||10;
  const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')&&!Number.isNaN(Date.parse(v+'T12:00:00Z'));
  const recorded=c=>!!c&&validDate(c.realDate),planned=c=>!!c&&validDate(c.scheduledDate),effective=c=>c.contactResult==='Sí';
  const onTime=(c)=>planned(c)&&(c.realDate<c.scheduledDate||(c.realDate===c.scheduledDate&&(!c.scheduledTime||(c.time&&c.time<=c.scheduledTime))));
  const first=episodes.map(e=>calls.find(c=>c.episodeId===e.id&&Number(c.number)===1)||object(e.call1)),second=episodes.map(e=>calls.find(c=>c.episodeId===e.id&&Number(c.number)===2)||object(e.call2));
  const firstRecorded=first.filter(recorded),secondPlanned=second.filter(planned),secondRecorded=second.filter(c=>planned(c)&&recorded(c)),firstTwo=calls.filter(c=>[1,2].includes(Number(c.number))),effectiveCalls=calls.filter(effective),contacted=new Set(effectiveCalls.map(c=>c.episodeId));
  const meaningful=v=>!!txt(v)&&norm(v)!=='NO APLICA';
  function coordinationState(e){const c=object(e.coordination),value=c.status||e.coordinationStatus||'Activo';return value==='Activo'?(meaningful(c.reviewer)||c.reviewedAt?'En seguimiento':'Abierto'):value;}
  const coordination=episodes.map(e=>({episode:e,state:coordinationState(e)})),coordReviewable=coordination.filter(x=>['Abierto','En seguimiento','Cerrado'].includes(x.state)),coordClosed=coordination.filter(x=>x.state==='Cerrado'),notified=episodes.filter(e=>e.coordination?.spNotified==='Sí');
  const appointmentEligible=episodes.filter(e=>!['No aplica','Fallecido'].includes(e.appointment?.status)&&e.patientStatus!=='Fallecido'),assigned=appointmentEligible.filter(e=>validDate(e.appointment?.date));
  const appointmentDays=assigned.map(e=>Math.round((Date.parse(e.appointment.date+'T12:00:00Z')-Date.parse(e.surgeryDate+'T12:00:00Z'))/86400000)).filter(d=>Number.isFinite(d)&&d>=0&&d<=365),today=bogota().date;
  const attendance=second.filter(c=>['Sí','No'].includes(c.appointmentAttendance)),attended=attendance.filter(c=>c.appointmentAttendance==='Sí');
  const sourceEscalations=firstTwo.filter(c=>/^(Escalamiento|Programación \/ reprogramación|Reporte seguridad del paciente|Remisión a urgencias)/.test(c.conduct||''));
  let applicableFindings=0,analyzedFindings=0;for(const e of episodes)for(const n of [1,2])if(meaningful(e.coordination?.['initialObservation'+n])){applicableFindings++;if(meaningful(e.coordination?.['analysis'+n]))analyzedFindings++;}
  metric('total_users','Total de usuarios registrados',episodes.length,null,'casos','Conteo de episodios quirúrgicos incluidos','Un episodio por cirugía; no suma intentos como pacientes.');
  metric('appointment_assigned','% con cita POP asignada',assigned.length,appointmentEligible.length,'%','Episodios con cita / Episodios que requieren cita × 100','Excluye No aplica y Fallecido; no agrupa cirugías distintas solo por documento.');
  metric('first_call_coverage','Cobertura primera llamada',firstRecorded.length,episodes.length,'%','Episodios con primera ficha realizada / Total de episodios × 100','La fecha real indica realización del intento; no implica contacto efectivo.');
  metric('first_call_timeliness','Oportunidad primera llamada',firstRecorded.filter(onTime).length,firstRecorded.length,'%','Primeras fichas realizadas a más tardar en la fecha y hora objetivo (si se conoce) / Primeras fichas realizadas × 100','Usa fecha programada registrada y fecha real original; no reescribe fechas históricas.');
  metric('second_call_coverage','Cobertura segunda llamada programada',secondRecorded.length,secondPlanned.length,'%','Segundas fichas realizadas y programadas / Segundas programadas × 100','La segunda sin fecha programada no ingresa al denominador.');
  metric('second_call_timeliness','Oportunidad segunda llamada',secondRecorded.filter(c=>c.realDate<=c.scheduledDate).length,secondRecorded.length,'%','Segundas realizadas en fecha objetivo o antes / Segundas realizadas con fecha programada × 100','No exige contacto efectivo para medir la oportunidad del intento.');
  metric('appointment_attendance','Asistencia a consulta POP',attended.length,attendance.length,'%','Asistencia Sí / Asistencia Sí o No × 100','Excluye Pendiente, No aplica y respuestas no evaluables.');
  metric('administrative_findings','Hallazgos administrativos',firstTwo.filter(c=>c.classification==='Hallazgo administrativo').length,null,'hallazgos','Conteo en fichas 1 y 2','Los intentos adicionales se reportan como ampliación separada.');
  metric('nonurgent_findings','Hallazgos clínicos no urgentes',firstTwo.filter(c=>c.classification==='Hallazgo clínico no urgente').length,null,'hallazgos','Conteo en fichas 1 y 2','No equivale a diagnóstico automático.');
  metric('priority_findings','Hallazgos prioritarios y eventos o incidentes',firstTwo.filter(c=>['Hallazgo clínico prioritario','Hallazgo clínico urgente prioritario','Evento o incidente'].includes(c.classification)).length,null,'hallazgos','Conteo de clasificaciones prioritarias y sospechas en fichas 1 y 2','Evento o incidente en la llamada corresponde a sospecha, no confirma causalidad.');
  metric('coordination_open','Casos abiertos Coordinación',coordination.filter(x=>x.state==='Abierto').length,null,'casos','Casos de Coordinación sin revisión documentada','Activo se presenta como Abierto cuando no hay revisión; se conserva el estado nativo.');
  metric('coordination_followup','Casos en seguimiento Coordinación',coordination.filter(x=>x.state==='En seguimiento').length,null,'casos','Casos de Coordinación activos con revisión documentada','Activo revisado se presenta como En seguimiento; no altera la matriz ni cierra Seguridad.');
  metric('coordination_closed','Casos cerrados Coordinación',coordClosed.length,null,'casos','Casos con estado Coordinación Cerrado','Cierre independiente del operativo y de la investigación de Seguridad.');
  metric('coordination_closure_rate','% cierre Coordinación',coordClosed.length,coordReviewable.length,'%','Cerrados / Abiertos + En seguimiento + Cerrados × 100','Excluye No aplica; no usa el cierre de Seguridad como cierre PASP.');
  metric('escalation_owner','% escalamientos con responsable',sourceEscalations.filter(c=>meaningful(c.escalationResponsible)).length,sourceEscalations.length,'%','Conductas de escalamiento con responsable / Conductas de escalamiento × 100','Mide las conductas de fichas 1 y 2, conforme a AJ/AK y BG/BH.');
  metric('safety_notified_cases','Casos derivados a Seguridad',notified.length,null,'casos','Casos con notificación real documentada Sí','Una alarma o sospecha no se cuenta por sí sola como notificación.');
  metric('coordination_closed_safety_notified','Cerrados Coordinación y derivados Seguridad',coordClosed.filter(x=>x.episode.coordination?.spNotified==='Sí').length,null,'casos','Coordinación Cerrado y notificación Seguridad Sí','No afirma que la investigación de Seguridad esté cerrada.');
  metric('coordination_reviewer','% casos con profesional revisor',coordReviewable.filter(x=>meaningful(x.episode.coordination?.reviewer)).length,coordReviewable.length,'%','Casos con revisor / Casos que requieren revisión × 100','Responsable registrado por sesión del servidor.');
  metric('findings_analyzed','% hallazgos con análisis y resolución',analyzedFindings,applicableFindings,'%','Observaciones aplicables con análisis / Observaciones aplicables de llamadas 1 y 2 × 100','No infiere análisis a partir del envío de un mensaje.');
  metric('appointment_timeliness','Oportunidad de cita POP',appointmentDays.filter(d=>d<=maxPopDays).length,appointmentDays.length,'%',`Citas ≤${maxPopDays} días calendario / Citas evaluables × 100`,`El máximo ${maxPopDays} días es institucional, no un plazo legal universal; los intervalos <7 no penalizan.`);
  metric('appointment_mean_days','Promedio días procedimiento a cita',appointmentDays.reduce((a,b)=>a+b,0),appointmentDays.length,'días','Suma de intervalos calendario / Citas evaluables','Solo intervalos de 0 a 365 días; un episodio por cirugía.');
  metric('appointment_min_days','Cita POP más pronta',appointmentDays.length?Math.min(...appointmentDays):0,null,'días','Menor intervalo calendario evaluable','No hay resultado cuando no existen citas evaluables.','INSTITUCIONAL',appointmentDays.length?Math.min(...appointmentDays):null);
  metric('appointment_max_days','Cita POP más demorada',appointmentDays.length?Math.max(...appointmentDays):0,null,'días','Mayor intervalo calendario evaluable','No hay resultado cuando no existen citas evaluables.','INSTITUCIONAL',appointmentDays.length?Math.max(...appointmentDays):null);
  metric('call_attempts','Fichas e intentos registrados',calls.length,null,'llamadas','Conteo de fichas individuales de todos los intentos','No cuenta las adendas como llamadas adicionales.','AMPLIACION');
  metric('effective_contacts','Llamadas con contacto efectivo',effectiveCalls.length,null,'llamadas','Intentos con resultado Sí','Identidad y autorización son verificadas al registrar la llamada.','AMPLIACION');
  metric('contact_rate','% de intentos con contacto efectivo',effectiveCalls.length,calls.length,'%','Intentos con Sí / Todos los intentos × 100','No sustituye cobertura ni oportunidad institucional.','AMPLIACION');
  metric('episodes_contacted','Episodios con contacto efectivo',contacted.size,null,'casos','Episodios distintos con al menos una llamada Sí','Dos llamadas efectivas al mismo episodio cuentan un caso.','AMPLIACION');
  metric('contact_episode_coverage','% episodios con contacto efectivo',contacted.size,episodes.length,'%','Episodios con al menos una llamada Sí / Total episodios × 100','Denominador por episodio, no por número de fichas.','AMPLIACION');
  const safety=escalations.filter(e=>norm(e.area)==='SEGURIDAD DEL PACIENTE'),safetyClosed=safety.filter(e=>e.status==='CERRADO'),open=escalations.filter(e=>!['RESUELTO','CERRADO'].includes(e.status));
  metric('escalations','Escalamientos registrados',escalations.length,null,'escalamientos','Conteo de escalamientos independientes','Crear un escalamiento no equivale a recepción, resolución ni notificación BN.','AMPLIACION');
  metric('coordination_escalations_open','Escalamientos pendientes de Coordinación',open.filter(e=>norm(e.area)!=='SEGURIDAD DEL PACIENTE').length,null,'escalamientos','Escalamientos no SP distintos de Resuelto/Cerrado','Requieren conducta, respuesta y verificación.','AMPLIACION');
  metric('safety_escalations','Escalamientos a Seguridad',safety.length,null,'escalamientos','Conteo de fichas de gestión Seguridad','No es el indicador de casos con BN=Sí.','AMPLIACION');
  metric('safety_escalations_closed','Investigaciones de Seguridad cerradas',safetyClosed.length,null,'escalamientos','Gestiones Seguridad con estado Cerrado','No cierra el seguimiento PASP ni confirma por sí solo evento adverso.','AMPLIACION');
  metric('safety_closure_rate','% cierre de gestiones Seguridad',safetyClosed.length,safety.length,'%','Gestiones Seguridad cerradas / Gestiones Seguridad × 100','Incluye investigación de sospechas descartadas o indeterminadas.','AMPLIACION');
  metric('appointment_late',`Citas POP >${maxPopDays} días`,appointmentDays.filter(d=>d>maxPopDays).length,null,'casos',`Citas evaluables con intervalo >${maxPopDays} días`,'Plazo institucional.','AMPLIACION');
  metric('appointment_early','Citas POP <7 días',appointmentDays.filter(d=>d<7).length,null,'casos','Citas evaluables con intervalo <7 días','Se identifica asignación anticipada sin penalizar.','AMPLIACION');
  metric('appointment_overdue_without_date',`Sin cita y plazo >${maxPopDays} días`,appointmentEligible.filter(e=>!validDate(e.appointment?.date)&&validDate(e.surgeryDate)&&(Date.parse(today+'T12:00:00Z')-Date.parse(e.surgeryDate+'T12:00:00Z'))/86400000>maxPopDays).length,null,'casos',`Episodios elegibles sin cita con más de ${maxPopDays} días desde cirugía`,'Evalúa a fecha actual de Bogotá; no aplica a procedimientos exentos.','AMPLIACION');
  const seriesMap=new Map();for(const e of episodes){const key=e.surgeryDate||'SIN_FECHA';if(!seriesMap.has(key))seriesMap.set(key,{date:key,episodes:0,attempts:0,effectiveContacts:0,firstCalls:0,secondCalls:0,escalations:0});const row=seriesMap.get(key);row.episodes++;const ec=calls.filter(c=>c.episodeId===e.id);row.attempts+=ec.length;row.effectiveContacts+=ec.filter(effective).length;row.firstCalls+=ec.filter(c=>Number(c.number)===1&&recorded(c)).length;row.secondCalls+=ec.filter(c=>Number(c.number)===2&&recorded(c)).length;row.escalations+=escalations.filter(s=>s.episodeId===e.id).length;}
  const distributions={coordination:['Abierto','En seguimiento','Cerrado','No aplica'].map(label=>({label,count:coordination.filter(x=>x.state===label).length})),patientRoute:['Ambulatorio','Hospitalizado','Fallecido'].map(label=>({label,count:episodes.filter(e=>e.patientStatus===label).length})),contactResult:CONTACT.map(label=>({label,count:calls.filter(c=>c.contactResult===label).length})),classifications:[...new Set(firstTwo.map(c=>c.classification).filter(Boolean))].map(label=>({label,count:firstTwo.filter(c=>c.classification===label).length})),appointment:['Pendiente','Programada','Reprogramar cita','Asistió','No aplica','Fallecido'].map(label=>({label,count:episodes.filter(e=>e.appointment?.status===label).length}))};
  return {ok:true,sourceKind:paspOrigin,checkedAt:now(),filters:{from,to,dateBasis:'SURGERY_DATE',inclusive:true},dateBasis:'SURGERY_DATE',totals:{episodes:episodes.length,attempts:calls.length,effectiveContacts:effectiveCalls.length,contactedEpisodes:contacted.size,firstCalls:firstRecorded.length,secondCalls:secondRecorded.length,escalations:escalations.length},metrics,series:[...seriesMap.values()].sort((a,b)=>a.date.localeCompare(b.date)),distributions,notes:definitionFile.implementationNotes||['Indicadores de llamadas 1 y 2 preservan la fórmula institucional; los intentos y contactos adicionales se presentan por separado.','Activo sin revisión se representa como Abierto; Activo con revisión, En seguimiento.','Sin denominador, resultado no evaluable.','Datos simulados. Sin pacientes reales ni información clínica individual en esta respuesta.'],source:{url:INDICATOR_SOURCE,readOnlyDefinitions:true,realPatientDataImported:false}};
}
async function indicators(ctx,url){
  requireAccess(legacyClinicalPermission(ctx)||escalationReadPermission(ctx));
  const download=url.searchParams.get('download')==='1';
  if(download)requireAccess(admin(ctx)||permission(ctx,'DESCARGAS'));
  const filters=Object.fromEntries(url.searchParams.entries());
  if(download){
    date(filters.from,'Desde',false);date(filters.to,'Hasta',false);
    if(filters.from>filters.to||Number(filters.from.slice(0,4))<1900||Number(filters.to.slice(0,4))>2200)fail('Seleccione un rango válido para la descarga.');
  }
  const settings=ctx.readApplicationSettings?await ctx.readApplicationSettings():{config:{}};
  const report=await ctx.sql.begin(async tx=>{
    const data=await Promise.all([tx.unsafe(`select payload from ${P}episodes where source_kind='${paspOrigin}'`),tx.unsafe(`select c.payload from ${P}calls c join ${P}episodes e on e.id=c.episode_id where e.source_kind='${paspOrigin}'`),tx.unsafe(`select c.payload from ${P}escalations c join ${P}episodes e on e.id=c.episode_id where e.source_kind='${paspOrigin}'`)]);
    const datasets=data.map(rows=>rows.map(r=>object(r.payload)));
    const report=calculatePaspIndicators(...datasets,filters,INDICATOR_DEFINITIONS,settings.config?.criteria);
    report.metrics=report.metrics.map(m=>({...m,...settings.config?.indicatorMetadata?.["PASP_"+m.id.toUpperCase()],criterionDays:settings.config?.criteria?.appointmentMaxDays||10}));
    if(!download)return report;
    const productivity=calculateCallProductivity(datasets[0],datasets[1],filters);
    // No rows by professional nor per-case observations exported in the consolidation.
    return {...report,productivity:{dateBasis:productivity.dateBasis,totals:productivity.totals,notes:productivity.notes}};
  });
  if(download)await ctx.audit?.(ctx.session,'DESCARGAR CONSOLIDADO PASP','PASP','',`${filters.from} a ${filters.to}`);
  return report;
}
export async function handlePasp(req,url,ctx){
  if(!url.pathname.startsWith('/api/pasp/'))return null;
  try{
    checkMode();
    const path=url.pathname.slice('/api/pasp'.length),method=req.method.toUpperCase();
    const respond=(payload,status=200)=>ctx.json(payload,status);
    if(path==='/care-guides'&&method==='GET')return respond(await careGuides(ctx,url));
    if(!ctx.session)fail('Sesión no autorizada o vencida.',401);
    const s=await schema(ctx.sql);
    if(path==='/schema'&&method==='GET'){requireAccess(configPermission(ctx));return respond({ok:true,...s,sourceKind:paspOrigin});}
    if(path==='/call-form'&&method==='GET'){requireAccess(callsPermission(ctx));return respond({ok:true,...Object.fromEntries(['fields','lists','forms','conditionalRules','routing','urgentSafety','scheduling'].map(k=>[k,s[k]])),sourceKind:paspOrigin});}
    if(path==='/matrix-layout'&&method==='GET'){
      requireAccess((callsPermission(ctx)||escalationReadPermission(ctx))&&(admin(ctx)||permission(ctx,'DESCARGAS')));
      return respond({ok:true,headers:s.headers.map(h=>typeof h==='string'?h:h.label),sourceKind:paspOrigin});
    }
    const pdfAccess=()=>requireAccess((callsPermission(ctx)||escalationReadPermission(ctx))&&permission(ctx,'DESCARGAS'));
    if(path==='/print/consolidated'&&method==='GET'){
      pdfAccess();const from=date(url.searchParams.get('from'),'Desde',false),to=date(url.searchParams.get('to'),'Hasta',false);
      if(from>to||Date.parse(to)-Date.parse(from)>366*86400000)fail('Seleccione un intervalo de cirugías de hasta un año.');
      const records=await ctx.sql.unsafe(`select e.payload,(select count(*)::int from ${P}calls c where c.episode_id=e.id) as call_count,
        (select count(*)::int from ${P}escalations x where x.episode_id=e.id and coalesce(x.payload->>'status','') not in ('RESUELTO','CERRADO')) as open_escalations
        from ${P}episodes e where e.source_kind='${paspOrigin}' and e.payload->>'surgeryDate' between $1 and $2 order by e.payload->>'surgeryDate',e.id limit 501`,[from,to]);
      if(records.length>500)fail('Se encontraron más de 500 episodios. Reduzca el intervalo.',422);
      const today=bogota().date,totals={episodes:records.length,pending:0,late:0,escalations:0,closed:0};
      const compact=(...v)=>v.filter(Boolean).join(' · ');
      const rows=records.map(row=>{const e=object(row.payload),f=followupState({...e,callCount:Number(row.call_count)},today);totals.pending+=Number(f.pending);totals.late+=Number(f.queueStatus==='VENCIDA');totals.closed+=Number(f.queueStatus==='CERRADO');totals.escalations+=Number(Number(row.open_escalations||0)>0);
        const when=c=>compact(c?.realDate||c?.scheduledDate,c?.realDate?c?.contactResult:c?.scheduledDate?'Pendiente':'');
        const last=[e.call3,e.call2,e.call1].find(c=>c?.id)||{};
        return [e.paspCode,compact(e.surgeryDate,e.specialty),when(e.call1),when(e.call2),f.nextNumber?compact(f.nextNumber+'ª',f.nextScheduledDate,f.nextScheduledTime):'',compact(e.appointment?.date,e.appointment?.status),compact(last.classification,Number(row.open_escalations)>0?'Escalamiento abierto':''),compact(e.coordination?.reviewer,f.pending?'Seguimiento':''),e.caseStatus];});
      await ctx.audit?.(ctx.session,'DESCARGAR CONSOLIDADO PASP','PASP','',from+' / '+to);
      return respond({ok:true,sourceKind:paspOrigin,from,to,rows,totals,site:ctx.site?.name||'',cut:now(),author:actor(ctx).name});
    }
    const printableEpisode=path.match(/^\/print\/episodes\/([^/]+)$/);
    if(printableEpisode&&method==='GET'){
      pdfAccess();const e=await fullEpisode(ctx.sql,printableEpisode[1],s,ctx);
      if(e.sourceKind!==paspOrigin)fail('Ficha no disponible.',404);
      const {matrix,history,...episode}=e;
      if(!coordinationPermission(ctx)&&!safetyPermission(ctx)&&episode.coordination){const {notificationEvidence,...visible}=episode.coordination;episode.coordination=visible;}
      episode.followup=followupState(episode,bogota().date);
      await ctx.audit?.(ctx.session,'DESCARGAR FICHA PASP','PASP',episode.id,'');
      return respond({ok:true,sourceKind:paspOrigin,site:ctx.site?.name||'',episode});
    }
    if(path==='/indicators'&&method==='GET')return respond(await indicators(ctx,url));
    if(path==='/productivity'&&method==='GET'){
      requireAccess(legacyClinicalPermission(ctx)||escalationReadPermission(ctx));
      const download=url.searchParams.get('download')==='1';
      if(download)requireAccess(admin(ctx)||permission(ctx,'DESCARGAS'));
      const filters={from:date(url.searchParams.get('from'),'Desde'),to:date(url.searchParams.get('to'),'Hasta')};
      if(filters.from&&filters.to&&filters.from>filters.to)fail('La fecha inicial no puede ser posterior a la final.');
      return respond(await ctx.sql.begin(async tx=>{
        const [episodes,calls]=await Promise.all([tx.unsafe(`select payload from ${P}episodes where source_kind='${paspOrigin}'`),tx.unsafe(`select c.payload from ${P}calls c join ${P}episodes e on e.id=c.episode_id where e.source_kind='${paspOrigin}'`)]);
        const data=calculateCallProductivity(episodes.map(r=>object(r.payload)),calls.map(r=>object(r.payload)),filters);
        return download?callProductivityReport(data,url.searchParams.get('period')||'RANGO'):data;
      }));
    }
    if(path==='/config'&&method==='GET'){requireAccess(callsPermission(ctx)||escalationReadPermission(ctx)||configPermission(ctx));if(url.searchParams.get('scope')==='SCHEMA'){requireAccess(configPermission(ctx));const rows=await ctx.sql.unsafe(`select version,payload from ${P}config where id='SCHEMA'`);return respond({ok:true,config:object(rows[0]?.payload),version:Number(rows[0]?.version||1),scope:'SCHEMA',sourceKind:paspOrigin});}const c=await config(ctx.sql);return respond({ok:true,...c,sourceKind:paspOrigin});}
    if(path==='/config'&&method==='POST'){requireAccess(configPermission(ctx));const b=await body(req);if(!txt(b.reason))fail('Documente el motivo de cambio.');const cfg=object(b.config),schemaEdit=b.scope==='SCHEMA'||url.searchParams.get('scope')==='SCHEMA',configId=schemaEdit?'SCHEMA':'SETTINGS';if(!schemaEdit&&cfg.maxContactAttempts!==null&&cfg.maxContactAttempts!==undefined&&(!Number.isInteger(Number(cfg.maxContactAttempts))||Number(cfg.maxContactAttempts)<1||Number(cfg.maxContactAttempts)>100))fail('Número de intentos inválido.');const result=await ctx.sql.begin(async tx=>{const rows=await tx.unsafe(`select id,version,payload from ${P}config where id=$1 for update`,[configId]);if(!rows.length)fail('Configuración PASP no inicializada.',503);checkVersion(b,rows[0]);const current=object(rows[0].payload),next=schemaEdit?validateSchema(cfg,current):validateSettings(Object.assign({},current,cfg,{sourceKind:paspOrigin,maxContactAttempts:cfg.maxContactAttempts!==undefined?cfg.maxContactAttempts:cfg.minimumAttempts!==undefined?cfg.minimumAttempts:current.maxContactAttempts}),s),version=Number(rows[0].version)+1;await tx.unsafe(`update ${P}config set version=$1,payload=$2::jsonb,updated_at=now() where id=$3`,[version,JSON.stringify(next),configId]);await history(tx,ctx,null,null,schemaEdit?'ESQUEMA_PASP_EDITADO':'CONFIG_PASP_EDITADA',{version,reason:txt(b.reason,4000)});return {ok:true,config:next,version,scope:configId,sourceKind:paspOrigin};});return respond(result);}
    if(path==='/dictionary'&&method==='GET'){requireAccess(legacyClinicalPermission(ctx)||configPermission(ctx));const rows=await ctx.sql.unsafe(`select id,version,payload from ${P}dictionary order by id`);return respond({ok:true,rows:rows.map(x=>normalizeDictionary(x.payload,x.id,Number(x.version)))});}
    if((path==='/dictionary'||path==='/care-guides')&&method==='POST')return respond(await catalogWrite(ctx,await body(req),path==='/dictionary'?'dictionary':'care_catalog'));
    if(path==='/call-queue'&&method==='GET'){
      requireAccess(callsPermission(ctx)||escalationReadPermission(ctx));
      const cfg=(await config(ctx.sql)).config;
      const rows=await ctx.sql.unsafe(`select e.version,e.payload,(select count(*)::int from ${P}calls c where c.episode_id=e.id) as call_count,(select c.payload from ${P}calls c where c.episode_id=e.id order by c.call_number desc limit 1) as last_call from ${P}episodes e where e.source_kind='${paspOrigin}'`);
      const episodes=rows.map(r=>({...object(r.payload),version:Number(r.version),callCount:Number(r.call_count),lastContactResult:object(r.last_call).contactResult||''}));
      const sources=ctx.listOperatedCases?await ctx.listOperatedCases():[];
      return respond({ok:true,rows:buildCallQueue(episodes,sources,bogota().date,(d,c)=>firstPlan({surgeryDate:d,schedulingPolicy:cfg.scheduling?.defaultMode,followupOffsets:approvedFollowupOffsets(cfg.scheduling),...actualEnd(c||{})},cfg,s),paspOrigin),sourceKind:paspOrigin,today:bogota().date});
    }
    const thirdMatch=path.match(/^\/episodes\/([^/]+)\/third-call$/);if(thirdMatch&&method==='POST')return respond(await saveThirdPlan(ctx,thirdMatch[1],await body(req),s));
    if(path==='/episodes'&&method==='GET'){requireAccess(callsPermission(ctx)||escalationReadPermission(ctx));const limit=Math.min(250,Math.max(1,Number(url.searchParams.get('limit'))||100)),offset=Math.max(0,Number(url.searchParams.get('offset'))||0);const rows=await ctx.sql.unsafe(`select e.id,e.version,e.payload,(select count(*)::int from ${P}calls c where c.episode_id=e.id) as call_count from ${P}episodes e where e.source_kind='${paspOrigin}' order by e.created_at desc,e.id limit $1 offset $2`,[limit,offset]);const query=norm(url.searchParams.get('q')||''),list=rows.map(r=>Object.assign({},object(r.payload),{version:Number(r.version),callCount:Number(r.call_count||0)})).filter(e=>!query||norm([e.patientName,e.documentNumber,e.paspCode,e.procedure].join(' ')).includes(query)).map(e=>Object.assign(e,{matrix:matrix(e,s)}));return respond({ok:true,episodes:list,rows:list,limit,offset,sourceKind:paspOrigin});}
    if(path==='/episodes'&&method==='POST'){
      requireAccess(callsPermission(ctx));
      const e=validateEpisode(await body(req)),cfg=(await config(ctx.sql)).config;
      if(institutional&&!e.sourceCaseId)fail('Seleccione una cirugía realizada en esta sede.');
      if(e.sourceCaseId){
        const source=ctx.findCase?await ctx.findCase(e.sourceCaseId):null;
        if(!source||!['TRUE','SI','SÍ','1'].includes(String(source.payload?.OPERADO||'').toUpperCase()))fail('Solo se pueden registrar pacientes con cirugía realizada.');
        if(String(source.payload['DOCUMENTO']||'')!==e.documentNumber||String(source.payload['FECHA CIRUGÍA']||'')!==e.surgeryDate)fail('El paciente y la fecha deben corresponder a la cirugía realizada seleccionada.');
        if(institutional){
          const current=ctx.mapCase(source.payload);
          if(current.paciente!==e.patientName||current.procedimiento!==e.procedure)fail('Revise el nombre y el procedimiento de la cirugía seleccionada.');
        }
        Object.assign(e,actualEnd({fecha:e.surgeryDate,horaInicioCirugia:source.payload['HORA INICIO CIRUGÍA / INCISIÓN'],horaFinCirugia:source.payload['HORA FIN CIRUGÍA']}));
      }
      const episode=initializeEpisode(e,cfg,s,ctx);
      const result=await ctx.sql.begin(async tx=>{
        if(!await insertEpisode(tx,ctx,episode,institutional?'EPISODIO_CREADO':'EPISODIO_SIMULADO_CREADO'))fail('Esta cirugía ya tiene un episodio. Registre una nueva llamada en su ficha existente.',409);
        return {ok:true,episode:Object.assign(episode,{calls:[],escalations:[],history:[],matrix:matrix(episode,s)})};
      });
      return respond(result,201);
    }
    const episodeMatch=path.match(/^\/episodes\/([^/]+)$/);if(episodeMatch&&method==='GET'){requireAccess(callsPermission(ctx)||escalationReadPermission(ctx));return respond({ok:true,episode:await fullEpisode(ctx.sql,episodeMatch[1],s,ctx)});}
    if(path==='/calls'&&method==='POST')return respond(await saveCall(ctx,await body(req),s));
    const addendumMatch=path.match(/^\/calls\/([^/]+)\/addenda$/);if(addendumMatch&&method==='POST')return respond(await saveAddendum(ctx,addendumMatch[1],await body(req),s));
    const coordinationMatch=path.match(/^\/episodes\/([^/]+)\/coordination$/);if(coordinationMatch&&method==='POST')return respond(await saveCoordination(ctx,coordinationMatch[1],await body(req),s));
    if(path==='/escalations'&&method==='GET'){requireAccess(escalationReadPermission(ctx));const rows=await ctx.sql.unsafe(`select id,version,payload from ${P}escalations order by created_at desc,id limit 500`);const status=url.searchParams.get('status')||'',area=url.searchParams.get('area')||'';return respond({ok:true,rows:rows.map(r=>Object.assign({},object(r.payload),{version:Number(r.version)})).filter(x=>(!status||x.status===status)&&(!area||x.area===area)),sourceKind:paspOrigin});}
    const escalationMatch=path.match(/^\/escalations\/([^/]+)\/action$/);if(escalationMatch&&method==='POST')return respond(await escalationAction(ctx,escalationMatch[1],await body(req)));
    return respond({error:'Ruta PASP no encontrada.'},404);
  }catch(e){if(e instanceof PaspError)return ctx.json({error:e.message},e.status);return ctx.json({error:'No se pudo completar la operación PASP. El registro no se modificó.'},500);}
}
