import {test,expect} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter.ts';
import {cancellationModuleSummary,handleCancellationModule} from '../cancellation-module.ts';
import {cancellationModulePage} from '../cancellation-module-page.ts';
import {analyticsPage} from '../analytics-page.ts';
test('las tasas se calculan con el total planificado de cada especialidad y conservan los casos sin clasificación',()=>{
 const cases=[{id:'1',especialidad:'Urología',estado:'CANCELADO',motivoSeleccionadoCancelacion:'Paciente'},{id:'2',especialidad:'UROLOGIA',estado:'ALTA'},
  {id:'3',especialidad:'Ortopedia',estado:'CANCELADO'},{id:'4',especialidad:'UROLOGÍA',estado:'PENDIENTE PROGRAMACIÓN'}];
 const report=cancellationModuleSummary(cases);
 expect(report.resumen).toEqual({programadas:3,canceladas:2,tasa:66.7});
 expect(report.especialidades.map(r=>r.tasa)).toEqual([100,50]);
 expect(report.causas.find(r=>r.value===1&&r.label.startsWith('SIN MOTIVO'))).toBeTruthy();
 expect(cancellationModuleSummary(cases,'urologia').resumen).toEqual({programadas:2,canceladas:1,tasa:50});
 expect(cancellationModuleSummary([]).resumen.tasa).toBeNull();
});
test('la ruta proyecta datos agregados sin notas o identificación, toma el último registro y aplica el rango y los permisos',async()=>{
 const engine=new PGlite(),sql=pgliteAdapter(engine);
 try{
  await sql.unsafe("create table qx_cases(case_id text primary key,surgery_date text,payload jsonb);create table qx_cancellations(id serial primary key,case_id text,payload jsonb,created_at timestamptz not null default now());");
  const add=(id,date,state,extra={})=>sql.unsafe('insert into qx_cases values($1,$2,$3::jsonb)',[id,date,JSON.stringify({'ESTADO ACTUAL':state,ESPECIALIDAD:'Cirugía general',...extra})]);
  await add('a','2026-12-01','CANCELADO',{PACIENTE:'Nombre privado'});
  await add('b','2026-12-15','PREPARACIÓN');
  await add('c','2027-01-02','CANCELADO');
  for(const cause of ['No usar primera causa','Instrumental'])await sql.unsafe('insert into qx_cancellations(case_id,payload) values($1,$2::jsonb)',['a',JSON.stringify({'CAUSA PRINCIPAL':cause,'MOTIVO ESPECÍFICO':'Nota privada','ATRIBUIBLE A':'INSTITUCIÓN'})]);
  const request=(parameters,allowed=true)=>{
    const url=new URL('http://localhost/api/cancellations/summary?'+parameters), req=new Request(url);
    return handleCancellationModule(req,url,{sql,permissions:allowed?['INDICADORES_VER']:[],hasPermission:(p,k)=>p.includes(k),permissionDenied:()=>new Response(null,{status:403}),json:(d,status=200)=>Response.json(d,{status}),today:'2026-12-12',site:{name:'Sede sintética'}});
  };
  expect((await request('period=MES',false)).status).toBe(403);
  expect((await request('period=RANGO&from=2026-12-15&to=2026-12-01')).status).toBe(400);
  const body=await (await request('period=MES&month=2026-12&specialty=cirugia+general')).json();
  expect(body.desde).toBe('2026-12-01');
  expect(body.especialidades).toEqual([{especialidad:'Cirugía general',programadas:2,canceladas:1,tasa:50}]);
  expect(body.causas).toEqual([{label:'Instrumental',value:1}]);
  expect(body.atribuible).toEqual([{label:'INSTITUCIÓN',value:1}]);
  expect(JSON.stringify(body)).not.toMatch(/privad[oa]|primera causa/);
 }finally{await engine.close();}
});
test('Cancelaciones tiene un único panel inicialmente oculto, dentro de Indicadores y sin menú lateral propio',async()=>{
 const html=await Bun.file('./public/index.html').text(),page=analyticsPage(cancellationModulePage(html));
 expect(page).not.toContain('data-view="cancelaciones"');
 const indicators=page.split('id="view-indicadores"')[1].split('id="view-coordinacion"')[0];
 expect(indicators).toContain('data-qx-analytics="cancelaciones"');
 expect(indicators).toContain('id="qxAnalyticsCancel" data-qx-panel="cancelaciones" hidden');
 expect(indicators).toContain('id="qxCancelDashboard"');
 expect(indicators).toContain('id="qxCancelPeriod"');
 expect(indicators).toContain('id="qxCancelSpecialty"');
 expect(indicators).toContain('type="submit" class="btn qx-query-icon" aria-label="Consultar cancelaciones"');
 expect(html).toContain('id="trackBtn" aria-label="Consultar seguimiento"');
 expect(indicators).not.toContain('>Consultar</button>');
 expect(page.split('src="/cancellation-module.js"')).toHaveLength(2);
});
