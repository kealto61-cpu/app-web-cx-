import {expect,test} from 'bun:test';
import {readFileSync} from 'node:fs';
import '../public/approved-formats.js';
import '../public/programming-print.js';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const date='2026-12-18', rows=[
 {fecha:date,qno:'QNO 1',hora:'07:00',paciente:'Caso ficticio',especialista:'Cirujana de prueba',ordenante:'Ordenante distinto',anestesiologo:'Anestesia distinta'},
 {fecha:date,qno:'QNO 2',hora:'09:00',paciente:'Caso sin asignar',ordenante:'Ordenante distinto'}
];
test('acciones compactas de Operativo conservan las etiquetas y el registro abre solo al salir de QNO',()=>{
 const markup=html.slice(html.indexOf('const opIcons='),html.indexOf('let chiefDirectoryRead='));
 for(const label of ['Pasar a preparación quirúrgica','Ingresar a quirófano','Notificar acompañante','Cancelar procedimiento'])expect(markup).toContain(label);
 expect(markup).toContain('aria-label');
 expect(html).not.toContain('>Registro QX</button>');
 const start=html.indexOf('function shouldShowIntraop(');
 const gate=new Function(html.slice(start,html.indexOf('function intraoperativeRequired(',start))+';return shouldShowIntraop')();
 expect(gate({estado:'PROGRAMADO'},'QUIRÓFANO')).toBeFalse();
 expect(gate({estado:'PREPARACIÓN'},'QUIRÓFANO')).toBeFalse();
 expect(gate({estado:'QUIRÓFANO'},'RECUPERACIÓN')).toBeTrue();
 expect(gate({estado:'RECUPERACIÓN'},'ALTA')).toBeFalse();
});
test('programa institucional identifica al cirujano y nunca usa al ordenante como sustituto',()=>{
 const model=globalThis.QxApprovedFormats.program({date,rows});
 expect(model.sections[0].patients[0].info).toContainEqual(['Cirujano','Cirujana de prueba']);
 expect(model.sections[1].patients[0].info).toContainEqual(['Cirujano','Sin asignar']);
 expect(JSON.stringify(model)).not.toContain('Ordenante distinto');
 expect(JSON.stringify(model)).not.toContain('Anestesia distinta');
});
