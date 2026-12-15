import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const schema='qx_simulation',port='18934',root='http://127.0.0.1:'+port,pin='SoloSimulacro37';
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
const api=(path:string,who:string|null,status=200,body?:any)=>send('/api/operational-controls/'+path,who,status,body);
const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a3i8AAAAASUVORK5CYII=';
function check(kind,place,data,extra={}){return {kind,place,data,signature:png,clientKey:randomUUID(),...extra}}
try{
 await api('meta',null,401);
 await send('/api/login','demo',200,{user:'demo',pin});
 const {site:second}=await send('/api/sites','demo',201,{name:'Segunda institución simulada',rooms:['QNO 7']});
 await send('/api/roles','demo',200,{id:'JEFE_QX_FICTICIO',nombre:'Enfermero profesional',permisos:['CONTROL_CARROS','CONTROL_VALIDAR']});
 await send('/api/roles','demo',200,{id:'EXPORT_QX_FICTICIO',nombre:'Auditor sin registro',permisos:['CONTROL_EXPORTAR']});
 for(const [user,r,c] of [['aux','AUXILIAR_CONTROL_QX','Auxiliar de enfermería'],['enf','JEFE_QX_FICTICIO','Enfermero profesional'],['aud','EXPORT_QX_FICTICIO','Auditor'],['no','COMPRAS','Compras']]){
  await send('/api/users','demo',200,{rol:r,usuario:user+'.ficticio',nombre:'Prueba '+user,cargo:c,pin:'Ficticia987',forceChange:false,document:'TEST-2000',documentType:'OT',sites:['principal']});
  await send('/api/login',user,200,{user:user+'.ficticio',pin:'Ficticia987'});
 }
 await api('meta','no',403);
 const settings=await api('meta','demo');const month=settings.day.slice(0,7),area='QNO:QNO 1';
 assert(settings.places.some(p=>p.key===area));
 assert.equal(settings.places.find(p=>p.key==='BODEGA').requiresStaff,false);
 const chief=settings.chiefs.find(c=>c.name==='Prueba enf');assert(chief);
 assert(!settings.chiefs.some(c=>c.name==='Prueba aux'));
 await api('chief','demo',200,{userId:chief.id});
 assert.equal((await api('meta?site='+second.id,'demo')).chief,null);
 await api('chief?site='+second.id,'demo',400,{userId:chief.id});
 const limits={tempMin:18,tempMax:24,humidityMin:40,humidityMax:60};
 await api('places','demo',200,{key:area,type:'AREA',name:'QNO 1',limits});
 const {key:cart}=await api('places','demo',200,{type:'CART',name:'Carro ficticio',location:'Recuperación',checkItems:['Verificación ficticia'],limits:null});
 const env=check('ENV_AREA',area,{temp:27,humidity:50,note:'Notificado en simulación'});
 await api('records','aux',400,{...env,data:{temp:27,humidity:50}});
 let e=await api('records','aux',201,env);
 assert.equal((await api('records','aux',200,env)).id,e.id);
 await api('records','aux',409,{...env,clientKey:randomUUID()});
 const saved=(await api('records?id='+e.id,'aux')).record;
 assert.equal(saved.data.outside,true);assert.deepEqual(saved.data.limits,limits);
 assert.equal(saved.actor,'Prueba aux');assert.equal(saved.signature,png);
 await api('records?id='+e.id,'enf',404);
 await api('records?id='+e.id+'&site='+second.id,'demo',404);
 const clean=(await api('records','aux',201,check('CLEAN_AREA',area,{worker:'Persona servicios generales ficticia',frequency:'SEMANAL'}))).id;
 await api('review','demo',403,{id:clean,status:'VALIDATED',signature:png});
 await api('review','aux',403,{id:clean,status:'VALIDATED',signature:png});
 await api('review','enf',400,{id:clean,status:'VALIDATED'});
 assert.equal((await api('meta?alerts=1','enf')).reviewCount,1);
 await api('review','enf',200,{id:clean,status:'VALIDATED',signature:png});
 await api('review','enf',409,{id:clean,status:'VALIDATED',signature:png});
 assert.equal((await api('records?id='+clean,'aud')).record.review.actor,'Prueba enf');
 await api('records','enf',201,check('CLEAN_CART',cart,{frequency:'DIARIO'}));
 const x=check('CART_CHECK',cart,{seal:'DEMO0001',items:[{name:'Verificación ficticia',status:'C'}]},{photo:png});
 await api('records','aux',403,x);
 await api('records','enf',400,{...x,photo:'data:image/svg+xml;base64,AAAA'});
 await api('records','enf',400,{...x,data:{...x.data,seal:'NC'}});
 const z=(await api('records','enf',201,x)).id;
 await api('evidence?id='+z,'aux',404);
 assert.equal((await api('evidence?id='+z,'aud')).photo,png);
 await api('records','enf',409,{...x,clientKey:randomUUID()});
 const c=(await api('records','enf',201,check('ENV_CART',cart,{temp:21,humidity:55}))).id;
 assert.equal((await api('records?id='+c,'aud')).record.data.outside,null);
 const count={items:[{name:'Insumo de prueba',required:20,count:14,lot:'A',expiry:'2028-09-01'},{name:'Insumo de prueba',required:20,count:6,lot:'B',expiry:'2028-10-01'}],oldSeal:'S1',newSeal:'S2',nextDate:settings.day};
 const inventory=(await api('records','enf',201,check('CART_COUNT',cart,count))).id;
 assert.equal((await api('records?id='+inventory,'aud')).record.data.items[1].required,null);
 await api('records','aux',201,check('SERVICE_COUNT','BODEGA',{items:[{name:'Guante demo',required:20,count:0,note:'Prueba nombre'}]}));
 await api('export','aux',403,{kind:'ENV_AREA',month});
 for(const kind of ['ENV_AREA','CLEAN_AREA','CLEAN_CART','CART_CHECK','CART_COUNT','ENV_CART','SERVICE_COUNT'])assert.equal((await api('export','aud',200,{kind,month})).records.length,1);
 const overview=await api('records?month='+month,'aux');assert.equal(overview.records.length,3);assert(!('signature' in overview.records[0]));
 const {id:rule}=await api('schedules','demo',200,{place:'RECUPERACION',kind:'ENV_AREA',at:'00:00',window:20,days:[0,1,2,3,4,5,6],blocking:true});
 assert((await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule&&a.blocking&&!a.bypassed));
 assert((await api('meta?alerts=1','aux')).alerts.some(a=>a.id===rule&&!a.blocking));
 await api('bypass','demo',200,{id:rule,note:'Aplazamiento ficticio; flujo asistencial continúa.'});
 assert((await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule&&a.bypassed));
 await api('records','aux',201,check('ENV_AREA','RECUPERACION',{temp:20,humidity:50,slot:rule}));
 assert(!(await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule));
 await api('records?month='+month+'&site='+second.id,'aux',403);
 assert.equal((await api('records?month='+month+'&site='+second.id,'demo')).records.length,0);
 if(Bun.env.CONTROL_BROWSER_HOLD==='1'){console.log('BROWSER READY',root);await new Promise<void>(r=>setTimeout(r,120000));}
 console.log('PASS: seven formats, authorization and site isolation, no thresholds assumed, signatures, reminders, evidence, counts, audit flows.');process.exit(0);
}catch(e){console.error(e);process.exit(1);}
