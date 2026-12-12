import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
import {analyticsPage} from '../analytics-page';
import {programmingIntakePage} from '../intake-page';
import {documentManagementPage} from '../document-management-page';
import {cancellationModulePage} from '../cancellation-module-page';
test('Operativo no muestra resúmenes de indicadores; Indicadores conserva cinco módulos',()=>{
 const source=readFileSync('public/index.html','utf8'),full=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(source))));
 const q=full.split('id="view-operativo"')[1].split('id="view-programacion"')[0];
 expect(q).not.toContain('id="qxOpsAnalytics"');
 expect(q).toContain('id="opMetrics"');
 expect(q).not.toContain('refreshOperational');
 expect(q).not.toContain('Imprimir tablero');
 const i=full.split('id="view-indicadores"')[1].split('id="view-coordinacion"')[0];
 for(const key of ['pasp','mci','kpi','specialty','cancelaciones']){expect(i).toContain('data-qx-panel="'+key+'"');expect(i).toContain('data-qx-analytics="'+key+'"');}
 expect(i).toContain('id="qxAnalyticsHome"');
 expect(i).toContain('Volver a módulos');
 expect(full).not.toContain('data-view="cancelaciones"');
 expect(full.indexOf('id="qxCancelDashboard"')).toBe(full.lastIndexOf('id="qxCancelDashboard"'));
 expect(i).not.toContain('<option value="cancelaciones">Cancelaciones</option>');
 expect(full.endsWith('<script src="/analytics-tabs.js"></script></body></html>')).toBe(true);
});
