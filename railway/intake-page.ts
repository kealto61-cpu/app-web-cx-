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
 unique('<div class="field"><label for="fHoraIngreso">Hora de ingreso</label><input id="fHoraIngreso" type="time"></div>','<input id="fHoraIngreso" type="hidden">');
 unique('<span>CUPS adicionales</span>','<label for="fCups">Procedimiento</label>');
 unique('<label>Archivos / soportes del paciente</label><input id="patientFiles" type="file" multiple>', '<label for="patientFiles">Historia clínica, órdenes e imágenes</label><input id="patientFiles" type="file" multiple accept=".pdf,.jpg,.jpeg,.png,.webp,.doc,.docx"><button id="qxReadChosenOrder" class="btn soft sm" type="button" hidden>Leer orden</button><select id="qxOrderFile" aria-label="Archivo de la orden" hidden></select>');
 unique('const pdf=state.patientFiles.find(isPatientReadableFile);if(pdf&&!state.editPatientId)await readPatientFileIntoForm(pdf);else $("patientFilesStatus").textContent=state.patientFiles.length+" archivo(s) seleccionados. Se guardarán con el paciente.";','$("patientFilesStatus").textContent=state.patientFiles.length+" archivo(s) seleccionados.";');
 unique('function openPatient(){','function openPatient(){window.QxCups?.intakeStart();');
 unique('function editPatient(id){','function editPatient(id){window.QxCups?.forEdit();');

 unique('  if(editingId){delete payload.fecha;delete payload.hora;delete payload.qno;}','  delete payload.horaIngreso; delete payload.ordenante; if(editingId){delete payload.fecha;delete payload.hora;delete payload.qno;delete payload.especialista;}');
 const extraMenu=/<details class="program-menu" id="programToolsMenu">[\s\S]*?<\/details>/;
 const menu=page.match(extraMenu)?.[0];
 if(!menu)throw new Error('Ancla de herramientas de programación no coincide.');
 const actions=menu.slice(menu.indexOf('<button'),menu.lastIndexOf('</div>')).trim();
 unique(menu,'');
 const gridButton='<button type="button" class="btn soft" data-program-tab="grid" aria-pressed="false">Malla</button>';
 const batchActions=actions.match(/<button[^>]*id="qxBatch(?:Purchases|Central)"[^>]*>[^<]*<\/button>/g)||[];
 const otherActions=batchActions.reduce((s,x)=>s.replace(x,''),actions);
 const notification='<button type="button" class="btn soft" id="qxSpecManageOpen" data-program-edit>Solicitudes de especialistas</button>';
 unique(notification,'');
 unique(gridButton,gridButton+notification+batchActions.join('').replace('Órdenes de compra','Solicitudes de compra').replace('Equipos para Central','Solicitudes de instrumental')+'<button type="button" class="btn soft" id="qxBatchSupplies" data-program-edit>Solicitudes de insumos</button>');
 const toolAnchor='<button class="btn" id="newPatient">Nuevo caso</button>';
 unique(toolAnchor,toolAnchor+otherActions);
 unique('<p id="programGridStatus" aria-live="polite"></p>','<p id="programGridStatus" aria-live="polite"></p><div id="qxMonthlyRoster" class="panel table-wrap" role="region" aria-label="Malla mensual" tabindex="0"></div><details id="qxManageBlocks" data-program-edit><summary>Gestionar bloques</summary></details>');
 const validate="  if(payload.instrumental.trim()&&!payload.casaComercial.trim())";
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
     appAlert('Paciente guardado en Pendientes. Desde allí puedes programarlo.','success');
     return;
    }
`+redirect);
 const scripts='<script src="/operational-search.js"></script><link rel="stylesheet" href="/cups-catalog.css"><script src="/cups-catalog.js"></script>';
 return page.replace(/<\/body>\s*<\/html>\s*$/i,scripts+'</body></html>');
}
