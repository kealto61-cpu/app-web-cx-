import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const schema='qx_simulation',port='18934',root='http://127.0.0.1:'+port,pin='SoloSimulacro37!';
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
function check(kind,place,data,extra={}){return {kind,place,data:{...(['ENV_AREA','ENV_CART','CART_CHECK','SERVICE_COUNT'].includes(kind)?{shift:kind==='CART_CHECK'?'C':'M'}:{}),...data},signature:png,clientKey:randomUUID(),...extra}}
try{
 await api('meta',null,401);
 await send('/api/login','demo',200,{user:'demo',pin});
 const {site:second}=await send('/api/sites','demo',201,{name:'Segunda institución simulada',rooms:['QNO 7']});
 await send('/api/roles','demo',200,{id:'JEFE_QX_FICTICIO',nombre:'Enfermero profesional',permisos:['CONTROL_CARROS','CONTROL_VALIDAR']});
 await send('/api/roles','demo',200,{id:'EXPORT_QX_FICTICIO',nombre:'Auditor sin registro',permisos:['CONTROL_EXPORTAR']});
 for(const [user,r,c] of [['aux','AUXILIAR_CONTROL_QX','Auxiliar de enfermería'],['enf','JEFE_QX_FICTICIO','Enfermero profesional'],['aud','EXPORT_QX_FICTICIO','Auditor'],['no','COMPRAS','Compras']]){
  await send('/api/users','demo',200,{rol:r,usuario:user+'.ficticio',nombre:'Prueba '+user,cargo:c,pin:'Ficticia987!',forceChange:false,document:'TEST-2000',documentType:'OT',sites:['principal']});
  await send('/api/login',user,200,{user:user+'.ficticio',pin:'Ficticia987!'});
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
 await api('records','aux',400,{...env,data:{temp:27,humidity:50,shift:'C'}});
 await api('records','aux',400,check('ENV_AREA',area,{temp:23,humidity:50,shift:'C'}));
 let e=await api('records','aux',201,env);
 assert.equal((await api('records','aux',200,env)).id,e.id);
 await api('records','aux',409,{...env,clientKey:randomUUID()});
 const saved=(await api('records?id='+e.id,'aux')).record;
 assert.equal(saved.data.outside,true);assert.deepEqual(saved.data.limits,limits);
 assert.equal(saved.actor,'Prueba aux');assert.equal(saved.signature,png);assert.equal(saved.data.shift,'M');
 await api('records','aux',400,check('ENV_AREA',area,{temp:22,humidity:50,shift:''}));
 await api('places','demo',200,{key:area,type:'AREA',name:'QNO 1',limits:{...limits,tempMax:30}});
 const evening=await api('records','aux',201,check('ENV_AREA',area,{temp:27,humidity:50,shift:'N'}));
 const nightRecord=(await api('records?id='+evening.id,'aux')).record;
 assert.equal(nightRecord.data.outside,false);assert.equal(nightRecord.data.limits.tempMax,30);
 assert.equal((await api('records?id='+e.id,'aux')).record.data.limits.tempMax,24);
 await api('records?id='+e.id,'enf',404);
 await api('records?id='+e.id+'&site='+second.id,'demo',404);
 const clean=(await api('records','aux',201,check('CLEAN_AREA',area,{worker:'Persona servicios generales ficticia',frequency:'TERMINAL'}))).id;
 await api('review','demo',403,{id:clean,status:'VALIDATED',signature:png});
 await api('review','aux',403,{id:clean,status:'VALIDATED',signature:png});
 await api('review','enf',400,{id:clean,status:'VALIDATED'});
 assert.equal((await api('meta?alerts=1','enf')).reviewCount,1);
 await api('review','enf',200,{id:clean,status:'VALIDATED',signature:png});
 await api('review','enf',409,{id:clean,status:'VALIDATED',signature:png});
 assert.equal((await api('records?id='+clean,'aud')).record.review.actor,'Prueba enf');
 await api('records','enf',201,check('CLEAN_CART',cart,{frequency:'CIERRE'}));
 const x=check('CART_CHECK',cart,{seal:'DEMO0001',sealStatus:'C',items:[{name:'Verificación ficticia',status:'C'}]},{photo:png});
 await api('records','aux',403,x);
 await api('records','enf',400,{...x,photo:'data:image/svg+xml;base64,AAAA'});
 await api('records','enf',400,{...x,data:{...x.data,seal:'SIN SELLO',sealStatus:'NC'}});
 const z=(await api('records','enf',201,x)).id;
 await api('evidence?id='+z,'aux',404);
 assert.equal((await api('evidence?id='+z,'aud')).photo,png);
 const nightCart=(await api('records','enf',201,check('CART_CHECK',cart,{...x.data,shift:'N',seal:'DEMO0002'},{photo:png}))).id;
 assert.notEqual(z,nightCart);
 assert.equal((await api('records?id='+nightCart,'aud')).record.data.seal,'DEMO0002');
 await api('records','enf',409,{...x,clientKey:randomUUID()});
 const c=(await api('records','enf',201,check('ENV_CART',cart,{temp:21,humidity:55}))).id;
 assert.equal((await api('records?id='+c,'aud')).record.data.outside,null);
 const count={items:[{name:'Insumo de prueba',required:20,count:14,lot:'A',expiry:'2028-09-01'},{name:'Insumo de prueba',required:20,count:6,lot:'B',expiry:'2028-10-01'}],oldSeal:'S1',newSeal:'S2',nextDate:settings.day};
 const inventory=(await api('records','enf',201,check('CART_COUNT',cart,count))).id;
 assert.equal((await api('records?id='+inventory,'aud')).record.data.items[1].required,null);
 const catInput={place:'BODEGA',revision:'',items:[{name:'Guante demo',unit:'par',required:20}]};
 await api('inventory-catalog','aux',403,catInput);
 const cat=await api('inventory-catalog','demo',200,catInput);
 assert.equal((await api('inventory-catalog?place=BODEGA','aux')).revision,cat.revision);
 const currentCount={catalogRevision:cat.revision,items:[{id:cat.items[0].id,count:0}]};
 await api('records','aux',400,check('SERVICE_COUNT','BODEGA',{...currentCount,items:[{...currentCount.items[0],required:99}]}));
 const countId=(await api('records','aux',201,check('SERVICE_COUNT','BODEGA',currentCount))).id;
 await api('inventory-catalog','demo',200,{place:'BODEGA',revision:cat.revision,items:[{...cat.items[0],required:42}]});
 await api('records','aux',409,check('SERVICE_COUNT','BODEGA',{...currentCount,shift:'T'}));
 const locked=(await api('records?id='+countId,'aux')).record;
 assert.deepEqual([locked.data.items[0].required,locked.data.items[0].count],[20,0]);
 await api('export','aux',403,{kind:'ENV_AREA',month});
 for(const kind of ['ENV_AREA','CLEAN_AREA','CLEAN_CART','CART_CHECK','CART_COUNT','ENV_CART','SERVICE_COUNT'])assert.equal((await api('export','aud',200,{kind,month})).records.length,['ENV_AREA','CART_CHECK'].includes(kind)?2:1);
 const overview=await api('records?month='+month,'aux');assert.equal(overview.records.length,4);assert(!('signature' in overview.records[0]));
 const {key:emptyCart}=await api('places','demo',200,{type:'CART',name:'Carro sin criterios',location:'Simulación'});
 await api('schedules','demo',400,{place:emptyCart,kind:'CART_CHECK',at:'00:00',window:20,days:[0,1,2,3,4,5,6],blocking:true,shift:'C'});
 const {id:rule}=await api('schedules','demo',200,{place:'RECUPERACION',kind:'ENV_AREA',at:'00:00',window:20,days:[0,1,2,3,4,5,6],blocking:true,shift:'M'});
 assert((await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule&&a.blocking&&!a.bypassed));
 assert((await api('meta?alerts=1','aux')).alerts.some(a=>a.id===rule&&a.blocking&&!a.bypassed));
 assert(!(await api('meta?alerts=1','aud')).alerts.some(a=>a.id===rule));
 await api('bypass','aux',400,{id:rule,note:'No autorizado'});
 await api('bypass','demo',200,{id:rule,note:'Aplazamiento ficticio; flujo asistencial continúa.'});
 assert((await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule&&a.bypassed));
 await api('records','aux',201,check('ENV_AREA','RECUPERACION',{temp:20,humidity:50,slot:rule}));
 assert(!(await api('meta?alerts=1','demo')).alerts.some(a=>a.id===rule));
 await api('records?month='+month+'&site='+second.id,'aux',403);
 assert.equal((await api('records?month='+month+'&site='+second.id,'demo')).records.length,0);

 // Synthetic scoped location: the parent permission still limits the actions.
 assert(settings.users.some(u=>u.name==='Prueba aux'));
 const {key:virtual}=await api('places','demo',200,{type:'AREA',name:'Bodega virtual de prueba',location:'Depósito',limits:null,restricted:true,kinds:['ENV_AREA']});
 const restricted=check('ENV_AREA',virtual,{temp:20,humidity:50});
 assert(!(await api('meta','aux')).places.some(p=>p.key===virtual));
 await api('records','aux',403,restricted);
 const aux=settings.users.find(u=>u.name==='Prueba aux'),aud=settings.users.find(u=>u.name==='Prueba aud');
 await api('grants','demo',200,{place:virtual,userId:aux.id,actions:['record']});
 const v=(await api('records','aux',201,restricted)).id;
 const vrow=(await api('records?id='+v,'aux')).record;
 assert.equal(vrow.data.outside,null);
 assert((await api('meta','aux')).places.some(p=>p.key===virtual&&!p.requiresStaff));
 const t=(await api('records','aux',201,check('ENV_AREA',virtual,{temp:20,humidity:50,shift:'T'}))).id;assert(t);
 const withoutGrant=await api('export','aud',200,{kind:'ENV_AREA',month});
 assert(!withoutGrant.records.some(r=>r.id===v));
 await api('records?id='+v,'aud',404);
 await api('grants','demo',200,{place:virtual,userId:aud.id,actions:['export']});
 assert((await api('export','aud',200,{kind:'ENV_AREA',month})).records.some(r=>r.id===v));
 await api('grants','demo',200,{place:virtual,userId:aux.id,actions:[]});
 await api('records?id='+v,'aux',404);
 await api('grants','demo',200,{place:virtual,userId:aux.id,actions:['record']});
 await api('amendments','aud',403,{id:v,note:'No es el autor',signature:png});
 await api('amendments','aux',400,{id:v,note:'Nota sin firma'});
 await api('amendments','aux',201,{id:v,note:'Aclaración ficticia del autor, conserva la lectura original.',signature:png});
 const vdetail=(await api('records?id='+v,'aux')).record;
 assert.equal(vdetail.amendments.length,1);assert.equal(vdetail.data.temp,20);
 const ind=(await api('indicators?month='+month+'&place='+virtual,'aud')).totals;
 assert.equal(ind.measured,0);assert.equal(ind.outside,0);
 await api('indicators?month='+month,'aux',403);
 const oldId=randomUUID();
 await engine.query(`insert into qx_simulation.qx_control_records(id,kind,place,place_name,day,stamp,actor_id,actor,role,signature,data,client_key,slot_key)
 values($1,'ENV_AREA',$2,'QNO 1',$3,'09:00',$4,'Prueba aux','Auxiliar',$5,$6::jsonb,$7,'SIN_FRANJA')`,[oldId,area,settings.day,aux.id,png,JSON.stringify({temp:21,humidity:51}),randomUUID()]);
 const before=(await api('records?id='+oldId,'aud')).record;
 assert(!before.data.shift,'Un dato histórico no cambia de turno automáticamente');
 const left=(await api('records?month='+month+'&place='+virtual,'aux')).records;
 assert.equal(left.length,2);
 for(const [kind,key,user] of [['CLEAN_AREA',area,'aux'],['CLEAN_CART',cart,'enf']]){
  for(const frequency of ['','DIARIO','SEMANAL','OTRO'])
   await api('records',user,400,check(kind,key,{worker:'Prueba de aseo',frequency}));
  for(const frequency of ['RUTINARIO','CIERRE','TERMINAL']){
   const row=await api('records',user,201,check(kind,key,{worker:'Prueba de aseo',frequency}));
   assert.equal((await api('records?id='+row.id,'aud')).record.data.frequency,frequency);
  }
 }
 if(Bun.env.CONTROL_BROWSER_HOLD==='1'){console.log('BROWSER READY',root);await new Promise<void>(r=>setTimeout(r,120000));}
 console.log('PASS: seven formats, authorization and site isolation, no thresholds assumed, signatures, reminders, evidence, counts, audit flows.');process.exit(0);
}catch(e){console.error(e);process.exit(1);}
