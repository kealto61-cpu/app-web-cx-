import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine=new PGlite();
const schema='qx_simulation',port='18938',root='http://127.0.0.1:'+port,pin='SoloSimulacro37!';
mock.module('postgres',()=>({default:(_url,options)=>{
 const adapter=pgliteAdapter(engine),ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter, async unsafe(sql,args=[]){await ready;return adapter.unsafe(sql,args)}, async begin(cb){await ready;return adapter.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fake@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:schema,DEMO_ADMIN_PIN:pin,PORT:port,AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
for(const k of ['QX_RESEND_API_KEY','QX_AUTH_EMAIL_FROM','VAPID_PUBLIC_KEY','VAPID_PRIVATE_KEY'])delete Bun.env[k];
const actual=globalThis.fetch;globalThis.fetch=((input,opts)=>{const url=typeof input==='string'||input instanceof URL?String(input):input.url;assert.equal(new URL(url).origin,root);return actual(input,opts)}) as typeof fetch;
await import('../server.ts');
const sessions=new Map<string,string>();
const ps='/api/patient-safety/';
const upload='/api/documents?program=seguridad';
async function run(path:string,who:string|null,expected:number,data?:any){
 const multipart=data instanceof FormData;
 const res=await fetch(root+path,{
   headers:{...(multipart?{}:{'content-type':'application/json'}),...(who&&sessions.has(who)?{cookie:sessions.get(who)!}:{})},
   ...(data===undefined?{}:{method:'POST',body:multipart?data:JSON.stringify(data)})
 });
 if(path==='/api/login'&&who&&res.ok)sessions.set(who,res.headers.get('set-cookie')!.split(';')[0]);
 const type=res.headers.get('content-type')||'';
 const value=type.includes('json')?await res.json():await res.text();
 assert.equal(res.status,expected,path+' '+JSON.stringify(value));return value;
}
try{
 await run(ps+'meta',null,401);
 await run('/api/login','demo',200,{user:'demo',pin});
 const {site}=await run('/api/sites','demo',201,{name:'Segunda sede de prueba',rooms:['QNO 7']});
 for(const [name,rol,sites] of [
  ['reporter1','SISTEMAS',['principal']],
  ['reporter2','COMPRAS',['principal']],
  ['manager','SEGURIDAD_PACIENTE',['principal']],
  ['other','SEGURIDAD_PACIENTE',[site.id]]
 ] as any[]){
  await run('/api/users','demo',200,{rol,usuario:name+'.ficticia',nombre:'Prueba '+name,cargo:'Pruebas',pin:'Ficticia987!',forceChange:false,document:'DEMO-3000',documentType:'OT',sites});
  await run('/api/login',name,200,{user:name+'.ficticia',pin:'Ficticia987!'});
 }
 const prophylaxisIndicators='/api/profilaxis/indicadores?date=2025-04-01';
 await run(prophylaxisIndicators,null,401);
 await run(prophylaxisIndicators,'reporter1',403);
 const profTotals=await run(prophylaxisIndicators,'manager',200);
 assert.deepEqual(Object.keys(profTotals),['metrics']);
 assert.equal(profTotals.metrics.total,0);
 const identity={patientName:'Paciente ficticia de muestra',patientDocumentType:'TI',patientDocument:'0009876'};
 const data=(requestKey=randomUUID())=>({requestKey,patientState:'Identificado',...identity,occurred:'2025-04-01T07:20',service:'Cirugía de prueba',risk:'No',description:'Solo un caso ficticio de prueba.'});
 const meta=await run(ps+'meta','reporter1',200);assert(meta.report&&!meta.manage);
 const m=await run(ps+'meta','manager',200);assert(m.report&&m.manage);
 await run(ps+'reports','reporter1',400,{...data(),occurred:'2025-02-30T07:20'});
 await run(ps+'reports','reporter1',400,{...data(),patientState:''});
 await run(ps+'reports','reporter1',400,{...data(),patientDocument:''});
 await run(ps+'reports','reporter1',400,{...data(),patientState:'Por confirmar',patientReason:''});
 const mockReport={...data(),reporter:'Nombre falsificado',kind:'Evento adverso sospechado',category:'Medicamentos',harm:'Grave',episode:'DESCARTADO'};
 const {id}=await run(ps+'reports','reporter1',201,mockReport);
 assert.equal((await run(ps+'reports','reporter1',200,mockReport)).id,id);
 await run(ps+'reports?id='+id,'reporter2',404);
 await run(ps+'reports?id='+id,'other',404);
 await run(ps+'reports?id='+id+'&site='+site.id,'manager',403);
 await run(ps+'status','reporter1',403,{id,status:'En análisis',note:'No autorizada',revision:0});
 const raw=await engine.query<any>('select detail from qx_patient_safety where id=$1::uuid',[id]);
 assert(raw.rows[0].detail._qxSafetyV1.startsWith('qx.v1:'));
 assert(!JSON.stringify(raw.rows[0]).includes(identity.patientName));
 const original=await run(ps+'reports?id='+id,'reporter1',200);
 assert.equal(original.record.status,'Recibido');assert(!('history' in original.record));
 assert.equal(original.record.detail.patientName,identity.patientName);
 assert.equal(original.record.detail.patientDocument,identity.patientDocument);
 assert.equal(original.record.detail.patientDocumentType,identity.patientDocumentType);
 assert.equal(original.record.detail.reporter,'Prueba reporter1');
 assert.equal(original.record.detail.service,'Cirugía de prueba');
 assert.equal(original.record.kind,'Pendiente de clasificación');
 assert(!('episode' in original.record.detail));assert(!('harm' in original.record.detail));
 assert.equal((await run(ps+'reports?scope=team','manager',200)).rows.length,1);
 assert.equal((await run(ps+'reports?scope=mine','manager',200)).rows.length,0);
 const status=(status:string,revision:number,extra={})=>({id,status,revision,note:'Gestión ficticia',...extra});
 const classification={kind:'Casi evento interceptado',category:'Identificación',harm:'Sin daño'};
 await run(ps+'status','manager',409,status('Cerrado',0));
 await run(ps+'status','manager',200,status('En análisis',0));
 await run(ps+'status','manager',409,status('En plan de mejora',0));
 await run(ps+'status','manager',409,status('En plan de mejora',1));
 await run(ps+'classify','reporter1',403,{id,revision:1,...classification});
 await run(ps+'classify','other',404,{id,revision:1,...classification});
 await run(ps+'classify','manager',200,{id,revision:1,...classification});
 await run(ps+'classify','manager',409,{id,revision:1,...classification});
 await run(ps+'status','manager',400,status('En plan de mejora',2));
 const analysis={facts:'Hecho de prueba',preventability:'Sí',actions:'Ensayo',owner:'Encargado ficticio',due:'2027-01-03'};
 await run(ps+'status','manager',200,status('En plan de mejora',2,{analysis}));
 await run(ps+'status','manager',200,status('En verificación',3));
 await run(ps+'status','manager',400,status('Cerrado',4));
 await run(ps+'status','manager',200,status('Cerrado',4,{closure:{evidence:'Evidencia de simulación',verification:'Verificación ficticia'}}));
 assert.equal((await run(ps+'reports?filter=open','manager',200)).rows.length,0);
 assert.equal((await run(ps+'reports?filter=closed','manager',200)).rows[0].id,id);
 assert.equal((await run(ps+'reports?id='+id,'manager',200)).record.history.length,5);
 assert.equal((await run(ps+'reports?id='+id,'reporter1',200)).record.status,'Cerrado');
 const month=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit'}).format(new Date());
 await run(ps+'totals?month='+month,'reporter1',403);
 const totals=await run(ps+'totals?month='+month,'manager',200);assert.deepEqual(totals.rows,[{status:'Cerrado',kind:'Casi evento interceptado',n:1}]);
 const exported=await run(ps+'totals?month='+month+'&download=1','manager',200);assert(exported.includes('Casi evento interceptado'));assert(!exported.includes(id));assert(!exported.includes(identity.patientName));assert(!exported.includes(identity.patientDocument));
 assert(!JSON.stringify(await run(ps+'reports?scope=team','manager',200)).includes(identity.patientName));
 const pending=await run(ps+'reports','reporter1',201,{...data(),patientState:'Por confirmar',patientReason:'Validar al finalizar la atención'});
 assert(!('patientDocument' in (await run(ps+'reports?id='+pending.id,'manager',200)).record.detail));
 const pendingStatus=(state:string,revision:number,extra={})=>({...status(state,revision,extra),id:pending.id});
 await run(ps+'status','manager',200,pendingStatus('En análisis',0));
 await run(ps+'classify','manager',200,{id:pending.id,revision:1,...classification});
 await run(ps+'status','manager',200,pendingStatus('En plan de mejora',2,{analysis}));
 await run(ps+'status','manager',200,pendingStatus('En verificación',3));
 const closing={closure:{evidence:'Evidencia ficticia',verification:'Verificación ficticia'}};
 await run(ps+'status','manager',409,pendingStatus('Cerrado',4,closing));
 const fill={id:pending.id,revision:4,...identity};
 await run(ps+'identity','reporter1',403,fill);
 await run(ps+'identity','other',404,fill);
 await run(ps+'identity','manager',200,fill);
 await run(ps+'identity','manager',409,fill);
 assert.equal((await run(ps+'reports?id='+pending.id,'manager',200)).record.detail.patientDocument,'0009876');
 await run(ps+'status','manager',200,pendingStatus('Cerrado',5,closing));
 const nearMiss=await run(ps+'reports','reporter1',201,{...data(),patientState:'No aplica: no hubo paciente involucrado'});
 assert(!('patientName' in (await run(ps+'reports?id='+nearMiss.id,'manager',200)).record.detail));
 const pdf=(title:string,programStatus:string,confirm=false)=>{
  const f=new FormData();f.set('title',title);f.set('category','FORMATO');f.set('version','V01');f.set('program_status',programStatus);
  f.set('file',new Blob(['%PDF-1.4\nSimulación sintética\n%%EOF\n'],{type:'application/pdf'}),'sintetico.pdf');
  if(confirm)f.set('confirmed','on');return f;
 };
 await run(upload,'reporter1',403,pdf('Privado','BORRADOR'));
 const draft=await run(upload,'manager',201,pdf('Formato borrador sintético','BORRADOR'));
 assert.equal((await run(upload,'manager',200)).rows[0].program_status,'BORRADOR');
 assert.equal((await run(upload,'reporter1',200)).rows.length,0);
 await run('/api/documents/download?program=seguridad&id='+draft.id,'reporter1',404);
 await run('/api/documents/download?id='+draft.id,'demo',404);
 await run(upload,'manager',403,pdf('Sin aprobación','VIGENTE',true));
 await run(upload,'demo',400,pdf('Sin confirmar','VIGENTE'));
 const published=await run(upload,'demo',201,pdf('Aprobado sintético','VIGENTE',true));
 assert.equal((await run(upload,'reporter1',200)).rows.length,1);
 assert.match(await run('/api/documents/download?program=seguridad&id='+published.id,'reporter1',200),/^%PDF/);
 await run('/api/documents/status?program=seguridad','manager',403,{id:draft.id,confirmApproved:true});
 await run('/api/documents/status?program=seguridad','demo',400,{id:draft.id,confirmApproved:false});
 await run('/api/documents/status?program=seguridad','demo',200,{id:draft.id,confirmApproved:true});
 assert.equal((await run(upload,'reporter1',200)).rows.length,2);
 assert.equal((await run(upload+'&site='+site.id,'other',200)).rows.length,0);
 console.log('PASS: reporte universal interno, aislamiento de folios y sedes, transiciones, concurrencia, análisis/cierre, biblioteca y borradores privados.');
} finally { await engine.close(); }
process.exit(0);
