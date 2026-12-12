// Standalone synthetic HTTP smoke, against disposable PGlite.
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import assert from 'node:assert/strict';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(query,args=[]){await ready;return a.unsafe(query,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic61',PORT:'18839',AUTH_PEPPER:'first-access-disposable-credential-test-pepper',SESSION_SECRET:'first-access-disposable-session-key'});
await import('../server.ts');
let cookie='';
async function api(path,payload?,authenticated=false){
 const r=await fetch('http://127.0.0.1:18839/api/'+path,{headers:{'Content-Type':'application/json',...(authenticated?{cookie}:{})},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 return {status:r.status,body:await r.json(),session:r.headers.get('set-cookie')};
}
try{
 const admin=await api('login',{user:'demo',pin:'Synthetic61'});
 assert.equal(admin.status,200);
 cookie=admin.session!.split(';')[0];
 assert.equal((await api('roles',{id:'AUXILIAR_ENFERMERIA',nombre:'Auxiliar',permisos:['OPERACION_VER']},true)).status,200);
 const identity={'PARÁMETRO':'IDENTIDAD PROGRAMACION','VALOR':JSON.stringify({name:'Clínica Aurora'})};
 await engine.query('insert into qx_system_config(param,payload,updated_at) values($1,$2::jsonb,now()) on conflict(param) do update set payload=excluded.payload',['IDENTIDAD PROGRAMACION',JSON.stringify(identity)]);
 const base={usuario:'sample.staff',nombre:'Persona Ficticia',rol:'AUXILIAR_ENFERMERIA',firstAccess:true,lastFour:'1234'};
 assert.equal((await api('users',{...base,rol:'SUPERADMIN'},true)).status,400);
 const result=await api('users',base,true);
 assert.equal(result.status,200);
 const issued=result.body.firstAccess;
 assert.equal(issued.temporary,'clinicaaurora1234');
 assert.match(issued.activation,/^[a-f0-9]{32}$/);
 const row=(await engine.query<any>("select payload from qx_users where username='sample.staff'")).rows[0].payload;
 assert.equal(row['HASH PIN'],'');
 const serialized=JSON.stringify(row);assert.ok(!serialized.includes(issued.temporary)&&!serialized.includes(issued.activation));
 const list=JSON.stringify((await api('users',undefined,true)).body);assert.ok(!list.includes(issued.temporary)&&!list.includes(issued.activation));
 assert.equal((await api('login',{user:base.usuario,pin:issued.temporary})).status,401);
 const activation={user:base.usuario,temporary:issued.temporary,activation:issued.activation,newPin:'StrongSim72'};
 assert.equal((await api('account/first-access',{...activation,activation:''})).status,400);
 const requests=await Promise.all([api('account/first-access',activation),api('account/first-access',activation)]);
 assert.deepEqual(requests.map(x=>x.status).sort(),[200,400]);
 assert.ok(requests.every(x=>!x.session));
 const after=(await engine.query<any>("select payload from qx_users where username='sample.staff'")).rows[0].payload;
 assert.equal(after['PRIMER INGRESO PENDIENTE'],undefined);
 assert.match(after['HASH PIN'],/^\$argon2id\$/);
 const staff=await api('login',{user:base.usuario,pin:activation.newPin});
 assert.equal(staff.status,200);
 assert.equal(staff.body.mustChangePin,false);
 assert.equal((await api('login',{user:'demo',pin:'Synthetic61'})).status,200);
 console.log('OK: privileged roles excluded, pattern alone denied, one-time activation atomic, old account intact.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
