import {test,expect} from 'bun:test';
import {programmingIntakePage} from '../intake-page';
test('Programación conserva la base, insumos, compras e instrumental sin accesos duplicados',async()=>{
 const webpage=programmingIntakePage(await Bun.file(new URL('../public/index.html',import.meta.url)).text());
 const section=webpage.split('id="view-programacion"')[1].split('id="view-especialistas"')[0];
 const registry=webpage.split('id="programPatientModal"')[1].split('id="programBlockModal"')[0];
 expect(section).not.toContain('id="newPatient"');
 expect(registry).toContain('id="newPatient">Agregar paciente');
 for(const area of ['COMPRAS','CENTRAL','INSUMOS'])
  expect(section.split('data-qx-send-batch="'+area+'"')).toHaveLength(2);
 for(const id of ['programRegistryBtn','qxBatchPurchases','qxBatchCentral','qxBatchSupplies','qxBasketSend'])
  expect(section.split('id="'+id+'"')).toHaveLength(2);
 for(const id of ['programRoomsBtn','materialReportBtn','qxBatchSignature','programPending'])
  expect(section).not.toContain('id="'+id+'"');
 expect(section).not.toContain('data-program-tab="pending"');
 expect(registry).toContain('id="programPending"');
 expect(registry).toContain('id="pendingBody"');
 expect(registry).toContain('id="registryDocument"');
 expect(registry).toContain('id="registryFilterSpecialty"');
 expect(section).toMatch(/id="programRegistryBtn"[^>]*target="_blank"[^>]*rel="noopener noreferrer"/);
});
