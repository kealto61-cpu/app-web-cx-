(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const pin=q('uPin'),role=q('uRole'),rpPin=q('rpPin'),rpField=q('rpAutoField'),rpAuto=q('rpAuto'),rpForce=q('rpForce'),rpSave=q('saveResetPinBtn'),receipt=q('qxFirstAccessReceipt'),receiptData=q('qxFirstAccessReceiptData'),close=q('qxCloseFirstAccessReceipt');
 if(!pin||!role||!rpPin||!rpField||!rpAuto||!rpForce||!rpSave||!receipt||!receiptData||!close)return;
 const supported=new Set(['AUXILIAR','AUXILIAR_ENFERMERIA','AUXILIAR_DE_ENFERMERIA','ENFERMERIA','ENFERMERO','ENFERMERA','OPERADOR','OPERATIVO','ASISTENCIAL','GESTOR_ADMINISTRATIVO','PROGRAMACION','FARMACIA','COMPRAS','CENTRAL_ESTERILIZACION','CENTRAL','ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
 const normalizedRole=v=>String(v||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
 const createBox=document.createElement('section');createBox.hidden=true;createBox.style.gridColumn='1 / -1';
 const label=document.createElement('label'),createAuto=document.createElement('input');
 createAuto.id='qxCreateTempPin';createAuto.type='checkbox';createAuto.style.cssText='width:1rem;height:1rem;min-height:0';
 label.append(createAuto,' Generar contraseña de primer ingreso');createBox.append(label);pin.closest('.field').after(createBox);
 let creating=false,resetUser=null;
 const allowedCreate=()=>creating&&supported.has(normalizedRole(role.value));
 const allowedReset=()=>Boolean(resetUser&&resetUser.estado!=='INACTIVO'&&(resetUser.firstAccessEligible===true||supported.has(normalizedRole(resetUser.rol))));
 function refreshCreate(){
  const allowed=allowedCreate(),automatic=allowed&&createAuto.checked;createBox.hidden=!allowed;pin.disabled=automatic;
  if(creating)pin.closest('.field').classList.toggle('hidden',automatic);
 }
 function refreshReset(){
  const allowed=allowedReset(),automatic=allowed&&rpAuto.checked;rpField.hidden=!allowed;rpField.classList.toggle('hidden',!allowed);
  rpPin.disabled=automatic;rpPin.closest('.field').classList.toggle('hidden',automatic);
  rpForce.closest('.field').classList.toggle('hidden',automatic);rpSave.textContent=automatic?'Generar acceso':'Guardar nueva contraseña';
 }
 const rpLabel=rpField.querySelector('label span');if(rpLabel)rpLabel.textContent='Generar contraseña de primer ingreso';
 const rpHint=q('rpAutoHint');if(rpHint)rpHint.textContent='Vence en 24 horas. Úsala una vez para elegir tu contraseña.';
 createAuto.addEventListener('change',refreshCreate);role.addEventListener('change',refreshCreate);rpAuto.addEventListener('change',refreshReset);
 close.onclick=()=>receipt.close();receipt.addEventListener('close',()=>receiptData.replaceChildren());
 window.QxFirstAccess={
  configureReset(user){resetUser=user;rpAuto.checked=allowedReset();refreshReset();},
  resetFields(){return allowedReset()&&rpAuto.checked?{firstAccess:true}:{};},
  configureAdmin(value){creating=value;createAuto.checked=Boolean(value);queueMicrotask(refreshCreate);},
  adminFields(){return allowedCreate()&&createAuto.checked?{firstAccess:true}:{};},
  showReceipt({usuario,firstAccess}){
   if(!firstAccess?.temporary)return;receiptData.replaceChildren();
   const until=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(firstAccess.expiresAt));
   for(const [key,value] of [['Usuario',usuario],['Contraseña de primer ingreso',firstAccess.temporary],['Vence',until]]){
    const term=document.createElement('dt'),description=document.createElement('dd');term.textContent=key;description.textContent=value;description.style.overflowWrap='anywhere';receiptData.append(term,description);
   }receipt.showModal();
  }
 };
})();
