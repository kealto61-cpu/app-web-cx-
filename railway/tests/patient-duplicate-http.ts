import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';

const engine=new PGlite(), schema='qx_simulation', port='18877', base='http://127.0.0.1:'+port, pin='OnlySynthetic617';
mock.module('postgres',()=>({default:(_url,opts)=>{
 const adapter=pgliteAdapter(engine);
 const ready=opts?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter,async unsafe(q,args=[]){await ready;return adapter.unsafe(q,args)},async begin(cb){await ready;return adapter.begin(cb)}};
}}));
Object.assign(Bun.env,{DATABASE_URL:'postgresql://fixture@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:schema,DEMO_ADMIN_PIN:pin,PORT:port,AUTH_PEPPER:randomBytes(32).toString('hex'),SESSION_SECRET:randomBytes(32).toString('hex')});
delete Bun.env.QX_RESEND_API_KEY;delete Bun.env.RESEND_API_KEY;
await import('../server.ts');
let cookie='';
async function api(path,data,expected){
 const r=await fetch(base+'/api/'+path,{method:'POST',headers:{'content-type':'application/json',cookie,origin:base},body:JSON.stringify(data)});
 const result=await r.json();
 assert.equal(r.status,expected,path+': '+JSON.stringify(result).slice(0,300));
 if(r.headers.get('set-cookie'))cookie=r.headers.get('set-cookie')!.split(';')[0];
 return result;
}
try{
 await api('login',{user:'demo',pin},200);
 const fixture={pending:true,documento:'FICT-7080',paciente:'PACIENTE FICTICIO',cups:'998877',procedimiento:'Procedimiento ficticio A'};
 const first=await api('patient',fixture,201);
 const conflict=await api('patient',{...fixture,cups:'998.877',documento:'fict 7080',procedimiento:'Etiqueta diferente para el mismo CUPS'},409);
 assert.match(conflict.error,/Ya existe un caso/);
 const second=await api('patient',{...fixture,cups:'998878',procedimiento:'Procedimiento ficticio B'},201);
 await api('patient/update',{id:first.id,telefono:'00000'},200);
 await api('patient/update',{id:second.id,cups:'998877'},409);
 await api('patient',{...fixture,documento:'FICT-7081',procedimientosAdicionales:[{cups:'998877',procedimiento:'Otro nombre'}]},409);
 await api('patient',{...fixture,cups:'998879',procedimientosAdicionales:[{cups:'998878',procedimiento:'Secundario'}]},409);
 const site=(await api('sites',{name:'Sede de ensayo',rooms:['QNO 1']},201)).site.id;
 await api('patient?site='+site,fixture,409);
 await api('patient?site='+site,{...fixture,cups:'998880',procedimiento:'Procedimiento ficticio C'},201);
 await api('patient',{...fixture,documento:'FICT-7082'},201);
 await api('patient',{...fixture,pending:false,fecha:'2027-02-02',hora:'10:00',qno:'QNO 1'},409);
 // The retained history also reserves the same combination, rather than deleting the old case.
 await engine.query("update qx_simulation.qx_cases set payload=jsonb_set(payload,'{ESTADO ACTUAL}',to_jsonb('CANCELADO'::text)) where case_id=$1",[first.id]);
 await api('patient',fixture,409);
 console.log('PASÓ: deduplicación por documento+CUPS, etiquetas distintas, procedimientos adicionales, edición propia, otra sede, alta de ficha y programación, historial conservado.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1);}
