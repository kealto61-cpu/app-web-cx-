(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const endpoint='/api/specialists/';
 let h,serial=0,sendSerial=0,section=null,slots=[],busy=false;
 const setText=(id,value)=>{$(id).textContent=value};
 const monthNow=()=>new Date().toLocaleDateString('en-CA',{timeZone:'America/Bogota'}).slice(0,7);
 const pill=(v)=>'<span class="qx-specialist-pill" data-approval="'+h.esc(v)+'">'+h.esc(v)+'</span>';
 const date=(v)=>new Date(v+'T12:00:00Z').toLocaleDateString('es-CO',{weekday:'short',day:'numeric',month:'short',timeZone:'UTC'});
 const period=r=>h.esc(r.start)+'–'+h.esc(r.end);
 const empty=(n,text)=>'<tr><td colspan="'+n+'">'+text+'</td></tr>';
 const safe=(r,k)=>h.esc(r[k]??'');
 async function load(){
  const mode=section;if(!mode)return;
  const key=++serial,month=$(mode==='manage'?'qxSpecManageMonth':'qxSpecMonth').value;
  const status=mode==='manage'?'qxSpecManageStatus':'qxSpecStatus';
  if(!/^\d{4}-\d{2}$/.test(month)){setText(status,'Selecciona un mes.');return}
  setText(status,'Cargando…');
  try{
   const result=await h.api(endpoint+'availability?month='+encodeURIComponent(month));
   if(key!==serial||mode!==section)return;
   if(mode==='manage'){
    const select=$('qxSpecOfferRoom'),saved=select.value;
    select.innerHTML=(result.rooms||[]).map(v=>'<option>'+h.esc(v)+'</option>').join('');
    if((result.rooms||[]).includes(saved))select.value=saved;
    const chosen=$('qxSpecOfferDate');chosen.min=result.today;
    if(!chosen.value||chosen.value.slice(0,7)!==month)chosen.value=month===result.today.slice(0,7)?result.today:month+'-01';
    $('qxSpecOffers').innerHTML=result.slots.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td>'+(r.open?'<button type="button" class="btn soft sm" data-close-offer="'+safe(r,'id')+'">Cerrar franja</button>':'Cerrada')+'</td></tr>').join('')||empty(4,'Sin franjas configuradas.');
    $('qxSpecInbox').innerHTML=result.requests.map(r=>'<tr><td><b>'+safe(r,'specialist')+'</b><small>'+safe(r,'specialty')+'</small></td><td>'+h.esc(date(r.date))+' · '+safe(r,'room')+'<small>'+period(r)+'</small></td><td>'+pill(r.status)+(r.reason?'<small>'+safe(r,'reason')+'</small>':'')+'</td><td>'+(r.status==='PENDIENTE'?'<div class="qx-spec-row-actions"><button type="button" class="btn sm" data-decision="approve" data-id="'+safe(r,'id')+'">Aprobar</button><button type="button" class="btn soft sm" data-decision="reject" data-id="'+safe(r,'id')+'">Rechazar</button></div>':'—')+'</td></tr>').join('')||empty(4,'Sin solicitudes.');
   }else{
    slots=result.slots;
    $('qxSpecAvailable').innerHTML=slots.map((r,i)=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td><button type="button" class="btn sm" data-bid="'+i+'">Postularme</button></td></tr>').join('')||empty(4,'No hay horarios disponibles para este mes.');
    $('qxSpecMine').innerHTML=result.requests.map(r=>'<tr><td>'+h.esc(date(r.date))+'</td><td>'+safe(r,'room')+'</td><td>'+period(r)+'</td><td>'+pill(r.status)+(r.reason?'<small>'+safe(r,'reason')+'</small>':'')+'</td></tr>').join('')||empty(4,'Aún no tienes solicitudes.');
   }
   setText(status,'');
  }catch(error){if(key===serial)setText(status,error.message)}
 }
 async function act(button,path,body,after){
  if(busy)return;busy=true;const current=++sendSerial,mode=section;
  const status=mode==='manage'?'qxSpecManageStatus':'qxSpecBidStatus';
  button.disabled=true;setText(status,'Guardando…');
  try{
   await h.api(endpoint+path,{method:'POST',body:JSON.stringify(body)});
   if(current!==sendSerial)return;
   if(after)after();await load();
  }catch(error){if(current!==sendSerial)return;
   if(path==='decision'){await load();setText(status,error.message)}else setText(status,error.message)
  }finally{button.disabled=false;if(current===sendSerial)busy=false}
 }
 function enter(){if(section!=='self'){$('qxSpecMonth').value=monthNow();section='self'}load()}
 function manage(){
  section='manage';$('qxSpecManageMonth').value=$('programMonth').value||monthNow();
  $('qxSpecManage').showModal();load();
 }
 function clear(){
  section=null;serial++;sendSerial++;busy=false;slots=[];
  ['qxSpecAvailable','qxSpecMine','qxSpecOffers','qxSpecInbox'].forEach(id=>{if($(id))$(id).textContent=''});
  ['qxSpecManage','qxSpecBid'].forEach(id=>{if($(id)?.open)$(id).close()});
 }
 function mount(hooks){
  h=hooks;
  $('qxSpecMonth').onchange=load;$('qxSpecManageMonth').onchange=load;$('qxSpecManageRefresh').onclick=load;
  $('qxSpecManageOpen').onclick=manage;
  $('qxSpecManage').onclose=()=>{if(section==='manage'){section=null;serial++}};
  $('qxSpecAvailable').onclick=(event)=>{
   const button=event.target.closest('[data-bid]');if(!button)return;
   const r=slots[Number(button.dataset.bid)];if(!r)return;
   const dlg=$('qxSpecBid');dlg._slot=r;
   setText('qxSpecBidWhen',date(r.date)+' · '+r.room);setText('qxSpecBidStatus','');
   for(const [id,value] of [['qxSpecBidStart',r.start],['qxSpecBidEnd',r.end]]){
    const field=$(id);field.min=r.start;field.max=r.end;field.value=value;
   }
   dlg.showModal();
  };
  $('qxSpecBidForm').onsubmit=event=>{
   event.preventDefault();const dlg=$('qxSpecBid'),r=dlg._slot;if(!r)return;
   act($('qxSpecSendBid'),'requests',{offerId:r.id,start:$('qxSpecBidStart').value,end:$('qxSpecBidEnd').value},()=>{dlg.close();h.alert('Solicitud enviada.')});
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
  $('qxSpecInbox').onclick=event=>{
   const b=event.target.closest('[data-decision]');if(!b)return;
   const action=b.dataset.decision;
   if(action==='reject'&&!window.confirm('¿Rechazar esta solicitud?'))return;
   act(b,'decision',{id:b.dataset.id,action},()=>{if(action==='approve'){h.refreshGrid();h.alert('Turno aprobado y agregado a la malla.')}});
  };
  document.querySelectorAll('[data-qx-specialist-dismiss]').forEach(b=>b.onclick=()=>$(b.dataset.qxSpecialistDismiss).close());
 }
 window.QxSpecialistAvailability={mount,enter,clear};
})();
