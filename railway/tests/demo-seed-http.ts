import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {sealSecret} from '../auth-security';
import {demoPatients} from '../demo-fixtures';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(query,args=[]){await ready;return a.unsafe(query,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
const pepper=randomBytes(32).toString('hex');
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic62',PORT:'18872',AUTH_PEPPER:pepper,SESSION_SECRET:randomBytes(32).toString('hex')});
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
 const statusRoute='/api/simulation/synthetic-documents';
 const check=await go(statusRoute);
 assert.equal(check.status,200,JSON.stringify(check.body));
 assert.deepEqual([check.body.agenda,check.body.published,check.body.attachments,check.body.verified],[6,6,3,8]);
 const old=r.body.access.find(x=>x.role==='central'),db=pgliteAdapter(engine);
 const [record]=await db.unsafe('select user_id,payload from qx_users where username=$1',[old.user]);
 record.payload['DOCUMENTO PERFIL CIFRADO']=sealSecret('FICT-legado-no-numerico',pepper,record.user_id+'|PROFILE_DOCUMENT');
 await db.unsafe('update qx_users set payload=$2::jsonb where user_id=$1',[record.user_id,JSON.stringify(record.payload)]);
 assert.equal((await go(statusRoute)).body.invalid,1);
 assert.equal((await go(statusRoute,{})).body.updated,1);
 assert.equal((await go(statusRoute,{})).body.updated,0);
 const owner=await go('/api/login',{user:old.user,pin:old.pin},'central');
 assert.equal(owner.status,200,'la actualización del documento no toca el PIN vigente');
 assert.equal((await go(statusRoute,{},'central')).status,403);

 for(const [role,category] of [['farmacia','MATERIALES'],['farmacia','INSUMOS'],['farmacia','MEDICAMENTOS'],['central','CENTRAL'],['compras','COMPRAS']]){
  const a=r.body.access.find(x=>x.role===role);
  if(!cookie.has(role))assert.equal((await go('/api/login',{user:a.user,pin:a.pin},role)).status,200);
  const reply=await go('/api/pharmacy/inbox?category='+category,undefined,role);
  assert.equal(reply.status,200);assert(reply.body.rows.some(x=>x.canReceive),category);
 }
 const publish=await go('/api/programming/publication?date='+r.body.summary.published);
 assert.equal(publish.body.publication.rows.length,6);assert.equal(new Set(publish.body.publication.rows.map(x=>x.qno)).size,3);
 const dbFixtures=await db.unsafe("select payload from qx_cases where document like $1",['FICT-'+r.body.summary.run+'-%']);
 assert.equal(dbFixtures.length,8);
 for(const person of demoPatients){
  const hit=dbFixtures.find(x=>String(x.payload.PACIENTE).startsWith(person.name.toUpperCase()+' · FICTICIO'));
  assert(hit,person.name);
  assert.equal(String(hit.payload.EDAD),String(person.age));
  assert.equal(hit.payload.SEXO,person.sex);
  assert.match(hit.payload['TELÉFONO'],/^0{9}[1-8]$/);
  assert.equal(hit.payload['ASEGURADOR PROGRAMADO'],'Aseguradora ficticia');
 }

 const program=r.body.access.find(x=>x.role==='programacion');
 assert.equal((await go('/api/login',{user:program.user,pin:program.pin},'programacion')).status,200);
 const nextCase=publish.body.publication.rows.at(-1).id;
 const requirements=await go('/api/programming/materials?id='+encodeURIComponent(nextCase),undefined,'programacion');
 assert.equal(requirements.status,200);
 const eq=[{type:'Equipo',description:'Torre de video ficticia'},{type:'Equipo',description:'LigaSure ficticio'}];
 const save=await go('/api/programming/materials',{id:nextCase,expectedVersion:requirements.body.version,items:eq},'programacion');
 assert.equal(save.status,200,JSON.stringify(save.body));
 assert.deepEqual(save.body.items.map(x=>[x.destination,x.quantity,x.unit]),[['Central de Esterilización','',''],['Central de Esterilización','','']]);
 const missing=await go('/api/pharmacy/send',{id:nextCase,version:save.body.version,destinations:['CENTRAL','COMPRAS']},'programacion');
 assert.equal(missing.status,400);
 const send=await go('/api/pharmacy/send',{id:nextCase,version:save.body.version},'programacion');
 assert.equal(send.status,200,JSON.stringify(send.body));assert.deepEqual(send.body.sent,['CENTRAL']);
 const inbox=await go('/api/pharmacy/inbox?category=CENTRAL',undefined,'central');
 assert.deepEqual(inbox.body.rows.find(x=>x.caseId===nextCase).items.map(x=>x.description),eq.map(x=>x.description));
 assert.deepEqual((await go('/api/pharmacy/send',{id:nextCase,version:save.body.version,category:'CENTRAL'},'programacion')).body.sent,[]);
 assert.equal((await go('/api/pharmacy/inbox?category=CENTRAL',undefined,'farmacia')).status,403);
 const {body:pendingFixture}=await go('/api/patient',{pending:true,documento:'FICT-TORRE-PENDIENTE',paciente:'Caso ficticio pendiente',procedimiento:'Procedimiento de prueba',cups:'123456'},'programacion');
 const draft=await go('/api/programming/materials',{id:pendingFixture.case.id,expectedVersion:0,items:eq},'programacion');
 assert.equal(draft.status,200);
 const blocked=await go('/api/pharmacy/send',{id:pendingFixture.case.id,version:draft.body.version,category:'CENTRAL'},'programacion');
 assert.equal(blocked.status,409);assert.match(blocked.body.error,/Programa el caso/);


 const nurse=r.body.access.find(x=>x.role==='enfermeria');
 const users=(await go('/api/users')).body.rows;
 for(const account of [old,nurse]){
  const u=users.find(x=>x.usuario===account.user);
  assert(u.hasDocument&&u.firstAccessEligible);
  const issued=await go('/api/users/reset-pin',{id:u.id,firstAccess:true});
  assert.equal(issued.status,200,JSON.stringify({status:issued.status,error:issued.body.error}));
  assert.match(issued.body.firstAccess.temporary,/^[A-Za-z0-9_-]{16}$/);
  assert.equal(issued.body.firstAccess.activation,undefined);
  const first=await go('/api/login',{user:u.usuario,pin:issued.body.firstAccess.temporary},'nonadmin');
  assert.equal(first.status,200);assert.equal(first.body.mustChangePin,true);
  assert.equal((await go('/api/change-pin',{currentPin:issued.body.firstAccess.temporary,newPin:'Ab3!z#'},'nonadmin')).status,200);
  assert.equal((await go('/api/login',{user:u.usuario,pin:'Ab3!z#'},'nonadmin')).status,200);
 }

 console.log('PASS · 3 quirófanos, 3 especialistas, 6 casos publicados, 2 por programar, datos ficticios completos, 3 casos con PDF e imagen, 6 postulaciones y tres bandejas.');
 process.exit(0);
}catch(error){console.error(error);process.exit(1);}
