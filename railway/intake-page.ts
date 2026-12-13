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
 unique('<label>Archivos / soportes del paciente</label><input id="patientFiles" type="file" multiple>', '<label for="patientFiles">Historia clínica, órdenes e imágenes</label><input id="patientFiles" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"><button id="qxReadChosenOrder" class="btn soft sm" type="button" hidden>Leer orden</button><select id="qxOrderFile" aria-label="Archivo de la orden" hidden></select>');
 unique('const pdf=state.patientFiles.find(isPatientReadableFile);if(pdf&&!state.editPatientId)await readPatientFileIntoForm(pdf);else $("patientFilesStatus").textContent=state.patientFiles.length+" archivo(s) seleccionados. Se guardarán con el paciente.";','$("patientFilesStatus").textContent=state.patientFiles.length+" archivo(s) seleccionados.";');
 unique('function openPatient(){','function openPatient(){window.QxCups?.intakeStart();');
 unique('function editPatient(id){','function editPatient(id){window.QxCups?.forEdit();');

 unique('  if(editingId){delete payload.fecha;delete payload.hora;delete payload.qno;}','  delete payload.horaIngreso; delete payload.ordenante; if(editingId){delete payload.fecha;delete payload.hora;delete payload.qno;delete payload.especialista;}');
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
 unique(gridButton,gridButton+notification+batchActions.join('').replace('Órdenes de compra','Solicitudes de compra').replace('Equipos para Central','Solicitudes de equipos')+'<button type="button" class="btn soft" id="qxBatchSupplies" data-program-edit>Solicitudes de insumos</button>');
 const toolAnchor='<button class="btn" id="newPatient">Agregar paciente</button>';
 unique(toolAnchor,toolAnchor+otherActions);
 unique('<p id="programGridStatus" aria-live="polite"></p>','<p id="programGridStatus" aria-live="polite"></p><div id="qxMonthlyRoster" class="panel table-wrap" role="region" aria-label="Malla mensual" tabindex="0"></div><details id="qxManageBlocks" data-program-edit><summary>Gestionar bloques</summary></details>');
 unique('<div class="panel" style="margin-bottom:10px">','<div id="qxProfReadPanel" class="panel" hidden>');
 unique('placeholder="Buscar por especialidad, procedimiento o término similar"','placeholder="Buscar por CUPS, procedimiento o especialidad" aria-label="Buscar en el catálogo de profilaxis"');
 unique('<button class="btn" id="profSearchBtn">Buscar protocolo</button>','');
 unique('grid-template-columns:1fr 220px 140px','grid-template-columns:repeat(auto-fit,minmax(min(100%,220px),1fr))');
 unique('id="profEditCatalog" hidden>Gestionar catálogo','id="profEditCatalog">Catálogo de profilaxis');
 unique('$("profEditCatalog").hidden=!isSuperAdmin();','$("profEditCatalog").hidden=!hasUiPermission("PROFILAXIS_PREQX");');
 unique("    $('profCatalog').innerHTML=(data.rows||[])","    if(Array.isArray(data.specialties)){const menu=$('profSpecialty');menu.replaceChildren(new Option('Todas las especialidades',''),...data.specialties.map(s=>new Option(s,s)));if(data.specialties.includes(specialty))menu.value=specialty;}\n    $('profCatalog').innerHTML=(data.rows||[])");
 unique("esc(rule.especialidad)+'</p><div><b>Profilaxis institucional","esc([rule.cups,rule.especialidad].filter(Boolean).join(' · '))+'</p><div><b>Profilaxis institucional");
 unique('<h3 id="programIdentityTitle">Identidad institucional</h3>\n<div class="program-fields">','<h3 id="programIdentityTitle">Identidad institucional</h3><div class="qx-identity-layout"><div class="program-fields qx-identity-fields">');
 unique('Nombre de la institución<input id="qxIdentityName"','Nombre de la clínica o institución<input id="qxIdentityName" placeholder="Nombre que aparecerá junto al logo"');
 unique('id="qxIdentityBody" min="12" max="16"','id="qxIdentityBody" min="12" max="18"');
 unique('id="qxIdentityHeading" min="16" max="25"','id="qxIdentityHeading" min="16" max="32"');
 unique('id="qxIdentityLogoWidth" min="68" max="170"','id="qxIdentityLogoWidth" min="68" max="240"');
 unique('</div>\n<p id="qxIdentityMessage" role="status"></p>','</div><section class="qx-identity-preview" aria-label="Vista previa de la identidad"><small>Vista previa</small><img id="qxIdentityPreviewLogo" alt="" hidden><strong id="qxIdentityPreviewName"></strong><span id="qxIdentityPreviewSample">Panel de programación</span></section></div><p id="qxIdentityMessage" role="status"></p>');
 const validate="  const files=Array.from(state.patientFiles||[]),button=";
 unique(validate,`  const pendingIntake=!editingId&&Boolean(window.QxCups?.intakeActive());
  if(pendingIntake){
   if(!payload.documento.trim()||!payload.paciente.trim()||!payload.procedimiento.trim()||!window.QxCups.validCode(payload.cups)){
    appAlert('Completa documento, paciente, CUPS de seis caracteres y procedimiento.','error');return;
   }
   payload.pending=true;
   for(const key of ['fecha','hora','qno','horaIngreso'])delete payload[key];
  }
`+validate);
 const redirect='    const visibleDate=state.boardDate';
 unique(redirect,`    if(saved.pending||saved.case?.estado==='PENDIENTE PROGRAMACIÓN'){
     state.editPatientId=null;closeModal('patientModal');
     window.QxProgrammingWorkspace?.showPending();
     appAlert('Paciente guardado en Base de pacientes.','success');
     return;
    }
`+redirect);
 const scripts='<script src="/demo-seed.js"></script><script src="/pdf-template-editor.js"></script><script src="/prophylaxis-import.js"></script><script src="/operational-search.js"></script><link rel="stylesheet" href="/cups-catalog.css"><script src="/cups-catalog.js"></script>';
 return page.replace(/<\/body>\s*<\/html>\s*$/i,scripts+'</body></html>');
}
