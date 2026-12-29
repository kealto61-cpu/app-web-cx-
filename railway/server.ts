import {saveAffiliation,validateAffiliation} from './programming-workspace.ts';
import {ownerDashboard} from './owner-dashboard.ts';
import {checkVault,encodeCase,encodeFile} from './record-vault.ts';
import {getErrorGuide} from './error-guide.ts';
import {caseClinicalFields,clinicalAge,clinicalFields,stripClinicalFields} from './patient-clinical.ts';
import {handleNursingNoteTemplates} from './nursing-note-templates';
import {patientProcedureConflict,patientDuplicateIndex} from './patient-duplicate.ts';
import {administrativeCaseRole,administrativeOrderInput,handleAdministrativeCases} from './administrative-cases.ts';
import {demoDocumentStatus,demoNursingAccount,seedQxDemo} from './demo-seed.ts';
import {pdfEditorSchema,handlePdfEditor} from './pdf-template-editor.ts';
import {listTurnChiefs} from './turn-chief.ts';
import {withDemoIdentity} from './demo-identity.ts';
import {clinicalFileReviewSchema,enrichClinicalFileReviews} from "./clinical-file-review.ts";
import {requiresProfessionalDocument,supportsProfileSignature,normalizeProfessionalDocument,normalizeDocumentType,validProfileSignature,specialistProfileSpecialty} from './user-profile-fields.ts';
import {adminRailwayPage} from './admin-railway-page.ts';
import {handleRailwayAdminAccess} from './admin-railway-access.ts';
import {cancellationModulePage} from './cancellation-module-page.ts';
import {handleCancellationModule} from './cancellation-module.ts';
import {cupsSchema,handleCups,normalizedCups} from './cups-catalog.ts';
import {programmingIntakePage} from './intake-page.ts';
import {analyticsPage} from './analytics-page.ts';
import {documentManagementPage} from './document-management-page.ts';
import {documentManagementSchema,handleDocumentManagement} from './document-management.ts';
import {serveReaderAsset} from "./reader-assets.ts";
import {PIN_ALGORITHM,hashPin,verifyPin,validPinShape,challengeHash,validChallenge,newCode,validEmail,sendSecurityCode,newTotpSecret,sealSecret,openSecret,totpStep,consumeSecond,generateRecoveryCodes} from './auth-security.ts';
import {FIRST_ACCESS_FIELD,TEMPORARY_PIN_EXPIRES_FIELD,TEMPORARY_PIN_USED_FIELD,issueTemporaryPin,temporaryPinUsable,supportsFirstAccess,verifyFirstAccess} from './first-access.ts';
import {AsyncLocalStorage} from 'node:async_hooks';
import {simulationSchema,paspOrigin} from './simulation-schema.ts';
import {PRIMARY_SITE,ident,siteRows,initSites,siteAdmin,allowedSites,chooseSite,siteGrants,inSite,adaptSiteSql} from './sites.ts';
import {transferCase,crossSiteConflict,crossSiteSpecialistBusy} from './site-transfer.ts';
import {specialistRole,handleSpecialistAvailability} from './specialist-availability.ts';
import {normalizeLogisticsSignature,requireLogisticsSignature,logisticsSignatureSchema} from './logistics-signature.ts';
import {handlePharmacy,pharmacySchema,logisticsRoles,notifyLogisticsChange} from './pharmacy.ts';
import {basketSchema,handleSurgicalBaskets} from './surgical-baskets.ts';
import {handlePatientSafety,patientSafetyRole,patientSafetySchema} from './patient-safety.ts';
import {handleTechnicalTickets,technicalSchema,technicalRoles} from './technical-tickets.ts';
import {handleOperationalControls,controlSchema,controlRoles} from './operational-controls.ts';
import {GRANTABLE_PERMISSIONS,grantable,activeSuperadmins} from './access-admin.ts';
import {normalizeIntraoperativeCard,intraoperativePatch,requiredIntraoperativeError,prophylaxisInterval} from './intraoperative.ts';
import {resolveReportRange} from './report-range.ts';
import {DATABASE_JSON_TYPES,repairSimulationJson} from './database-json.ts';
import postgres from "postgres";
import {initPasp,handlePasp,enrollDischargedPasp} from "./pasp.ts";
import {searchCare} from "./care-search.ts";
import {initApplicationSettings,readApplicationSettings,handleApplicationSettings,handleProphylaxisConfiguration} from "./settings.ts";
import {admissionFields,programmingSchema,handleProgrammingWorkspace,enrichProgramPrint,resolveScheduledSurgeon,schedulingConflict,normalizeCaseRequirements,saveCaseRequirements,optionalDuration,isProgramDay,programMinute,programDefaults,identityDefaults,normalizeProgrammingIdentity} from "./programming-workspace.ts";
import {validateProgrammingAppointment,validateSurgicalSupport,validateProgramPrintFields,supportColumns} from "./programming.ts";
import {createReports} from "./reports.ts";
import {resolveSurgeryNurses,surgicalNurseSnapshot} from "./nursing-productivity.ts";
import webpush from "web-push";
import { createHash, createHmac, timingSafeEqual, randomUUID, randomBytes } from "node:crypto";
const dbUrl=Bun.env.DATABASE_URL;if(!dbUrl)throw new Error("DATABASE_URL missing");
const DATA_MODE=String(Bun.env.DATA_MODE||'').toUpperCase();
if(!['PRODUCTION','SIMULATED'].includes(DATA_MODE))throw new Error('DATA_MODE must be PRODUCTION or SIMULATED.');
const DB_SCHEMA=String(Bun.env.DB_SCHEMA||(DATA_MODE==='SIMULATED'?'qx_simulation':'qx_app')).trim();
if(!/^[a-z_][a-z0-9_]{0,62}$/i.test(DB_SCHEMA))throw new Error('DB_SCHEMA invalid.');
const DATABASE_SSL=String(Bun.env.DATABASE_SSL||'require').toLowerCase();
const sslOption=DATABASE_SSL==='disable'?false:'require';
const setupSql=postgres(dbUrl,{ssl:sslOption,max:1});
await setupSql.unsafe('create schema if not exists "'+DB_SCHEMA.replace(/"/g,'')+'"');
await setupSql.end();
const institutionDb=postgres(dbUrl,{ssl:sslOption,max:8,types:DATABASE_JSON_TYPES,connection:{search_path:DB_SCHEMA}});
await checkVault(institutionDb);
const localSite=new AsyncLocalStorage<any>();
const database=()=>localSite.getStore()?.db||institutionDb;
const sql={unsafe:(query:string,args:any[]=[])=>database().unsafe(query,args),begin:(f:any)=>database().begin(f)};
const activeSite=()=>localSite.getStore()?.site;
const PORT=Number(Bun.env.PORT||3000),SESSION_TTL=60*60_000,SESSION_RENEW_BEFORE=SESSION_TTL-2*60_000,SESSION_ABSOLUTE=14*60*60_000;
const SESSION_SECRET=String(Bun.env.SESSION_SECRET||"");
const AUTH_PEPPER_V2=String(Bun.env.AUTH_PEPPER||Bun.env.RAILWAY_AUTH_PEPPER_V2||"");
if(SESSION_SECRET.length<32)throw new Error("SESSION_SECRET missing or too short");
if(AUTH_PEPPER_V2.length<32)throw new Error("AUTH_PEPPER missing or too short");
const sessionKey=createHash("sha256").update(SESSION_SECRET).digest();
const assembledPage=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(adminRailwayPage(await Bun.file("./public/index.html").text())))));
const renderedPage=DATA_MODE==='SIMULATED' ? assembledPage : assembledPage.replace(/<div id="simulationNotice"[^>]*>[^<]*<\/div>/,'');
const PAGE=renderedPage.replace('Versión CX 5.9 PASP','Versión QX360 6.0.0 r6').replace('CX 5.9 · PASP','QX360 · 6.0.0 r6').replace('<html lang="es">','<html lang="es" data-pasp-origin="'+paspOrigin+'">');
const SW=await Bun.file("./public/sw.js").text();
const MANIFEST=await Bun.file("./public/manifest.webmanifest").text();
await sql.unsafe(programmingSchema+cupsSchema);
const VAPID_PUBLIC_KEY=String(Bun.env.VAPID_PUBLIC_KEY||"").trim();
const VAPID_PRIVATE_KEY=String(Bun.env.VAPID_PRIVATE_KEY||"").trim();
const VAPID_SUBJECT=String(Bun.env.VAPID_SUBJECT||Bun.env.APP_PUBLIC_URL||(Bun.env.RAILWAY_PUBLIC_DOMAIN?("https://"+Bun.env.RAILWAY_PUBLIC_DOMAIN):"https://localhost")).trim();
const PUSH_READY=false; // Alerts are limited to the open portal, as requested.
if(PUSH_READY)webpush.setVapidDetails(VAPID_SUBJECT,VAPID_PUBLIC_KEY,VAPID_PRIVATE_KEY);
const clinicalSchema=`
  create table if not exists qx_cases(
    case_id text primary key,
    surgery_date text not null default '',
    surgery_time text not null default '',
    document text not null default '',
    procedure_name text not null default '',
    tracking_token text unique,
    payload jsonb not null,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now()
  );
  create index if not exists qx_cases_date_idx on qx_cases(surgery_date,surgery_time);
  create index if not exists qx_cases_document_idx on qx_cases(document,surgery_date);
  create index if not exists qx_cases_tracking_idx on qx_cases(tracking_token);

  create table if not exists qx_users(
    user_id text primary key,
    username text not null unique,
    payload jsonb not null,
    updated_at timestamptz not null default now()
  );
  create table if not exists qx_roles(
    role_id text primary key,
    payload jsonb not null,
    updated_at timestamptz not null default now()
  );
  create table if not exists qx_system_config(
    param text primary key,
    payload jsonb not null,
    updated_at timestamptz not null default now()
  );
  create table if not exists qx_audit_log(
    id bigserial primary key,
    legacy_row_number integer unique,
    payload jsonb not null,
    created_at timestamptz not null default now()
  );
  create table if not exists qx_movements(
    id bigserial primary key,
    legacy_row_number integer unique,
    case_id text not null default '',
    payload jsonb not null,
    created_at timestamptz not null default now()
  );
  create index if not exists qx_movements_case_idx on qx_movements(case_id,created_at);
  create table if not exists qx_cancellations(
    id bigserial primary key,
    legacy_row_number integer unique,
    case_id text not null default '',
    payload jsonb not null,
    created_at timestamptz not null default now()
  );
  create index if not exists qx_cancellations_case_idx on qx_cancellations(case_id);
  create table if not exists qx_prophylaxis_rules(
    row_order integer primary key,
    payload jsonb not null,
    updated_at timestamptz not null default now()
  );
  create table if not exists qx_reporting_rows(
    dataset text not null,
    row_order integer not null,
    payload jsonb not null,
    updated_at timestamptz not null default now(),
    primary key(dataset,row_order)
  );
  create index if not exists qx_reporting_dataset_idx on qx_reporting_rows(dataset);
  create table if not exists qx_event_outbox(
    id bigserial primary key,
    entity_type text not null,
    entity_id text not null default '',
    action text not null,
    payload jsonb not null,
    created_at timestamptz not null default now()
  );
  create table if not exists companion_push_subscriptions(
    id bigserial primary key,
    case_id text not null,
    endpoint text not null unique,
    subscription jsonb not null,
    active boolean not null default true,
    created_at timestamptz not null default now(),
    last_seen_at timestamptz not null default now()
  );
  create index if not exists companion_push_case_idx on companion_push_subscriptions(case_id) where active=true;
  ${patientDuplicateIndex}
`;
await sql.unsafe(clinicalSchema);
await sql.unsafe(documentManagementSchema+pdfEditorSchema);
await initSites(institutionDb,DB_SCHEMA);
// Site initialization is additive. Clinical deployments never seed demo records.
const prepareClinicalCatalogs=initPasp;
await prepareClinicalCatalogs(sql);
await initApplicationSettings(sql);
if(DATA_MODE==='SIMULATED')await repairSimulationJson(sql);
// Hash only the static page assembled at boot. Never include request or patient data.
function staticScriptPolicy(page:string){
 const hashes=[];
 for(const match of page.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/gi)){
  if(/\bsrc\s*=/i.test(match[1])||!match[2].trim())continue;
  const code=match[2].replace(/\r\n?/g,'\n');
  hashes.push("'sha256-"+createHash('sha256').update(code).digest('base64')+"'");
 }
 return [...new Set(hashes)].join(' ');
}
const SECURITY_HEADERS={
  "cross-origin-resource-policy":"same-origin",
  "cross-origin-opener-policy":"same-origin",
  "x-robots-tag":"noindex, nofollow, noarchive",
  "x-content-type-options":"nosniff",
  "x-frame-options":"DENY",
  "referrer-policy":"no-referrer",
  "permissions-policy":"camera=(), microphone=(), geolocation=()",
  "strict-transport-security":"max-age=31536000; includeSubDomains",
  "content-security-policy":"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' "+staticScriptPolicy(PAGE)+"; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'"
};
function withSecurity(headers={}){return Object.assign({},SECURITY_HEADERS,headers)}
function json(data,status=200,headers={}){return new Response(JSON.stringify(data),{status,headers:withSecurity(Object.assign({"content-type":"application/json; charset=utf-8","cache-control":"no-store"},headers))})}
function html(body,status=200){return new Response(body,{status,headers:withSecurity({"content-type":"text/html; charset=utf-8","cache-control":"no-store"})})}
function textResponse(body,type,status=200){return new Response(body,{status,headers:withSecurity({"content-type":type,"cache-control":"no-cache"})})}
function b64(v){return Buffer.from(v).toString("base64url")}function sign(p){const b=b64(JSON.stringify(p));return b+"."+createHmac("sha256",sessionKey).update(b).digest("base64url")}
function verify(t){try{const [b,s]=String(t||"").split(".");if(!b||!s)return null;const e=createHmac("sha256",sessionKey).update(b).digest(),g=Buffer.from(s,"base64url");if(e.length!==g.length||!timingSafeEqual(e,g))return null;const p=JSON.parse(Buffer.from(b,"base64url").toString("utf8"));return Number.isSafeInteger(p.exp)&&Date.now()<p.exp&&(p.issued===undefined||
 (Number.isSafeInteger(p.issued)&&p.exp<=p.issued+SESSION_ABSOLUTE))?p:null}catch{return null}}
