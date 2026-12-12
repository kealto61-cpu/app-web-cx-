import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
const script=readFileSync('public/postop.js','utf8');
test('nueva llamada omite campos retirados y solicita alarmas de eliminación solo si la respuesta lo amerita',()=>{
 const block=script.split('function openCall(number)')[1].split('async function saveInitial')[0];
 for(const label of ['extra.medicationAccess','extra.deviceDetails','extra.communicationBarrier','extra.recordedInClinicalRecord'])expect(block).not.toContain(label);
 expect(block).toContain("form.elements['clinical.oralTolerance']?.value==='No'");
 expect(block).toContain("form.elements['clinical.urinaryElimination']?.value==='No'");
 expect(block).toContain("form.elements['clinical.persistentVomiting']?.value==='Sí'");
});
test('Indicadores hospeda descargas consolidadas; la cola no las monta ni calcula indicadores',()=>{
 const mount=script.split('function mount()')[1].split('async function allEpisodes()')[0];
 const calls=mount.split('tabs.after(node)')[0];
 expect(calls).not.toContain('data-pasp="export"');
 expect(calls).not.toContain('pdf-consolidated');
 expect(mount).toContain("const host=q('view-indicadores')");
 expect(mount).toContain('host?.append(indicators)');
 expect(mount).not.toContain('await loadIndicators()');
});
