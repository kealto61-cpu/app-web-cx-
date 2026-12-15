const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../public/approved-formats.js');
require('../public/programming-materials.js');
 const {approvedSupply}=globalThis.QxProgramMaterials;
require('../public/programming-indicators.js');
const {program,malla}=globalThis.QxApprovedFormats;
const date='2026-12-14',month=date.slice(0,7);
test('FR-CE-002 V05 conserva CUPS, filas adicionales, orden de datos y campos separados',()=>{
 const model=program({date,rooms:['QNO 1','QNO 2'],format:{site:'Norte'},rows:[{fecha:date,qno:'QNO 1',paciente:'Demo',telefono:'3000000000 / 6010000000',anestesiologo:'PROFESIONAL NO IMPRIMIBLE',estado:'ESTADO NO IMPRIMIBLE',horaIngreso:'23:30',horaIngresoFecha:'2026-12-13',cups:'123456',procedimiento:'Procedimiento Demo',edad:45,documento:'DEMO-1',hora:'07:00',tiempoQx:90,anestesia:'G',observaciones:'Verificar equipo',instrumental:'Pinza',insumos:'Gasa',equipos:'Torre',procedimientosAdicionales:[{cups:'124000',procedimiento:'Segundo'}]}]});
 const p=model.sections[0].patients[0];
 assert.equal(model.code,'FR-CE-002');assert.equal(model.version,'05');assert.equal(model.issueLabel,'Sede: Norte');
 assert.equal(model.head[3],'CUPS');assert.deepEqual(p.first.slice(2,6),['Demo','123456','Procedimiento Demo','G']);
 assert.deepEqual(p.extra,[['124000','Segundo']]);
 assert.deepEqual(p.info.slice(0,3),[['Edad',45],['Cédula','DEMO-1'],['Contacto','3000000000 / 6010000000']]);
 assert.equal(model.head[1],'Hora de cirugía');assert.equal(p.first[1],'07:00');assert.equal(model.head[6],'Duración');assert.equal(p.first[6],'01:30');
 assert.doesNotMatch(JSON.stringify(model),/23:30|Ingreso \/ inicio|día anterior|Anestesiólogo|PROFESIONAL NO IMPRIMIBLE|Estado|ESTADO NO IMPRIMIBLE/);
 assert.deepEqual(p.requirements,[['Instrumental','Pinza'],['Insumos','Gasa'],['Equipos','Torre']]);assert.equal(p.observations,'Verificar equipo');
});
test('FR-CE-002 impresiones por sala y todos mantienen solo la hora de cirugía',()=>{
 const rows=['QNO 1','QNO 2'].map((qno,i)=>({fecha:date,qno,paciente:'Caso '+i,hora:'08:0'+i,horaIngreso:'06:00',anestesiologo:'Nombre excluido',estado:'PROGRAMADO'}));
 for(const room of ['', 'QNO 2']){
  const model=program({date,room,rows});
  assert.deepEqual(model.sections.flatMap(s=>s.patients.map(p=>p.first[1])),room?['08:01']:['08:00','08:01']);
  assert.doesNotMatch(JSON.stringify(model),/06:00|Nombre excluido|PROGRAMADO|Ingreso/);
 }
});
test('mallas por especialidad y anestesia, 31 días, una sola matriz con alertas de cobertura',()=>{
 const rows=[{date,room:'QNO 1',specialist:'Cirujano',specialty:'Urología',start:'07:00',end:'09:00'},{date,room:'QNO 1',specialist:'Anestesiólogo',specialty:'Anestesiología',start:'07:00',end:'08:00'}];
 const c=malla({rows,month,view:'consolidated',rooms:['QNO 1']});
 assert.equal(c.code,'FR-CE-006');assert.equal(c.sections.length,1);assert.equal(c.days.length,31);assert.equal(c.sections[0].rows.length,12);
 assert.equal(c.sections[0].rows[0].cells[13][0].detail,'Anestesia: Anestesiólogo');
 assert.equal(c.sections[0].rows[1].cells[13][0].detail,'Pendiente asignar anestesiólogo');
 assert.equal(malla({rows,month,view:'anesthesia'}).sections[0].rows[0].labels[0],'Anestesiólogo');
 assert.equal(malla({rows,month,view:'specialty'}).sections[0].rows[0].labels[0],'Cirujano');
});
test('FR-CE-001 no exporta identificación de pacientes; FR-CE-003 no inventa números',()=>{
 const f=approvedSupply({id:'CASO DEMO',caseRow:{paciente:'PACIENTE DEMO',documento:'DOCUMENTO DEMO',cups:'DEMO'},items:[]},{});
 assert.equal(f.code,'FR-CE-001');assert.equal(f.sections[0].rows.length,7);assert.doesNotMatch(JSON.stringify(f),/PACIENTE DEMO|DOCUMENTO DEMO/);
 const report=globalThis.QxProgrammingIndicators.approvedReport([],month,{site:'Norte'});
 assert.equal(report.sections.length,3);assert.equal(report.sections[0].rows[0][2],'No evaluable');assert.equal(report.sections[2].actionPlan,true);
});
test('FR-CE-006 agrupa 12 franjas por quirófano y conserva clínica y anestesia en líneas separadas',()=>{
 const feb='2027-02',day=feb+'-08',room='QNO 1';
 const rows=[
  {date:day,room,specialist:'Cirujano',specialty:'Urología',start:'07:15',end:'08:45'},
  {date:day,room,specialist:'Anestesista A',specialty:'Anestesiología',start:'07:00',end:'07:45'},
  {id:'FICT-ANESTESIA-B',date:day,room,specialist:'Anestesista B',specialty:'Anestesiología',start:'07:45',end:'08:15'}
 ];
 const m=malla({rows,month:feb,view:'consolidated',rooms:[room,'QNO 2']});
 const grid=m.sections[0].rows;
 assert.deepEqual(grid.flatMap((r,i)=>r.roomStart?[i]:[]),[0,12]);
 assert.deepEqual(grid[11].labels,[room,'18:00–19:00']);
 assert.equal(grid[12].cells[30],null);
 const cover=grid[0].cells[7][0],partial=grid[1].cells[7][0];
 assert.equal(cover.specialty,'Urología');
 assert.equal(cover.range,'07:15–08:45');
 assert.equal(cover.pending,false);
 assert.equal(partial.pending,true);
 assert.deepEqual(partial.anesthesia,[{name:'Anestesista B',range:'07:45–08:15',slotId:'FICT-ANESTESIA-B'}]);
});

test('FR-CE-002 imprime medianoche y duración en HH:mm, sin redondear a horas decimales',()=>{
 const model=program({date,rows:[{fecha:date,qno:'QNO 1',hora:'0:00:00',tiempoQx:35},{fecha:date,qno:'QNO 1',hora:'19:05',tiempoQx:75}]});
 assert.deepEqual(model.sections[0].patients.map(p=>[p.first[1],p.first[6]]),[['00:00','00:35'],['19:05','01:15']]);
});
