(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const endpoint='/api/specialists/';
 let h,serial=0,sendSerial=0,section=null,slots=[],busy=false,badgeSequence=0,managedResult=null;
 const setText=(id,value)=>{$(id).textContent=value};
 const monthNow=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Bogota'}).slice(0,7);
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
  if(mode==='manage'){managedResult=null;renderInbox();$('qxSpecOffers').innerHTML=empty(4,'Cargando…');}
  try{
   const suffix='?month='+encodeURIComponent(month);
   const [result,program,assigned]=await Promise.all([h.api(endpoint+'availability'+suffix),
    mode==='self'?h.api(endpoint+'program'+suffix).catch(error=>({error:error.message})):null,
    mode==='self'?h.api(endpoint+'assigned-cases'+suffix).catch(error=>({error:error.message})):null]);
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
    $('qxSpecProgramRows').innerHTML=program?.program?.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'time')+'</td><td>'+safe(r,'room')+'</td><td>'+safe(r,'patient')+'</td><td>'+safe(r,'procedure')+'</td></tr>').join('')||empty(5,program?.error?h.esc(program.error):'No tienes casos en el programa publicado de este mes.');
    renderAssigned(assigned);
    slots=result.slots;
    $('qxSpecAvailable').innerHTML=slots.map((r,i)=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+period(r)+'</td><td><button type="button" class="btn sm" data-bid="'+i+'">Postularme</button></td></tr>').join('')||empty(3,'No hay horarios disponibles para este mes.');
    $('qxSpecMine').innerHTML=result.requests.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td>'+pill(r.status) +cancellation(r)+(r.reason?'<small>'+safe(r,'reason')+'</small>':'')+(r.cancelResponse?'<small>'+safe(r,'cancelResponse')+'</small>':'')+
      (r.status==='APROBADA'&&r.cancelStatus!=='PENDIENTE'&&r.date>=result.today?'<button type="button" class="btn soft sm" data-cancel-request="'+safe(r,'id')+'">Solicitar cancelación</button>':'')+'</td></tr>').join('')||empty(4,'Aún no tienes solicitudes.');
   }
   if(key===serial&&mode===section)setText(status,'');
  }catch(error){if(key===serial&&mode===section){
   setText(status,error.message);
   if(mode==='manage'){$('qxSpecInbox').innerHTML=empty(4,'No se pudieron cargar las solicitudes.');$('qxSpecOffers').innerHTML='';}
  }}
 }
 function renderInbox(){
    const result=managedResult;
    if(!result){$('qxSpecInbox').innerHTML=empty(4,'Cargando…');return;}
    const selectRoom='<select aria-label="Quirófano para aprobar"><option value="">Selecciona quirófano</option>'+(result.rooms||[]).map(v=>'<option value="'+h.esc(v)+'">'+h.esc(v)+'</option>').join('')+'</select>';
    const btn=(r,action,label,kind='decision')=>'<button type="button" class="btn '+(action==='reject'?'soft ':'')+'sm" data-decision="'+action+'" data-kind="'+kind+'" data-id="'+safe(r,'id')+'">'+label+'</button>';
    const priority=r=>r.cancelStatus==='PENDIENTE'?0:r.status==='PENDIENTE'&&r.date>=result.today?1:2;
    const filter=$('qxSpecInboxFilter').value;
    const prioritized=(result.requests||[])
     .filter(r=>filter==='all'||(filter==='cancellation'?priority(r)===0:filter==='request'?priority(r)===1:priority(r)<2))
     .sort((a,b)=>priority(a)-priority(b));
    $('qxSpecInbox').innerHTML=prioritized.map(r=>{
     const actions=r.cancelStatus==='PENDIENTE'?btn(r,'approve','Aprobar cancelación','cancel-decision')+' '+btn(r,'reject','Rechazar cancelación','cancel-decision'):
      r.status==='PENDIENTE'&&r.date>=result.today?selectRoom+btn(r,'approve','Aprobar turno')+' '+btn(r,'reject','Rechazar'):'—';
     return '<tr><td><b>'+safe(r,'specialist')+'</b><small>'+safe(r,'specialty')+'</small></td><td>'+h.esc(date(r.date))+(r.room?' · '+safe(r,'room'):'')+'<small>'+period(r)+'</small></td><td>'+pill(r.status)+cancellation(r)+
      [r.reason,r.cancelReason,r.cancelResponse].filter(Boolean).map(x=>'<small>'+h.esc(x)+'</small>').join('')+'</td><td><div class="qx-spec-row-actions">'+actions+'</div></td></tr>';
    }).join('')||empty(4,filter==='all'?'Sin solicitudes.':'No hay solicitudes para este filtro.');
 }
 async function act(button,path,body,after){
  if(busy)return;busy=true;const current=++sendSerial,mode=section;
  const status=mode==='manage'?'qxSpecManageStatus':path==='cancel-request'?'qxSpecStatus':'qxSpecBidStatus';
  button.disabled=true;setText(status,'Guardando…');
  try{
   const response=await h.api(endpoint+path,{method:'POST',body:JSON.stringify(body)});
   if(current!==sendSerial)return;
   if(after)after(response);await load();
  }catch(error){if(current!==sendSerial)return;
   setText(status,error.message);
  }finally{button.disabled=false;if(current===sendSerial)busy=false}
 }
 function renderAssigned(result){
  const container=$('qxSpecAssigned');container.replaceChildren();
  const el=(tag,msg)=>{const e=document.createElement(tag);if(msg)e.textContent=msg;return e};
  if(!result?.cases?.length){container.append(el('p',result?.error||'No tienes pacientes asignados en este mes.'));return}
  for(const c of result.cases){
   const detail=el('details'),label=[date(c.date),c.time,c.room,c.patient].filter(Boolean).join(' · ');
   detail.append(el('summary',label),el('p',[c.document&&'Documento: '+c.document,c.age&&'Edad: '+c.age,c.phone&&'Contacto: '+c.phone].filter(Boolean).join(' · ')));
   for(const p of [c,...(c.extra||[])])detail.append(el('p',[p.cups,p.procedure,p.laterality].filter(Boolean).join(' · ')));
   if(c.attachments?.length){
    const files=el('ul');
    for(const f of c.attachments){
     const li=el('li'),a=el('a',f.name);
     a.href=window.QxSites.requestUrl(endpoint+'case-attachment?id='+encodeURIComponent(f.id));a.download='';
     const status=el('small');status.setAttribute('role','status');
     const reviewTime=raw=>{const timestamp=new Date(raw);return Number.isNaN(timestamp.valueOf())?'':timestamp.toLocaleString('es-CO',{timeZone:'America/Bogota',dateStyle:'short',timeStyle:'short'});};
     const describe=review=>review?.confirmedAt?'Revisión confirmada por '+review.name+' · '+reviewTime(review.confirmedAt):review?.accessedAt?'Descarga registrada por '+review.name+' · '+reviewTime(review.accessedAt):'';
     status.textContent=describe(f.review);
     li.append(a);
     if(!f.review?.confirmedAt){
      const confirm=el('button','Confirmar revisión');confirm.type='button';confirm.className='btn soft sm';
      confirm.addEventListener('click',async()=>{
       if(confirm.disabled)return;confirm.disabled=true;status.textContent='Registrando revisión…';
       try{
        const result=await h.api(endpoint+'case-review',{method:'POST',body:JSON.stringify({id:f.id})});
        status.textContent=describe(result.review);confirm.remove();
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
 function enter(){if(section!=='self'){$('qxSpecMonth').value=monthNow();section='self'}load()}
 async function manage(){
  const dlg=$('qxSpecManage');if(dlg.open)return;
  section='manage';managedResult=null;
  const month=$('programMonth').value||$('date').value.slice(0,7)||monthNow(),opening=++serial;
  $('qxSpecManageMonth').value=month;$('qxSpecInboxFilter').value='pending';
  renderInbox();$('qxSpecOffers').innerHTML=empty(4,'Cargando…');setText('qxSpecManageStatus','Cargando…');
  dlg.showModal();
  await notifications({jump:{serial:opening,month}});
  if(dlg.open&&section==='manage'&&serial===opening)load();
 }
 function clear(){
  section=null;serial++;sendSerial++;badgeSequence++;busy=false;slots=[];managedResult=null;
  ['qxSpecAvailable','qxSpecMine','qxSpecOffers','qxSpecInbox','qxSpecProgramRows','qxSpecAssigned'].forEach(id=>{if($(id))$(id).textContent=''});
  ['qxSpecManage','qxSpecBid'].forEach(id=>{if($(id)?.open)$(id).close()});
 }
 function mount(hooks){
  h=hooks;
  const section=document.createElement('section');section.className='panel qx-specialist-pane';
  section.innerHTML='<h3>Mi programa publicado</h3><div class="table-wrap"><table><thead><tr><th>Fecha</th><th>Hora</th><th>Quirófano</th><th>Paciente</th><th>Procedimiento</th></tr></thead><tbody id="qxSpecProgramRows"></tbody></table></div>';
  const assigned=document.createElement('section');assigned.className='panel qx-specialist-pane';
  assigned.innerHTML='<h3>Mis pacientes asignados</h3><div id="qxSpecAssigned"></div>';
  $('view-especialistas').append(assigned,section);
  $('qxSpecAvailable').closest('table').tHead.rows[0].deleteCell(1);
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
  const panel=document.createElement('fieldset'),selectAll=document.createElement('button'),datesList=document.createElement('div');
  const legend=document.createElement('legend');legend.textContent='Fechas disponibles con ese horario';panel.append(legend);
  panel.style.cssText='grid-column:1/-1;width:100%;min-width:0;border:1px solid var(--line);border-radius:8px;padding:.7rem';
  selectAll.type='button';selectAll.className='btn soft sm';selectAll.textContent='Seleccionar todas';
  datesList.style.cssText='display:grid;grid-template-columns:repeat(auto-fit,minmax(9rem,1fr));gap:.45rem;margin-top:.65rem';
  panel.append(selectAll,datesList);$('qxSpecSendBid').before(panel);
  selectAll.onclick=()=>{for(const x of datesList.querySelectorAll('input'))x.checked=true};
  function renderBidDates(first=null){
   const selected=new Set([...datesList.querySelectorAll('input:checked')].map(x=>x.value));
   if(first){selected.clear();selected.add(first);}
   const start=$('qxSpecBidStart').value,end=$('qxSpecBidEnd').value;
   const dates=start<end?[...new Set(slots.filter(r=>r.start<=start&&r.end>=end).map(r=>r.date))].sort():[];
   datesList.replaceChildren(...dates.map(day=>{
    const label=document.createElement('label'),input=document.createElement('input');
    input.type='checkbox';input.value=day;input.checked=selected.has(day);input.style.cssText='min-height:0;width:auto';
    label.style.cssText='display:flex;gap:.35rem;align-items:center';label.append(input,document.createTextNode(date(day)));return label;
   }));
   if(!dates.length)datesList.textContent='No hay fechas para ese horario.';
   selectAll.disabled=!dates.length;
  }
  for(const id of ['qxSpecBidStart','qxSpecBidEnd'])$(id).addEventListener('input',()=>renderBidDates());
  $('qxSpecAvailable').onclick=(event)=>{
   const button=event.target.closest('[data-bid]');if(!button)return;
   const r=slots[Number(button.dataset.bid)];if(!r)return;
   const dlg=$('qxSpecBid');dlg._slot=r;
   setText('qxSpecBidWhen','Escoge el horario y marca las fechas.');setText('qxSpecBidStatus','');
   for(const [id,value] of [['qxSpecBidStart',r.start],['qxSpecBidEnd',r.end]]){
    const field=$(id);field.removeAttribute('min');field.removeAttribute('max');field.value=value;
   }
   renderBidDates(r.date);dlg.showModal();
  };
  $('qxSpecBidForm').onsubmit=event=>{
   event.preventDefault();const dlg=$('qxSpecBid'),r=dlg._slot;if(!r)return;
   const dates=[...datesList.querySelectorAll('input:checked')].map(x=>x.value);
   if(!dates.length){setText('qxSpecBidStatus','Selecciona al menos una fecha.');return;}
   act($('qxSpecSendBid'),'requests',{dates,start:$('qxSpecBidStart').value,end:$('qxSpecBidEnd').value},result=>{
    dlg.close();h.alert(result.created?result.created+(result.created===1?' solicitud enviada.':' solicitudes enviadas.'):'Esas fechas ya tienen solicitud pendiente.');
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
   const button=event.target.closest('[data-cancel-request]');if(!button)return;
   const reason=window.prompt('Motivo de la cancelación (máximo 240 caracteres):');if(reason===null)return;
   if(!reason.trim()||reason.trim().length>240){setText('qxSpecStatus','Escribe un motivo de hasta 240 caracteres.');return;}
   act(button,'cancel-request',{id:button.dataset.cancelRequest,reason:reason.trim()},()=>h.alert('Solicitud de cancelación enviada. El turno sigue vigente hasta que Programación la apruebe.'));
  };
  $('qxSpecInbox').onclick=event=>{
   const button=event.target.closest('[data-decision]');if(!button)return;
   const {decision:action,id,kind}=button.dataset,room=button.closest('tr').querySelector('select')?.value;
   if(kind==='decision'&&action==='approve'&&!room){setText('qxSpecManageStatus','Selecciona el quirófano para aprobar el turno.');return;}
   let reason='';
   if(action==='reject'||kind==='cancel-decision'){
    const answer=window.prompt((action==='reject'?'Motivo del rechazo':'Observación de aprobación')+' (opcional):');
    if(answer===null)return;reason=answer.trim();
    if(reason.length>240){setText('qxSpecManageStatus','La observación admite hasta 240 caracteres.');return;}
   }
   act(button,kind,{id,action,room,reason},()=>{h.refreshGrid();});
  };
  document.querySelectorAll('[data-qx-specialist-dismiss]').forEach(b=>b.onclick=()=>$(b.dataset.qxSpecialistDismiss).close());
  bindUserModal();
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
