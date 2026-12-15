const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const {readFileSync}=require('node:fs');
const source=readFileSync(new URL('file://'+__dirname+'/../public/settings.js'),'utf8');
function harness(isAdmin){
 const ids=new Map(),events=new Map(),tabs=[],calls=[];
 class Node {
  constructor(tag='div'){this.tagName=tag.toUpperCase();this.dataset={};this.classes=new Set();this.attrs={};this.children=[];this.open=false;this.hidden=false;this.value='';this.textContent='';this.isConnected=true;
   this.classList={toggle:(key,flag)=>flag?this.classes.add(key):this.classes.delete(key),add:key=>this.classes.add(key)};}
  set id(x){this._id=x;ids.set(x,this);}
  get id(){return this._id;}
  setAttribute(k,v){this.attrs[k]=v;}
  addEventListener(type,handler){this[type]=handler;}
  append(...nodes){this.children.push(...nodes);}
  appendChild(node){this.append(node);}
  after(node){this.append(node);}
  prepend(...nodes){this.children.unshift(...nodes);}
  replaceChildren(...nodes){this.children=nodes;}
  showModal(){this.open=true;}
  focus(){}
  scrollIntoView(){}
  querySelector(selector){return selector==='.toolbar'?new Node():selector==='input'?new Node('input'):selector.startsWith('[name=')?ids.get('fake-reason'):null;}
  insertRow(){const row=new Node('tr');this.append(row);return row;}
  insertCell(){const cell=new Node('td');this.append(cell);return cell;}
  set innerHTML(markup){this.html=markup;for(const m of markup.matchAll(/<([\w-]+)[^<>]*?\bid="([^"]+)"/g)){const node=new Node(m[1]);node.id=m[2];if(m[2]==='settingsIndicatorKey')node.value='1';if(m[2]==='settingsListKey')node.value='fEsp';}
   if(markup.includes('data-settings-view=')){tabs.length=0;for(const m of markup.matchAll(/<button[^<>]*class="([^"]+)"[^<>]*data-settings-view="([^"]+)"[^<>]*aria-pressed="([^"]+)"/g)){
    const node=new Node('button');for(const c of m[1].split(' '))node.classes.add(c);
    node.dataset.settingsView=m[2];node.attrs['aria-pressed']=m[3];tabs.push(node);
   }}
  }
 }
 const make=id=>{const x=new Node();x.id=id;return x};
 for(const id of ['configSubnav','profEditCatalog','qxProfReadPanel','profSearch','profSpecialty','fake-reason'])make(id);
 const document={getElementById:id=>ids.get(id),addEventListener:(k,fn)=>events.set(k,fn),createElement:tag=>new Node(tag),querySelector:()=>null,
  querySelectorAll:query=>query==='#config-general-page [data-settings-view]'?tabs:[],body:new Node(),documentElement:{style:{setProperty(){}}}};
 const fields=['CUPS / GRUPO','PROCEDIMIENTO','ESPECIALIDAD'];
 let response=[];
 const context={window:{XLSX:{},QxProphylaxisImport:{read:()=>({rows:[{where:'Demo · fila 2',item:{'CUPS / GRUPO':'012345',PROCEDIMIENTO:'Caso ficticio',ESPECIALIDAD:'Demo'}}],errors:[]}),template(){}}},document,isSuperAdmin:()=>isAdmin,searchProfilaxisCatalog:()=>calls.push('lectura operativa'),
 api:async(path,opt)=>{calls.push(path);if(path==='/api/prophylaxis-rules'){
   if(opt){const b=JSON.parse(opt.body);response=b.rows.map((r,i)=>({...r,rowOrder:i+1,ESTADO:'INACTIVO',APROBACION:'PENDIENTE'}));return {imported:response.length,skipped:[]};}
   return {rows:response,fields};
  }
  if(path==='/api/indicator-definitions')return {individualIndicatorCount:1,metrics:[{id:'1',group:'Demo',label:'Demo'}]};
  if(path==='/api/application-settings')return {version:1,config:{lists:{fEsp:['Demo']},branding:{},criteria:{appointmentMaxDays:10}}};
  return {};
 },setTimeout,clearTimeout};
 vm.runInNewContext(source,context);
 return {ids,events,tabs,calls};
}
test('resalta únicamente la sección seleccionada y mantiene el contenido correspondiente',async()=>{
 const h=harness(true);await h.events.get('DOMContentLoaded')();
 const press=async key=>{const tab=h.tabs.find(x=>x.dataset.settingsView===key);await h.events.get('click')({target:{closest:s=>s==='[data-settings-view]'?tab:null}});return tab;};
 for(const [key,match] of [['branding','settingsBrandForm'],['indicators','settingsIndicatorKey'],['lists','settingsListKey']]){
  const selected=await press(key);
  assert.equal(selected.classes.has('active'),true);assert.equal(selected.classes.has('soft'),false);
  assert.equal(selected.attrs['aria-pressed'],'true');
  for(const other of h.tabs.filter(x=>x!==selected)){assert.equal(other.attrs['aria-pressed'],'false');assert.equal(other.classes.has('soft'),true);}
  assert.match(h.ids.get('applicationSettingsContent').html,new RegExp(match));
 }
});
test('la consulta no se mueve a la ventana administrativa; administración puede cargar Excel',async()=>{
 const operator=harness(false);await operator.events.get('DOMContentLoaded')();operator.ids.get('profEditCatalog').onclick();
 assert.equal(operator.ids.get('qxProfReadPanel').hidden,false);
 assert.equal(operator.ids.get('qxProfilaxisDialog').open,false);
 assert.equal(operator.ids.get('qxProfilaxisDialog').children.includes(operator.ids.get('qxProfReadPanel')),false);
 assert.equal(operator.calls.includes('/api/prophylaxis-rules'),false);
 const h=harness(true);await h.events.get('DOMContentLoaded')();h.ids.get('profEditCatalog').onclick();await new Promise(r=>setImmediate(r));
 assert.ok(h.ids.get('qxProfTemplate'));h.ids.get('qxProfImport').onclick();
 const choose=h.ids.get('qxProfUpload');choose.files=[{name:'ficticio.xlsx',size:100,arrayBuffer:async()=>new ArrayBuffer(8)}];
 await choose.onchange();assert.equal(h.ids.get('qxProfCommit').disabled,false);
 h.ids.get('fake-reason').value='Carga ficticia de prueba';
 await h.ids.get('qxProfCommit').onclick();
 assert.match(h.ids.get('qxProfState').textContent,/1 reglas guardadas, pendientes de revisión/);
});
