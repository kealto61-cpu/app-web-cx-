// Detached in-memory simulation only: bun run tests/clinical-file-review-http.ts
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {PIN_ALGORITHM,hashPin} from '../auth-security';
const engine=new PGlite(),sql=pgliteAdapter(engine),schema='qx_simulation';
mock.module('postgres',()=>({default:(_url,options)=>{
 const ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...sql,async unsafe(q,args=[]){await ready;return sql.unsafe(q,args)},async begin(cb){await ready;return sql.begin(cb)}};
}}));
const pin='SynthTrace61',specPin='OnlyFictitious61',pepper=randomBytes(32).toString('hex'),port='18841';
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fake@localhost/never-connect',DATA_MODE:'SIMULATED',DB_SCHEMA:schema,PORT:port,DEMO_ADMIN_PIN:pin,SESSION_SECRET:randomBytes(32).toString('hex'),AUTH_PEPPER:pepper});
for(const secret of ['QX_RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[secret];
await import('../server');
const base='http://127.0.0.1:'+port;
const originalFetch=fetch;
globalThis.fetch=((input,opts)=>{assert.equal(new URL(typeof input==='string'||input instanceof URL?input:input.url).origin,base);return originalFetch(input,opts);}) as typeof fetch;
async function request(path:string,opts:{cookie?:string;body?:any;origin?:string;status?:number;binary?:boolean}={}){
 const post=opts.body!==undefined,form=opts.body instanceof FormData;
 const r=await fetch(base+path,{headers:{...(form?{}:{'content-type':'application/json'}),...(opts.cookie?{cookie:opts.cookie}:{}),...(opts.origin?{origin:opts.origin}:{})},
 ...(post?{method:'POST',body:form?opts.body:JSON.stringify(opts.body)}:{})});
 const result=opts.binary?await r.text():await r.json();
 assert.equal(r.status,opts.status||200,path+' '+JSON.stringify(result));
 return {result,cookie:r.headers.get('set-cookie')?.split(';')[0]||''};
}
try{
 const {cookie:admin}=await request('/api/login',{body:{user:'demo',pin}});
 const {result:{site}}=await request('/api/sites',{cookie:admin,body:{name:'Sede control sintética',rooms:['QNO 1']},status:201});
 const uid='fictitious-specialist-'+randomUUID(),user='doc.test.trace',doctor='ANA DEMO CIRUJANA',day='2027-03-03';
 await sql.unsafe('insert into qx_users(user_id,username,payload) values($1,$2,$3::jsonb)',[uid,user,JSON.stringify({
  'ID USUARIO':uid,'USUARIO':user,'NOMBRE':doctor,'ROL':'ESPECIALISTA','ESTADO':'ACTIVO','SERVICIO':'UROLOGÍA',
  'SEDES AUTORIZADAS':['principal'],'HASH PIN':await hashPin(specPin,pepper),'ALGORITMO PIN':PIN_ALGORITHM,'VERSIÓN SESIÓN':'1','CAMBIO PIN REQUERIDO':'NO'
 })]);
 await sql.unsafe("insert into qx_program_slot(id,day,room,start_time,end_time,specialist,specialty,specialist_uid) values('synthetic-slot',$1,'QNO 1','07:00','11:00',$2,'UROLOGÍA',$3)",[day,doctor,uid]);
 const {result:{case:c}}=await request('/api/patient',{cookie:admin,body:{fecha:day,hora:'09:00',documento:'APTO-FICTICIO-800',paciente:'PERSONA FICTICIA',procedimiento:'Ensayo ficticio',qno:'QNO 1',cups:'123456',tiempoQx:'30'}});
 const contents='%PDF-1.4\n% Documento ficticio sin datos reales.\n%%EOF';
 const fd=new FormData();fd.set('caseId',c.id);fd.set('context','PATIENT_NEW');fd.set('file',new File([contents],'ficticio.pdf',{type:'application/pdf'}));
 const {result:{id}}=await request('/api/attachment',{cookie:admin,body:fd});
 const {cookie:spec}=await request('/api/login',{body:{user,pin:specPin}});
 const review='/api/specialists/case-review',download='/api/specialists/case-attachment?id='+id;
 await request(review,{body:{id},status:401});
 await request(review,{cookie:admin,body:{id},status:403});
 await request(review+'?site='+site.id,{cookie:spec,body:{id},status:403});
 await request(review,{cookie:spec,body:{id},status:409});
 assert.equal((await request(download,{cookie:spec,binary:true})).result,contents);
 const stats=async(siteQuery='')=>(await request('/api/board?date='+day+siteQuery,{cookie:admin})).result.rows.find(x=>x.id===c.id);
 assert.equal((await stats()).docReviews[0].confirmed,0);
 await request(review,{cookie:spec,body:{id},origin:'https://ejemplo.invalid',status:403});
 const {result:{review:r}}=await request(review,{cookie:spec,body:{id,name:'NO AUTORIZADO'}});
 assert.equal(r.name,doctor);assert.ok(r.confirmedAt);assert.deepEqual(Object.keys(r).sort(),['accessedAt','confirmedAt','name']);
 assert.match((await stats()).docReviews[0].name,/ANA DEMO/);
 const transfer={id:c.id,target:site.id,date:day,time:'09:00',room:'QNO 1',reason:'Ensayo con datos ficticios',originalDate:day,originalTime:'09:00',originalRoom:'QNO 1'};
 await request('/api/programming/transfer',{cookie:admin,body:transfer,status:409});
 assert.equal((await stats()).docReviews[0].confirmed,1);
 await request('/api/programming/transfer',{cookie:admin,body:{...transfer,time:'12:00'}});
 assert.equal(await stats(),undefined);
 const moved=await stats('&site='+site.id);
 assert.equal(moved.docReviews[0].confirmed,1);assert.equal(moved.docReviews[0].confirmedAt,r.confirmedAt);
 await request(download,{cookie:spec,status:404});
 await request(download+'&site='+site.id,{cookie:spec,status:403});
 console.log('PASÓ: autorización por cuenta/sede, descarga no confunde revisión, confirmación explícita y trazabilidad conservada tras traslado atómico.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1);}
