import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {programmingIntakePage} from '../intake-page.ts';
const source=name=>readFileSync(new URL('../public/'+name,import.meta.url),'utf8');
const page=programmingIntakePage(source('index.html'));
function section(s,start,end){
 const from=s.indexOf(start),to=s.indexOf(end,from);
 assert.ok(from>=0&&to>from);
 return s.slice(from,to);
}
function button(id,textContent){
 const attrs={},classes=new Set();
 return {id,textContent,dataset:{},setAttribute(k,v){attrs[k]=v},getAttribute(k){return attrs[k]},
  classList:{contains:k=>classes.has(k),add:k=>classes.add(k),toggle:k=>classes.delete(k)?false:!!classes.add(k)},
  getClientRects:()=>[{}],replaceChildren(){}};
}
function toolbar(){
 const controls=new Map();
 for(const [,attrs,label] of page.matchAll(/<(?:button|a)\b([^>]+)>([^<]+)<\/(?:button|a)>/g)){
  const key=attrs.match(/\bid="([^"]+)"/)?.[1]||attrs.match(/data-(?:program-tab|qx-send-batch)="[^"]+"/)?.[0];
  if(key)controls.set(key,button(key,label));
 }
 const $=id=>controls.get(id);
 const document={querySelector:s=>$(s.replace('#view-programacion ','').replace(/^[#\[]|\]$/g,''))};
 const install=Function('$','document',section(page,'const agendaIcons=','// Solicitudes del día')+
  section(page,'const qxActionPaths=',"document.addEventListener('DOMContentLoaded',installPlanningIcons")+';return installPlanningIcons')($,document);
 install();
 return {$,controls,install};
}
test('Acciones compactas con título, nombre accesible y SVG, confirmaciones con texto',()=>{
 const {$,controls,install}=toolbar();
 install();
 for(const id of ['refreshProg','qxSpecManageRefresh','refreshOp','kpiRefresh','qxPharmacyRefresh','qxAgendaColumns',
 'qxSpecManageOpen','qxBatchPurchases','qxBatchCentral','qxBatchSupplies','qxBasketSend','programBlockSave','newPatient',
 'data-qx-send-batch="INSUMOS"','data-qx-send-batch="CENTRAL"','data-qx-send-batch="COMPRAS"']){
  assert.match($(id).innerHTML,/<svg.*aria-hidden="true"/,id);
 }
 for(const c of controls.values())if(c.innerHTML){
  assert.ok(c.title&&c.title===c.getAttribute('aria-label'),c.id);
  assert.ok(!c.innerHTML.includes('undefined'));
 }
 assert.equal($('confirmCancel').innerHTML,undefined);
 assert.match(page,/\$\("refreshProg"\).addEventListener\("click",loadPatients\)/);
});
test('Más y menos columnas alternan el estado sin reemplazar el icono',()=>{
 const {$}=toolbar(),columns=$('qxAgendaColumns'),agenda=button('programAgenda','');
 const initial=columns.innerHTML;
 Function('$','columns',section(source('programming-chrome.js'),'columns.onclick=',"$('programCalendarButton').onclick"))(()=>agenda,columns);
 for(const on of [true,false,true,false]){
  columns.onclick();
  assert.equal(agenda.classList.contains('qx-show-columns'),on);
  assert.equal(columns.getAttribute('aria-pressed'),String(on));
  assert.equal(columns.getAttribute('aria-label'),on?'Menos columnas':'Más columnas');
  assert.equal(columns.innerHTML,initial);
 }
 assert.match(page,/#qxAgendaColumns\[aria-pressed=true\] .qx-column-plus\{display:none\}/);
});
test('Campana conserva el icono, muestra pendientes y descarta respuestas anteriores',async()=>{
 const {$}=toolbar(),bell=$('qxSpecManageOpen'),initial=bell.innerHTML;
 const requests=[];
 const notifications=Function('$','h','Option',"let badgeSequence=0;const endpoint='';"+
  section(source('specialist-availability.js'),'function showNotificationCount','async function load()')+';return notifications')(
  id=>$(id)||button(id,''),{api:()=>new Promise(resolve=>requests.push(resolve))},class {});
 const old=notifications(),latest=notifications();
 requests[1]({total:101});await latest;
 requests[0]({total:0});await old;
 assert.equal(bell.dataset.pendingCount,'99+');
 assert.match(bell.title,/101 pendientes/);
 for(const total of [7,1,0]){
  const refresh=notifications();requests.at(-1)({total});await refresh;
  assert.equal(bell.dataset.pendingCount,total?String(total):undefined);
  assert.equal(bell.innerHTML,initial);
  assert.equal(bell.title,bell.getAttribute('aria-label'));
 }
 assert.equal(bell.title,'Notificaciones de turnos');
});
