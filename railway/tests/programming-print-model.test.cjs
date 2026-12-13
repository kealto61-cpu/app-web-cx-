const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../public/programming-print.js');
const {buildSchedule,buildGrid}=globalThis.QxProgramPrint;
const date='2026-12-18';
const rooms=['QNO 1','QNO 2'];
const rows=[
  {fecha:date,qno:'QNO 2',hora:'09:00',paciente:'FICTICIO DOS',estado:'PROGRAMADO'},
  {fecha:date,qno:'QNO 1',hora:'07:00',paciente:'FICTICIO UNO',estado:'PROGRAMADO'},
  {fecha:date,qno:'QNO 1',hora:'08:00',paciente:'FICTICIO CANCELADO',estado:'CANCELADO'},
  {fecha:date,qno:'',hora:'10:00',paciente:'FICTICIO SIN SALA',estado:'PROGRAMADO'},
  {fecha:'2026-12-19',qno:'QNO 1',hora:'07:00',paciente:'FICTICIO OTRO DÍA',estado:'PROGRAMADO'}
];
test('daily programme prints requested date, rooms and configured columns; separates unassigned rows',()=>{
  const model=buildSchedule({rows,date,rooms,format:{title:'Agenda',institution:'IPS FICTICIA',code:'CX-F-01',version:'02',columns:['hora','paciente','documento','hora','__proto__'],paper:'a4',orientation:'portrait'}});
  assert.equal(model.title,'Agenda');assert.equal(model.institution,'IPS FICTICIA');
  assert.equal(model.code,'CX-F-01');assert.equal(model.version,'02');
  assert.equal(model.date,'18/12/2026');assert.equal(model.paper,'a4');assert.equal(model.orientation,'portrait');
  assert.deepEqual(model.head,['Hora','Paciente','Documento']);
  assert.deepEqual(model.sections.map(s=>[s.name,s.rows.map(r=>r[1])]),[['QNO 1',['FICTICIO UNO']],['QNO 2',['FICTICIO DOS']],['Sin quirófano',['FICTICIO SIN SALA']]]);
});
test('room-only print never includes another room or date, can include cancelled',()=>{
  const model=buildSchedule({rows,date,room:'QNO 1',rooms,format:{includeCancelled:true,columns:['paciente']}});
  assert.deepEqual(model.sections,[{name:'QNO 1',rows:[['FICTICIO UNO'],['FICTICIO CANCELADO']]}]);
});
test('month schedule supports field aliases and sorts without patient content',()=>{
  const model=buildGrid({month:'2026-12',rows:[
    {fecha:'2026-12-18',qno:'QNO 1',inicio:'10:00',fin:'12:00',especialista:'DRA. B',paciente:'DEBE OMITIRSE'},
    {date:'2026-12-18',room:'QNO 2',start:'07:00',end:'08:30',specialist:'DR. A',specialty:'PRUEBA'},
    {date:'2027-01-18',room:'QNO 2',start:'07:00',end:'08:30',specialist:'OTRO MES'}
  ],format:{title:'Agenda del equipo',gridCode:'MALLA-02',gridVersion:'V1'}});
  assert.deepEqual(model.sections[0].rows.map(r=>r.slice(0,5)),[
    ['18/12/2026','QNO 2','07:00','08:30','DR. A'],
    ['18/12/2026','QNO 1','10:00','12:00','DRA. B']
  ]);
  assert.equal(model.title,'Malla quirúrgica de especialistas');assert.equal(model.code,'MALLA-02');assert.doesNotMatch(JSON.stringify(model),/DEBE OMITIRSE/);
});

test("mantiene la revisión emitida en la versión imprimible",()=>{
  const model=QxProgramPrint.buildSchedule({
    date:"2026-12-18",rows:[{fecha:"2026-12-18",hora:"08:00",paciente:"CASO FICTICIO"}],
    format:{columns:["hora","paciente"],issueLabel:"Rev. 2 · Emitido 2026-12-17 10:00"}
  });
  assert.match(model.issueLabel,/Rev\. 2/);
});

test("FR-CE-001 keeps surgical supplies and materials separate from instruments and preserves handwriting space",()=>{
  require('../public/programming-materials.js');
 const {supplyForm}=globalThis.QxProgramMaterials;
  const row={paciente:"Paciente ficticio",fecha:"2026-12-18",cups:"DEMO"};
  const items=[
    {type:"Insumo",description:"Apósito",specification:"Ref. 001",quantity:2,unit:"unidad"},
    {type:"Material",description:"Material B",quantity:3,unit:"paquete"},
    {type:"Instrumental",description:"Caja A"},
    {type:"Soporte",description:"Equipo B"}
  ];
  const result=supplyForm({id:"DEMO-01",caseRow:row,items},{institution:"Institución genérica"},{name:"Clínica ficticia",color:"#17615E"});
  assert.equal(result.code,"FR-CE-001");
  assert.equal(result.layout,"supply-form");
  assert.equal(result.institution,"Clínica ficticia");
  assert.equal(result.fields.find(x=>x.label==="Fecha de cirugía").value,"18/12/2026");
  assert.equal(result.fields.find(x=>x.label==="Historia clínica").value,undefined);
  assert.deepEqual(result.sections[0].rows[0],[1,"Apósito","Ref. 001",2,"unidad"]);
  assert.deepEqual(result.sections[0].rows[5],[6,"","","",""]);
  assert.equal(result.sections[0].rows.length,6);
  assert.doesNotMatch(JSON.stringify(result),/Caja A|Equipo B/);
  assert.equal(supplyForm({caseRow:row,items:Array(30).fill(items[0])},{}).sections[0].rows.length,30);
});

test('external PDF shows the assigned surgeon and only surgical time; the published screen still shows status',()=>{
  const options={rows:rows.map(p=>({...p,especialista:'Cirujano ficticio',ordenante:'ORDENANTE NO IMPRIMIBLE',horaIngreso:'05:00',anestesiologo:'ANESTESIA NO IMPRIMIBLE'})),date,rooms,format:{columns:['hora','estado','paciente','horaIngreso','anestesiologo']}};
  assert.deepEqual(buildSchedule(options).head,['Hora','Estado','Paciente']);
  for(const room of ['', 'QNO 1']){
    const pdf=buildSchedule({...options,room,forPrint:true});
    assert.deepEqual(pdf.head,['Hora de cirugía','Paciente','Cirujano']);
    assert.ok(pdf.sections.flatMap(s=>s.rows).every(row=>row.at(-1)==='Cirujano ficticio'));
    assert.doesNotMatch(JSON.stringify(pdf),/Estado|PROGRAMADO|Anestesiólogo|ANESTESIA NO IMPRIMIBLE|ORDENANTE NO IMPRIMIBLE|05:00/);
  }
  assert.ok(buildSchedule({...options,forPrint:true,format:{columns:['estado']}}).head.includes('Hora de cirugía'));
  assert.deepEqual(buildSchedule({...options,forPrint:true,format:{columns:['paciente']}}).head,['Hora de cirugía','Paciente','Cirujano']);
});