function cookies(req){const o={};(req.headers.get("cookie")||"").split(";").forEach(x=>{const i=x.indexOf("=");if(i>0)o[x.slice(0,i).trim()]=decodeURIComponent(x.slice(i+1).trim())});return o}
function sess(req){return verify(cookies(req).qx_session||"")}function sha(v){return createHash("sha256").update(String(v||"")).digest("hex")}
function eqHex(a,b){try{const x=Buffer.from(String(a||""),"hex"),y=Buffer.from(String(b||""),"hex");return x.length===y.length&&timingSafeEqual(x,y)}catch{return false}}
function safeDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s||"")?s:new Date().toLocaleDateString("en-CA",{timeZone:"America/Bogota"})}
function norm(s){return String(s||"").normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toUpperCase()}
function nowBog(){return new Date().toLocaleString("sv-SE",{timeZone:"America/Bogota"}).replace("T"," ")}
function monthName(n){return ["Enero","Febrero","Marzo","Abril","Mayo","Junio","Julio","Agosto","Septiembre","Octubre","Noviembre","Diciembre"][n-1]||""}
async function body(req){try{return await req.json()}catch{return {}}}
const patientDocumentTypes=new Set(["CC","CE","TI","RC","PA","PPT","PEP","CN","AS","MS","DE"]);
function validatePatientDocumentType(value:unknown){
 if(value===undefined)return undefined;
 const t=typeof value==="string"?value.trim().toUpperCase():"";
 return patientDocumentTypes.has(t)?t:null;
}
function mapCase(p){return {schedulingKey:p["ID REPROGRAMACIÓN"]||"",id:p["ID CASO"]||"",fecha:p["FECHA CIRUGÍA"]||"",hora:p["HORA PROGRAMADA"]||"",documento:p["DOCUMENTO"]||"",tipoDocumento:p["TIPO DOCUMENTO PACIENTE"]||"",paciente:p["PACIENTE"]||"",edad:p["FECHA NACIMIENTO"]?clinicalAge(p,nowBog().slice(0,10)):p["EDAD"]??"",horaIngreso:p["HORA INGRESO PROGRAMADO"]||"",horaIngresoFecha:p["FECHA INGRESO PROGRAMADO"]||"",anestesia:p["TIPO ANESTESIA PROGRAMADA"]||"",anestesiologo:p["ANESTESIÓLOGO PROGRAMADO"]||"",asegurador:p["ASEGURADOR PROGRAMADO"]||"",lateralidad:p["LATERALIDAD PROGRAMADA"]||"",insumos:p["INSUMOS PROGRAMADOS"]||"",procedimientosAdicionales:Array.isArray(p["PROCEDIMIENTOS ADICIONALES"])?p["PROCEDIMIENTOS ADICIONALES"]:[],telefono:p["TELÉFONO"]||"",sexo:p["SEXO"]||"",procedimiento:p["PROCEDIMIENTO"]||"",especialidad:p["ESPECIALIDAD"]||"",especialista:p["ESPECIALISTA"]||"",ordenante:p["MÉDICO ORDENANTE"]||"",qno:p["SALA / QNO"]||"",estado:String(p["ESTADO ACTUAL"]||"PROGRAMADO").toUpperCase(),observaciones:p["OBSERVACIONES"]||"",instrumental:p[supportColumns.instrumental]||"",casaComercial:p[supportColumns.casaComercial]||"",equipos:p[supportColumns.equipos]||"",ayudante:p[supportColumns.ayudante]||"",motivoSeleccionadoCancelacion:p["MOTIVO SELECCIONADO CANCELACIÓN"]||"",motivoEspecificoCancelacion:p["MOTIVO ESPECÍFICO CANCELACIÓN"]||"",tipoAtencion:p["TIPO DE ATENCIÓN"]||"",operado:["TRUE","SI","SÍ","1"].includes(norm(p["OPERADO"])),destino:p["DESTINO POSTOP"]||"",salida:p["HORA SALIDA RECUPERACIÓN"]||"",observacionEgreso:p["OBSERVACIÓN EGRESO / HOSPITALIZACIÓN"]||"",observacionIntraop:p["OBSERVACIÓN INTRAOPERATORIA"]||"",codigo:p["CÓDIGO SEGUIMIENTO"]||"",token:p["TOKEN SEGUIMIENTO"]||"",actualizado:p["ÚLTIMA ACTUALIZACIÓN WEB"]||p["FECHA/HORA ÚLTIMO MOVIMIENTO"]||"",tPrepa:Number(p["TIEMPO PREPA → QNO (MIN)"]||0)||0,tQnoRec:Number(p["TIEMPO QNO → RECUPERACIÓN (MIN)"]||0)||0,tMuerto:Number(p["INTERVALO ENTRE PACIENTES QNO (MIN)"]||0)||0,prof:p["PROFILAXIS ADMINISTRADA"]||"",profHora:p["HORA ADMINISTRACIÓN PROFILAXIS"]||"",profMin:prophylaxisInterval(p)??"",profDosis:p["DOSIS PROFILAXIS ADMINISTRADA"]||"",profDia:p["DÍA PROFILAXIS RESPECTO A INCISIÓN"]??"",horaIngresoQno:p["HORA INGRESO A QNO"]||"",horaSalidaQno:p["HORA SALIDA DE QNO"]||"",cruzaMedianoche:p["INTRAOPERATORIO CRUZA MEDIANOCHE"]===true,clasif:p["CLASIFICACIÓN CIRUGÍA"]||"",antibiotico:p["PROFILAXIS ANTIBIÓTICA / MEDICAMENTO"]||"",cups:p["CUPS"]||"",uvr:p["UVR"]||"",tiempoQx:p["TIEMPO QX ESTIMADO (MIN)"]||"",recursos:p["RECURSOS / ALERTAS PREQUIRÚRGICAS"]||"",cama:p["CAMA / UBICACIÓN PROGRAMADA"]||"",fechaCitaPop:p["FECHA CITA POP"]||"",horaCitaPop:p["HORA CITA POP"]||"",enfermeroJefe:p["ENFERMERO JEFE"]||"",horaAnestesia:p["HORA INICIO ANESTESIA"]||"",horaFinAnestesia:p["HORA FIN ANESTESIA"]||"",horaInicioCirugia:p["HORA INICIO CIRUGÍA / INCISIÓN"]||"",horaFinCirugia:p["HORA FIN CIRUGÍA"]||"",aviso:p["AVISO ACOMPAÑANTE"]||"",avisoFecha:p["FECHA/HORA AVISO ACOMPAÑANTE"]||"",avisoOrigen:p["ORIGEN AVISO ACOMPAÑANTE"]||"",avisoId:p["ID MENSAJE ACOMPAÑANTE"]||""}}
async function saveCasePayload(p,db=sql){
  const c=mapCase(p);if(!c.id)throw new Error("ID de caso requerido.");
  await db.unsafe(`insert into qx_cases(case_id,surgery_date,surgery_time,document,procedure_name,tracking_token,payload,updated_at)
    values($1,$2,$3,$4,$5,nullif($6,''),$7::jsonb,now())
    on conflict(case_id) do update set surgery_date=excluded.surgery_date,surgery_time=excluded.surgery_time,document=excluded.document,procedure_name=excluded.procedure_name,tracking_token=excluded.tracking_token,payload=excluded.payload,updated_at=now()`,
    [c.id,c.fecha,c.hora,c.documento,c.procedimiento,c.token,encodeCase(p)]);
  return p;
}
function mapClinicalCase(p){return {...mapCase(p),...caseClinicalFields(p,nowBog().slice(0,10))}}
async function casesFor(date,clinical=false){const d=safeDate(date);const r=await sql.unsafe("select payload from qx_cases where surgery_date=$1 order by surgery_time",[d]);return r.map(x=>clinical?mapClinicalCase(x.payload):mapCase(x.payload))}
async function operationalPublication(db,day){
 const [row]=await db.unsafe('select revision,snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]);
 const entries=Array.isArray(row?.snapshot?.rows)?row.snapshot.rows:[];
 const approvedDocuments=row?.snapshot?.approvedDocuments;
 const cases=new Map(entries.filter(x=>x?.id&&x.estado!=='CANCELADO').map(x=>[x.id,
   approvedDocuments&&Object.hasOwn(approvedDocuments,x.id)?{...x,documento:approvedDocuments[x.id]}:x]));
 return {revision:row?.revision??null,cases,schedulingKeys:row?.snapshot?.schedulingKeys??{}};
}
function matchesOperationalEssentials(row,published){
 const compare=(value)=>norm(value).replace(/\s+/g,' ');
 // Legacy snapshots can omit a column. Compare every captured field, including
 // an explicitly captured empty value; do not invent historical values.
 if(['documento','paciente','cups','procedimiento','lateralidad'].some(k=>
   Object.hasOwn(published,k)&&compare(row[k])!==compare(published[k])))return false;
 if(!Array.isArray(published.procedimientosAdicionales))return true;
 const procedures=(items)=>items.map(i=>['cups','procedimiento','lateralidad'].map(k=>compare(i?.[k])));
 return JSON.stringify(procedures(row.procedimientosAdicionales||[]))===JSON.stringify(procedures(published.procedimientosAdicionales));
}
function inOperationalPublication(row,publication){
 const item=publication.cases.get(row.id);
 return Boolean(item&&(publication.schedulingKeys[row.id]||'')===row.schedulingKey&&item.fecha===row.fecha&&String(item.hora||'').slice(0,5)===String(row.hora||'').slice(0,5)&&norm(item.qno)===norm(row.qno)&&
   (!item.tiempoQx||!row.tiempoQx||Number(item.tiempoQx)===Number(row.tiempoQx))&&matchesOperationalEssentials(row,item));
}
function operationalRows(rows){return rows.filter(row=>row.estado!=='PENDIENTE PROGRAMACIÓN'&&(row.estado!=='PROGRAMADO'||row.operationalPublished===true))}
function metrics(rows){const m={total:rows.length,programado:0,preparacion:0,quirofano:0,recuperacion:0,finalizados:0,cancelados:0,operados:0};rows.forEach(r=>{if(r.estado==="PROGRAMADO")m.programado++;if(r.estado==="PREPARACIÓN")m.preparacion++;if(r.estado==="QUIRÓFANO")m.quirofano++;if(r.estado==="RECUPERACIÓN")m.recuperacion++;if(["ALTA","HOSPITALIZACIÓN"].includes(r.estado)||["ALTA","HOSPITALIZACIÓN"].includes(norm(r.destino)))m.finalizados++;if(r.estado==="CANCELADO")m.cancelados++;if(r.operado)m.operados++});return m}
async function findCase(id){const r=await sql.unsafe("select case_id,payload from qx_cases where case_id=$1 limit 1",[String(id||"")]);return r[0]||null}
async function audit(s,action,module,id,detail,result="OK"){try{const p={"MARCA TEMPORAL":nowBog(),"USUARIO":s?.user||"SISTEMA","ROL":s?.role||"SISTEMA","ACCIÓN":action,"ID CASO":id||"","MÓDULO":module,"DETALLE":detail||"","RESULTADO":result,"VERSIÓN":"RAILWAY-5.9-PASP"};await sql.unsafe("insert into qx_audit_log(payload) values($1::jsonb)",[JSON.stringify(p)])}catch{}}
async function outbox(entity,id,action,payload){try{await sql.unsafe("insert into qx_event_outbox(entity_type,entity_id,action,payload) values($1,$2,$3,$4::jsonb)",[entity,id||"",action,JSON.stringify(entity==="PACIENTE"?stripClinicalFields(payload):payload)])}catch{}}
async function updateCase(s,id,patch,action,expectedState=''){
 const apply=async(db,old)=>{
  const p=Object.assign({},old,patch,{"FECHA/HORA ÚLTIMO MOVIMIENTO":nowBog(),"USUARIO ÚLTIMO MOVIMIENTO":s.user||"Railway","ÚLTIMA ACTUALIZACIÓN WEB":nowBog(),"ESTADO ANTERIOR":old["ESTADO ACTUAL"]||""});
  await saveCasePayload(p,db);
  if(patch["ESTADO ACTUAL"]==="ALTA"&&old["ESTADO ACTUAL"]!=="ALTA")await enrollDischargedPasp(db,s,mapCase(p));
  return p;
 };
 let p;
 if(expectedState){
  p=await sql.begin(async db=>{
   await db.unsafe('lock table qx_program_publication in share mode');
   const [hit]=await db.unsafe('select payload from qx_cases where case_id=$1 for update',[id]);
   if(!hit)throw Object.assign(Error('Paciente no encontrado.'),{status:404});
   const row=mapCase(hit.payload);
   if(row.estado!==expectedState)throw Object.assign(Error('El caso cambió. Actualiza el tablero.'),{status:409});
   const starting=row.estado==='PROGRAMADO',enteringQno=row.estado==='PREPARACIÓN'&&patch["ESTADO ACTUAL"]==='QUIRÓFANO';
   if(starting||enteringQno){
    const publication=await operationalPublication(db,row.fecha),item=publication.cases.get(row.id);
    if(item&&!matchesOperationalEssentials(row,item))throw Object.assign(Error('La identidad o el procedimiento no coincide con el programa publicado. Verifica el caso y publica una nueva revisión.'),{status:409});
    if(starting&&!inOperationalPublication(row,publication))throw Object.assign(Error('El caso no figura en el programa publicado con ese horario y quirófano.'),{status:409});
   }
   return apply(db,hit.payload);
  });
 }else{
  const hit=await findCase(id);if(!hit)throw new Error("Paciente no encontrado.");
  p=await apply(sql,hit.payload);
 }
 await outbox("PACIENTE",id,action,p);await audit(s,action,"OPERACIÓN",id,JSON.stringify(patch));return mapCase(p);
}
async function addMovement(s,p,from,to){const row={"MARCA TEMPORAL":nowBog(),"ID CASO":p["ID CASO"]||"","DOCUMENTO":p["DOCUMENTO"]||"","PACIENTE":p["PACIENTE"]||"","ORIGEN":from||"","DESTINO":to||"","USUARIO":s.user||"","ROL":s.role||"","QNO":p["SALA / QNO"]||"","OBSERVACIÓN":"Railway"};await sql.unsafe("insert into qx_movements(case_id,payload) values($1,$2::jsonb)",[String(p["ID CASO"]||""),JSON.stringify(row)])}
async function uniqueTrackingToken(){
  for(let i=0;i<60;i++){
    const token=randomBytes(10).toString("hex").toUpperCase();
    const exists=await sql.unsafe("select 1 from qx_cases where tracking_token=$1 limit 1",[token]);
    if(!exists.length)return token;
  }
  throw new Error("No fue posible generar un token de seguimiento único.");
}
function trackingActiveState(estado){
  return ["PROGRAMADO","PREPARACIÓN","QUIRÓFANO","RECUPERACIÓN"].includes(String(estado||"").toUpperCase());
}
async function ensureTrackingForDate(session,date){
  const d=safeDate(date);
  const records=await sql.unsafe("select case_id,payload from qx_cases where surgery_date=$1 order by surgery_time",[d]);
  const out=[];
  for(const rec of records){
    const p=Object.assign({},rec.payload);
    if(!trackingActiveState(p["ESTADO ACTUAL"]))continue;
    let changed=false;
    if(!String(p["CÓDIGO SEGUIMIENTO"]||"").trim()){
      p["CÓDIGO SEGUIMIENTO"]="SEG-"+d.replace(/-/g,"")+"-"+randomBytes(3).toString("hex").toUpperCase();
      changed=true;
    }
    if(!/^[A-F0-9]{20}$/.test(String(p["TOKEN SEGUIMIENTO"]||"").trim().toUpperCase())){
      p["TOKEN SEGUIMIENTO"]=await uniqueTrackingToken();
      changed=true;
    }
    if(!p["CREADO SEGUIMIENTO"]){p["CREADO SEGUIMIENTO"]=nowBog();changed=true;}
    if(changed){
      p["ÚLTIMA ACTUALIZACIÓN WEB"]=nowBog();
      await saveCasePayload(p);
      await outbox("PACIENTE",String(p["ID CASO"]||""),"SEGUIMIENTO_GENERADO",p);
      await audit(session,"GENERAR SEGUIMIENTO","ACOMPAÑANTES",String(p["ID CASO"]||""),"Identificador/token temporal creado");
    }
    out.push(mapCase(p));
  }
  return out;
}
function hhmmMinutes(v){const m=String(v||"").match(/^([01]\d|2[0-3]):([0-5]\d)$/);return m?Number(m[1])*60+Number(m[2]):null}
function elapsedMinutes(a,b){const x=hhmmMinutes(a),y=hhmmMinutes(b);if(x===null||y===null)return null;let d=y-x;if(d<0)d+=1440;return d}
async function insertCancellation(session,old,b,db=sql){
  const now=nowBog(),date=String(old["FECHA CIRUGÍA"]||"");
  const row={
    "ID CASO":old["ID CASO"]||"","CÓDIGO":"CAN-"+String(old["ID CASO"]||"").slice(-8),"MARCA TEMPORAL":now,
    "FECHA CIRUGÍA CANCELADA":date,"HORA PROGRAMADA":old["HORA PROGRAMADA"]||"","PACIENTE":old["PACIENTE"]||"",
    "DOCUMENTO":old["DOCUMENTO"]||"","CUPS":old["CUPS"]||"","UVR":old["UVR"]||"","PROCEDIMIENTO PROGRAMADO":old["PROCEDIMIENTO"]||"",
    "ESPECIALIDAD":old["ESPECIALIDAD"]||"","ESPECIALISTA TRATANTE":old["ESPECIALISTA"]||"","SALA / QNO":old["SALA / QNO"]||"",
    "ESTADO AL CANCELAR":old["ESTADO ACTUAL"]||"","JEFE DE QUIRÓFANOS QUE REALIZA LA CANCELACIÓN EN EL SISTEMA":String(b.jefeTurno||""),
    "MOMENTO DE LA CANCELACIÓN":String(b.momento||""),"CAUSA PRINCIPAL":String(b.causa||""),"MOTIVO ESPECÍFICO":String(b.motivo||""),
    "EVALUACIÓN DEL CASO":"","OPORTUNIDAD DE MEJORA / HALLAZGO DE ENFERMERÍA":String(b.hallazgo||""),"GESTIÓN REALIZADA":String(b.gestion||""),
    "RECURSO / INSUMO / MEDICAMENTO ASOCIADO":"","CLASIFICACIÓN DEL RECURSO":String(b.clasificacionRecurso||""),
    "TIEMPO QX REFERENCIA (MIN)":old["TIEMPO QX ESTIMADO (MIN)"]||"","RETRASO / IMPACTO (MIN)":"","RESULTADO FINAL":"CANCELADA",
    "OPORTUNIDAD DEL REGISTRO":"","PREVENIBLE":String(b.prevenible||""),"OBSERVACIONES":String(b.observaciones||""),
    "CUMPLIMIENTO DEL REGISTRO":"COMPLETO","MES":date?date.slice(5,7):"","AÑO":date?date.slice(0,4):"","ATRIBUIBLE A":String(b.atribuible||"")
  };
  await db.unsafe("insert into qx_cancellations(case_id,payload) values($1,$2::jsonb)",[String(old["ID CASO"]||""),JSON.stringify(row)]);
  return row;
}
function pct(a,b){return b?Math.round(a*1000/b)/10:0}function avg(a){const x=a.filter(n=>Number.isFinite(n)&&n>0);return x.length?Math.round(x.reduce((s,n)=>s+n,0)*10/x.length)/10:0}
function publicState(s,d){s=norm(s);d=norm(d);if(s==="PREPARACION")return"En preparación prequirúrgica";if(s==="QUIROFANO")return"En procedimiento quirúrgico";if(s==="RECUPERACION")return"En recuperación postanestésica";if(s==="CANCELADO")return"Procedimiento cancelado";if(s==="ALTA"||d==="ALTA")return"Proceso quirúrgico finalizado · Alta";if(s==="HOSPITALIZACION"||d==="HOSPITALIZACION")return"Proceso quirúrgico finalizado · Hospitalización";return"Programado / pendiente de ingreso"}
function maskName(n){const p=String(n||"").trim().split(/\s+/).filter(Boolean);return p.length?p[0]+" "+p.slice(1).map(x=>x[0]+".").join(" "):"Paciente"}
function validPin(pin){
  const p=String(pin||"");
  if(!validPinShape(p))return false;
  if(/^([!-~])\1+$/i.test(p))return false;
  if(/^\d+$/.test(p)&&("0123456789012345".includes(p)||"9876543210987654".includes(p)))return false;
  return true;
}
function newPasswordAllowed(pin:unknown){
 return typeof pin==='string' && validPin(pin) && /[a-z]/i.test(pin) && /[0-9]/.test(pin) && /[^a-z0-9]/i.test(pin)
   && new Set(pin.toLowerCase()).size>=3 && !['password1234567','administrador123','qwertyuiopasdfgh','123456789abcdef'].includes(pin.toLowerCase());
}
function hashRailwayPin(pin){return hashPin(pin,AUTH_PEPPER_V2)}
function verifyUserPinPayload(u,pin){return verifyPin(u,pin,AUTH_PEPPER_V2)}
const isScopedDemoNurse=(user,role)=>DATA_MODE==='SIMULATED'&&DB_SCHEMA==='qx_simulation'&&demoNursingAccount(user,role);
const canIssueFirstAccess=(user,role)=>supportsFirstAccess(role)||isScopedDemoNurse(user,role);
async function rehashPin(user,pin){
 user["HASH PIN"]=await hashRailwayPin(pin);user["SALT PIN"]="";user["ALGORITMO PIN"]=PIN_ALGORITHM;
}
function parseBlockedUntil(v){
  const t=Date.parse(String(v||""));
  return Number.isFinite(t)?t:0;
}
async function registerLoginFailurePayload(payload,db){
  const u=Object.assign({},payload||{});
  const failures=Number(u["INTENTOS FALLIDOS"]||0)+1;
  let blocked="";
  if(failures>=5){
    const level=Math.max(0,Math.floor((failures-5)/5));
    const minutes=Math.min(60,15*Math.pow(2,level));
    blocked=new Date(Date.now()+minutes*60000).toISOString();
  }
  u["INTENTOS FALLIDOS"]=String(failures);
  u["BLOQUEADO HASTA"]=blocked;
  u["ACTUALIZADO EN"]=nowBog();
  await patchUserRow(String(u["ID USUARIO"]||""),u,db);
  return u;
}
async function clearLoginFailuresPayload(payload,db){
  const u=Object.assign({},payload||{});
  u["INTENTOS FALLIDOS"]="0";
  u["BLOQUEADO HASTA"]="";
  u["ÚLTIMO INGRESO"]=nowBog();
  u["ACTUALIZADO EN"]=nowBog();
  await patchUserRow(String(u["ID USUARIO"]||""),u,db);
  return u;
}

const dummyPinHash=await hashRailwayPin(randomBytes(8).toString("hex"));
async function authDelay(){await Bun.sleep(400)}
function isAdminSession(s){return ["SUPERADMIN","ADMIN"].includes(String(s?.role||"").toUpperCase())}
async function getRolePermissions(roleCode){
  const role=String(roleCode||"").toUpperCase();
  if(role==="SUPERADMIN")return ["*"];
  const r=await sql.unsafe("select payload from qx_roles");
  const found=r.map(x=>objectPayload(x.payload)).find(p=>String(p["ID ROL"]||"").toUpperCase()===role&&String(p["ESTADO"]||"ACTIVO").toUpperCase()==="ACTIVO");
  if(!found)return [];
  if(role==="ESPECIALISTA")return ["ESPECIALISTA_POSTULAR"];
  let permissions=[];try{const p=JSON.parse(String(found["PERMISOS JSON"]||"[]"));if(Array.isArray(p))permissions=p.filter(x=>x!=="*"&&x!=="FARMACIA_GESTIONAR"&&x!=="CENTRAL_GESTIONAR")}catch{}
  if(["COMPRAS","FARMACIA"].includes(role))permissions.push("FARMACIA_GESTIONAR");
  if(role==="CENTRAL_ESTERILIZACION")permissions.push("CENTRAL_GESTIONAR");
  return permissions;
}
function hasPermission(perms,permission){return Array.isArray(perms)&&(perms.includes("*")||perms.includes(permission))}
function canMoveCases(perms){return hasPermission(perms,"OPERACION_FLUJO")||hasPermission(perms,"OPERACION_GESTIONAR")}
function permissionDenied(permission){return json({error:"No tiene permiso para esta acción.",permission},403)}
function objectPayload(v){
  if(v&&typeof v==="object"&&!Array.isArray(v))return v;
  if(typeof v==="string"){try{const x=JSON.parse(v);return x&&typeof x==="object"&&!Array.isArray(x)?x:{}}catch{}}
  return {};
}
const DEFAULT_QNOS=["QNO 1","QNO 2","QNO 3"];
const DEFAULT_FLOW={
  "PROGRAMADO":["PREPARACIÓN","QUIRÓFANO"],
  "PREPARACIÓN":["PROGRAMADO","QUIRÓFANO"],
  "QUIRÓFANO":["PREPARACIÓN","RECUPERACIÓN","ALTA","HOSPITALIZACIÓN"],
  "RECUPERACIÓN":["ALTA","HOSPITALIZACIÓN"]
};
const FLOW_STATES=["PROGRAMADO","PREPARACIÓN","QUIRÓFANO","RECUPERACIÓN","ALTA","HOSPITALIZACIÓN"];
const DEFAULT_COMPANION_MESSAGES=[
  {id:"PREPARACION",name:"Ingreso a preparación",trigger:"PREPARACIÓN",text:"Su familiar ingresó a preparación prequirúrgica.",automatic:false,enabled:true,terminal:false},
  {id:"QUIROFANO",name:"Ingreso a quirófano",trigger:"QUIRÓFANO",text:"Su familiar ingresó a quirófano.",automatic:false,enabled:true,terminal:false},
  {id:"RECUPERACION",name:"Ingreso a recuperación",trigger:"RECUPERACIÓN",text:"Su familiar ingresó a recuperación postanestésica.",automatic:true,enabled:true,terminal:false},
  {id:"ALTA",name:"Paciente de alta",trigger:"ALTA",text:"Su familiar se encuentra de alta. Por favor acérquese a Admisiones.",automatic:true,enabled:true,terminal:true},
  {id:"HOSPITALIZACION",name:"Paso a hospitalización",trigger:"HOSPITALIZACIÓN",text:"Su familiar pasó a hospitalización. {{CAMA_FRASE}}",automatic:true,enabled:true,terminal:true}
];
async function readSystemConfig(param,fallback){
  const key=String(param||"").toUpperCase();
  const r=await sql.unsafe("select payload from qx_system_config where param=$1 limit 1",[key]);
  const fill=(value:any)=>key==='IDENTIDAD PROGRAMACION'?withDemoIdentity(value,DATA_MODE):value;
  if(!r.length)return fill(fallback);
  const raw=r[0].payload["VALOR"];
  if(typeof fallback==="string")return String(raw??fallback);
  try{return fill(JSON.parse(String(raw||"")))}catch{return fill(fallback)}
}
async function writeSystemConfig(session,param,value){
  const p=String(param||"").toUpperCase(),serialized=typeof value==="string"?value:JSON.stringify(value),now=nowBog();
  const existing=await sql.unsafe("select payload from qx_system_config where param=$1 limit 1",[p]);
  const payload=Object.assign({},existing[0]?.payload||{},{"PARÁMETRO":p,"VALOR":serialized,"ACTUALIZADO EN":now,"ACTUALIZADO POR":session.user||""});
  await sql.unsafe(`insert into qx_system_config(param,payload,updated_at) values($1,$2::jsonb,now())
    on conflict(param) do update set payload=excluded.payload,updated_at=now()`,[p,JSON.stringify(payload)]);
  await outbox("CONFIGURACION",p,"ACTUALIZAR",payload);
  await audit(session,"ACTUALIZAR CONFIGURACIÓN","CONFIGURACIÓN",p,serialized);
}
async function operationalConfig(){
  let qnos=await readSystemConfig("QNO HABILITADOS",DEFAULT_QNOS);
  let flow=await readSystemConfig("FLUJO QUIRÚRGICO",DEFAULT_FLOW);
  if(!Array.isArray(qnos)||!qnos.length)qnos=DEFAULT_QNOS.slice();
  qnos=[...new Set(qnos.map(x=>String(x||"").trim().toUpperCase()).filter(Boolean))];
  if(!flow||typeof flow!=="object"||Array.isArray(flow))flow=JSON.parse(JSON.stringify(DEFAULT_FLOW));
  return {qnos,flow,states:FLOW_STATES,intraoperativeCard:normalizeIntraoperativeCard(await readSystemConfig("TARJETA INTRAOPERATORIA",{}))};
}
async function companionMessagesConfig(){
  let rows=await readSystemConfig("MENSAJES ACOMPAÑANTE",DEFAULT_COMPANION_MESSAGES);
  if(!Array.isArray(rows))rows=JSON.parse(JSON.stringify(DEFAULT_COMPANION_MESSAGES));
  const seen=new Set();
  rows=rows.map((m,i)=>{
    const id=String(m?.id||("MSG_"+(i+1))).trim().toUpperCase().replace(/[^A-Z0-9_]/g,"_").slice(0,40);
    if(!id||seen.has(id))return null;seen.add(id);
    const trigger=String(m?.trigger||"MANUAL").trim().toUpperCase();
    const terminal=["ALTA","HOSPITALIZACIÓN"].includes(trigger);
    return {
      id,
      name:String(m?.name||id).trim().slice(0,80),
      trigger:["MANUAL",...FLOW_STATES].includes(trigger)?trigger:"MANUAL",
      text:String(m?.text||"").trim().slice(0,300),
      automatic:Boolean(m?.automatic),
      enabled:m?.enabled!==false,
      terminal
    };
  }).filter(Boolean);
  return rows;
}
function renderCompanionMessage(template,payload){
  const cama=String(payload?.["CAMA / UBICACIÓN PROGRAMADA"]||"").trim();
  const camaFrase=cama?("Ubicación asignada: cama "+cama+"."):"Ubicación pendiente de confirmación por el servicio.";
  return String(template||"")
    .replace(/\{\{CAMA_FRASE\}\}/g,camaFrase)
    .replace(/\{\{CAMA\}\}/g,cama)
    .replace(/\s{2,}/g," ")
    .replace(/\s+([.,;:])/g,"$1")
    .trim();
}
const trackingAttempts=new Map(),companionPinFailures=new Map(),companionRefreshes=new Map();
const loginAttempts=new Map();
function requestIp(req,server){
  try{return String(server?.requestIP(req)?.address||"unknown")}catch{return "unknown"}
}
function allowRate(map,key,limit,windowMs){
  const now=Date.now();
  if(map.size>5000){
    for(const [k,v] of map){if(now-v.started>windowMs)map.delete(k)}
    if(map.size>5000){let n=0;for(const k of map.keys()){map.delete(k);if(++n>=1000)break}}
  }
  const hit=map.get(key);
  if(!hit||now-hit.started>windowMs){map.set(key,{started:now,count:1});return true}
  hit.count++;return hit.count<=limit;
}
function trackingRateAllowed(req,server){
  return allowRate(trackingAttempts,requestIp(req,server),20,10*60*1000);
}
function loginRateAllowed(req,server){
  return allowRate(loginAttempts,requestIp(req,server),30,10*60*1000);
}
async function findTrackingByCode(code){
 const main=await institutionDb.unsafe("select payload from qx_cases where tracking_token=$1 limit 1",[String(code||"")]);
 if(main.length)return main[0].payload;
 if(!/^[A-F0-9]{20}$/.test(String(code)))return null;
 for(const site of await siteRows(institutionDb,DB_SCHEMA)){
  if(site.id===PRIMARY_SITE)continue;
  const rows=await institutionDb.unsafe('select payload from '+ident(site.namespace)+'.qx_cases where tracking_token=$1 limit 1',[code]);
  if(rows.length)return rows[0].payload;
 }
 return null;
}
const companionLinkScope='QX acompañante: enlace privado v1';
function companionCard(token:string){
 if(!/^[A-F0-9]{20}$/.test(token))return {pin:'',privateLink:''};
 const pin=String(createHmac('sha256',AUTH_PEPPER_V2).update('QX acompañante PIN v1:'+token).digest().readUIntBE(0,6)%1000000).padStart(6,'0');
 return {pin,privateLink:sealSecret(token,AUTH_PEPPER_V2,companionLinkScope)};
}
function companionCardToken(link:unknown,pin:unknown){
 if(typeof pin!=='string'||!/^\d{6}$/.test(pin)||typeof link!=='string'||link.length>150||!/^[A-Za-z0-9_-]{16}\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]*\.[A-Za-z0-9_-]{22}$/.test(link))return '';
 let token='';try{token=openSecret(link,AUTH_PEPPER_V2,companionLinkScope)}catch{return '';}
 if(!/^[A-F0-9]{20}$/.test(token))return '';
 const expected=String(createHmac('sha256',AUTH_PEPPER_V2).update('QX acompañante PIN v1:'+token).digest().readUIntBE(0,6)%1000000).padStart(6,'0');
 return timingSafeEqual(Buffer.from(pin),Buffer.from(expected))?token:'';
}
async function sendCompanionPush(caseId,payload,message,messageId){
  if(!PUSH_READY)return {sent:0,disabled:true};
  const rows=await sql.unsafe("select id,subscription from companion_push_subscriptions where case_id=$1 and active=true",[String(caseId||"")]);
  let sent=0;
  const notice=JSON.stringify({
    title:"Clínica AMA · Seguimiento quirúrgico",
    body:String(message||"Hay una actualización en el seguimiento quirúrgico."),
    tag:"cx-"+String(caseId||""),
    data:{url:"/?follow=1",caseId:String(caseId||""),messageId:String(messageId||"")}
  });
  for(const row of rows){
    try{
      const sub=objectPayload(row.subscription);
      await webpush.sendNotification(sub,notice,{TTL:3600,urgency:"high"});
      sent++;
      await sql.unsafe("update companion_push_subscriptions set last_seen_at=now() where id=$1",[row.id]);
    }catch(e){
      const status=Number(e?.statusCode||0);
      if(status===404||status===410)await sql.unsafe("update companion_push_subscriptions set active=false where id=$1",[row.id]);
      else console.error("PUSH_SEND_ERROR",String(e?.message||e));
    }
  }
  return {sent};
}
async function setCompanionNotice(session,id,messageId,origin="MANUAL"){
  const hit=await findCase(id);if(!hit)throw new Error("Paciente no encontrado.");
  const cfg=await companionMessagesConfig(),msg=cfg.find(x=>x.id===String(messageId||"").toUpperCase()&&x.enabled&&x.text);
  if(!msg)throw new Error("Mensaje de acompañante no disponible.");
  const text=renderCompanionMessage(msg.text,hit.payload);
  if(!text)throw new Error("El mensaje configurado está vacío.");
  const patch={
    "AVISO ACOMPAÑANTE":text,
    "FECHA/HORA AVISO ACOMPAÑANTE":nowBog(),
    "ORIGEN AVISO ACOMPAÑANTE":String(origin||"MANUAL").toUpperCase(),
    "ID MENSAJE ACOMPAÑANTE":msg.id
  };
  const c=await updateCase(session,id,patch,"AVISO ACOMPAÑANTE");
  await audit(session,"NOTIFICAR ACOMPAÑANTE","ACOMPAÑANTES",id,msg.id+" · "+patch["ORIGEN AVISO ACOMPAÑANTE"]);
  await sendCompanionPush(id,hit.payload,text,msg.id);
  return {...c,aviso:text,avisoFecha:patch["FECHA/HORA AVISO ACOMPAÑANTE"],avisoId:msg.id};
}
async function autoNotifyCompanion(session,id,stateName){
  const state=String(stateName||"").toUpperCase(),cfg=await companionMessagesConfig();
  const msg=cfg.find(x=>x.enabled&&x.text&&x.automatic&&x.trigger===state);
  if(!msg)return null;
  return setCompanionNotice(session,id,msg.id,"AUTOMÁTICO");
}
function profSearchScore(q,row){
  if(!q)return 1;
  const fields=[row["ESPECIALIDAD"],row["PROCEDIMIENTO"],row["TÉRMINOS SIMILARES / SINÓNIMOS"],row["CUPS / GRUPO"]].map(norm);
  const hay=fields.join(" | ");let score=0;
  if(hay.includes(q))score+=100;
  const stop=new Set(["DE","DEL","LA","EL","LOS","LAS","EN","CON","Y","POR","PARA","VIA"]);
  const tokens=q.split(/\s+/).filter(t=>t.length>=3&&!stop.has(t));
  tokens.forEach(t=>{if(hay.includes(t))score+=10});
  if(fields[1]===q)score+=200;
  if(fields[3]&&fields[3].replace(/[. -]/g,'')===q.replace(/[. -]/g,''))score+=300;
  if(fields[2].includes(q))score+=50;
  return score;
}
async function findUserById(id){
  const r=await sql.unsafe("select user_id,payload from qx_users where user_id=$1 limit 1",[String(id||"")]);
  return r[0]||null;
}
async function patchUserRow(userId,payload,db=sql){
  const id=String(payload?.["ID USUARIO"]||userId||""),username=String(payload?.["USUARIO"]||"").trim().toLowerCase();
  if(!id||!username)throw new Error("Usuario inválido.");
  await db.unsafe(`insert into qx_users(user_id,username,payload,updated_at) values($1,$2,$3::jsonb,now())
    on conflict(user_id) do update set username=excluded.username,payload=excluded.payload,updated_at=now()`,[id,username,JSON.stringify(payload)]);
}
const attachmentSchema=`create table if not exists case_attachments(
    id uuid primary key,
    case_id text not null default '',
    upload_context text not null,
    original_name text not null,
    mime_type text not null,
    size_bytes bigint not null,
    sha256 text not null,
    content_base64 text not null,
    metadata jsonb not null,
    uploaded_by text not null,
    created_at timestamptz not null default now()
  )`;
