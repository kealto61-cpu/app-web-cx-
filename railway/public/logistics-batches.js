(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const titles={COMPRAS:'Solicitudes de compra',CENTRAL:'Solicitudes de instrumental y equipos',INSUMOS:'Solicitudes de insumos'};
 let request,dialog,category='',plan=null,seq=0,saving=false;
 const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value??'';return n};
 async function load(){
  const n=++seq,day=$('date').value,kind=category;
  plan=null;$('qxBatchStatus').textContent='Cargando…';$('qxBatchRows').replaceChildren();$('qxBatchSend').disabled=true;
  try{
   const reply=await request('/api/pharmacy/batch?'+new URLSearchParams({day,category:kind,publishedOnly:'true',savedOnly:'true'}));
   if(n!==seq||!dialog.open)return;
   plan={...reply,day,category:kind,site:window.QxSites?.siteId()||''};
   $('qxBatchStatus').textContent=reply.cases.length?reply.cases.length+' casos con requerimientos · '+day:(reply.published?'No hay requerimientos para este destino el '+day+'.':'Publica el programa de esta fecha primero.');
   for(const row of reply.cases){
    const card=el('li'),head=el('strong',[row.schedule.hour,row.schedule.room,row.schedule.procedure].filter(Boolean).join(' · ')),list=el('ul');
    for(const item of row.items)list.append(el('li',[item.description,item.specification,item.quantity?item.quantity+' '+item.unit:''].filter(Boolean).join(' · ')));
    card.append(head,el('small',row.id),list);$('qxBatchRows').append(card);
   }
   $('qxBatchSend').disabled=!reply.cases.length;
  }catch(e){if(n===seq&&dialog.open)$('qxBatchStatus').textContent=e.message;}
 }
 function open(kind){
  category=kind;$('qxBatchTitle').textContent=titles[kind];if(!dialog.open)dialog.showModal();void load();
 }
 function clear(){
  seq++;plan=null;category='';saving=false;if(dialog?.open)dialog.close();$('qxBatchRows')?.replaceChildren();
 }
 function mount(o){
  request=o.api;
  const active=new Set();
  const site=()=>window.QxSites?.siteId()||'';
  for(const button of document.querySelectorAll('[data-qx-send-batch]'))button.onclick=async()=>{
   const kind=button.dataset.qxSendBatch,day=$('date').value,at=site(),key=[at,day,kind].join('|');
   if(!day||active.has(key)||button.disabled)return;
   active.add(key);button.disabled=true;
   try{
    const params={day,category:kind,publishedOnly:true,savedOnly:true};
    const plan=await request('/api/pharmacy/batch?'+new URLSearchParams(params));
    if(at!==site()||day!==$('date').value)return;
    if(!plan.published){o.alert('Publica el programa de esa fecha primero.');return;}
    if(!plan.cases.length){o.alert('No hay solicitudes diligenciadas y guardadas para este destino.');return;}
    const res=await request('/api/pharmacy/batch',{method:'POST',body:JSON.stringify({...params,token:plan.token})});
    if(at===site()&&day===$('date').value)o.alert(res.sent?'Solicitudes firmadas y enviadas: '+res.sent+' casos.':'Estas solicitudes ya se habían enviado.','success');
   }catch(e){if(at===site()&&day===$('date').value)o.alert(e.message,'error');}
   finally{active.delete(key);button.disabled=false;}
  };
  dialog=el('dialog');dialog.id='qxBatchDialog';dialog.setAttribute('aria-labelledby','qxBatchTitle');
  dialog.innerHTML='<div class="qx-catalog-heading"><h3 id="qxBatchTitle"></h3><button type="button" class="btn soft" id="qxBatchClose">Cerrar</button></div><p id="qxBatchStatus" role="status"></p><ul id="qxBatchRows"></ul><div class="modal-actions"><button type="button" class="btn soft" id="qxBatchReload">Actualizar</button><button type="button" class="btn" id="qxBatchSend" disabled>Firmar y enviar lote</button></div>';
  document.body.append(dialog);$('qxBatchClose').onclick=()=>dialog.close();$('qxBatchReload').onclick=()=>{if(!saving)void load()};
  dialog.addEventListener('close',()=>{if(!dialog.open)clear()});
  $('qxBatchPurchases').onclick=()=>open('COMPRAS');$('qxBatchCentral').onclick=()=>open('CENTRAL');
  $('qxBatchSupplies').onclick=()=>open('INSUMOS');
  $('qxBatchSend').onclick=async()=>{
   const ref=plan,n=seq;if(!ref||saving||ref.day!==$('date').value||ref.site!==site()){void load();return;}
   saving=true;$('qxBatchSend').disabled=true;
   try{
    const res=await request('/api/pharmacy/batch',{method:'POST',body:JSON.stringify({day:ref.day,category:ref.category,publishedOnly:true,savedOnly:true,token:ref.token})});
    if(n!==seq||!dialog.open)return;
    $('qxBatchStatus').textContent=res.sent?'Lote firmado y enviado: '+res.sent+' casos.':'No hay cambios nuevos para enviar.';
    plan=null;
   }catch(e){if(n===seq&&dialog.open)$('qxBatchStatus').textContent=e.message}
   finally{if(n===seq){saving=false;$('qxBatchSend').disabled=!plan}}
  };
 }
 window.QxLogisticsBatches={mount,clear};
})();
