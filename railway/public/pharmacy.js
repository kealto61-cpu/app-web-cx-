(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const names={MATERIALES:'Materiales',INSUMOS:'Insumos',MEDICAMENTOS:'Medicamentos',COMPRAS:'Compras'};
 const states={NUEVA:'Nueva',EN_GESTION:'En gestión',ATENDIDA:'Atendida'};
 let request,session=null,display='MATERIALES',page=0,viewRead=0,timer=null,latest=null,context=null,polling=null;
 const guard=s=>s&&s===session;
 const make=(type,value,cls)=>{const e=document.createElement(type);if(value!==undefined)e.textContent=value??'';if(cls)e.className=cls;return e};
 const label=(value)=>value!=null&&value!==''?String(value):'—';
 const time=value=>value?new Intl.DateTimeFormat('es-CO',{dateStyle:'short',timeStyle:'short',timeZone:'America/Bogota'}).format(new Date(value)):'';
 const updateBadge=n=>{const badge=$('qxPharmacyBadge');badge.hidden=!n;badge.textContent=n>99?'99+':String(n||'');};
 function beep(){
  if(context?.state!=='running')return;
  const start=context.currentTime;
  [620,825].forEach((f,i)=>{
   const tone=context.createOscillator(),v=context.createGain(),at=start+i*.17;
   tone.frequency.value=f;tone.connect(v);v.connect(context.destination);
   v.gain.setValueAtTime(.001,at);v.gain.exponentialRampToValueAtTime(.16,at+.025);v.gain.exponentialRampToValueAtTime(.001,at+.15);tone.start(at);tone.stop(at+.16);
  });
 }
 async function sound(){
  if(!session)return;
  const token=session,button=$('qxPharmacySound');
  if(context?.state==='running'){try{await context.suspend()}catch{}if(guard(token)){button.textContent='Activar sonido';button.setAttribute('aria-pressed','false')}return;}
  try{
   const Audio=window.AudioContext||window.webkitAudioContext;
   if(!Audio)throw Error();
   context||=new Audio();await context.resume();
   if(!guard(token))return;
   button.textContent='Silenciar';button.setAttribute('aria-pressed','true');beep();
  }catch{if(guard(token))$('qxPharmacyNotify').textContent='El navegador no permitió activar el sonido.'}
 }
 async function poll(){
  const token=session;if(!token||polling===token)return;polling=token;
  try{
   const data=await request('/api/pharmacy/notifications');
   if(!guard(token))return;
   const changed=latest!==null&&latest!==data.latest;
   latest=data.latest;updateBadge(data.unread);
   if(changed&&data.unread){$('qxPharmacyNotify').textContent='Llegaron solicitudes nuevas a Farmacia.';beep();if(display!=='PROGRAM'&&page===0)void load()}
  }catch{}finally{if(polling===token)polling=null}
 }
 function table(head,rows){
  const table=make('table'),thead=make('thead'),tr=make('tr'),body=make('tbody');
  for(const x of head){const th=make('th',x);th.scope='col';tr.append(th)}
  thead.append(tr);
  for(const values of rows){const line=make('tr');for(const value of values){const td=make('td');td.append(value instanceof Node?value:document.createTextNode(label(value)));line.append(td)}body.append(line)}
  table.append(thead,body);return table;
 }
 function items(row){
  const list=make('ul',undefined,'qx-pharmacy-items');
  for(const item of row.items||[]){
   const li=make('li');li.append(make('strong',item.description),' · '+item.quantity+' '+item.unit);
   if(item.specification)li.append(make('small',item.specification));
   list.append(li);
  }
  return list;
 }
 async function setStatus(row,button){
  const token=session;if(!token||button.disabled)return;button.disabled=true;
  try{
   await request('/api/pharmacy/status',{method:'POST',body:JSON.stringify({id:row.id,previous:row.status})});
   if(guard(token)){await load();void poll();}
  }catch(error){if(guard(token))$('qxPharmacyStatus').textContent=error.message}
  finally{button.disabled=false}
 }
 async function load(){
  if(!session)return;
  const token=session,id=++viewRead, selected=display, status=$('qxPharmacyStatus'),content=$('qxPharmacyContent'),day=$('date').value;
  const current=()=>guard(token)&&viewRead===id;
  status.textContent='Cargando…';$('qxPharmacyPager').hidden=true;
  try{
   if(selected==='PROGRAM'){
    const r=await request('/api/pharmacy/program?'+new URLSearchParams({day}));if(!current())return;
    content.replaceChildren();
    if(!r.revision){status.textContent='No hay programa publicado para esta fecha.';return;}
    status.textContent='Programa publicado · Rev. '+r.revision+(r.issuedAt?' · '+time(r.issuedAt):'');
    if(r.rows.length)content.append(table(['Hora','Quirófano','Referencia','Procedimiento','Especialista','Instrumental y equipos'],r.rows.map(x=>[x.hour,x.room,x.caseId,x.procedure,x.specialist,[x.instrumental,x.supplier,x.equipment].filter(Boolean).join(' · ')])));
    else content.textContent='No hay casos activos en esta revisión.';
    return;
   }
   const r=await request('/api/pharmacy/inbox?'+new URLSearchParams({category:selected,status:$('qxPharmacyFilter').value,page:String(page)}));if(!current())return;
   content.replaceChildren();status.textContent=r.rows.length?'':'No hay solicitudes en esta bandeja.';
   if(r.rows.length)content.append(table(['Solicitud','Caso y cirugía actual','Requerimientos','Estado','Gestión'],r.rows.map(row=>{
    const record=make('div','#'+row.id);record.append(make('small',time(row.createdAt)),make('small',row.requestedBy));
    const surgery=make('div',row.caseId);surgery.append(make('small',[row.day,row.hour,row.room].filter(Boolean).join(' · ')||'Sin fecha actual'),make('small',row.procedure),make('small',row.caseStatus));
    const statusEl=make('div',states[row.status]||row.status);if(row.handledBy)statusEl.append(make('small',row.handledBy+' · '+time(row.handledAt)));
    let action='—';
    if(row.status!=='ATENDIDA'){action=make('button',row.status==='NUEVA'?'Tomar en gestión':'Marcar atendida','btn soft');action.type='button';action.onclick=()=>setStatus(row,action);}
    return [record,surgery,items(row),statusEl,action];
   })));
   $('qxPharmacyPager').hidden=page===0&&!r.more;$('qxPharmacyPrev').disabled=page===0;$('qxPharmacyNext').disabled=!r.more;
  }catch(error){
   if(current()){content.replaceChildren();status.textContent=error.message}
  }
 }
 function select(next){
  display=next;page=0;$('qxPharmacyContent').replaceChildren();
  for(const button of $('qxPharmacyTabs').querySelectorAll('button'))button.setAttribute('aria-pressed',String(button.dataset.queue===next));
  $('qxPharmacyFilterWrap').hidden=next==='PROGRAM';void load();
 }
 function clear(){
  session=null;polling=null;latest=null;viewRead++;page=0;display='MATERIALES';clearInterval(timer);timer=null;
  if(context){Promise.resolve(context.close()).catch(()=>{});context=null}
  $('qxPharmacySound').textContent='Activar sonido';$('qxPharmacySound').setAttribute('aria-pressed','false');$('qxPharmacyNotify').textContent='';
  $('qxPharmacyContent').replaceChildren();$('qxPharmacyStatus').textContent='';$('qxPharmacyFilter').value='';updateBadge(0);
 }
 function enter(token){
  if(token?.role!=='COMPRAS'){clear();return;}
  if(session!==token){clear();session=token;select('MATERIALES');timer=setInterval(poll,8000);void poll();}
  else void load();
 }
 function mount(options){
  request=options.api;
  const tabs=$('qxPharmacyTabs');
  for(const [key,name] of [...Object.entries(names),['PROGRAM','Programa publicado']]){
   const button=make('button',name,'btn soft');button.type='button';button.dataset.queue=key;button.setAttribute('aria-pressed','false');button.onclick=()=>select(key);tabs.append(button);
  }
  $('qxPharmacySound').onclick=sound;$('qxPharmacyRefresh').onclick=()=>{void load();void poll()};
  $('qxPharmacyFilter').onchange=()=>{page=0;void load()};
  $('qxPharmacyPrev').onclick=()=>{page=Math.max(0,page-1);void load()};
  $('qxPharmacyNext').onclick=()=>{page++;void load()};
 }
 window.QxPharmacy={mount,enter,clear};
})();
