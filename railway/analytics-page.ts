export function analyticsPage(source:string) {
 let page=source;
 function only(anchor:string, replacement:string){
  const at=page.indexOf(anchor);
  if(at<0||page.indexOf(anchor,at+anchor.length)>=0)throw Error('No coincide el ancla del tablero de indicadores.');
  page=page.slice(0,at)+replacement+page.slice(at+anchor.length);
 }
 only('<div class="metrics" id="opMetrics"></div>', '<div class="metrics" id="opMetrics"></div><section id="qxOpsAnalytics" class="panel qx-ops-analytics" hidden aria-label="Resumen mensual de indicadores"></section>');
 const span='<section class="view" id="view-indicadores"><div id="programmingIndicators"></div>';
 only(span,`<section class="view" id="view-indicadores">
 <div class="hero"><div><h2>Indicadores</h2></div></div>
 <nav id="qxAnalyticsTabs" class="program-tabbar" aria-label="Análisis quirúrgico">
  <button type="button" class="btn soft" data-qx-analytics="pasp">Seguimiento postoperatorio</button>
  <button type="button" class="btn soft" data-qx-analytics="mci">MCI</button>
  <button type="button" class="btn soft" data-qx-analytics="kpi">KPI</button>
  <button type="button" class="btn soft" data-qx-analytics="specialty">Por especialidad</button>
 </nav>
 <div id="qxAnalyticsPasp" data-qx-panel="pasp" hidden></div>
 <section id="qxAnalyticsSpecialty" class="panel" data-qx-panel="specialty" hidden>
  <div class="qx-catalog-heading"><h3>Indicadores por especialidad</h3><button id="qxSpecialtyRefresh" type="button" class="btn soft sm">Actualizar</button></div>
  <div class="program-tabbar"><label class="field">Periodo<select id="qxSpecialtyPeriod"><option value="MES">Mes de la fecha seleccionada</option><option value="DIA">Solo la fecha seleccionada</option></select></label>
   <label class="field">Especialidad<input type="search" id="qxSpecialtyFilter" placeholder="Buscar especialidad"></label></div>
  <p id="qxSpecialtyStatus" role="status" aria-live="polite"></p>
  <div class="table-wrap" tabindex="0"><table><thead><tr><th>Especialidad</th><th>Programadas brutas</th><th>Canceladas</th><th>Netas</th><th>Realizadas</th><th>Tasa de realización</th><th>Tasa de cancelación</th></tr></thead><tbody id="qxSpecialtyRows"></tbody></table></div>
 </section>
 <details id="qxIndicatorExecutive" class="panel" hidden><summary>Informe mensual de indicadores</summary><div id="programmingIndicators"></div></details>`);
 only('<details id="indicatorKpiDetails" class="panel">','<details id="indicatorKpiDetails" class="panel" data-qx-panel="kpi" hidden>');
 only('<details id="indicatorMciDetails" class="panel">','<details id="indicatorMciDetails" class="panel" data-qx-panel="mci" hidden>');
 // Deja vigentes los motores de reportes. Sus vistas duplicadas salen del selector.
 for(const item of ['<option value="especialidades">Especialidades</option>','<option value="cancelaciones">Cancelaciones</option>'])
  only(item,'');
 only('["INDICADORES_VER","CUIDADOS_POSTOP","COORDINACION_VER"].some(hasUiPermission)','["INDICADORES_VER","CUIDADOS_POSTOP","COORDINACION_VER","PASP_COORDINACION_GESTIONAR","PASP_SEGURIDAD_GESTIONAR"].some(hasUiPermission)');
 only('    state.boardDate=date;renderOp(data);renderProgram();refreshPendingPatientControls();',
  '    state.boardDate=date;renderOp(data);renderProgram();refreshPendingPatientControls();if(state.view==="operativo")window.QxAnalyticsTabs?.refreshOperational();');
 only('await Promise.all([indicatorsUi.refresh(),api("/api/indicator-print")','await Promise.all([window.QxAnalyticsTabs?.enter(),api("/api/indicator-print")');
 only('$("indicatorKpiDetails").addEventListener("toggle",refreshIndicatorDetails);','');
 only('$("indicatorMciDetails").addEventListener("toggle",refreshIndicatorDetails);','');
 only('),refreshIndicatorDetails()]);}',')]);}');
 only('function returnToLogin(message){','function returnToLogin(message){window.QxAnalyticsTabs?.clear();');
 return page.replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/analytics-tabs.js"></script></body></html>');
}
