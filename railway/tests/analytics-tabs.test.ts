import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
import {analyticsPage} from '../analytics-page';
import {programmingIntakePage} from '../intake-page';
import {documentManagementPage} from '../document-management-page';
import {cancellationModulePage} from '../cancellation-module-page';
test('Operativo no muestra resúmenes de indicadores; Indicadores agrupa sus módulos con KPI y especialidades juntos',()=>{
 const source=readFileSync('public/index.html','utf8'),full=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(source))));
 const q=full.split('id="view-operativo"')[1].split('id="view-programacion"')[0];
 expect(q).not.toContain('id="qxOpsAnalytics"');
 expect(q).toContain('id="opMetrics"');
 expect(q).not.toContain('refreshOperational');
 expect(q).not.toContain('Imprimir tablero');
 const i=full.split('id="view-indicadores"')[1].split('id="view-coordinacion"')[0];
 for(const key of ['pasp','mci','kpi','cancelaciones','control-operativo']){expect(i).toContain('data-qx-panel="'+key+'"');expect(i).toContain('data-qx-analytics="'+key+'"');}
 expect(i).toContain('id="qxAnalyticsHome"');
 expect(i).not.toContain('data-qx-analytics="specialty"');
 expect(i).not.toContain('data-qx-panel="specialty"');
 const kpi=i.split('id="indicatorKpiDetails"')[1].split('id="indicatorMciDetails"')[0];
 expect(kpi).toContain('id="qxSpecialtyFilter"');
 expect(kpi).toContain('id="kpiPeriod"');
 expect(kpi).not.toContain('id="qxSpecialtyPeriod"');
 expect(kpi).toContain('Resumen por especialidad');
 expect(i).toContain('Volver a módulos');
 expect(full).not.toContain('data-view="cancelaciones"');
 expect(full.indexOf('id="qxCancelDashboard"')).toBe(full.lastIndexOf('id="qxCancelDashboard"'));
 expect(i).not.toContain('<option value="cancelaciones">Cancelaciones</option>');
 expect(full.endsWith('<script src="/analytics-tabs.js?v=3.1"></script></body></html>')).toBe(true);
});
