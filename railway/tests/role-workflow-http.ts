// Standalone on a disposable, in-memory PGlite database:
// bun run tests/role-workflow-http.ts
import assert from 'node:assert/strict';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mock} from 'bun:test';
import {jsPDF} from 'jspdf';
import * as XLSX from '@e965/xlsx';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const PORT='18867';
const DEMO_PIN='SoloSimulacro37';
const schema='qx_simulation';
mock.module('postgres',()=>({default:(_url,options)=>{
 const adapter=pgliteAdapter(engine);
 const ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter,async unsafe(sql,args=[]){await ready;return adapter.unsafe(sql,args)},async begin(cb){await ready;return adapter.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fake@localhost/never-connect',DATA_MODE:'SIMULATED',DB_SCHEMA:schema,DEMO_ADMIN_PIN:DEMO_PIN,PORT,AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
for(const k of ['QX_RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[k];
const base='http://127.0.0.1:'+PORT;
const localFetch=globalThis.fetch;
globalThis.fetch=((input,opts)=>{const url=typeof input==='string'||input instanceof URL?String(input):input.url;assert.equal(new URL(url).origin,base,'Sin tráfico externo');return localFetch(input,opts);}) as typeof fetch;
await import('../server.ts');
let cookie='';
async function request(path,expected=200,payload?,authenticated=true){
 const response=await fetch(base+path,{headers:{'content-type':'application/json',...(authenticated&&cookie?{cookie}:{})},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 const data=await response.json();
 assert.equal(response.status,expected,path+': '+JSON.stringify(data).slice(0,250));
 if(response.headers.get('set-cookie'))cookie=response.headers.get('set-cookie')!.split(';')[0];
 return data as any;
}
try{
 const document='FICT-QX-INTEGRAL-01',name='PERSONA FICTICIA SIMULACRO',procedure='PROCEDIMIENTO FICTICIO SIMULACRO',surgeon='CIRUJANO FICTICIO MALLA',chief='ENFERMERÍA FICTICIA';
 const day=new Date(Date.now()+10*86400000).toISOString().slice(0,10);
 const pin='Ficticia987',users=new Map<string,string>(),profileNames=new Map<string,string>(),png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=';
 async function login(user:string,credential=pin){await request('/api/login',200,{user,pin:credential},false);users.set(user,cookie)}
 function as(user:string){const key=users.get(user);assert(key,'Missing '+user);cookie=key;}
 async function sign(user:string){as(user);await request('/api/logistics-signature',200,{name:user,document:'FICT-0001',job:'Prueba de flujo',png})}
 assert.equal((await request('/health')).schema,schema);
 await request('/api/board?date='+day,401,undefined,false);
 await login('demo',DEMO_PIN);
 await request('/api/roles',200,{id:'ENFERMERIA_DEMO',nombre:'Enfermería ficticia',permisos:['OPERACION_VER','OPERACION_FLUJO','OPERACION_GESTIONAR','PASP_LLAMADAS_REGISTRAR','CUIDADOS_POSTOP']});
 for(const [user,rol,nombre,cargo] of [
  ['programacion.demo','PROGRAMACION','PROGRAMACION FICTICIA','Programador'],
  ['cirujano.demo','ESPECIALISTA',surgeon,'CIRUGÍA GENERAL'],
  ['enfermeria.demo','ENFERMERIA_DEMO',chief,'Enfermero'],
  ['farmacia.demo','FARMACIA','FARMACIA FICTICIA','Farmacéutico'],
  ['central.demo','CENTRAL_ESTERILIZACION','CENTRAL FICTICIA','Central'],
  ['compras.demo','COMPRAS','COMPRAS FICTICIA','Compras']
 ]) {
  profileNames.set(user,nombre);
  await request('/api/users',200,{usuario:user,rol,nombre,cargo,pin,document:'TEST-1000',documentType:'OT'});
  await login(user);
  if(rol==='ESPECIALISTA'){
   await request('/api/specialists/availability?month='+day.slice(0,7),403);
   await request('/api/change-pin',200,{currentPin:pin,newPin:'Especialista84'});
   await login(user,'Especialista84');
  }
  await request('/api/users',403);
  const own=(await request('/api/account/profile')).profile;
  assert.equal(own.documentType,'OT',rol);assert.equal(own.document,'TEST-1000',rol);
  assert.equal(own.name,nombre,rol);
  await request('/api/users/identity',403,{id:'other-profile'});
  as('demo');
 }
 as('programacion.demo');
 await request('/api/specialists/offers',201,{date:day,room:'QNO 1',start:'14:00',end:'17:00'});
 as('cirujano.demo');
 const available=(await request('/api/specialists/availability?month='+day.slice(0,7))).slots;
 assert(available.some((x:any)=>x.date===day&&!x.room));
 const bid=await request('/api/specialists/requests',201,{date:day,start:'14:00',end:'17:00'});
 as('programacion.demo');
 assert.equal((await request('/api/specialists/notifications')).total,1);
 await request('/api/specialists/decision',200,{id:bid.id,action:'approve',room:'QNO 1'});
 console.log('PASS · Superadmin crea perfiles; Programación asigna sala y aprueba postulación; especialista no elige sala ni gestiona usuarios.');
 const c=(await request('/api/patient',200,{fecha:day,hora:'15:00',documento:document,paciente:name,procedimiento:procedure,qno:'QNO 1',cups:'123456',tiempoQx:'60',medicoOrdenante:'ORDENANTE FICTICIO',equipos:'Torre ficticia conservada',procedimientosAdicionales:[{cups:'001234',procedimiento:'PROCEDIMIENTO ADICIONAL FICTICIO',lateralidad:'No aplica'}]})).case;
 assert.equal(c.especialista,surgeon);
 const previous=(await request('/api/programming/publication?date='+day)).publication;assert.equal(previous,null);
 await request('/api/programming/publication',201,{date:day,expectedRevision:0});
 const pub=(await request('/api/programming/publication?date='+day)).publication;assert.equal(pub.revision,1);assert(pub.rows.some(row=>row.id===c.id||row.procedimiento===procedure));
 as('demo');
 const draftBasket=await request('/api/baskets/catalog',200,{name:'Urología ficticia',specialty:'Urología',expectedVersion:0,active:false,cups:['001234'],items:[]});
 await request('/api/baskets/format',200,{code:'DEMO',version:'BORRADOR',publishedDate:'2026-12-15'});
 as('programacion.demo');assert(!(await request('/api/baskets/catalog')).rows.some(r=>r.id===draftBasket.id));
 await request('/api/baskets/catalog',403,{name:'No autorizado',specialty:'Simulación',expectedVersion:0,items:[]});
 as('demo');
 await request('/api/baskets/catalog',400,{id:draftBasket.id,name:'Urología ficticia',specialty:'Urología',expectedVersion:1,active:true,items:[]});
 const configured=await request('/api/baskets/catalog',200,{id:draftBasket.id,name:'Urología ficticia',specialty:'Urología',expectedVersion:1,active:true,cups:['001234'],items:[{group:'Insumos médico-quirúrgicos',name:'Jeringa de 5 mL',unit:'unidad',quantity:10}]});
 as('programacion.demo');
 const caseBasket=await request('/api/baskets/case?id='+c.id);assert.equal(caseBasket.procedures.length,2);
 const assign={id:c.id,expectedRevision:0,basket:configured.id,version:configured.version,extra:[{group:'Insumos médico-quirúrgicos',name:'Guante de prueba',unit:'par',quantity:2}]};
 await request('/api/baskets/case',400,assign);
 await request('/api/baskets/case',400,{...assign,principalCups:'999999'});
 await request('/api/baskets/case',200,{...assign,principalCups:'001234'});
 assert.deepEqual(await request('/api/baskets/send',200,{day}),{sent:1,already:0,skipped:0});
 assert.deepEqual(await request('/api/baskets/send',200,{day}),{sent:0,already:1,skipped:0});
 as('farmacia.demo');
 const basketInbox=await request('/api/baskets/inbox?day='+day);assert.equal(basketInbox.rows.length,1);assert(!Object.hasOwn(basketInbox.rows[0],'document'));
 const folio=basketInbox.rows[0].id,sheetBasket=(await request('/api/baskets/sheet?id='+folio)).sheet;
 assert.equal(sheetBasket.surgeon,surgeon);assert.notEqual(sheetBasket.surgeon,'ORDENANTE FICTICIO');
 assert.deepEqual([sheetBasket.document,sheetBasket.hour,sheetBasket.principalCups,sheetBasket.items[0].quantity,sheetBasket.extras[0].quantity],[document,'15:00','001234',10,2]);
 as('central.demo');
 await request('/api/baskets/inbox?day='+day,403);
 await request('/api/baskets/sheet?id='+folio,403);
 const centralProgram=await request('/api/pharmacy/program?day='+day);assert(centralProgram.rows.some(r=>r.caseId===c.id));
 as('compras.demo');await request('/api/baskets/sheet?id='+folio,403);
 as('demo');
 await request('/api/baskets/catalog',200,{id:configured.id,name:'Urología ficticia',specialty:'Urología',expectedVersion:configured.version,active:true,cups:['001234'],items:[{group:'Insumos médico-quirúrgicos',name:'Jeringa de 5 mL',unit:'unidad',quantity:12}]});
 as('farmacia.demo');assert.equal((await request('/api/baskets/sheet?id='+folio)).sheet.items[0].quantity,10);
 console.log('PASS · Canastas: CUPS principal explícito, cantidad aprobada, envío sin duplicados, acceso Farmacia, y Central conserva programa separado.');
 as('cirujano.demo');
 const portal=await request('/api/specialists/program?month='+day.slice(0,7));
 assert(portal.program.some((x:any)=>x.patient===name));
 await request('/api/board?date='+day,403);
 await request('/api/turn-chief-options',403);
 await request('/api/specialists/cancel-request',201,{id:bid.id,reason:'Motivo ficticio'});
 as('programacion.demo');
 assert.equal((await request('/api/specialists/notifications')).total,1);
 await request('/api/specialists/cancel-decision',200,{id:bid.id,action:'reject',reason:'Hora conservada para prueba'});
 await request('/api/programming/print',200,{mode:'schedule',ref:day});
 as('demo');
 const report=await request('/api/download?type=PROGRAMACION&period=DIA&date='+day);
 const sheet=report.sections.at(-1);
 assert(sheet.rows.some((row:any)=>row.includes(name)));
 const wb=XLSX.utils.book_new(),ws=XLSX.utils.aoa_to_sheet([sheet.headers,...sheet.rows]);
 XLSX.utils.book_append_sheet(wb,ws,'Programa');
 const workbook=XLSX.write(wb,{bookType:'xlsx',type:'buffer'});
 const roundTrip=XLSX.read(workbook,{type:'buffer'});
 assert(XLSX.utils.sheet_to_csv(roundTrip.Sheets.Programa).includes(name));
 assert(XLSX.utils.sheet_to_csv(ws).includes(name));
 const approved=(await request('/api/programming/publication?date='+day+'&format=FR-CE-002')).publication;
 assert.equal(approved.rows[0].documento,document);
 console.log('PASS · Programa publicado, datos de programa aprobados, datos de descarga por HTTP, vista propia y cancelación de turno notificada y resuelta.');
 await sign('programacion.demo');
 const requirements=await request('/api/programming/materials',200,{id:c.id,expectedVersion:0,items:[
  ...['Material','Insumo','Medicamento'].map(type=>({type,description:type+' ficticio',quantity:1,unit:'unidad',destination:'Farmacia'})),
  {type:'Insumo',description:'Compra ficticia',quantity:1,unit:'unidad',destination:'Compras'},
  {type:'Instrumental',description:'Caja ficticia',quantity:1,unit:'unidad',destination:'Central de Esterilización'}
 ]});
 const evidence=new jsPDF();evidence.text('Soporte logístico sintético',15,15);
 const f=new FormData();f.set('caseId',c.id);f.set('context','LOGISTICS_SUPPORT');f.set('category','CENTRAL');
 f.set('file',new Blob([evidence.output('arraybuffer')],{type:'application/pdf'}),'soporte-sintetico.pdf');
 const uploaded=await fetch(base+'/api/attachment',{method:'POST',headers:{cookie},body:f});
 assert.equal(uploaded.status,200);
 const supportId=(await uploaded.json()).id;
 assert.equal((await request('/api/pharmacy/supports?case='+c.id)).rows[0].id,supportId);
 assert(!(await request('/api/programming/case-files?case='+c.id)).files.some((r:any)=>r.id===supportId));
 const plan=await request('/api/pharmacy/batch?category=CENTRAL&publishedOnly=true&savedOnly=true&day='+day);
 assert.equal(plan.cases.find((r:any)=>r.id===c.id).supports[0].id,supportId);
 await request('/api/pharmacy/send',409,{id:c.id,version:requirements.version,day:'2027-01-31',savedOnly:true});
 await request('/api/pharmacy/send',400,{id:c.id,version:requirements.version,category:'DESCONOCIDA'});
 await request('/api/pharmacy/send',400,{id:c.id,version:requirements.version,destinations:['CENTRAL','CENTRAL']});
 const two=await request('/api/pharmacy/send',200,{id:c.id,version:requirements.version,destinations:['CENTRAL','COMPRAS']});
 assert.deepEqual(two.sent,['CENTRAL','COMPRAS']);
 as('farmacia.demo');assert.equal((await request('/api/pharmacy/notifications')).unread,0);
 as('programacion.demo');
 const three=await request('/api/pharmacy/send',200,{id:c.id,version:requirements.version,destinations:['CENTRAL','COMPRAS','FARMACIA']});
 assert.deepEqual(three.sent.sort(),['INSUMOS','MATERIALES','MEDICAMENTOS']);
 assert.deepEqual((await request('/api/pharmacy/send',200,{id:c.id,version:requirements.version,destinations:['FARMACIA','CENTRAL','COMPRAS']})).sent,[]);
 const preview=await request('/api/pharmacy/batch?category=CENTRAL&day='+day);
 assert.equal(preview.cases.length,1);
 await request('/api/pharmacy/batch',200,{category:'CENTRAL',day,token:preview.token});
 for(const [user,category] of [['farmacia.demo','INSUMOS'],['compras.demo','COMPRAS'],['central.demo','CENTRAL']]){
  as(user);
  const counts=await request('/api/pharmacy/notifications');assert(counts.unread>=1);
  const {rows}=await request('/api/pharmacy/inbox?category='+category);
  const row=rows.find((x:any)=>x.caseId===c.id&&!x.referralCategory);assert(row?.canReceive);
  if(category!=='COMPRAS')await request('/api/pharmacy/refer',409,{id:row.id});
  await request('/api/pharmacy/status',409,{id:row.id,previous:'NUEVA'});
  await sign(user);
  await request('/api/pharmacy/status',200,{id:row.id,previous:'NUEVA'});
  const doc=(await request('/api/pharmacy/document?id='+row.id)).row;
  if(category==='CENTRAL'){
   assert.equal(doc.supports[0].id,supportId);
   const download=await fetch(base+'/api/pharmacy/support?request='+row.id+'&id='+supportId,{headers:{cookie}});
   assert.equal(download.status,200);assert((await download.text()).startsWith('%PDF'));
   const denied=await fetch(base+'/api/pharmacy/support?request='+row.id+'&id='+supportId,{headers:{cookie:users.get('farmacia.demo')!}});
   assert.equal(denied.status,404);
  }else assert.deepEqual(doc.supports,[]);
  assert.equal(doc.sentSignature.name,profileNames.get('programacion.demo'));
  assert.equal(doc.receiptSignature.name,profileNames.get(user));
  assert.equal(doc.sentSignature.document,'TEST-1000');assert.equal(doc.sentSignature.documentType,'OT');
  assert.equal(doc.receiptSignature.document,'TEST-1000');assert.equal(doc.receiptSignature.documentType,'OT');
  await request('/api/pharmacy/status',400,{id:row.id,previous:'EN_GESTION',arrivalDate:'2026-02-31'});
  if(category!=='CENTRAL')await request('/api/pharmacy/status',400,{id:row.id,previous:'EN_GESTION',supplier:'No corresponde'});
  const details={observation:'Gestión logística ficticia',arrivalDate:day,...(category==='CENTRAL'?{supplier:'Proveedor ficticio'}:{})};
  await request('/api/pharmacy/status',200,{id:row.id,previous:'EN_GESTION',...details});
  const closed=(await request('/api/pharmacy/document?id='+row.id)).row;
  assert.equal(closed.status,'GESTIONADA');
  assert((await request('/api/pharmacy/inbox?category='+category+'&status=GESTIONADA')).rows.some((x:any)=>x.id===row.id));
  assert.equal(closed.closureNote,details.observation);assert.equal(closed.arrivalDate,details.arrivalDate);
  assert.equal(closed.receiptSignature.name,profileNames.get(user));
  if(category==='CENTRAL')assert.equal(closed.closureSupplier,'Proveedor ficticio');
  if(category!=='COMPRAS'){
   const ref=(await request('/api/pharmacy/inbox?category='+category)).rows.find((x:any)=>x.id===row.id);
   assert(ref.canRefer);
   assert.equal((await request('/api/pharmacy/refer',200,{id:row.id,note:'Cotización ficticia '+category})).sent,true);
   assert.equal((await request('/api/pharmacy/refer',200,{id:row.id})).sent,false);
   const linked=(await request('/api/pharmacy/inbox?category='+category)).rows.find((x:any)=>x.id===row.id);
   assert(linked.referred);assert(!linked.canRefer);assert.equal(linked.status,'GESTIONADA');
  }
  const program=await request('/api/pharmacy/program?day='+day);
  assert(program.rows.some((x:any)=>x.caseId===c.id));assert(!JSON.stringify(program).includes(document)&&!JSON.stringify(program).includes(name));
 }
 as('central.demo');await request('/api/pharmacy/inbox?category=MEDICAMENTOS',403);
 as('farmacia.demo');await request('/api/pharmacy/inbox?category=CENTRAL',403);
 as('compras.demo');
 const purchases=(await request('/api/pharmacy/inbox?category=COMPRAS')).rows.filter((x:any)=>x.caseId===c.id&&!x.superseded);
 assert.deepEqual(purchases.map((x:any)=>x.referralCategory).sort(),['','CENTRAL','INSUMOS']);
 for(const referral of purchases.filter((x:any)=>x.referralCategory)){
  assert.equal(referral.eventType,'REMITIDA');assert(referral.referredFrom);
  const trace=(await request('/api/pharmacy/document?id='+referral.id)).row;
  assert.match(trace.referralNote,/Cotización ficticia/);
  assert.equal(trace.sentSignature.name,profileNames.get(referral.referralCategory==='CENTRAL'?'central.demo':'farmacia.demo'));
  assert.equal(trace.sentSignature.documentType,'OT');
  await request('/api/pharmacy/refer',403,{id:referral.id});
 }
 as('farmacia.demo');await request('/api/pharmacy/refer',403,{id:purchases.find((x:any)=>!x.referralCategory).id});
 as('enfermeria.demo');await request('/api/pharmacy/notifications',403);
 await request('/api/programming/materials',403,{});
 const operativeCase=(await request('/api/board?date='+day)).rows.find((x:any)=>x.id===c.id);
 assert(operativeCase);
 assert.equal(operativeCase.casaComercial,'Proveedor ficticio');assert.equal(operativeCase.instrumental,'Caja ficticia');
 assert.equal(operativeCase.equipos,'Torre ficticia conservada');
 as('programacion.demo');
 await request('/api/programming/move',200,{id:c.id,originalDate:day,originalTime:'15:00',originalRoom:'QNO 1',date:day,time:'15:15',room:'QNO 1'});
 as('compras.demo');
 const moved=(await request('/api/pharmacy/inbox?category=COMPRAS')).rows.filter((x:any)=>x.caseId===c.id&&!x.superseded);
 assert.deepEqual(moved.map((x:any)=>x.referralCategory).sort(),['','CENTRAL','INSUMOS']);
 assert(moved.every((x:any)=>x.eventType==='REPROGRAMADA'&&x.fromHour==='15:00'&&x.hour==='15:15'));
 console.log('PASS · Envío a dos/tres destinos, gestión y remisiones firmadas; se conservan compras directas sin duplicados.');
 const paspDay='2026-10-14';
 as('programacion.demo');
 await request('/api/programming/grid',200,{date:paspDay,room:'QNO 1',specialist:surgeon,specialty:'CIRUGÍA GENERAL',start:'14:00',end:'17:00'});
 const historicProcedure='PROCEDIMIENTO HISTÓRICO FICTICIO';
 const historic=(await request('/api/patient',200,{fecha:paspDay,hora:'15:00',documento:document,paciente:name,procedimiento:historicProcedure,qno:'QNO 1',cups:'123462',tiempoQx:'60'})).case;
 await request('/api/programming/publication',201,{date:paspDay,expectedRevision:0});
 as('enfermeria.demo');
 await request('/api/case/finish',409,{id:historic.id,destino:'ALTA',jefeTurno:chief});
 const chiefRows=(await request('/api/turn-chief-options')).rows;
 assert.deepEqual(chiefRows.map((r:any)=>({name:r.name,job:r.job})),[{name:chief,job:'Enfermero'}]);
 const chiefId=chiefRows[0].id;
 await request('/api/case/move',400,{id:historic.id,destino:'PREPARACIÓN',jefeTurno:chief,jefeUsuarioId:'USR-NOEXISTE'});
 for(const state of ['PREPARACIÓN','QUIRÓFANO','RECUPERACIÓN']){
  const x=await request('/api/case/move',200,{id:historic.id,destino:state,jefeTurno:'Texto ignorado',jefeUsuarioId:chiefId});assert.equal(x.estado,state);
 }
 assert.equal((await request('/api/case/finish',200,{id:historic.id,destino:'ALTA',jefeTurno:chief})).estado,'ALTA');
 const look=await request('/api/tracking?code='+encodeURIComponent(historic.token),200,undefined,false);
 assert(!JSON.stringify(look).includes(document));assert(!JSON.stringify(look).includes(historicProcedure));
 const e=(await request('/api/pasp/episodes')).episodes.find((episode:any)=>episode.sourceCaseId===historic.id);
 assert(e,'La ficha se crea al dar el alta, sin registro manual.');
 assert.equal(e.call1.scheduledDate,'2026-10-15');
 const call={episodeId:e.id,expectedVersion:e.version,number:1,realDate:'2026-10-15',time:'09:00',realDateReason:'Ensayo ficticio de registro histórico',contactResult:'Sí',clinical:{feelsWell:'Sí',painControlled:'Sí',painScore:'2',fever:'No'},classification:'Evolución esperada',conduct:'Educación y seguimiento',extra:{identityVerified:true,authorizationConfirmed:true,respondent:'Usuario ficticio',contactMedium:'Llamada telefónica'}};
 const callFirst=(await request('/api/pasp/calls',200,call)).episode;
 assert.equal(callFirst.call2.scheduledDate,'2026-10-19');
 await request('/api/pasp/calls',200,{...call,number:2,realDate:'2026-10-19',expectedVersion:callFirst.version});
 as('demo');
 const all=await request('/api/pasp/print/consolidated?from='+paspDay+'&to='+paspDay);
 assert.equal(all.totals.episodes,1);assert(!JSON.stringify(all).includes(document));
 const one=await request('/api/pasp/print/episodes/'+e.id);assert.equal(one.episode.calls.length,2);assert.equal(one.episode.documentNumber,document);
 (globalThis as any).jspdf={jsPDF};
 await import('../public/pdf-identity.js');
 await import('../public/pasp-pdf-template.js');
 await import('../public/pasp-pdf.js');
 const render=(globalThis as any).QxPaspPdf;
 for(const [pdf,min] of [[render.consolidated(all),1],[render.episode(one),4]] as const){
  assert(pdf.getNumberOfPages()>=min);
  assert(Buffer.from(pdf.output('arraybuffer')).subarray(0,5).equals(Buffer.from('%PDF-')));
 }
 console.log('PASS · Renderizadores reales: PDFs PASP consolidado e individual; contenido CSV y XLSX recuperado tras serializar.');
 const captured=new Uint8Array(await (await engine.dumpDataDir()).arrayBuffer());
 const key=randomBytes(32),nonce=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,nonce);
 cipher.setAAD(Buffer.from('SIMULACRO QX v1'));
 const encrypted=Buffer.concat([cipher.update(captured),cipher.final()]);const tag=cipher.getAuthTag();
 const decrypt=(archive)=>{const d=createDecipheriv('aes-256-gcm',key,nonce);d.setAAD(Buffer.from('SIMULACRO QX v1'));d.setAuthTag(tag);return Buffer.concat([d.update(archive),d.final()]);};
 const tampered=Buffer.from(encrypted);tampered[5]^=1;assert.throws(()=>decrypt(tampered));
 const restored=new PGlite({loadDataDir:new Blob([decrypt(encrypted)])});
 try{
  const rows=await restored.query<{case_status:string,attempts:number,revision:number}>(`select
   (select payload->>'ESTADO ACTUAL' from qx_simulation.qx_cases where case_id=$1) as case_status,
   (select count(*)::int from qx_simulation.qx_pasp_calls where episode_id=$2) as attempts,
   (select count(*)::int from qx_simulation.qx_program_publication where day=$3) as revision`,[historic.id,e.id,day]);
  assert.deepEqual(rows.rows,[{case_status:'ALTA',attempts:2,revision:1}]);
 } finally {await restored.close();}
 console.log('PASÓ: malla y agenda, publicación, flujo hasta alta, seguimiento público sin identificadores, PASP, exportación y restauración cifrada simulada del mismo caso.');
 process.exit(0);
}catch(error){console.error(error);process.exit(1);}
