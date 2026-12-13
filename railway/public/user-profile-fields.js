(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const role=q('uRole'),documentInput=q('uDocument'),photo=q('uProfileSignature'),remove=q('uRemoveProfileSignature'),notice=q('uProfileSignatureStatus');
 if(!role||!documentInput||!photo)return;
 const administrative=new Set(['SUPERADMIN','ADMIN','ADMINISTRADOR','ADMINISTRATIVO','COORDINADOR','PROGRAMACION','PROGRAMADOR','COMPRAS','FARMACIA','CENTRAL_ESTERILIZACION']);
 const medical=new Set(['ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
 const typeField=document.createElement('label');typeField.id='uDocumentTypeField';typeField.className='field hidden';
 typeField.innerHTML='<span>Tipo de documento *</span><select id="uDocumentType" aria-label="Tipo de documento"><option value="">Selecciona</option><option value="CC">Cédula de ciudadanía</option><option value="CE">Cédula de extranjería</option><option value="TI">Tarjeta de identidad</option><option value="PA">Pasaporte</option><option value="PPT">Permiso por Protección Temporal</option><option value="PEP">Permiso Especial de Permanencia</option><option value="RC">Registro civil</option><option value="OT">Otro documento</option></select>';
 q('uDocumentField').before(typeField);
 const type=q('uDocumentType');
 const deactivate=document.createElement('button');deactivate.type='button';deactivate.id='uDeactivate';deactivate.className='btn red hidden';deactivate.textContent='Desactivar perfil';
 q('saveUserBtn').before(deactivate);
 let saved=null,originalDocument='';
 deactivate.addEventListener('click',async()=>{
  const target=saved,save=q('saveUserBtn');
  if(!target?.id||deactivate.disabled||save.disabled||String(target.estado).toUpperCase()!=='ACTIVO')return;
  if(!window.confirm('¿Desactivar el perfil de '+(target.nombre||target.usuario)+'? Se cerrará su acceso.'))return;
  deactivate.disabled=true;save.disabled=true;
  try{
   await api('/api/users/update',{method:'POST',body:JSON.stringify({id:target.id,estado:'INACTIVO'})});
   if(saved===target)closeModal('userModal');
   await loadUsersAdmin();appAlert('Perfil desactivado.');
  }catch(error){appAlert(error.message,'error');}
  finally{deactivate.disabled=false;save.disabled=false;}
 });
 const scope=()=>({admin:administrative.has(role.value),requires:administrative.has(role.value)||medical.has(role.value)});
 function refresh(){
  const {admin,requires}=scope();
  deactivate.classList.toggle('hidden',String(saved?.estado||'').toUpperCase()!=='ACTIVO');
  q('uProfileSignatureField').classList.toggle('hidden',!admin);
  q('uDocumentField').classList.remove('hidden');typeField.classList.remove('hidden');
  typeField.querySelector('span').textContent=requires?'Tipo de documento *':'Tipo de documento';
  q('uDocumentField').querySelector('label').textContent=requires?'Número de documento *':'Número de documento';
  remove.parentElement.classList.toggle('hidden',!admin||!saved?.hasProfileSignature);
  if(!admin){photo.value='';remove.checked=false;}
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
  open(user,identity){saved=user;type.value=identity?.documentType||'';originalDocument=identity?.document||'';documentInput.value=originalDocument;photo.value='';remove.checked=false;refresh();},
  async values(){
   const {admin,requires}=scope(),doc=documentInput.value.trim(),out={};
   if(requires&&!doc&&!saved?.hasDocument&&(!saved||saved.rol!==role.value))throw Error('Digita el documento.');
   if(doc||type.value||(requires&&saved?.hasDocument)){
    if(!type.value)throw Error('Selecciona el tipo de documento.');
    if(!doc&&!saved?.hasDocument)throw Error('Digita el número de documento.');
    out.documentType=type.value;
   }
   if(doc&&doc!==originalDocument){if(!/^[\p{L}\d][\p{L}\d.-]{2,39}$/u.test(doc))throw Error('Digita un número de documento válido.');out.document=doc;}
   if(admin&&photo.files[0]&&remove.checked)throw Error('Para reemplazar la firma, quita la selección «Quitar firma guardada».');
   if(admin&&photo.files[0])out.profileSignature=await toSignature(photo.files[0]);
   if(admin&&remove.checked)out.profileSignature=null;
   return out;
  },
  clear(){originalDocument='';photo.value='';type.value='';documentInput.value='';remove.checked=false;}
 };
})();
