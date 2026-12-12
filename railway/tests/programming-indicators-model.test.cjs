const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../public/programming-indicators.js');
const {monthBounds,summarizeKpi,summarizeMci,summarizePasp,printModel}=globalThis.QxProgrammingIndicators;
test('bounds include leap day and exclude next month',()=>{
  assert.deepEqual(monthBounds('2028-02'),{from:'2028-02-01',to:'2028-02-29'});
  assert.deepEqual(monthBounds('2026-12'),{from:'2026-12-01',to:'2026-12-31'});
  assert.equal(monthBounds('2026-13'),null);
});
test('KPI preserves counted zero and distinguishes no denominator',()=>{
  const response={summary:{programadasBrutas:0,ejecutadas:0,canceladas:0,programadasNetas:0,tasaRealizacion:0,tasaCancelacion:0}};
  assert.deepEqual(summarizeKpi(response).metrics.map(x=>x.value),['0','0','0','0','No evaluable','No evaluable']);
});
test('MCI does not substitute its placeholder zeros for missing monthly figures',()=>{
  assert.equal(summarizeMci({metrics:{meta:'0',ejecutadas:'0',programadas:'0',estado:'SIN DATOS'},daily:[{}]}).metrics.length,0);
  assert.equal(summarizeMci({metrics:{meta:100,ejecutadas:40,programadas:54,cumplimiento:'40%',estado:'SIN DATOS'}}).metrics[3].value,'40%');
});
test('PASP fails closed outside simulation and never prints individual records',()=>{
  const rejected=summarizePasp({sourceKind:'REAL',totals:{episodes:57}});
  assert.equal(rejected.metrics.length,0);
  assert.match(rejected.note,/solo está habilitado con datos simulados/);
  const group=summarizePasp({sourceKind:'SIMULADO',totals:{episodes:0,attempts:0,effectiveContacts:0},
    patients:[{name:'NO USAR NOMBRE',document:'NO USAR DOCUMENTO'}],
    metrics:[{id:'first_call_coverage',label:'Primera llamada',unit:'%',value:null}]});
  const p=printModel([group],'2026-12',{institution:'IPS FICTICIA',indicatorsCode:'CX-F-02',indicatorsVersion:'01',indicatorsPublishedDate:'2026-12-11'});
  assert.equal(p.code,'CX-F-02');assert.equal(p.version,'01');assert.equal(p.publishedDate,'11/12/2026');
  const output=JSON.stringify(p);
  assert.match(output,/SIMULADO/);assert.match(output,/No evaluable/);assert.doesNotMatch(output,/NO USAR/);
});
