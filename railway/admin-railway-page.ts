export function adminRailwayPage(source:string){
 let page=source;
 function replace(old:string,revised:string){
  const at=page.indexOf(old);
  if(at<0||page.indexOf(old,at+old.length)>=0)throw Error('No coincide el ancla de acceso y respaldos.');
  page=page.slice(0,at)+revised+page.slice(at+old.length);
 }
 replace('<p id="qxSecurityMailStatus" role="status"></p>','<p id="qxSecurityMailStatus" role="status"></p><p class="muted" id="qxRailwayRecoveryHint"></p>');
 replace('<button type="button" class="btn soft" id="qxConfigOpenUsers">Gestionar usuarios y PIN</button>',
  '<button type="button" class="btn soft" id="qxConfigOpenUsers">Gestionar usuarios y PIN</button><a id="qxRailwayRecovery" class="btn soft" target="_blank" rel="noopener noreferrer" hidden>Configurar remitente en Railway</a>');
 replace('<p>Copias diarias: se administran en el servicio de base de datos.</p>',
  '<p id="qxRailwayBackupsHint">Este panel no confirma si hay respaldos activos. Revisa su estado en la pestaña Backups del servicio de base de datos.</p><div class="program-tabbar"><a id="qxRailwayBackups" class="btn soft" target="_blank" rel="noopener noreferrer" hidden>Abrir Postgres en Railway</a></div>');
 replace('<fieldset class="field"><legend>Sedes autorizadas</legend><div id="qxUserSites"></div></fieldset>',
  '<fieldset class="field qx-user-sites-field"><legend>Sedes autorizadas</legend><div id="qxUserSites"></div></fieldset>');
 const start=page.indexOf(' if(tab==="acceso"){');
 const end=page.indexOf('\n }\n}\ndocument.querySelectorAll("[data-config]")',start);
 if(start<0||end<0)throw Error('No coincide la consulta de acceso.');
 page=page.slice(0,start)+' if(tab==="acceso")await window.QxRailwayAccess?.load();'+page.slice(end+'\n }'.length);
 replace('function returnToLogin(message){','function returnToLogin(message){window.QxRailwayAccess?.clear();');
 return page.replace(/<\/body>\s*<\/html>\s*$/i,'<link rel="stylesheet" href="/admin-railway.css"><script src="/admin-railway.js"></script></body></html>');
}
