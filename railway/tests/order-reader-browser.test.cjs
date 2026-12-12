const {test}=require('node:test');
const assert=require('node:assert/strict');
require('../public/order-reader.js');
const {review}=globalThis.CxOrderReader;
const date=v=>/^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)?v:'';
const time=v=>/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v)?v:'';
test('reads the ordering physician separately and leaves the surgeon to scheduling',()=>{
  const d=review('NOMBRE DEL PACIENTE: PRUEBA EJEMPLO DOCUMENTO: CC 1.234.567\nPROCEDIMIENTOS: SIMULACIÓN UNO\nCUPS: 123456\nCUPS: 222333\nMÉDICO SOLICITANTE: PERSONA SOLICITANTE\nCIRUJANO: PERSONA TITULAR\nFECHA DE CIRUGÍA: 2026-12-19 HORA DE CIRUGÍA: 09:45\nTIEMPO QUIRÚRGICO: 1:05',{},date,time);
  assert.equal(d.row.paciente,'PRUEBA EJEMPLO');assert.equal(d.row.documento,'1234567');
  assert.equal(d.row.especialista,undefined);assert.equal(d.row.ordenante,'PERSONA SOLICITANTE');assert.equal(d.row.cups,'123456 / 222333');
  assert.equal(d.row.fecha,'2026-12-19');assert.equal(d.row.hora,'09:45');assert.equal(d.row.tiempoQx,'65');
});
test('does not use order/birth date as surgery date or history number as document',()=>{
  const d=review('PACIENTE: PRUEBA DOS\nHISTORIA CLÍNICA: 99900101\nFECHA NACIMIENTO: 2020-01-02\nFECHA DE ORDEN: 2026-12-12 HORA: 14:00\nMÉDICO SOLICITANTE: PERSONA SOLICITANTE',{documento:'99900101',fecha:'2026-12-12',hora:'14:00',especialista:'PERSONA SOLICITANTE'},date,time);
  assert.deepEqual(d.row,{paciente:'PRUEBA DOS',ordenante:'PERSONA SOLICITANTE'});
});
test('flags conflicting identities and never chooses a document',()=>{
  const d=review('PACIENTE: PRUEBA UNO\nDOCUMENTO: 111111\nPACIENTE: PRUEBA DOS\nDOCUMENTO: 222222',null,date,time);
  assert.equal(d.multiple,true);assert.equal(d.row.documento,undefined);
});
test('reads separate label lines and does not infer specialty from fallback',()=>{
  const d=review('PACIENTE\nPRUEBA UNO\nIDENTIFICACIÓN DEL PACIENTE:\nPPT A01234567\nSEXO: FEMENINO\nFECHA CIRUGÍA: 2026-02-30\nHORA ASIGNADA: 24:00',{especialidad:'INFERIDA',especialista:'INFERIDO OCR'},date,time);
  assert.deepEqual(d.row,{paciente:'PRUEBA UNO',documento:'A01234567',sexo:'F'});
});
test('review does not modify form until apply, preserves manually selected date and rejects another identity',async()=>{
  class El {
    constructor(tag='div') {Object.assign(this,{tagName:tag.toUpperCase(),children:[],dataset:{},style:{},value:'',isConnected:true});}
    append(...child){this.children.push(...child);}
    after(el){modal.host=el;}
    remove(){this.isConnected=false;if(modal.host===this)modal.host=null;}
    replaceChildren(){this.children=[];}
    addEventListener(name,fn){this[name]=fn;}
    dispatchEvent(){}
  }
  const fields=Object.fromEntries(['fDoc','fPaciente','fProc','fFecha','fHora'].map(k=>[k,new El('input')]));
  fields.fFecha.value='2026-12-12';
  const modal=new El();
  modal.querySelector=s=>s==='[data-order-review]'?modal.host:fields[s.slice(1)];
  const status=new El();
  global.document={createElement:t=>new El(t),createTextNode:t=>t};
  global.MutationObserver=class{observe(){} disconnect(){}};
  const show=raw=>globalThis.CxOrderReader.show({size:100,name:'orden-ficticia.pdf'},{
    modal,status,ready:()=>true,readText:async()=>raw,parse:()=>[],formatDate:date,formatTime:time
  });
  try{
    await show('PACIENTE: PACIENTE FICTICIO\nDOCUMENTO: 1234567\nPROCEDIMIENTO: PRUEBA UNO\nFECHA DE CIRUGÍA: 2026-12-19\nHORA CIRUGÍA: 14:15');
    assert.equal(fields.fDoc.value,'');assert.equal(fields.fProc.value,'');
    const dateLabel=modal.host.children.find(el=>el.children?.[1]?.includes('Fecha quirúrgica'));
    assert.equal(dateLabel.children[0].checked,false);
    modal.host.children.find(el=>el.textContent==='Aplicar campos seleccionados').click();
    assert.equal(fields.fDoc.value,'1234567');assert.equal(fields.fProc.value,'PRUEBA UNO');
    assert.equal(fields.fHora.value,'14:15');assert.equal(fields.fFecha.value,'2026-12-12');
    await show('PACIENTE: PERSONA DIFERENTE\nDOCUMENTO: 7654321\nPROCEDIMIENTO: PRUEBA DOS');
    assert.match(status.textContent,/no coincide/);assert.equal(fields.fProc.value,'PRUEBA UNO');
    fields.fDoc.value='';fields.fPaciente.value='';fields.fProc.value='';
    await show('PACIENTE: PRUEBA UNO\nDOCUMENTO: 111111\nPACIENTE: PRUEBA DOS\nDOCUMENTO: 222222');
    assert.match(status.textContent,/más de un paciente/);
    assert.equal(modal.host.children.length,0);
  }finally{delete global.document;delete global.MutationObserver;}
});
