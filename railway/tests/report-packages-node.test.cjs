const {test}=require('node:test');
const assert=require('node:assert/strict');
const {createReports}=require('../reports.ts');
if(!globalThis.Bun)globalThis.Bun={env:{}};
const {handlePasp}=require('../pasp.ts');
require('../public/report-packages.js');
const {requestPath,paspSections,buildWorkbook}=globalThis.QxReportPackages;
const range={period:'RANGO',from:'2026-12-03',to:'2026-12-05'};
const cases=[
  {id:'FAKE-ID',fecha:'2026-12-03',paciente:'SYNTHETIC PATIENT',documento:'SYNTHETIC DOCUMENT',especialista:'SYNTHETIC SPECIALIST',enfermeroJefeCirugia:'SYNTHETIC NURSE',especialidad:'ORTOPEDIA',qno:'QNO 1',estado:'ALTA',operado:true,tPrepa:15,tQnoRec:50,tMuerto:20},
  {id:'FAKE-ID-2',fecha:'2026-12-05',documento:'IDENTIFIER OMIT',especialidad:'UROLOGIA',qno:'QNO 1',estado:'CANCELADO',operado:false,motivoEspecificoCancelacion:'PRIVATE CLINICAL FREE TEXT',motivoSeleccionadoCancelacion:'Causa elegida'},
  {id:'FAKE-OUTSIDE',fecha:'2026-12-06',especialidad:'OUTSIDE PERIOD',qno:'QNO 1',estado:'ALTA',operado:true}
];
const daily=(date,n)=>({dataset:'BASE ANUAL 2026',payload:{Fecha:date,'Meta diaria':n,'Cirugías programadas netas':n-1,'Cirugías ejecutadas':n-2}});
const reporting=[daily('2026-12-02',10),daily('2026-12-03',4),daily('2026-12-05',6),daily('2026-12-06',9)];
function reporter(permissions){
  return createReports({cases,reporting,permissions,session:{user:'FAKE'},config:{qnos:[]},boardMetrics:()=>({}),reportRange:range});
}
function download(p,type){return reporter(p).download('',range.from,range.period,type)}

test('two existing report families independently gate complete packages and select inclusive range',()=>{
  assert.throws(()=>download(['INDICADORES_VER'],'KPI_COMPLETO'),e=>e.status===403);
  assert.throws(()=>download(['DESCARGAS'],'MCI_COMPLETO'),e=>e.status===403);
  const kpi=download(['DESCARGAS','INDICADORES_VER'],'KPI_COMPLETO');
  const mci=download(['DESCARGAS','INDICADORES_VER'],'MCI_COMPLETO');
  assert.equal(kpi.sections[2].title,'Resumen diario');
  assert.deepEqual(kpi.sections[2].rows.map(row=>row[0]),['2026-12-03','2026-12-05']);
  assert.ok(kpi.sections.some(s=>s.title==='Productividad consolidada'));
  assert.doesNotMatch(JSON.stringify(kpi),/SYNTHETIC|IDENTIFIER OMIT|PRIVATE CLINICAL|OUTSIDE PERIOD/);
  assert.deepEqual(mci.sections[2].rows.map(row=>row[0]),['2026-12-03','2026-12-05']);
  assert.equal(mci.sections[3].rows[0][4],10);
  assert.equal(mci.sections[3].rows[0].at(-1),'No evaluable');
  const original=download(['DESCARGAS','INDICADORES_VER'],'KPI_CANCELACIONES');
  assert.ok(original.sections.some(s=>s.title==='Motivos específicos asociados'));
  const path=requestPath('kpi',range);
  assert.match(path,/period=RANGO/);assert.match(path,/type=KPI_COMPLETO/);
  assert.match(requestPath('pasp',range),/download=1/);
});

