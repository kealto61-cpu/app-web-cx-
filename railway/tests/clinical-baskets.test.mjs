import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {randomBytes} from 'node:crypto';
import {clinicalFields,caseClinicalFields,stripClinicalFields} from '../patient-clinical.ts';
import {encodeCase,decodeRecord} from '../record-vault.ts';
import {basketGroups,handleSurgicalBaskets} from '../surgical-baskets.ts';
import {validatedCupsRows} from '../cups-catalog.ts';

test('Historia por caso, sin antecedentes negativos implícitos ni datos en la exportación general',()=>{
 const old=process.env.QX360_RECORD_KEY_V1;
 try{
  process.env.QX360_RECORD_KEY_V1=randomBytes(32).toString('hex');
  const day='2026-12-26',input={antecedentesPatologicos:'Prueba A',antecedentesQuirurgicos:'Prueba B',estadoAlergias:'SI',alergias:'Prueba C'};
  const raw={'ID CASO':'simulado',...clinicalFields(input,day).patch};
  const stored=encodeCase(raw);
  assert.ok(!stored.includes('Prueba'));
  const restored=decodeRecord(JSON.parse(stored));
  assert.deepEqual(restored,raw);
  const result=caseClinicalFields(restored,day);
  for(const [key,value] of Object.entries(input))assert.equal(result[key],value);
  assert.deepEqual(stripClinicalFields(raw),{'ID CASO':'simulado'});
  assert.deepEqual(clinicalFields({},day,'',restored).patch,{});
  assert.equal(caseClinicalFields({},day).antecedentesPatologicos,'');
  assert.equal(caseClinicalFields({},day).estadoAlergias,'');
  assert.ok(clinicalFields({antecedentesQuirurgicos:'x'.repeat(2001)},day).error);
  assert.ok(clinicalFields({antecedentesPatologicos:4},day).error);
  assert.ok(clinicalFields({estadoAlergias:'SI',alergias:''},day).error);
 }finally{
  if(old===undefined)delete process.env.QX360_RECORD_KEY_V1;else process.env.QX360_RECORD_KEY_V1=old;
 }
});
test('CUPS conserva códigos, evita duplicados y rechaza descripciones incompatibles',()=>{
 const entry={code:'001210',procedure:'Prueba'};
 assert.equal(validatedCupsRows([entry,entry]).rows[0].code,entry.code);
 assert.equal(validatedCupsRows([entry,entry]).rows.length,1);
 assert.ok(validatedCupsRows([entry,{...entry,procedure:'Otra'}]).error);
});
const sample={name:'Prueba',specialty:'Simulación',expectedVersion:0,items:[{group:basketGroups[1],name:'Insumo',unit:'Caja',presentation:'',quantity:2}]};
async function request(batch,{site='principal',permission=true,existing}={}){
 const writes=[],audits=[],sql={begin:fn=>fn(sql),unsafe:async(q,args)=>{
  if(q.startsWith('select'))return existing&&args[0]===existing.name?[existing]:[];
  if(/^(insert|update)/i.test(q))writes.push({q,args});
  return [];
 }};
 const d={site:{id:'principal'},sql,s:{},body:async()=>({batch,site}),permissions:[],hasPermission:(_,key)=>permission&&key==='CANASTAS_CONFIGURAR',json:(data,status=200)=>({status,data}),audit:async(...args)=>audits.push(args)};
 const result=await handleSurgicalBaskets({method:'POST'},new URL('https://example.invalid/api/baskets/catalog'),d);
 return {...result,writes,audits};
}
test('Importar por sede y mantener canastas nuevas en borrador',async()=>{
 const success=await request([sample,{...sample,name:'Alterna',active:true}]);
 assert.equal(success.status,200);assert.equal(success.writes.length,2);assert.equal(success.audits.length,2);
 assert.ok(success.writes.every(x=>x.q.includes('false,1')));
 for(const invalid of [[sample,sample],[sample,{...sample,name:'Alterna',items:[]}],[{...sample,items:[sample.items[0],sample.items[0]]}],[{...sample,items:[{...sample.items[0],quantity:0}]}]]){
  const r=await request(invalid);assert.equal(r.status,400);assert.equal(r.writes.length,0);
 }
 assert.equal((await request([sample],{site:'otra'})).status,409);
 assert.equal((await request([sample],{permission:false})).status,403);
});
test('Verificación de versión y conservación de datos omitidos',async()=>{
 const existing={...sample,id:'00000000-0000-0000-0000-000000000001',version:2,expectedVersion:2};
 const ok=await request([existing],{existing});
 assert.equal(ok.status,200);assert.equal(ok.writes.length,1);
 assert.ok(!/cups|active/.test(ok.writes[0].q));
 for(const change of [{expectedVersion:1},{items:[{...sample.items[0],unit:'Bolsa'}]}]){
  const result=await request([{...sample,name:'Otro'},{...existing,...change}],{existing});
  assert.equal(result.status,409);assert.equal(result.writes.length,0);
 }
});
test('Formulario de canastas con una sola unidad y sin la entrada de CUPS asociados',()=>{
 const js=readFileSync(new URL('../public/surgical-baskets.js',import.meta.url),'utf8');
 assert.ok(!js.includes('CUPS asociados'));assert.ok(!js.includes("label('Presentación',"));
 assert.ok(js.includes("label('Activar',active)"));
});
