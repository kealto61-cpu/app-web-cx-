(() => {
 "use strict";
 const $=id=>document.getElementById(id);
 const names={MATERIALES:'Materiales',INSUMOS:'Insumos',MEDICAMENTOS:'Medicamentos',COMPRAS:'Compras',CENTRAL:'Equipos de esterilización'};
 const queues={COMPRAS:['MATERIALES','INSUMOS','MEDICAMENTOS','COMPRAS'],FARMACIA:['MATERIALES','INSUMOS','MEDICAMENTOS'],CENTRAL_ESTERILIZACION:['CENTRAL']};
 const events={ENVIADA:'Enviada',REMITIDA:'Remitida a Compras',REPROGRAMADA:'Reprogramación',CANCELADA:'Cancelación',SIN_FECHA:'Retirada de la agenda'};
 const states={NUEVA:'Nueva',EN_GESTION:'Recibida',GESTIONADA:'Gestionado',ATENDIDA:'Gestionado'};
 let request,session=null,display='MATERIALES',page=0,viewRead=0,timer=null,latest=null,context=null,polling=null;
 const guard=s=>s&&s===session;
 const make=(type,value,cls)=>{const e=document.createElement(type);if(value!==undefined)e.textContent=value??'';if(cls)e.className=cls;return e};
 const label=(value)=>value!=null&&value!==''?String(value):'—';
 const time=value=>value?new Intl.DateTimeFormat('es-CO',{year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23',timeZone:'America/Bogota'}).format(new Date(value)):'';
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
   if(changed&&data.unread){$('qxPharmacyNotify').textContent='Hay nuevas solicitudes o cambios en tus bandejas.';beep();if(display!=='PROGRAM'&&page===0)void load()}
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
   const li=make('li');li.append(make('strong',item.description));if(item.quantity)li.append(' · '+item.quantity+' '+item.unit);
   if(item.specification)li.append(make('small',item.specification));
   list.append(li);
  }
  return list;
 }
 const dateLabel=value=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):value;
 const referralArea=key=>key==='CENTRAL'?'Central de Esterilización':key?'Farmacia':'';
 const closureLines=row=>[
  row.referralCategory?'Remisión de '+referralArea(row.referralCategory)+(row.referredFrom?' · Solicitud #'+row.referredFrom:''):'',
  row.referralNote?'Observación de la remisión: '+row.referralNote:'',
  row.closureNote?'Observación: '+row.closureNote:'',
  row.arrivalDate?'Fecha de llegada: '+dateLabel(row.arrivalDate):'',
  row.closureSupplier?'Casa comercial: '+row.closureSupplier:''
 ].filter(Boolean);
 const schedule=(d,h,r)=>[d,h,r].filter(Boolean).join(' · ')||'Sin fecha';
 function scheduleLines(row){
  const current=schedule(row.day,row.hour,row.room),before=schedule(row.fromDay,row.fromHour,row.fromRoom);
  if(row.eventType==='CANCELADA')return ['Procedimiento cancelado','Horario anterior: '+(row.fromDay?before:current)];
  if(row.eventType==='SIN_FECHA')return ['Retirada de la agenda','Horario anterior: '+before];
  if(row.eventType==='REPROGRAMADA')return ['Anterior: '+before,'Nuevo: '+current];
  return [current];
 }
 let supportDialog;
 async function openSupports(id,button){
  const token=session,site=window.QxSites?.siteId()||'';
  if(!token||button.disabled||supportDialog?.open)return;button.disabled=true;
  try{
   const {row}=await request('/api/pharmacy/document?'+new URLSearchParams({id}));
   if(!guard(token)||site!==(window.QxSites?.siteId()||''))return;
   const d=make('dialog');supportDialog=d;d.className='qxoc-dialog qxoc-surface';d.setAttribute('aria-label','Soportes de la solicitud');
   const ul=make('ul');
   for(const x of row.supports||[]){
    const li=make('li'),a=make('a',x.name),url='/api/pharmacy/support?'+new URLSearchParams({request:id,id:x.id});
    a.href=window.QxSites?.requestUrl(url)||url;a.download='';li.append(a);ul.append(li);
   }
   const done=make('button','Cerrar','btn soft');done.type='button';done.onclick=()=>d.close();
   d.append(make('h2','Soportes de la solicitud'),ul.children.length?ul:make('p','Sin soportes para este destino.'),done);
   d.addEventListener('close',()=>{d.remove();if(supportDialog===d)supportDialog=null;});document.body.append(d);d.showModal();
  }catch(e){if(guard(token))$('qxPharmacyStatus').textContent=e.message;}
  finally{button.disabled=false;}
 }
 async function printDocument(id,button){
  const token=session;if(!token||button.disabled)return;button.disabled=true;
  try{
   const {row}=await request('/api/pharmacy/document?'+new URLSearchParams({id}));if(!guard(token)||!row)return;
   const title=({REMITIDA:'Remisión a Compras',REPROGRAMADA:'Aviso de reprogramación',CANCELADA:'Aviso de cancelación',SIN_FECHA:'Aviso de retiro'})[row.eventType]||'Solicitud de '+(names[row.category]||'requerimientos').toLowerCase();
   const confirmations=[row.sentSignature?{...row.sentSignature,label:row.eventType==='REMITIDA'?'Remitido por':'Enviado por',signedAt:row.createdAt,at:time(row.createdAt)}:null,row.receiptSignature?{...row.receiptSignature,label:'Recibido por',signedAt:row.receivedAt,at:time(row.receivedAt)}:null].filter(Boolean);
   const notes=closureLines(row);
   if(!row.sentSignature)notes.push(row.requestedBy==='Sistema'?'Aviso automático del sistema.':'El envío no tiene una firma registrada.');
   if(!row.receiptSignature)notes.push('Recibido: sin firma registrada.');
   if(row.category!=='CENTRAL'&&window.QxProgramMaterials?.approvedSupply){
    const settings=await request('/api/pharmacy/document-format');if(!guard(token))return;
    const form=window.QxProgramMaterials.approvedSupply({id:row.caseId,number:row.id,submittedAt:time(row.createdAt),caseRow:{qno:row.room,fecha:row.day,hora:row.hour,procedimiento:row.procedure},destination:names[row.category],author:row.sentSignature?.name||row.requestedBy,gestion:title,items:row.items||[]},settings.format||{});
    await window.QxProgramPrint.printReport({...form,signatures:confirmations,notes:[...scheduleLines(row),...notes]});return;
   }
   await window.QxProgramPrint.printReport({title,institution:$('programInstitutionName')?.textContent||'',color:window.QxProgramChrome?.brand?.().accent||'#17615E',paper:'letter',orientation:'portrait',meta:'Solicitud #'+row.id,date:time(row.createdAt),confidential:true,
    intro:[...(row.batchId?['Lote: '+row.batchId]:[]),'Caso: '+label(row.caseId),'Procedimiento: '+label(row.procedure),'Bandeja: '+label(names[row.category]),...scheduleLines(row)],
    head:['Tipo','Requerimiento','Cantidad'],sections:[{name:'Requerimientos asociados',rows:(row.items||[]).map(i=>[i.type,i.description,i.type==='Equipo'?'':i.quantity])}],
    emptyMessage:'No hay líneas de requerimientos.',notes,signatures:confirmations});
  }catch(error){if(guard(token))$('qxPharmacyStatus').textContent=error.message}
  finally{button.disabled=false}
 }
 let closeDialog;
 function closeManagement(row,trigger){
  if(closeDialog?.open)return;
  const token=session;
  const dialog=closeDialog=make('dialog',undefined,'panel');
  dialog.setAttribute('aria-labelledby','qxLogisticsClosureTitle');
  dialog.style.cssText='width:min(460px,calc(100% - 32px));border:1px solid var(--line);border-radius:12px;max-height:90vh;overflow:auto';
  const form=make('form'),title=make('h3','Gestionar solicitud #'+row.id);title.id='qxLogisticsClosureTitle';
  const itemField=(text,tag='input')=>{const label=make('label',text,'field'),field=make(tag);label.append(field);form.append(label);return field;};
  form.append(title);
  const instrumental=(row.items||[]).some(item=>item.type==='Instrumental')&&!['CANCELADA','SIN_FECHA'].includes(row.eventType);
  const supplier=instrumental?itemField('Casa comercial del instrumental'):null;
  if(supplier){supplier.maxLength=300;supplier.value=row.instrumentSupplier||'';}
  const arrival=itemField('Fecha de llegada');arrival.type='date';
  const observation=itemField('Observación','textarea');observation.maxLength=1200;observation.rows=3;
  const status=make('p');status.setAttribute('role','status');status.setAttribute('aria-live','polite');
  const actions=make('div',undefined,'actions'),confirm=make('button','Marcar como gestionado','btn'),cancel=make('button','Volver','btn soft');
  confirm.type='submit';cancel.type='button';cancel.onclick=()=>dialog.close();
  actions.append(confirm,cancel);form.append(status,actions);dialog.append(form);document.body.append(dialog);
  dialog.onclose=()=>{dialog.remove();if(closeDialog===dialog)closeDialog=null;if(trigger.isConnected)trigger.focus();};
  dialog.addEventListener('cancel',event=>{if(confirm.disabled)event.preventDefault();});
  form.onsubmit=async event=>{
   event.preventDefault();if(!guard(token)||confirm.disabled)return;
   confirm.disabled=cancel.disabled=true;status.textContent='Guardando…';
   try{
    const value=supplier?.value.trim()||'';
    await request('/api/pharmacy/status',{method:'POST',body:JSON.stringify({id:row.id,previous:row.status,observation:observation.value,arrivalDate:arrival.value,...(value&&value!==row.instrumentSupplier?{supplier:value}:{})})});
    if(guard(token)){dialog.close();await load();void poll();}
   }catch(error){if(guard(token))status.textContent=error.message;}
   finally{confirm.disabled=cancel.disabled=false;}
  };
  dialog.showModal();
 }
 async function setStatus(row,button){
  if(row.canManage){closeManagement(row,button);return;}
  const token=session;if(!token||button.disabled)return;button.disabled=true;
  try{
   await request('/api/pharmacy/status',{method:'POST',body:JSON.stringify({id:row.id,previous:row.status})});
   if(guard(token)){await load();void poll();}
  }catch(error){if(guard(token))$('qxPharmacyStatus').textContent=error.message}
  finally{button.disabled=false}
 }
 function referToPurchases(row,trigger){
  if(closeDialog?.open)return;
  const token=session,dialog=closeDialog=make('dialog',undefined,'panel'),form=make('form');
  dialog.style.cssText='width:min(460px,calc(100% - 32px));border:1px solid var(--line);border-radius:12px';
  const title=make('h3','Remitir a Compras · #'+row.id);title.id='qxReferralTitle';dialog.setAttribute('aria-labelledby',title.id);
  const label=make('label','Observación (opcional)','field'),note=make('textarea');note.rows=3;note.maxLength=1200;label.append(note);
  const message=make('p');message.setAttribute('role','status');
  const send=make('button','Firmar y remitir','btn'),cancel=make('button','Cancelar','btn soft');send.type='submit';cancel.type='button';
  const actions=make('div',undefined,'actions');actions.append(cancel,send);
  form.append(title,label,message,actions);dialog.append(form);document.body.append(dialog);
  cancel.onclick=()=>dialog.close();
  dialog.onclose=()=>{dialog.remove();if(closeDialog===dialog)closeDialog=null;if(trigger.isConnected)trigger.focus();};
  dialog.addEventListener('cancel',event=>{if(send.disabled)event.preventDefault();});
  form.onsubmit=async event=>{
   event.preventDefault();if(!guard(token)||send.disabled)return;send.disabled=cancel.disabled=true;message.textContent='Remitiendo…';
   try{
    const result=await request('/api/pharmacy/refer',{method:'POST',body:JSON.stringify({id:row.id,note:note.value})});
    if(guard(token)){
     dialog.close();await load();void poll();
     if(guard(token))$('qxPharmacyNotify').textContent=result.sent?'Solicitud remitida a Compras.':'La solicitud ya se había remitido a Compras.';
    }
   }catch(error){if(guard(token))message.textContent=error.message;}
   finally{send.disabled=cancel.disabled=false;}
  };
  dialog.showModal();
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
    const record=make('div','#'+row.id);record.append(make('small',events[row.eventType]||'Enviada'),make('small',time(row.createdAt)),make('small',row.requestedBy));if(row.batchId)record.append(make('small','Lote: '+row.batchId.slice(0,8)));
    const surgery=make('div',row.caseId);surgery.append(...scheduleLines(row).map(x=>make('small',x)),make('small',row.procedure));
    const statusEl=make('div',row.superseded?'Sustituida':states[row.status]||row.status);if(row.received)statusEl.append(make('small','Recibido firmado'));if(row.referred)statusEl.append(make('small','Remitida a Compras'));statusEl.append(...closureLines(row).map(x=>make('small',x)));
    const documents=make('details',undefined,'vr-documents');
    documents.append(make('summary','Documentos'));
    const action=make('div',undefined,'actions'),print=make('button','Ver / imprimir','btn soft');print.type='button';print.onclick=()=>printDocument(row.id,print);documents.append(print);const supports=make('button','Soportes','btn soft');supports.type='button';supports.onclick=()=>openSupports(row.id,supports);documents.append(supports);
    if(!row.superseded&&(row.canReceive||row.canManage)){const accept=make('button',row.status==='NUEVA'?'Marcar recibido':'Marcar como gestionado','btn soft');accept.type='button';accept.onclick=()=>setStatus(row,accept);action.append(accept);}
    if(row.canRefer){const refer=make('button','Remitir a Compras','btn soft');refer.type='button';refer.onclick=()=>referToPurchases(row,refer);action.append(refer);}
    action.append(documents);
    return [record,surgery,items(row),statusEl,action];
   })));
   $('qxPharmacyPager').hidden=page===0&&!r.more;$('qxPharmacyPrev').disabled=page===0;$('qxPharmacyNext').disabled=!r.more;
  }catch(error){
   if(current()){content.replaceChildren();status.textContent=error.message}
  }
 }
 function select(next){
  display=next;page=0;$('qxPharmacyContent').replaceChildren();
  $('qxQueueSelect').value=next;
  $('qxPharmacyFilterWrap').hidden=next==='PROGRAM';void load();
 }
 function clear(){
  if(supportDialog?.open)supportDialog.close();
  if(closeDialog?.open)closeDialog.close();
  $('qxQueueSelect')?.replaceChildren();
  session=null;polling=null;latest=null;viewRead++;page=0;display='MATERIALES';clearInterval(timer);timer=null;
  if(context){Promise.resolve(context.close()).catch(()=>{});context=null}
  $('qxPharmacySound').textContent='Activar sonido';$('qxPharmacySound').setAttribute('aria-pressed','false');$('qxPharmacyNotify').textContent='';
  $('qxPharmacyContent').replaceChildren();$('qxPharmacyStatus').textContent='';$('qxPharmacyFilter').value='';updateBadge(0);
 }
 function enter(token){
  const allowed=queues[token?.role];if(!allowed){clear();return;}
  if(session!==token){clear();session=token;$('qxPharmacyTitle').textContent=token.role==='CENTRAL_ESTERILIZACION'?'Central de Esterilización':token.role==='COMPRAS'?'Compras':'Farmacia';const selector=$('qxQueueSelect');
   selector.replaceChildren();
   for(const [key,name] of [...Object.entries(names),['PROGRAM','Programa publicado']]){
    if(key!=='PROGRAM'&&!allowed.includes(key))continue;
    const option=make('option',name);option.value=key;selector.append(option);
   }
   select(token.role==='CENTRAL_ESTERILIZACION'?'PROGRAM':allowed[0]);timer=setInterval(poll,8000);void poll();}
  else void load();
 }
 function mount(options){
  request=options.api;
  const tabs=$('qxPharmacyTabs');
  const field=make('label','Bandeja'),selector=make('select');
  selector.id='qxQueueSelect';
  selector.onchange=()=>{
   const key=selector.value,allowed=queues[session?.role];
   if(allowed&&(key==='PROGRAM'||allowed.includes(key)))select(key);
  };
  field.append(selector);tabs.replaceChildren(field);
  tabs.setAttribute('aria-label','Bandeja de solicitudes');
  $('qxPharmacySignature').onclick=()=>window.QxLogisticsSignature.open();
  $('qxPharmacySound').onclick=sound;$('qxPharmacyRefresh').onclick=()=>{void load();void poll()};
  $('qxPharmacyFilter').onchange=()=>{page=0;void load()};
  $('qxPharmacyPrev').onclick=()=>{page=Math.max(0,page-1);void load()};
  $('qxPharmacyNext').onclick=()=>{page++;void load()};
 }
 window.QxPharmacy={mount,enter,clear};
})();
