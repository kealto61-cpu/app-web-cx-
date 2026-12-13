const {test}=require('node:test');
const assert=require('node:assert/strict');
const xlsx=require('@e965/xlsx');
require('../public/prophylaxis-import.js');
const {read}=globalThis.QxProphylaxisImport;
const fields=['CUPS / GRUPO','PROCEDIMIENTO','ESPECIALIDAD','ANTIBIÓTICO PRIMERA ELECCIÓN','DILUCIÓN (FARMACIA)','VERSIÓN','FUENTE DOCUMENTAL'];
test('Excel de varias hojas agrupa variantes de encabezados y conserva ceros',()=>{
 const book=xlsx.utils.book_new();
 xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([['Datos del catálogo'],['Descripción','Servicio','Código CUPS','Antibiótico','Dilución','Versión','Fuente'],['Ficticio 1','Urología',12345,'Texto ficticio','Dato de farmacia',4,'Fuente demo']]),'Urología');
 xlsx.utils.book_append_sheet(book,xlsx.utils.aoa_to_sheet([['CUPS','Procedimiento','Especialidad'],['000098','Caso simulado','Ortopedia']]),'Ortopedia');
 const result=read(xlsx.write(book,{type:'array',bookType:'xlsx'}),xlsx,fields);
 assert.equal(result.errors.length,0);
 assert.deepEqual(result.rows.map(r=>r.item['CUPS / GRUPO']),['012345','000098']);
 assert.equal(result.rows[0].item['DILUCIÓN (FARMACIA)'],'Dato de farmacia');
 assert.equal(result.rows[0].item['VERSIÓN'],'4');
});
test('Excel con fórmulas o datos incompletos exige que se corrijan las filas',()=>{
 const book=xlsx.utils.book_new(),sheet=xlsx.utils.aoa_to_sheet([['Procedimiento','Especialidad','Antibiótico'],['Ficticio','Demo','Dato'],['Sin especialidad']]);
 sheet.C2={f:'2+2',t:'n',v:4};
 xlsx.utils.book_append_sheet(book,sheet,'Demo');
 const result=read(xlsx.write(book,{type:'array',bookType:'xlsx'}),xlsx,fields);
 assert.deepEqual(result.rows,[]);
 assert.match(result.errors[0],/fórmulas/);
 assert.match(result.errors[1],/especialidad/);
});
