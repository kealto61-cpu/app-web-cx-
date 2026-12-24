/** Narrow hooks into the legacy HTML. Keep approved print fields and order-reader IDs stable. */
export function programmingIntakePage(source:string){
 let page=source;
 function unique(old:string,next:string){
  const at=page.indexOf(old);
  if(at<0||page.indexOf(old,at+old.length)>=0)throw new Error('Ancla del ingreso quirúrgico no coincide.');
  page=page.slice(0,at)+next+page.slice(at+old.length);
 }
 unique('<button type="button" class="btn soft sm" id="programFindPatient">Buscar ficha</button>','');
 unique('$("programFindPatient").hidden=false;','');
 unique('$("programFindPatient").hidden=true;','');
 unique('<div class="field"><label>Especialista</label><input id="fMed"></div>','<input id="fMed" type="hidden">');
 unique('<div class="field"><label for="fHoraIngreso">Hora de ingreso</label><input id="fHoraIngreso" type="text" data-qx-clock inputmode="numeric" maxlength="5" placeholder="HH:MM" pattern="(?:[01][0-9]|2[0-3]):[0-5][0-9]" title="Hora de 00:00 a 23:59"></div>','<input id="fHoraIngreso" type="hidden">');
 unique('<span>CUPS adicionales</span>','<label for="fCups">Procedimiento</label>');
 unique('<label>Archivos / soportes del paciente</label><input id="patientFiles" type="file" multiple>', '<label for="patientFiles">Historia clínica, órdenes e imágenes</label><input id="patientFiles" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx,.xls,.xlsx,.csv"><button id="qxReadChosenOrder" class="btn soft sm" type="button" hidden>Leer orden</button><select id="qxOrderFile" aria-label="Archivo de la orden" hidden></select>');
 unique('function openPatient(){','function openPatient(){window.QxCups?.intakeStart();');
 unique('function editPatient(id,record=null){','function editPatient(id,record=null){window.QxCups?.forEdit();');

 const extraMenu=/<details class="program-menu" id="programToolsMenu">[\s\S]*?<\/details>/;
 const menu=page.match(extraMenu)?.[0];
 if(!menu)throw new Error('Ancla de herramientas de programación no coincide.');
 const box='<div class="program-menu-box">';
 const start=menu.indexOf(box);
 if(start<0)throw new Error('Ancla de acciones de programación no coincide.');
 const actions=menu.slice(start+box.length,menu.lastIndexOf('</div>')).trim();
 unique(menu,'');
 const gridButton='<button type="button" class="btn soft" data-program-tab="grid" aria-pressed="false">Malla</button>';
 const batchActions=actions.match(/<button[^>]*id="qxBatch(?:Purchases|Central)"[^>]*>[^<]*<\/button>/g)||[];
 const otherActions=batchActions.reduce((s,x)=>s.replace(x,''),actions);
 const notification='<button type="button" class="btn soft" id="qxSpecManageOpen" data-program-edit>Solicitudes de especialistas</button>';
 unique(notification,'');
 if(batchActions.length!==2)throw new Error('Faltan destinos de solicitudes.');
 const trigger='<button type="button" id="qxRequestToggle" class="btn soft" aria-expanded="false" aria-controls="qxRequestTools" data-program-edit hidden>Solicitudes</button>';
 unique(gridButton,gridButton+trigger+notification);
 const reviews=[
  batchActions.find(b=>b.includes('qxBatchPurchases'))!.replace('Órdenes de compra','Revisar compras'),
  batchActions.find(b=>b.includes('qxBatchCentral'))!.replace('Equipos para Central','Revisar equipos'),
  '<button type="button" class="btn soft" id="qxBatchSupplies" data-program-edit>Revisar insumos</button>'
 ];
 const choices=['COMPRAS','CENTRAL','INSUMOS'].map((key,i)=>
  '<div data-qx-request-kind="'+key+'" hidden>'+reviews[i]+
  '<button type="button" class="btn" data-program-edit data-qx-send-batch="'+key+'">'+['Enviar compras','Enviar equipos','Enviar insumos'][i]+'</button></div>'
 ).join('');
 const target='<div id="programAgenda">';
 unique(target,`<section id="qxRequestTools" aria-label="Solicitudes del día" hidden>
  <label for="qxRequestKind">Solicitudes del día</label>
  <select id="qxRequestKind">
   <option value="">Selecciona el tipo</option>
   <option value="COMPRAS">Compras</option><option value="CENTRAL">Equipos e instrumental</option>
   <option value="INSUMOS">Insumos</option><option value="CANASTAS">Canastas</option>
  </select>
  ${choices}
  <div data-qx-request-kind="CANASTAS" hidden><button type="button" class="btn" id="qxBasketSend" data-program-edit>Enviar canastas</button></div>
 </section>`+target);
 const toolAnchor='<button class="btn soft" id="programPublish" data-program-edit>Publicar programa</button>';
 unique(toolAnchor,toolAnchor+otherActions);
 unique('<p id="programGridStatus" aria-live="polite"></p>','<p id="programGridStatus" aria-live="polite"></p><div id="qxMonthlyRoster" class="panel table-wrap" role="region" aria-label="Malla mensual" tabindex="0"></div><details id="qxManageBlocks" data-program-edit><summary>Gestionar bloques</summary></details>');
 unique("    $('profCatalog').innerHTML=(data.rows||[])","    if(Array.isArray(data.specialties)){const menu=$('profSpecialty');menu.replaceChildren(new Option('Todas las especialidades',''),...data.specialties.map(s=>new Option(s,s)));if(data.specialties.includes(specialty))menu.value=specialty;}\n    $('profCatalog').innerHTML=(data.rows||[])");
 unique("esc(rule.especialidad)+'</p><div><b>Profilaxis institucional","esc([rule.cups,rule.especialidad].filter(Boolean).join(' · '))+'</p><div><b>Profilaxis institucional");
 unique('<h3 id="programIdentityTitle">Identidad institucional</h3>\n<div class="program-fields">','<h3 id="programIdentityTitle">Identidad institucional</h3><div class="qx-identity-layout"><div class="program-fields qx-identity-fields">');
 unique('Nombre de la institución<input id="qxIdentityName"','Nombre de la clínica o institución<input id="qxIdentityName" placeholder="Nombre que aparecerá junto al logo"');
 unique('id="qxIdentityBody" min="12" max="16"','id="qxIdentityBody" min="12" max="18"');
 unique('id="qxIdentityHeading" min="16" max="25"','id="qxIdentityHeading" min="16" max="32"');
 unique('id="qxIdentityLogoWidth" min="68" max="170"','id="qxIdentityLogoWidth" min="68" max="240"');
 unique('</div>\n<p id="qxIdentityMessage" role="status"></p>','</div><section class="qx-identity-preview" aria-label="Vista previa de la identidad"><small>Vista previa</small><img id="qxIdentityPreviewLogo" alt="" hidden><strong id="qxIdentityPreviewName"></strong><span id="qxIdentityPreviewSample">Panel de programación</span></section></div><p id="qxIdentityMessage" role="status"></p>');
 const scripts='<script src="/demo-seed.js"></script><script src="/pdf-template-editor.js"></script><script src="/prophylaxis-import.js"></script><script src="/operational-search.js"></script><link rel="stylesheet" href="/cups-catalog.css"><script src="/cups-catalog.js"></script>';
 return page.replace(/<\/body>\s*<\/html>\s*$/i,scripts+'</body></html>');
}
