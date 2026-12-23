(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const panel=q('qxAccountDialog');if(!panel)return;
 const form=q('qxAccountForm'),fields=q('qxAccountFields'),status=q('qxAccountStatus'),send=q('qxAccountSend'),choices=q('qxAccountChoices');
 let action=null,signed=false,mustReenter=false,context={},reenter=null,view=0,sessionRevision=0;
 const message=s=>{status.textContent=s||'';};
 const request=async(path,values)=>{
  const res=await fetch('/api/account/'+path,values===undefined?{credentials:'same-origin'}:{
   credentials:'same-origin',method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(values)
  });
  const data=await res.json();
  if(!res.ok)throw new Error(data.error||'No se pudo completar la solicitud.');
  return data;
 };
 function field(name,label,type='text',hint='',optional=false){
  const wrap=document.createElement('label');wrap.className='field';wrap.textContent=label;
  const input=document.createElement('input');
  Object.assign(input,{name,type,required:!optional,maxLength:254,autocomplete:hint||'off'});
  if(name==='user')input.value=q('lu')?.value||'';
  if(name==='newPin'||name==='currentPin')input.maxLength=64;
  wrap.append(input);fields.append(wrap);return input;
 }
 const current=()=>field('currentPin','Contraseña actual','password','current-password');
 const otp=()=>field('otp','Código del autenticador o de respaldo','text','one-time-code');
 function resetView(label){
  view++;fields.classList.remove('qx-profile-sheet');window.QxLogisticsSignature?.clear();q('qxAccountTitle').textContent=label;action=null;fields.replaceChildren();choices.replaceChildren();message('');send.hidden=true;
 }
 function next(label,run){send.textContent=label;send.hidden=false;action=run;}
 function choice(label,fn){const button=document.createElement('button');button.type='button';button.className='btn soft';button.textContent=label;button.addEventListener('click',fn);choices.append(button);}
 function line(value){const p=document.createElement('p');p.textContent=value;fields.append(p);}
 function credentials(){current();if(context.mfa)otp();}
 function recovery(){
  resetView('Recuperar contraseña');
  field('user','Usuario','text','username');
  next('Solicitar código',async values=>{const res=await request('recovery-request',values);recoverWithCode(values.user);message(res.message);});
  choice('Ya tengo un código',()=>recoverWithCode(q('lu')?.value||''));
 }
 function recoverWithCode(user,hasMfa=false){
  resetView('Recuperar contraseña');
  field('user','Usuario','text','username').value=user;
  field('code','Código recibido por correo','text','one-time-code');
  field('newPin','Nueva contraseña (6 a 64 sin espacios, con letra, número y símbolo)','password','new-password');
  field('confirmPin','Confirmar contraseña','password','new-password');
  if(hasMfa)otp();
  next('Actualizar contraseña',async values=>{
   if(values.newPin!==values.confirmPin)throw Error('Las contraseñas no coinciden.');
   delete values.confirmPin;
   const result=await request('recovery-reset',values);
   if(result.requiresOtp){if(!hasMfa){otp().focus();hasMfa=true;}message('Confirma el segundo factor para continuar.');return}
   resetView('Contraseña actualizada');message('Inicia sesión con la nueva contraseña. Si tienes autenticador, sigue activo.');
  });
 }
 const labelRole=role=>({SUPERADMIN:'Superadministrador',COORDINADOR:'Coordinador',ESPECIALISTA:'Especialista',OPERATIVO:'Operativo',COMPRAS:'Compras',FARMACIA:'Farmacia'}[role]||String(role||'').replaceAll('_',' ').toLowerCase().replace(/^./,c=>c.toUpperCase()));
 const professional=p=>[p.job,p.service].filter((x,i,a)=>x&&a.indexOf(x)===i).join(' · ')||labelRole(p.role);
 function setSummary(p){const name=q('sn'),role=q('sr');if(name&&p.name&&name.textContent!==p.name)name.textContent=p.name;if(role)role.textContent=professional(p);}
 async function loadSummary(){
  const stamp=++sessionRevision;
  if(q('sn')?.textContent==='Sin sesión'||!q('login')?.classList.contains('hidden'))return;
  try{const r=await request('profile');if(stamp===sessionRevision&&q('login')?.classList.contains('hidden'))setSummary(r.profile);}catch{}
 }
 function section(title,id){
  const section=document.createElement('section');section.className='qx-profile-section';if(id)section.id=id;
  const heading=document.createElement('h3');heading.textContent=title;section.append(heading);fields.append(section);return section;
 }
 const readout=(parent,text,style='muted')=>{const p=document.createElement('p');p.className=style;p.textContent=text;parent.append(p);return p;};
 function input(parent,label,type,opts={}){
  const wrap=document.createElement('label');wrap.className='field';wrap.textContent=label;
  const el=document.createElement('input');Object.assign(el,{type,value:opts.value||'',autocomplete:opts.autocomplete||'off',maxLength:opts.maxLength||160,readOnly:opts.readOnly||false});
  wrap.append(el);parent.append(wrap);return el;
 }
 function button(parent,label,fn,notice,stamp){
  const b=document.createElement('button');b.type='button';b.className='btn sm';b.textContent=label;parent.append(b);
  b.onclick=async()=>{if(b.disabled||view!==stamp)return;b.disabled=true;if(notice)notice.textContent='';try{await fn();}catch(error){if(view===stamp){if(globalThis.appAlert)globalThis.appAlert(error,'error');else if(notice)notice.textContent=error.message};}finally{if(view===stamp)b.disabled=false;}};
  return b;
 }
 async function profileHome(focusSignature=false){
  resetView('Mi perfil');fields.classList.add('qx-profile-sheet');const stamp=view;
  message('Cargando perfil…');
  try{
   const [{profile},securityData]=await Promise.all([request('profile'),request('security')]);
   if(!panel.open||view!==stamp)return;message('');context=securityData;

   const personal=section('Datos personales'),personFields=document.createElement('div');personFields.className='qx-profile-fields';personal.append(personFields);
   const name=input(personFields,'Nombre completo','text',{value:profile.name,autocomplete:'name'}),phone=input(personFields,'Teléfono','tel',{value:profile.phone,autocomplete:'tel',maxLength:26});
   input(personFields,'Usuario','text',{value:profile.user,readOnly:true});
   input(personFields,'Cargo o especialidad','text',{value:profile.job,readOnly:true});
   const typeLabel={CC:'Cédula de ciudadanía',CE:'Cédula de extranjería',TI:'Tarjeta de identidad',PA:'Pasaporte',PPT:'Permiso por Protección Temporal',PEP:'Permiso Especial de Permanencia',RC:'Registro civil',OT:'Otro documento'};
   input(personFields,'Tipo de documento','text',{value:typeLabel[profile.documentType]||'Sin registrar',readOnly:true});
   input(personFields,'Número de documento','text',{value:profile.document||'Sin registrar',readOnly:true});
   input(personFields,'Perfil','text',{value:labelRole(profile.role),readOnly:true});
   const personStatus=readout(personal,'','qx-profile-status');personStatus.setAttribute('role','status');
   button(personal,'Guardar datos',async()=>{
    const result=await request('profile',{name:name.value,phone:phone.value});if(stamp!==view)return;
    profile.name=result.profile.name;setSummary(result.profile);const signatureName=signature.querySelector('.qx-profile-sign-identity strong');
    if(signatureName)signatureName.textContent=result.profile.name;personStatus.textContent='Datos guardados.';
   },personStatus,stamp);

   const signature=section('Firma','qxProfileSignature');
   if(window.QxLogisticsSignature?.embed)void window.QxLogisticsSignature.embed(signature,profile);

   const security=section('Acceso y recuperación'),securityFields=document.createElement('div');securityFields.className='qx-profile-fields';security.append(securityFields);
   const pin=input(securityFields,'Contraseña actual','password',{autocomplete:'current-password',maxLength:64});
   const nextPin=input(securityFields,'Nueva contraseña (6 a 64 sin espacios, con letra, número y símbolo)','password',{autocomplete:'new-password',maxLength:64});
   const repeat=input(securityFields,'Confirmar nueva contraseña','password',{autocomplete:'new-password',maxLength:64});
   const otpInput=input(securityFields,context.mfa?'Código del autenticador o respaldo':'Código del autenticador','text',{autocomplete:'one-time-code',maxLength:32});otpInput.parentElement.hidden=!context.mfa;
   const credentials=()=>{if(!pin.value)throw Error('Digita la contraseña actual.');return {currentPin:pin.value,otp:otpInput.value};};
   const pinResult=readout(security,'','qx-profile-status');pinResult.setAttribute('role','status');
   button(security,'Cambiar contraseña',async()=>{
    if(!nextPin.value||nextPin.value!==repeat.value)throw Error('Confirma la nueva contraseña.');
    const res=await fetch('/api/change-pin',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},body:JSON.stringify({...credentials(),newPin:nextPin.value})});
    const result=await res.json();if(!res.ok)throw Error(result.error||'No se pudo cambiar la contraseña.');
    if(view===stamp){mustReenter=true;panel.close();}
   },pinResult,stamp);

   const recovery=section('Correo de recuperación'),email=input(recovery,'Correo','email',{value:context.pendingEmail||context.verifiedEmail,autocomplete:'email',maxLength:254});
   const emailState=readout(recovery,context.recoveryVerified?'Correo verificado.':context.pendingEmail?'Correo pendiente de confirmar.':'Sin correo verificado.');
   const emailCode=input(recovery,'Código recibido por correo','text',{autocomplete:'one-time-code',maxLength:8});emailCode.parentElement.hidden=true;
   const emailResult=readout(recovery,'','qx-profile-status');emailResult.setAttribute('role','status');
   const confirm=button(recovery,'Confirmar correo',async()=>{
    await request('email-confirm',{code:emailCode.value});if(view!==stamp)return;
    emailCode.value='';emailCode.parentElement.hidden=true;confirm.hidden=true;emailState.textContent='Correo verificado.';
   },emailResult,stamp);confirm.hidden=true;
   button(recovery,context.emailReady?'Enviar código':'Guardar correo pendiente',async()=>{
    if(!email.value||!email.checkValidity())throw Error('Digita un correo válido.');
    await request(context.emailReady?'email-start':'email-draft',{...credentials(),email:email.value});if(view!==stamp)return;
    if(context.emailReady){emailCode.parentElement.hidden=false;confirm.hidden=false;emailCode.focus();emailResult.textContent='Código enviado.';}
    else emailResult.textContent='Correo guardado, pendiente de verificar.';
   },emailResult,stamp);

   const mfa=section('Autenticador'),mfaState=readout(mfa,context.mfa?'Activo. Códigos de respaldo disponibles: '+context.backupCount+'.':'Desactivado.');
   const mfaResult=readout(mfa,'','qx-profile-status');mfaResult.setAttribute('role','status');
   const enrollment=document.createElement('div');mfa.append(enrollment);
   const toggle=button(mfa,context.mfa?'Desactivar autenticador':'Activar autenticador',async()=>{
    if(context.mfa){await request('mfa-disable',credentials());if(stamp===view){mustReenter=true;panel.close();}return;}
    const generated=await request('mfa-start',credentials());if(stamp!==view)return;
    enrollment.replaceChildren();
    readout(enrollment,'Escanea el QR o copia la clave en tu autenticador.');
    const key=document.createElement('code');key.textContent=generated.secret;enrollment.append(key);
    if(typeof generated.uri==='string'&&generated.uri.startsWith('otpauth://totp/')){
    const link=document.createElement('a');link.textContent='Abrir autenticador';link.href=generated.uri;enrollment.append(link);
     if(window.QRCode?.toCanvas){const qr=document.createElement('canvas');qr.setAttribute('aria-label','QR del autenticador');enrollment.append(qr);void window.QRCode.toCanvas(qr,generated.uri,{width:152,margin:2}).catch(()=>qr.remove());}
    }
    otpInput.parentElement.hidden=false;
    button(enrollment,'Confirmar autenticador',async()=>{
     const confirmed=await request('mfa-confirm',credentials());if(stamp!==view)return;
     mustReenter=true;enrollment.replaceChildren();mfaState.textContent='Autenticador activo. Guarda los códigos de respaldo; no se volverán a mostrar.';
     const codes=document.createElement('pre');codes.textContent=confirmed.recoveryCodes.join('\n');enrollment.append(codes);toggle.hidden=true;
    },mfaResult,stamp);
   },mfaResult,stamp);
   if(focusSignature)signature.scrollIntoView({block:'start'});
  }catch(error){if(view===stamp){if(globalThis.appAlert)globalThis.appAlert(error,'error');else message(error.message);};}
 }
 function openProfile(focusSignature=false){signed=true;if(!panel.open)panel.showModal();void profileHome(focusSignature);}
 q('qxOpenRecovery').addEventListener('click',()=>{signed=false;recovery();panel.showModal();});
 q('qxOpenSecurity').addEventListener('click',()=>openProfile());
 const oldPin=q('changePinBtn'),oldSecurity=q('qxOpenSecurity');
 const profileButton=document.createElement('button');profileButton.type='button';profileButton.id='qxOpenProfile';profileButton.className='btn soft sm';profileButton.textContent='Mi perfil';profileButton.setAttribute('aria-haspopup','dialog');
 oldPin?.before(profileButton);oldPin?.classList.add('qx-replaced-account-control');oldSecurity?.classList.add('qx-replaced-account-control');
 profileButton.addEventListener('click',()=>openProfile());
 function arrangeHeader(){
  const head=document.querySelector('header .head'),brand=head?.querySelector('.brand'),nav=q('qxMainNav');
  if(brand&&nav){brand.classList.add('qx-sidebar-identity');nav.prepend(brand);}
  const chief=q('turnChief')?.closest('.ops-chief-field'),actions=head?.querySelector('.head-actions');
  if(chief&&actions){chief.classList.add('qx-chief-header');actions.before(chief);}
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',arrangeHeader,{once:true});else arrangeHeader();
 if(q('sn')&&typeof MutationObserver!=='undefined')new MutationObserver(()=>{void loadSummary()}).observe(q('sn'),{childList:true,characterData:true,subtree:true});
 q('qxAccountClose').addEventListener('click',()=>panel.close());
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!action||send.disabled)return;send.disabled=true;message('');
  try{await action(Object.fromEntries(new FormData(form)))}catch(error){if(panel.open){if(globalThis.appAlert)globalThis.appAlert(error,'error');else message(error.message);}}finally{send.disabled=false;}
 });
 panel.addEventListener('cancel',e=>{if(send.disabled)e.preventDefault();});
 panel.addEventListener('close',()=>{resetView('Seguridad');if(mustReenter){mustReenter=false;reenter?.('La seguridad cambió. Ingresa nuevamente.')}signed=false;});
 window.QxAccountSecurity={openProfile,mount:fn=>{reenter=fn;},clear:()=>{sessionRevision++;if(signed&&panel.open)panel.close();}};
})();
