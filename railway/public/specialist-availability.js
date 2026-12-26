(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const endpoint='/api/specialists/';
 let h,serial=0,sendSerial=0,section=null,slots=[],busy=false,badgeSequence=0,managedResult=null,calendar=null;
 let panel="requests",detailSerial=0,standaloneOpened=false,accessEpoch=0;
 const selected=new Map(),slotKey=r=>[r.date,r.start,r.end].join("|");
 const setText=(id,value)=>{$(id).textContent=value};
 const todayNow=()=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
 };
 const monthNow=()=>todayNow().slice(0,7);
 const isMonth=value=>/^\d{4}-(0[1-9]|1[0-2])$/.test(value||'');
 const pageQuery=()=>new URLSearchParams(window.location?.search||'');
 const detached=()=>pageQuery().get('specialistInbox')==='1';
 function openInboxWindow(){
  if(!window.location?.href)return manage();
  const target=new URL(window.location.href);
  target.searchParams.set('view','programacion');
  target.searchParams.set('specialistInbox','1');
  const month=$('programMonth').value;
  if(isMonth(month))target.searchParams.set('inboxMonth',month);else target.searchParams.delete('inboxMonth');
  const site=window.QxSites?.siteId?.();if(site)target.searchParams.set('site',site);
  window.open(target.toString(),'_blank','noopener,noreferrer');
 }
 function closeDetached(){
  if(!detached()||section!=='manage')return;
  const original=new URL(window.location.href);
  original.searchParams.delete('specialistInbox');original.searchParams.delete('inboxMonth');
  window.close();window.location.replace(original.toString());
 }
 const pill=(v)=>'<span class="qx-specialist-pill" data-approval="'+h.esc(v)+'">'+h.esc(v)+'</span>';
 const date=(v)=>new Date(v+'T12:00:00Z').toLocaleDateString('es-CO',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const period=r=>h.esc(r.start)+'–'+h.esc(r.end);
 const empty=(n,text)=>'<tr><td colspan="'+n+'">'+text+'</td></tr>';
 const safe=(r,k)=>h.esc(r[k]??'');
 const cancellation=r=>r.cancelStatus?'<small>'+h.esc(r.cancelStatus==='DEVUELTA'?'Horas devueltas por Programación':'Cancelación '+r.cancelStatus.toLowerCase())+'</small>':'';
 function showNotificationCount(total=0){
  const btn=$('qxSpecManageOpen');if(!btn)return;
  const count=Number(total);
  const pending=Number.isSafeInteger(count)&&count>0;
  if(pending)btn.dataset.pendingCount=count>99?'99+':String(count);
  else delete btn.dataset.pendingCount;
  btn.title='Notificaciones de turnos'+(pending?' · '+count+(count===1?' pendiente':' pendientes'):'');
  btn.setAttribute('aria-label',btn.title);
 }
 async function notifications({jump=false}={}){
  const btn=$('qxSpecManageOpen'),id=++badgeSequence;
  if(!btn||btn.hidden||(!jump&&!btn.getClientRects().length))return;
  try{
   const r=await h.api(endpoint+'notifications');
   const pending=Array.isArray(r.pending)?r.pending:[];
   // Opening the inbox may overlap a background badge update. Only the explicit
   // opening request may choose the initial month, and never after user input.
   const m=$('qxSpecManageMonth');
   if(jump&&section==='manage'&&$('qxSpecManage').open&&serial===jump.serial&&m.value===jump.month&&pending.length&&!pending.some(x=>x.month===m.value))m.value=pending[0].month;
   if(id!==badgeSequence)return;
   showNotificationCount(r.total);
   const select=$('qxSpecPendingMonths'),selected=select.value;
   select.replaceChildren(new Option('Meses con pendientes',''),...pending.map(x=>new Option(x.month+' ('+x.total+')',x.month)));
   if(pending.some(x=>x.month===selected))select.value=selected;
  }catch(_){}
 }
 async function load(){
  const mode=section;if(!mode)return;
  const key=++serial,month=$(mode==='manage'?'qxSpecManageMonth':'qxSpecMonth').value;
  const status=mode==='manage'?'qxSpecManageStatus':'qxSpecStatus';
  if(!isMonth(month)){setText(status,'Selecciona un mes.');return}
  setText(status,'Cargando…');
  if(mode==='self'){calendar=null;selected.clear();slots=[];$('qxSpecAvailable').textContent='';updateSelection();}
  if(mode==='manage'){managedResult=null;renderInbox();$('qxSpecOffers').textContent='Cargando…';}
  try{
   const suffix='?month='+encodeURIComponent(month);
   const result=await h.api(endpoint+'availability'+suffix);
   if(key!==serial||mode!==section)return;
   if(mode==='manage'){
    if(!Array.isArray(result.rooms))throw Error('Solo Programación puede abrir esta bandeja.');
    const select=$('qxSpecOfferRoom'),saved=select.value;
    select.innerHTML=(result.rooms||[]).map(v=>'<option>'+h.esc(v)+'</option>').join('');
    if((result.rooms||[]).includes(saved))select.value=saved;
    const chosen=$('qxSpecOfferDate');chosen.min=result.today;
    if(!chosen.value||chosen.value.slice(0,7)!==month)chosen.value=month===result.today.slice(0,7)?result.today:month+'-01';
    renderOfferCalendar(month,result.slots||[],result.booked||[],result.today,result.now);
    managedResult=result;renderInbox();
    await notifications();
   }else{
    slots=Array.isArray(result.slots)?result.slots:[];
    calendar={month,today:result.today,unavailable:result.unavailable||[]};renderCalendar();
    $('qxSpecMine').innerHTML=result.requests.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td>'+pill(r.status) +cancellation(r)+(r.reason?'<small>'+safe(r,'reason')+'</small>':'')+(r.cancelResponse?'<small>'+safe(r,'cancelResponse')+'</small>':'')+
      (r.canCancel===true?'<button type="button" class="btn soft sm" data-cancel-request="'+safe(r,'id')+'">Solicitar cancelación</button>':'')+'</td></tr>').join('')||empty(4,'Aún no tienes solicitudes.');
   }
   if(key===serial&&mode===section)setText(status,'');
  }catch(error){if(key===serial&&mode===section){
   setText(status,error.message);
   if(mode==='manage'){$('qxSpecInbox').innerHTML=empty(4,'No se pudieron cargar las solicitudes.');$('qxSpecManageGrid').textContent='No se pudo cargar la malla.';$('qxSpecOffers').innerHTML='';}
  }}
 }
 function updateSelection(){
  setText('qxSpecSelectionCount',selected.size+(selected.size===1?' cupo seleccionado':' cupos seleccionados'));
  for(const id of ['qxSpecSendSelection','qxSpecClearSelection'])$(id).disabled=busy||selected.size===0;
 }
 function renderCalendar(){
  if(!calendar)return;
  const [year,month]=calendar.month.split('-').map(Number),n=new Date(Date.UTC(year,month,0)).getUTCDate();
  const offset=(new Date(Date.UTC(year,month-1,1)).getUTCDay()+6)%7;
  const table=document.createElement('div');table.className='qx-spec-calendar';
  table.innerHTML=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(day=>'<span class="qx-spec-weekday">'+day+'</span>').join('')+'<span class="qx-spec-calendar-spacer"></span>'.repeat(offset);
  for(let d=1;d<=n;d++){
   const ymd=calendar.month+'-'+String(d).padStart(2,'0'),day=document.createElement('section');day.className='qx-spec-day';
   const blocks=slots.map((r,i)=>({...r,i,free:true})).concat(calendar.unavailable).filter(r=>r.date===ymd).sort((a,b)=>a.start.localeCompare(b.start)||a.end.localeCompare(b.end));
   day.innerHTML='<strong>'+d+'</strong><span class="qx-spec-mobile-day">'+h.esc(date(ymd))+'</span>'+blocks.map(r=>{
    if(!r.free)return '<span class="qx-spec-slot qx-spec-unavailable">'+period(r)+'<span class="qx-spec-sr"> No disponible</span></span>';
    const choice=selected.get(slotKey(r)),pressed=Boolean(choice);
    return '<div class="qx-spec-slot-row"><button type="button" class="qx-spec-slot" data-bid="'+r.i+'" aria-label="'+h.esc(date(ymd))+' '+period(choice||r)+'" aria-pressed="'+pressed+'">'+period(choice||r)+'</button>'+(pressed?'<button class="qx-spec-adjust" type="button" data-adjust="'+r.i+'" aria-label="Ajustar horario">Editar</button>':'')+'</div>';
   }).join('')+(!blocks.length?'<small class="qx-spec-no-slots">'+(ymd<calendar.today?'—':'Sin cupos')+'</small>':'');
   table.append(day);
  }
  $('qxSpecAvailable').replaceChildren(table);updateSelection();
 }
 function canSelect(key,r){
  return ![...selected].some(([k,v])=>k!==key&&v.date===r.date&&v.start<r.end&&v.end>r.start);
 }
 const inboxButton=(r,action,label,kind='decision')=>'<button type="button" class="btn '+(action==='reject'?'soft ':'')+'sm" data-decision="'+action+'" data-kind="'+kind+'" data-id="'+safe(r,'id')+'">'+label+'</button>';
 const turnActions=r=>{
  const rooms=Array.isArray(r.eligibleRooms)?r.eligibleRooms:[];
  const options=Array.isArray(r.roomOptions)?r.roomOptions:rooms.map(room=>({room,reason:''}));
  const dropdown=options.length?'<label class="field">Quirófano<select aria-label="Quirófano para aprobar"><option value="">Selecciona quirófano</option>'+options.map(({room,reason})=>'<option value="'+h.esc(room)+'"'+(reason?' disabled':'')+'>'+h.esc(room+(reason?' · '+reason:''))+'</option>').join('')+'</select></label>':'';
  const choose=dropdown+(rooms.length?inboxButton(r,'approve','Aceptar'):'<button type="button" class="btn sm" disabled>Aceptar</button><small>'+h.esc(r.approvalIssue||'No hay un quirófano disponible para este horario.')+'</small>');
  return choose+inboxButton(r,'reject','Rechazar');
 };
 const returnIcon='<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M8 5 3 10l5 5M3 10h11a5 5 0 0 1 0 10h-2"/></svg>';
 function renderOfferCalendar(month,offers,booked,today,now){
  const [year,n]=month.split('-').map(Number),count=new Date(Date.UTC(year,n,0)).getUTCDate();
  const offset=(new Date(Date.UTC(year,n-1,1)).getUTCDay()+6)%7;
  const headers=['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(x=>'<span class="qx-spec-weekday">'+x+'</span>').join('');
  const byDay=new Map();
  for(const [rows,kind] of [[offers.filter(r=>r.open),'offer'],[booked,'booked']])for(const row of rows){
   if(!byDay.has(row.date))byDay.set(row.date,new Map());
   const rooms=byDay.get(row.date);if(!rooms.has(row.room))rooms.set(row.room,[]);
   rooms.get(row.room).push({...row,kind});
  }
  const days=Array.from({length:count},(_,i)=>{
   const day=month+'-'+String(i+1).padStart(2,'0');
   const cards=[...(byDay.get(day)||new Map())].sort(([x],[y])=>x.localeCompare(y,'es',{numeric:true})).map(([room,rows])=>
    '<div class="qx-spec-offer-card"><b>'+h.esc(room)+'</b>'+rows.sort((x,y)=>x.start.localeCompare(y.start)||x.kind.localeCompare(y.kind)).map(r=>{
     const future=day>today||day===today&&(!now||r.start>now),id=safe(r,'id');
     const button=(data,id,label,glyph)=>'<button class="btn soft sm qx-spec-room-action" data-'+data+'="'+id+'" type="button" title="'+label+'" aria-label="'+label+'">'+glyph+'</button>';
     return '<div class="qx-spec-room-slot">'+(r.kind==='booked'?'<strong>'+safe(r,'specialist')+'</strong><small>'+safe(r,'specialty')+'</small>':'<small>Franja habilitada</small>')+
      '<span>'+period(r)+'</span>'+(future?'<div class="qx-spec-room-actions">'+(r.kind==='offer'?button('edit-offer',id,'Editar franja','✎')+button('close-offer',id,'Cerrar franja','×'):
      r.approvedBidId?button('edit-approved',safe(r,'approvedBidId'),'Editar turno','✎')+button('return-hours',safe(r,'approvedBidId'),'Devolver horas',returnIcon):
      button('edit-manual',id,'Editar turno','✎'))+'</div>':'')+'</div>';
    }).join('')+'</div>').join('');
   return '<section class="qx-spec-day" aria-label="'+h.esc(date(day))+'"><strong>'+(i+1)+'</strong><span class="qx-spec-mobile-day">'+h.esc(date(day))+'</span>'+
    (cards||'<small class="qx-spec-no-slots">Sin franjas</small>')+'</section>';
  }).join('');
  $('qxSpecOffers').innerHTML='<div class="qx-spec-calendar qx-spec-offer-calendar">'+headers+'<span class="qx-spec-calendar-spacer"></span>'.repeat(offset)+days+'</div>';
 }
 function renderPending(pending){
  const grid=$('qxSpecManageGrid');
  grid.innerHTML=pending.map(r=>'<article class="qx-spec-request-card" data-manage-card><div><strong>'+safe(r,'specialist')+'</strong><small>'+safe(r,'specialty')+
   '</small><small class="qx-spec-request-time">'+h.esc(date(r.date))+' · '+period(r)+'</small></div><div class="qx-spec-row-actions">'+turnActions(r)+'</div></article>').join('')||'<p>No hay turnos pendientes en este mes.</p>';
 }
 function renderInbox(){
  const result=managedResult,filter=$('qxSpecInboxFilter').value;
  const isCancellation=r=>r.cancelStatus==='PENDIENTE';
  const isRequest=r=>!isCancellation(r)&&r.status==='PENDIENTE'&&r.date>=result.today;
  $('qxSpecManageCalendarPane').hidden=!['pending','request'].includes(filter);
  $('qxSpecManageListPane').hidden=filter==='request';
  setText('qxSpecManageListTitle',filter==='all'?'Historial':'Cancelaciones');
  if(!result){$('qxSpecInbox').innerHTML=empty(4,'Cargando…');$('qxSpecManageGrid').textContent='Cargando…';return;}
  const requests=result.requests||[],calendarRows=requests.filter(isRequest);
  if(!$('qxSpecManageCalendarPane').hidden)renderPending(calendarRows);
  const listed=(filter==='all'?requests.filter(r=>!isRequest(r)):requests.filter(isCancellation)).sort((a,b)=>Number(isCancellation(b))-Number(isCancellation(a)));
  $('qxSpecInbox').innerHTML=listed.map(r=>{
   const actions=isCancellation(r)?inboxButton(r,'approve','Aprobar cancelación','cancel-decision')+' '+inboxButton(r,'reject','Rechazar cancelación','cancel-decision'):'—';
   return '<tr><td><b>'+safe(r,'specialist')+'</b><small>'+safe(r,'specialty')+'</small></td><td>'+h.esc(date(r.date))+(r.room?' · '+safe(r,'room'):'')+'<small>'+period(r)+'</small></td><td>'+pill(r.status)+cancellation(r)+
    [r.reason,r.cancelReason,r.cancelResponse].filter(Boolean).map(x=>'<small>'+h.esc(x)+'</small>').join('')+'</td><td><div class="qx-spec-row-actions">'+actions+'</div></td></tr>';
  }).join('')||empty(4,filter==='all'?'Sin historial.':'No hay cancelaciones pendientes.');
 }
 async function act(button,path,body,after){
  if(busy)return;busy=true;const current=++sendSerial,mode=section;
  const status=mode==='manage'?'qxSpecManageStatus':'qxSpecStatus';
  button.disabled=true;setText(status,'Guardando…');
  try{
   const response=await h.api(endpoint+path,{method:'POST',body:JSON.stringify(body)});
   if(current!==sendSerial)return;
   if(after)after(response);await load();
   if(path==='cancel-decision'&&current===sendSerial&&section===mode)setText(status,body.action==='approve'?'Cancelación aprobada.':'Cancelación rechazada.');
  }catch(error){if(current!==sendSerial)return;
   setText(status,error.message);
   if(error.cases?.length)showBlockCases(error.cases);
   if(path==='cancel-decision'&&button.parentElement){
    const parent=button.parentElement;parent.querySelector('.qx-spec-action-error')?.remove();
    const msg=document.createElement('small');msg.className='qx-spec-action-error';msg.setAttribute('role','alert');msg.textContent=error.message;parent.append(msg);
   }
  }finally{button.disabled=false;if(current===sendSerial)busy=false;if(mode==='self')updateSelection();}
 }
 function showPanel(next){
  panel=next;detailSerial++;
  const targets={requests:'qxSpecRequestsPane',program:'qxSpecProgramPane',patients:'qxSpecPatientsPane'};
  for(const [name,id] of Object.entries(targets))$(id).hidden=name!==next;
  document.querySelectorAll('[data-spec-panel]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.specPanel===next)));
  if(next!=='requests')loadDetails(next);
 }
 async function loadDetails(mode){
  const request=++detailSerial,byDay=mode==='program',list=$('qxSpecProgramRows'),assigned=$('qxSpecAssigned');
  const param=$(byDay?'qxSpecDay':'qxSpecPatientsMonth').value;
  if(byDay)list.innerHTML=empty(4,param?'Cargando…':'Selecciona una fecha.');
  else assigned.textContent=param?'Cargando…':'Selecciona un mes.';
  if(!param)return;
  try{
   const result=await h.api(endpoint+(byDay?'program?date=':'assigned-cases?month=')+encodeURIComponent(param));
   if(request!==detailSerial||section!=='self'||panel!==mode)return;
   if(byDay)list.innerHTML=result.program?.map(r=>'<tr><td>'+safe(r,'time')+'</td><td>'+safe(r,'room')+'</td><td>'+safe(r,'patient')+'</td><td>'+safe(r,'procedure')+'</td></tr>').join('')||empty(4,'No tienes pacientes en el programa publicado de ese día.');
   else renderAssigned(result);
  }catch(error){
   if(request!==detailSerial||section!=='self'||panel!==mode)return;
   if(byDay)list.innerHTML=empty(4,h.esc(error.message));else assigned.textContent=error.message;
  }
 }
 function renderAssigned(result){
  const container=$('qxSpecAssigned');container.replaceChildren();
  const el=(tag,msg)=>{const e=document.createElement(tag);if(msg)e.textContent=msg;return e};
  const styled=(tag,cls,msg)=>{const node=el(tag,msg);node.className=cls;return node;};
  const field=(label,value,{datetime}={})=>{
   const row=el('div'),term=el('dt',label),data=el('dd');
   const item=el(datetime?'time':'span',value||'—');
   if(datetime)item.dateTime=datetime;
   data.append(item);row.append(term,data);return row;
  };
  const dates=new Intl.DateTimeFormat('es-CO',{weekday:'long',day:'numeric',month:'long',timeZone:'UTC'});
  const labelDate=value=>{const parsed=new Date(value+'T12:00:00Z');return Number.isNaN(parsed.valueOf())?'':dates.format(parsed);};
  if(!result?.cases?.length){container.append(styled('p','qx-spec-patient-empty',result?.error||'No tienes pacientes asignados en este mes.'));return}
  for(const c of result.cases){
   const card=styled('article','qx-spec-patient-card'),header=styled('header','qx-spec-patient-header'),id=el('div');
   id.append(el('h4',c.patient||'Paciente sin nombre'));
   const documentLine=[c.document&&'Documento: '+c.document,c.age&&'Edad: '+c.age].filter(Boolean).join(' · ');
   if(documentLine)id.append(styled('small','qx-spec-patient-muted',documentLine));
   header.append(id);card.append(header);
   const pending=(c.attachments||[]).filter(f=>!f.review?.confirmedAt);
   if(pending.length)header.append(styled('span','qx-spec-review-pending','Pendiente revisar historia clínica'));
   const schedule=styled('dl','qx-spec-patient-schedule');
   schedule.append(field('Fecha de cirugía',labelDate(c.date),{datetime:c.date}),field('Hora',c.time,{datetime:c.time}),field('Quirófano',c.room));
   card.append(schedule);
   const procedure=[c.procedure,c.cups&&'CUPS '+c.cups,c.laterality].filter(Boolean).join(' · ');
   if(procedure){const row=styled('p','qx-spec-patient-procedure');row.append(el('b','Procedimiento'),el('span',procedure));card.append(row);}
   const detail=styled('details','qx-spec-patient-detail');
   const count=c.attachments?.length||0;
   detail.append(el('summary','Ver detalles del paciente'));
   const body=styled('div','qx-spec-patient-extra');detail.append(body);
   const extra=c.extra||[];
   if(c.phone){const contact=styled('dl','qx-spec-patient-contact');contact.append(field('Contacto',c.phone));body.append(contact);}
   if(extra.length){
    body.append(el('h5','Procedimientos adicionales'));
    const list=el('ul');for(const p of extra)list.append(el('li',[p.procedure,p.cups&&'CUPS '+p.cups,p.laterality].filter(Boolean).join(' · ')));
    body.append(list);
   }
   if(body.childElementCount)card.append(detail);
   if(count){
    const history=styled('details','qx-spec-patient-history');
    const trigger=styled('summary','btn soft sm','Ver historia clínica ('+count+')');
    history.append(trigger);
    const clinical=styled('div','qx-spec-patient-extra');
    clinical.append(el('h5','Historia clínica y documentos adjuntos'));
    history.append(clinical);

    const files=styled('ul','qx-spec-patient-files');
    for(const f of c.attachments){
     const li=el('li'),a=styled('a','btn soft sm','Descargar');
     const title=f.displayName||f.name;
     a.setAttribute('aria-label','Descargar '+title);li.append(el('strong',title));
     if(f.displayName&&f.displayName!==f.name)li.append(styled('small','qx-spec-patient-muted',f.name));
     a.href=window.QxSites.requestUrl(endpoint+'case-attachment?id='+encodeURIComponent(f.id));a.download='';
     const status=el('small');status.setAttribute('role','status');
     const reviewTime=raw=>{const timestamp=new Date(raw);return Number.isNaN(timestamp.valueOf())?'':timestamp.toLocaleString('es-CO',{timeZone:'America/Bogota',year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});};
     const describe=review=>review?.confirmedAt?'Revisión confirmada por '+review.name+' · '+reviewTime(review.confirmedAt):review?.accessedAt?'Acceso registrado por '+review.name+' · '+reviewTime(review.accessedAt):'';
     status.textContent=describe(f.review);
     if(f.preview){
      const open=styled('a','btn soft sm','Abrir');open.href=window.QxSites.requestUrl(endpoint+'case-attachment?id='+encodeURIComponent(f.id)+'&preview=1');
      open.target='_blank';open.rel='noopener noreferrer';open.setAttribute('aria-label','Abrir '+title+' en otra pestaña');
      li.append(open,document.createTextNode(' · '));
     }
     li.append(a);
     if(!f.review?.confirmedAt){
      const confirm=el('button','Confirmar revisión');confirm.type='button';confirm.className='btn soft sm';
      confirm.addEventListener('click',async()=>{
       if(confirm.disabled)return;confirm.disabled=true;status.textContent='Registrando revisión…';
       try{
        const result=await h.api(endpoint+'case-review',{method:'POST',body:JSON.stringify({id:f.id})});
        status.textContent=describe(result.review);f.review=result.review;confirm.remove();
        if((c.attachments||[]).every(doc=>doc.review?.confirmedAt))header.querySelector('.qx-spec-review-pending')?.remove();
       }catch(error){status.textContent=error.message;confirm.disabled=false;}
      });
      li.append(document.createTextNode(' '),confirm);
     }
     li.append(document.createTextNode(' '),status);files.append(li);
    }
    clinical.append(files);
    card.append(history);
   }else{
    card.append(styled('p','qx-spec-patient-history-empty','Sin historia clínica ni documentos adjuntos'));
   }
   container.append(card);
  }
 }
 function enter(){
  if(section!=='self'){
   $('qxSpecMonth').value=monthNow();$('qxSpecPatientsMonth').value=monthNow();$('qxSpecDay').value=todayNow();section='self';showPanel('requests');
  }
  return panel==='requests'?load():loadDetails(panel);
 }
 async function manage(){
  const dlg=$('qxSpecManage');if(dlg.open)return;
  section='manage';managedResult=null;setText('qxSpecOfferResult','');
  const fromUrl=pageQuery().get('inboxMonth');
  const month=detached()&&isMonth(fromUrl)?fromUrl:$('programMonth').value||$('date').value.slice(0,7)||monthNow(),opening=++serial;
  if(detached()){dlg.classList.add('qx-spec-full-inbox');dlg.addEventListener('close',closeDetached,{once:true});}
  $('qxSpecManageMonth').value=month;$('qxSpecInboxFilter').value='pending';
  renderInbox();$('qxSpecOffers').textContent='Cargando…';setText('qxSpecManageStatus','Cargando…');
  dlg.showModal();
  await notifications({jump:{serial:opening,month}});
  if(dlg.open&&section==='manage'&&serial===opening)load();
 }
 function clear(){
  showNotificationCount();
  section=null;serial++;detailSerial++;sendSerial++;badgeSequence++;accessEpoch++;busy=false;slots=[];managedResult=null;calendar=null;selected.clear();updateSelection();
  ['qxSpecAvailable','qxSpecMine','qxSpecOffers','qxSpecInbox','qxSpecProgramRows','qxSpecAssigned'].forEach(id=>{if($(id))$(id).textContent=''});
  ['qxSpecManage','qxSpecBid','qxSpecCancel','qxSpecReturn','qxSpecEditBlock','qxSpecBlockCases'].forEach(id=>{if($(id)?.open)$(id).close()});
 }
 function mount(hooks){
  h=hooks;
  document.querySelectorAll('[data-spec-panel]').forEach(b=>b.onclick=()=>showPanel(b.dataset.specPanel));
  $('qxSpecDay').onchange=()=>loadDetails('program');
  $('qxSpecPatientsMonth').onchange=()=>loadDetails('patients');
  const months=document.createElement('select');months.id='qxSpecPendingMonths';months.setAttribute('aria-label','Meses con pendientes');
  months.onchange=()=>{if(months.value){setText('qxSpecOfferResult','');$('qxSpecManageMonth').value=months.value;load();}};
  const filter=document.createElement('select');filter.id='qxSpecInboxFilter';filter.setAttribute('aria-label','Mostrar solicitudes');
  filter.replaceChildren(new Option('Todos los pendientes','pending'),new Option('Turnos pendientes','request'),new Option('Cancelaciones pendientes','cancellation'),new Option('Ver historial','all'));
  filter.onchange=()=>{if(managedResult)renderInbox()};
  $('qxSpecManageRefresh').after(months,filter);
  showNotificationCount();
  let timer;const watch=()=>{
   clearTimeout(timer);
   if(document.hidden||!$('view-programacion').classList.contains('active'))return;
   if(detached()&&!standaloneOpened&&!$('qxSpecManageOpen').hidden&&$('qxSpecManageOpen').getClientRects().length){standaloneOpened=true;void manage();}
   notifications();
   timer=setTimeout(watch,30000);
  };
  const badgeWatch=new MutationObserver(watch);
  badgeWatch.observe($('view-programacion'),{attributes:true,attributeFilter:['class']});
  if($('programGrid'))badgeWatch.observe($('programGrid'),{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('view-programacion').classList.contains('active'))watch();});

  $('qxSpecMonth').onchange=load;$('qxSpecManageMonth').onchange=()=>{setText('qxSpecOfferResult','');void load();};$('qxSpecManageRefresh').onclick=load;
  $('qxSpecManageOpen').onclick=detached()?manage:openInboxWindow;
  watch();
  $('qxSpecManage').onclose=()=>{if(section==='manage'){section=null;serial++;managedResult=null}};
  $('qxSpecAvailable').onclick=(event)=>{
   if(busy)return;
   const button=event.target.closest('[data-bid],[data-adjust]');if(!button)return;
   const adjust=button.dataset.adjust!==undefined,r=slots[Number(button.dataset.adjust??button.dataset.bid)];if(!r)return;
   const key=slotKey(r);
   if(adjust){
    const choice=selected.get(key);if(!choice)return;
    const dlg=$('qxSpecBid');dlg._slot=r;setText('qxSpecBidWhen',date(r.date)+' · '+r.start+'–'+r.end);setText('qxSpecBidStatus','');
    for(const [id,val] of [['qxSpecBidStart',choice.start],['qxSpecBidEnd',choice.end]]){
     const input=$(id);input.min=r.start;input.max=r.end;input.value=val;
    }
    dlg.showModal();return;
   }
   setText('qxSpecStatus','');
   if(selected.has(key))selected.delete(key);
   else if(selected.size>=62){setText('qxSpecStatus','Máximo 62 cupos por envío.');return;}
   else if(!canSelect(key,r)){setText('qxSpecStatus','Este horario se cruza con otro que seleccionaste.');return;}
   else selected.set(key,r);
   renderCalendar();
   $('qxSpecAvailable').querySelector('[data-bid="'+Number(button.dataset.bid)+'"]')?.focus();
  };
  $('qxSpecBidForm').onsubmit=event=>{
   event.preventDefault();const dlg=$('qxSpecBid'),r=dlg._slot;if(!r)return;
   const start=$('qxSpecBidStart').value,end=$('qxSpecBidEnd').value,key=slotKey(r);
   if(!start||!end||start>=end||start<r.start||end>r.end){setText('qxSpecBidStatus','Elige un horario dentro del cupo.');return;}
   const edited={...r,start,end};if(!canSelect(key,edited)){setText('qxSpecBidStatus','El horario se cruza con otro cupo.');return;}
   selected.set(key,edited);dlg.close();renderCalendar();
  };
  $('qxSpecClearSelection').onclick=()=>{if(busy)return;selected.clear();setText('qxSpecStatus','');renderCalendar();};
  $('qxSpecSendSelection').onclick=()=>{
   if(!selected.size)return;
   const selections=[...selected.values()].map(({date,start,end})=>({date,start,end}));
   act($('qxSpecSendSelection'),'requests',{selections},result=>{
    selected.clear();h.alert(result.created?result.created+(result.created===1?' solicitud enviada.':' solicitudes enviadas.'):'Esos cupos ya tienen solicitud pendiente.');
   });
  };
  const offerMode=$('qxSpecOfferMode');
  offerMode.onchange=()=>{
   const oneDay=offerMode.value==='day',field=$('qxSpecOfferDate');
   $('qxSpecOfferDateField').hidden=!oneDay;field.disabled=!oneDay;field.required=oneDay;
   $('qxSpecOfferWeekdays').hidden=oneDay;
   setText('qxSpecOpenOffer',oneDay?'Habilitar fecha':'Habilitar mes');
  };
  offerMode.onchange();
  $('qxSpecOfferForm').onsubmit=event=>{
   event.preventDefault();
   const chosen=$('qxSpecOfferDate').value,month=$('qxSpecManageMonth').value;
   const room=$('qxSpecOfferRoom').value,start=$('qxSpecOfferStart').value,end=$('qxSpecOfferEnd').value;
   const whole=offerMode.value==='month',weekdays=whole?[...$('qxSpecOfferWeekdays').querySelectorAll('input:checked')].map(x=>Number(x.value)):[];
   if(!room||!start||!end||start>=end||(whole?(!isMonth(month)||!weekdays.length):!chosen)){
    setText('qxSpecOfferResult','Verifica el quirófano, las horas y los días.');return;
   }
   const payload=whole?{room,start,end,month,weekdays}:{room,start,end,date:chosen};
   act($('qxSpecOpenOffer'),'offers',payload,result=>{
    if(!whole)$('qxSpecManageMonth').value=chosen.slice(0,7);
    const count=result.count??result.created??0,skip=Array.isArray(result.skipped)?result.skipped.length:0;
    setText('qxSpecOfferResult',(count===1?'1 franja habilitada.':count+' franjas habilitadas.')+(skip?' '+skip+' fechas omitidas por horario pasado o cruces.':''));
   });
  };
  $('qxSpecOffers').onclick=async event=>{
   const b=event.target.closest('[data-close-offer],[data-edit-offer],[data-edit-approved],[data-edit-manual],[data-return-hours]');
   if(!b||busy)return;
   const {closeOffer,editOffer,editApproved,editManual,returnHours}=b.dataset;
   const kind=closeOffer||editOffer?'offer':editManual?'manual':'approved',id=closeOffer||editOffer||editApproved||editManual||returnHours;
   const r=kind==='offer'?managedResult?.slots.find(x=>x.id===id):managedResult?.booked?.find(x=>(kind==='manual'?x.id:x.approvedBidId)===id);
   if(!r)return;
   if(returnHours){await openReturn(r);return;}
   b.disabled=true;
   try{
    if(await checkBlock(kind,id))return;
    if(closeOffer){
     if(window.confirm('¿Cerrar esta franja? Los turnos ya aprobados se conservan.'))await act(b,'offers',{action:'close',id});
    }else openBlockEditor(kind,id,r);
   }catch(error){setText('qxSpecManageStatus',error.message);}
   finally{b.disabled=false;}
  };
  $('qxSpecMine').onclick=event=>{
   const button=event.target.closest('[data-cancel-request]');if(!button||busy||section!=='self')return;
   openCancel(button.dataset.cancelRequest);
  };
  const decide=event=>{
   const button=event.target.closest('[data-decision]');if(!button)return;
   const {decision:action,id,kind}=button.dataset,room=button.closest('[data-manage-card], tr')?.querySelector('select')?.value;
   if(kind==='decision'&&action==='approve'&&!room){setText('qxSpecManageStatus','Selecciona el quirófano para aprobar el turno.');return;}
   let reason='';
   if(action==='reject'){
    const answer=window.prompt('Motivo del rechazo (opcional):');
    if(answer===null)return;reason=answer.trim();
    if(reason.length>240){setText('qxSpecManageStatus','La observación admite hasta 240 caracteres.');return;}
   }
   act(button,kind,{id,action,room,reason},()=>{void Promise.resolve(h.refreshGrid()).catch(()=>{});});
  };
  $('qxSpecInbox').onclick=decide;
  $('qxSpecManageGrid').onclick=decide;
  document.querySelectorAll('[data-qx-specialist-dismiss]').forEach(b=>b.onclick=()=>$(b.dataset.qxSpecialistDismiss).close());
  bindUserModal();
 }
 function showBlockCases(cases){
  let dlg=$('qxSpecBlockCases');
  if(!dlg){
   dlg=document.createElement('dialog');dlg.id='qxSpecBlockCases';dlg.className='panel qx-specialist-dialog';
   dlg.setAttribute('aria-labelledby','qxSpecBlockCasesTitle');
   dlg.innerHTML='<div class="qx-spec-heading"><h2 id="qxSpecBlockCasesTitle">Pacientes programados</h2><button id="qxSpecCloseBlockCases" type="button" class="btn soft sm">Cerrar</button></div>'+
    '<p>Reprograma los pacientes antes de modificar o retirar la franja.</p><ul id="qxSpecBlockCasesList"></ul>';
   document.body.append(dlg);$('qxSpecCloseBlockCases').onclick=()=>dlg.close();
   dlg.addEventListener('close',()=>{$('qxSpecBlockCasesList').textContent='';});
  }
  $('qxSpecBlockCasesList').innerHTML=cases.map(c=>{
   const q=new URLSearchParams({view:'programacion',day:c.date,moveCase:c.id});
   const site=window.QxSites?.siteId?.();if(site)q.set('site',site);
   return '<li><div><b>'+safe(c,'patient')+'</b><small>'+safe(c,'time')+' · '+safe(c,'status')+'</small></div>'+
    (c.canMove&&c.id?'<a class="btn soft sm" href="/?'+h.esc(q.toString())+'" target="_blank" rel="noopener noreferrer">Reprogramar</a>':'')+'</li>';
  }).join('');
  if(!dlg.open)dlg.showModal();
 }
 async function checkBlock(kind,id){
  const epoch=accessEpoch,site=window.QxSites?.siteId?.();
  const result=await h.api((kind==='manual'?'/api/programming/':endpoint)+'block-cases?id='+encodeURIComponent(id)+(kind==='manual'?'':'&kind='+kind));
  if(epoch!==accessEpoch||site!==window.QxSites?.siteId?.())return true;
  if(result.cases?.length){showBlockCases(result.cases);return true;}
  return false;
 }
 function openBlockEditor(kind,id,r){
  let dlg=$('qxSpecEditBlock');
  if(!dlg){
   dlg=document.createElement('dialog');dlg.id='qxSpecEditBlock';dlg.className='panel qx-specialist-dialog';
   dlg.setAttribute('aria-labelledby','qxSpecEditBlockTitle');
   dlg.innerHTML='<div class="qx-spec-heading"><h2 id="qxSpecEditBlockTitle">Editar franja</h2><button id="qxSpecCloseEditBlock" type="button" class="btn soft sm">Cerrar</button></div>'+
    '<form id="qxSpecEditBlockForm"><div class="qx-specialist-toolbar"><label>Fecha <input id="qxSpecEditDate" type="date" required></label>'+
    '<label>Quirófano <select id="qxSpecEditRoom" required></select></label>'+
    '<label>Desde <input id="qxSpecEditStart" type="text" inputmode="numeric" placeholder="HH:MM" data-qx-clock maxlength="5" required></label>'+
    '<label>Hasta <input id="qxSpecEditEnd" type="text" inputmode="numeric" placeholder="HH:MM" data-qx-clock maxlength="5" required></label></div>'+
    '<p id="qxSpecEditBlockStatus" role="status"></p><button id="qxSpecSaveEditBlock" class="btn" type="submit">Guardar</button> <button id="qxSpecDeleteEditBlock" class="btn soft" type="button">Eliminar bloque</button></form>';
   document.body.append(dlg);$('qxSpecCloseEditBlock').onclick=()=>dlg.close();
   const submit=async del=>{
    const item=dlg._block;if(!item||$('qxSpecSaveEditBlock').disabled)return;
   const epoch=accessEpoch;
    const {kind,id,r}=item,start=$('qxSpecEditStart').value,end=$('qxSpecEditEnd').value,date=$('qxSpecEditDate').value,room=$('qxSpecEditRoom').value;
    if(!del&&(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(start)||!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(end)||start>=end)){
     setText('qxSpecEditBlockStatus','Verifica el horario.');return;
    }
    $('qxSpecSaveEditBlock').disabled=true;
    try{
     if(await checkBlock(kind,id))return;
     if(del&&!window.confirm('¿Eliminar este bloque de la malla?'))return;
     const route=kind==='approved'?endpoint+'edit-block':kind==='offer'?endpoint+'offers':'/api/programming/grid';
     const payload=kind==='manual'?del?{id,action:'delete'}:{id,date,room,start,end,specialist:r.specialist,specialistUid:r.specialistUid,specialty:r.specialty}:{id,date,room,start,end,...(kind==='offer'?{action:'edit'}:{})};
     await h.api(route,{method:'POST',body:JSON.stringify(payload)});
     if(epoch!==accessEpoch)return;
     dlg.close();await load();void Promise.resolve(h.refreshGrid()).catch(()=>{});
    }catch(error){
     if(epoch!==accessEpoch)return;
     setText('qxSpecEditBlockStatus',error.message);
     if(error.cases?.length)showBlockCases(error.cases);
    }finally{$('qxSpecSaveEditBlock').disabled=false;}
   };
   $('qxSpecEditBlockForm').onsubmit=event=>{event.preventDefault();void submit(false);};$('qxSpecDeleteEditBlock').onclick=()=>void submit(true);
  }
  dlg._block={kind,id,r};
  setText('qxSpecEditBlockTitle',kind==='offer'?'Editar franja':'Editar turno');
  $('qxSpecEditDate').value=r.date;$('qxSpecEditDate').readOnly=kind==='approved';$('qxSpecEditDate').min=managedResult.today;
  $('qxSpecEditRoom').replaceChildren(...managedResult.rooms.map(x=>new Option(x,x)));
  $('qxSpecEditRoom').value=r.room;$('qxSpecEditStart').value=r.start;$('qxSpecEditEnd').value=r.end;
  $('qxSpecDeleteEditBlock').hidden=kind!=='manual';setText('qxSpecEditBlockStatus','');
  dlg.showModal();
 }
 async function openReturn(r){
  if(!r?.approvedBidId||busy)return;
  try{if(await checkBlock('approved',r.approvedBidId))return;}catch(error){h.alert(error.message);return;}
  let dlg=$('qxSpecReturn');
  if(!dlg){
   dlg=document.createElement('dialog');dlg.id='qxSpecReturn';dlg.className='panel qx-specialist-dialog';
   dlg.setAttribute('aria-labelledby','qxSpecReturnTitle');
   dlg.innerHTML='<div class="qx-spec-heading"><h2 id="qxSpecReturnTitle">Devolver horas</h2><button type="button" class="btn soft sm" id="qxSpecReturnClose">Volver</button></div>'+
    '<p id="qxSpecReturnWhen"></p><form id="qxSpecReturnForm"><label class="field">Observación<textarea id="qxSpecReturnReason" maxlength="240" rows="3" required></textarea></label>'+
    '<p id="qxSpecReturnStatus" role="status" aria-live="polite"></p><button class="btn" type="submit" id="qxSpecReturnSubmit">Devolver horas</button></form>';
   document.body.append(dlg);
   const reason=$('qxSpecReturnReason'),save=$('qxSpecReturnSubmit'),close=$('qxSpecReturnClose');
   close.onclick=()=>{if(!save.disabled)dlg.close();};
   dlg.addEventListener('cancel',event=>{if(save.disabled)event.preventDefault();});
   $('qxSpecReturnForm').onsubmit=async event=>{
    event.preventDefault();const why=reason.value.trim(),id=dlg._bidId;
    if(!dlg.open||save.disabled)return;
    if(!id||!why){setText('qxSpecReturnStatus','Escribe el motivo de la devolución.');reason.focus();return;}
    save.disabled=close.disabled=true;const current=++sendSerial;
    try{
     await h.api(endpoint+'return-hours',{method:'POST',body:JSON.stringify({id,reason:why})});
     if(current!==sendSerial||!dlg.open)return;
     dlg.close();
     if(section==='manage'){await load();setText('qxSpecManageStatus','Horas devueltas al especialista.');}
     else h.alert('Horas devueltas al especialista.');
     void Promise.resolve(h.refreshGrid()).catch(()=>{});
    }catch(error){if(current===sendSerial&&dlg.open){setText('qxSpecReturnStatus',error.message);if(error.cases?.length)showBlockCases(error.cases);}}
    finally{save.disabled=close.disabled=false;}
   };
  }
  if(dlg.open)return;
  dlg._bidId=r.approvedBidId;
  setText('qxSpecReturnWhen',[r.specialist,date(r.date),r.room,r.start+'–'+r.end].filter(Boolean).join(' · '));
  setText('qxSpecReturnStatus','');$('qxSpecReturnReason').value='';dlg.showModal();$('qxSpecReturnReason').focus();
 }
 function makeReturnButton(r){
  const b=document.createElement('button');b.type='button';b.className='btn soft sm qx-spec-return-icon';
  b.title='Devolver horas';b.setAttribute('aria-label','Devolver horas de '+r.specialist+', '+r.start+' a '+r.end);
  b.innerHTML=returnIcon;b.onclick=()=>openReturn(r);return b;
 }
 function openCancel(id){
  let dlg=$('qxSpecCancel');
  if(!dlg){
   dlg=document.createElement('dialog');dlg.id='qxSpecCancel';dlg.className='panel qx-specialist-dialog';
   dlg.setAttribute('aria-labelledby','qxSpecCancelTitle');
   dlg.innerHTML='<div class="qx-spec-heading"><h2 id="qxSpecCancelTitle">Solicitar cancelación</h2><button type="button" class="btn soft sm" id="qxSpecCancelClose">Cerrar</button></div>'+
    '<form id="qxSpecCancelForm"><label class="field">Motivo de cancelación<textarea id="qxSpecCancelReason" maxlength="240" required rows="3"></textarea></label>'+
    '<p>El turno sigue vigente hasta que Programación apruebe la solicitud.</p><p id="qxSpecCancelStatus" role="status" aria-live="polite"></p>'+
    '<button type="submit" class="btn" id="qxSpecCancelSend">Enviar solicitud</button></form>';
   document.body.append(dlg);
   const form=$('qxSpecCancelForm'),send=$('qxSpecCancelSend'),close=$('qxSpecCancelClose'),reason=$('qxSpecCancelReason');
   close.onclick=()=>{if(!send.disabled)dlg.close()};
   dlg.addEventListener('cancel',event=>{if(send.disabled)event.preventDefault()});
   dlg.addEventListener('close',()=>{dlg.dataset.request='';form.reset();setText('qxSpecCancelStatus','')});
   form.onsubmit=async(event)=>{
    event.preventDefault();if(busy||!dlg.open||section!=='self')return;
    const requestId=dlg.dataset.request,why=reason.value.trim();
    if(!requestId||!why||why.length>240){setText('qxSpecCancelStatus','Escribe un motivo de hasta 240 caracteres.');return;}
    busy=true;const token=++sendSerial;send.disabled=close.disabled=true;setText('qxSpecCancelStatus','Enviando…');
    try{
     await h.api(endpoint+'cancel-request',{method:'POST',body:JSON.stringify({id:requestId,reason:why})});
     if(token!==sendSerial||section!=='self')return;
     dlg.close();await load();
     if(token===sendSerial&&section==='self')h.alert('Solicitud de cancelación enviada. El turno sigue vigente hasta que Programación la apruebe.');
    }catch(error){
     if(token===sendSerial&&dlg.open)setText('qxSpecCancelStatus',error.message||'No se pudo enviar la solicitud.');
    }finally{
     send.disabled=close.disabled=false;if(token===sendSerial)busy=false;
    }
   };
  }
  if(dlg.open)return;
  dlg.dataset.request=id;setText('qxSpecCancelStatus','');
  $('qxSpecCancelReason').value='';dlg.showModal();$('qxSpecCancelReason').focus();
 }
 function bindUserModal(){
  const userModal=$('userModal'),roleField=$('uRole');
  if(userModal&&roleField){
   const legacySpecialty=$('uService'),jobField=$('uJob'),specialtyField=legacySpecialty||jobField;
   const specialtyLabel=specialtyField?.closest('.field')?.querySelector('label'),originalLabel=specialtyLabel?.textContent;
   const userField=$('uUsername'),pin=$('uPin'),force=$('uForceChange');
   const pinLabel=pin?.closest('.field')?.querySelector('label'),originalPin=pinLabel?.textContent;
   if(!specialtyLabel||!pinLabel||!userField||!force)return;
   const update=()=>{
    const specialist=roleField.value==='ESPECIALISTA',creating=!$('uId').value;
    if(legacySpecialty&&jobField)jobField.closest('.field').hidden=specialist;
    force.closest('.field').hidden=specialist;
    userField.closest('.field').hidden=specialist&&creating;
    if(specialist&&creating)userField.value='';
    specialtyLabel.textContent=specialist?'Especialidad *':originalLabel;
    pinLabel.textContent=specialist?'Clave inicial *':originalPin;
    specialtyField.required=specialist;
   };
   roleField.addEventListener('change',update);
   new MutationObserver(()=>{if(userModal.classList.contains('show'))update();}).observe(userModal,{attributes:true,attributeFilter:['class']});
  }
 }
 window.QxSpecialistAvailability={mount,makeReturnButton,enter,clear,checkBlock,showBlockCases};
})();
