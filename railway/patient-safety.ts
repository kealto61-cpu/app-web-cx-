import {encodeSafety,openSafety} from './record-vault.ts';
import {randomUUID} from 'node:crypto';
import {normalizeDocumentType,normalizeProfessionalDocument} from './user-profile-fields.ts';
export const safetyManage='SEGURIDAD_PACIENTE_GESTIONAR';
export const patientSafetyRole={'ID ROL':'SEGURIDAD_PACIENTE','NOMBRE':'Seguridad del paciente','ESTADO':'ACTIVO','PERMISOS JSON':JSON.stringify([safetyManage]),'SISTEMA':'SI'};
const types=['Indicio de atención insegura','Casi evento interceptado','Incidente sin daño que alcanzó al paciente','Evento adverso sospechado','Complicación por evaluar','Otro'];
const pending='Pendiente de clasificación';
const harms=['Sin daño','Leve','Moderado','Grave','Muerte','Indeterminado'];
const categories=['Identificación','Medicamentos','Cirugía/procedimiento','IAAS','Caída','LPP/posición','Dispositivos','Muestras','Transfusión','Traslado/egreso/PASP','Comunicación','Otro'];
const transitions:Record<string,string[]>={'Recibido':['En análisis'],'En análisis':['En plan de mejora'],'En plan de mejora':['En verificación'],'En verificación':['Cerrado','En plan de mejora'],'Cerrado':['Reabierto'],'Reabierto':['En análisis']};
export const patientSafetySchema=`create table if not exists qx_patient_safety(id uuid primary key, site text not null, actor text not null, request_key uuid not null, created timestamptz not null default now(), status text not null default 'Recibido', category text not null, kind text not null, detail jsonb not null, history jsonb not null default '[]'::jsonb, revision int not null default 0, unique(site,actor,request_key)); create index if not exists qx_safety_by_site on qx_patient_safety(site,created desc);`;
const clean=(x:unknown,n=200)=>typeof x==='string'?x.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g,'').trim().slice(0,n):'';
const uuid=(x:string)=>/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(x);
const civil=(x:string)=>{const t=Date.parse(x+':00-05:00');return /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(x)&&Number.isFinite(t)&&new Date(t-18e6).toISOString().slice(0,16)===x?t:NaN;};
const patientStates=['Identificado','Por confirmar','No aplica: no hubo paciente involucrado'];
const patientTypes=['CC','CE','TI','PA','PPT','PEP','RC','OT'];
function patientIdentity(input:any){
 const patientState=clean(input?.patientState,60);
 if(patientState===patientStates[0]){
  const patientName=clean(input?.patientName,160),patientDocumentType=normalizeDocumentType(input?.patientDocumentType),patientDocument=normalizeProfessionalDocument(input?.patientDocument);
  return /\p{L}/u.test(patientName)&&patientDocumentType&&patientDocument?{patientState,patientName,patientDocumentType,patientDocument}:null;
 }
 if(patientState===patientStates[1]){
  const patientReason=clean(input?.patientReason,300);
  return patientReason?{patientState,patientReason}:null;
 }
 return patientState===patientStates[2]?{patientState}:null;
}
const patientError='Si hubo un paciente, registra su nombre completo, tipo y número de documento. Si aún no puedes identificarlo, marca Por confirmar y explica el motivo.';
export async function handlePatientSafety(req:Request,url:URL,c:any){
 const {sql,s,site,permissions,hasPermission,json,body,audit}=c;
 const err=(error:string,status=400)=>json({error},status);
 if(!site?.id||!s?.uid)return err('No tienes acceso a Seguridad del paciente.',403);
 const manage=hasPermission(permissions,safetyManage);
 const reporter=clean(s.name||s.user||s.uid,160);
 const p=url.pathname.split('/').at(-1);
 if(p==='meta'&&req.method==='GET')return json({report:true,manage,site:site.name,types,harms,categories,patientStates,patientTypes,reporter});
 if(p==='totals'&&req.method==='GET'){
  if(!manage)return err('No tienes permiso para consultar indicadores de Seguridad del paciente.',403);
  const month=url.searchParams.get('month')||'';
  if(!/^20\d{2}-(0[1-9]|1[0-2])$/.test(month))return err('Selecciona un mes válido.');
  const rows=await sql.unsafe(`select status,kind,count(*)::int n from qx_patient_safety where site=$1
   and to_char(created at time zone 'America/Bogota','YYYY-MM')=$2 group by status,kind order by status,kind`,[site.id,month]);
  if(url.searchParams.get('download')==='1'){
   const csvCell=(v:unknown)=>'"'+String(v).replace(/"/g,'""')+'"';
   const csv=['"Estado","Tipo","Cantidad"',...rows.map(r=>[r.status,r.kind,r.n].map(csvCell).join(','))].join('\r\n');
   await audit(s,'DESCARGAR CONSOLIDADO','SEGURIDAD DEL PACIENTE','','Mes '+month);
   return new Response('\ufeff'+csv,{headers:{'content-type':'text/csv; charset=utf-8','content-disposition':'attachment; filename="QX360_Seguridad_del_paciente_'+month+'.csv"','cache-control':'no-store','x-content-type-options':'nosniff'}});
  }
  return json({rows,total:rows.reduce((sum,r)=>sum+r.n,0)});
 }
 if(p==='reports'&&req.method==='GET'){
  const id=url.searchParams.get('id'),own=url.searchParams.get('scope')==='mine'||!manage;
  if(id){if(!uuid(id))return err('Reporte no encontrado.',404);
   const [r]=await sql.unsafe('select id,created,status,kind,category,detail,history,revision from qx_patient_safety where id=$1::uuid and site=$2 and (actor=$3 or $4::boolean)',[id,site.id,s.uid,!own]);
   if(!r)return err('Reporte no encontrado.',404);
  openSafety(site.id,id,r);
   const record=manage?r:{id:r.id,created:r.created,status:r.status,kind:r.kind,category:r.category,detail:r.detail};
   await audit(s,'CONSULTAR REPORTE','SEGURIDAD DEL PACIENTE',id,'');
   return json({record,next:manage?(transitions[r.status]||[]):[]});
  }
  const raw=url.searchParams.get('page')||'0';if(!/^\d{1,4}$/.test(raw))return err('Página inválida.');
  const filter=url.searchParams.get('filter')||'all';
  if(!['all','open','closed'].includes(filter))return err('Filtro de casos inválido.');
  const page=Number(raw),rows=await sql.unsafe("select id,created,status,kind,category from qx_patient_safety where site=$1 and (actor=$2 or $3::boolean) and ($5='all' or ($5='open' and status<>'Cerrado') or ($5='closed' and status='Cerrado')) order by created desc,id limit 31 offset $4",[site.id,s.uid,!own,page*30,filter]);
  return json({rows:rows.slice(0,30),next:rows.length>30?page+1:null});
 }
 if(p==='reports'&&req.method==='POST'){
  const b=await body(req),key=clean(b?.requestKey,36),kind=pending,category=pending;
  const patient=patientIdentity(b);if(!patient)return err(patientError);
  const detail={...patient,reporter,service:clean(b?.service,160),occurred:clean(b?.occurred,16),description:clean(b?.description,2500),immediate:clean(b?.immediate,1200),clinicalNotice:clean(b?.clinicalNotice,550),coordinationNotice:clean(b?.coordinationNotice,550),risk:clean(b?.risk),urgent:clean(b?.urgent,450),evidence:clean(b?.evidence,650)};
  const t=civil(detail.occurred);
  if(!uuid(key)||!['Sí','No','Indeterminado'].includes(detail.risk)||!detail.service||!detail.description||!Number.isFinite(t)||t>Date.now()+60_000)return err('Verifica el servicio, la fecha y hora, la descripción y el riesgo activo.');
  const id=randomUUID();const inserted=await sql.unsafe('insert into qx_patient_safety(id,site,actor,request_key,category,kind,detail) values($1::uuid,$2,$3,$4::uuid,$5,$6,$7::jsonb) on conflict(site,actor,request_key) do nothing returning id',[id,site.id,s.uid,key,category,kind,encodeSafety(site.id,id,detail)]);
  if(!inserted.length){const [r]=await sql.unsafe('select id,status from qx_patient_safety where site=$1 and actor=$2 and request_key=$3::uuid',[site.id,s.uid,key]);return r?json(r):err('Vuelve a intentar.',409);}
  await audit(s,'CREAR REPORTE','SEGURIDAD DEL PACIENTE',id,'');return json({id,status:'Recibido'},201);
 }
 if(p==='identity'&&req.method==='POST'){
  if(!manage)return err('No tienes permiso para completar la identificación.',403);
  const b=await body(req),id=clean(b?.id,36),patient=patientIdentity({...b,patientState:patientStates[0]});
  if(!uuid(id)||!Number.isSafeInteger(b?.revision)||!patient)return err(patientError);
  const [r]=await sql.unsafe('select status,revision,detail from qx_patient_safety where id=$1::uuid and site=$2',[id,site.id]);
  if(!r)return err('Reporte no encontrado.',404);
  openSafety(site.id,id,r);
  if(r.status==='Cerrado'||r.revision!==b.revision||(r.detail.patientState&&r.detail.patientState!==patientStates[1]))
   return err('No se puede completar la identificación en este estado. Abre de nuevo el reporte.',409);
  const {patientReason,...detail}=r.detail;
  const log=[{from:r.status,to:r.status,note:'Identificación completada para seguimiento.',actor:clean(s.name||s.user),at:new Date().toISOString()}];
  const rows=await sql.unsafe('update qx_patient_safety set detail=$3::jsonb,history=history||$4::jsonb,revision=revision+1 where id=$1::uuid and site=$2 and revision=$5 returning id',[id,site.id,encodeSafety(site.id,id,{...detail,...patient}),encodeSafety(site.id,id,log),b.revision]);
  if(!rows.length)return err('El reporte cambió. Abre de nuevo el reporte.',409);
  await audit(s,'COMPLETAR IDENTIFICACIÓN','SEGURIDAD DEL PACIENTE',id,'');return json({ok:true});
 }
 if(p==='classify'&&req.method==='POST'){
  if(!manage)return err('No tienes permiso para clasificar reportes.',403);
  const b=await body(req),id=clean(b?.id,36),kind=clean(b?.kind),category=clean(b?.category),harm=clean(b?.harm);
  const typeOther=kind==='Otro'?clean(b?.typeOther,150):'',categoryOther=category==='Otro'?clean(b?.categoryOther,150):'';
  if(!uuid(id)||!Number.isSafeInteger(b?.revision)||!types.includes(kind)||!categories.includes(category)||!harms.includes(harm)||(kind==='Otro'&&!typeOther)||(category==='Otro'&&!categoryOther))
   return err('Completa el tipo de evento, categoría y daño. Especifica las opciones marcadas como Otro.');
  const [r]=await sql.unsafe('select status,revision,kind,category,detail from qx_patient_safety where id=$1::uuid and site=$2',[id,site.id]);
  if(!r)return err('Reporte no encontrado.',404);
  openSafety(site.id,id,r);
  if(r.status==='Cerrado'||r.revision!==b.revision)return err('El reporte cambió o está cerrado. Abre de nuevo el folio.',409);
  const classification={kind,category,harm,typeOther,categoryOther};
  const log=[{from:r.status,to:r.status,note:'Clasificación registrada por Seguridad del Paciente.',actor:reporter,at:new Date().toISOString(),classification,previousClassification:{kind:r.kind,category:r.category,harm:r.detail.harm||''}}];
  const rows=await sql.unsafe('update qx_patient_safety set kind=$3,category=$4,detail=$5::jsonb,history=history||$6::jsonb,revision=revision+1 where id=$1::uuid and site=$2 and revision=$7 returning id',[id,site.id,kind,category,encodeSafety(site.id,id,{...r.detail,harm,typeOther,categoryOther,classification}),encodeSafety(site.id,id,log),b.revision]);
  if(!rows.length)return err('El reporte cambió. Abre de nuevo el folio.',409);
  await audit(s,'CLASIFICAR REPORTE','SEGURIDAD DEL PACIENTE',id,'');return json({ok:true});
 }
 if(p==='status'&&req.method==='POST'){
  if(!manage)return err('No tienes permiso para gestionar reportes.',403);
  const b=await body(req),id=clean(b?.id),next=clean(b?.status),note=clean(b?.note,1300);
  if(!uuid(id)||!note||!Number.isSafeInteger(b?.revision))return err('Falta la justificación de la gestión.');
  const [old]=await sql.unsafe('select status,revision,detail,history from qx_patient_safety where id=$1::uuid and site=$2',[id,site.id]);
  if(!old)return err('Reporte no encontrado.',404);
  openSafety(site.id,id,old);
  if(old.revision!==b.revision||!transitions[old.status]?.includes(next))return err('El estado cambió o la transición no está permitida. Abre de nuevo el reporte.',409);
  if(next==='Cerrado'&&old.detail.patientState===patientStates[1])return err('Completa la identificación del paciente antes de cerrar el reporte.',409);
  if((next==='En plan de mejora'||next==='Cerrado')&&old.detail.service&&!old.detail.classification)return err('Seguridad del Paciente debe clasificar el reporte antes de continuar.',409);
  const analysis=next==='En plan de mejora'&&old.status==='En análisis'?Object.fromEntries(['facts','hypothesis','confirmedType','confirmedHarm','preventability','actions','owner','due'].map(k=>[k,clean(b?.analysis?.[k],k==='due'?10:900)])):null;
  if(analysis&&old.detail.classification){analysis.confirmedType=old.detail.classification.kind;analysis.confirmedHarm=old.detail.classification.harm;}
  if(analysis&&(!analysis.facts||!types.includes(analysis.confirmedType)||!harms.includes(analysis.confirmedHarm)||!['Sí','No','Indeterminado'].includes(analysis.preventability)||!analysis.actions||!analysis.owner||!Number.isFinite(civil(analysis.due+'T12:00'))))return err('Completa el análisis: hechos, clasificación, daño, evitabilidad y plan con responsable y fecha.');
  const closure=next==='Cerrado'?{evidence:clean(b?.closure?.evidence,650),verification:clean(b?.closure?.verification,650)}:null;
  if(closure&&(!closure.evidence||!closure.verification))return err('Completa la evidencia y la verificación de efectividad antes de cerrar.');
  const event=[{from:old.status,to:next,note,actor:clean(s.name||s.user),at:new Date().toISOString(),...(analysis?{analysis}:{}),...(closure?{closure}:{})}];
  const rows=await sql.unsafe('update qx_patient_safety set status=$3,history=history||$4::jsonb,revision=revision+1 where id=$1::uuid and site=$2 and revision=$5 returning id',[id,site.id,next,encodeSafety(site.id,id,event),old.revision]);
  if(!rows.length)return err('El estado cambió. Abre de nuevo el reporte.',409);
  await audit(s,'CAMBIAR ESTADO','SEGURIDAD DEL PACIENTE',id,next);return json({ok:true,status:next});
 }
 return err('Ruta no disponible.',404);
}
