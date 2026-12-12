(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const role=q('uRole'),documentInput=q('uDocument'),photo=q('uProfileSignature'),remove=q('uRemoveProfileSignature'),notice=q('uProfileSignatureStatus');
 if(!role||!documentInput||!photo)return;
 const administrative=new Set(['SUPERADMIN','ADMIN','ADMINISTRADOR','ADMINISTRATIVO','COORDINADOR','PROGRAMACION','PROGRAMADOR','COMPRAS','FARMACIA','CENTRAL_ESTERILIZACION']);
 const medical=new Set(['ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
 let saved=null;
 const scope=()=>({admin:administrative.has(role.value),requires:administrative.has(role.value)||medical.has(role.value)});
 function refresh(){
  const {admin,requires}=scope();
  q('uProfileSignatureField').classList.toggle('hidden',!admin);
  q('uDocumentField').classList.toggle('hidden',!requires);
  remove.parentElement.classList.toggle('hidden',!admin||!saved?.hasProfileSignature);
  if(!admin){photo.value='';remove.checked=false;}
  if(!requires)documentInput.value='';
  documentInput.placeholder=saved?.hasDocument?'Documento registrado':'Digita el número';
  notice.textContent=saved?.hasProfileSignature?'Firma registrada':'PNG, JPG o WEBP';
 }
 role.addEventListener('change',refresh);
 document.querySelectorAll('[data-close="userModal"]').forEach(el=>el.addEventListener('click',()=>{photo.value='';documentInput.value='';remove.checked=false;}));
 async function toSignature(file){
  if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>3*1024*1024)throw Error('Usa PNG, JPG o WEBP de hasta 3 MB.');
  const image=await createImageBitmap(file);
  try{
   const factor=Math.min(1,550/image.width,220/image.height);
   const canvas=document.createElement('canvas');canvas.width=Math.max(1,Math.round(image.width*factor));canvas.height=Math.max(1,Math.round(image.height*factor));
   const ctx=canvas.getContext('2d');if(!ctx)throw Error('No fue posible leer la firma.');
   ctx.drawImage(image,0,0,canvas.width,canvas.height);
   const raw=canvas.toDataURL('image/png').split(',')[1];
   if(!raw||raw.length>350000)throw Error('La firma pesa demasiado. Prueba una imagen más simple.');
   return raw;
  }finally{image.close?.();}
 }
 window.QxUserProfileFields={
  open(user){saved=user;documentInput.value='';photo.value='';remove.checked=false;refresh();},
  async values(){
   const {admin,requires}=scope(),doc=documentInput.value.trim(),out={};
   if(requires&&!doc&&!saved?.hasDocument&&(!saved||saved.rol!==role.value))throw Error('Digita el documento.');
   if(requires&&doc){if(!/^[\p{L}\d][\p{L}\d.-]{2,39}$/u.test(doc))throw Error('Digita un número de documento válido.');out.document=doc;}
   if(admin&&photo.files[0]&&remove.checked)throw Error('Para reemplazar la firma, quita la selección «Quitar firma guardada».');
   if(admin&&photo.files[0])out.profileSignature=await toSignature(photo.files[0]);
   if(admin&&remove.checked)out.profileSignature=null;
   return out;
  },
  clear(){photo.value='';documentInput.value='';remove.checked=false;}
 };
})();
