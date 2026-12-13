const test = require('node:test');
const assert = require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {runInNewContext}=require('node:vm');

function node(tag){
 const e={tag,children:[],textContent:'',style:{setProperty(){}},classList:{add(){},remove(){}},
  append(...nodes){this.children.push(...nodes)},setAttribute(k,v){this[k]=v},remove(){},decode:async()=>{}};
 e.querySelectorAll=function(sel){return this.children.flatMap(ch=>[...(ch.tag===sel||ch.className===sel.slice(1)?[ch]:[]),...ch.querySelectorAll(sel)])};
 e.querySelector=function(sel){return this.querySelectorAll(sel)[0]||null};
 return e;
}
test('la impresión pone la imagen antes de los datos de identidad y muestra la hora de Bogotá en 24 h',async()=>{
 const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aE9sAAAAASUVORK5CYII=';
 const signatures=[
  {label:'Enviado por',png,name:'Operador ficticio',documentType:'CC',document:'FICT-01',job:'Programación',signedAt:'2026-12-13T05:00:00.000Z'},
  {label:'Recibido por',png,name:'Receptor ficticio',document:'FICT-02',job:'Central',signedAt:'2026-12-13T19:43:00-05:00'},
  {label:'Registro anterior',png:'no-imagen',name:'Persona ficticia',at:'Hora original no reinterpretada'}
 ];
 for(const layout of ['generic','supply-form']){
  const document={body:node('body'),head:node('head'),createElement:node};
  let printed=0;
  const ctx={document,window:{addEventListener(){},print(){printed++}},setTimeout(){}};
  runInNewContext(readFileSync(require.resolve('../public/programming-print.js'),'utf8'),ctx);
  await ctx.QxProgramPrint.printReport({layout,title:'Prueba',head:['Tipo'],sections:[{rows:[['Equipo']]}],fields:[],followup:[],signatures});
  assert.equal(printed,1);
  const [emitter,receiver,legacy]=document.body.querySelectorAll('.qx-print-signer');
  assert.deepEqual(emitter.children.map(e=>e.tag),['img','b','p','p','p','span']);
  assert.equal(emitter.children[0].src,'data:image/png;base64,'+png);
  assert.deepEqual(emitter.children.slice(1,4).map(e=>e.textContent),['Operador ficticio','CC: FICT-01','Programación']);
  assert.match(emitter.children[4].textContent,/00:00$/);
  assert.equal(receiver.children[2].textContent,'Documento: FICT-02');
  assert.match(receiver.children[4].textContent,/19:43$/);
  assert.equal(legacy.querySelector('img'),null);
  assert.equal(legacy.children[1].textContent,'Hora original no reinterpretada');
 }
});
