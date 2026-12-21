import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const schema='qx_simulation',port='18921',root='http://127.0.0.1:'+port,pin='SoloSimulacro37';
mock.module('postgres',()=>({default:(_url,options)=>{
 const adapter=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter, async unsafe(sql,args=[]){await ready;return adapter.unsafe(sql,args)}, async begin(cb){await ready;return adapter.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fake@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:schema,DEMO_ADMIN_PIN:pin,PORT:port,AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
for(const k of ['QX_RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[k];
const actual=globalThis.fetch;globalThis.fetch=((input,opts)=>{const url=typeof input==='string'||input instanceof URL?String(input):input.url;assert.equal(new URL(url).origin,root);return actual(input,opts)}) as typeof fetch;
await import('../server.ts');
const cookies=new Map();
async function send(path:string,who:string|null,expected=200,body?:any){
 const res=await fetch(root+path,{headers:{'content-type':'application/json',...(who&&cookies.has(who)?{cookie:cookies.get(who)}:{})},...(body===undefined?{}:{method:'POST',body:JSON.stringify(body)})});
 const out=await res.json();assert.equal(res.status,expected,path+' '+JSON.stringify(out));
 if(path==='/api/login'&&who)cookies.set(who,res.headers.get('set-cookie')!.split(';')[0]);
 return out;
}
const api=(path:string,who:string|null,status=200,body?:any)=>send('/api/technical/'+path,who,status,body);
try{
 await send('/health',null);await send('/api/support/error-guide',null,401);
 await send('/api/login','demo',200,{user:'demo',pin});
 const second=(await send('/api/sites','demo',201,{name:'Segunda ficticia',rooms:['QNO 1']})).site.id;
 await send('/api/roles','demo',200,{id:'REPORTANTE_QX',nombre:'Auxiliar de prueba',permisos:['TICKETS_REPORTAR']});
 await send('/api/roles','demo',200,{id:'MEDICION_QX',nombre:'Medición técnica',permisos:['TICKETS_INDICADORES']});
 for(const [user,role] of [['enf','REPORTANTE_QX'],['tec','BIOMEDICOS'],['sis','SISTEMAS'],['man','MANTENIMIENTO'],['com','COMPRAS'],['ind','MEDICION_QX']]){
  await send('/api/users','demo',200,{rol:role,usuario:user+'.ficticio',nombre:'Prueba '+user,pin:'Ficticia987',forceChange:false,document:'TEST-2000',documentType:'OT',sites:['principal']});
  await send('/api/login',user,200,{user:user+'.ficticio',pin:'Ficticia987'});
 }

 const guide='/api/support/error-guide';
 await send(guide,'enf',403);
 await send(guide,'com',403);
 await send(guide,'demo',405,{});
 const list=(await send(guide,'demo')).entries;
 assert.equal(list.length,13);
 assert.deepEqual((await send(guide,'tec')).entries,list);
 assert.deepEqual((await send(guide,'sis')).entries,list);
 assert.deepEqual((await send(guide,'man')).entries,list);
 const res=await fetch(root+guide,{headers:{cookie:cookies.get('demo')!}});
 assert.equal(res.headers.get('cache-control'),'no-store');
 const rendered=await (await fetch(root+'/')).text();
 assert(rendered.includes('qxErrorGuideDialog'));
 assert(rendered.includes('data-qx-error-guide'));
 const file=await (await fetch(root+'/error-notices.js')).text();
 assert(file.includes('QX-RED-001'));
 assert(!file.includes('La sesión expiró, fue cerrada'));
 console.log('PASS: guía autenticada, cinco perfiles y acceso anónimo, sin caché ni contenido del catálogo en los recursos públicos.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
