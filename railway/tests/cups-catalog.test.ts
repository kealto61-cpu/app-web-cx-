import { expect,test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { foldCups,normalizedCups,validatedCupsRows } from '../cups-catalog';
import { programmingIntakePage } from '../intake-page';

test('normaliza separadores y conserva ceros iniciales',()=>{
 expect(normalizedCups('01.23.45')).toBe('012345');
 expect(normalizedCups('12345')).toBe('');
 expect(foldCups('Cirugía de revisión')).toBe('CIRUGIA DE REVISION');
});

test('evita cargar códigos conflictivos y conserva una fila por CUPS',()=>{
 const r=validatedCupsRows([{code:'012345',procedure:'Descripción ficticia'},{code:'01.23.45',procedure:'Descripción ficticia'}]);
 expect(r.rows?.length).toBe(1);
 expect(validatedCupsRows([{code:'012345',procedure:'A'},{code:'012345',procedure:'B'}]).error).toContain('012345');
 expect(validatedCupsRows([{code:'012345',procedure:''}]).rows).toBeUndefined();
});

test('la vista añade el ingreso sin agenda y no modifica los scripts PDF embebidos',()=>{
 const source=readFileSync('public/index.html','utf8');
 const page=programmingIntakePage(source);
 expect(page.indexOf('/cups-catalog.js')).toBe(page.lastIndexOf('/cups-catalog.js'));
 expect(page.endsWith('<script src="/cups-catalog.js"></script></body></html>')).toBe(true);
 expect(page.includes('payload.pending=true')).toBe(true);
 const boundary=source.indexOf('<div class="program-tools">');
 expect(boundary).toBeGreaterThan(200000);
 expect(page.slice(0,boundary)).toBe(source.slice(0,boundary));
 expect(page).not.toContain('Buscar ficha');
 expect(page).not.toContain('id="programToolsMenu"');
 expect(page.indexOf('>Malla</button>')).toBeLessThan(page.indexOf('id="qxSpecManageOpen"'));
 expect(page).toContain('id="patientFiles" type="file" multiple');
});

test('Base de pacientes aloja el alta; ficha sin UVR y con ayudante Sí/No',()=>{
 const page=programmingIntakePage(readFileSync('public/index.html','utf8'));
 const registry=page.slice(page.indexOf('id="programPatientModal"'),page.indexOf('id="programBlockModal"'));
 expect(registry).toContain('id="newPatient"');
 expect(page.match(/id="newPatient"/g)?.length).toBe(1);
 expect(page).not.toContain('fUvr');
 expect(page).toContain('id="fAyudante"><option value="">Selecciona</option><option value="Sí">Sí</option><option value="No">No</option>');
 expect(page).toContain('class="field span4 qx-patient-notes"');
 expect(page).toContain('id="qxSpecOfferWeekdays"');
 expect(page).toContain('reloadRegistry?.()');
});

test('la hora de revisión de soportes no interrumpe el render de la agenda',()=>{
 const page=programmingIntakePage(readFileSync('public/index.html','utf8'));
 const body=page.slice(page.indexOf('function clinicalFileReviewMarkup('),page.indexOf('function clinicalFileReviewMarkup(')+650);
 const fmt=body.match(/stamp\.toLocaleString\('es-CO',({[^}]+})\)/)?.[1];
 expect(fmt).toContain("hourCycle:'h23'");
 const options=Function('return ('+fmt+');')() as Intl.DateTimeFormatOptions;
 const value=new Intl.DateTimeFormat('es-CO',options).format(new Date('2026-12-13T00:43:00Z'));
 expect(value).toContain('19:43');
});
