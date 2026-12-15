export function documentManagementPage(source:string){
 let page=source;
 function unique(needle:string,value:string){
  const at=page.indexOf(needle);
  if(at<0||page.indexOf(needle,at+needle.length)>=0)throw Error('No coincide el ancla de Gestión documental.');
  page=page.slice(0,at)+value+page.slice(at+needle.length);
 }
 const nav='<button data-view="configuracion" id="configNavBtn"';
 unique(nav,`<button type="button" data-view="documentos" class="hidden"><svg class="qx-nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><path d="M4 6h6l2 2h8v11H4zM7 12h10m-10 3h7"/></svg><b>Gestión documental</b></button>`+nav);
 const section='<section class="view" id="view-configuracion">';
 unique(section,`<section class="view" id="view-documentos">
  <div class="hero"><div><h2>Gestión documental</h2><p id="qxDocsSite"></p></div><button type="button" class="btn" id="qxDocsAdd" hidden>Cargar PDF</button></div>
  <div class="panel">
   <div class="toolbar" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,210px),1fr))">
    <label class="field"><span>Categoría</span><select id="qxDocsCategory"><option value="">Todas las categorías</option><option value="PROTOCOLO">Protocolos institucionales</option><option value="FORMATO">Formatos institucionales</option><option value="CONTINGENCIA">Contingencia</option><option value="OTRO">Otros documentos</option></select></label>
    <label class="field"><span>Buscar documento</span><input id="qxDocsQuery" type="search" maxlength="180" placeholder="Título o código"></label>
   </div>
   <p id="qxDocsStatus" role="status" aria-live="polite"></p>
   <div id="qxDocsList"></div>
   <div class="program-tabbar"><button type="button" class="btn soft sm" id="qxDocsPrev" hidden>Anterior</button><button type="button" class="btn soft sm" id="qxDocsNext" hidden>Siguiente</button></div>
  </div>
  <details class="panel"><summary>Programa de Seguridad del Paciente</summary><div id="qxSafetyLibrary"></div></details>
 </section>
 <dialog class="panel" id="qxDocsDialog" aria-labelledby="qxDocsTitle" style="width:min(92vw,580px);max-height:88dvh">
  <form id="qxDocsForm"><div class="qx-catalog-heading"><h3 id="qxDocsTitle">Cargar documento institucional</h3><button type="button" class="btn soft sm" id="qxDocsClose">Cerrar</button></div>
   <label class="field"><span>Categoría</span><select name="category" required><option value="PROTOCOLO">Protocolo institucional</option><option value="FORMATO">Formato institucional</option><option value="CONTINGENCIA">Contingencia</option><option value="OTRO">Otro documento</option></select></label>
   <label class="field"><span>Título</span><input name="title" required maxlength="180"></label>
   <div class="program-fields"><label class="field"><span>Código</span><input name="code" maxlength="60"></label><label class="field"><span>Versión</span><input name="version" maxlength="30"></label></div>
   <label class="field"><span>Archivo PDF (máximo 8 MB)</span><input type="file" name="file" accept=".pdf,application/pdf" required></label>
   <p class="muted">Carga documentos institucionales, sin datos de pacientes.</p><p id="qxDocsFormStatus" aria-live="polite" role="status"></p>
   <button class="btn" id="qxDocsSave" type="submit">Guardar documento</button>
  </form>
 </dialog>`+section);
 unique('    if(b.dataset.view==="farmacia")','    if(b.dataset.view==="documentos"){b.classList.toggle("hidden",!window.QxDocumentManagement?.allowed(state.session));return}\n    if(b.dataset.view==="farmacia")');
 unique('const PERMISSION_LABELS={','const PERMISSION_LABELS={\n"DOCUMENTOS_VER":["Consultar gestión documental","Consultar y descargar documentos institucionales de la sede autorizada."],');
 unique('if(v==="farmacia"&&!canSeeLogistics())return;', 'if(v==="documentos"&&!window.QxDocumentManagement?.allowed(state.session))return;if(v==="farmacia"&&!canSeeLogistics())return;');
 unique('if(v==="farmacia")QxPharmacy.enter(state.session);','if(v==="farmacia")QxPharmacy.enter(state.session);if(v==="documentos")await window.QxDocumentManagement.enter(state.session);');
 unique('function returnToLogin(message){','function returnToLogin(message){window.QxDocumentManagement?.clear();');
 return page.replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/document-management.js"></script></body></html>');
}
