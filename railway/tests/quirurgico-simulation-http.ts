// Standalone on a disposable, in-memory PGlite database:
// bun run tests/quirurgico-simulation-http.ts
import assert from 'node:assert/strict';
import {randomBytes,createCipheriv,createDecipheriv} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const PORT='18829';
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
 const day='2026-10-14',document='FICT-QX-INTEGRAL-01',name='PERSONA FICTICIA SIMULACRO',procedure='PROCEDIMIENTO FICTICIO SIMULACRO',surgeon='CIRUJANO FICTICIO MALLA',chief='ENFERMERÍA FICTICIA';
 assert.equal((await request('/health')).schema,schema);
 await request('/api/board?date='+day,401,undefined,false);
 await request('/api/login',200,{user:'demo',pin:DEMO_PIN});
 await request('/api/programming/grid',200,{date:day,room:'QNO 1',specialist:surgeon,specialty:'CIRUGÍA GENERAL',start:'14:00',end:'17:00'});
 const c=(await request('/api/patient',200,{fecha:day,hora:'15:00',documento:document,paciente:name,procedimiento:procedure,qno:'QNO 1',cups:'123456',tiempoQx:'60',medicoOrdenante:'ORDENANTE FICTICIO'})).case;
 assert.equal(c.especialista,surgeon);
 const previous=(await request('/api/programming/publication?date='+day)).publication;assert.equal(previous,null);
 const before=await request('/api/board?date='+day+'&scope=operativo');
 assert.equal(before.publishedRevision,null);assert.deepEqual(before.rows,[]);
 assert((await request('/api/board?date='+day)).rows.some(x=>x.id===c.id&&!x.operationalPublished));
 await request('/api/case/move',409,{id:c.id,destino:'PREPARACIÓN',jefeTurno:chief});

 await request('/api/programming/publication',201,{date:day,expectedRevision:0});
 const pub=(await request('/api/programming/publication?date='+day)).publication;assert.equal(pub.revision,1);assert(pub.rows.some(row=>row.id===c.id||row.procedimiento===procedure));
 const operRoute='/api/board?date='+day+'&scope=operativo';
 const draftRoute='/api/board?date='+day;
 const metadata={id:c.id,jefeTurno:chief};
 const revise=(values:any)=>request('/api/patient/update',200,{id:c.id,...values});
 const movePrep=(status=200)=>request('/api/case/move',status,{...metadata,destino:'PREPARACIÓN'});
 const hasCase=async()=>(await request(operRoute)).rows.some(row=>row.id===c.id);
 await revise({paciente:'  persona  ficticia simulacro ',observaciones:'Nota logística ficticia'});
 assert(await hasCase(),'Cambios de mayúsculas/espacios y notas no retiran un caso publicado.');
 for(const [change,restore] of [
  [{documento:'FICT-QX-OTRO-DOC'},{documento:document}],
  [{paciente:'OTRO NOMBRE FICTICIO'},{paciente:name}],
  [{cups:'123458'},{cups:'123456'}],
  [{procedimiento:'OTRO PROCEDIMIENTO FICTICIO'},{procedimiento:procedure}],
  [{lateralidad:'IZQUIERDA'},{lateralidad:''}],
  [{procedimientosAdicionales:[{cups:'123459',procedimiento:'PROCEDIMIENTO ADICIONAL FICTICIO',lateralidad:'IZQUIERDA'}]},{procedimientosAdicionales:[]}]
 ]){
  await revise(change);
  assert.equal(await hasCase(),false);
  assert((await request(draftRoute)).rows.some(row=>row.id===c.id&&!row.operationalPublished));
  assert.match((await movePrep(409)).error,/identidad o el procedimiento/);
  await revise(restore);assert(await hasCase());
 }
 await revise({lateralidad:'DERECHA'});
 assert.equal(await hasCase(),false);
 await request('/api/programming/publication',201,{date:day,expectedRevision:1,reason:'Verificación de lateralidad ficticia'});
 assert(await hasCase());
 const original=(await request('/api/programming/publication?date='+day+'&revision=1')).publication;
 assert.equal(original.rows.find(row=>row.id===c.id).lateralidad,'');
 console.log('PASÓ: Operativo detecta cambios de identificación y procedimiento, conserva edición normal y exige republicar.');

 const after=(await request('/api/patient',200,{fecha:day,hora:'10:00',documento:'FICT-QX-DRAFT-02',paciente:'CASO FICTICIO NO PUBLICADO',procedimiento:'ENSAYO BORRADOR',qno:'QNO 2',cups:'123457',tiempoQx:'30'})).case;
 assert((await request('/api/board?date='+day)).rows.some(x=>x.id===after.id));
 const operational=await request('/api/board?date='+day+'&scope=operativo');
 assert.equal(operational.publishedRevision,2);assert.deepEqual(operational.rows.map(x=>x.id),[c.id]);
 await request('/api/case/move',409,{id:after.id,destino:'PREPARACIÓN',jefeTurno:chief});
 await request('/api/case/qno',409,{id:c.id,qno:'QNO 2',jefeTurno:chief});

 await request('/api/case/finish',409,{id:c.id,destino:'ALTA',jefeTurno:chief});
 for(const state of ['PREPARACIÓN','QUIRÓFANO','RECUPERACIÓN']){
  const clinical=state==='RECUPERACIÓN'?{horaIngresoQno:'14:40',horaAnestesia:'14:45',horaInicioCirugia:'15:00',horaFinCirugia:'15:45',horaFinAnestesia:'15:50',horaSalidaQno:'16:00',profilaxisAdministrada:'SÍ',antibioticoProfilaxis:'ANTIBIÓTICO FICTICIO',dosisProfilaxis:'DOSIS FICTICIA',horaProfilaxis:'16:15',profilaxisDia:'0'}:{};
  const x=await request('/api/case/move',200,{id:c.id,destino:state,jefeTurno:chief,...clinical});assert.equal(x.estado,state);
  if(state==='PREPARACIÓN'){
   await revise({lateralidad:'IZQUIERDA'});
   const mismatch=await request('/api/case/move',409,{id:c.id,destino:'QUIRÓFANO',jefeTurno:chief});
   assert.match(mismatch.error,/identidad o el procedimiento/);
   await revise({lateralidad:'DERECHA'});
  }

  if(state==='RECUPERACIÓN'){
   assert.equal(x.profMin,-75);assert.equal(x.profDosis,'DOSIS FICTICIA');
   assert.deepEqual([x.horaIngresoQno,x.horaSalidaQno],['14:40','16:00']);
  }
 }
 const prophylaxis=await request('/api/profilaxis?date='+day);
 const aggregate=await request('/api/profilaxis/indicadores?date='+day);
 assert.deepEqual(aggregate,{metrics:prophylaxis.metrics});
 assert(aggregate.metrics.conTiempo>0);
 assert.equal(prophylaxis.rows[0].dosis,'DOSIS FICTICIA');
 assert.equal(prophylaxis.rows[0].minutos,-75);
 assert.equal((await request('/api/case/finish',200,{id:c.id,destino:'ALTA',jefeTurno:chief})).estado,'ALTA');
 const look=await request('/api/tracking?code='+encodeURIComponent(c.token),200,undefined,false);
 assert(!JSON.stringify(look).includes(document));assert(!JSON.stringify(look).includes(procedure));
 const e=(await request('/api/pasp/episodes')).episodes.find(episode=>episode.sourceCaseId===c.id);
 assert(e,'El alta desde recuperación debe crear la ficha persistida.');
 assert.deepEqual(e.call1,{scheduledDate:'2026-10-15',scheduledTime:'15:45'});
 await request('/api/case/finish',409,{id:c.id,destino:'ALTA',jefeTurno:chief});
 await request('/api/pasp/episodes',409,{sourceKind:'SIMULADO',simulationConfirmed:true,surgeryConfirmed:true,sourceCaseId:c.id,surgeryDate:day,documentNumber:document,patientName:name,procedure,specialty:'CIRUGÍA GENERAL',specialist:surgeon,patientStatus:'Ambulatorio'});
 assert.equal((await request('/api/pasp/episodes')).episodes.filter(episode=>episode.sourceCaseId===c.id).length,1);
 const eDetail=(await request('/api/pasp/episodes/'+e.id)).episode;
 assert(eDetail.history.some(event=>event.action==='EPISODIO_SIMULADO_CREADO_AL_ALTA'&&event.actor==='demo'));

 const call={episodeId:e.id,expectedVersion:e.version,number:1,realDate:'2026-10-15',time:'09:00',realDateReason:'Ensayo ficticio de registro histórico',contactResult:'Sí',clinical:{feelsWell:'Sí',painControlled:'Sí',painScore:'2',fever:'No'},classification:'Evolución esperada',conduct:'Educación y seguimiento',extra:{identityVerified:true,authorizationConfirmed:true,respondent:'Usuario ficticio',contactMedium:'Llamada telefónica'}};
 const callFirst=(await request('/api/pasp/calls',200,call)).episode;
 assert.equal(callFirst.call2.scheduledDate,'2026-10-19');
 await request('/api/pasp/calls',200,{...call,number:2,realDate:'2026-10-19',expectedVersion:callFirst.version});
 const all=await request('/api/pasp/print/consolidated?from='+day+'&to='+day);
 assert.equal(all.totals.episodes,1);assert(!JSON.stringify(all).includes(document));
 const one=await request('/api/pasp/print/episodes/'+e.id);assert.equal(one.episode.calls.length,2);assert.equal(one.episode.documentNumber,document);
 // A different surgery of the same person gets an independent episode. The
 // alternate authorized move endpoint uses the saved policy and actual OR end.
 const nextDay='2026-10-16',settings=await request('/api/pasp/config');
 const scheduling={...settings.config.scheduling,firstHours:36,secondDay:7};
 await request('/api/pasp/config',200,{expectedVersion:settings.version,reason:'Política ficticia para probar fechas configuradas',config:{...settings.config,scheduling}});
 const nextCase={fecha:nextDay,hora:'08:00',documento:document,paciente:name,procedimiento:'OTRO PROCEDIMIENTO FICTICIO',qno:'QNO 1',cups:'123456',tiempoQx:'60'};
 assert.match((await request('/api/patient',409,nextCase)).error,/mismo|existe/);
 const direct=(await request('/api/patient',200,{...nextCase,cups:'123462'})).case;
 const hospital=(await request('/api/patient',200,{fecha:nextDay,hora:'09:00',documento:'FICT-HOSP',paciente:'PACIENTE HOSPITALIZACIÓN FICTICIO',procedimiento:'PROCEDIMIENTO FICTICIO',qno:'QNO 2',cups:'123456',tiempoQx:'45'})).case;
 await request('/api/programming/publication',201,{date:nextDay,expectedRevision:0});
 for(const item of [direct,hospital]){
  for(const state of ['PREPARACIÓN','QUIRÓFANO'])await request('/api/case/move',200,{id:item.id,destino:state,jefeTurno:chief});
  const destino=item.id===direct.id?'ALTA':'HOSPITALIZACIÓN';
  const result=await request('/api/case/move',200,{id:item.id,destino,jefeTurno:chief,horaInicioCirugia:item.hora,horaFinCirugia:'10:00'});
  assert.equal(result.estado,destino);
 }
 const enrolled=(await request('/api/pasp/episodes')).episodes;
 assert.equal(enrolled.length,2);
 assert(!enrolled.some(episode=>episode.sourceCaseId===hospital.id));
 const eDirect=enrolled.find(episode=>episode.sourceCaseId===direct.id);
 assert.equal(eDirect.documentNumber,document);
 assert.deepEqual(eDirect.call1,{scheduledDate:'2026-10-17',scheduledTime:'22:00'});
 assert.deepEqual(eDirect.followupOffsets,{firstHours:36,secondDay:7});
 assert.deepEqual(enrolled.find(episode=>episode.id===e.id).followupOffsets,{firstHours:24,secondDay:5});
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
   (select count(*)::int from qx_simulation.qx_program_publication where day=$3) as revision`,[c.id,e.id,day]);
  assert.deepEqual(rows.rows,[{case_status:'ALTA',attempts:2,revision:2}]);
 } finally {await restored.close();}
 console.log('PASÓ: malla y agenda, publicación, flujo hasta alta, seguimiento público sin identificadores, PASP, exportación y restauración cifrada simulada del mismo caso.');
 process.exit(0);
}catch(error){console.error(error);process.exit(1);}
