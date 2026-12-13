import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {randomBytes} from 'node:crypto';
import assert from 'node:assert/strict';
const engine=new PGlite(),base='http://127.0.0.1:18873';
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(q,args=[]){await ready;return a.unsafe(q,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'SoloFicticio451',PORT:'18873',AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
await import('../server.ts');
let cookie='';
async function api(path,data?,status=200,authorized=false){
 const r=await fetch(base+'/api/'+path,{headers:{'content-type':'application/json',origin:base,...(authorized?{cookie}:{})},...(data===undefined?{}:{method:'POST',body:JSON.stringify(data)})});
 const body=await r.json();assert.equal(r.status,status,path.split('?')[0]+': '+JSON.stringify(body).slice(0,100));
 if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie')!.split(';')[0];return body;
}
try{
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',dateStyle:'short'}).format(new Date());
 await api('login',{user:'demo',pin:'SoloFicticio451'});
 for(const [i,hora] of ['08:00','11:00'].entries())await api('patient',{documento:'FICT-SG-'+i,paciente:'Paciente ficticio '+i,procedimiento:'Procedimiento ficticio',fecha:today,hora,qno:'QNO 1',cups:'123456'},200,true);
 const cards=(await api('tracking-admin?date='+today,undefined,200,true)).rows.filter(r=>String(r.documento).startsWith('FICT-SG-'));
 assert.equal(cards.length,2);
 const [a,b]=cards;assert.match(a.pin,/^\d{6}$/);assert.match(b.pin,/^\d{6}$/);assert.notEqual(a.privateLink,b.privateLink);assert(!Object.hasOwn(a,'token'));
 await api('tracking',{pin:a.pin},404);
 const wrong=a.pin==='123456'?'000000':'123456';
 await api('tracking',{pin:wrong,link:a.privateLink},404);
 await api('tracking?code='+a.pin,undefined,404);
 const own=await api('tracking',{pin:a.pin,link:a.privateLink});assert.equal(own.active,true);
 assert(!JSON.stringify(own).match(/Paciente ficticio|FICT-SG-|Procedimiento ficticio/i));
 const future='2034-01-08';
 await api('patient',{documento:'FICT-FUT',paciente:'Ficticio no disponible',procedimiento:'Ficticio',fecha:future,hora:'14:00',qno:'QNO 1',cups:'123456'},200,true);
 const next=(await api('tracking-admin?date='+future,undefined,200,true)).rows.find(r=>r.documento==='FICT-FUT');
 await api('tracking',{pin:next.pin,link:next.privateLink},404);
 console.log('PASS: seis dígitos, QR distinto, autenticación vinculada y fecha; seguimiento sin datos identificativos.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
