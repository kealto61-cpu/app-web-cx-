import {cancellationPanelHtml} from './cancellation-module-page.ts';
export function analyticsPage(source:string) {
 let page=source;
 function only(anchor:string, replacement:string){
  const at=page.indexOf(anchor);
  if(at<0||page.indexOf(anchor,at+anchor.length)>=0)throw Error('No coincide el ancla del tablero de indicadores.');
  page=page.slice(0,at)+replacement+page.slice(at+anchor.length);
 }
 const span='<section class="view" id="view-indicadores"><div id="programmingIndicators"></div>';
 only(span,`<section class="view" id="view-indicadores">
 <div class="hero qx-analytics-heading"><div><h2 id="qxAnalyticsTitle" tabindex="-1">Indicadores</h2></div>
  <button type="button" class="btn soft" id="qxAnalyticsBack" hidden>Volver a módulos</button>
 </div>
 <div id="qxAnalyticsHome">
  <nav id="qxAnalyticsTabs" class="qx-analytics-menu" aria-label="Módulos de indicadores">
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="pasp" aria-controls="qxAnalyticsPasp"><b>Seguimiento postoperatorio</b><small>Contactos, seguimiento y trazabilidad.</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="mci" aria-controls="indicatorMciDetails"><b>MCI</b><small>Metas, cumplimiento y evolución.</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="kpi" aria-controls="indicatorKpiDetails"><b>KPI por especialidad</b><small>Realización, cancelaciones, tiempos y productividad quirúrgica.</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="cancelaciones" aria-controls="qxAnalyticsCancel"><b>Cancelaciones</b><small>Tasas, cantidades y motivos.</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="soporte-tecnico" aria-controls="qxTechnicalMetrics"><b>Soporte técnico</b><small>Tickets y gestión por dependencia</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="control-operativo" aria-controls="qxOperationalMetrics"><b>Control operativo</b><small>Registros, aseo y carro de paro</small></button>
   <button type="button" class="panel qx-analytics-card" data-qx-analytics="seguridad-paciente" aria-controls="qxSafetyIndicators"><b>Seguridad del paciente</b><small>Reportes por estado y tipo, e indicador de profilaxis</small></button>
 </nav>
  <details id="qxIndicatorExecutive" class="panel" hidden><summary>Exportar informe mensual</summary><div id="programmingIndicators"></div></details>
 </div>
 <div id="qxSafetyIndicators" data-qx-panel="seguridad-paciente" hidden><div id="qxSafetyCaseIndicators"></div><div class="panel" id="qxProphylaxisIndicators"></div></div>
 <div id="qxTechnicalMetrics" data-qx-panel="soporte-tecnico" hidden></div>
 <div id="qxOperationalMetrics" data-qx-panel="control-operativo" hidden></div>
 <div id="qxAnalyticsPasp" data-qx-panel="pasp" hidden></div>
 ${cancellationPanelHtml}`);
 only('<details id="indicatorKpiDetails" class="panel">','<details id="indicatorKpiDetails" class="panel" data-qx-panel="kpi" hidden>');
 only('<details id="indicatorMciDetails" class="panel">','<details id="indicatorMciDetails" class="panel" data-qx-panel="mci" hidden>');
 // Deja vigentes los motores de reportes. Sus vistas duplicadas salen del selector.
 for(const item of ['<option value="especialidades">Especialidades</option>','<option value="cancelaciones">Cancelaciones</option>'])
  only(item,'');
 only('["INDICADORES_VER","CUIDADOS_POSTOP","COORDINACION_VER","CONTROL_EXPORTAR","SEGURIDAD_PACIENTE_GESTIONAR","TICKETS_INDICADORES"].some(hasUiPermission)','["INDICADORES_VER","CUIDADOS_POSTOP","COORDINACION_VER","PASP_COORDINACION_GESTIONAR","PASP_SEGURIDAD_GESTIONAR","CONTROL_EXPORTAR","SEGURIDAD_PACIENTE_GESTIONAR","TICKETS_INDICADORES"].some(hasUiPermission)');
 only('await Promise.all([indicatorsUi.refresh(),api("/api/indicator-print")','await Promise.all([window.QxAnalyticsTabs?.enter(),api("/api/indicator-print")');
 only('$("indicatorKpiDetails").addEventListener("toggle",refreshIndicatorDetails);','');
 only('$("indicatorMciDetails").addEventListener("toggle",refreshIndicatorDetails);','');
 only('),refreshIndicatorDetails()]);}',')]);}');
 only("const first=visible.find(b=>b.dataset.view===QxSites.savedView())||visible[0];",
  "const saved=QxSites.savedView();const first=visible.find(b=>b.dataset.view===(['cancelaciones','kpi','specialty','especialidades'].includes(saved)?'indicadores':saved))||visible[0];");
 only('function returnToLogin(message){','function returnToLogin(message){window.QxAnalyticsTabs?.clear();');
 return page.replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/analytics-tabs.js?v=3.1"></script></body></html>');
}