async function bootstrapStandalone(){
  await sql.unsafe(attachmentSchema);
  await sql.unsafe(clinicalFileReviewSchema);
  const superRole={'ID ROL':'SUPERADMIN','NOMBRE':'Superadministrador','ESTADO':'ACTIVO','PERMISOS JSON':'["*"]','SISTEMA':'SI'};
  await sql.unsafe("insert into qx_roles(role_id,payload) values('SUPERADMIN',$1::jsonb) on conflict(role_id) do update set payload=excluded.payload,updated_at=now()",[JSON.stringify(superRole)]);

  for(const role of [...logisticsRoles,specialistRole,administrativeCaseRole,...technicalRoles,...controlRoles,patientSafetyRole])await sql.unsafe('insert into qx_roles(role_id,payload) values($1,$2::jsonb) on conflict(role_id) do nothing',[role['ID ROL'],JSON.stringify(role)]);
  const userCount=await sql.unsafe('select count(*)::int as n from qx_users');
  if(userCount[0].n===0){
    const username=String(Bun.env.BOOTSTRAP_ADMIN_USER||(DATA_MODE==='SIMULATED'?'demo':'')).trim().toLowerCase();
    const name=String(Bun.env.BOOTSTRAP_ADMIN_NAME||(DATA_MODE==='SIMULATED'?'Coordinación de prueba':'')).trim();
    const pin=String(Bun.env.BOOTSTRAP_ADMIN_PIN||Bun.env.DEMO_ADMIN_PIN||'');
    if(!username||!name||!validPin(pin)){
      throw new Error('Database has no users. Set BOOTSTRAP_ADMIN_USER, BOOTSTRAP_ADMIN_NAME and a valid BOOTSTRAP_ADMIN_PIN.');
    }
    const userId='USR-'+randomUUID().replace(/-/g,'').slice(0,12).toUpperCase();
    const user={
      'ID USUARIO':userId,
      'USUARIO':username,
      'NOMBRE':name,
      'ROL':'SUPERADMIN',
      'ESTADO':'ACTIVO',
      'HASH PIN':await hashRailwayPin(pin),
      'SALT PIN':'',
      'ALGORITMO PIN':PIN_ALGORITHM,
      'VERSIÓN SESIÓN':'1',
      'CAMBIO PIN REQUERIDO':'NO',
      'CREADO EN':nowBog(),
      'CREADO POR':'BOOTSTRAP'
    };
    await sql.unsafe("insert into qx_users(user_id,username,payload,updated_at) values($1,$2,$3::jsonb,now())",[userId,username,JSON.stringify(user)]);
  }

  if(DATA_MODE!=='SIMULATED')return;

  const today=safeDate(''),count=await sql.unsafe('select count(*)::int as n from qx_cases');
  if(count[0].n===0){
    for(let i=1;i<=6;i++){
      const stateName=['PROGRAMADO','PREPARACIÓN','QUIRÓFANO','RECUPERACIÓN','ALTA','HOSPITALIZACIÓN'][i-1];
      const p={
        'ID CASO':'DEMO-QX-'+i,
        'FECHA CIRUGÍA':today,
        'HORA PROGRAMADA':String(6+i).padStart(2,'0')+':00',
        'DOCUMENTO':'DEMO-DOC-'+i,
        'PACIENTE':'PACIENTE FICTICIO '+i,
        'TELÉFONO':'',
        'PROCEDIMIENTO':['Artroscopia de hombro','Colecistectomía laparoscópica','Cistoscopia','Histeroscopia','Reparación del manguito rotador','Hernioplastia inguinal'][i-1],
        'ESPECIALIDAD':['ORTOPEDIA','CIRUGÍA GENERAL','UROLOGÍA','GINECOLOGÍA','ORTOPEDIA','CIRUGÍA GENERAL'][i-1],
        'ESPECIALISTA':'ESPECIALISTA DE PRUEBA',
        'SALA / QNO':'QNO '+(1+(i%3)),
        'CAMA / UBICACIÓN PROGRAMADA':i===6?'DEMO-06':'DEMO-'+i,
        'ESTADO ACTUAL':stateName,
        'TIPO DE ATENCIÓN':i===6?'HOSPITALIZADO':'AMBULATORIO',
        'OPERADO':i>=4?'TRUE':'FALSE',
        'DESTINO POSTOP':i>=5?stateName:'',
        'CÓDIGO SEGUIMIENTO':'DEMO-SEG-'+i,
        'TOKEN SEGUIMIENTO':randomBytes(10).toString("hex").toUpperCase(),
        'SOURCE KIND':'SIMULADO',
        'OBSERVACIONES':'Datos ficticios para verificar el flujo.',
        'ÚLTIMA ACTUALIZACIÓN WEB':nowBog()
      };
      await saveCasePayload(p);
    }
  }

  const year=Number(today.slice(0,4)),month=Number(today.slice(5,7)),days=new Date(year,month,0).getDate(),monthLabel=monthName(month),dataset='BASE ANUAL '+year;
  for(let i=1;i<=days;i++){
    const date=today.slice(0,7)+'-'+String(i).padStart(2,'0'),programadas=i%7===0?0:12,ejecutadas=i%7===0?0:8+i%4;
    const payload={Mes:monthLabel,Fecha:date,'Día':i,'Qx disponibles':3,'Meta diaria':10,'Cirugías programadas netas':programadas,'Cirugías ejecutadas':ejecutadas,'Cumple meta diaria':ejecutadas>=10?'Sí':'No','Diferencia vs meta diaria':ejecutadas-10,'Acumulado mensual':i*10};
    await sql.unsafe('insert into qx_reporting_rows(dataset,row_order,payload) values($1,$2,$3::jsonb) on conflict do nothing',[dataset,month*100+i,JSON.stringify(payload)]);
  }
  const monthly={Mes:monthLabel,Meta:days*10,'Programadas netas':days*12,Ejecutadas:days*10,Cumplimiento:'100%','Tasa realización':'83,3%',Brecha:0,Proyección:days*10,Estado:'SIMULADO'};
  await sql.unsafe("insert into qx_reporting_rows(dataset,row_order,payload) values('RESUMEN ANUAL',$1,$2::jsonb) on conflict do nothing",[month,JSON.stringify(monthly)]);
}

