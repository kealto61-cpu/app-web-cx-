(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const panel=q('qxAccountDialog');if(!panel)return;
 const form=q('qxAccountForm'),fields=q('qxAccountFields'),status=q('qxAccountStatus'),send=q('qxAccountSend'),choices=q('qxAccountChoices');
 let action=null,signed=false,mustReenter=false,context={},reenter=null,canUseSignature=()=>false,view=0,sessionRevision=0;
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
  if(name==='newPin'||name==='currentPin')input.maxLength=16;
  wrap.append(input);fields.append(wrap);return input;
 }
 const current=()=>field('currentPin','PIN actual','password','current-password');
 const otp=()=>field('otp','Código del autenticador o de respaldo','text','one-time-code');
 function resetView(label){
  view++;q('qxAccountTitle').textContent=label;action=null;fields.replaceChildren();choices.replaceChildren();message('');send.hidden=true;
 }
 function next(label,run){send.textContent=label;send.hidden=false;action=run;}
 function choice(label,fn){const button=document.createElement('button');button.type='button';button.className='btn soft';button.textContent=label;button.addEventListener('click',fn);choices.append(button);}
 function line(value){const p=document.createElement('p');p.textContent=value;fields.append(p);}
 function credentials(){current();if(context.mfa)otp();}
 function recovery(){
  resetView('Recuperar PIN');
  field('user','Usuario','text','username');
  next('Solicitar código',async values=>{const res=await request('recovery-request',values);recoverWithCode(values.user);message(res.message);});
  choice('Ya tengo un código',()=>recoverWithCode(q('lu')?.value||''));
 }
 function recoverWithCode(user,hasMfa=false){
  resetView('Recuperar PIN');
  field('user','Usuario','text','username').value=user;
  field('code','Código recibido por correo','text','one-time-code');
  field('newPin','Nuevo PIN (6–64 caracteres; admite símbolos)','password','new-password');
  field('confirmPin','Confirmar PIN','password','new-password');
  if(hasMfa)otp();
  next('Actualizar PIN',async values=>{
   if(values.newPin!==values.confirmPin)throw Error('Los PIN no coinciden.');
   delete values.confirmPin;
   const result=await request('recovery-reset',values);
   if(result.requiresOtp){if(!hasMfa){otp().focus();hasMfa=true;}message('Confirma el segundo factor para continuar.');return}
   resetView('PIN actualizado');message('Inicia sesión con el nuevo PIN. Si tienes autenticador, sigue activo.');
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
 function profileHome(){resetView('Mi perfil');choice('Actualizar mis datos',editProfile);choice('Cambiar PIN',()=>{panel.close();q('changePinBtn').click()});choice('Correo de recuperación',recoveryEmail);choice('Seguridad',security);if(canUseSignature()&&window.QxLogisticsSignature)choice('Firma de logística',()=>{panel.close();void window.QxLogisticsSignature.open();});}
 function back(){choice('Volver a Mi perfil',profileHome);}
 async function editProfile(){
  resetView('Actualizar mis datos');const stamp=view;
  try{
   const {profile:p}=await request('profile');if(!panel.open||stamp!==view)return;
   const name=field('name','Nombre completo','text','name');name.maxLength=160;name.value=p.name;
   const phone=field('phone','Teléfono de contacto','tel','tel',true);phone.maxLength=26;phone.value=p.phone;
   line('Usuario: '+p.user);line('Perfil: '+professional(p));
   next('Guardar datos',async values=>{const r=await request('profile',values);if(panel.open&&stamp===view){setSummary(r.profile);profileHome();message('Datos actualizados.');}});
   back();
  }catch(e){if(stamp===view)message(e.message);}
 }
 async function getSecurity(){
  const stamp=view,r=await request('security');
  if(!panel.open||stamp!==view)return null;
  context=r;return r;
 }
 async function security(){
  resetView('Seguridad');const stamp=view;
  try{
   if(!await getSecurity())return;
   line(context.mfa?'Autenticador activo. Códigos de respaldo disponibles: '+context.backupCount+'.':'Autenticador desactivado.');
   choice(context.mfa?'Desactivar autenticador':'Activar autenticador',context.mfa?disable:startMfa);
   back();
  }catch(e){if(stamp===view)message(e.message);}
 }
 async function recoveryEmail(){
  resetView('Correo de recuperación');const stamp=view;
  try{
   if(!await getSecurity())return;
   line(context.recoveryVerified?'Correo de recuperación verificado.':'No hay un correo verificado.');
   if(!context.emailReady)line('Por ahora puedes registrarlo. La recuperación solo se activa después de verificarlo por correo.');
   if(context.pendingEmail)line('Hay un correo pendiente de verificar.');
   choice(context.recoveryVerified?'Cambiar correo':context.pendingEmail&&context.emailReady?'Verificar correo':'Establecer correo',emailStart);
   back();
  }catch(e){if(stamp===view)message(e.message);}
 }
 function emailStart(){
  resetView('Correo de recuperación');field('email','Correo','email','email').value=context.pendingEmail||'';credentials();
  const ready=context.emailReady;
  next(ready?'Enviar código':'Guardar correo pendiente',async values=>{
   if(!ready){await request('email-draft',values);await recoveryEmail();message('Correo registrado. Todavía no está verificado.');return;}
   await request('email-start',values);resetView('Verificar correo');field('code','Código recibido por correo','text','one-time-code');
   next('Confirmar correo',async v=>{await request('email-confirm',v);await recoveryEmail();message('Correo verificado.');});
   back();
  });
  back();
 }
 function startMfa(){
  resetView('Activar autenticador');current();
  next('Generar clave',async values=>{
   const res=await request('mfa-start',values);resetView('Configurar autenticador');
   line('Agrega la cuenta en tu aplicación de autenticación. Copia esta clave o abre el enlace.');
   const key=document.createElement('code');key.textContent=res.secret;key.style.overflowWrap='anywhere';fields.append(key);
   if(typeof res.uri==='string'&&res.uri.startsWith('otpauth://totp/')){
    const link=document.createElement('a');link.textContent='Abrir autenticador';link.href=res.uri;link.style.display='block';fields.append(link);
    if(window.QRCode?.toCanvas){
     const qr=document.createElement('canvas');qr.setAttribute('role','img');qr.setAttribute('aria-label','QR para escanear con el autenticador');
     qr.style.display='block';fields.append(qr);
     void window.QRCode.toCanvas(qr,res.uri,{width:152,margin:2}).catch(()=>qr.remove());
    }
   }
   current();field('otp','Código de seis dígitos','text','one-time-code');
   next('Confirmar autenticador',async v=>{
    const result=await request('mfa-confirm',v);
    mustReenter=true;resetView('Autenticador activado');line('Guarda estos códigos ahora. Cada código es de un solo uso y no se vuelve a mostrar.');
    const codes=document.createElement('pre');codes.textContent=result.recoveryCodes.join('\n');codes.style.userSelect='all';fields.append(codes);
    choice('Guardé los códigos',()=>panel.close());
   });
  });
 }
 function disable(){
  resetView('Desactivar autenticador');credentials();
  next('Desactivar',async v=>{
   await request('mfa-disable',v);mustReenter=true;resetView('Autenticador desactivado');choice('Volver a ingresar',()=>panel.close());
  });
 }
 q('qxOpenRecovery').addEventListener('click',()=>{signed=false;recovery();panel.showModal();});
 q('qxOpenSecurity').addEventListener('click',()=>{signed=true;panel.showModal();void security();});
 const oldPin=q('changePinBtn'),oldSecurity=q('qxOpenSecurity');
 const profileButton=document.createElement('button');profileButton.type='button';profileButton.id='qxOpenProfile';profileButton.className='btn soft sm';profileButton.textContent='Mi perfil';profileButton.setAttribute('aria-haspopup','dialog');
 oldPin?.before(profileButton);oldPin?.classList.add('qx-replaced-account-control');oldSecurity?.classList.add('qx-replaced-account-control');
 profileButton.addEventListener('click',()=>{signed=true;profileHome();panel.showModal();});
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
  try{await action(Object.fromEntries(new FormData(form)))}catch(error){if(panel.open)message(error.message)}finally{send.disabled=false;}
 });
 panel.addEventListener('cancel',e=>{if(send.disabled)e.preventDefault();});
 panel.addEventListener('close',()=>{resetView('Seguridad');if(mustReenter){mustReenter=false;reenter?.('La seguridad cambió. Ingresa nuevamente.')}signed=false;});
 window.QxAccountSecurity={mount:(fn,permission)=>{reenter=fn;if(typeof permission==="function")canUseSignature=permission;},clear:()=>{sessionRevision++;if(signed&&panel.open)panel.close();}};
})();