test('PASP complete keeps simulation, clinical read and download checks; ships no identifying detail',async()=>{
  const original=globalThis.Bun.env.DATA_MODE;globalThis.Bun.env.DATA_MODE='SIMULATED';
  const episodes=[{id:'FAKE-EPI-A',surgeryDate:'2026-12-03',patientName:'SYNTHETIC PATIENT',documentNumber:'SYNTHETIC DOCUMENT',patientStatus:'Ambulatorio'}];
  const calls=[{id:'FAKE-CALL-A',episodeId:'FAKE-EPI-A',number:1,realDate:'2026-12-04',contactResult:'Sí',recordedBy:'SYNTHETIC USER',professional:'SYNTHETIC PERSON',observations:'PRIVATE CLINICAL FREE TEXT'}];
  const sql={unsafe:async query=>query.includes('qx_pasp_config')?[]:query.includes('qx_pasp_calls')?calls.map(payload=>({payload})):query.includes('qx_pasp_escalations')?[]:episodes.map(payload=>({payload})),async begin(fn){return fn(this)}};
  const history=[];
  async function get(permissions,path=requestPath('pasp',range)){
    const url=new URL(path,'http://test.invalid');
    const r=await handlePasp(new Request(url),url,{sql,session:{role:'USER',user:'FAKE-OP'},permissions,json:(data,status=200)=>Response.json(data,{status}),audit:(...args)=>history.push(args)});
    return {status:r.status,body:await r.json()};
  }
  try{
    assert.equal((await get(['DESCARGAS'])).status,403);
    assert.equal((await get(['CUIDADOS_POSTOP'])).status,403);
    assert.equal((await get(['CUIDADOS_POSTOP','DESCARGAS'],'/api/pasp/indicators?download=1')).status,400);
    const r=await get(['CUIDADOS_POSTOP','DESCARGAS']);
    assert.equal(r.status,200);
    assert.equal(r.body.productivity.totals.attempts,1);
    assert.equal(history.length,1);
    assert.doesNotMatch(JSON.stringify(r.body),/SYNTHETIC |PRIVATE CLINICAL|FAKE-EPI-A|FAKE-CALL-A/);
    assert.ok(paspSections(r.body,range).some(s=>s.title==='Productividad de llamadas'));
    assert.throws(()=>paspSections({...r.body,sourceKind:'REAL'},range),/simulados/);
    assert.throws(()=>paspSections({...r.body,filters:{from:'2026-12-01',to:'2026-12-31'}},range),/no coincide/);
    globalThis.Bun.env.DATA_MODE='PRODUCTION';
    assert.equal((await get(['CUIDADOS_POSTOP','DESCARGAS'])).status,503);
  }finally{if(original===undefined)delete globalThis.Bun.env.DATA_MODE;else globalThis.Bun.env.DATA_MODE=original;}
});

test('XLSX serialization preserves separate sheets, numeric cells and inert text',()=>{
  const xlsx=require('@e965/xlsx');
  const packageData=download(['DESCARGAS','INDICADORES_VER'],'KPI_COMPLETO');
  const workbook=buildWorkbook(xlsx,packageData.sections);
  const reopened=xlsx.read(xlsx.write(workbook,{type:'buffer',bookType:'xlsx'}),{type:'buffer'});
  assert.ok(reopened.SheetNames.includes('Resumen de indicadores'));
  assert.ok(reopened.SheetNames.includes('Productividad consolidada'));
  assert.equal(reopened.Sheets['Resumen de indicadores'].B2?.t,'n');
  const text=buildWorkbook(xlsx,[{title:'Texto',headers:['Resultado'],rows:[['=2+2'],['@QX360']]}]);
  const asRead=xlsx.read(xlsx.write(text,{type:'buffer',bookType:'xlsx'}),{type:'buffer'}).Sheets.Texto;
  assert.equal(asRead.A2.t,'s');assert.equal(asRead.A2.v,'=2+2');assert.equal(asRead.A2.f,undefined);
  assert.equal(asRead.A3.v,'@QX360');
});
