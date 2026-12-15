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
 await send('/health',null);await api('meta',null,401);
 await send('/api/login','demo',200,{user:'demo',pin});
 const second=(await send('/api/sites','demo',201,{name:'Segunda ficticia',rooms:['QNO 1']})).site.id;
 await send('/api/roles','demo',200,{id:'REPORTANTE_QX',nombre:'Auxiliar de prueba',permisos:['TICKETS_REPORTAR']});
 await send('/api/roles','demo',200,{id:'MEDICION_QX',nombre:'Medición técnica',permisos:['TICKETS_INDICADORES']});
 for(const [user,role] of [['enf','REPORTANTE_QX'],['tec','BIOMEDICOS'],['sis','SISTEMAS'],['man','MANTENIMIENTO'],['com','COMPRAS'],['ind','MEDICION_QX']]){
  await send('/api/users','demo',200,{rol:role,usuario:user+'.ficticio',nombre:'Prueba '+user,pin:'Ficticia987',forceChange:false,document:'TEST-2000',documentType:'OT',sites:['principal']});
  await send('/api/login',user,200,{user:user+'.ficticio',pin:'Ficticia987'});
 }
 const area='QNO:QNO 1';
 assert((await api('meta','enf')).areas.some(x=>x.id===area));
 await api('assets','enf',403,{area,label:'Cielítica 1',kind:'FIJO'});
 const asset=(await api('assets','demo',200,{area,label:'Cielítica 1',kind:'FIJO',code:'ACT-FICTICIO-01'})).id;
 const supplies=(await api('areas','demo',200,{label:'Depósito de prueba'})).id;
 assert((await api('meta','demo')).areas.some(x=>x.id===supplies));
 await api('assets?area='+encodeURIComponent(area),'enf');
 assert.equal((await api('assets?area='+encodeURIComponent(area),'enf')).rows[0].kind,'FIJO');
 assert.equal((await api('assets?area='+encodeURIComponent(area)+'&site='+second,'demo')).rows.length,0);
 await api('assets?area='+encodeURIComponent(area)+'&site='+second,'tec',403);
 const form={department:'BIOMEDICOS',area,asset,description:'No enciende en la verificación de prueba',clientKey:randomUUID(),reporter:'Nombre falso inyectado'};
 await api('tickets','enf',400,{...form,area:'BODEGA'});
 const created=(await api('tickets','enf',201,form)).ticket;
 assert.match(created.folio,/^QXT-\d{8}-[0-9A-F]{12}$/);
 assert.deepEqual((await api('tickets','enf',200,form)).ticket,created);
 assert.equal((await api('meta?alerts=1','tec')).count,1);
 assert.equal((await api('meta?alerts=1','sis')).count,0);
 assert.equal((await api('tickets?id='+created.id,'tec')).ticket.reporter,'Prueba enf');
 await api('tickets?id='+created.id,'sis',404);
 await api('tickets?id='+created.id,'man',404);
 await api('tickets?id='+created.id,'com',404);
 await api('tickets?id='+created.id,'ind',403);
 await api('tickets?id='+created.id+'&site='+second,'demo',404);
 await api('indicators','enf',403);assert.equal((await api('indicators','ind')).rows[0].n,1);
 const log=(who,action,status=200)=>api('actions',who,status,{id:created.id,action,note:'Seguimiento ficticio '+action});
 await log('enf','CLOSE',403);
 await log('tec','START');await log('tec','NOTE');await log('tec','REFER');
 await log('tec','CLOSE',409);
 assert.equal((await api('meta?alerts=1','com')).count,1);await log('com','PURCHASE');await log('com','EXTERNAL');
 assert.equal((await api('meta?alerts=1','com')).count,0);
 await log('tec','CLOSE');
 const result=await api('tickets?id='+created.id,'enf');
 assert.equal(result.ticket.status,'GESTIONADO');
 assert.equal(result.events.length,6);
 await log('tec','NOTE',409);
 const counts=(await api('indicators','ind')).rows;
 assert.equal(counts[0].status,'GESTIONADO');
 assert.equal(counts[0].awaiting_purchase,0);
 await api('assets','demo',200,{area,action:'archive',id:asset});
 assert.equal((await api('assets?area='+encodeURIComponent(area),'enf')).rows.length,0);
 assert.equal((await api('tickets?id='+created.id,'tec')).ticket.asset_label,'Cielítica 1');
 const web=await fetch(root+'/');assert((await web.text()).includes('qxTechContent'));
 assert((await (await fetch(root+'/technical-tickets.js')).text()).includes('Descargar PDF'));
 console.log('PASS: perfiles, área y activo fijo, idempotencia, alertas por destino, remisión/gestión, indicador con permiso, aislamiento por sede e historial.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
