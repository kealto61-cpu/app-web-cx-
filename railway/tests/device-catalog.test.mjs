import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {prepareDevices,validDevicePhoto} from '../technical-devices.ts';
import {handleTechnicalTickets,technicalSchema} from '../technical-tickets.ts';
const source=file=>readFileSync(new URL('../public/'+file,import.meta.url),'utf8');
const win={};
Function('window',source('catalog-excel.js'))(win);
const {parse,download}=win.QxCatalogExcel;
const id='64225d78-4722-4122-8344-000000000000';
const profile={label:'Monitor',code:'00012',kind:'EQUIPO',brand:'Demo',model:'M1',serial:'00100',location:'Puesto 1',provider:'Taller de prueba',preventive:'2026-12-10'};
const item={...profile,id,area:'PREPARACION',revision:2,active:true};
const site={id:'principal',name:'Principal'},area={id:'PREPARACION',label:'Preparación'};
const options={site,area,tech:true,rows:[item]};
const inventory={site,area,revision:'v1',rows:[{id:'a',name:'Gasa',unit:'Unidad',required:3},{id:'b',name:'Algodón',unit:'Paquete',required:2}]};
function sample(o,empty=false){
 const encode_cell=({r,c})=>String.fromCharCode(65+c)+(r+1);
 let result;
 const x={writeFile:book=>result=book,utils:{
  encode_cell,decode_range:ref=>({e:{c:ref.split(':')[1].charCodeAt(0)-65,r:parseInt(ref.split(':')[1].slice(1))-1}}),
  book_new:()=>({SheetNames:[],Sheets:{}}),
  book_append_sheet:(b,s,k)=>{b.SheetNames.push(k);b.Sheets[k]=s},
  aoa_to_sheet:rows=>{
   const page={'!ref':'A1:'+encode_cell({r:rows.length-1,c:rows[0].length-1})};
   rows.forEach((line,r)=>line.forEach((v,c)=>page[encode_cell({r,c})]={v}));return page;
  }
 }};
 download(x,o,empty);
 const page=result.Sheets[result.SheetNames[0]];
 return {page,book:result,read:(scope=o)=>parse(x,result,scope)};
}
test('Inventario por área. Importa cantidades sin borrar las filas omitidas ni duplicar referencias',()=>{
 const f=sample(inventory);
 assert.equal(f.read().changes.length,0);
 f.page.A3={};f.page.B3={};f.page.C3={};f.page.C2.v='3,5';
 const updated=f.read();
 assert.deepEqual(updated.rows,[{...inventory.rows[0],required:3.5},inventory.rows[1]]);
 assert.throws(()=>f.read({...inventory,revision:'otra'}),/versión/);
 f.page.C2.v='-1';assert.throws(()=>f.read(),/Fila 2/);
 f.page.C2.v=0;assert.equal(f.read().changes[0].required,0);
 f.page.C2.f='1+1';assert.throws(()=>f.read(),/fórmulas/);
});
test('Plantilla y base de equipos. Protege placa, serie, sede y área. No importa fotos ni fórmulas',()=>{
 const f=sample(options);
 assert.equal(f.read().changes.length,0);
 assert.equal(f.page.C2.v,'00012');assert.equal(f.page.F2.v,'00100');
 assert.throws(()=>f.read({...options,site:{id:'otra'}}),/sede/);
 assert.throws(()=>f.read({...options,area:{id:'otra'}}),/área/);
 f.page.D2.v='Nueva marca';
 assert.equal(f.read().rows[0].revision,2);assert.equal(f.read().rows[0].brand,'Nueva marca');
 f.page.A3={v:'Duplicado'};f.page.B3={v:'EQUIPO'};f.page.C3={v:'00012'};
 assert.throws(()=>f.read(),/repetido/);
 const n=sample(options,true);assert.throws(()=>n.read(),/vacía/);
 n.page.A2={v:'Bomba'};n.page.B2={v:'equipo'};n.page.C2={v:'00008'};
 assert.equal(n.read().added,1);assert.equal(n.read().rows[0].kind,'EQUIPO');
 assert.ok(!('photo' in n.read().rows[0]));
 n.page.H2={v:'2026-01-01'};assert.throws(()=>n.read(),/preventivo/);
});
test('Valida preventivos, formato de la foto, duplicados y versiones antes de guardar',()=>{
 const run=rows=>prepareDevices(rows,[item],'2026-12-27');
 const [result]=run([item]);assert.equal(result.profile.preventive,profile.preventive);
 assert.equal(result.profile.provider,profile.provider);assert.equal(result.photo,null);
 for(const invalid of [{provider:''},{preventive:'2026-02-30'},{preventive:'2027-01-01'},{photo:'data:image/jpeg;base64,AA=='},{revision:1},{kind:'otro'}])
  assert.throws(()=>run([{...item,...invalid}]),/Registro 1/);
 assert.throws(()=>run([profile]),/ya existe/);
 assert.throws(()=>run([{...profile,label:'Otro'}]),/placa/);
 assert.throws(()=>run([item,item]),/Registro 2/);
 assert.equal(validDevicePhoto('data:image/svg+xml;base64,YQ=='),false);
 assert.match(technicalSchema,/if not exists photo text/);
});
function call(path,role,permissions,query,body){
 const url=new URL('https://example.test/api/technical/devices?'+path);
 const req=new Request(url,body?{method:'POST',body:JSON.stringify(body)}:{});
 return handleTechnicalTickets(req,url,{s:{user:'demo',role},sql:{unsafe:async(q,a)=>q.includes('qx_technical_areas')?[]:query(q,a)},
  permissions,hasPermission:(ps,p)=>ps.includes(p),site,operationalConfig:async()=>({qnos:[]}),json:(data,status=200)=>({status,data})});
}
test('Cada bandeja consulta fichas solo por ticket de su departamento y no puede modificar el catálogo',async()=>{
 const actor=['TICKETS_REPORTAR','TICKETS_GESTIONAR'];
 assert.equal((await call('id='+id,'BIOMEDICOS',actor)).status,403);
 assert.equal((await call('area=PREPARACION','MANTENIMIENTO',actor,null,{rows:[profile],site:site.id})).status,403);
 const res=await call('id='+id+'&ticket=t1','BIOMEDICOS',actor,(q,args)=>{
  assert.match(q,/t.asset=a.id and t.department=\$4/);assert.deepEqual(args,[id,false,'t1','BIOMEDICOS']);return [item];
 });
 assert.equal(res.status,200);assert.equal(res.data.area,area.label);
 assert.equal((await call('id='+id+'&ticket=t1','SISTEMAS',actor,()=>[])).status,404);
});
test('La carga valida todas las filas antes de escribir y conserva las fotos anteriores',async()=>{
 const writes=[];
 const save=(rows,target=site.id)=>call('area=PREPARACION','SUPERADMIN',['TICKETS_CATALOGO'],(q,args)=>{
  if(q.startsWith('select'))return [item];writes.push([q,args]);return [];
 },{site:target,rows});
 assert.equal((await save([item],'otra')).status,400);
 assert.equal((await save([item,{label:''}])).status,409);assert.equal(writes.length,0);
 assert.equal((await save([item,{...profile,code:'0021'}])).status,200);
 assert.equal(writes.length,2);assert.match(writes[0][0],/coalesce\(excluded.photo,a.photo\)/);assert.equal(writes[0][1][0],area.id);
 assert.match(writes[1][0],/qx_audit_log/);
});
test('PDF de ficha con foto y mantenimiento, sin inventar valores ausentes',()=>{
 const values=[],photos=[];
 const mock=new Proxy({text:s=>values.push(String(s)),addImage:p=>photos.push(p),getImageProperties:()=>({width:600,height:400}),splitTextToSize:s=>[s],getNumberOfPages:()=>1},{get:(t,k)=>t[k]||(()=>{})});
 win.jspdf={jsPDF:function(){return mock}};
 Function('window',source('device-catalog.js'))(win);
 win.QxDevices.pdf({site:site.name,area:area.label,item:{...item,photo:'foto'}},{name:'Demo'});
 for(const v of [profile.label,profile.code,profile.serial,profile.location,area.label,site.name,profile.provider,'10/12/2026'])assert.ok(values.includes(v));
 assert.deepEqual(photos,['foto']);values.length=0;
 win.QxDevices.pdf({site:site.name,area:area.label,item:{label:'Prueba',kind:'FIJO'}},{});
 assert.ok(values.includes('Sin registro'));assert.ok(values.includes('Sin foto registrada'));
});
