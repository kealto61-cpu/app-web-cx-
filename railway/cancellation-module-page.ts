export const cancellationPanelHtml=`<section id="qxAnalyticsCancel" data-qx-panel="cancelaciones" hidden aria-labelledby="qxAnalyticsTitle">
 <p id="qxCancelScope" class="muted"></p>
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
 </section>`;

export function cancellationModulePage(source:string){
 return source.replace(/<\/body>\s*<\/html>\s*$/i,'<script src="/cancellation-module.js"></script></body></html>');
}
