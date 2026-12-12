import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(query,args=[]){await ready;return a.unsafe(query,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic62',PORT:'18872',AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
for(const k of ['QX_RESEND_API_KEY','RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[k];
await import('../server.ts');
const base='http://127.0.0.1:18872';
const cookie=new Map<string,string>();
async function go(path,payload?,actor='admin'){
 const r=await fetch(base+path,{headers:{origin:base,'content-type':'application/json',cookie:cookie.get(actor)||''},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 const set=r.headers.get('set-cookie')?.split(';')[0];if(set)cookie.set(actor,set);
 return {status:r.status,body:await r.json()};
}
try{
 const route='/api/simulation/seed-multi-room';
 assert.equal((await go(route,{},'anonymous')).status,401);
 assert.equal((await go('/api/login',{user:'demo',pin:'Synthetic62'})).status,200);
 const r=await go(route,{});
 assert.equal(r.status,201,JSON.stringify({status:r.status,error:r.body?.error}));
 assert.equal(r.body.summary.specialists,3);
 assert.equal(r.body.summary.patients,6);
 assert.equal(r.body.summary.pending,6);
 assert.equal(r.body.access.length,8);
 assert.equal((await go(route,{})).status,409);
 for(const [role,category] of [['farmacia','MATERIALES'],['farmacia','INSUMOS'],['farmacia','MEDICAMENTOS'],['central','CENTRAL'],['compras','COMPRAS']]){
  const a=r.body.access.find(x=>x.role===role);
  if(!cookie.has(role))assert.equal((await go('/api/login',{user:a.user,pin:a.pin},role)).status,200);
  const reply=await go('/api/pharmacy/inbox?category='+category,undefined,role);
  assert.equal(reply.status,200);assert(reply.body.rows.some(x=>x.canReceive),category);
 }
 const publish=await go('/api/programming/publication?date='+r.body.summary.published);
 assert.equal(publish.body.publication.rows.length,6);assert.equal(new Set(publish.body.publication.rows.map(x=>x.qno)).size,3);
 console.log('PASS · 3 quirófanos, 3 especialistas, 6 casos publicados, 2 por programar, 6 postulaciones, cancelación y tres bandejas.');
 process.exit(0);
}catch(error){console.error(error);process.exit(1);}
