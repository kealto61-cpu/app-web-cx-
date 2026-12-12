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
