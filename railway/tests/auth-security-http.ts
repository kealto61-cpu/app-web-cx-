// Standalone integration check: bun run tests/auth-security-http.ts
// All database and provider effects are synthetic and disposable.
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {legacyPin,totpAt,PIN_ALGORITHM} from '../auth-security';
import assert from 'node:assert/strict';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const adapter=pgliteAdapter(engine);
 const ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter,async unsafe(sql,args=[]){await ready;return adapter.unsafe(sql,args)},async begin(cb){await ready;return adapter.begin(cb)}};
}}));
const pepper='disposable-verified-recovery-auth-test-pepper';
Object.assign(Bun.env,{DATABASE_URL:'postgresql://test@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic61',PORT:'18827',AUTH_PEPPER:pepper,SESSION_SECRET:'disposable-session-key-not-for-production-use',QX_RESEND_API_KEY:'synthetic',QX_AUTH_EMAIL_FROM:'Demo <demo@example.invalid>'});
const mail:any[]=[];const original=globalThis.fetch;
globalThis.fetch=((url,opts)=>{
 if(url==='https://api.resend.com/emails'){
  const msg=JSON.parse(String(opts?.body));
  assert.deepEqual(msg.to,['nurse@example.invalid']);
  mail.push(msg);return Promise.resolve(new Response('{}',{status:200}));
 }
 return original(url,opts);
}) as typeof fetch;
await import('../server.ts');
let cookie='';
async function api(path,payload?,record=true){
 const response=await fetch('http://127.0.0.1:18827/api/'+path,{headers:{'Content-Type':'application/json',...(cookie?{cookie}:{})},
 ...(payload===undefined?{}:{method:'POST',body:JSON.stringify(payload)})});
 const set=response.headers.get('set-cookie');if(set&&record)cookie=set.split(';')[0];
 return {status:response.status,body:await response.json(),issued:Boolean(set)};
}
function getCode(){return mail.at(-1).text.match(/Código de un solo uso: ([A-Za-z0-9_-]{27})/)[1];}
try {
 // Convert the bootstrap account to an old hash to test migration across a real login.
 const before=(await engine.query<any>("select payload from qx_users where username='demo'")).rows[0].payload;
 const oldSalt='synthetic-legacy-salt';
 Object.assign(before,{'HASH PIN':legacyPin('Synthetic61',oldSalt,pepper),'SALT PIN':oldSalt,'ALGORITMO PIN':'RAILWAY_V2'});
 await engine.query("update qx_users set payload=$1::jsonb where username='demo'",[JSON.stringify(before)]);
 assert.equal((await api('account/profile')).status,401);
 assert.equal((await api('admin/railway-access')).status,401);
 assert.equal((await api('login',{user:'demo',pin:'Synthetic61'})).status,200);
 assert.equal((await api('account/profile')).body.profile.user,'demo');
 const access=await api('admin/railway-access');
 assert.equal(access.status,200);
 assert.equal(access.body.recoveryConfigured,true);
 assert.ok(!JSON.stringify(access.body).includes('smtp'));
 assert.equal((await api('admin/railway-access',{})).status,405);

 const overview=(await api('cancellations/summary?period=MES&month=2027-01'));
 assert.equal(overview.status,200,JSON.stringify(overview.body));
 assert.equal(overview.body.desde,'2027-01-01');
 assert.ok(Array.isArray(overview.body.especialidades));
 const liveRoot=await (await fetch('http://127.0.0.1:18827/')).text();
 assert.ok(liveRoot.includes('id="qxAnalyticsTabs"') && !liveRoot.includes('id="qxOpsAnalytics"') && liveRoot.includes('id="opMetrics"') && liveRoot.includes('id="qxAnalyticsCancel"'));
 for(const s of ['analytics-tabs.js','cancellation-module.js'])assert.equal((await fetch('http://127.0.0.1:18827/'+s)).status,200);

 const prophylaxis={'CUPS / GRUPO':'01.23.45',ESPECIALIDAD:'DEMOSTRACIÓN',PROCEDIMIENTO:'Procedimiento ficticio QA','FUENTE DOCUMENTAL':'Protocolo ficticio QA','VERSIÓN':'1',ESTADO:'ACTIVO',APROBACION:'REVISADO'};
 const imported=await api('prophylaxis-rules',{rows:[prophylaxis],reason:'Prueba ficticia'});
 assert.equal(imported.status,200,JSON.stringify(imported.body));assert.equal(imported.body.imported,1);
 const draftRule=(await api('prophylaxis-rules')).body.rows.find(r=>r.PROCEDIMIENTO===prophylaxis.PROCEDIMIENTO);
 assert.equal(draftRule.APROBACION,'PENDIENTE');assert.equal(draftRule.ESTADO,'INACTIVO');
 assert.equal((await api('profilaxis-catalog?q=012345&especialidad=demostracion')).body.rows.length,0);
 assert.equal((await api('prophylaxis-rules',{rowOrder:draftRule.rowOrder,expectedVersion:1,rule:prophylaxis,reason:'Revisión ficticia'})).status,200);
 assert.equal((await api('profilaxis-catalog?q=012345&especialidad=demostracion')).body.rows[0].cups,'01.23.45');

 assert.equal((await api('programming/cups',{rows:[{code:'12.34.56',procedure:'Procedimiento fictício A'},{code:'123456',procedure:'Conflicto'}]})).status,400);
 const uploaded=await api('programming/cups',{rows:[{code:'12.34.56',procedure:'Procedimiento fictício A'},{code:'012345',procedure:'Procedimiento de prueba'}]});
 assert.equal(uploaded.status,200);assert.equal(uploaded.body.total,2);
 assert.equal((await api('programming/cups?q=ficticio')).body.rows[0].code,'123456');
 assert.equal((await api('programming/cups?q=012')).body.rows[0].code,'012345');
 const pending=await api('patient',{pending:true,documento:'SINT-01',paciente:'Paciente ficticio CUPS',telefono:'3000000000 / 6010000000',cups:'12.34.56',procedimiento:'Procedimiento fictício A',lateralidad:'IZQUIERDA',procedimientosAdicionales:[{cups:'012345',procedimiento:'Segundo ficticio',lateralidad:'DERECHA'}]});
 assert.equal(pending.status,201);assert.equal(pending.body.case.fecha,'');assert.equal(pending.body.case.codigo,'');
 const rows=(await api('programming/pending?cups=123456')).body.rows;
 assert.equal(rows.find(x=>x.id===pending.body.id)?.priorTime,'');
 const pendingUpdated=await api('patient/update',{id:pending.body.id,observaciones:'Ficticio'});
 assert.equal(pendingUpdated.status,200);assert.equal(pendingUpdated.body.case.fecha,'');
 const wrong=await api('patient',{pending:true,fecha:'2027-01-20',documento:'SINT-02',paciente:'Paciente ficticio',cups:'123456',procedimiento:'Ficticio'});
 assert.equal(wrong.status,400);
 const restored=await api('programming/restore',{id:pending.body.id,pendingAt:rows[0].pendingAt,date:'2027-01-20',time:'08:30',room:'QNO 1'});
 assert.equal(restored.status,200,JSON.stringify(restored.body));assert.equal(restored.body.case.fecha,'2027-01-20');assert.equal(restored.body.case.lateralidad,'IZQUIERDA');
 assert.equal(restored.body.case.horaIngreso,'06:30');
 assert.equal(restored.body.case.horaIngresoFecha,'2027-01-20');
 const caseId=pending.body.id,day='2027-01-20';
 const operation=await api('programming/materials',{id:caseId,expectedVersion:0,items:[
   {type:'Insumo',description:'Gasa ficticia',quantity:1,unit:'unidad',destination:'Farmacia'},
   {type:'Material',description:'Compra ficticia',quantity:1,unit:'unidad',destination:'Compras'},
   {type:'Instrumental',description:'Pinza ficticia',quantity:1,unit:'unidad',destination:'Central de Esterilización'}
 ]});
 assert.equal(operation.status,200,JSON.stringify(operation.body));
 const batch=category=>api('pharmacy/batch?day='+day+'&category='+category+'&publishedOnly=true');
 assert.equal((await batch('INSUMOS')).body.cases.length,0);
 assert.equal((await api('programming/publication',{date:day,expectedRevision:0})).status,201);
 const fixtureAdmin=(await api('users')).body.rows.find(x=>x.rol==='SUPERADMIN');
 assert.equal((await api('users/update',{id:fixtureAdmin.id,document:'FICT-QX-ADMIN',documentType:'OT',cargo:'Coordinación ficticia'})).status,200);
 const signed=await api('logistics-signature',{name:'Firma Demo',document:'FICTICIO',job:'Programación',png:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII='});
 assert.equal(signed.status,200,JSON.stringify(signed.body));
 for(const category of ['INSUMOS','COMPRAS','CENTRAL']){
   const {status,body}=await batch(category);
   assert.equal(status,200);assert.equal(body.cases.length,1,JSON.stringify(body));
   assert.ok(!JSON.stringify(body).includes('Paciente ficticio CUPS'));
   const sent=await api('pharmacy/batch',{day,category,publishedOnly:true,token:body.token});
   assert.equal(sent.status,200,JSON.stringify(sent.body));assert.equal(sent.body.sent,1);
 }
 const inc=(await api('programming/publication?date='+day+'&format=FR-CE-002')).body.publication.rows[0];
 assert.equal(inc.telefono,'3000000000 / 6010000000');
 const forward=await api('programming/move',{id:caseId,originalDate:day,originalTime:'08:30',originalRoom:'QNO 1',date:day,time:'01:15',room:'QNO 1'});
 assert.equal(forward.status,200,JSON.stringify(forward.body));
 assert.equal(forward.body.case.horaIngreso,'23:15');
 assert.equal(forward.body.case.horaIngresoFecha,'2027-01-19');
 assert.equal((await batch('INSUMOS')).body.cases.length,0);

 const page=await (await fetch('http://127.0.0.1:18827/')).text();
 assert.ok(page.endsWith('<script src="/analytics-tabs.js"></script></body></html>'));
 assert.equal(page.indexOf('/cups-catalog.js'),page.lastIndexOf('/cups-catalog.js'));
 assert.equal((await fetch('http://127.0.0.1:18827/cups-catalog.js')).status,200);

 assert.equal((await api('account/profile',{name:'  ',phone:''})).status,400);
 assert.equal((await api('account/profile',{name:'Demo de perfil',phone:'inválido'})).status,400);
 const changed=await api('account/profile',{name:'  Demo de perfil  ',phone:'+57 300 000 0000',id:'otra-cuenta',role:'OPERATIVO',job:'Cargo no autorizado'});
 assert.equal(changed.status,200);assert.equal(changed.body.profile.role,'SUPERADMIN');assert.equal(changed.body.profile.job,'Coordinación ficticia');
 assert.equal(changed.body.profile.documentType,'OT');assert.equal(changed.body.profile.document,'FICT-QX-ADMIN');
 assert.deepEqual((await api('users/identity',{id:fixtureAdmin.id})).body,{documentType:'OT',document:'FICT-QX-ADMIN'});
 assert.ok(!(await api('users')).body.rows.some(x=>Object.hasOwn(x,'document')));
 assert.equal(changed.body.profile.phone,'+57 300 000 0000');assert.equal((await api('me')).body.name,'Demo de perfil');
 assert.equal((await api('account/email-draft',{email:'pending@example.invalid',currentPin:'Invalid61'})).status,401);
 assert.equal((await api('account/email-draft',{email:'pending@example.invalid',currentPin:'Synthetic61'})).status,200);
 const draft=(await api('account/security')).body;assert.equal(draft.pendingEmail,'pending@example.invalid');assert.equal(draft.recoveryVerified,false);
 await api('account/recovery-request',{user:'demo'});assert.equal(mail.length,0);

 assert.equal((await engine.query<any>("select payload from qx_users where username='demo'")).rows[0].payload['ALGORITMO PIN'],PIN_ALGORITHM);
 assert.equal((await api('account/email-start',{email:'nurse@example.invalid',currentPin:'Synthetic61'})).status,200);
 const verification=getCode();
 assert.equal((await api('account/email-confirm',{code:verification})).body.ok,true);
 assert.equal((await api('account/email-confirm',{code:verification})).status,400);
 assert.equal((await api('account/security')).body.recoveryVerified,true);
 assert.equal((await api('account/security')).body.pendingEmail,'');
 const setup=await api('account/mfa-start',{currentPin:'Synthetic61'});
 assert.equal(setup.status,200);
 const confirmed=await api('account/mfa-confirm',{currentPin:'Synthetic61',otp:totpAt(setup.body.secret,Math.floor(Date.now()/30000))});
 assert.equal(confirmed.status,200);
 const backups=confirmed.body.recoveryCodes;
 assert.equal(backups.length,8);
 assert.equal((await api('me')).status,401);
 cookie='';
 const pass1=await api('login',{user:'demo',pin:'Synthetic61'});
 assert.equal(pass1.body.requiresOtp,true);assert.equal(pass1.issued,false);
 assert.equal((await api('login',{user:'demo',pin:'Synthetic61',otp:backups[0]})).issued,true);
 cookie='';
 assert.equal((await api('login',{user:'demo',pin:'Synthetic61',otp:backups[0]})).status,401);
 const existing=await api('account/recovery-request',{user:'demo'});
 const unknown=await api('account/recovery-request',{user:'noaccount'});
 assert.deepEqual(existing.body,unknown.body);
 assert.equal(mail.length,2);
 const reset=getCode();
 const reset1=await api('account/recovery-reset',{user:'demo',code:reset,newPin:'Changed62'});
 assert.equal(reset1.body.requiresOtp,true);
 const reset2=await api('account/recovery-reset',{user:'demo',code:reset,newPin:'Changed62',otp:backups[1]});
 assert.equal(reset2.body.ok,true);
 assert.equal((await api('account/recovery-reset',{user:'demo',code:reset,newPin:'Changed63',otp:backups[2]})).status,400);
 assert.equal((await api('login',{user:'demo',pin:'Changed62'})).body.requiresOtp,true);
 assert.equal((await api('login',{user:'demo',pin:'Changed62',otp:backups[2]})).issued,true);
 console.log('OK: HTTP legacy migration, enrollment, email verification, TOTP, inactive sessions, one-use backup and mailbox recovery with MFA preserved.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
