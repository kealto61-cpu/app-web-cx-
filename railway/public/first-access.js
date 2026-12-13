(function(){
 'use strict';
 const q=id=>document.getElementById(id),dialog=q('qxFirstAccessDialog'),receipt=q('qxFirstAccessReceipt'),form=q('qxFirstAccessForm');
 if(!dialog||!receipt||!form)return;
 const status=q('qxFirstAccessStatus'),submit=form.querySelector('button[type=submit]');
 q('qxOpenFirstAccess').onclick=()=>{form.reset();status.textContent='';form.elements.user.value=q('lu').value;dialog.showModal();};
 q('qxCloseFirstAccess').onclick=()=>dialog.close();
 dialog.addEventListener('close',()=>{form.reset();status.textContent='';});
 form.addEventListener('submit',async event=>{
  event.preventDefault();if(submit.disabled)return;
  const values=Object.fromEntries(new FormData(form));if(values.newPin!==values.confirmPin){status.textContent='Los PIN no coinciden.';return;}
  delete values.confirmPin;submit.disabled=true;status.textContent='';
  try{
   const res=await fetch('/api/account/first-access',{method:'POST',headers:{'content-type':'application/json'},credentials:'same-origin',body:JSON.stringify(values)});
   const data=await res.json();if(!res.ok)throw new Error(data.error||'No se pudo activar la cuenta.');
   dialog.close();q('lu').value=values.user;q('le').textContent='Cuenta activada. Ingresa con tu nuevo PIN.';q('lp').focus();
  }catch(error){status.textContent=error.message;}finally{submit.disabled=false;}
 });
 const explicit=new Set(['AUXILIAR','AUXILIAR_ENFERMERIA','AUXILIAR_DE_ENFERMERIA','ENFERMERIA','ENFERMERO','ENFERMERA','OPERADOR','OPERATIVO','ASISTENCIAL','PROGRAMACION','FARMACIA','COMPRAS','CENTRAL_ESTERILIZACION','CENTRAL']);
 const medical=new Set(['ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
 const documentRoles=new Set([...medical,'PROGRAMACION','FARMACIA','COMPRAS','CENTRAL_ESTERILIZACION']);
 const pin=q('uPin'),role=q('uRole'),roleKey=value=>String(value||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase(),roleId=()=>roleKey(role.value);
 const box=document.createElement('section');box.hidden=true;box.style.gridColumn='1 / -1';
 const option=document.createElement('label');option.style.display='block';
 const check=document.createElement('input');check.type='checkbox';check.style.width='auto';option.append(check,' Habilitar primer ingreso con clave institucional');box.append(option);
 const digitsBox=document.createElement('label');digitsBox.className='field';digitsBox.textContent='Últimos cuatro dígitos del documento';
 const digits=document.createElement('input');digits.inputMode='numeric';digits.maxLength=4;digits.autocomplete='off';digitsBox.append(digits);box.append(digitsBox);
 pin.closest('.field').after(box);
 let creating=false;
 function update(){
  const permitted=creating&&(explicit.has(roleId())||medical.has(roleId()));
  box.hidden=!permitted;
  if(!permitted){digits.value='';}
  const use=permitted&&check.checked;
  digitsBox.hidden=!use||documentRoles.has(roleId());pin.disabled=use;
  if(creating)pin.closest('.field').classList.toggle('hidden',use);
 }
 check.addEventListener('change',update);role.addEventListener('change',update);
 const resetAutoBox=q('rpAutoField'),resetAuto=q('rpAuto'),resetLastFour=q('rpLastFour'),resetPin=q('rpPin');
 let resetUser=null;
 const canResetAuto=()=>Boolean(resetUser&&resetUser.estado!=='INACTIVO'&&(resetUser.firstAccessEligible===true||explicit.has(roleKey(resetUser.rol))||medical.has(roleKey(resetUser.rol))));
 function updateReset(){
  const allowed=canResetAuto(), automatic=allowed&&resetAuto.checked;
  resetAutoBox.hidden=!allowed;resetAutoBox.classList.toggle('hidden',!allowed);
  q('saveResetPinBtn').textContent=automatic?'Generar acceso':'Guardar nuevo PIN';
  q('rpForce').closest('.field').classList.toggle('hidden',automatic);
  resetPin.disabled=automatic;resetPin.closest('.field').classList.toggle('hidden',automatic);
  const needsDigits=automatic&&!resetUser?.hasDocument;
  resetLastFour.disabled=!needsDigits;resetLastFour.closest('.field').classList.toggle('hidden',!needsDigits);
 }
 resetAuto.addEventListener('change',updateReset);
 const receiptData=q('qxFirstAccessReceiptData');
 q('qxCloseFirstAccessReceipt').onclick=()=>receipt.close();
 receipt.addEventListener('close',()=>receiptData.replaceChildren());
 window.QxFirstAccess={
  configureReset(user){
   resetUser=user;resetAuto.checked=canResetAuto();resetLastFour.value='';updateReset();
  },
  resetFields(){
   if(!canResetAuto()||!resetAuto.checked)return {};
   if(resetUser.hasDocument)return {firstAccess:true};
   if(!/^\d{4}$/.test(resetLastFour.value))throw Error('Escribe exactamente los últimos cuatro dígitos.');
   return {firstAccess:true,lastFour:resetLastFour.value};
  },
  configureAdmin(value){creating=value;check.checked=Boolean(value);digits.value='';queueMicrotask(update);},
  adminFields(){
   if(box.hidden||!check.checked)return {};
   if(documentRoles.has(roleId())){
    if(!/\d{4}$/.test(q('uDocument').value.trim()))throw Error('El documento debe terminar en cuatro dígitos para usar la clave institucional.');
    return {firstAccess:true};
   }
   if(!/^\d{4}$/.test(digits.value))throw new Error('Escribe exactamente los últimos cuatro dígitos.');
   return {firstAccess:true,lastFour:digits.value};
  },
  showReceipt({usuario,firstAccess}){
   receiptData.replaceChildren();
   for(const [key,value] of [['Usuario',usuario],['Clave temporal institucional',firstAccess.temporary],['Código de activación',firstAccess.activation],['Vence',new Date(firstAccess.expiresAt).toLocaleString('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'})]]){
    const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=key;description.textContent=value;description.style.overflowWrap='anywhere';receiptData.append(term,description);
   }
   digits.value='';receipt.showModal();
  }
 };
})();
