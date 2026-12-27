import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ownerDashboard} from '../owner-dashboard.ts';
import {analyticsPage} from '../analytics-page.ts';
import {programmingIntakePage} from '../intake-page.ts';
import {documentManagementPage} from '../document-management-page.ts';
import {cancellationModulePage} from '../cancellation-module-page.ts';
import {adminRailwayPage} from '../admin-railway-page.ts';
const read=file=>readFileSync(new URL('../'+file,import.meta.url),'utf8');
const page=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(adminRailwayPage(read('public/index.html'))))));
const sites=[{id:'principal',namespace:'clinic',name:'Principal'},{id:'north',namespace:'test_north',name:'Norte'}];
function call(path,{role='SUPERADMIN',query,post}={}){
 const url=new URL('https://example.test/api/admin/owner/'+path);
 const req=new Request(url,post?{method:'POST',body:JSON.stringify(post)}:{});
 const db={unsafe:(sql,args)=>sql.includes('.qx_sites')?sites:query(sql,args),begin:f=>f(db)};
 return ownerDashboard(req,url,{s:{role,user:'test'},db,root:'clinic',json:(data,status=200)=>({data,status}),
  identity:()=>({name:'Clínica de prueba',logo:'omit'}),mode:'SIMULATED'});
}
test('Solo SUPERADMIN puede consultar el escritorio',async()=>{
 for(const role of ['SISTEMAS','MANTENIMIENTO','BIOMEDICOS','COORDINACION','ENFERMERO','ADMIN']){
  for(const path of ['summary','support','audit'])assert.equal((await call(path,{role})).status,403);
 }
 const server=read('server.ts');
 assert.ok(server.indexOf("if(mustChangePin&&")<server.indexOf("if(url.pathname.startsWith('/api/admin/owner/'))"));
 assert.match(server,/await audit\(p,'INICIO DE SESIÓN','ACCESO'/);
});
test('Una clínica con varias sedes, sin consultar casos ni exponer espacios de datos o imágenes',async()=>{
 const {data}=await call('summary?site=north',{query:sql=>{
  assert.doesNotMatch(sql,/qx_cases|qx_patient/);
  if(sql.includes('qx_users'))return [{users:8,admins:1,profiles:5}];
  assert.match(sql,/"clinic".qx_technical_tickets.*union all.*"test_north".qx_technical_tickets/);
  return [{branch:1,working:1,pending:3},{branch:0,working:2,pending:0}];
 }});
 assert.equal(data.name,'Clínica de prueba');assert.equal(data.branches.length,2);assert.equal(data.branches[1].pending,3);
 assert.doesNotMatch(JSON.stringify(data),/namespace|test_north|logo|license|modules/i);
});
test('Filtros y paginación limitados a las sedes registradas y campos administrativos',async()=>{
 for(const path of ['audit?branch=unknown','support?branch=institution','support?status=unknown','audit?page=-1','support?page=2.4'])
  assert.ok([400,404].includes((await call(path)).status));
 const {data}=await call('support?branch=north&page=1&status=ABIERTO',{query:(sql,args)=>{
  assert.deepEqual(args,[20,'ABIERTO']);assert.doesNotMatch(sql,/clinic|description|reporter|asset_label/);
  return Array.from({length:21},(_,id)=>({id,branch:0,status:'ABIERTO'}));
 }});
 assert.equal(data.rows.length,20);assert.ok(data.more);assert.deepEqual(data.rows[0],{site:'Norte',status:'ABIERTO'});
 const audit=await call('audit?branch=institution&logins=1',{query:sql=>{
  assert.doesNotMatch(sql,/test_north|DETALLE|ID CASO/);assert.match(sql,/action='INICIO DE SESIÓN'/);
  return [{branch:0,actor:'admin',area:'ACCESO'}];
 }});
 assert.equal(audit.data.rows[0].site,'Institucional');
});
test('Instalación completa sin registro de licencias ni selección de módulos',async()=>{
 assert.equal((await call('license')).status,404);
 assert.equal((await call('license',{post:{version:0,modules:['Operación']}})).status,405);
 assert.doesNotMatch(read('public/owner-dashboard.js'),/licencia|license|vencimiento|módulos contratados/i);
});
test('La página ensamblada inicia en el escritorio solo para el superadministrador y respeta enlaces directos',async()=>{
 const nav=page.split('id="qxMainNav"')[1].split('</nav>')[0];
 assert.equal(nav.match(/data-view="([^"]+)"/)[1],'owner');
 const rule=page.match(/if\(b.dataset.view==="owner"\)\{.*?return\}/)[0];
 const check=Function('b','state','isSuperAdmin',rule);
 const start=page.slice(page.indexOf('const visible=[...document.querySelectorAll(".nav button[data-view]'),page.indexOf('async function logoutSession()'));
 const select=Function('document','canOpenTechnicalInbox','QxSites','showView','return (async()=>{'+start+' )()');
 for(const [role,saved,wanted] of [['SUPERADMIN',null,'owner'],['SUPERADMIN','operativo','operativo'],['SISTEMAS','owner','technicalinbox'],['ENFERMERO','owner','operativo']]){
  let hide;
  const b={dataset:{view:'owner'},classList:{toggle:(_,value)=>hide=value}};
  check(b,{session:{role}},()=>role==='SUPERADMIN');
  const visible=[...hide?[]:[b],{dataset:{view:'operativo'}},{dataset:{view:'technicalinbox'}}];
  let target;
  await select({querySelectorAll:()=>visible},()=>role==='SISTEMAS',{savedView:()=>saved},v=>target=v);
  assert.equal(target,wanted);
 }
});
test('Escritorio con siete módulos, navegación, escape de texto y cierre de sesión durante carga',async()=>{
 const elements=new Map(),window={};
 const el=id=>{
  if(!elements.has(id))elements.set(id,{value:'',querySelectorAll:()=>[],addEventListener(k,f){this[k]=f},replaceChildren(){this.innerHTML=''}});
  return elements.get(id);
 };
 Function('window','document',read('public/owner-dashboard.js'))(window,{getElementById:el});
 const root=el('view-owner'),panel=el('odPanel');
 const data={branches:[{name:'<img>',id:'principal',pending:1,working:2}],name:'A & B',today:'2026-12-26',counts:{users:1,admins:1,profiles:3}};
 const paths=[],actions=[],click=dataset=>root.click({target:{closest:()=>({dataset})}});
 await window.QxOwner.enter({api:async url=>{paths.push(url);return url.endsWith('summary')?data:{rows:[],qnos:['QNO 1']}},siteId:()=> 'principal',operate:()=>actions.push('operate'),settings:t=>actions.push(t)});
 assert.match(root.innerHTML,/A &amp; B/);assert.doesNotMatch(root.innerHTML,/<img>/);
 assert.equal(root.innerHTML.match(/data-tab=/g).length,7);
 for(const tab of ['users','profiles','sites','infra','support','audit','home']){
  click({tab});await new Promise(r=>setImmediate(r));assert.match(panel.innerHTML,/od-heading/);
 }
 assert.ok(!paths.some(p=>p.includes('patient')));
 assert.match(panel.innerHTML,/Sede seleccionada/);
 assert.match(panel.innerHTML,/Equipos y dispositivos/);assert.match(panel.innerHTML,/Inventario del servicio/);
 click({act:'control-operativo'});click({act:'soporte-tecnico'});click({act:'operacion'});click({act:'roles'});click({act:'operate'});
 assert.deepEqual(actions,['control-operativo','soporte-tecnico','operacion','roles','operate']);
 let finish;
 const pending=window.QxOwner.enter({api:()=>new Promise(r=>finish=r)});
 window.QxOwner.leave();finish(data);await pending;
 assert.equal(root.innerHTML,'');
});
