(() => {
 'use strict';
 const elt=(tag,text,cls)=>{const e=document.createElement(tag);if(text)e.textContent=text;if(cls)e.className=cls;return e;};
 let api,epoch=0;
 function clear(){epoch++;}
 function open(){window.QxAccountSecurity?.openProfile?.(true);}
 async function embed(section,profile){
  const generation=++epoch,current=()=>generation===epoch&&section.isConnected;
  const pad=elt('canvas');pad.id='qxSignPad';pad.width=500;pad.height=165;pad.setAttribute('aria-label','Área para dibujar la firma');
  section.append(pad);
  const ctx=pad.getContext('2d');
  const identity=elt('div','','qx-profile-sign-identity');identity.setAttribute('aria-label','Datos que acompañan la firma');
  identity.append(elt('strong',profile.name||'Nombre sin registrar'),elt('span',[profile.documentType,profile.document].filter(Boolean).join(' ')||'Documento sin registrar'),elt('span',profile.job||'Cargo sin registrar'),elt('small','Fecha y hora se registran al firmar.'));
  section.append(identity);
  if(!profile.documentType||!profile.document||!profile.job)section.append(elt('p','El administrador debe completar los datos que faltan para usar la firma en solicitudes.','muted'));
  const controls=elt('div','','qx-profile-buttons'),file=elt('input'),fileLabel=elt('label','Subir PNG','btn soft sm qx-profile-file');
  file.type='file';file.id='qxSignFile';file.accept='image/png';fileLabel.append(file);controls.append(fileLabel);
  const reset=elt('button','Limpiar','btn soft sm'),save=elt('button','Guardar firma','btn sm'),status=elt('p','','qx-profile-status');
  reset.type=save.type='button';save.disabled=true;status.setAttribute('role','status');controls.append(reset,save);section.append(controls,status);
  let drawn=false,working=false,stroke=null,revision=0;
  const coords=e=>{const r=pad.getBoundingClientRect();return [(e.clientX-r.left)*pad.width/r.width,(e.clientY-r.top)*pad.height/r.height];};
  const paint=image=>{const w=image.width,h=image.height,z=Math.min(pad.width/w,pad.height/h);ctx.clearRect(0,0,pad.width,pad.height);ctx.drawImage(image,(pad.width-w*z)/2,(pad.height-h*z)/2,w*z,h*z);};
  pad.onpointerdown=e=>{
   if(!current()||working||stroke||e.button!==0)return;
   revision++;if(!drawn)ctx.clearRect(0,0,pad.width,pad.height);drawn=true;save.disabled=false;
   const xy=coords(e);stroke={id:e.pointerId,xy};pad.setPointerCapture(e.pointerId);ctx.fillStyle='#16252d';ctx.beginPath();ctx.arc(...xy,2,0,Math.PI*2);ctx.fill();
  };
  pad.onpointermove=e=>{if(stroke?.id!==e.pointerId)return;const xy=coords(e);ctx.strokeStyle='#16252d';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';ctx.beginPath();ctx.moveTo(...stroke.xy);ctx.lineTo(...xy);ctx.stroke();stroke.xy=xy;};
  pad.onpointerup=pad.onpointercancel=pad.onlostpointercapture=e=>{if(stroke?.id===e.pointerId)stroke=null;};
  reset.onclick=()=>{if(!working){revision++;drawn=false;save.disabled=true;ctx.clearRect(0,0,pad.width,pad.height);file.value='';status.textContent='Dibuja o sube una firma nueva.';}};
  file.onchange=async()=>{
   const picked=file.files?.[0],rev=++revision;if(!picked||working)return;let bitmap;
   try{
    if(picked.type!=='image/png'||picked.size>2000000)throw Error('Sube un archivo PNG de hasta 2 MB.');
    bitmap=await createImageBitmap(picked);if(!current()||rev!==revision||working)return;
    if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>16000000)throw Error('La imagen es demasiado grande.');
    paint(bitmap);drawn=true;save.disabled=false;status.textContent='Firma lista para guardar.';
   }catch(error){if(current()&&rev===revision)status.textContent=error.message;}
   finally{bitmap?.close();}
  };
  save.onclick=async()=>{
   if(!drawn||working||!current())return;working=true;save.disabled=true;
   try{
    await api('/api/account/profile-signature',{method:'POST',body:JSON.stringify({png:pad.toDataURL('image/png').split(',')[1]})});
    if(current()){drawn=false;status.textContent='Firma guardada.';}
   }catch(error){if(current())status.textContent=error.message;}
   finally{if(current()){working=false;save.disabled=!drawn;}}
  };
  try{
   const {signature}=await api('/api/account/profile-signature');if(!signature?.png||!current()||revision)return;
   const img=new Image();img.onload=()=>{if(current()&&!revision)paint(img);};img.src='data:image/png;base64,'+signature.png;
  }catch(error){if(current()&&!revision)status.textContent=error.message;}
 }
 window.QxLogisticsSignature={mount:o=>{api=o.api;},open,embed,clear};
})();
