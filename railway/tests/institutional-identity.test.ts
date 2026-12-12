import {test,expect} from 'bun:test';
import {readFileSync} from 'fs';
import {programmingIntakePage} from '../intake-page';
import {identityDefaults,normalizeProgrammingIdentity} from '../programming-workspace';
test('la vista previa y los tamaños ampliados coinciden con la validación del servidor',()=>{
 const input={...identityDefaults,name:'Clínica ficticia',logoWidth:224,bodySize:18,headingSize:30};
 expect(normalizeProgrammingIdentity(input)).toMatchObject(input);
 const panel=programmingIntakePage(readFileSync('public/index.html','utf8')).split('id="programIdentityDialog"')[1].split('</dialog>')[0];
 expect(panel).toContain('Nombre de la clínica o institución');
 expect(panel).toContain('id="qxIdentityLogoWidth" min="68" max="240"');
 expect(panel).toContain('id="qxIdentityPreviewLogo"');
 expect(panel).toContain('id="qxIdentityPreviewName"');
});
test('el encabezado usa el nombre de la institución sin texto genérico de Cirugía',()=>{
 const script=readFileSync('public/programming-chrome.js','utf8');
 const brand=script.split('function css(data)')[1].split('async function load(s)')[0];
 expect(brand).toContain('title.textContent=clinic');
 expect(brand).toContain('title.hidden=!clinic');
 expect(brand).not.toContain("f.name||'Cirugía'");
});
