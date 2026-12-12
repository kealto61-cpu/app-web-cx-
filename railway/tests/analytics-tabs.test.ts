import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
import {analyticsPage} from '../analytics-page';
import {programmingIntakePage} from '../intake-page';
import {documentManagementPage} from '../document-management-page';
test('Operativo muestra un resumen; Indicadores separa cuatro submódulos sin duplicar controles',()=>{
 const source=readFileSync('public/index.html','utf8'),full=analyticsPage(programmingIntakePage(documentManagementPage(source)));
 const q=full.split('id="view-operativo"')[1].split('id="view-programacion"')[0];
 expect(q).toContain('id="qxOpsAnalytics"');
 expect(q).not.toContain('Imprimir tablero');
 const i=full.split('id="view-indicadores"')[1].split('id="view-coordinacion"')[0];
 for(const key of ['pasp','mci','kpi','specialty'])expect(i).toContain('data-qx-panel="'+key+'"');
 expect(i).not.toContain('<option value="cancelaciones">Cancelaciones</option>');
 expect(full.endsWith('<script src="/analytics-tabs.js"></script></body></html>')).toBe(true);
});
