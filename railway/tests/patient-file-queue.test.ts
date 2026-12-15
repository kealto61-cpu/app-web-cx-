import {expect,test} from 'bun:test';
import vm from 'node:vm';
import {programmingIntakePage} from '../intake-page';
const source=await Bun.file(new URL('../public/index.html',import.meta.url)).text();
test('la ficha conserva múltiples tipos y las acciones están junto al paciente',()=>{
 const html=programmingIntakePage(source);
 expect(html).toMatch(/id="patientFiles" type="file" multiple accept="[^"]*\.pdf[^"]*\.xlsx/);
 expect(html).toContain('id="fTipoDocumento"');
 expect(html).toContain('<th>Acciones</th><th>Paciente / documento</th>');
 expect(html).toContain('queuePatientFiles(e.target)');
});
test('selecciones sucesivas conservan archivos y descartan repetidos y no admitidos',()=>{
 const signature=source.indexOf('function queuePatientFiles(input)');
 const snippets=source.slice(signature,source.indexOf('function resetPatientAttachmentNames()',signature));
 const state={patientFiles:[] as any[]},notices:string[]=[];
 const context=vm.createContext({state,refreshPatientFileQueue:(message:string)=>notices.push(message)});
 vm.runInContext(snippets,context);
 const a={name:'orden.pdf',size:2048,lastModified:4};
 const b={name:'placa.jpg',size:900,lastModified:7};
 const c={name:'laboratorio.xlsx',size:600,lastModified:9};
 const bad={name:'no-permitido.exe',size:13,lastModified:1};
 const run=(files:any[])=>{const input={files,value:'escogido'};vm.runInContext('queuePatientFiles',context)(input);expect(input.value).toBe('');};
 run([a]);run([a,b,c,bad]);
 expect(state.patientFiles.map(x=>x.name)).toEqual(['orden.pdf','placa.jpg','laboratorio.xlsx']);
 expect(notices.at(-1)).toContain('no-permitido.exe');
});
