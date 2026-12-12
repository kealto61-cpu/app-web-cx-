(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const titles={COMPRAS:'Órdenes de compra',CENTRAL:'Equipos para Central de Esterilización'};
 let request,dialog,category='',plan=null,seq=0,saving=false;
 const el=(tag,value)=>{const n=document.createElement(tag);if(value!==undefined)n.textContent=value??'';return n};
 async function load(){
  const n=++seq,day=$('date').value,kind=category;
  plan=null;$('qxBatchStatus').textContent='Cargando…';$('qxBatchRows').replaceChildren();$('qxBatchSend').disabled=true;
  try{
   const reply=await request('/api/pharmacy/batch?'+new URLSearchParams({day,category:kind}));
   if(n!==seq||!dialog.open)return;
   plan={...reply,day,category:kind};
   $('qxBatchStatus').textContent=reply.cases.length?reply.cases.length+' casos con requerimientos · '+day:'No hay requerimientos para este destino el '+day+'.';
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
  dialog=el('dialog');dialog.id='qxBatchDialog';dialog.setAttribute('aria-labelledby','qxBatchTitle');
  dialog.innerHTML='<div class="qx-catalog-heading"><h3 id="qxBatchTitle"></h3><button type="button" class="btn soft" id="qxBatchClose">Cerrar</button></div><p id="qxBatchStatus" role="status"></p><ul id="qxBatchRows"></ul><div class="modal-actions"><button type="button" class="btn soft" id="qxBatchReload">Actualizar</button><button type="button" class="btn" id="qxBatchSend" disabled>Firmar y enviar lote</button></div>';
  document.body.append(dialog);$('qxBatchClose').onclick=()=>dialog.close();$('qxBatchReload').onclick=()=>{if(!saving)void load()};
  dialog.addEventListener('close',()=>{if(!dialog.open)clear()});
  $('qxBatchPurchases').onclick=()=>open('COMPRAS');$('qxBatchCentral').onclick=()=>open('CENTRAL');
  $('qxBatchSignature').onclick=()=>window.QxLogisticsSignature.open();
  $('qxBatchSend').onclick=async()=>{
   const ref=plan,n=seq;if(!ref||saving||ref.day!==$('date').value){void load();return;}
   saving=true;$('qxBatchSend').disabled=true;
   try{
    const res=await request('/api/pharmacy/batch',{method:'POST',body:JSON.stringify({day:ref.day,category:ref.category,token:ref.token})});
    if(n!==seq||!dialog.open)return;
    $('qxBatchStatus').textContent=res.sent?'Lote firmado y enviado: '+res.sent+' casos.':'No hay cambios nuevos para enviar.';
    plan=null;
   }catch(e){if(n===seq&&dialog.open)$('qxBatchStatus').textContent=e.message}
   finally{if(n===seq){saving=false;$('qxBatchSend').disabled=!plan}}
  };
 }
 window.QxLogisticsBatches={mount,clear};
})();
