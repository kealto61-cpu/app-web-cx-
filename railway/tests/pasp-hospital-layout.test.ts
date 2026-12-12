import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
const src=readFileSync('public/postop.js','utf8');
test('separa condición actual de contacto efectivo, sin quitar la valoración hospitalaria',()=>{
 const s=src.slice(src.indexOf('function openCall(number)'),src.indexOf('async function saveInitial'));
 expect(s).toContain('Condición actual del paciente');
 expect(s).toContain("normSearch(option)!=='hospitalizado'");
 expect(s).toContain("q('paspClinicalFields').disabled = !effective");
});
test('ajustes visibles separan plazos y contactos guiados',()=>{
 const s=src.slice(src.indexOf('function renderRulesConfig'),src.indexOf('function openCallRecord'));
 expect(s).toContain('Cuándo llamar');
 expect(s).toContain('Ajustes avanzados');
 expect(s).toContain('Agregar contacto');
 expect(s).not.toContain('directoryLines');
 expect(s).not.toContain('hospitalizedIncluded');
});
