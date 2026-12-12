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
 await api('patient',{...row,documento:'FICT-QX-126',paciente:'Paciente ficticio pendiente',especialidad:'Cirugía general',pending:true},201);
 const summary=await api('programming/registry?site=principal&q=FICT-QX-12&status=all');
 assert.equal(summary.rows.length,2);assert.equal(summary.rows[0].id,scheduled.id);assert.equal(summary.rows[0].especialidad,'UROLOGÍA');
 assert.equal(summary.rows[0].telefono,'0000000');assert.equal(summary.rows[0].edad,'45');assert.equal(summary.rows[0].fecha,day);
 assert.ok(!JSON.stringify(summary).includes('trackingCode')&&!JSON.stringify(summary).includes('TOKEN SEGUIMIENTO'));
 assert.equal((await api('programming/registry?site=principal&status=pending&q=FICT-QX-12&specialty=cirugia&cups=012345')).rows.length,1);
 assert.equal((await api('programming/registry?site=principal&status=scheduled&q=FICT-QX-12')).rows.length,1);
 assert.equal((await api('programming/patient?document=FICT-QX-125')).patient.specialty,'UROLOGÍA');
 const ficha={document:row.documento,name:row.paciente,phone:row.telefono,sex:'F',documentType:'CC',age:'45',specialty:'Urología'};
 assert.equal((await api('programming/patient',ficha)).patient.documentType,'CC');
 await api('programming/patient',{...ficha,age:'500'},400);
 assert.equal((await api('programming/patient?document=FICT-QX-125')).patient.age,'45');
 const site=(await api('sites',{name:'Otra sede de prueba',rooms:['QNO 1']},201)).site.id;
 assert.equal((await api('programming/registry?site='+site)).rows.length,0);
 console.log('PASÓ: catálogo por sede, filtros, Ficha y especialidad; agenda y pendientes sin depender del día abierto.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
