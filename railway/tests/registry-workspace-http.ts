import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const engine=new PGlite(),base='http://127.0.0.1:18869',pin='FicticioSolo458';
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(q,args=[]){await ready;return a.unsafe(q,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:pin,PORT:'18869',AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
delete Bun.env.QX_RESEND_API_KEY;
await import('../server.ts');
let cookie='';
async function api(path,data?,expected=200,authenticated=true){
 const r=await fetch(base+'/api/'+path,{headers:{'content-type':'application/json',origin:base,...(authenticated&&cookie?{cookie}:{})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
 const body=await r.json();assert.equal(r.status,expected,path+': '+JSON.stringify(body).slice(0,300));
 if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie')!.split(';')[0];return body;
}
try{
 const day='2026-12-15';
 await api('programming/registry',undefined,401,false);
 await api('login',{user:'demo',pin});
 const row={documento:'FICT-QX-125',paciente:'Paciente ficticio único',cups:'012345',procedimiento:'Procedimiento ficticio',especialidad:'Urología',telefono:'0000000',edad:'45',sexo:'F'};
 const scheduled=await api('patient',{...row,fecha:day,hora:'08:00',qno:'QNO 1'});
 const pending=await api('patient',{...row,documento:'FICT-QX-126',paciente:'Paciente ficticio pendiente',tipoDocumento:'TI',especialidad:'Cirugía general',pending:true,procedimientosAdicionales:[{cups:'654321',procedimiento:'Exploración adicional',lateralidad:'Derecha'}]},201);
 const summary=await api('programming/registry?site=principal&q=FICT-QX-12&status=all');
 assert.equal(summary.rows.length,2);assert.equal(summary.rows[0].id,scheduled.id);assert.equal(summary.rows[0].especialidad,'UROLOGÍA');
 assert.equal(summary.rows[0].telefono,'0000000');assert.equal(summary.rows[0].edad,'45');assert.equal(summary.rows[0].fecha,day);
 assert.deepEqual([summary.rows[0].canEditCase,summary.rows[0].canReschedule,summary.rows[0].canSchedule],[true,false,true]);
 assert.deepEqual([summary.rows[1].canEditCase,summary.rows[1].canSchedule,summary.rows[1].canReschedule],[true,true,false]);
 const measurements={fechaNacimiento:'1981-12-16',pesoKg:'90,5',tallaCm:'180',estadoAlergias:'SI',alergias:'Látex'};
 await api('patient/update',{id:scheduled.id,...measurements,fechaNacimiento:'1980-02-30'},400);
 await api('patient/update',{id:scheduled.id,...measurements,pesoKg:'0'},400);
 await api('patient/update',{id:scheduled.id,...measurements,alergias:'  '},400);
 const measured=(await api('patient/update',{id:scheduled.id,...measurements})).case;
 assert.deepEqual([measured.edad,measured.pesoKg,measured.tallaCm,measured.imc,measured.alergias],[44,90.5,180,27.9,'Látex']);
 const savedMetrics=(await api('programming/registry-case?id='+scheduled.id)).case;
 assert.deepEqual([savedMetrics.fechaNacimiento,savedMetrics.estadoAlergias],['1981-12-16','SI']);
 await api('patient/update',{id:scheduled.id,observaciones:'Cambio sin modificar alergias'});
 const persistedMetrics=(await api('programming/registry-case?id='+scheduled.id)).case;
 assert.deepEqual([persistedMetrics.alergias,persistedMetrics.imc],['Látex',27.9]);
 const changes=await engine.query("select payload from qx_simulation.qx_event_outbox where entity_id=$1",[scheduled.id]);
 assert.ok(changes.rows.length);assert.ok(changes.rows.every(x=>!JSON.stringify(x.payload).includes('ALERGIAS REGISTRADAS')));
 const retrieved=(await api('programming/registry-case?id='+pending.id)).case;
 assert.equal(retrieved.documento,'FICT-QX-126');
 assert.equal(retrieved.tipoDocumento,'TI');
 assert.equal(summary.rows[1].tipoDocumento,'TI');
 await api('patient/update',{id:pending.id,tipoDocumento:'INVALIDO'},400);
 await api('patient/update',{id:pending.id,tipoDocumento:'CE'});
 assert.equal((await api('programming/registry-case?view=1&id='+pending.id)).case.tipoDocumento,'CE');
 const attachments=[['orden-demo.pdf','application/pdf','Orden de prueba','%PDF-1.4\n%%EOF'],['laboratorio-demo.png','image/png','Laboratorios de prueba',new Uint8Array([137,80,78,71,13,10,26,10])]];
 for(const [name,mime,label,data] of attachments){
  const upload=new FormData();upload.set('caseId',pending.id);upload.set('context','PATIENT_UPDATE');upload.set('displayName',label as string);
  upload.set('file',new File([data as BlobPart],name as string,{type:mime as string}));
  const saved=await fetch(base+'/api/attachment',{method:'POST',headers:{origin:base,cookie},body:upload});assert.ok(saved.ok,await saved.text());
 }
 const caseFiles=await api('programming/case-files?case='+pending.id);
 for(const entry of attachments)assert.ok(JSON.stringify(caseFiles).includes(entry[2] as string));
 assert(!Object.hasOwn(retrieved,'token')&&!Object.hasOwn(retrieved,'codigo'));
 await api('programming/registry-case?id='+pending.id,undefined,401,false);
 await api('patient/update',{id:pending.id,observaciones:'Ajuste ficticio desde la Base de pacientes'});
 assert.equal((await api('programming/registry-case?id='+pending.id)).case.observaciones,'Ajuste ficticio desde la Base de pacientes');

 assert.ok(!JSON.stringify(summary).includes('trackingCode')&&!JSON.stringify(summary).includes('TOKEN SEGUIMIENTO'));
 assert.equal((await api('programming/registry?site=principal&status=pending&q=FICT-QX-12&specialty=cirugia&cups=012345')).rows.length,1);
 assert.equal((await api('programming/registry?site=principal&status=scheduled&q=FICT-QX-12')).rows.length,1);
 const combined=new URLSearchParams({q:'pendiente FICT-QX-126',procedure:'exploracion',cups:'654321',specialty:'cirugia',caseStatus:'PENDIENTE PROGRAMACIÓN'});
 assert.deepEqual((await api('programming/registry?'+combined)).rows.map(x=>x.id),[pending.id]);
 combined.set('cups','012345');assert.equal((await api('programming/registry?'+combined)).rows.length,0);
 combined.set('cups','654321');combined.set('caseStatus','ALTA');assert.equal((await api('programming/registry?'+combined)).rows.length,0);

 assert.equal((await api('programming/patient?document=FICT-QX-125')).patient.specialty,'UROLOGÍA');
 const ficha={document:row.documento,name:row.paciente,phone:row.telefono,sex:'F',documentType:'CC',age:'45',specialty:'Urología'};
 assert.equal((await api('programming/patient',ficha)).patient.documentType,'CC');
 await api('programming/patient',{...ficha,age:'500'},400);
 assert.equal((await api('programming/patient?document=FICT-QX-125')).patient.age,'45');
 const site=(await api('sites',{name:'Otra sede de prueba',rooms:['QNO 1']},201)).site.id;
 assert.equal((await api('programming/registry?site='+site)).rows.length,0);
 await api('programming/registry-case?site='+site+'&id='+pending.id,undefined,404);
 // Legacy import without a pending-index row still exposes Programar and uses a fresh case version.
 await engine.query('delete from qx_simulation.qx_program_pending where case_id=$1',[pending.id]);
 await engine.query("update qx_simulation.qx_cases set payload=jsonb_set(payload,'{ESTADO ACTUAL}','\"PROGRAMADO\"'::jsonb) where case_id=$1",[pending.id]);
 const current=(await api('programming/registry?status=pending&q=FICT-QX-126')).rows[0];
 assert.equal(current.canSchedule,true);assert.equal(current.legacyPending,true);assert.match(current.pendingAt,/^legacy:/);
 const schedule={id:pending.id,date:day,time:'10:00',room:'QNO 1',tiempoQx:30};
 await api('programming/restore',{...schedule,pendingAt:'legacy:stale'},409);
 assert.equal((await api('programming/restore',{...schedule,pendingAt:current.pendingAt})).case.hora,'10:00');
 const moved=(await api('programming/registry?status=scheduled&q=FICT-QX-126')).rows[0];
 assert.equal(moved.canReschedule,false);assert.equal(moved.canSchedule,true);
 const getQueue=async status=>(await api('programming/registry?status='+status+'&q=FICT-QX-125')).rows;
 const getOperative=async()=>(await api('board?scope=operativo&date='+day)).rows;
 const rebook={id:scheduled.id,date:day,time:'08:00',room:'QNO 1',originalDate:day,originalTime:'08:00',originalRoom:'QNO 1'};
 await api('programming/reschedule',rebook,409);
 await api('programming/publication',{date:day,expectedRevision:0},201);
 assert.equal((await getQueue('pending')).length,0);
 await api('case/cancel',{id:scheduled.id,jefeTurno:'Jefatura ficticia',momento:'Antes de preparar',causa:'Logística',motivo:'Motivo ficticio',atribuible:'Institución'});
 assert.equal((await getQueue('pending')).length,0);
 assert.equal((await getQueue('reschedule'))[0].canReschedule,true);
 await api('programming/registry-case?id='+scheduled.id,undefined,409);
 const cancelled=(await api('programming/registry-case?view=1&id='+scheduled.id)).case;
 assert.equal(cancelled.estado,'CANCELADO');assert.equal(cancelled.tipoDocumento,'CC');assert(!Object.hasOwn(cancelled,'token'));

 await api('programming/reschedule?site='+site,rebook,404);
 assert.equal((await api('programming/reschedule',rebook)).case.estado,'PROGRAMADO');
 assert.equal((await getQueue('reschedule')).length,0);
 assert.equal((await getQueue('pending'))[0].canSchedule,true);
 assert(!(await getOperative()).some(x=>x.id===scheduled.id));
 await api('programming/publication',{date:day,expectedRevision:1},201);
 const card=(await getOperative()).find(x=>x.id===scheduled.id);
 assert.deepEqual([card.edad,card.pesoKg,card.tallaCm,card.imc,card.alergias],[44,90.5,180,27.9,'Látex']);
 assert.equal((await getQueue('pending')).length,0);
 const history=await engine.query('select count(*)::int as total from qx_simulation.qx_cancellations where case_id=$1',[scheduled.id]);
 assert.equal(history.rows[0].total,1);

 console.log('PASÓ: edición sin datos de seguimiento, programación de pendientes incluso anteriores, reprogramación y aislamiento por sede.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
