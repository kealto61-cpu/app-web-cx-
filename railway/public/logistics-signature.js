(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 let api,epoch=0,revision=0,drawn=false,working=false,signed='',stroke=null,dialog,form,pad,ctx;
 function clear(){
  epoch++;revision++;stroke=null;drawn=false;working=false;signed='';
  if(!dialog)return;
  if(dialog.open)dialog.close();
  form.reset();ctx.clearRect(0,0,pad.width,pad.height);$('qxSignStatus').textContent='';$('qxSignSave').disabled=true;
 }
 function paint(image){
  const w=image.width,h=image.height,z=Math.min(pad.width/w,pad.height/h);
  ctx.clearRect(0,0,pad.width,pad.height);ctx.drawImage(image,(pad.width-w*z)/2,(pad.height-h*z)/2,w*z,h*z);
 }
 async function open(){
  if(!dialog||dialog.open)return;
  clear();const current=epoch;dialog.showModal();$('qxSignStatus').textContent='Cargando…';
  try{
   const {signature}=await api('/api/logistics-signature');if(epoch!==current||!dialog.open)return;
   if(signature){
    for(const k of ['name','document','job'])form.elements.namedItem(k).value=signature[k]||'';
    signed=signature.png;
    const img=new Image(),rev=revision;img.onload=()=>{if(epoch===current&&revision===rev&&dialog.open)paint(img)};img.src='data:image/png;base64,'+signed;
   }
   $('qxSignStatus').textContent='';$('qxSignSave').disabled=false;
  }catch(e){if(epoch===current)$('qxSignStatus').textContent=e.message}
 }
 function mount(o){
  api=o.api;if(dialog)return;
  dialog=document.createElement('dialog');dialog.id='qxSignatureDialog';dialog.setAttribute('aria-labelledby','qxSignatureTitle');
  dialog.innerHTML='<form id="qxSignatureForm"><div class="qx-catalog-heading"><h3 id="qxSignatureTitle">Mi firma de logística</h3><button type="button" class="btn soft" id="qxSignClose">Cerrar</button></div><div class="program-fields"><label class="field">Nombre completo<input name="name" maxlength="160" required></label><label class="field">Documento<input name="document" maxlength="40" required></label><label class="field">Cargo<input name="job" maxlength="120" required></label></div><label>Dibuja tu firma o carga una imagen.</label><canvas id="qxSignPad" width="500" height="165" aria-label="Área para firmar"></canvas><div class="program-tabbar"><label>Imagen <input id="qxSignFile" type="file" accept="image/png,image/jpeg,image/webp"></label><button type="button" class="btn soft" id="qxSignErase">Limpiar</button></div><p id="qxSignStatus" role="status"></p><div class="modal-actions"><button type="submit" class="btn" id="qxSignSave" disabled>Guardar firma</button></div></form>';
  document.body.append(dialog);form=$('qxSignatureForm');pad=$('qxSignPad');ctx=pad.getContext('2d');
  const coords=e=>{const b=pad.getBoundingClientRect();return [(e.clientX-b.left)*pad.width/b.width,(e.clientY-b.top)*pad.height/b.height]};
  pad.onpointerdown=e=>{
   if(working||stroke||e.button!==0)return;
   revision++;if(!drawn)ctx.clearRect(0,0,pad.width,pad.height);drawn=true;signed='';
   const xy=coords(e);stroke={id:e.pointerId,xy};pad.setPointerCapture(e.pointerId);
   ctx.fillStyle='#16252d';ctx.beginPath();ctx.arc(...xy,2,0,Math.PI*2);ctx.fill();
  };
  pad.onpointermove=e=>{if(stroke?.id!==e.pointerId)return;const xy=coords(e);ctx.strokeStyle='#16252d';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(...stroke.xy);ctx.lineTo(...xy);ctx.stroke();stroke.xy=xy};
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{if(stroke?.id===e.pointerId)stroke=null};
  $('qxSignErase').onclick=()=>{if(!working){revision++;drawn=false;signed='';ctx.clearRect(0,0,pad.width,pad.height);$('qxSignFile').value=''}};
  $('qxSignClose').onclick=()=>dialog.close();dialog.addEventListener('close',()=>{if(!dialog.open)clear()});
  $('qxSignFile').onchange=async e=>{
   const file=e.target.files?.[0],ref=epoch,rev=++revision;if(!file||working)return;let bitmap;
   try{
    if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>2000000)throw Error('Usa PNG, JPG o WebP de hasta 2 MB.');
    bitmap=await createImageBitmap(file);if(epoch!==ref||revision!==rev||!dialog.open||working)return;
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>16000000)throw Error('La imagen de la firma es demasiado grande.');
    paint(bitmap);drawn=true;signed='';$('qxSignStatus').textContent='Imagen lista.';
   }catch(error){if(epoch===ref&&revision===rev&&dialog.open)$('qxSignStatus').textContent=error.message}
   finally{bitmap?.close()}
  };
  form.onsubmit=async e=>{
   e.preventDefault();const ref=epoch,btn=$('qxSignSave');if(working||btn.disabled)return;
   const values=Object.fromEntries(new FormData(form));values.png=drawn?pad.toDataURL('image/png').split(',')[1]:signed;
   if(!values.png){$('qxSignStatus').textContent='Dibuja o carga tu firma.';return}
   working=true;btn.disabled=true;
   try{await api('/api/logistics-signature',{method:'POST',body:JSON.stringify(values)});if(ref===epoch&&dialog.open)$('qxSignStatus').textContent='Firma guardada.'}
   catch(error){if(ref===epoch)$('qxSignStatus').textContent=error.message}
   finally{if(ref===epoch){working=false;btn.disabled=false}}
  };
 }
 window.QxLogisticsSignature={mount,open,clear};
})();
