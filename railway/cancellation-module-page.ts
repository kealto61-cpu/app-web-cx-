export function cancellationModulePage(source:string){
 let page=source;
 function insert(needle:string,replacement:string){
  const at=page.indexOf(needle);
  if(at<0||page.indexOf(needle,at+needle.length)>=0)throw Error('No coincide el ancla de Cancelaciones.');
  page=page.slice(0,at)+replacement+page.slice(at+needle.length);
 }
 const nav='<button data-view="coordinacion">';
 insert(nav,`<button type="button" data-view="cancelaciones" class="hidden"><svg class="qx-nav-icon" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.65" aria-hidden="true"><circle cx="12" cy="12" r="8"/><path d="m9 9 6 6m0-6-6 6"/></svg><b>Cancelaciones</b></button>`+nav);
 const next='<section class="view" id="view-configuracion">';
 insert(next,`<section class="view" id="view-cancelaciones">
 <div class="hero"><div><h2>Cancelaciones quirúrgicas</h2><p id="qxCancelScope"></p></div></div>
 <form id="qxCancelFilters" class="panel">
  <div class="toolbar" style="grid-template-columns:repeat(auto-fit,minmax(min(100%,165px),1fr))">
   <label class="field"><span>Periodo</span><select id="qxCancelPeriod"><option value="MES">Mensual</option><option value="DIA">Día seleccionado</option><option value="RANGO">Rango de fechas</option></select></label>
   <label class="field" id="qxCancelMonthField"><span>Mes</span><input id="qxCancelMonth" type="month"></label>
   <label class="field" id="qxCancelFromField" hidden><span>Desde</span><input id="qxCancelFrom" type="date"></label>
   <label class="field" id="qxCancelToField" hidden><span>Hasta</span><input id="qxCancelTo" type="date"></label>
   <label class="field"><span>Especialidad</span><select id="qxCancelSpecialty"><option value="">Todas las especialidades</option></select></label>
   <button type="submit" class="btn">Consultar</button>
  </div>
 </form>
 <p id="qxCancelStatus" role="status" aria-live="polite"></p>
 <div id="qxCancelDashboard" hidden>
  <div class="metrics" id="qxCancelMetrics"></div>
  <div class="panel">
   <div class="qx-catalog-heading"><h3>Cancelaciones por especialidad</h3><label class="field"><span>Orden</span><select id="qxCancelSort"><option value="cantidad">Mayor cantidad</option><option value="tasa">Mayor tasa</option></select></label></div>
   <div class="table-wrap"><table><thead><tr><th scope="col">Especialidad</th><th scope="col">Programadas</th><th scope="col">Canceladas</th><th scope="col">Tasa</th></tr></thead><tbody id="qxCancelRank"></tbody></table></div>
   <p class="muted">Tasa = canceladas ÷ programadas. Compara también cuántas cirugías se programaron en cada especialidad.</p>
  </div>
  <div id="qxCancelBreakdowns" style="display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr));gap:12px;margin-top:12px"></div>
 </div>
 </section>`+next);
 insert('  const viewPerm={','  const viewPerm={cancelaciones:"INDICADORES_VER",');
 insert('if(v==="farmacia"&&!canSeeLogistics())return;', 'if(v==="cancelaciones"&&!hasUiPermission("INDICADORES_VER"))return;if(v==="farmacia"&&!canSeeLogistics())return;');
 insert('if(v==="farmacia")QxPharmacy.enter(state.session);', 'if(v==="farmacia")QxPharmacy.enter(state.session);if(v==="cancelaciones")await window.QxCancellationModule.enter(state.session);');
 insert('function returnToLogin(message){','function returnToLogin(message){window.QxCancellationModule?.clear();');
 return page.replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/cancellation-module.js"></script></body></html>');
}
