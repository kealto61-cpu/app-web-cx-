(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const endpoint='/api/specialists/';
 let h,serial=0,sendSerial=0,section=null,slots=[],busy=false,badgeSequence=0,managedResult=null,calendar=null;
 let panel="requests",detailSerial=0,managedDay='';
 const selected=new Map(),slotKey=r=>[r.date,r.start,r.end].join("|");
 const setText=(id,value)=>{$(id).textContent=value};
 const todayNow=()=>{
  const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).map(x=>[x.type,x.value]));
  return parts.year+'-'+parts.month+'-'+parts.day;
 };
 const monthNow=()=>todayNow().slice(0,7);
 const pill=(v)=>'<span class="qx-specialist-pill" data-approval="'+h.esc(v)+'">'+h.esc(v)+'</span>';
 const date=(v)=>new Date(v+'T12:00:00Z').toLocaleDateString('es-CO',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const period=r=>h.esc(r.start)+'–'+h.esc(r.end);
 const empty=(n,text)=>'<tr><td colspan="'+n+'">'+text+'</td></tr>';
 const safe=(r,k)=>h.esc(r[k]??'');
 const cancellation=r=>r.cancelStatus?'<small>'+h.esc('Cancelación '+r.cancelStatus.toLowerCase())+'</small>':'';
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
   btn.textContent='Notificaciones de turnos'+(r.total?' · '+r.total:'');
   const select=$('qxSpecPendingMonths'),selected=select.value;
   select.replaceChildren(new Option('Meses con pendientes',''),...pending.map(x=>new Option(x.month+' ('+x.total+')',x.month)));
   if(pending.some(x=>x.month===selected))select.value=selected;
  }catch(_){}
 }
 async function load(){
  const mode=section;if(!mode)return;
  const key=++serial,month=$(mode==='manage'?'qxSpecManageMonth':'qxSpecMonth').value;
  const status=mode==='manage'?'qxSpecManageStatus':'qxSpecStatus';
  if(!/^\d{4}-\d{2}$/.test(month)){setText(status,'Selecciona un mes.');return}
  setText(status,'Cargando…');
  if(mode==='self'){calendar=null;selected.clear();slots=[];$('qxSpecAvailable').textContent='';updateSelection();}
  if(mode==='manage'){managedResult=null;renderInbox();$('qxSpecOffers').innerHTML=empty(4,'Cargando…');}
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
    $('qxSpecOffers').innerHTML=result.slots.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td>'+(r.open?'<button type="button" class="btn soft sm" data-close-offer="'+safe(r,'id')+'">Cerrar franja</button>':'Cerrada')+'</td></tr>').join('')||empty(4,'Sin franjas configuradas.');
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
   if(mode==='manage'){$('qxSpecInbox').innerHTML=empty(4,'No se pudieron cargar las solicitudes.');$('qxSpecManageDay').textContent='No se pudo cargar la malla.';$('qxSpecOffers').innerHTML='';}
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
  const choose=rooms.length?'<label class="field">Quirófano<select aria-label="Quirófano para aprobar"><option value="">Selecciona quirófano</option>'+rooms.map(room=>'<option value="'+h.esc(room)+'">'+h.esc(room)+'</option>').join('')+'</select></label>'+inboxButton(r,'approve','Aprobar turno'):'<small>'+h.esc(r.approvalIssue||'No hay un quirófano disponible para este horario.')+'</small>';
  return choose+inboxButton(r,'reject','Rechazar');
 };
 function renderManagedCalendar(month,rows){
  const grid=$('qxSpecManageGrid'),detail=$('qxSpecManageDay');
  const [year,n]=month.split('-').map(Number);
  if(!year||!n){grid.textContent='';detail.textContent='Selecciona un mes.';return;}
  const index=new Map();
  for(const r of rows){if(!index.has(r.date))index.set(r.date,[]);index.get(r.date).push(r);}
  if(managedDay.slice(0,7)!==month||!index.has(managedDay))managedDay=[...index.keys()].sort()[0]||'';
  const offset=(new Date(Date.UTC(year,n-1,1)).getUTCDay()+6)%7,total=new Date(Date.UTC(year,n,0)).getUTCDate();
  grid.innerHTML='<div class="qx-spec-inbox-calendar" aria-label="Calendario mensual de solicitudes">'+
   ['Lun','Mar','Mié','Jue','Vie','Sáb','Dom'].map(d=>'<span class="qx-spec-weekday">'+d+'</span>').join('')+
   '<span aria-hidden="true"></span>'.repeat(offset)+
   Array.from({length:total},(_,i)=>{
    const d=i+1,key=month+'-'+String(d).padStart(2,'0'),count=index.get(key)?.length||0;
    return count?'<button type="button" class="qx-spec-inbox-date" data-manage-day="'+key+'" aria-pressed="'+(key===managedDay)+'" aria-label="'+h.esc(date(key))+' · '+count+(count===1?' solicitud':' solicitudes')+'"><strong>'+d+'</strong><small>'+count+'<span class="qx-spec-sr"> solicitudes</span></small></button>':'<span class="qx-spec-inbox-date qx-spec-date-empty">'+d+'</span>';
   }).join('')+'</div>';
  const picked=(index.get(managedDay)||[]).sort((x,y)=>x.start.localeCompare(y.start)||x.end.localeCompare(y.end)||x.specialist.localeCompare(y.specialist));
  detail.innerHTML=managedDay?'<h4>'+h.esc(date(managedDay))+'</h4>'+picked.map(r=>
   '<article class="qx-spec-request-card" data-manage-card><div><strong>'+safe(r,'specialist')+'</strong><small>'+safe(r,'specialty')+'</small></div><b>'+period(r)+'</b><div class="qx-spec-row-actions">'+turnActions(r)+'</div></article>'
  ).join(''):'<p>No hay turnos pendientes este mes.</p>';
 }
 function renderInbox(){
  const result=managedResult,filter=$('qxSpecInboxFilter').value;
  const isCancellation=r=>r.cancelStatus==='PENDIENTE';
  const isRequest=r=>!isCancellation(r)&&r.status==='PENDIENTE'&&r.date>=result.today;
  $('qxSpecManageCalendarPane').hidden=!['pending','request'].includes(filter);
  $('qxSpecManageListPane').hidden=filter==='request';
  setText('qxSpecManageListTitle',filter==='all'?'Historial':'Cancelaciones');
  if(!result){$('qxSpecInbox').innerHTML=empty(4,'Cargando…');$('qxSpecManageGrid').textContent='';$('qxSpecManageDay').textContent='Cargando…';return;}
  const requests=result.requests||[],calendarRows=requests.filter(isRequest);
  if(!$('qxSpecManageCalendarPane').hidden)renderManagedCalendar($('qxSpecManageMonth').value,calendarRows);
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
  }catch(error){if(current!==sendSerial)return;
   setText(status,error.message);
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
  if(!result?.cases?.length){container.append(el('p',result?.error||'No tienes pacientes asignados en este mes.'));return}
  for(const c of result.cases){
   const detail=el('details'),label=[date(c.date),c.time,c.room,c.patient].filter(Boolean).join(' · ');
   const summary=el('summary',label);
   const pending=(c.attachments||[]).filter(f=>!f.review?.confirmedAt);
   if(pending.length){
    const badge=el('span','Pendiente revisar historia clínica');badge.className='qx-spec-review-pending';summary.append(badge);
   }
   detail.append(summary,el('p',[c.document&&'Documento: '+c.document,c.age&&'Edad: '+c.age,c.phone&&'Contacto: '+c.phone].filter(Boolean).join(' · ')));
   for(const p of [c,...(c.extra||[])])detail.append(el('p',[p.cups,p.procedure,p.laterality].filter(Boolean).join(' · ')));
   if(c.attachments?.length){
    const files=el('ul');
    for(const f of c.attachments){
     const li=el('li'),a=el('a',f.name);
     a.href=window.QxSites.requestUrl(endpoint+'case-attachment?id='+encodeURIComponent(f.id));a.download='';
     const status=el('small');status.setAttribute('role','status');
     const reviewTime=raw=>{const timestamp=new Date(raw);return Number.isNaN(timestamp.valueOf())?'':timestamp.toLocaleString('es-CO',{timeZone:'America/Bogota',year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});};
     const describe=review=>review?.confirmedAt?'Revisión confirmada por '+review.name+' · '+reviewTime(review.confirmedAt):review?.accessedAt?'Acceso registrado por '+review.name+' · '+reviewTime(review.accessedAt):'';
     status.textContent=describe(f.review);
     if(f.preview){
      const open=el('a','Abrir');open.href=window.QxSites.requestUrl(endpoint+'case-attachment?id='+encodeURIComponent(f.id)+'&preview=1');
      open.target='_blank';open.rel='noopener noreferrer';open.setAttribute('aria-label','Abrir '+f.name+' en otra pestaña');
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
        if((c.attachments||[]).every(doc=>doc.review?.confirmedAt))summary.querySelector('.qx-spec-review-pending')?.remove();
       }catch(error){status.textContent=error.message;confirm.disabled=false;}
      });
      li.append(document.createTextNode(' '),confirm);
     }
     li.append(document.createTextNode(' '),status);files.append(li);
    }
    detail.append(el('strong','Evoluciones y documentos'),files);
   }
   container.append(detail);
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
  section='manage';managedResult=null;managedDay='';
  const month=$('programMonth').value||$('date').value.slice(0,7)||monthNow(),opening=++serial;
  $('qxSpecManageMonth').value=month;$('qxSpecInboxFilter').value='pending';
  renderInbox();$('qxSpecOffers').innerHTML=empty(4,'Cargando…');setText('qxSpecManageStatus','Cargando…');
  dlg.showModal();
  await notifications({jump:{serial:opening,month}});
  if(dlg.open&&section==='manage'&&serial===opening)load();
 }
 function clear(){
  section=null;serial++;detailSerial++;sendSerial++;badgeSequence++;busy=false;slots=[];managedResult=null;managedDay='';calendar=null;selected.clear();updateSelection();
  ['qxSpecAvailable','qxSpecMine','qxSpecOffers','qxSpecInbox','qxSpecProgramRows','qxSpecAssigned'].forEach(id=>{if($(id))$(id).textContent=''});
  ['qxSpecManage','qxSpecBid','qxSpecCancel'].forEach(id=>{if($(id)?.open)$(id).close()});
 }
 function mount(hooks){
  h=hooks;
  document.querySelectorAll('[data-spec-panel]').forEach(b=>b.onclick=()=>showPanel(b.dataset.specPanel));
  $('qxSpecDay').onchange=()=>loadDetails('program');
  $('qxSpecPatientsMonth').onchange=()=>loadDetails('patients');
  const months=document.createElement('select');months.id='qxSpecPendingMonths';months.setAttribute('aria-label','Meses con pendientes');
  months.onchange=()=>{if(months.value){$('qxSpecManageMonth').value=months.value;load();}};
  const filter=document.createElement('select');filter.id='qxSpecInboxFilter';filter.setAttribute('aria-label','Mostrar solicitudes');
  filter.replaceChildren(new Option('Todos los pendientes','pending'),new Option('Turnos pendientes','request'),new Option('Cancelaciones pendientes','cancellation'),new Option('Ver historial','all'));
  filter.onchange=()=>{if(managedResult)renderInbox()};
  $('qxSpecManageRefresh').after(months,filter);
  $('qxSpecManageOpen').textContent='Notificaciones de turnos';
  let timer;const watch=()=>{
   clearTimeout(timer);
   if(document.hidden||!$('view-programacion').classList.contains('active'))return;
   notifications();
   timer=setTimeout(watch,30000);
  };
  const badgeWatch=new MutationObserver(watch);
  badgeWatch.observe($('view-programacion'),{attributes:true,attributeFilter:['class']});
  if($('programGrid'))badgeWatch.observe($('programGrid'),{attributes:true,attributeFilter:['hidden']});
  document.addEventListener('visibilitychange',()=>{if(!document.hidden&&$('view-programacion').classList.contains('active'))watch();});

  $('qxSpecMonth').onchange=load;$('qxSpecManageMonth').onchange=load;$('qxSpecManageRefresh').onclick=load;
  $('qxSpecManageOpen').onclick=manage;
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
  $('qxSpecOfferForm').onsubmit=event=>{
   event.preventDefault();
   const chosen=$('qxSpecOfferDate').value;
   act($('qxSpecOpenOffer'),'offers',{date:chosen,room:$('qxSpecOfferRoom').value,start:$('qxSpecOfferStart').value,end:$('qxSpecOfferEnd').value,repeatWeekly:$('qxSpecOfferRepeat').checked},()=>{$('qxSpecManageMonth').value=chosen.slice(0,7)});
  };
  $('qxSpecOffers').onclick=event=>{
   const b=event.target.closest('[data-close-offer]');if(!b||!window.confirm('¿Cerrar esta franja? Los turnos ya aprobados se conservan.'))return;
   act(b,'offers',{action:'close',id:b.dataset.closeOffer});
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
   act(button,kind,{id,action,room,reason},()=>{h.refreshGrid();});
  };
  $('qxSpecInbox').onclick=decide;
  $('qxSpecManageDay').onclick=decide;
  $('qxSpecManageGrid').onclick=event=>{
   const button=event.target.closest('[data-manage-day]');
   if(!button||!managedResult)return;
   managedDay=button.dataset.manageDay;renderInbox();
   $('qxSpecManageGrid').querySelector('[aria-pressed="true"]')?.focus();
  };
  document.querySelectorAll('[data-qx-specialist-dismiss]').forEach(b=>b.onclick=()=>$(b.dataset.qxSpecialistDismiss).close());
  bindUserModal();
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
 window.QxSpecialistAvailability={mount,enter,clear};
})();
