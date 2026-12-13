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
 const r=await fetch('http://127.0.0.1:18839/api/'+path,{headers:{'Content-Type':'application/json',...(authenticated?{cookie:typeof authenticated==='string'?authenticated:cookie}:{})},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 return {status:r.status,body:await r.json(),session:r.headers.get('set-cookie')};
}
try{
 const admin=await api('login',{user:'demo',pin:'Synthetic61'});
 assert.equal(admin.status,200);
 cookie=admin.session!.split(';')[0];
 assert.equal((await api('roles',{id:'AUXILIAR_ENFERMERIA',nombre:'Auxiliar',permisos:['OPERACION_VER']},true)).status,200);
 const base={usuario:'sample.staff',nombre:'Persona Ficticia',rol:'AUXILIAR_ENFERMERIA',firstAccess:true};
 assert.equal((await api('users',{...base,rol:'SUPERADMIN'},true)).status,400);
 const issuedAfter=Date.now();
 const result=await api('users',base,true);assert.equal(result.status,200);
 const issued=result.body.firstAccess;
 assert.match(issued.temporary,/^[A-Za-z0-9_-]{16}$/);
 assert(issued.expiresAt>=issuedAfter+24*60*60000&&issued.expiresAt<=Date.now()+24*60*60000);
 assert.equal(issued.activation,undefined);
 const row=(await engine.query<any>("select payload from qx_users where username='sample.staff'")).rows[0].payload;
 assert.match(row['HASH PIN'],/^\$argon2id\$/);
 assert.equal(row['VENCIMIENTO PIN TEMPORAL'],issued.expiresAt);
 const hasExactSecret=(value:any):boolean=>value===issued.temporary||Boolean(value&&typeof value==='object'&&Object.values(value).some(hasExactSecret));
 assert.ok(!hasExactSecret(row));
 assert.ok(!hasExactSecret((await api('users',undefined,true)).body));
 assert.equal((await api('login',{user:base.usuario,pin:'clinicaaurora1234'})).status,401);
 const temporary=await api('login',{user:base.usuario,pin:issued.temporary});assert.equal(temporary.status,200);
 assert.equal(temporary.body.mustChangePin,true);
 const restricted=temporary.session!.split(';')[0];
 assert.equal((await api('login',{user:base.usuario,pin:issued.temporary})).status,401);
 assert.equal((await api('board?date=2027-04-01',undefined,restricted)).status,403);
 assert.equal((await api('account/profile',undefined,restricted)).status,403);
 assert.equal((await api('session/renew',{},restricted)).status,403);
 assert.equal((await api('change-pin',{currentPin:issued.temporary,newPin:issued.temporary},restricted)).status,400);
 assert.equal((await api('change-pin',{currentPin:issued.temporary,newPin:'Ab3!z#'},restricted)).status,200);
 assert.equal((await api('login',{user:base.usuario,pin:issued.temporary})).status,401);
 const staff=await api('login',{user:base.usuario,pin:'Ab3!z#'});assert.equal(staff.status,200);assert.equal(staff.body.mustChangePin,false);
 const reset=await api('users/reset-pin',{id:result.body.id,firstAccess:true},true);
 assert.equal(reset.status,200);assert.match(reset.body.firstAccess.temporary,/^[A-Za-z0-9_-]{16}$/);
 assert.equal(reset.body.firstAccess.activation,undefined);
 const expired=(await engine.query<any>("select payload from qx_users where username='sample.staff'")).rows[0].payload;
 expired['VENCIMIENTO PIN TEMPORAL']=Date.now()-1;
 await engine.query("update qx_users set payload=$1::jsonb where username='sample.staff'",[JSON.stringify(expired)]);
 assert.equal((await api('login',{user:base.usuario,pin:reset.body.firstAccess.temporary})).status,401);
 assert.equal((await api('users/reset-pin',{id:result.body.id,pin:'short'},true)).status,400);
 assert.equal((await api('users/reset-pin',{id:result.body.id,pin:'Cd5@x!',forceChange:false},true)).status,200);
 const permanent=await api('login',{user:base.usuario,pin:'Cd5@x!'});
 assert.equal(permanent.status,200);
 const normalCookie=permanent.session!.split(';')[0];
 const ordinary=await api('session/renew',{},normalCookie);
 assert.equal(ordinary.status,200);assert.equal(ordinary.body.renewed,false);assert.equal(ordinary.session,null);
 const realClock=Date.now,now=realClock();
 try{
  Date.now=()=>now+5.5*3600000;
  const extended=await api('session/renew',{},normalCookie);
  assert.equal(extended.status,200);assert.equal(extended.body.renewed,true);
  assert.match(extended.session!,/HttpOnly; Secure; SameSite=Strict/);
  const fresh=extended.session!.split(';')[0];
  Date.now=()=>now+6.25*3600000;
  assert.equal((await api('session/renew',{},normalCookie)).status,401);
  assert.equal((await api('account/profile',undefined,fresh)).status,200);
  await api('logout',{},fresh);
  assert.equal((await api('session/renew',{},fresh)).status,401);
 }finally{Date.now=realClock;}

 console.log('PASS: contraseña aleatoria sin código, sesión restringida, vencimiento y cambio obligatorio.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
