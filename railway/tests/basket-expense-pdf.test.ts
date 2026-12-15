import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import {createContext,runInContext} from 'node:vm';
import {jsPDF} from 'jspdf';
import {applyPlugin} from 'jspdf-autotable';
applyPlugin(jsPDF);
const ctx=createContext({});
runInContext(readFileSync('public/basket-expense-pdf.js','utf8'),ctx);
const source={id:'sim-001',site:'Sede de prueba',day:'2026-12-15',hour:'09:30',room:'QNO 1',name:'Paciente de prueba',document:'DEMO-001',surgeon:'María Cirujana Demo',basket:'Urología de ejemplo',basketVersion:1,basketSpecialty:'Urología',principalCups:'001234',principalProcedure:'Procedimiento sintético principal',procedure:'Procedimiento',format:{code:'',version:'Borrador'},items:[{group:'Insumos médico-quirúrgicos',name:'Jeringa',presentation:'5 mL',quantity:10,unit:'unidad'}],extras:[]};
test('Hoja de gasto: carta vertical, cantidad en E y columnas A, D y T',()=>{
 const doc=ctx.QxBasketExpensePdf.build(source,{name:'Institución de prueba',accent:'#245b57'},{jsPDF,example:true});
 expect(doc.internal.pageSize.getWidth()).toBeCloseTo(215.9,1);
 expect(doc.internal.pageSize.getHeight()).toBeCloseTo(279.4,1);
 expect(doc.getNumberOfPages()).toBe(1);
 expect(doc.output()).toContain('10) Tj');
 for(const field of ['E = Entregado','A = Adici','D = Devuelto','T = Total']) expect(doc.output()).toContain(field);
 for(const col of ['E','A','D','T']) expect(doc.output()).toContain('('+col+') Tj');
 expect(doc.output()).toContain('CUPS 001234');
 expect(doc.output()).toContain('Procedimiento sint');
});

test('240 referencias de una línea caben en una hoja a doble faz con cantidades intactas',()=>{
 const items=Array.from({length:240},(_,i)=>({...source.items[0],name:'Referencia sintética '+(i+1),presentation:'Presentación A'}));
 const doc=ctx.QxBasketExpensePdf.build({...source,items},{},{jsPDF});
 expect(doc.getNumberOfPages()).toEqual(2);
 const serialized=doc.output();
 expect(serialized.split('Paciente de prueba').length-1).toBe(2);
 expect(serialized).toContain('Referencia sint');
 expect(serialized).toContain('240');
});
test('una lista extensa no se recorta si requiere hojas adicionales',()=>{
 const items=Array.from({length:400},(_,i)=>({...source.items[0],name:'Insumo de prueba '+i+' '+ 'Descripción extensa para verificar flujo y saltos '.repeat(7),presentation:'Presentación sintética'}));
 const doc=ctx.QxBasketExpensePdf.build({...source,items,extras:[{...source.items[0],name:'Adicional ficticio'}]},{},{jsPDF});
 expect(doc.getNumberOfPages()).toBeGreaterThan(2);
 expect(doc.output()).toContain('Adicional ficticio');
});
