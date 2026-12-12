import {test,expect} from 'bun:test';
import {identityDefaults,normalizeProgrammingIdentity,safeBackdropOpacity} from '../programming-workspace';
const png='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=';
test('acepta texturas y tipografías con tope de contraste, y usa fondo liso con configuraciones anteriores',()=>{
 const old={...identityDefaults};delete (old as any).texture;delete (old as any).backdrop;
 expect(normalizeProgrammingIdentity(old)?.texture).toBe('none');
 for(const font of ['segoe','verdana','tahoma','trebuchet','times','courier'])
  expect(normalizeProgrammingIdentity({...old,font,texture:'dots',backdropOpacity:19})?.font).toBe(font);
 const max=safeBackdropOpacity('#FFFFFF','#555555','#757575');
 expect(max).toBe(0);
 expect(normalizeProgrammingIdentity({...old,background:'#FFFFFF',text:'#555555',accent:'#757575',texture:'grid',backdropOpacity:99})?.backdropOpacity).toBe(0);
});
test('normaliza PNG raster y no admite URL, SVG, metadatos anexados ni un fondo sin imagen',()=>{
 expect(normalizeProgrammingIdentity({...identityDefaults,texture:'image',backdrop:{base64:png}})?.backdrop).toEqual({base64:png});
 expect(normalizeProgrammingIdentity({...identityDefaults,texture:'image'})?.texture).toBe('none');
 expect(normalizeProgrammingIdentity({...identityDefaults,backdrop:{base64:'https://ejemplo.invalid/fondo.png'}})).toBe(null);
 const trailing=Buffer.concat([Buffer.from(png,'base64'),Buffer.from('texto')]).toString('base64');
 expect(normalizeProgrammingIdentity({...identityDefaults,backdrop:{base64:trailing}})).toBe(null);
});
