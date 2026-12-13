import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import assert from 'node:assert/strict';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const a=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...a,async unsafe(query,args=[]){await ready;return a.unsafe(query,args)},async begin(cb){await ready;return a.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic61',PORT:'18849',AUTH_PEPPER:'disposable-user-profile-fields-test-pepper',SESSION_SECRET:'disposable-user-profile-fields-session-key'});
await import('../server.ts');
let cookie='';
async function api(path,payload?,authenticated=true){
 const r=await fetch('http://127.0.0.1:18849/api/'+path,{headers:{'Content-Type':'application/json',...(authenticated?{cookie}:{})},...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 return {status:r.status,body:await r.json(),session:r.headers.get('set-cookie')};
}
try{
 const login=await api('login',{user:'demo',pin:'Synthetic61'},false);
 assert.equal(login.status,200);cookie=login.session!.split(';')[0];
 assert.equal((await api('roles',{id:'ADMIN',nombre:'Administrativo',permisos:[]})).status,200);
 assert.equal((await api('roles',{id:'AUXILIAR_ENFERMERIA',nombre:'Auxiliar',permisos:['OPERACION_VER']})).status,200);
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=';
 const admin={usuario:'demo.admin',nombre:'Persona Administrativa',rol:'ADMIN',cargo:'Compras',pin:'SafeAdmin74'};
 assert.equal((await api('users',admin)).status,400);
 assert.equal((await api('users',{...admin,document:'00129485',documentType:'NO-VALIDO'})).status,400);
 const created=await api('users',{...admin,document:'00129485',documentType:'CC',profileSignature:png});
 assert.equal(created.status,200);
 const specialist={usuario:'demo.doctor',nombre:'Especialista de muestra',rol:'ESPECIALISTA',cargo:'Anestesiología',pin:'SafeDoc75',document:'DEMO-0008'};
 assert.equal((await api('users',{...specialist,profileSignature:png})).status,400);
 assert.equal((await api('users',specialist)).status,200);
 const rows=(await engine.query<any>("select payload from qx_users where username in ('demo.admin','demo.doctor') order by username")).rows;
 assert.equal(rows[0].payload.SERVICIO,'Cirugía');
 assert.equal(rows[1].payload.SERVICIO,'Anestesiología');
 assert.ok(rows[0].payload['DOCUMENTO PERFIL CIFRADO']);
 assert.ok(rows[0].payload['FIRMA PERFIL CIFRADA']);
 assert.ok(!JSON.stringify(rows).includes(png)&&!JSON.stringify(rows).includes('00129485'));
 const list=await api('users');
 const meta=list.body.rows.find(r=>r.usuario==='demo.admin');
 assert.equal(meta.hasProfileSignature,true);assert.equal(meta.hasDocument,true);assert.equal(meta.documentType,'CC');
 assert.ok(!JSON.stringify(list).includes(rows[0].payload['FIRMA PERFIL CIFRADA'])&&!JSON.stringify(list).includes(rows[0].payload['DOCUMENTO PERFIL CIFRADO']));
 assert.equal((await engine.query("select 1 from qx_logistics_signature")).rows.length,0);
 assert.ok((await engine.query("select 1 from qx_audit_log where payload->>'ACCIÓN'='REGISTRAR FIRMA DE PERFIL'")).rows.length);
 assert.equal((await api('users/update',{id:created.body.id,document:'00129485',profileSignature:null})).status,200);
 assert.equal((await api('users')).body.rows.find(r=>r.usuario==='demo.admin').hasProfileSignature,false);
 // Enrollment now gives a random temporary PIN instead of deriving one from identity/document.
 const medicalFirst=await api('users',{...specialist,usuario:'demo.doctor.first',firstAccess:true,pin:''});
 assert.equal(medicalFirst.status,200);
 assert.match(medicalFirst.body.firstAccess.temporary,/^[A-Za-z0-9_-]{16}$/);
 assert.equal(medicalFirst.body.firstAccess.activation,undefined);
 assert.ok(medicalFirst.body.firstAccess.expiresAt>Date.now());
 const helper={usuario:'demo.aux',nombre:'Auxiliar de prueba',rol:'AUXILIAR_ENFERMERIA',pin:'DemoAxis74'};
 assert.equal((await api('users',{...helper,profileSignature:png})).status,400);
 assert.equal((await api('users',helper)).status,200);
 console.log('OK: required documents by role, bounded optional signature, protected listing, preserved specialty, no logistics authorization copy.');
 const self=(await api('users')).body.rows.find(u=>u.usuario==='demo');
 assert.equal((await api('users/update',{id:self.id,estado:'INACTIVO'})).status,409);
 assert.equal((await api('users/update',{id:created.body.id,estado:'INACTIVO'})).status,200);
 assert.equal((await api('users')).body.rows.find(u=>u.id===created.body.id).estado,'INACTIVO');
 assert.equal((await api('login',{user:'demo.admin',pin:'SafeAdmin74'},false)).status,401);
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
