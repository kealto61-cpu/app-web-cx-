(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 let revision=0;
 function setLink(id,url,label){
  const a=$(id);if(!a)return;
  a.removeAttribute('href');a.hidden=true;if(!url)return;
  try{
   const validated=new URL(url);
   if(validated.origin!=='https://railway.com'||validated.username||validated.password||validated.hash||
      !/^\/project\/[a-f\d-]{36}(?:\/service\/[a-f\d-]{36})?$/.test(validated.pathname))return;
   a.href=validated.href;a.textContent=label;a.hidden=false;
  }catch{}
 }
 function clear(){revision++;setLink('qxRailwayRecovery');setLink('qxRailwayBackups');}
 async function load(){
  clear();const turn=revision,token=state.sessionToken;
  const status=$('qxSecurityMailStatus'),hint=$('qxRailwayRecoveryHint'),backups=$('qxRailwayBackupsHint');
  status.textContent='Verificando remitente…';hint.textContent='';
  backups.textContent='El estado de los respaldos no se confirma desde QX360.';
  try{
   const r=await api('/api/admin/railway-access');
   if(turn!==revision||!sameActionSession(token)||!isSuperAdmin())return;
   status.textContent=r.recoveryConfigured?'Variables de remitente configuradas. Falta verificar la entrega con un buzón de prueba.':'Remitente para recuperación sin configurar.';
   const rail=r.railway||{};
   if(rail.app){
    hint.textContent=rail.appService?'En Variables de QX360 configura QX_RESEND_API_KEY y QX_AUTH_EMAIL_FROM.':'Abre Variables del servicio QX360 y configura QX_RESEND_API_KEY y QX_AUTH_EMAIL_FROM.';
    setLink('qxRailwayRecovery',rail.app,rail.appService?'Abrir servicio de QX360 en Railway':'Abrir proyecto en Railway');
   }else hint.textContent='Administra el remitente desde las variables del servicio en tu proveedor de alojamiento.';
   backups.textContent=rail.database
    ?(rail.databaseService?'Abre la pestaña Backups de Postgres.':'Selecciona el servicio Postgres del proyecto y abre la pestaña Backups.')+' QX360 no confirma si hay copias activas.'
    :'Consulta el panel de tu base de datos. QX360 no confirma si hay copias activas.';
   setLink('qxRailwayBackups',rail.database,rail.databaseService?'Abrir Postgres en Railway':'Abrir proyecto en Railway');
  }catch{
   if(turn===revision&&sameActionSession(token))status.textContent='El estado del remitente no está disponible.';
  }
 }
 window.QxRailwayAccess={clear,load};
})();