function csvCell(v){let s=String(v??"");if(/^[=+@\-\t\r]/.test(s))s="'"+s;return /[",\n]/.test(s)?'"'+s.replace(/"/g,'""')+'"':s}
async function rotateWeakTrackingTokensAtStartup(){
  const rows=await sql.unsafe("select case_id,payload,tracking_token from qx_cases");
  for(const row of rows){
    const current=String(row.tracking_token||row.payload?.["TOKEN SEGUIMIENTO"]||"").trim().toUpperCase();
    if(/^[A-F0-9]{20}$/.test(current))continue;
    const token=await uniqueTrackingToken();
    const p=Object.assign({},row.payload,{"TOKEN SEGUIMIENTO":token,"ÚLTIMA ACTUALIZACIÓN WEB":nowBog()});
    await saveCasePayload(p);
  }
}
await sql.unsafe(logisticsSignatureSchema);
await sql.unsafe(pharmacySchema);
await sql.unsafe(technicalSchema);
await sql.unsafe(patientSafetySchema);
await sql.unsafe(basketSchema);
await sql.unsafe(controlSchema);
await bootstrapStandalone();
async function initSiteNamespace(raw:any,site:any,rooms?:string[]){
 const ns=ident(site.namespace);
 await raw.unsafe('create schema if not exists '+ns);
 await raw.unsafe('set local search_path to '+ns);
 for(const statement of [clinicalSchema,programmingSchema,attachmentSchema,clinicalFileReviewSchema,logisticsSignatureSchema,pharmacySchema,documentManagementSchema,pdfEditorSchema,technicalSchema,controlSchema,patientSafetySchema,basketSchema])await raw.unsafe(statement);
 const adapted=adaptSiteSql(raw,site,DB_SCHEMA,simulationSchema);
 await prepareClinicalCatalogs(adapted);
 await initApplicationSettings(adapted);
 if(rooms)await raw.unsafe("insert into qx_system_config(param,payload) values('QNO HABILITADOS',$1::jsonb)",[JSON.stringify({'PARÁMETRO':'QNO HABILITADOS','VALOR':JSON.stringify(rooms)})]);
}
// Case writes already hold the institution-level qx_sites transaction lock.
async function patientConflict(db:any,p:any){
 return patientProcedureConflict(db,localSite.getStore()?.all||[{namespace:DB_SCHEMA}],p);
}
async function crossConflict(_db:any,item:any){
 const ctx=localSite.getStore();if(!ctx?.raw)return null;
 return crossSiteConflict(ctx.raw,ctx.all,ctx.site,item,mapCase);
}
async function targetRooms(site:any){
 return inSite(institutionDb,site,DB_SCHEMA,simulationSchema,(db)=>localSite.run({db,site},async()=>(await operationalConfig()).qnos));
}
async function siteSelection(account:any,url:URL){
 const all=await siteRows(institutionDb,DB_SCHEMA);
 return {all,site:chooseSite(all,account.payload,url.searchParams.get('site'))};
}
async function validSiteInput(input:any){
 if(!Array.isArray(input)||!input.length||input.length>12||input.some(x=>typeof x!=='string'))return null;
 const allowed=await siteRows(institutionDb,DB_SCHEMA),unique=[...new Set<string>(input)];
 return unique.every(id=>allowed.some(s=>s.id===id))?unique:null;
}
for(const site of await siteRows(institutionDb,DB_SCHEMA))if(site.id!==PRIMARY_SITE)await institutionDb.begin(tx=>initSiteNamespace(tx,site));
// Backfill demographics already on file; never overwrite a registered ficha or duplicate a document.
await institutionDb.unsafe(`insert into qx_program_patient(document,name,phone,sex)
 select distinct on(document) document,payload->>'PACIENTE',coalesce(payload->>'TELÉFONO',''),coalesce(payload->>'SEXO','')
 from qx_cases where document<>'' and coalesce(payload->>'PACIENTE','')<>'' order by document,updated_at desc
 on conflict(document) do nothing`);

await rotateWeakTrackingTokensAtStartup();
const accountAttempts=new Map();
function accountRateAllowed(req,server){return allowRate(accountAttempts,requestIp(req,server),25,10*60000)}
function sameAuthOrigin(req,url){
 const site=req.headers.get('sec-fetch-site');
 if(site && site!=='same-origin' && site!=='none')return false;
 const origin=req.headers.get('origin');
 if(!origin)return site==='same-origin'||!site;
 try{
  const caller=new URL(origin);
  return caller.origin===origin && caller.host===url.host &&
   (caller.protocol==='https:' || (caller.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(caller.hostname)));
 }catch{return false}
}
function sessionWindow(now,issued){
 const deadline=issued+SESSION_ABSOLUTE;
 const expiresAt=Math.min(now+SESSION_TTL,deadline);
 return {expiresAt,maxAge:Math.max(0,Math.floor((expiresAt-now)/1000))};
}
function officialProfileIdentity(u,uid){
 let document='';
 if(u['DOCUMENTO PERFIL CIFRADO'])try{document=normalizeProfessionalDocument(openSecret(u['DOCUMENTO PERFIL CIFRADO'],AUTH_PEPPER_V2,uid+'|PROFILE_DOCUMENT'));}catch{}
 return {name:String(u['NOMBRE']||''),document,documentType:normalizeDocumentType(u['TIPO DOCUMENTO PERFIL']),
  job:u['ROL']==='ESPECIALISTA'?specialistProfileSpecialty(u):String(u['CARGO']||'')};
}
async function ownSignatureGraphic(db,u,uid){
 if(u['FIRMA PERFIL CIFRADA']){
  try{const png=openSecret(u['FIRMA PERFIL CIFRADA'],AUTH_PEPPER_V2,uid+'|PROFILE_SIGNATURE');return validProfileSignature(png)?png:'';}catch{return '';}
 }
 const legacy=await requireLogisticsSignature(db,uid,ident(DB_SCHEMA)+'.qx_logistics_signature');
 return legacy?.png||'';
}
async function resolveProfileSignature(db,uid){
 const [record]=await db.unsafe('select payload from '+ident(DB_SCHEMA)+'.qx_users where user_id=$1',[uid]);
 if(!record||norm(record.payload['ESTADO'])!=='ACTIVO')return null;
 const identity=officialProfileIdentity(record.payload,uid);
 if(!identity.documentType)return null;
 return normalizeLogisticsSignature({...identity,png:await ownSignatureGraphic(db,record.payload,uid)});
}
async function handleAccountSecurity(req,url,session=null){
 const path=url.pathname==='/api/logistics-signature'?'profile-signature':url.pathname.slice('/api/account/'.length);
 if(path==='profile-signature'&&Number(req.headers.get('content-length'))>375000)return json({error:'La firma excede el límite permitido.'},413);
 const b=req.method==='POST'?(await body(req))||{}:{};
 const emailReady=Boolean(Bun.env.QX_RESEND_API_KEY&&Bun.env.QX_AUTH_EMAIL_FROM);
 const fail=(error,status=400)=>({error,status});
 const tokenMessage={ok:true,message:'Si la cuenta tiene un correo verificado, recibirá un código.'};
 const result=await institutionDb.begin(async db=>{
  const rows=session?await db.unsafe("select user_id,payload from qx_users where user_id=$1 for update",[session.uid]):
   await db.unsafe("select user_id,payload from qx_users where username=$1 for update",[String(b.user||'').trim().toLowerCase().slice(0,40)]);
  const row=rows[0],u=row?.payload,uid=row?.user_id;
  if(!u||norm(u['ESTADO'])!=='ACTIVO')return path==='recovery-request'?tokenMessage:fail('No se pudo validar la solicitud.');
  const ver=String(u['VERSIÓN SESIÓN']||'1');
  if(session&&String(session.ver)!==ver)return fail('La sesión cambió. Inicie sesión nuevamente.',401);
  const code=String(b.code||'').trim(),otp=String(b.otp||'').trim();
  const save=async()=>await patchUserRow(uid,u,db);
  const challenge=(value,kind)=>({hash:challengeHash(value,AUTH_PEPPER_V2,uid,kind),exp:Date.now()+15*60000,version:ver});
  const valid=(stored,kind)=>validChallenge(stored,code,AUTH_PEPPER_V2,uid,kind,ver);
  const authorize=async()=>await verifyUserPinPayload(u,String(b.currentPin||''))&&consumeSecond(u,otp,AUTH_PEPPER_V2,uid);
  const ownedProfile=()=>({...officialProfileIdentity(u,uid),user:String(u['USUARIO']||''),role:String(u['ROL']||''),service:'Cirugía',phone:String(u['TELÉFONO DE CONTACTO']||'')});
  if(session&&path==='profile-signature'){
   const identity=officialProfileIdentity(u,uid);
   if(req.method==='GET'){
    const png=await ownSignatureGraphic(db,u,uid);
    return {ok:true,signature:png?{...identity,png}:null};
   }
   if(req.method!=='POST')return fail('Método no permitido.',405);
   if(!validProfileSignature(b.png))return fail('Dibuja una firma válida o sube una imagen PNG.');
   u['FIRMA PERFIL CIFRADA']=sealSecret(b.png,AUTH_PEPPER_V2,uid+'|PROFILE_SIGNATURE');
   u['ACTUALIZADO EN']=nowBog();await save();
   return {ok:true,auditUid:uid,auditAction:'ACTUALIZAR FIRMA PROPIA'};
  }
  if(session&&path==='profile'){
   if(req.method==='GET')return {ok:true,profile:ownedProfile()};
   if(req.method!=='POST')return fail('Método no permitido.',405);
   const name=typeof b.name==='string'?b.name.trim().normalize('NFC'):'';
   const phone=typeof b.phone==='string'?b.phone.trim():'';
   if(!name||name.length>160||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(name))return fail('Digita un nombre válido.');
   if(b.phone!==undefined&&(typeof b.phone!=='string'||(phone&&!/^\+?[0-9 ()-]{5,26}$/.test(phone))))return fail('Digita un teléfono válido.');
   u['NOMBRE']=name;if(b.phone!==undefined)u['TELÉFONO DE CONTACTO']=phone;
   u['ACTUALIZADO EN']=nowBog();await save();
   return {ok:true,profile:ownedProfile(),auditUid:uid,auditAction:'ACTUALIZAR DATOS PROPIOS'};
  }
  if(path==='security'&&session&&req.method==='GET')return {ok:true,mfa:Boolean(u['MFA SECRET']),emailReady,recoveryVerified:Boolean(u['RECOVERY EMAIL']),pendingEmail:String(u['RECOVERY EMAIL DRAFT']||''),verifiedEmail:String(u['RECOVERY EMAIL']||''),backupCount:Array.isArray(u['MFA BACKUP'])?u['MFA BACKUP'].length:0};
  if(req.method!=='POST')return fail('Método no permitido.',405);
  if(!session&&path==='recovery-request'){
   if(!emailReady||!validEmail(String(u['RECOVERY EMAIL']||'')))return tokenMessage;
   if(Number(u['RECOVERY REQUEST']?.issued||0)>Date.now()-60000)return tokenMessage;
   const next=newCode();u['RECOVERY REQUEST']={...challenge(next,'reset'),issued:Date.now()};await save();
   return {...tokenMessage,delivery:{email:u['RECOVERY EMAIL'],purpose:'reset' as const,code:next}};
  }
  if(!session&&path==='recovery-reset'){
   if(!newPasswordAllowed(b.newPin))return fail('La nueva contraseña debe tener de 6 a 64 caracteres sin espacios, con una letra, un número y un símbolo.');
   if(!u['RECOVERY EMAIL']||!valid(u['RECOVERY REQUEST'],'reset'))return fail('Código de recuperación inválido o vencido.');
   if(u['MFA SECRET']&&!otp)return {requiresOtp:true};
   if(!consumeSecond(u,otp,AUTH_PEPPER_V2,uid))return fail('Código de autenticación incorrecto.');
   await rehashPin(u,String(b.newPin));delete u[TEMPORARY_PIN_EXPIRES_FIELD];delete u[TEMPORARY_PIN_USED_FIELD];delete u[FIRST_ACCESS_FIELD];delete u['RECOVERY REQUEST'];delete u['RECOVERY ENROLL'];delete u['MFA ENROLL'];
   u['BLOQUEADO HASTA']='';u['INTENTOS FALLIDOS']='0';u['CAMBIO PIN REQUERIDO']='NO';u['PIN ACTUALIZADO EN']=nowBog();
   u['VERSIÓN SESIÓN']=String(Number(ver)+1);await save();return {ok:true,auditUid:uid,auditAction:'RECUPERAR PIN'};
  }
  if(!session)return fail('Solicitud no autorizada.',401);
  if(path==='email-draft'){
   const email=String(b.email||'').trim().toLowerCase();
   if(!validEmail(email))return fail('Digita un correo válido.');
   if(!await authorize())return fail('Verifica la contraseña y el segundo factor.',401);
   u['RECOVERY EMAIL DRAFT']=email;await save();
   return {ok:true,auditUid:uid,auditAction:'REGISTRAR CORREO POR VERIFICAR'};
  }
  if(path==='email-start'){
   if(!emailReady)return fail('El servicio de correo institucional aún no está configurado.',503);
   const email=String(b.email||'').trim().toLowerCase();
   if(!validEmail(email))return fail('Ingrese un correo válido.');
   if(Number(u['RECOVERY ENROLL']?.issued||0)>Date.now()-60000)return fail('Espera un minuto antes de reenviar el código.',429);
   if(!await authorize())return fail('Verifica la contraseña y el segundo factor.',401);
   const next=newCode();u['RECOVERY ENROLL']={...challenge(next,'verify'),email,issued:Date.now()};await save();
   return {ok:true,delivery:{email,purpose:'verify' as const,code:next}};
  }
  if(path==='email-confirm'){
   const c=u['RECOVERY ENROLL'];
   if(!valid(c,'verify'))return fail('Código de verificación inválido o vencido.');
   u['RECOVERY EMAIL']=c.email;delete u['RECOVERY EMAIL DRAFT'];delete u['RECOVERY ENROLL'];delete u['RECOVERY REQUEST'];await save();
   return {ok:true,auditUid:uid,auditAction:'VERIFICAR CORREO DE RECUPERACIÓN'};
  }
  if(path==='mfa-start'){
   if(u['MFA SECRET'])return fail('El autenticador ya está activo.');
   if(!await authorize())return fail('Contraseña incorrecta.',401);
   const secret=newTotpSecret();
   u['MFA ENROLL']={secret:sealSecret(secret,AUTH_PEPPER_V2,uid),exp:Date.now()+10*60000,version:ver};await save();
   const label=encodeURIComponent('Cirugía Institucional:'+u['USUARIO']);
   return {ok:true,secret,uri:'otpauth://totp/'+label+'?secret='+secret+'&issuer=Cirug%C3%ADa%20Institucional&digits=6&period=30'};
  }
  if(path==='mfa-confirm'){
   const c=u['MFA ENROLL'];if(u['MFA SECRET']||!c||c.version!==ver||c.exp<=Date.now())return fail('Inicie una nueva configuración del autenticador.');
   if(!await verifyUserPinPayload(u,String(b.currentPin||'')))return fail('Contraseña incorrecta.',401);
   const step=totpStep(openSecret(c.secret,AUTH_PEPPER_V2,uid),otp);
   if(step===null)return fail('Código del autenticador incorrecto.');
   const recovery=generateRecoveryCodes(AUTH_PEPPER_V2,uid);u['MFA SECRET']=c.secret;u['MFA LAST']=step;u['MFA BACKUP']=recovery.hashes;
   delete u['MFA ENROLL'];delete u['RECOVERY ENROLL'];delete u['RECOVERY REQUEST'];
   u['VERSIÓN SESIÓN']=String(Number(ver)+1);await save();return {ok:true,recoveryCodes:recovery.codes,auditUid:uid,auditAction:'HABILITAR AUTENTICADOR'};
  }
  if(path==='mfa-disable'){
   if(!u['MFA SECRET'])return fail('El autenticador no está activo.');
   if(!await authorize())return fail('Verifica la contraseña y el segundo factor.',401);
   for(const field of ['MFA SECRET','MFA BACKUP','MFA LAST','MFA ENROLL','RECOVERY ENROLL','RECOVERY REQUEST'])delete u[field];
   u['VERSIÓN SESIÓN']=String(Number(ver)+1);await save();return {ok:true,auditUid:uid,auditAction:'DESHABILITAR AUTENTICADOR'};
  }
  return fail('Acción no disponible.',404);
 });
 const {delivery,status=200,auditUid,auditAction,...payload}=result as any;
 if(delivery){
  const sent=await sendSecurityCode(Bun.env,delivery.email,delivery.purpose,delivery.code);
  if(!sent&&session)return json({error:'No se pudo entregar el correo. Intenta nuevamente.'},503);
 }
 if(auditAction)await audit(session,auditAction,'USUARIOS',auditUid,'Cambio de seguridad');
 return json(payload,status);
}

Bun.serve({port:PORT,async fetch(req,server){try{
 const url=new URL(req.url);
 if(url.pathname.startsWith('/api/') && !['GET','HEAD'].includes(req.method) && !sameAuthOrigin(req,url))
  return json({error:'Origen no autorizado.'},403);
 if(url.pathname==='/api/programming/identity-public'&&req.method==='GET')return json({identity:normalizeProgrammingIdentity(await readSystemConfig('IDENTIDAD PROGRAMACION',identityDefaults))||identityDefaults});if(url.pathname==="/health"){await sql.unsafe('select 1');const count=await sql.unsafe('select count(*)::int as n from qx_pasp_care_catalog');return json(Bun.env.RAILWAY_ENVIRONMENT_ID||DATA_MODE==='PRODUCTION'?{ok:true}:{ok:true,version:'6.0.0-standalone',dataMode:DATA_MODE,schema:DB_SCHEMA,push:false,educationalCards:count[0].n});}if(url.pathname==="/")return html(PAGE);
 if(url.pathname==='/error-notices.js'&&req.method==='GET')return textResponse(await Bun.file(new URL('./public/error-notices.js',import.meta.url)).text(),'application/javascript; charset=utf-8');
 if(['/catalog-excel.js','/device-catalog.js','/owner-dashboard.js','/owner-dashboard.css','/nursing-notes.js','/nursing-notes.css','/surgical-baskets.js','/basket-expense-pdf.js','/geo-personnel-import.js','/patient-safety.js','/patient-safety-program.js','/operational-controls.js','/operational-controls.css','/operational-controls-pdf.js','/technical-tickets.js','/technical-tickets.css','/administrative-cases.js','/demo-seed.js','/pdf-template-editor.js','/admin-railway.js','/admin-railway.css','/cancellation-module.js','/analytics-tabs.js','/document-management.js','/prophylaxis-import.js','/cups-catalog.js','/cups-catalog.css','/operational-search.js','/user-profile-fields.js','/first-access.js','/account-security.js','/pdf-identity.js','/pasp-pdf-template.js','/pasp-pdf.js','/approved-formats.js','/approved-formats.css','/sites.js','/sites.css','/specialist-availability.js','/specialist-availability.css','/postop.js','/postop.css','/settings.js','/report-packages.js','/programming-workspace.js','/programming-chrome.js','/programming-chrome.css','/programming-materials.js','/pharmacy.js','/logistics-signature.js','/logistics-batches.js','/programming-indicators.js','/programming-print.js','/programming-template.js','/order-reader.js'].includes(url.pathname))return textResponse(await Bun.file('./public'+url.pathname).text(),url.pathname.endsWith('.js')?'application/javascript; charset=utf-8':'text/css; charset=utf-8');
 if(url.pathname==='/api/care-guides-public'&&req.method==='GET'){const catalog=await sql.unsafe('select payload from qx_pasp_care_catalog'),dictionary=await sql.unsafe('select payload from qx_pasp_dictionary');return json(searchCare(catalog.map(r=>r.payload),dictionary.map(r=>r.payload),Object.fromEntries(url.searchParams),true));}
 if(url.pathname==='/api/application-settings/public'){const response=await handleApplicationSettings(req,url,{sql,session:null,json});if(response)return response;}
 if(url.pathname.startsWith("/vendor/")&&(req.method==="GET"||req.method==="HEAD"))return await serveReaderAsset(url.pathname,withSecurity);
 if(url.pathname==="/sw.js")return textResponse(SW,"application/javascript; charset=utf-8");
 if(url.pathname==="/manifest.webmanifest")return textResponse(MANIFEST,"application/manifest+json; charset=utf-8");
 if(url.pathname==="/api/push/config")return json({enabled:PUSH_READY,publicKey:PUSH_READY?VAPID_PUBLIC_KEY:""});
 if(url.pathname==="/api/push/subscribe"&&req.method==="POST"){
   if(!PUSH_READY)return json({error:"Las notificaciones push no están configuradas."},503);
   if(!trackingRateAllowed(req,server))return json({error:"Demasiados intentos. Intente nuevamente más tarde."},429);
   const b=await body(req),code=String(b.code||"").toUpperCase().replace(/[^A-F0-9]/g,"").slice(0,20),subscription=b.subscription;
   if(!/^[A-F0-9]{20}$/.test(code))return json({error:"Código de seguimiento inválido o no disponible."},404);
   if(!subscription||typeof subscription!=="object"||!String(subscription.endpoint||"").startsWith("https://"))return json({error:"Suscripción push inválida."},400);
   const payload=await findTrackingByCode(code);if(!payload)return json({error:"Código de seguimiento inválido o no disponible."},404);
   const c=mapCase(payload),terminal=["ALTA","HOSPITALIZACIÓN","CANCELADO"].includes(c.estado)||["ALTA","HOSPITALIZACIÓN"].includes(String(c.destino||"").toUpperCase());
   if(terminal)return json({error:"El seguimiento ya finalizó."},409);
   await sql.unsafe(`insert into companion_push_subscriptions(case_id,endpoint,subscription,active,last_seen_at)
     values($1,$2,$3::jsonb,true,now())
     on conflict(endpoint) do update set case_id=excluded.case_id,subscription=excluded.subscription,active=true,last_seen_at=now()`,
     [c.id,String(subscription.endpoint),JSON.stringify(subscription)]);
   return json({ok:true});
 }
 if(url.pathname==="/api/tracking"){
   if(!['GET','POST'].includes(req.method))return json({error:'Método no permitido.'},405);
   const secured=req.method==='POST';
   if(secured&&!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
   if(secured&&Number(req.headers.get('content-length'))>1024)return json({error:'Solicitud no válida.'},413);
   if(!secured&&!trackingRateAllowed(req,server))return json({error:'Demasiados intentos. Intente nuevamente más tarde.'},429);
   const input=secured?await body(req):null;
   const peer=requestIp(req,server),linkKey=typeof input?.link==='string'&&input.link.length<=150?'link:'+sha(input.link):'missing',peerKey='peer:'+peer;
   const locked=(key:string,limit:number)=>{const hit=companionPinFailures.get(key);return hit&&Date.now()-hit.started<10*60*1000&&hit.count>=limit;};
   if(secured&&(locked(linkKey,8)||locked(peerKey,25)))return json({error:'Demasiados intentos. Intente nuevamente más tarde.'},429);
   const code=secured?companionCardToken(input?.link,input?.pin):String(url.searchParams.get("code")||"").trim().toUpperCase();
   if(!/^[A-F0-9]{20}$/.test(code)){
    if(secured){allowRate(companionPinFailures,linkKey,8,10*60*1000);allowRate(companionPinFailures,peerKey,25,10*60*1000);}
    await authDelay();return json({error:"Código de seguimiento inválido o no disponible."},404);
   }
   if(secured&&!allowRate(companionRefreshes,peer+':'+sha(code),100,10*60*1000))return json({error:'Demasiadas actualizaciones. Espera un momento.'},429);
   const payload=await findTrackingByCode(code);
   if(!payload||(secured&&String(payload["FECHA CIRUGÍA"]||"")!==nowBog().slice(0,10))){await authDelay();return json({error:"Código de seguimiento inválido o no disponible."},404)}
   const c=mapCase(payload),terminal=["ALTA","HOSPITALIZACIÓN"].includes(c.estado)||["ALTA","HOSPITALIZACIÓN"].includes(String(c.destino||"").toUpperCase());
   if(c.estado==="PENDIENTE PROGRAMACIÓN")return json({ok:true,estadoPublico:"",actualizado:c.actualizado,active:false,terminal:false,aviso:"",avisoFecha:""});
   return json({ok:true,estadoPublico:terminal?"":publicState(c.estado,c.destino),actualizado:c.avisoFecha||c.actualizado,active:!terminal&&trackingActiveState(c.estado),terminal,aviso:c.aviso||"",avisoFecha:c.avisoFecha||""});
 }
 if(url.pathname==='/api/account/first-access'&&req.method==='POST'){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  if(!accountRateAllowed(req,server))return json({error:'Espera antes de volver a intentar.'},429);
  const b=(await body(req))||{},user=String(b.user||'').trim().toLowerCase().slice(0,40);
  if(!newPasswordAllowed(b.newPin)||b.temporary===b.newPin)return json({error:'Elige una contraseña diferente de 6 a 64 caracteres sin espacios, con una letra, un número y un símbolo.'},400);
  const activated=await institutionDb.begin(async db=>{
   const hit=(await db.unsafe("select user_id,payload from qx_users where username=$1 for update",[user]))[0];
   if(!hit)return false;
   const u={...hit.payload},version=String(u['VERSIÓN SESIÓN']||'1');
   if(norm(u['ESTADO'])!=='ACTIVO'||!canIssueFirstAccess(u['USUARIO'],u['ROL'])||u['MFA SECRET']||!verifyFirstAccess(u[FIRST_ACCESS_FIELD],{temporary:b.temporary,activation:b.activation,uid:hit.user_id,version,pepper:AUTH_PEPPER_V2}))return false;
   await rehashPin(u,String(b.newPin));
   delete u[FIRST_ACCESS_FIELD];
   u['VERSIÓN SESIÓN']=String(Number(version)+1);u['CAMBIO PIN REQUERIDO']='NO';u['PIN ACTUALIZADO EN']=nowBog();
   u['INTENTOS FALLIDOS']='0';u['BLOQUEADO HASTA']='';u['ACTUALIZADO EN']=nowBog();
   await patchUserRow(hit.user_id,u,db);return hit.user_id;
  });
  if(!activated){await authDelay();return json({error:'Credenciales de activación inválidas o vencidas.'},400)}
  await audit({user,role:'ACTIVACIÓN'},'PRIMER INGRESO ACTIVADO','USUARIOS',activated,'Alta de credencial propia');
  return json({ok:true});
 }
 if(url.pathname==="/api/login"&&req.method==="POST"){
   if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
   if(!loginRateAllowed(req,server)){await authDelay();return json({error:"Usuario o contraseña incorrectos."},429)}
   const b=(await body(req))||{},u=String(b.user||"").trim().toLowerCase().slice(0,40),pin=String(b.pin||""),otp=String(b.otp||"").trim();
   const login=await institutionDb.begin(async db=>{
    const r=await db.unsafe("select user_id,payload from qx_users where username=$1 for update",[u]);
    if(!r.length){await verifyUserPinPayload({"ALGORITMO PIN":PIN_ALGORITHM,"HASH PIN":dummyPinHash},pin);return null}
    let x=objectPayload(r[0].payload);
    const blocked=parseBlockedUntil(x["BLOQUEADO HASTA"])>Date.now(),active=norm(x["ESTADO"])==="ACTIVO";
    const spent=x[TEMPORARY_PIN_USED_FIELD]===true;
    const ok=!blocked&&active&&!spent&&!x[FIRST_ACCESS_FIELD]&&temporaryPinUsable(x[TEMPORARY_PIN_EXPIRES_FIELD])&&await verifyUserPinPayload(x,pin);
    if(!ok){if(active&&!blocked&&!spent)await registerLoginFailurePayload(x,db);return null}
    if(x['MFA SECRET']&&!otp)return {requiresOtp:true};
    if(!consumeSecond(x,otp,AUTH_PEPPER_V2,r[0].user_id)){await registerLoginFailurePayload(x,db);return null}
    if(x['ALGORITMO PIN']!==PIN_ALGORITHM)await rehashPin(x,pin);
    if(x[TEMPORARY_PIN_USED_FIELD]===false)x[TEMPORARY_PIN_USED_FIELD]=true;
    return {account:await clearLoginFailuresPayload(x,db)};
   });
   if(!login){await authDelay();return json({error:"Credenciales o código incorrectos."},401)}
   if(login.requiresOtp)return json({requiresOtp:true});
   const x=login.account;
   const p={issued:Date.now(),uid:x["ID USUARIO"],user:x["USUARIO"],name:x["NOMBRE"],role:x["ROL"],ver:String(x["VERSIÓN SESIÓN"]||"1"),exp:Math.min(Date.now()+SESSION_TTL,x[TEMPORARY_PIN_EXPIRES_FIELD]||Infinity)};
   const t=sign(p),permissions=await getRolePermissions(p.role);
   await audit(p,'INICIO DE SESIÓN','ACCESO','','');
   return json({ok:true,user:p.user,name:p.name,role:p.role,permissions,mustChangePin:norm(x["CAMBIO PIN REQUERIDO"])==="SI",token:sha(t)},200,{"set-cookie":"qx_session="+encodeURIComponent(t)+"; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age="+Math.max(0,Math.floor((p.exp-Date.now())/1000))});
 }
 if(url.pathname==='/api/account/recovery-request'||url.pathname==='/api/account/recovery-reset'){
   if(req.method!=='POST'||!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
   if(!accountRateAllowed(req,server))return json({error:'Espera antes de volver a intentar.'},429);
   return await handleAccountSecurity(req,url);
 }
 if(url.pathname==="/api/logout"&&req.method==="POST"){
   const current=sess(req);
   if(current)await institutionDb.begin(async db=>{
    const hits=await db.unsafe("select user_id,payload from qx_users where user_id=$1 for update",[current.uid]);
    const hit=hits[0];if(!hit||String(hit.payload["VERSIÓN SESIÓN"]||"1")!==String(current.ver||"1"))return;
    const u={...hit.payload,"VERSIÓN SESIÓN":String(Number(current.ver||1)+1),"ACTUALIZADO EN":nowBog()};
    await patchUserRow(hit.user_id,u,db);
   });
   return json({ok:true},200,{"set-cookie":"qx_session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0"});
 }
 const s=sess(req);if(!s)return json({error:"Sesión no autorizada o vencida."},401);const account=await findUserById(s.uid);if(!account||norm(account.payload['ESTADO'])!=='ACTIVO'||String(account.payload['VERSIÓN SESIÓN']||'1')!==String(s.ver||'1'))return json({error:'La sesión cambió. Inicie sesión nuevamente.'},401);
 const permissions=await getRolePermissions(account.payload['ROL']);s.role=account.payload['ROL'];const mustChangePin=norm(account.payload['CAMBIO PIN REQUERIDO'])==='SI';
 if(url.pathname==='/api/me')return json({valid:true,user:s.user,name:account.payload['NOMBRE']||s.name,role:s.role,permissions,mustChangePin,token:sha(cookies(req).qx_session)});
 if(mustChangePin&&url.pathname!=='/api/change-pin')return json({error:'Debe cambiar la contraseña temporal antes de continuar.'},403);
 if(url.pathname==='/api/support/error-guide'){
  if(req.method!=='GET')return json({error:'Método no permitido.'},405);
  const entries=getErrorGuide(s.role,permissions);
  return entries?json({entries}):json({error:'La consulta del manual no está autorizada.'},403);
 }
 if(url.pathname==='/api/session/renew'){
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
  if(!Number.isFinite(s.exp)||s.exp<=Date.now())return json({error:'Tu sesión venció. Vuelve a ingresar.'},401);
  if(s.exp-Date.now()>SESSION_RENEW_BEFORE)return json({ok:true,renewed:false,expiresAt:s.exp});
  // Legacy cookies retain their original expiration but cannot renew indefinitely.
  if(!Number.isSafeInteger(s.issued))return json({ok:true,renewed:false,expiresAt:s.exp});
  const {expiresAt,maxAge}=sessionWindow(Date.now(),s.issued);
  if(!maxAge)return json({error:'Vuelve a iniciar sesión.'},401);
  const renewed=sign({issued:s.issued,uid:s.uid,user:account.payload['USUARIO']||s.user,name:account.payload['NOMBRE']||s.name,role:s.role,ver:String(s.ver||'1'),exp:expiresAt});
  return json({ok:true,renewed:true,expiresAt},200,{'set-cookie':'qx_session='+encodeURIComponent(renewed)+'; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age='+maxAge});
 }
 if(url.pathname.startsWith('/api/admin/owner/')){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return await ownerDashboard(req,url,{
   s,db:institutionDb,root:DB_SCHEMA,json,mode:DATA_MODE,
   identity:async()=>normalizeProgrammingIdentity(await readSystemConfig('IDENTIDAD PROGRAMACION',identityDefaults))||identityDefaults
  });
 }
 if(url.pathname==='/api/admin/railway-access'){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return handleRailwayAdminAccess(req,s.role,Bun.env,json);
 }
 if(url.pathname.startsWith('/api/account/')||url.pathname==='/api/logistics-signature'){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  if(req.method!=='GET'&&!accountRateAllowed(req,server))return json({error:'Espera antes de volver a intentar.'},429);
  return await handleAccountSecurity(req,url,s);
 }
 if(url.pathname==='/api/programming/cups'){if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);return await handleCups(req,url,{db:institutionDb,s,permissions,hasPermission,json,permissionDenied,audit});}
 if(url.pathname==='/api/simulation/synthetic-documents'){
  if(DATA_MODE!=='SIMULATED'||DB_SCHEMA!=='qx_simulation')return json({error:'Ruta no disponible.'},404);
  if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
  if(!['GET','POST'].includes(req.method))return json({error:'Método no permitido.'},405);
  return demoDocumentStatus(req,{sql:institutionDb,s,json,audit,
   encode:(id,doc)=>sealSecret(doc,AUTH_PEPPER_V2,id+'|PROFILE_DOCUMENT'),
   decode:(id,doc)=>openSecret(doc,AUTH_PEPPER_V2,id+'|PROFILE_DOCUMENT')});
 }
 if(url.pathname==='/api/simulation/seed-multi-room'){
  if(DATA_MODE!=='SIMULATED'||DB_SCHEMA!=='qx_simulation')return json({error:'Ruta no disponible.'},404);
  if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
  if(req.method!=='POST')return json({error:'Método no permitido.'},405);
  if(req.headers.get('content-length')&&Number(req.headers.get('content-length'))>32)return json({error:'Solicitud no válida.'},413);
  if(String(Bun.env.QX_RESEND_API_KEY||'').trim()||String(Bun.env.RESEND_API_KEY||'').trim())return json({error:'Deshabilita el envío de correo en el entorno de prueba antes de cargar el simulacro.'},409);
  return await seedQxDemo(req,{sql:institutionDb,s,json,call:(r:Request)=>server.fetch(r)});
 }
 if(url.pathname==='/api/sites'||url.pathname==='/api/sites/rooms')return await siteAdmin(req,url,{db:institutionDb,root:DB_SCHEMA,account,s,body,json,audit,initialize:initSiteNamespace,rooms:targetRooms});
 const institutionOnly=/^\/api\/(?:users(?:\/|$)|roles(?:-admin|\/|$)|change-pin$|programming\/identity$|logistics-signature$)/.test(url.pathname);
 if(institutionOnly)return await dispatch();
 const {site,all}=await siteSelection(account,url);
 if(!site)return json({error:'No tiene acceso a la sede solicitada.'},403);
 const write=req.method==='POST'&&(/^\/api\/(?:administrative-cases$|patient(?:\/|$)|case\/|programming\/|specialists\/|pharmacy\/|technical\/|baskets\/|patient-safety\/|operational-controls\/|nursing-note-templates$|prophylaxis-rules$|documents(?:\/status)?$|attachment$)/.test(url.pathname));
 const traceDownload=req.method==='GET'&&s.role==='ESPECIALISTA'&&url.pathname==='/api/specialists/case-attachment';
 if(site.id===PRIMARY_SITE&&!write&&!traceDownload)return await localSite.run({db:institutionDb,site,all},dispatch);
 return await inSite(institutionDb,site,DB_SCHEMA,simulationSchema,async(db,raw)=>{
  if(write||traceDownload)await raw.unsafe('lock table '+ident(DB_SCHEMA)+'.qx_sites in share row exclusive mode');
  return localSite.run({db,raw,site,all},dispatch);
 });
 async function dispatch(){
 if(url.pathname==='/api/nursing-note-templates'){
  if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
  return handleNursingNoteTemplates(req,{sql,s,permissions,hasPermission,json,body,audit,norm});
 }
 if(url.pathname==='/api/administrative-cases'){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return handleAdministrativeCases(req,url,{sql,s,permissions,hasPermission,json,permissionDenied,audit,body,mapCase,saveCasePayload,outbox,nowBog,patientConflict});
 }
 if(url.pathname==='/api/pdf-templates'){if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);return handlePdfEditor(req,url,{sql,s,json,audit});}
 async function selectedChief(input:any){
  if(!Object.hasOwn(input,'jefeUsuarioId'))return String(input.jefeTurno||'').trim();
  if(typeof input.jefeUsuarioId!=='string'||!/^USR-[A-Z0-9-]{1,80}$/i.test(input.jefeUsuarioId))return '';
  return (await listTurnChiefs(sql,input.jefeUsuarioId,DB_SCHEMA))[0]?.name||'';
 }
 if(url.pathname==='/api/turn-chief-options'&&req.method==='GET'){
  if(!canMoveCases(permissions))return permissionDenied('OPERACION_FLUJO');
  return json({rows:await listTurnChiefs(sql,undefined,DB_SCHEMA)});
 }
 if(url.pathname==='/api/cancellations/summary')return await handleCancellationModule(req,url,{sql,permissions,hasPermission,permissionDenied,json,today:safeDate(''),site:activeSite()});
 if(url.pathname==='/api/documents'||url.pathname==='/api/documents/download'||url.pathname==='/api/documents/status'){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return await handleDocumentManagement(req,url,{sql,s,site:activeSite(),permissions,hasPermission,json,withSecurity,audit});
 }
 if(url.pathname==="/api/attachment"&&req.method==="POST"){
   const perms=permissions;
   const fd=await req.formData(),f=fd.get("file");
   if(!(f instanceof File))return json({error:"No se recibió un archivo válido."},400);
   const caseId=String(fd.get("caseId")||"").trim(),context=String(fd.get("context")||"GENERAL").trim().toUpperCase().slice(0,80);
   if(context==="BULK_IMPORT")return json({error:"La carga masiva ya no está disponible. Programe cada caso en la agenda."},410);
   const canPatient=(context==="PATIENT_NEW"||context==="PATIENT_UPDATE"||context==="GENERAL")&&(hasPermission(perms,"PROGRAMACION_EDITAR")||hasPermission(perms,"OPERACION_GESTIONAR"));
   const canLogistics=context==="LOGISTICS_SUPPORT"&&hasPermission(perms,"PROGRAMACION_EDITAR");
   if(canLogistics&&(!caseId||!sameAuthOrigin(req,url)))return json({error:'Selecciona el caso e inicia sesión desde la aplicación.'},403);
   const canPostop=context.startsWith("PASP")&&hasPermission(perms,"CUIDADOS_POSTOP");
   const canAdminDocument=['PATIENT_NEW','PATIENT_UPDATE'].includes(context)&&hasPermission(perms,'CASOS_ADMIN_VER')&&hasPermission(perms,'CASOS_ADMIN_SOPORTES');

   if(!(canPatient||canPostop||canAdminDocument||canLogistics))return permissionDenied("PROGRAMACION_EDITAR");
   if(!canPatient&&canAdminDocument&&!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
   if(!canPatient&&canAdminDocument&&!caseId)return json({error:'Selecciona un caso.'},400);
   if(caseId){const exists=await findCase(caseId);if(!exists)return json({error:"El caso indicado no existe."},404);
    if(!canPatient&&canAdminDocument&&mapCase(exists.payload).estado==='CANCELADO')return json({error:'Este caso está cancelado.'},409);
   }
   const max=10*1024*1024;if(f.size>max)return json({error:"El archivo supera el límite de 10 MB."},413);
   const ext=String(f.name||"").toLowerCase().split(".").pop()||"";
   const allowedExt=new Set(["pdf","jpg","jpeg","png","webp","csv","xls","xlsx","doc","docx","txt","json"]);
   const allowedMime=new Set(["application/pdf","image/jpeg","image/png","image/webp","text/csv","text/plain","application/json","application/vnd.ms-excel","application/vnd.openxmlformats-officedocument.spreadsheetml.sheet","application/msword","application/vnd.openxmlformats-officedocument.wordprocessingml.document","application/octet-stream"]);
   const mime=String(f.type||"application/octet-stream").toLowerCase();
   if(!allowedExt.has(ext)||!allowedMime.has(mime))return json({error:"Tipo de archivo no permitido."},415);
   const quota=await sql.unsafe("select coalesce(sum(size_bytes),0)::bigint as bytes,count(*)::int as n from case_attachments where uploaded_by=$1 and created_at>=date_trunc('day',now())",[s.user||""]);
   const used=Number(quota[0]?.bytes||0),count=Number(quota[0]?.n||0);
   if(count>=100||used+f.size>50*1024*1024)return json({error:"Se alcanzó la cuota diaria de carga de archivos."},429);
   let metadata:any={};try{const parsed=JSON.parse(String(fd.get("metadata")||"{}"));if(parsed&&typeof parsed==="object"&&!Array.isArray(parsed))metadata=parsed}catch{}
   delete metadata.displayName;
   if(context==="PATIENT_NEW"||context==="PATIENT_UPDATE"){
    const label=fd.get("displayName");
    if(label!==null&&(typeof label!=="string"||label.length>100||/[\p{Cc}\p{Cf}]/u.test(label)))return json({error:"Escribe un nombre de documento válido (máximo 100 caracteres)."},400);
    if(typeof label==="string"&&label.trim())metadata.displayName=label.trim().normalize("NFC");
   }
   const buf=Buffer.from(await f.arrayBuffer());
   if(canLogistics){
    const category=String(fd.get("category")||"");
    if(!["CENTRAL","COMPRAS","MATERIALES","INSUMOS","MEDICAMENTOS"].includes(category))return json({error:'Selecciona el destino exacto del soporte.'},400);
    const valid=(mime==="application/pdf"&&ext==="pdf"&&buf.toString("ascii",0,5)==="%PDF-"&&/%%EOF\s*$/.test(buf.subarray(-1024).toString("latin1")))||
     (mime==="image/png"&&ext==="png"&&buf.subarray(0,8).equals(Buffer.from([137,80,78,71,13,10,26,10])))||
     (mime==="image/jpeg"&&["jpg","jpeg"].includes(ext)&&buf.length>4&&buf[0]===255&&buf[1]===216&&buf[2]===255)||
     (mime==="image/webp"&&ext==="webp"&&buf.toString("ascii",0,4)==="RIFF"&&buf.toString("ascii",8,12)==="WEBP");
    if(!valid)return json({error:'Carga un PDF o imagen válido para el soporte logístico.'},415);
    const [n]=await sql.unsafe("select count(*)::int n from case_attachments where case_id=$1 and upload_context='LOGISTICS_SUPPORT' and metadata->>'category'=$2",[caseId,category]);
    if(n?.n>=10)return json({error:'Máximo diez soportes por destino en este caso.'},400);
    metadata={category};
   }
   const digest=createHash("sha256").update(buf).digest("hex"),id=randomUUID();
   await sql.unsafe("insert into case_attachments(id,case_id,upload_context,original_name,mime_type,size_bytes,sha256,content_base64,metadata,uploaded_by) values($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10)",[id,caseId,context,String(f.name||"archivo").slice(0,255),mime,f.size,digest,encodeFile(id,buf,caseId),JSON.stringify(metadata||{}),s.user||""]);
   await audit(s,"CARGA ARCHIVO","ARCHIVOS",caseId,String(f.name||"archivo")+" · "+f.size+" bytes");
   return json({ok:true,id,caseId,context,name:f.name,...(metadata.displayName?{displayName:metadata.displayName}:{}),type:mime,size:f.size,sha256:digest});
 }

 if(url.pathname==='/api/programming/transfer'&&req.method==='POST'){
  if(!hasPermission(permissions,'PROGRAMACION_EDITAR'))return permissionDenied('PROGRAMACION_EDITAR');
  const ctx=localSite.getStore();return await transferCase(req,url,{...ctx,root:DB_SCHEMA,account,s,json,body,mapCase,nowBog,notifyLogisticsChange,duplicate:patientConflict});
 }
 if(url.pathname.startsWith('/api/specialists/')){
  if(url.pathname==='/api/specialists/case-review'&&req.method==='POST'&&!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  if(s.role==='ESPECIALISTA'&&!permissions.includes('ESPECIALISTA_POSTULAR'))return permissionDenied('ESPECIALISTA_POSTULAR');
  return await handleSpecialistAvailability(req,url,{sql,s,account,permissions,hasPermission,json,body,audit,operationalConfig,mapCase,nowBog,withSecurity,userTable:ident(DB_SCHEMA)+'.qx_users',across:crossConflict,otherBusy:(prefix,name)=>{const ctx=localSite.getStore();return crossSiteSpecialistBusy(ctx.raw||institutionDb,ctx.all,ctx.site,prefix,name,mapCase)}});
 }
 if(url.pathname.startsWith('/api/baskets/')){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return handleSurgicalBaskets(req,url,{sql,s,permissions,hasPermission,json,body,audit,mapCase,site:activeSite()});
 }
 if(url.pathname.startsWith('/api/patient-safety/')){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return await handlePatientSafety(req,url,{sql,s,site:activeSite(),permissions,hasPermission,json,body,audit});
 }
 if(url.pathname.startsWith('/api/operational-controls/')){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  const site=activeSite();
  const chiefs=async()=>{const prefix=ident(DB_SCHEMA)+'.';
   const active=await listTurnChiefs(sql,undefined,DB_SCHEMA);
   if(!active.length)return [];
   const users=await sql.unsafe('select user_id,payload from '+prefix+'qx_users where user_id=any($1::text[])',[active.map(x=>x.id)]);
   return active.filter(c=>users.some(u=>u.user_id===c.id&&allowedSites([site],u.payload).length));
  };
  const users=async()=>{
   const rows=await sql.unsafe(`select u.user_id as id,u.payload->>'NOMBRE' as name,u.payload->>'ROL' as role,
    u.payload->'SEDES AUTORIZADAS' as sites from ${ident(DB_SCHEMA)}.qx_users u join ${ident(DB_SCHEMA)}.qx_roles r
    on upper(r.role_id)=upper(u.payload->>'ROL')
    where upper(u.payload->>'ESTADO')='ACTIVO' and upper(coalesce(r.payload->>'ESTADO','ACTIVO'))='ACTIVO'
    order by lower(u.payload->>'NOMBRE'),u.user_id`);
   return rows.filter(u=>u.name&&allowedSites([site],{ROL:u.role,'SEDES AUTORIZADAS':u.sites}).length)
    .map(({id,name,role})=>({id,name,role}));
  };
  return await handleOperationalControls(req,url,{sql,s,json,permissions,hasPermission,operationalConfig,site,account,chiefs,users,audit});
 }
 if(s.role==='ESPECIALISTA'&&url.pathname!=='/api/change-pin'&&!(req.method==='GET'&&url.pathname==='/api/programming/identity'))return permissionDenied('ESPECIALISTA_POSTULAR');
 if(url.pathname==='/api/indicator-print'){
  const canRead=["INDICADORES_VER","CUIDADOS_POSTOP","COORDINACION_VER"].some(p=>hasPermission(permissions,p));
  if(!canRead)return permissionDenied("INDICADORES_VER");
  if(req.method==='GET'){
   const f=await readSystemConfig("FORMATO PROGRAMA QUIRURGICO",programDefaults);
   return json({format:{...Object.fromEntries(["institution","paper","color","indicatorsCode","indicatorsVersion","indicatorsPublishedDate"].map(k=>[k,f[k]??""])),site:activeSite()?.name||""}});
  }
  if(req.method==='POST'){
   if(!hasPermission(permissions,"DESCARGAS"))return permissionDenied("DESCARGAS");
   const origin=req.headers.get('origin');if(origin){let host="";try{host=new URL(origin).host}catch{}if(host!==url.host)return permissionDenied("DESCARGAS");}
   const b=await body(req),month=typeof b?.ref==='string'?b.ref:"";
   if(!isProgramDay(month+"-01"))return json({error:"Mes inválido."},400);
   await audit(s,"IMPRIMIR TABLERO","INDICADORES","",month);return json({ok:true});
  }
  return json({error:"Método no permitido."},405);
 }
 if(url.pathname==='/api/pharmacy/document-format'&&req.method==='GET'){
  if(!['FARMACIA','COMPRAS','CENTRAL_ESTERILIZACION'].includes(s.role)&&!hasPermission(permissions,'PROGRAMACION_EDITAR'))return permissionDenied('PROGRAMACION_EDITAR');
  const f=await readSystemConfig('FORMATO PROGRAMA QUIRURGICO',programDefaults);
  return json({format:{institution:f.institution,materialsPublishedDate:f.materialsPublishedDate||''}});
 }
 if(url.pathname.startsWith('/api/technical/')){
  if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
  return handleTechnicalTickets(req,url,{sql,s,permissions,hasPermission,json,operationalConfig,site:activeSite(),reporterName:account.payload['NOMBRE']});
 }
 if(url.pathname.startsWith('/api/pharmacy/'))return await handlePharmacy(req,url,{sql,s,permissions,hasPermission,json,body,audit,signatureResolver:resolveProfileSignature});
 if(url.pathname.startsWith('/api/programming/'))return await handleProgrammingWorkspace(req,url,{sql,s,permissions,hasPermission,permissionDenied,json,body,readSystemConfig,writeSystemConfig,operationalConfig,mapCase,outbox,audit,nowBog,randomUUID,notifyLogisticsChange,registrySql:localSite.getStore()?.raw||institutionDb,registryTable:ident(DB_SCHEMA)+'.qx_program_patient',userTable:ident(DB_SCHEMA)+'.qx_users',site:activeSite(),across:crossConflict,duplicate:patientConflict});
 if(url.pathname==='/api/pasp/operated-cases'&&req.method==='GET'){if(!hasPermission(permissions,'CUIDADOS_POSTOP')&&!hasPermission(permissions,'PASP_LLAMADAS_REGISTRAR'))return permissionDenied('CUIDADOS_POSTOP');const rows=(await casesFor(url.searchParams.get('date')||'')).filter(p=>p.operado);return json({ok:true,rows,sourceKind:paspOrigin});}
 if(url.pathname==='/api/prophylaxis-rules'){if(!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);const response=await handleProphylaxisConfiguration(req,url,{sql,session:s,json});if(response)return response;}
 if(['/api/application-settings','/api/indicator-definitions'].includes(url.pathname)){const response=await handleApplicationSettings(req,url,{sql,session:s,json});if(response)return response;}

 if(url.pathname.startsWith('/api/pasp/')){const response=await handlePasp(req,url,{sql,session:s,site:activeSite(),permissions,json,audit,outbox,findCase,mapCase,listOperatedCases:async()=>{const rows=await sql.unsafe('select payload from qx_cases order by surgery_date,surgery_time,case_id');return rows.map(r=>mapCase(r.payload)).filter(c=>c.operado)},readSystemConfig,writeSystemConfig,readApplicationSettings:()=>readApplicationSettings(sql)});if(response)return response;}
 if(url.pathname==='/api/care-guides'&&req.method==='GET'){if(!hasPermission(permissions,'CUIDADOS_POSTOP'))return permissionDenied('CUIDADOS_POSTOP');const catalog=await sql.unsafe('select payload from qx_pasp_care_catalog'),dictionary=await sql.unsafe('select payload from qx_pasp_dictionary');return json(searchCare(catalog.map(r=>r.payload),dictionary.map(r=>r.payload),Object.fromEntries(url.searchParams),false));}
 if(['/api/mci','/api/kpi','/api/download','/api/reinterventions'].includes(url.pathname)&&req.method==='GET'){
   const date=safeDate(url.searchParams.get('date')),isDownload=url.pathname==='/api/download',reportRange=isDownload?resolveReportRange(url.searchParams,date):null;
   const monthStart=date.slice(0,7)+'-01',baseFrom=reportRange?.from||date,lookback=new Date(Date.parse(baseFrom+'T12:00:00Z')-30*86400000).toISOString().slice(0,10),end=reportRange?.to||new Date(Date.UTC(Number(date.slice(0,4)),Number(date.slice(5,7)),0,12)).toISOString().slice(0,10);
   const caseRows=await sql.unsafe('select payload from qx_cases where surgery_date>=$1 and surgery_date<=$2 order by surgery_date,surgery_time',[reportRange?lookback:(lookback<monthStart?lookback:monthStart),end]);
   const reporting=await sql.unsafe('select dataset,payload from qx_reporting_rows where dataset=$1 or (dataset like $2 and dataset>=$3 and dataset<=$4) order by dataset,row_order',['RESUMEN ANUAL','BASE ANUAL %','BASE ANUAL '+baseFrom.slice(0,4),'BASE ANUAL '+end.slice(0,4)]);
   const settings=isDownload?await readApplicationSettings(sql):null;
   const mappedCases=caseRows.map(r=>({...mapCase(r.payload),enfermeroJefeCirugia:String(r.payload['ENFERMERO JEFE CIRUGÍA']||'')}));
   const nursingAudit=(url.pathname==='/api/kpi'||(isDownload&&['KPI_ENFERMERIA','KPI_PRODUCTIVIDAD','KPI_COMPLETO'].includes(url.searchParams.get('type'))))&&mappedCases.length?await sql.unsafe(`select payload from qx_audit_log where payload->>'ACCIÓN'='MOVER PACIENTE' and payload->>'ID CASO'=any($1::text[]) order by created_at`,[mappedCases.map(c=>c.id)]):[];
   const cancellationRows=(url.pathname==='/api/kpi'||(isDownload&&['KPI_CANCELACIONES','KPI_COMPLETO'].includes(url.searchParams.get('type'))))?await sql.unsafe("select payload from qx_cancellations where payload->>'FECHA CIRUGÍA CANCELADA' between $1 and $2 order by created_at,id",[reportRange?lookback:(lookback<monthStart?lookback:monthStart),end]):[];
   const reports=createReports({cases:resolveSurgeryNurses(mappedCases,nursingAudit.map(r=>r.payload)),reporting,permissions,session:s,config:await operationalConfig(),boardMetrics:metrics,reportRange,indicatorMetadata:settings?.config.indicatorMetadata||{},cancellations:cancellationRows.map(r=>r.payload)});
   const key={'/api/mci':'mci','/api/kpi':'kpi','/api/download':'download','/api/reinterventions':'reinterventions'}[url.pathname];
   const result=reports[key]('',reportRange?.from||date,reportRange?.period||url.searchParams.get('period')||'MES',url.searchParams.get('type')||'PROGRAMACION');if(key==='download')await audit(s,'DESCARGA','INDICADORES','',String(url.searchParams.get('type')||'PROGRAMACION')+' '+reportRange.from+' a '+reportRange.to);return json(result);
 }

 if(url.pathname==="/api/config-operativa"&&req.method==="GET"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede acceder a Configuración."},403);
   return json(await operationalConfig());
 }
 if(url.pathname==="/api/config-operativa"&&req.method==="POST"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede modificar la configuración operativa."},403);
   const b=await body(req),qnos=Array.isArray(b.qnos)?[...new Set(b.qnos.map(x=>String(x||"").trim().toUpperCase()).filter(Boolean))]:null,flow=b.flow;
   if(!qnos||!qnos.length)return json({error:"Debe existir al menos un QNO habilitado."},400);
   if(qnos.length>20)return json({error:"Máximo 20 QNO habilitados."},400);
   if(qnos.some(q=>q.length<3||q.length>40))return json({error:"Revise los nombres de QNO."},400);
   if(!flow||typeof flow!=="object"||Array.isArray(flow))return json({error:"Configuración de flujo inválida."},400);
   const clean={};
   for(const from of ["PROGRAMADO","PREPARACIÓN","QUIRÓFANO","RECUPERACIÓN"]){
     const arr=Array.isArray(flow[from])?flow[from]:[];
     clean[from]=[...new Set(arr.map(x=>String(x||"").trim().toUpperCase()).filter(x=>FLOW_STATES.includes(x)&&x!==from))];
   }
   await writeSystemConfig(s,"QNO HABILITADOS",qnos);await writeSystemConfig(s,"FLUJO QUIRÚRGICO",clean);
   if(b.intraoperativeCard!==undefined)await writeSystemConfig(s,"TARJETA INTRAOPERATORIA",normalizeIntraoperativeCard(b.intraoperativeCard));
   return json({ok:true,...await operationalConfig()});
 }
 if(url.pathname==="/api/companion-messages"&&req.method==="GET"){
   if(!(hasPermission(permissions,"OPERACION_VER")||hasPermission(permissions,"OPERACION_GESTIONAR")||String(s.role||"").toUpperCase()==="SUPERADMIN"))return permissionDenied("OPERACION_VER");
   return json({rows:await companionMessagesConfig()});
 }
 if(url.pathname==="/api/companion-messages"&&req.method==="POST"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede configurar mensajes para acompañantes."},403);
   const b=await body(req),rows=Array.isArray(b.rows)?b.rows:[];
   if(!Array.isArray(b.rows)||rows.length>30)return json({error:"Configure una lista de hasta 30 mensajes."},400);
   const clean=[],ids=new Set();
   for(let i=0;i<rows.length;i++){
     const raw=rows[i]||{},id=String(raw.id||("MSG_"+(i+1))).trim().toUpperCase().replace(/[^A-Z0-9_]/g,"_").slice(0,40),trigger=String(raw.trigger||"MANUAL").trim().toUpperCase(),text=String(raw.text||"").trim().slice(0,300);
     if(!id||ids.has(id))return json({error:"Hay códigos de mensaje duplicados o inválidos."},400);ids.add(id);
     if(!["MANUAL",...FLOW_STATES].includes(trigger))return json({error:"Momento de envío inválido: "+trigger},400);
     const terminal=["ALTA","HOSPITALIZACIÓN"].includes(trigger);
     clean.push({id,name:String(raw.name||id).trim().slice(0,80),trigger,text,automatic:Boolean(raw.automatic),enabled:raw.enabled!==false,terminal});
   }
   await writeSystemConfig(s,"MENSAJES ACOMPAÑANTE",clean);
   return json({ok:true,rows:await companionMessagesConfig()});
 }
 if(url.pathname==="/api/companion/notify"&&req.method==="POST"){
   if(!hasPermission(permissions,"OPERACION_GESTIONAR"))return permissionDenied("OPERACION_GESTIONAR");
   const b=await body(req),c=await setCompanionNotice(s,String(b.id||""),String(b.messageId||""),"MANUAL");
   return json({ok:true,case:c});
 }
 if(url.pathname==="/api/change-pin"&&req.method==="POST"){
   const b=await body(req),current=String(b.currentPin||""),next=String(b.newPin||"");
   if(current===next)return json({error:"Elige una contraseña diferente a la actual."},400);
   if(!newPasswordAllowed(next))return json({error:"La nueva contraseña debe tener de 6 a 64 caracteres sin espacios, con una letra, un número y un símbolo."},400);
   const changed=await institutionDb.begin(async db=>{
    const hits=await db.unsafe("select user_id,payload from qx_users where user_id=$1 for update",[s.uid]);
    const hit=hits[0];if(!hit||norm(hit.payload['ESTADO'])!=='ACTIVO'||String(hit.payload['VERSIÓN SESIÓN']||'1')!==String(s.ver||'1'))return null;
    const u={...hit.payload};
    if(!temporaryPinUsable(u[TEMPORARY_PIN_EXPIRES_FIELD])||!await verifyUserPinPayload(u,current))return null;
    await rehashPin(u,next);delete u[TEMPORARY_PIN_EXPIRES_FIELD];delete u[TEMPORARY_PIN_USED_FIELD];delete u[FIRST_ACCESS_FIELD];
    delete u['RECOVERY REQUEST'];delete u['RECOVERY ENROLL'];delete u['MFA ENROLL'];
    u["PIN ACTUALIZADO EN"]=nowBog();u["CAMBIO PIN REQUERIDO"]="NO";u["VERSIÓN SESIÓN"]=String(Number(s.ver||1)+1);u["ACTUALIZADO EN"]=nowBog();
    await patchUserRow(hit.user_id,u,db);return u;
   });
   if(!changed)return json({error:"Contraseña actual incorrecta o sesión no vigente."},401);
   await outbox("USUARIO",String(changed["ID USUARIO"]||""),"CAMBIO_PIN",{"ID USUARIO":changed["ID USUARIO"],"USUARIO":changed["USUARIO"],"ACTUALIZADO EN":changed["ACTUALIZADO EN"]});await audit(s,"CAMBIO PIN","USUARIOS",String(changed["ID USUARIO"]||""),"Cambio de PIN propio");
   return json({ok:true});
 }
 if(url.pathname==="/api/users/identity"&&req.method==="POST"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN"||!sameAuthOrigin(req,url))return json({error:"Solo SUPERADMIN puede consultar documentos de usuarios."},403);
   const {id}=await body(req)||{};
   if(typeof id!=="string"||!id||id.length>80)return json({error:"Usuario inválido."},400);
   const [hit]=await institutionDb.unsafe("select user_id,payload from qx_users where user_id=$1",[id]);
   if(!hit)return json({error:"Usuario no encontrado."},404);
   const {documentType,document}=officialProfileIdentity(hit.payload,hit.user_id);
   await audit(s,"CONSULTAR DOCUMENTO DE PERFIL","USUARIOS",hit.user_id,"Consulta individual desde edición");
   return json({documentType,document});
 }
 if(url.pathname==="/api/users"&&req.method==="GET"){if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede administrar la configuración y los accesos."},403);
   const r=await sql.unsafe("select user_id,payload from qx_users order by lower(coalesce(payload->>'NOMBRE',payload->>'USUARIO',''))");
   return json({rows:r.map(x=>({id:x.payload["ID USUARIO"]||"",usuario:x.payload["USUARIO"]||"",nombre:x.payload["NOMBRE"]||"",cargo:x.payload["ROL"]==="ESPECIALISTA"?specialistProfileSpecialty(x.payload):x.payload["CARGO"]||"",servicio:"Cirugía",firstAccessEligible:canIssueFirstAccess(x.payload["USUARIO"],x.payload["ROL"]),hasDocument:Boolean(x.payload["DOCUMENTO PERFIL CIFRADO"]),documentType:normalizeDocumentType(x.payload["TIPO DOCUMENTO PERFIL"]),hasProfileSignature:supportsProfileSignature(x.payload["ROL"])&&Boolean(x.payload["FIRMA PERFIL CIFRADA"]),rol:x.payload["ROL"]||"",sites:siteGrants(x.payload),estado:x.payload["ESTADO"]||"",ultimoIngreso:x.payload["ÚLTIMO INGRESO"]||"",cambioPin:String(x.payload["CAMBIO PIN REQUERIDO"]||"").toUpperCase()==="SI"||String(x.payload["CAMBIO PIN REQUERIDO"]||"").toUpperCase()==="SÍ"}))});
 }
 if(url.pathname==="/api/roles"&&req.method==="GET"){if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede administrar la configuración y los accesos."},403);
   const r=await sql.unsafe("select payload from qx_roles order by role_id");
   return json({rows:r.map(x=>objectPayload(x.payload)).filter(p=>String(p["ESTADO"]||"ACTIVO").toUpperCase()==="ACTIVO").sort((a,b)=>String(a["NOMBRE"]||"").localeCompare(String(b["NOMBRE"]||""))).map(p=>{let perms=[];try{perms=JSON.parse(String(p["PERMISOS JSON"]||"[]"))}catch{}return{id:p["ID ROL"]||"",nombre:p["NOMBRE"]||"",descripcion:p["DESCRIPCIÓN"]||"",permisos:perms,estado:p["ESTADO"]||"ACTIVO",sistema:String(p["SISTEMA"]||"").toUpperCase()==="SI"}})});
 }
 if(url.pathname==="/api/roles-admin"&&req.method==="GET"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede editar roles."},403);
   const r=await sql.unsafe("select role_id,payload from qx_roles order by role_id");
   const catalog=GRANTABLE_PERMISSIONS;
   const rows=r.map(x=>{const p=objectPayload(x.payload);let permisos=[];try{permisos=JSON.parse(String(p["PERMISOS JSON"]||"[]"))}catch{}return{id:p["ID ROL"]||x.role_id||"",nombre:p["NOMBRE"]||"",descripcion:p["DESCRIPCIÓN"]||"",permisos,estado:p["ESTADO"]||"ACTIVO",sistema:String(p["SISTEMA"]||"").toUpperCase()==="SI"}}).sort((a,b)=>String(a.id).localeCompare(String(b.id)));
   return json({rows,catalog});
 }
 if(url.pathname==="/api/roles"&&req.method==="POST"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede crear roles."},403);
   const b=await body(req),id=String(b.id||"").trim().toUpperCase(),nombre=String(b.nombre||"").trim(),descripcion=String(b.descripcion||"").trim(),permisos=grantable(b.permisos??[]);
   if(!permisos)return json({error:"Seleccione únicamente permisos del catálogo."},400);
   if(!/^[A-Z0-9_]{2,40}$/.test(id))return json({error:"El código del rol debe usar letras mayúsculas, números o guion bajo."},400);
   if(!nombre)return json({error:"El nombre del rol es obligatorio."},400);
   const allRoles=await sql.unsafe("select payload from qx_roles");if(allRoles.some(x=>String(objectPayload(x.payload)["ID ROL"]||"").toUpperCase()===id))return json({error:"Ese código de rol ya existe."},409);
   const now=nowBog(),row={"ID ROL":id,"NOMBRE":nombre,"DESCRIPCIÓN":descripcion,"PERMISOS JSON":JSON.stringify(permisos),"ESTADO":"ACTIVO","SISTEMA":"NO","CREADO EN":now,"CREADO POR":s.user,"ACTUALIZADO EN":now,"ACTUALIZADO POR":s.user};
   await sql.unsafe("insert into qx_roles(role_id,payload,updated_at) values($1,$2::jsonb,now())",[id,JSON.stringify(row)]);
   await outbox("ROL",id,"CREAR",row);await audit(s,"CREAR ROL","USUARIOS",id,nombre);
   return json({ok:true,id});
 }
 if(url.pathname==="/api/roles/update"&&req.method==="POST"){
   if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede editar roles."},403);
   const b=await body(req),id=String(b.id||"").trim().toUpperCase();
   const roleRows=await sql.unsafe("select role_id,payload from qx_roles order by role_id");const hit=roleRows.map(x=>({role_id:x.role_id,payload:objectPayload(x.payload)})).find(x=>String(x.payload["ID ROL"]||x.role_id||"").toUpperCase()===id);if(!hit)return json({error:"Rol no encontrado."},404);
   const row=Object.assign({},hit.payload),nombre=String(b.nombre??row["NOMBRE"]??"").trim(),descripcion=String(b.descripcion??row["DESCRIPCIÓN"]??"").trim(),estado=String(b.estado??row["ESTADO"]??"ACTIVO").trim().toUpperCase(),permisos=b.permisos===undefined?null:grantable(b.permisos);
   if(id!=="SUPERADMIN"&&b.permisos!==undefined&&!permisos)return json({error:"Seleccione únicamente permisos del catálogo."},400);
   if(id==="SUPERADMIN"){
     row["NOMBRE"]=nombre||"Superadministrador";row["DESCRIPCIÓN"]=descripcion;row["PERMISOS JSON"]=JSON.stringify(["*"]);row["ESTADO"]="ACTIVO";
   }else{
     if(!["ACTIVO","INACTIVO"].includes(estado))return json({error:"Estado inválido."},400);
     row["NOMBRE"]=nombre;row["DESCRIPCIÓN"]=descripcion;if(permisos)row["PERMISOS JSON"]=JSON.stringify(permisos);row["ESTADO"]=estado;
   }
   row["ACTUALIZADO EN"]=nowBog();row["ACTUALIZADO POR"]=s.user;
   await sql.unsafe("update qx_roles set payload=$1::jsonb,updated_at=now() where role_id=$2",[JSON.stringify(row),hit.role_id]);
   await outbox("ROL",id,"EDITAR",row);await audit(s,"EDITAR ROL","USUARIOS",id,row["NOMBRE"]+" · "+row["ESTADO"]);
   return json({ok:true});
 }
 if(url.pathname==="/api/users"&&req.method==="POST"){if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede administrar la configuración y los accesos."},403);
   if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
   if(Number(req.headers.get('content-length'))>380000)return json({error:'La firma excede el límite permitido.'},413);
   const b=(await body(req))||{},nombre=String(b.nombre||"").trim(),rol=String(b.rol||"").trim().toUpperCase(),pin=String(b.pin||""),firstAccess=b.firstAccess===true;
   const explicit=String(b.usuario||"").trim().toLowerCase(),specialty=String(b.cargo||b.servicio||"").trim();
   const usuario=explicit||(rol==="ESPECIALISTA"?"esp."+randomBytes(8).toString("hex"):"");
   if(rol==="ESPECIALISTA"&&(!specialty||specialty.length>120))return json({error:"Ingrese la especialidad del profesional."},400);
   if(!/^[a-z0-9._-]{3,40}$/.test(usuario))return json({error:"Usuario inválido. Use 3–40 caracteres: letras, números, punto, guion o guion bajo."},400);
   const grants=b.sites===undefined?[PRIMARY_SITE]:await validSiteInput(b.sites);
   if(!grants)return json({error:"Seleccione al menos una sede autorizada."},400);
   if(!nombre||nombre.length>160)return json({error:"Ingrese un nombre válido."},400);
   if(!firstAccess&&!newPasswordAllowed(pin))return json({error:"La contraseña debe tener de 6 a 64 caracteres sin espacios, con una letra, un número y un símbolo."},400);
   const requireDocument=requiresProfessionalDocument(rol)||isScopedDemoNurse(usuario,rol);
   const document=normalizeProfessionalDocument(b.document);
   const documentType=normalizeDocumentType(b.documentType);
   if(b.documentType!==undefined&&(!documentType||!document))return json({error:'Selecciona un tipo de documento válido.'},400);
   if((requireDocument||b.document!==undefined)&&!document)return json({error:'Digite un documento válido para este perfil.'},400);
   if(b.profileSignature!==undefined&&(!supportsProfileSignature(rol)||!validProfileSignature(b.profileSignature)))return json({error:'Firma de perfil no válida o no permitida.'},400);
   const dup=await sql.unsafe("select 1 from qx_users where username=$1 limit 1",[usuario]);if(dup.length)return json({error:"Ese usuario ya existe."},409);
   const validRoles=await sql.unsafe("select payload from qx_roles");if(!validRoles.some(x=>{const p=objectPayload(x.payload);return String(p["ID ROL"]||"").toUpperCase()===rol&&String(p["ESTADO"]||"ACTIVO").toUpperCase()==="ACTIVO"}))return json({error:"Rol no válido."},400);
   const id="USR-"+randomUUID().slice(0,8).toUpperCase(),created=nowBog();
   const issued=firstAccess&&canIssueFirstAccess(usuario,rol)?issueTemporaryPin():null;
   if(firstAccess&&!issued)return json({error:'Este perfil requiere una contraseña manual.'},400);
   const u={"ID USUARIO":id,"USUARIO":usuario,"NOMBRE":nombre,"SEDES AUTORIZADAS":grants,"CARGO":String(b.cargo??(rol==="ESPECIALISTA"?specialty:"")).trim().slice(0,120),"SERVICIO":rol==="ESPECIALISTA"?specialty:"Cirugía","ROL":rol,"HASH PIN":await hashRailwayPin(issued?.temporary||pin),"ESTADO":"ACTIVO","CREADO EN":created,"CREADO POR":s.user,"ÚLTIMO INGRESO":"","ACTUALIZADO EN":created,"CAMBIO PIN REQUERIDO":issued||b.forceChange||rol==="ESPECIALISTA"?"SI":"NO","SALT PIN":"","PIN ACTUALIZADO EN":created,"INTENTOS FALLIDOS":"0","BLOQUEADO HASTA":"","VERSIÓN SESIÓN":"1","ALGORITMO PIN":PIN_ALGORITHM};
   if(issued){u[TEMPORARY_PIN_EXPIRES_FIELD]=issued.expiresAt;u[TEMPORARY_PIN_USED_FIELD]=false;}
   if(document)u["DOCUMENTO PERFIL CIFRADO"]=sealSecret(document,AUTH_PEPPER_V2,id+'|PROFILE_DOCUMENT');
   if(documentType)u["TIPO DOCUMENTO PERFIL"]=documentType;
   if(b.profileSignature)u["FIRMA PERFIL CIFRADA"]=sealSecret(b.profileSignature,AUTH_PEPPER_V2,id+'|PROFILE_SIGNATURE');
   await sql.unsafe("insert into qx_users(user_id,username,payload,updated_at) values($1,$2,$3::jsonb,now())",[id,usuario,JSON.stringify(u)]);await outbox("USUARIO",id,"CREAR",{"ID USUARIO":id,"USUARIO":usuario,"NOMBRE":nombre,"ROL":rol,"ESTADO":"ACTIVO"});await audit(s,"CREAR USUARIO","USUARIOS",id,usuario+" · "+rol);if(b.profileSignature)await audit(s,"REGISTRAR FIRMA DE PERFIL","USUARIOS",id,"Firma opcional registrada por el administrador");
   return json({ok:true,id,usuario,...(issued?{firstAccess:{temporary:issued.temporary,expiresAt:issued.expiresAt}}:{})});
 }
 if(url.pathname==="/api/users/update"&&req.method==="POST"){if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede administrar la configuración y los accesos."},403);
   if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
   if(Number(req.headers.get('content-length'))>380000)return json({error:'La firma excede el límite permitido.'},413);
   const b=(await body(req))||{};
   const grants=b.sites===undefined?undefined:await validSiteInput(b.sites);
   if(grants===null)return json({error:"Seleccione al menos una sede autorizada."},400);
   const result:any=await sql.begin(async tx=>{
    const db=tx as unknown as typeof sql;
    await db.unsafe("lock table qx_users in share row exclusive mode");
    const rows=await db.unsafe("select user_id,payload from qx_users where user_id=$1 for update",[String(b.id||"")]);
    const hit=rows[0];if(!hit)return {error:"Usuario no encontrado.",status:404};
    const u={...hit.payload},nombre=String(b.nombre??u["NOMBRE"]??"").trim(),rol=String(b.rol??u["ROL"]??"").trim().toUpperCase(),estado=String(b.estado??u["ESTADO"]??"ACTIVO").trim().toUpperCase();
    if(!nombre||nombre.length>160)return {error:"Ingrese un nombre válido.",status:400};
    const specialty=String(b.cargo??b.servicio??specialistProfileSpecialty(u)).trim();
    if(rol==="ESPECIALISTA"&&(!specialty||specialty.length>120))return {error:"Ingrese la especialidad del profesional.",status:400};
    if(!["ACTIVO","INACTIVO"].includes(estado))return {error:"Estado inválido.",status:400};
    if(hit.user_id===s.uid&&estado==="INACTIVO")return {error:"No puedes desactivar el perfil con el que iniciaste sesión.",status:409};
    const roleList=await db.unsafe("select payload from qx_roles where role_id=$1",[rol]);
    if(!roleList.some(x=>String(objectPayload(x.payload)["ESTADO"]||"ACTIVO").toUpperCase()==="ACTIVO"))return {error:"Perfil no válido o inactivo.",status:400};
    const oldRole=String(u["ROL"]||"").toUpperCase(),oldState=String(u["ESTADO"]||"").toUpperCase();
    const document=normalizeProfessionalDocument(b.document);
    const documentType=normalizeDocumentType(b.documentType);
    if(b.documentType!==undefined&&(!documentType||(!document&&!u['DOCUMENTO PERFIL CIFRADO'])))return {error:'Selecciona un tipo y un número de documento válidos.',status:400};
    if(b.document!==undefined&&!document)return {error:'Documento de perfil no válido.',status:400};
    if(oldRole!==rol&&requiresProfessionalDocument(rol)&&!document&&!u["DOCUMENTO PERFIL CIFRADO"])return {error:'Digite un documento válido para este perfil.',status:400};
    if(b.profileSignature!==undefined&&b.profileSignature!==null&&(!supportsProfileSignature(rol)||!validProfileSignature(b.profileSignature)))return {error:'Firma de perfil no válida o no permitida.',status:400};
    if(documentType)u["TIPO DOCUMENTO PERFIL"]=documentType;
    if(document)u["DOCUMENTO PERFIL CIFRADO"]=sealSecret(document,AUTH_PEPPER_V2,hit.user_id+'|PROFILE_DOCUMENT');
    if(b.profileSignature===null&&supportsProfileSignature(rol))delete u["FIRMA PERFIL CIFRADA"];
    else if(b.profileSignature)u["FIRMA PERFIL CIFRADA"]=sealSecret(b.profileSignature,AUTH_PEPPER_V2,hit.user_id+'|PROFILE_SIGNATURE');
    if(oldRole==="SUPERADMIN"&&oldState==="ACTIVO"&&(rol!=="SUPERADMIN"||estado!=="ACTIVO")){
     const all=await db.unsafe("select payload from qx_users where payload->>'ROL'='SUPERADMIN'");
     if(activeSuperadmins(all).length<=1)return {error:"No se puede retirar el último Superadmin activo.",status:409};
    }
    if(oldRole!==rol||oldState!==estado||(grants&&JSON.stringify(grants)!==JSON.stringify(siteGrants(u))))u["VERSIÓN SESIÓN"]=String(Number(u["VERSIÓN SESIÓN"]||1)+1);
    u["NOMBRE"]=nombre;u["CARGO"]=String(b.cargo??u["CARGO"]??"").trim().slice(0,120);
    u["SERVICIO"]=rol==="ESPECIALISTA"?specialty:"Cirugía";
    if(u["ESPECIALIDAD"]!==undefined){if(rol==="ESPECIALISTA")u["ESPECIALIDAD"]=specialty;else delete u["ESPECIALIDAD"];}
    if(grants)u["SEDES AUTORIZADAS"]=grants;
    u["ROL"]=rol;u["ESTADO"]=estado;u["ACTUALIZADO EN"]=nowBog();
    await patchUserRow(hit.user_id,u,db);
    return {u,nombre,rol,estado,statusChanged:oldState!==estado,signatureUpdated:b.profileSignature!==undefined&&supportsProfileSignature(rol)};
   });
   if(result.error)return json({error:result.error},result.status);
   const {u,nombre,rol,estado,statusChanged,signatureUpdated}=result;
   await outbox("USUARIO",String(u["ID USUARIO"]||""),"EDITAR",{"ID USUARIO":u["ID USUARIO"],"NOMBRE":nombre,"ROL":rol,"ESTADO":estado});await audit(s,statusChanged?(estado==="INACTIVO"?"DESACTIVAR USUARIO":"REACTIVAR USUARIO"):"EDITAR USUARIO","USUARIOS",String(u["ID USUARIO"]||""),nombre+" · "+rol+" · "+estado);if(signatureUpdated)await audit(s,u["FIRMA PERFIL CIFRADA"]?"REGISTRAR FIRMA DE PERFIL":"RETIRAR FIRMA DE PERFIL","USUARIOS",String(u["ID USUARIO"]||""),"Actualización por el administrador");
   return json({ok:true});
 }
 if(url.pathname==="/api/users/reset-pin"&&req.method==="POST"){if(String(s.role||"").toUpperCase()!=="SUPERADMIN")return json({error:"Solo SUPERADMIN puede administrar la configuración y los accesos."},403);
   if(!sameAuthOrigin(req,url))return json({error:'Origen no autorizado.'},403);
   const b=await body(req),pin=String(b.pin||""),firstAccess=b.firstAccess===true;
   if(!firstAccess&&!newPasswordAllowed(pin))return json({error:"La contraseña debe tener de 6 a 64 caracteres sin espacios, con una letra, un número y un símbolo."},400);
   const changed=await institutionDb.begin(async db=>{
    const hits=await db.unsafe("select user_id,payload from qx_users where user_id=$1 for update",[String(b.id||"")]);
    const hit=hits[0];if(!hit)return {error:'Usuario no encontrado.',status:404};
    const u={...hit.payload},version=String(Number(u["VERSIÓN SESIÓN"]||1)+1);
    let issued=null;
    if(firstAccess){
      if(norm(u['ESTADO'])!=='ACTIVO'||!canIssueFirstAccess(u['USUARIO'],u['ROL']))return {error:'Este perfil requiere una contraseña manual.',status:400};
      if(u['MFA SECRET'])return {error:'Esta cuenta tiene autenticador. Usa una contraseña manual. El autenticador se mantiene activo.',status:409};
      issued=issueTemporaryPin();
      await rehashPin(u,issued.temporary);
      u[TEMPORARY_PIN_EXPIRES_FIELD]=issued.expiresAt;u[TEMPORARY_PIN_USED_FIELD]=false;
    }else{await rehashPin(u,pin);delete u[TEMPORARY_PIN_EXPIRES_FIELD];delete u[TEMPORARY_PIN_USED_FIELD];}
    delete u[FIRST_ACCESS_FIELD];
    delete u['RECOVERY REQUEST'];delete u['RECOVERY ENROLL'];delete u['MFA ENROLL'];
    u["PIN ACTUALIZADO EN"]=nowBog();u["CAMBIO PIN REQUERIDO"]=issued||b.forceChange?"SI":"NO";u["VERSIÓN SESIÓN"]=version;u["ACTUALIZADO EN"]=nowBog();u["INTENTOS FALLIDOS"]="0";u["BLOQUEADO HASTA"]="";
    await patchUserRow(hit.user_id,u,db);return {u,issued};
   });
   if(changed.error)return json({error:changed.error},changed.status);
   const {u,issued}=changed;
   await outbox("USUARIO",String(u["ID USUARIO"]||""),"REINICIAR_PIN",{"ID USUARIO":u["ID USUARIO"],"USUARIO":u["USUARIO"]});await audit(s,"REINICIAR PIN","USUARIOS",String(u["ID USUARIO"]||""),String(u["USUARIO"]||""));
   return json({ok:true,...(issued?{usuario:u['USUARIO'],firstAccess:{temporary:issued.temporary,expiresAt:issued.expiresAt}}:{})});
 }

 if(url.pathname==="/api/tracking-admin"){if(!(hasPermission(permissions,"OPERACION_VER")||hasPermission(permissions,"PROGRAMACION_VER")))return permissionDenied("OPERACION_VER");const rows=await ensureTrackingForDate(s,url.searchParams.get("date")||"");return json({rows:rows.map(x=>({id:x.id,hora:x.hora,paciente:x.paciente,documento:x.documento,edad:x.edad,codigo:x.codigo,...companionCard(x.token),estado:x.estado,aviso:x.aviso||"",avisoFecha:x.avisoFecha||""}))})}
 if(url.pathname==="/api/board"){
  const planning=hasPermission(permissions,"PROGRAMACION_VER");
  if(!(hasPermission(permissions,"OPERACION_VER")||planning||hasPermission(permissions,"OPERACION_FLUJO")))return permissionDenied("OPERACION_VER");
  const day=safeDate(url.searchParams.get('date')||''),scope=url.searchParams.get('scope')||'';
  const [raw,config,published]=await Promise.all([casesFor(day,true),operationalConfig(),operationalPublication(sql,day)]);
  const all=raw.map(row=>({...row,operationalPublished:inOperationalPublication(row,published)}));
  const rows=scope==='operativo'||!planning?operationalRows(all):all;
  return json({rows:await enrichClinicalFileReviews(sql,await enrichProgramPrint(sql,rows)),metrics:metrics(rows),config,publishedRevision:published.revision});
 }
 if(url.pathname==="/api/case/move"&&req.method==="POST"){if(!canMoveCases(permissions))return permissionDenied("OPERACION_FLUJO");
  const b=await body(req),hit=await findCase(b.id);if(!hit)return json({error:"Paciente no encontrado."},404);
  const jefe=await selectedChief(b);if(!jefe)return json({error:"Debe registrar el Jefe de turno antes de mover al paciente."},400);
  const from=String(hit.payload["ESTADO ACTUAL"]||"PROGRAMADO").toUpperCase(),to=String(b.destino||"").toUpperCase();
  const operational=await operationalConfig(),allowed=operational.flow;
  if(!(allowed[from]||[]).includes(to))return json({error:"Transición no permitida: "+from+" → "+to},409);
  const clinical=intraoperativePatch(b,hit.payload);if(clinical.error)return json({error:clinical.error},400);
  const patch={...clinical.patch,"ESTADO ACTUAL":to,"ENFERMERO JEFE":jefe,"ID USUARIO ENFERMERO JEFE":String(b.jefeUsuarioId||"")};
  if(to==="QUIRÓFANO")patch["EN QNO"]="TRUE";
  if(from==="QUIRÓFANO"&&["RECUPERACIÓN","ALTA","HOSPITALIZACIÓN"].includes(to)){
    if(operational.intraoperativeCard.required){const error=requiredIntraoperativeError({...hit.payload,...clinical.patch});if(error)return json({error},400);}
    patch["OPERADO"]="TRUE";
    Object.assign(patch,surgicalNurseSnapshot(hit.payload,jefe));
    if(to==="RECUPERACIÓN")patch["RECUPERACIÓN"]="TRUE";
    if(["ALTA","HOSPITALIZACIÓN"].includes(to)){patch["DESTINO POSTOP"]=to;patch["OBSERVACIÓN EGRESO / HOSPITALIZACIÓN"]=String(b.observacion||"");}
  }
  let c=await updateCase(s,b.id,patch,"MOVER PACIENTE",from);await addMovement(s,Object.assign({},hit.payload,patch),from,to);const notice=await autoNotifyCompanion(s,b.id,to);if(notice)c=notice;return json(c)
}
 if(url.pathname==="/api/case/intraoperative"&&req.method==="POST"){
  if(!canMoveCases(permissions))return permissionDenied("OPERACION_FLUJO");
  const b=await body(req),hit=await findCase(b.id);if(!hit)return json({error:"Paciente no encontrado."},404);
  const clinical=intraoperativePatch(b,hit.payload);if(clinical.error)return json({error:clinical.error},400);
  if(!Object.keys(clinical.patch).length)return json(mapCase(hit.payload));
  return json(await updateCase(s,b.id,clinical.patch,"REGISTRO INTRAOPERATORIO"));
 }
 if(url.pathname==="/api/case/qno"&&req.method==="POST"){if(!canMoveCases(permissions))return permissionDenied("OPERACION_FLUJO");const b=await body(req),q=String(b.qno||"").toUpperCase(),jefe=await selectedChief(b);if(!jefe)return json({error:"Debe registrar el Jefe de turno."},400);const cfg=await operationalConfig();if(!cfg.qnos.includes(q))return json({error:"QNO inválido o no habilitado."},400);const id=String(b.id||""),done=await sql.begin(async(tx:any)=>{
  const [row]=await tx.unsafe('select payload from qx_cases where case_id=$1 for update',[id]);
  if(!row)return null;
  if(row.payload['ESTADO ACTUAL']==='PROGRAMADO'&&norm(row.payload['SALA / QNO'])!==norm(q))throw Object.assign(Error('Cambia el quirófano desde Programación y publica el ajuste.'),{status:409});
  const stamp=nowBog(),p={...row.payload,"SALA / QNO":q,"ENFERMERO JEFE":jefe,"ID USUARIO ENFERMERO JEFE":String(b.jefeUsuarioId||""),"ÚLTIMA ACTUALIZACIÓN WEB":stamp,"USUARIO ÚLTIMO MOVIMIENTO":s.user};
  await saveCasePayload(p,tx);await notifyLogisticsChange(tx,id,row.payload,p,'REPROGRAMADA');return p;
 });if(!done)return json({error:"Paciente no encontrado."},404);
 await outbox("PACIENTE",id,"CAMBIO QNO",done);await audit(s,"CAMBIO QNO","OPERACIÓN",id,q);return json(mapCase(done))}
 if(url.pathname==="/api/case/cancel"&&req.method==="POST"){if(!hasPermission(permissions,"OPERACION_GESTIONAR"))return permissionDenied("OPERACION_GESTIONAR");const b=await body(req);const jefe=await selectedChief(b);if(!jefe)return json({error:"Selecciona un enfermero activo como responsable."},400);b.jefeTurno=jefe;if(!String(b.momento||"").trim()||!String(b.causa||"").trim()||!String(b.motivo||"").trim()||!String(b.atribuible||"").trim())return json({error:"Momento, motivo seleccionado, motivo específico y atribuibilidad son obligatorios."},400);const id=String(b.id||"");
 const result=await sql.begin(async(tx:any)=>{
  const [row]=await tx.unsafe('select payload from qx_cases where case_id=$1 for update',[id]);
  if(!row)return {status:404,error:'Paciente no encontrado.'};
  const old=row.payload;
  if(['PENDIENTE PROGRAMACIÓN','CANCELADO'].includes(old['ESTADO ACTUAL']))return {status:409,error:'El caso cambió. Actualice la agenda.'};
  const logged=await insertCancellation(s,old,b,tx);
  const stamp=nowBog(),p={...old,"ESTADO ACTUAL":"CANCELADO","CANCELAR":"TRUE","ENFERMERO JEFE":jefe,"ID USUARIO ENFERMERO JEFE":String(b.jefeUsuarioId||""),"MOTIVO SELECCIONADO CANCELACIÓN":String(b.causa).trim(),"MOTIVO ESPECÍFICO CANCELACIÓN":String(b.motivo).trim(),"OBSERVACIONES":[b.causa,b.motivo,b.observaciones].filter(Boolean).join(" | "),"ESTADO ANTERIOR":old["ESTADO ACTUAL"]||"","FECHA/HORA ÚLTIMO MOVIMIENTO":stamp,"ÚLTIMA ACTUALIZACIÓN WEB":stamp,"USUARIO ÚLTIMO MOVIMIENTO":s.user};
  await saveCasePayload(p,tx);await notifyLogisticsChange(tx,id,old,p,'CANCELADA');
  return {old,p,logged};
 });
 if(result.error)return json({error:result.error},result.status);
 await outbox("CANCELACION",id,"CREAR",result.logged);await outbox("PACIENTE",id,"CANCELAR PACIENTE",result.p);
 await audit(s,"CANCELAR PACIENTE","OPERACIÓN",id,"Se registró la cancelación");
 await addMovement(s,result.p,result.old["ESTADO ACTUAL"]||"","CANCELADO");
 return json(mapCase(result.p));
 }
 if(url.pathname==="/api/case/finish"&&req.method==="POST"){
  if(!canMoveCases(permissions))return permissionDenied("OPERACION_FLUJO");
  const b=await body(req),d=String(b.destino||"").toUpperCase(),jefe=await selectedChief(b);
  if(!jefe)return json({error:"Debe registrar el Jefe de turno."},400);
  if(!["ALTA","HOSPITALIZACIÓN"].includes(d))return json({error:"Destino inválido."},400);
  const hit=await findCase(b.id);if(!hit)return json({error:"Paciente no encontrado."},404);
  const from=String(hit.payload["ESTADO ACTUAL"]||"PROGRAMADO").toUpperCase(),cfg=await operationalConfig();
  if(from!=="RECUPERACIÓN"||!(cfg.flow[from]||[]).includes(d))return json({error:"Transición no permitida: "+from+" → "+d},409);
  const clinical=intraoperativePatch(b,hit.payload);if(clinical.error)return json({error:clinical.error},400);
  if(cfg.intraoperativeCard.required){const error=requiredIntraoperativeError({...hit.payload,...clinical.patch});if(error)return json({error},400);}
  let c=await updateCase(s,b.id,{...clinical.patch,"ESTADO ACTUAL":d,"DESTINO POSTOP":d,"HORA SALIDA RECUPERACIÓN":nowBog(),...(Object.hasOwn(b,"observacion")?{"OBSERVACIÓN EGRESO / HOSPITALIZACIÓN":String(b.observacion||"")}:{}),"ENFERMERO JEFE":jefe,"ID USUARIO ENFERMERO JEFE":String(b.jefeUsuarioId||"")},"CIERRE RECUPERACIÓN",from);
  const notice=await autoNotifyCompanion(s,b.id,d);if(notice)c=notice;return json(c);
 }
 if(url.pathname==="/api/patient/update"&&req.method==="POST"){if(!hasPermission(permissions,"PROGRAMACION_EDITAR"))return permissionDenied("PROGRAMACION_EDITAR");
   const b=await body(req),ucfg=await operationalConfig();delete b.anestesiologo;
   const affiliationIssue=validateAffiliation(b.affiliation);
   if(affiliationIssue)return json({error:affiliationIssue},400);
   if(b.qno&&!ucfg.qnos.includes(String(b.qno).trim().toUpperCase()))return json({error:"QNO no habilitado."},400);const duration=optionalDuration(b.tiempoQx),requirements=Object.hasOwn(b,'requirements')?normalizeCaseRequirements(b.requirements):undefined,expected=b.requirementsVersion;
   if(duration===null||(Object.hasOwn(b,'tiempoQx')&&!duration))return json({error:'Indique una duración entre 1 minuto y 24 horas.'},400);
   if(requirements===null||(requirements!==undefined&&(!Number.isSafeInteger(expected)||expected<0)))return json({error:'Revise los requerimientos del caso.'},400);
   const result=await sql.begin(async db=>{
   if(duration){await db.unsafe('lock table qx_cases in share row exclusive mode');await db.unsafe('lock table qx_program_slot in share mode');}
   const hit=(await db.unsafe('select case_id,payload from qx_cases where case_id=$1 for update',[String(b.id||'')]))[0];
   if(!hit)return {error:'Paciente no encontrado.',status:404};
   const p=Object.assign({},hit.payload);const vitals=clinicalFields(b,nowBog().slice(0,10),p["FECHA CIRUGÍA"],p);if(vitals.error)return {error:vitals.error,status:400};Object.assign(p,vitals.patch);const appointment=validateProgrammingAppointment({fechaCitaPop:b.fechaCitaPop??p["FECHA CITA POP"],horaCitaPop:b.horaCitaPop??p["HORA CITA POP"]});if(appointment.error)return {error:appointment.error,status:400};
   const documentType=validatePatientDocumentType(b.tipoDocumento);
   if(documentType===null)return {error:"Selecciona un tipo de documento válido.",status:400};
   if(documentType)p["TIPO DOCUMENTO PACIENTE"]=documentType;
   const mapping={
    fecha:"FECHA CIRUGÍA",hora:"HORA PROGRAMADA",documento:"DOCUMENTO",telefono:"TELÉFONO",paciente:"PACIENTE",edad:"EDAD",sexo:"SEXO",cups:"CUPS",
    procedimiento:"PROCEDIMIENTO",especialidad:"ESPECIALIDAD",especialista:"ESPECIALISTA",qno:"SALA / QNO",tipoAtencion:"TIPO DE ATENCIÓN",
    cama:"CAMA / UBICACIÓN PROGRAMADA",fechaCitaPop:"FECHA CITA POP",horaCitaPop:"HORA CITA POP",uvr:"UVR",tiempoQx:"TIEMPO QX ESTIMADO (MIN)",recursos:"RECURSOS / ALERTAS PREQUIRÚRGICAS",observaciones:"OBSERVACIONES"
   };
   if(["fecha","hora","qno"].some(k=>Object.hasOwn(b,k)&&norm(b[k])!==norm(p[mapping[k]])))return {error:"Use Reprogramar para cambiar la fecha, hora o quirófano.",status:409};
   Object.entries(mapping).forEach(([k,h])=>{if(Object.prototype.hasOwnProperty.call(b,k))p[h]=String(b[k]??"").trim()});
   const support=validateSurgicalSupport(b,p);if(support.error)return {error:support.error,status:400};Object.assign(p,support.payload);const printFields=validateProgramPrintFields(b,p);if(printFields.error)return {error:printFields.error,status:400};Object.assign(p,printFields.payload);
   const state=String(p["ESTADO ACTUAL"]||"").toUpperCase();
   const stillPending=state==="PENDIENTE PROGRAMACIÓN"||state==="PROGRAMADO"&&!p["FECHA CIRUGÍA"]&&!mapCase(p).operado&&!p["HORA INICIO CIRUGÍA / INCISIÓN"]&&!p["HORA INICIO ANESTESIA"];
   if(stillPending)p["ESTADO ACTUAL"]="PENDIENTE PROGRAMACIÓN";
   if((!stillPending&&(!p["FECHA CIRUGÍA"]||!p["HORA PROGRAMADA"]))||!p["DOCUMENTO"]||!p["PACIENTE"]||!p["PROCEDIMIENTO"])return {error:"Fecha, hora, documento, paciente y procedimiento son obligatorios.",status:400};
   p["FECHA CIRUGÍA"]=stillPending?"":safeDate(p["FECHA CIRUGÍA"]);p["PACIENTE"]=String(p["PACIENTE"]).toUpperCase();p["PROCEDIMIENTO"]=String(p["PROCEDIMIENTO"]).toUpperCase();p["ESPECIALIDAD"]=String(p["ESPECIALIDAD"]||"").toUpperCase();p["ESPECIALISTA"]=String(p["ESPECIALISTA"]||"").toUpperCase();p["SALA / QNO"]=String(p["SALA / QNO"]||"").toUpperCase();p["ÚLTIMA ACTUALIZACIÓN WEB"]=nowBog();p["USUARIO ÚLTIMO MOVIMIENTO"]=s.user;
   if(duration&&!stillPending&&duration!==String(hit.payload['TIEMPO QX ESTIMADO (MIN)']||'')){
    if(!['PROGRAMADO','PREPARACIÓN'].includes(String(p['ESTADO ACTUAL'])))return {error:'No se puede modificar la duración de este caso en su estado actual.',status:409};
    const scheduled=mapCase(p),assignment=await resolveScheduledSurgeon(db,scheduled);
    if(assignment.error)return {error:assignment.error,status:409};
    if(assignment.slot){p.ESPECIALISTA=assignment.slot.specialist;p.ESPECIALIDAD=assignment.slot.specialty||p.ESPECIALIDAD;}
    const conflict=await schedulingConflict(db,mapCase,mapCase(p),hit.case_id)||await crossConflict(db,mapCase(p));
    if(conflict)return {error:conflict,status:409};
   }
   const duplicate=await patientConflict(db,p);if(duplicate)return {error:duplicate,status:409};
   const requirementsVersion=requirements===undefined?undefined:await saveCaseRequirements(db,hit.case_id,expected,requirements,nowBog(),s.user||'');
   if(requirementsVersion===null)return {error:'Los requerimientos cambiaron. Vuelve a abrir la ficha.',status:409};
   await saveCasePayload(p,db);
   if(b.affiliation!==undefined){
    const registry=localSite.getStore()?.raw||db,table=ident(DB_SCHEMA)+'.qx_program_patient';
    await registry.unsafe('insert into '+table+'(document,name,phone,sex,document_type) values($1,$2,$3,$4,$5) on conflict(document) do nothing',[p.DOCUMENTO,p.PACIENTE,p['TELÉFONO']||'',p.SEXO||'',p['TIPO DOCUMENTO PACIENTE']||'']);
    await saveAffiliation(registry,table,p.DOCUMENTO,b.affiliation);
   }
   return {p,requirementsVersion};
   });
   if(result.error)return json({error:result.error},result.status);
   const p=result.p;
   await outbox("PACIENTE",String(p["ID CASO"]||""),"EDITAR",p);await audit(s,"EDITAR PACIENTE","PROGRAMACIÓN",String(p["ID CASO"]||""),"Actualización desde Programación");
   const adjusted=mapClinicalCase(p);const [item]=adjusted.fecha?await enrichProgramPrint(sql,[adjusted]):[adjusted];
   return json({ok:true,case:item,requirementsVersion:result.requirementsVersion});
 }
 if(url.pathname==="/api/patient"&&req.method==="POST"){
 const limited=!hasPermission(permissions,"PROGRAMACION_EDITAR");
 if(limited&&!(hasPermission(permissions,'CASOS_ADMIN_VER')&&hasPermission(permissions,'CASOS_ADMIN_ORDENES')))return permissionDenied("CASOS_ADMIN_ORDENES");
 if(limited&&!sameAuthOrigin(req,url))return json({error:'Solicitud no autorizada.'},403);
 let b=await body(req);
 const affiliationIssue=validateAffiliation(b.affiliation);
 if(affiliationIssue)return json({error:affiliationIssue},400);
 if(limited){
  if(!b||b.pending!==true)return permissionDenied('PROGRAMACION_EDITAR');
  const {pending,...input}=b,checked=administrativeOrderInput(input);
  if(!checked)return json({error:'La orden contiene datos no permitidos.'},400);
  b={...checked,pending:true};
 }
 const vitals=clinicalFields(b,nowBog().slice(0,10),b.fecha);if(vitals.error)return json({error:vitals.error},400);
 const documentType=validatePatientDocumentType(b.tipoDocumento);
 if(documentType===null)return json({error:"Selecciona un tipo de documento válido."},400);
 const duration=optionalDuration(b.tiempoQx),requirements=Object.hasOwn(b,'requirements')?normalizeCaseRequirements(b.requirements):undefined;delete b.anestesiologo;
 if(duration===null||(Object.hasOwn(b,'requirements')&&!b.pending&&!duration))return json({error:'Indique una duración entre 1 minuto y 24 horas.'},400);
 if(requirements===null)return json({error:'Revise los requerimientos del caso.'},400);
 if(b.pending===true){
  if([b.fecha,b.hora,b.qno,b.horaIngreso].some(x=>String(x??'').trim()))return json({error:'Programa la fecha, hora y quirófano desde Pendientes.'},400);
  const document=String(b.documento||'').trim(),name=String(b.paciente||'').trim(),procedure=String(b.procedimiento||'').trim(),cups=normalizedCups(b.cups);
  if(!document||document.length>64||!name||name.length>160||!procedure||procedure.length>200||!cups)return json({error:'Completa documento, paciente, CUPS y procedimiento.'},400);
  const support=validateSurgicalSupport(b),printFields=validateProgramPrintFields(b),appointment=validateProgrammingAppointment(b);
  const error=support.error||printFields.error||appointment.error;if(error)return json({error},400);
  const stamp=nowBog(),id='QX-P-'+randomUUID(),p={...support.payload,...printFields.payload,...vitals.patch,'ID CASO':id,'FECHA CIRUGÍA':'','HORA PROGRAMADA':'','SALA / QNO':'','ESTADO ACTUAL':'PENDIENTE PROGRAMACIÓN','DOCUMENTO':document,'TIPO DOCUMENTO PACIENTE':documentType||'','PACIENTE':name.toUpperCase(),'CUPS':cups,'PROCEDIMIENTO':procedure.toUpperCase(),'TELÉFONO':String(b.telefono||'').trim().slice(0,40),'EDAD':String(b.edad||'').slice(0,8),'SEXO':String(b.sexo||'').slice(0,24),'ESPECIALIDAD':String(b.especialidad||'').trim().slice(0,120),'ESPECIALISTA':String(b.especialista||'').trim().slice(0,160),'TIPO DE ATENCIÓN':String(b.tipoAtencion||'').slice(0,120),'CAMA / UBICACIÓN PROGRAMADA':String(b.cama||'').slice(0,120),'FECHA CITA POP':appointment.fechaCitaPop,'HORA CITA POP':appointment.horaCitaPop,'UVR':String(b.uvr||'').slice(0,30),'TIEMPO QX ESTIMADO (MIN)':String(b.tiempoQx||'').slice(0,30),'RECURSOS / ALERTAS PREQUIRÚRGICAS':String(b.recursos||'').slice(0,600),'OBSERVACIONES':String(b.observaciones||'').slice(0,2000),'FUENTE DE PROGRAMACIÓN':'RAILWAY',...(limited?{'OBSERVACIÓN ADMINISTRATIVA':b.notaAdministrativa||''}:{}),'ÚLTIMA ACTUALIZACIÓN WEB':stamp,'USUARIO ÚLTIMO MOVIMIENTO':s.user};
  const duplicate=await sql.begin(async tx=>{
   const conflict=await patientConflict(tx,p);if(conflict)return conflict;
   await saveCasePayload(p,tx);
   if(requirements?.length)await saveCaseRequirements(tx,id,0,requirements,stamp,s.user||'');
   await tx.unsafe("insert into qx_program_pending(case_id,prior_day,prior_time,prior_room,reason,pending_at) values($1,'','','','Ingreso sin programación',$2)",[id,stamp]);
   await (localSite.getStore()?.raw||tx).unsafe('insert into '+ident(DB_SCHEMA)+'.qx_program_patient(document,name,phone,sex,document_type) values($1,$2,$3,$4,$5) on conflict(document) do nothing',[document,p['PACIENTE'],p['TELÉFONO'],p['SEXO'],documentType||'']);
 await saveAffiliation(localSite.getStore()?.raw||tx,ident(DB_SCHEMA)+'.qx_program_patient',p['DOCUMENTO'],b.affiliation);
   return null;
  });
  if(duplicate)return json({error:duplicate},409);
  await outbox('PACIENTE',id,'CREAR',p);await audit(s,'INGRESAR PENDIENTE','PROGRAMACIÓN',id,'Sin hora ni quirófano asignados');
  return json({ok:true,id,pending:true,case:limited?undefined:mapClinicalCase(p),requirementsVersion:requirements===undefined?undefined:requirements.length?1:0},201);
 }const support=validateSurgicalSupport(b);if(support.error)return json({error:support.error},400);const printFields=validateProgramPrintFields(b);if(printFields.error)return json({error:printFields.error},400);const appointment=validateProgrammingAppointment(b);if(appointment.error)return json({error:appointment.error},400);const pcfg=await operationalConfig();if(b.qno&&!pcfg.qnos.includes(String(b.qno).trim().toUpperCase()))return json({error:"QNO no habilitado."},400);if(!b.fecha||!b.hora||!b.documento||!b.paciente||!b.procedimiento)return json({error:"Fecha, hora, documento, paciente y procedimiento son obligatorios."},400);if(!isProgramDay(String(b.fecha))||!Number.isFinite(programMinute(String(b.hora))))return json({error:"Fecha u hora de cirugía inválida."},400);const id="QX-"+String(b.fecha).replace(/-/g,"")+"-"+randomBytes(4).toString("hex").toUpperCase(),track="SEG-"+String(b.fecha).replace(/-/g,"")+"-"+randomBytes(3).toString("hex").toUpperCase(),token=await uniqueTrackingToken();const p={...support.payload,...printFields.payload,...vitals.patch,"ID CASO":id,"FECHA CIRUGÍA":safeDate(b.fecha),"HORA PROGRAMADA":String(b.hora).slice(0,5),"DOCUMENTO":String(b.documento).trim(),"TIPO DOCUMENTO PACIENTE":documentType||"","TELÉFONO":String(b.telefono||"").trim(),"PACIENTE":String(b.paciente).trim().toUpperCase(),"EDAD":b.edad||"","SEXO":b.sexo||"","PROCEDIMIENTO":String(b.procedimiento).trim().toUpperCase(),"ESPECIALIDAD":String(b.especialidad||"").trim().toUpperCase(),"ESPECIALISTA":String(b.especialista||"").trim().toUpperCase(),"SALA / QNO":String(b.qno||"").toUpperCase(),"ESTADO ACTUAL":"PROGRAMADO","OBSERVACIONES":b.observaciones||"","TIPO DE ATENCIÓN":b.tipoAtencion||"","CAMA / UBICACIÓN PROGRAMADA":b.cama||"","FECHA CITA POP":appointment.fechaCitaPop,"HORA CITA POP":appointment.horaCitaPop,"CUPS":b.cups||"","UVR":b.uvr||"","TIEMPO QX ESTIMADO (MIN)":b.tiempoQx||"","RECURSOS / ALERTAS PREQUIRÚRGICAS":b.recursos||"","CÓDIGO SEGUIMIENTO":track,"TOKEN SEGUIMIENTO":token,"CREADO SEGUIMIENTO":nowBog(),"FUENTE DE PROGRAMACIÓN":"RAILWAY","ÚLTIMA ACTUALIZACIÓN WEB":nowBog()};const conflict=await sql.begin(async tx=>{
 const db=tx as unknown as typeof sql;
 await db.unsafe("lock table qx_cases in share row exclusive mode");
 await db.unsafe("lock table qx_program_slot in share mode");
 Object.assign(p,admissionFields(p['FECHA CIRUGÍA'],p['HORA PROGRAMADA']));
 const assignment=await resolveScheduledSurgeon(db,mapCase(p));
 if(assignment.error)return assignment.error;
 if(assignment.slot){p["ESPECIALISTA"]=assignment.slot.specialist;p["ESPECIALIDAD"]=assignment.slot.specialty||p["ESPECIALIDAD"];}
 const reason=await patientConflict(db,p)||await schedulingConflict(db,mapCase,mapCase(p))||await crossConflict(db,mapCase(p));if(reason)return reason;
 await saveCasePayload(p,db);
 if(requirements?.length)await saveCaseRequirements(db,id,0,requirements,nowBog(),s.user||'');
 await (localSite.getStore()?.raw||db).unsafe('insert into '+ident(DB_SCHEMA)+'.qx_program_patient(document,name,phone,sex,document_type) values($1,$2,$3,$4,$5) on conflict(document) do nothing',[p['DOCUMENTO'],p['PACIENTE'],p['TELÉFONO'],String(p['SEXO']),documentType||'']);
 await saveAffiliation(localSite.getStore()?.raw||db,ident(DB_SCHEMA)+'.qx_program_patient',p['DOCUMENTO'],b.affiliation);
 return null;
});if(conflict)return json({error:conflict},409);await outbox("PACIENTE",id,"CREAR",p);await audit(s,"CREAR PACIENTE","PROGRAMACIÓN",id,"Nuevo paciente");const notice=await autoNotifyCompanion(s,id,"PROGRAMADO");const [item]=await enrichProgramPrint(sql,[{...(notice||mapCase(p)),...caseClinicalFields(p,nowBog().slice(0,10))}]);return json({ok:true,id,trackingCode:track,case:item,requirementsVersion:requirements===undefined?undefined:requirements.length?1:0})}
 if(url.pathname==="/api/bulk"&&req.method==="POST")return json({error:"La carga masiva ya no está disponible. Programe cada caso en la agenda."},410);
 if(url.pathname==="/api/profilaxis-catalog"){
    if(!hasPermission(permissions,"PROFILAXIS_PREQX"))return permissionDenied("PROFILAXIS_PREQX");
    const q=norm(url.searchParams.get("q")||""),esp=norm(url.searchParams.get("especialidad")||"");
    const rr=await sql.unsafe("select payload from qx_prophylaxis_rules where upper(coalesce(payload->>'ESTADO',''))='ACTIVO' and upper(coalesce(payload->>'APROBACION','REVISADO'))='REVISADO' order by row_order");
    let rows=rr.map(x=>x.payload);
    if(esp)rows=rows.filter(r=>norm(r["ESPECIALIDAD"])===esp);
    rows=rows.map(r=>({r,score:profSearchScore(q,r)})).filter(x=>x.score>0).sort((a,b)=>b.score-a.score).map(x=>x.r);
    return json({specialties:[...new Set(rr.map(x=>x.payload?.ESPECIALIDAD).filter(Boolean))].sort(),rows:rows.slice(0,100).map(r=>({id:r["ID REGLA"]||"",especialidad:r["ESPECIALIDAD"]||"",procedimiento:r["PROCEDIMIENTO"]||"",cups:r["CUPS / GRUPO"]||"",similares:r["TÉRMINOS SIMILARES / SINÓNIMOS"]||"",antibiotico:r["ANTIBIÓTICO PRIMERA ELECCIÓN"]||"",dosis:r["DOSIS ADULTO"]||"",momento:r["MOMENTO ADMINISTRACIÓN"]||"",consideraciones:r["AJUSTES / CONSIDERACIONES"]||"",fuente:r["FUENTE DOCUMENTAL"]||"",version:r["VERSIÓN"]||"",dilucion:r["DILUCIÓN (FARMACIA)"]||"",administracion:r["ADMINISTRACIÓN (FARMACIA)"]||"",interacciones:r["INTERACCIONES (FARMACIA)"]||"",efectosAdversos:r["EFECTOS ADVERSOS (FARMACIA)"]||""}))})
  }
 if(url.pathname==="/api/profilaxis"||url.pathname==="/api/profilaxis/indicadores"){const aggregate=url.pathname.endsWith("/indicadores"),permission=aggregate?"SEGURIDAD_PACIENTE_GESTIONAR":"PROFILAXIS_PREQX";if(!hasPermission(permissions,permission))return permissionDenied(permission);const rows=(await casesFor(url.searchParams.get("date")||"")).filter(x=>x.prof||x.profHora||x.clasif||x.antibiotico),m={total:rows.length,registrada:0,noRegistrada:0,pendiente:0,conMedicamento:0,conTiempo:0};const out=rows.map(x=>({paciente:x.paciente,procedimiento:x.procedimiento,administrada:x.prof,medicamento:x.antibiotico,dosis:x.profDosis,hora:x.profHora,minutos:x.profMin,clasificacion:x.clasif}));out.forEach(r=>{const a=norm(r.administrada);if(["SI","SÍ"].includes(a))m.registrada++;else if(a==="NO")m.noRegistrada++;else m.pendiente++;if(r.medicamento)m.conMedicamento++;if(r.minutos!==null&&r.minutos!==undefined&&String(r.minutos)!=="")m.conTiempo++});return json(aggregate?{metrics:m}:{rows:out,metrics:m})}
 if(url.pathname==="/api/postop"){if(!hasPermission(permissions,"CUIDADOS_POSTOP"))return permissionDenied("CUIDADOS_POSTOP");const base=(await casesFor(url.searchParams.get("date")||"")).filter(r=>r.operado),rows=base.map(r=>({paciente:r.paciente,procedimiento:r.procedimiento,estado:r.estado,destino:r.destino,salida:r.salida,observacion:r.observacionEgreso,codigo:r.codigo})),m={total:rows.length,alta:0,hospitalizacion:0,recuperacion:0,conSeguimiento:0,pendientes:0};rows.forEach(r=>{const d=norm(r.destino||r.estado);if(d==="ALTA")m.alta++;if(d==="HOSPITALIZACION")m.hospitalizacion++;if(r.estado==="RECUPERACIÓN")m.recuperacion++;if(r.codigo)m.conSeguimiento++;else m.pendientes++});return json({rows,metrics:m})}
 if(url.pathname==="/api/coord"){if(!hasPermission(permissions,"COORDINACION_VER"))return permissionDenied("COORDINACION_VER");const rows=await casesFor(url.searchParams.get("date")||""),m=metrics(rows),by={};rows.forEach(r=>{const k=r.especialidad||"SIN ESPECIALIDAD";if(!by[k])by[k]={especialidad:k,total:0,operados:0,cancelados:0};by[k].total++;if(r.operado)by[k].operados++;if(r.estado==="CANCELADO")by[k].cancelados++});return json({metrics:m,specialties:Object.values(by).sort((a,b)=>b.total-a.total)})}
 if(url.pathname==="/api/mci"){if(!hasPermission(permissions,"INDICADORES_VER"))return permissionDenied("INDICADORES_VER");const date=safeDate(url.searchParams.get("date")||""),y=Number(date.slice(0,4)),m=Number(date.slice(5,7)),mes=monthName(m);const sum=await sql.unsafe("select payload from qx_reporting_rows where dataset='RESUMEN ANUAL' and payload->>'Mes'=$1 order by row_order limit 1",[mes]);const base=await sql.unsafe("select payload from qx_reporting_rows where dataset=$1 and payload->>'Mes'=$2 order by row_order",["BASE ANUAL "+y,mes]);const x=sum[0]?.payload||{};return json({metrics:{mes,meta:x["Meta"]||"0",programadas:x["Programadas netas"]||"0",ejecutadas:x["Ejecutadas"]||"0",cumplimiento:x["Cumplimiento"]||"—",tasaRealizacion:x["Tasa realización"]||"—",brecha:x["Brecha"]||"0",proyeccion:x["Proyección"]||"—",estado:x["Estado"]||"SIN DATOS"},daily:base.map(z=>{const p=z.payload;return{fecha:p["Fecha"]||"",dia:p["Día"]||"",qxDisponibles:p["Qx disponibles"]||"",metaDiaria:p["Meta diaria"]||"",programadas:p["Cirugías programadas netas"]||"",ejecutadas:p["Cirugías ejecutadas"]||"",cumple:p["Cumple meta diaria"]||"",diferencia:p["Diferencia vs meta diaria"]||"",acumulado:p["Acumulado mensual"]||""}})})}
 if(url.pathname==="/api/reinterventions"){if(!hasPermission(permissions,"REINTERVENCIONES_REVISAR"))return permissionDenied("REINTERVENCIONES_REVISAR");const date=safeDate(url.searchParams.get("date")||""),end=new Date(date+"T12:00:00Z"),start=new Date(end.getTime()-30*86400000),a=start.toISOString().slice(0,10);const r=await sql.unsafe("select payload from qx_cases where surgery_date>=$1 and surgery_date<=$2 order by document,surgery_date",[a,date]);const list=r.map(x=>mapCase(x.payload)),by={};list.forEach(x=>{if(x.documento)(by[x.documento]||(by[x.documento]=[])).push(x)});const rows=[];Object.values(by).forEach(arr=>{for(let i=1;i<arr.length;i++){const p=arr[i-1],n=arr[i],d=Math.round((new Date(n.fecha)-new Date(p.fecha))/86400000);if(d>=0&&d<30)rows.push({paciente:n.paciente,documento:n.documento,fechaPrevia:p.fecha,fechaNueva:n.fecha,dias:d,especialidad:n.especialidad})}});return json({total:rows.length,reviewed:0,pending:rows.length,rows})}
 if(url.pathname==="/api/download"){if(!hasPermission(permissions,"DESCARGAS"))return permissionDenied("DESCARGAS");const date=safeDate(url.searchParams.get("date")||""),period=String(url.searchParams.get("period")||"DIA").toUpperCase(),type=String(url.searchParams.get("type")||"PROGRAMACION").toUpperCase();let rows;if(period==="MES"){const ym=date.slice(0,7),r=await sql.unsafe("select payload from qx_cases where left(surgery_date,7)=$1 order by surgery_date,surgery_time",[ym]);rows=r.map(x=>mapCase(x.payload))}else rows=await casesFor(date);if(type==="ACTIVOS")rows=rows.filter(x=>!["ALTA","HOSPITALIZACIÓN","CANCELADO"].includes(x.estado));if(type==="EJECUTADAS")rows=rows.filter(x=>x.operado);if(type==="FINALIZADOS")rows=rows.filter(x=>["ALTA","HOSPITALIZACIÓN"].includes(x.estado));if(type==="CANCELADOS")rows=rows.filter(x=>x.estado==="CANCELADO");const dlCfg=await operationalConfig();if(dlCfg.qnos.includes(type))rows=rows.filter(x=>norm(x.qno)===norm(type));let headers=["Fecha","Hora","Paciente","Documento","Procedimiento","Especialidad","Especialista","QNO","Estado","Tipo atención","Observaciones"],data=rows.map(x=>[x.fecha,x.hora,x.paciente,x.documento,x.procedimiento,x.especialidad,x.especialista,x.qno,x.estado,x.tipoAtencion,x.observaciones]);if(type==="TIEMPOS_QNO"){headers=["Fecha","Hora","Paciente","QNO","Prepa→QNO (min)","QNO→Recuperación (min)","Tiempo muerto QNO (min)"];data=rows.map(x=>[x.fecha,x.hora,x.paciente,x.qno,x.tPrepa,x.tQnoRec,x.tMuerto])}if(type==="PROFILAXIS"){headers=["Fecha","Hora","Paciente","Documento","QNO","Administrada","Medicamento","Hora profilaxis","Minutos a incisión","Clasificación"];data=rows.map(x=>[x.fecha,x.hora,x.paciente,x.documento,x.qno,x.prof,x.antibiotico,x.profHora,x.profMin,x.clasif])}const csv=[headers,...data].map(r=>r.map(csvCell).join(",")).join("\n"),name="Cirugia_"+type.replace(/\s+/g,"_")+"_"+date+".csv";await audit(s,"DESCARGA","REPORTES","",type+" "+period);return new Response("\ufeff"+csv,{headers:{"content-type":"text/csv; charset=utf-8","content-disposition":"attachment; filename=\""+name+"\"","x-filename":name,"cache-control":"no-store"}})}
 return json({error:"Not found"},404);
 }
}catch(error){console.error('request_failed',error?.code||error?.name||'error');return json({error:error?.status?error.message:'No se pudo completar la acción. Intente nuevamente.'},error?.status||500)} }});
console.log("QX360 6.0.0 r6",PORT,"push",PUSH_READY?"enabled":"disabled","storage","domain-separated");
