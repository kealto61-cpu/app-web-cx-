// Run independently with bun tests/pasp-institutional.ts. In-memory database only.
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import assert from 'node:assert/strict';
Object.assign(Bun.env,{DATA_MODE:'PRODUCTION',DB_SCHEMA:'qx_app',QX_PREVIEW_SCHEMA:''});
const {initPasp,enrollDischargedPasp,handlePasp}=await import('../pasp.ts');
const db=new PGlite(),sql=pgliteAdapter(db);
const session={role:'USER',user:'qa_pasp',name:'Prueba'};
async function request(path:string,permissions=['PASP_LLAMADAS_REGISTRAR'],payload?:unknown){
 const url=new URL('https://example.invalid/api/pasp/'+path);
 const req=new Request(url,payload?{method:'POST',body:JSON.stringify(payload)}:{});
 return handlePasp(req,url,{sql,session,permissions,json:(body:any,status=200)=>({status,body})});
}
try{
 await initPasp(sql);
 assert.equal((await sql.unsafe("select to_regnamespace('qx_simulation') as demo"))[0].demo,null);
 assert.equal((await sql.unsafe('select * from qx_app.qx_pasp_care_catalog')).length,0);
 assert.equal((await request('call-queue',[])).status,403);
 assert.equal((await request('episodes',undefined,{sourceKind:'SIMULADO',simulationConfirmed:true})).status,400);
 const sample={estado:'ALTA',operado:true,id:'TEST-1',paciente:'Caso ficticio',documento:'FICTICIO-1',procedimiento:'Procedimiento QA',fecha:'2026-10-04',horaInicioCirugia:'08:15',horaFinCirugia:'09:20'};
 assert.equal(await enrollDischargedPasp(sql,session,{...sample,operado:false}),false);
 assert.equal(await enrollDischargedPasp(sql,session,sample),true);
 assert.equal(await enrollDischargedPasp(sql,session,sample),false);
 await initPasp(sql);
 const {rows,sourceKind}=(await request('call-queue')).body;
 assert.equal(rows.length,1);
 assert.equal(sourceKind,'INSTITUCIONAL');
 assert.equal(rows[0].call1.scheduledDate,'2026-10-05');
 assert.equal(rows[0].call1.scheduledTime,'09:20');
 const first={episodeId:rows[0].id,sourceKind,expectedVersion:1,number:1,realDate:'2026-10-05',realDateReason:'Prueba local',time:'09:20',contactResult:'Sí',clinical:{feelsWell:'Sí'},classification:'Evolución esperada',conduct:'Educación y seguimiento',observations:'Caso ficticio',extra:{identityVerified:true,authorizationConfirmed:true,respondent:'QA',contactMedium:'Llamada telefónica'}};
 assert.equal((await request('calls',undefined,{...first,sourceKind:'SIMULADO'})).status,400);
 const result=await request('calls',undefined,first);
 assert.equal(result.status,200,result.body.error);
 assert.equal(result.body.episode.call2.scheduledDate,'2026-10-09');
 const second=await request('calls',undefined,{...first,number:2,expectedVersion:result.body.episode.version,realDate:'2026-10-09'});
 assert.equal(second.status,200,second.body.error);
 assert.equal(second.body.episode.calls.length,2);
 const stored=await db.query('select payload from qx_app.qx_pasp_calls');
 assert.equal(stored.rows.length,2);
 assert.ok(stored.rows.every((r:any)=>r.payload._qxPaspV1));
 assert.ok(!JSON.stringify(stored.rows).includes('Caso ficticio'));
 console.log('PASP institucional OK');
}finally{await db.close()}
