(function(){
 'use strict';
 const q=id=>document.getElementById(id);
 const panel=q('qxAccountDialog');if(!panel)return;
 const form=q('qxAccountForm'),fields=q('qxAccountFields'),status=q('qxAccountStatus'),send=q('qxAccountSend'),choices=q('qxAccountChoices');
 let action=null,signed=false,mustReenter=false,context={},reenter=null;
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
  q('qxAccountTitle').textContent=label;action=null;fields.replaceChildren();choices.replaceChildren();message('');send.hidden=true;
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
  field('newPin','Nuevo PIN (6–16 letras y números)','password','new-password');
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
 async function security(){
  resetView('Seguridad de la cuenta');
  try{
   context=await request('security');
   if(!panel.open)return;
   line(context.recoveryVerified?'Correo de recuperación verificado.':'Correo de recuperación sin verificar.');
   if(!context.emailReady)line('El envío institucional por correo aún no está configurado.');
   line(context.mfa?'Autenticador activo. Códigos de respaldo disponibles: '+context.backupCount+'.':'Autenticador desactivado.');
   if(context.emailReady)choice(context.recoveryVerified?'Cambiar correo':'Verificar correo',emailStart);
   choice(context.mfa?'Desactivar autenticador':'Activar autenticador',context.mfa?disable:startMfa);
  }catch(e){message(e.message)}
 }
 function emailStart(){
  resetView('Correo de recuperación');field('email','Correo','email','email');credentials();
  next('Enviar código',async values=>{
   await request('email-start',values);resetView('Verificar correo');field('code','Código recibido por correo','text','one-time-code');
   next('Confirmar correo',async v=>{await request('email-confirm',v);await security();message('Correo verificado.');});
  });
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
 q('qxAccountClose').addEventListener('click',()=>panel.close());
 form.addEventListener('submit',async e=>{
  e.preventDefault();if(!action||send.disabled)return;send.disabled=true;message('');
  try{await action(Object.fromEntries(new FormData(form)))}catch(error){if(panel.open)message(error.message)}finally{send.disabled=false;}
 });
 panel.addEventListener('cancel',e=>{if(send.disabled)e.preventDefault();});
 panel.addEventListener('close',()=>{resetView('Seguridad');if(mustReenter){mustReenter=false;reenter?.('La seguridad cambió. Ingresa nuevamente.')}signed=false;});
 window.QxAccountSecurity={mount:fn=>{reenter=fn;},clear:()=>{if(signed&&panel.open)panel.close();}};
})();
