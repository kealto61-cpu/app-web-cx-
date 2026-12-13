const {test}=require('node:test');
const assert=require('node:assert/strict');
const vm=require('node:vm');
const fs=require('node:fs');
const path=require('node:path');
const asset=fs.readFileSync(path.join(__dirname,'../public/specialist-availability.js'),'utf8');
class Element {
 constructor(doc){this.doc=doc;this.hidden=false;this.open=false;this.value='';this.style={};this.children=[];this.fields=new Map();this.classList={contains:()=>false};this._text='';}
 set id(value){this.doc.elements.set(value,this);}
 replaceChildren(...nodes){this.children=nodes;this.value=nodes[0]?.value||'';}
 set textContent(x){this._text=x;}
 get textContent(){return this._text;}
 append(...children){this.children.push(...children);}
 after(...children){this.append(...children);}
 before(...children){this.append(...children);}
 setAttribute(){}
 addEventListener(type,fn){this.fields.set(type,fn);}
 closest(sel){if(sel==='table')return {tHead:{rows:[{deleteCell(){}}]}};return this.parent;}
 querySelector(sel){return sel==='label'?this.label:null;}
 getClientRects(){return [null];}
 showModal(){this.open=true;}
 close(){this.open=false;this.onclose?.();}
}
function fixture(){
 const doc={elements:new Map(),getElementById(id){return this.elements.get(id)||null;},createElement(){return new Element(this);},querySelectorAll(){return[];},addEventListener(){}};
 const ids='view-especialistas view-programacion programGrid qxSpecAvailable qxSpecClearSelection qxSpecSendSelection qxSpecSelectionCount qxSpecStatus qxSpecMine qxSpecOffers qxSpecInbox qxSpecManageGrid qxSpecManageDay qxSpecManageCalendarPane qxSpecManageListPane qxSpecManageListTitle qxSpecManageRefresh qxSpecManageOpen qxSpecManage qxSpecBid qxSpecSendBid qxSpecBidStart qxSpecBidEnd qxSpecBidForm qxSpecOfferForm qxSpecOfferDate qxSpecOfferRoom qxSpecMonth qxSpecDay qxSpecPatientsMonth qxSpecRequestsPane qxSpecProgramPane qxSpecPatientsPane qxSpecManageMonth qxSpecManageStatus programMonth date userModal uRole uJob uUsername uPin uForceChange';
 for(const id of ids.split(' ')){const e=doc.createElement();e.id=id;e.parent=doc.createElement();e.parent.label=doc.createElement();}
 for(const [key,value] of [['uJob','Cargo o especialidad'],['uPin','PIN inicial']])doc.getElementById(key).parent.label.textContent=value;
 for(const id of ['qxSpecAssigned','qxSpecProgramRows']){const e=doc.createElement();e.id=id;}
 doc.getElementById('programMonth').value='2027-01';
 assert.equal(doc.getElementById('uService'),null); // Current account form has no Servicio control.
 const window={prompt:()=>{throw Error('Aprobar una cancelación no puede pedir motivo.');},confirm:()=>true};
 const calls=[],esc=x=>String(x).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;');
 const r=(id,status,date,cancelStatus='')=>({id,date,status,cancelStatus,eligibleRooms:['QNO 1'],specialist:id,specialty:'Cirugía',start:'08:00',end:'10:00',room:'QNO 1'});
 const january=[r('Histórico','APROBADA','2027-01-10')];
 const february=[r('Solicitud nueva','PENDIENTE','2027-02-10'),r('Cancelación activa','APROBADA','2027-02-11','PENDIENTE'),r('Atendido','APROBADA','2027-02-12'),r('Otro pendiente','PENDIENTE','2027-02-13')];
 const march=[r('Solicitud marzo','PENDIENTE','2027-03-09')];
 const api=async(url,options)=>{
  calls.push({url,options});
  if(url.endsWith('/notifications'))return {pending:[{month:'2027-02',total:2},{month:'2027-03',total:1}],total:3};
  if(options?.method==='POST')return {ok:true,created:2};
  const month=new URL(url,'https://qx.test').searchParams.get('month');
  if(url.includes('/availability')&&url.includes('2030-01'))return {slots:[
   {date:'2030-01-12',start:'07:00',end:'10:00'},{date:'2030-01-14',start:'14:00',end:'17:00'}
  ],unavailable:[{date:'2030-01-12',start:'10:00',end:'12:00'}],today:'2030-01-01',requests:[]};
  return {slots:[],requests:month==='2027-02'?february:month==='2027-03'?march:january,today:'2027-01-01',rooms:['QNO 1']};
 };
 const context=vm.createContext({document:doc,window,MutationObserver:class{observe(){}},Option:class{constructor(text,value){this.text=text;this.value=value;}},setTimeout,clearTimeout,URL});
 vm.runInContext(asset,context);
 let gridRefreshes=0;
 window.QxSpecialistAvailability.mount({api,esc,alert(){},refreshGrid(){gridRefreshes++;}});
 return {calls,doc,window,byId:id=>doc.getElementById(id),get refreshes(){return gridRefreshes;}};
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('Malla notifications open from the current form, choose pending month, filter, and decide cancellation',async()=>{
 const f=fixture(),$=f.byId,open=$('qxSpecManageOpen');
 assert.equal(typeof open.onclick,'function');
 const opening=open.onclick();assert.equal($('qxSpecManage').open,true);
 await opening;await tick();
 assert.equal($('qxSpecManageMonth').value,'2027-02');
 assert.match($('qxSpecInbox').innerHTML,/Cancelación activa.*Aprobar cancelación/);
 assert.doesNotMatch($('qxSpecInbox').innerHTML,/Solicitud nueva|Otro pendiente/);
 assert.match($('qxSpecManageGrid').innerHTML,/data-manage-day="2027-02-10".*aria-pressed="true".*data-manage-day="2027-02-13"/);
 assert.match($('qxSpecManageDay').innerHTML,/Solicitud nueva.*Aprobar turno/);
 $('qxSpecManageGrid').onclick({target:{closest:()=>({dataset:{manageDay:'2027-02-13'}})}});
 assert.match($('qxSpecManageDay').innerHTML,/Otro pendiente.*Aprobar turno/);
 assert.doesNotMatch($('qxSpecManageDay').innerHTML,/Solicitud nueva/);
 assert.doesNotMatch($('qxSpecInbox').innerHTML,/Atendido/);
 $('qxSpecInboxFilter').value='cancellation';$('qxSpecInboxFilter').onchange();
 assert.match($('qxSpecInbox').innerHTML,/Cancelación activa/);
 assert.doesNotMatch($('qxSpecInbox').innerHTML,/Solicitud nueva/);
 const button={disabled:false,dataset:{decision:'approve',id:'demo-cancel',kind:'cancel-decision'},closest:()=>({querySelector:()=>null})};
 $('qxSpecInbox').onclick({target:{closest:()=>button}});await tick();
 assert.deepEqual(f.calls.filter(x=>x.options?.method==='POST').map(x=>[x.url,JSON.parse(x.options.body)]),[
  ['/api/specialists/cancel-decision',{id:'demo-cancel',action:'approve',room:null,reason:''}]
 ].map(([route,data])=>{delete data.room;return [route,data];}));
 assert.equal(f.refreshes,1);
 $('qxSpecPendingMonths').value='2027-03';$('qxSpecPendingMonths').onchange();await tick();
 $('qxSpecInboxFilter').value='request';$('qxSpecInboxFilter').onchange();
 assert.equal($('qxSpecManageListPane').hidden,true);
 assert.match($('qxSpecManageDay').innerHTML,/Solicitud marzo/);
 const next={disabled:false,dataset:{decision:'approve',id:'Solicitud marzo',kind:'decision'},closest:()=>({querySelector:()=>({value:'QNO 1'})})};
 $('qxSpecManageDay').onclick({target:{closest:()=>next}});await tick();
 const sent=f.calls.filter(x=>x.options?.method==='POST').at(-1);
 assert.equal(sent.url,'/api/specialists/decision');assert.deepEqual(JSON.parse(sent.options.body),{id:'Solicitud marzo',action:'approve',room:'QNO 1',reason:''});
 $('qxSpecManage').close();assert.equal($('qxSpecManage').open,false);
});

test('malla del especialista marca gris el tramo no disponible y envía dos horarios en una sola solicitud',async()=>{
 const f=fixture(),$=f.byId;
 f.window.QxSpecialistAvailability.enter();
 $('qxSpecMonth').value='2030-01';$('qxSpecMonth').onchange();await tick();
 const calendar=$('qxSpecAvailable').children[0];
 assert.match(calendar.children.map(x=>x.innerHTML).join(' '),/qx-spec-unavailable">10:00–12:00/);
 for(const i of ['0','1'])$('qxSpecAvailable').onclick({target:{closest:()=>({dataset:{bid:i}})}});
 assert.equal($('qxSpecSelectionCount').textContent,'2 cupos seleccionados');
 $('qxSpecSendSelection').onclick();await tick();
 assert.deepEqual(f.calls.filter(x=>x.options?.method==='POST').map(x=>JSON.parse(x.options.body)),[{selections:[
  {date:'2030-01-12',start:'07:00',end:'10:00'},{date:'2030-01-14',start:'14:00',end:'17:00'}
 ]}]);
});
