import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {PIN_ALGORITHM,hashPin} from '../auth-security';
const engine=new PGlite(),db=pgliteAdapter(engine),port='18845',root='http://127.0.0.1:'+port;
mock.module('postgres',()=>({default:(_url,options)=>{
 const ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...db,async unsafe(q,args=[]){await ready;return db.unsafe(q,args)},async begin(cb){await ready;return db.begin(cb)}};
}}));
const pin='SynthFiles61',specPin='SynthDoc61',pepper=randomBytes(32).toString('hex');
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fake@localhost/never-connect',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',PORT:port,DEMO_ADMIN_PIN:pin,SESSION_SECRET:randomBytes(32).toString('hex'),AUTH_PEPPER:pepper});
for(const secret of ['QX_RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[secret];
const original=fetch;
globalThis.fetch=((input,opts)=>{assert.equal(new URL(typeof input==='string'||input instanceof URL?input:input.url).origin,root);return original(input,opts);}) as typeof fetch;
await import('../server');
async function api(path:string,cookie='',body?:any,expected=200){
 const form=body instanceof FormData;
 const r=await fetch(root+path,{headers:{...(cookie?{cookie}:{}),...(form?{}:{'content-type':'application/json'})},
  ...(body===undefined?{}:{method:'POST',body:form?body:JSON.stringify(body)})});
 if(r.status!==expected)throw new Error(path+' '+r.status+' '+await r.text());
 return r;
}
const read=async(...args:Parameters<typeof api>)=>(await api(...args)).json();
const cookie=async(user:string,pin:string)=>(await api('/api/login','',{user,pin})).headers.get('set-cookie')!.split(';')[0];
try{
 const admin=await cookie('demo',pin),who='DINA FICTICIA CIRUJANA',day='2027-03-03';
 for(const [uid,user] of [['TEST-ASSIGNED','assigned.test'],['TEST-UNASSIGNED','unassigned.test']]){
  await db.unsafe('insert into qx_users(user_id,username,payload) values($1,$2,$3::jsonb)',[uid,user,JSON.stringify({
   'ID USUARIO':uid,'USUARIO':user,'NOMBRE':who,'ROL':'ESPECIALISTA','ESTADO':'ACTIVO','SERVICIO':'UROLOGÍA','SEDES AUTORIZADAS':['principal'],
   'HASH PIN':await hashPin(specPin,pepper),'ALGORITMO PIN':PIN_ALGORITHM,'VERSIÓN SESIÓN':'1','CAMBIO PIN REQUERIDO':'NO'
  })]);
 }
 await read('/api/programming/grid',admin,{date:day,room:'QNO 1',specialistUid:'TEST-ASSIGNED',start:'07:00',end:'11:00'});
 await db.unsafe("insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time) values('FICT-ANEST-1',$1,'QNO 1','ANESTESIA EN MALLA','ANESTESIA','09:00','11:00'),('FICT-ANEST-2',$1,'QNO 2','OTRA SALA','ANESTESIA','08:00','11:00')",[day]);
 const items=[{type:'Equipo',description:'Torre de video ficticia'},{type:'Insumo',description:'Malla 2 × 2 ficticia',quantity:2,destination:'Farmacia'}];
 const created=await read('/api/patient',admin,{fecha:day,hora:'09:00',documento:'FICTICIO-SOPORTES-000',paciente:'PERSONA FICTICIA SOPORTES',procedimiento:'ENSAYO FICTICIO',qno:'QNO 1',cups:'123456',tiempoQx:'75',anestesiologo:'NO TOMAR ESTE NOMBRE',requirements:items});
 const c=created.case;assert.equal(created.requirementsVersion,1);
 const requirements='/api/programming/materials?id='+c.id;
 assert.deepEqual((await read(requirements,admin)).items.map(x=>x.description),items.map(x=>x.description));
 await read('/api/patient/update',admin,{id:c.id,tiempoQx:150,requirements:[],requirementsVersion:1},409);
 await read('/api/patient/update',admin,{id:c.id,tiempoQx:65,requirements:[],requirementsVersion:0},409);
 assert.equal((await read(requirements,admin)).items.length,2);
 const revised=await read('/api/patient/update',admin,{id:c.id,tiempoQx:65,requirements:items,requirementsVersion:1});
 assert.equal(revised.requirementsVersion,2);assert.equal(Number(revised.case.tiempoQx),65);
 await read('/api/programming/publication',admin,{date:day,expectedRevision:0},201);
 const agenda=await read('/api/board?date='+day,admin);assert(agenda.rows.some(x=>x.id===c.id&&x.especialista===who&&x.anestesiologo==='ANESTESIA EN MALLA'&&Number(x.tiempoQx)===65&&x.equipos.includes('Torre de video')&&x.insumos.includes('Malla 2')));
 const assets=[
  {name:'orden-ficticia.pdf',mime:'application/pdf',bytes:Buffer.from('JVBERi0xLjMKJZOMi54gUmVwb3J0TGFiIEdlbmVyYXRlZCBQREYgZG9jdW1lbnQgKG9wZW5zb3VyY2UpCjEgMCBvYmoKPDwKL0YxIDIgMCBSCj4+CmVuZG9iagoyIDAgb2JqCjw8Ci9CYXNlRm9udCAvSGVsdmV0aWNhIC9FbmNvZGluZyAvV2luQW5zaUVuY29kaW5nIC9OYW1lIC9GMSAvU3VidHlwZSAvVHlwZTEgL1R5cGUgL0ZvbnQKPj4KZW5kb2JqCjMgMCBvYmoKPDwKL0NvbnRlbnRzIDcgMCBSIC9NZWRpYUJveCBbIDAgMCA1OTUuMjc1NiA4NDEuODg5OCBdIC9QYXJlbnQgNiAwIFIgL1Jlc291cmNlcyA8PAovRm9udCAxIDAgUiAvUHJvY1NldCBbIC9QREYgL1RleHQgL0ltYWdlQiAvSW1hZ2VDIC9JbWFnZUkgXQo+PiAvUm90YXRlIDAgL1RyYW5zIDw8Cgo+PiAKICAvVHlwZSAvUGFnZQo+PgplbmRvYmoKNCAwIG9iago8PAovUGFnZU1vZGUgL1VzZU5vbmUgL1BhZ2VzIDYgMCBSIC9UeXBlIC9DYXRhbG9nCj4+CmVuZG9iago1IDAgb2JqCjw8Ci9BdXRob3IgKGFub255bW91cykgL0NyZWF0aW9uRGF0ZSAoRDoyMDI2MTIxMjE4NTEyNi0wNScwMCcpIC9DcmVhdG9yIChhbm9ueW1vdXMpIC9LZXl3b3JkcyAoKSAvTW9kRGF0ZSAoRDoyMDI2MTIxMjE4NTEyNi0wNScwMCcpIC9Qcm9kdWNlciAoUmVwb3J0TGFiIFBERiBMaWJyYXJ5IC0gXChvcGVuc291cmNlXCkpIAogIC9TdWJqZWN0ICh1bnNwZWNpZmllZCkgL1RpdGxlICh1bnRpdGxlZCkgL1RyYXBwZWQgL0ZhbHNlCj4+CmVuZG9iago2IDAgb2JqCjw8Ci9Db3VudCAxIC9LaWRzIFsgMyAwIFIgXSAvVHlwZSAvUGFnZXMKPj4KZW5kb2JqCjcgMCBvYmoKPDwKL0ZpbHRlciBbIC9BU0NJSTg1RGVjb2RlIC9GbGF0ZURlY29kZSBdIC9MZW5ndGggMTMxCj4+CnN0cmVhbQpHYXBRaDBFPUYsMFVcSDNUXHBOWVReUUtrP3RjPklQLDtXI1UxXjIzaWhQRU1fP0NXNEtJU2k5ME1qRy5pZklDSyVLQE9lPSRIakk6Wmk5YkIyOyMkPyVwJyIrOyMvIWxLW0Y5VWNjTzc+b1leOjZGJTpsWnA6SzpEdWZxZT9QbE5+PmVuZHN0cmVhbQplbmRvYmoKeHJlZgowIDgKMDAwMDAwMDAwMCA2NTUzNSBmIAowMDAwMDAwMDYxIDAwMDAwIG4gCjAwMDAwMDAwOTIgMDAwMDAgbiAKMDAwMDAwMDE5OSAwMDAwMCBuIAowMDAwMDAwNDAyIDAwMDAwIG4gCjAwMDAwMDA0NzAgMDAwMDAgbiAKMDAwMDAwMDczMSAwMDAwMCBuIAowMDAwMDAwNzkwIDAwMDAwIG4gCnRyYWlsZXIKPDwKL0lEIApbPDlhYjQyMzVhOTRmOWFkM2Q0NTAyZDJiOTU5MmRkZTBhPjw5YWI0MjM1YTk0ZjlhZDNkNDUwMmQyYjk1OTJkZGUwYT5dCiUgUmVwb3J0TGFiIGdlbmVyYXRlZCBQREYgZG9jdW1lbnQgLS0gZGlnZXN0IChvcGVuc291cmNlKQoKL0luZm8gNSAwIFIKL1Jvb3QgNCAwIFIKL1NpemUgOAo+PgpzdGFydHhyZWYKMTAxMQolJUVPRgo=','base64')},
  {name:'imagen-ficticia.png',mime:'image/png',bytes:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABgAAAAYCAIAAABvFaqvAAAAIklEQVR4nGP8n6LBQA3ARBVTRg0aNWjUoFGDRg0aNYgiAAA4xgG7IqSh5gAAAABJRU5ErkJggg==','base64')},
  {name:'firma-invalida.pdf',mime:'application/pdf',bytes:Buffer.from('<html>Fixture of invalid signature</html>')}
 ];
 for(const asset of assets){
  const f=new FormData();f.set('caseId',c.id);f.set('context','PATIENT_NEW');f.set('displayName','Soporte ficticio '+asset.name);f.set('file',new File([asset.bytes],asset.name,{type:asset.mime}));
  asset['id']=(await read('/api/attachment',admin,f)).id;
 }
 const assigned=await cookie('assigned.test',specPin),notAssigned=await cookie('unassigned.test',specPin);
 const filesUri='/api/programming/case-files?case='+encodeURIComponent(c.id);
 assert.deepEqual((await read(filesUri,admin)).files.map(x=>x.name),assets.map(x=>'Soporte ficticio '+x.name));
 await api(filesUri,'',undefined,401);await api(filesUri,assigned,undefined,403);
 const otherSite=(await read('/api/sites',admin,{name:'Sede sin documentos',rooms:['QNO 1']},201)).site.id;
 await api(filesUri+'&site='+otherSite,admin,undefined,404);
 for(const a of assets){
  const fileUri='/api/programming/case-file?'+new URLSearchParams({case:c.id,id:a['id']});
  const disposition=await api(fileUri,admin);
  assert.match(disposition.headers.get('content-disposition')!,/^attachment/);
  assert.deepEqual(Buffer.from(await disposition.arrayBuffer()),a.bytes);
  const reject=a.name==='firma-invalida.pdf';
  const preview=await api(fileUri+'&preview=1',admin,undefined,reject?415:200);
  if(!reject){assert.equal(preview.headers.get('content-type'),a.mime);assert.match(preview.headers.get('cache-control')!,/no-store/);assert.deepEqual(Buffer.from(await preview.arrayBuffer()),a.bytes);}
  await api(fileUri+'&site='+otherSite,admin,undefined,404);
 }
 const snapshot=(await read('/api/specialists/program?date='+day,assigned)).program;
 assert.equal(snapshot.length,1);assert.equal(snapshot[0].patient,c.paciente);
 assert.deepEqual((await read('/api/specialists/program?date='+day,notAssigned)).program,[]);
 assert.deepEqual((await read('/api/specialists/program?date=2027-03-04',assigned)).program,[]);
 const endpoint='/api/specialists/assigned-cases?month='+day.slice(0,7);
 const list=(await read(endpoint,assigned)).cases;assert.equal(list.length,1);assert.equal(list[0].id,c.id);
 assert.deepEqual(list[0].attachments.map(x=>x.name).sort(),assets.map(a=>a.name).sort());
 assert.deepEqual((await read(endpoint,notAssigned)).cases,[]);
 for(const a of assets){
  const uri='/api/specialists/case-attachment?id='+a['id'];
  const download=await api(uri,assigned);assert.match(download.headers.get('content-disposition')!,/^attachment/);
  assert.deepEqual(Buffer.from(await download.arrayBuffer()),a.bytes);
  const inline=uri+'&preview=1';
  await api(inline,'',undefined,401);await api(inline,notAssigned,undefined,404);
  await api(inline+'&site=inexistente',assigned,undefined,403);
  {
   const rejected=a.name==='firma-invalida.pdf';const opened=await api(inline,assigned,undefined,rejected?415:200);
   if(rejected){assert.match((await opened.json()).error,/Vista previa no disponible/);continue;}
   assert.equal(opened.headers.get('content-type'),a.mime);assert.match(opened.headers.get('content-disposition')!,/^inline/);
   assert.match(opened.headers.get('cache-control')!,/no-store/);assert.equal(opened.headers.get('x-content-type-options'),'nosniff');
   assert.match(opened.headers.get('content-security-policy')!,/script-src 'none'/);
   assert.deepEqual(Buffer.from(await opened.arrayBuffer()),a.bytes);
  }
 }
 assert((await read(endpoint,assigned)).cases[0].attachments.every(a=>a.review.accessedAt&&!a.review.confirmedAt));
 await read('/api/specialists/case-review',assigned,{id:assets[0]['id']});
 assert((await read('/api/board?date='+day,admin)).rows.find(x=>x.id===c.id).docReviews.some(r=>r.name===who&&r.confirmed===1));
 console.log('PASÓ: agenda y caso del especialista enlazado, PDF/PNG auténticos byte a byte, sin permiso para otra cuenta y sede, sin confirmación automática'+', vista previa privada y rechazo de MIME fraudulento');
 if(Bun.env.STAY_OPEN==="1")await new Promise(()=>{});
 process.exit(0);
}catch(error){console.error(error);process.exit(1);}
