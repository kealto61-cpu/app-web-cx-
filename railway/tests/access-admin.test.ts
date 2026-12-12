import {test,expect} from 'bun:test';
import {grantable,activeSuperadmins,GRANTABLE_PERMISSIONS} from '../access-admin';
test('un perfil editable solo concede permisos de catálogo, sin comodín ni funciones retiradas',()=>{
 expect(grantable(['PROGRAMACION_VER','PROGRAMACION_VER','INDICADORES_VER'])).toEqual(['PROGRAMACION_VER','INDICADORES_VER']);
 expect(grantable(['*'])).toBeNull();
 expect(grantable(['CARGUE_MASIVO'])).toBeNull();
 expect(GRANTABLE_PERMISSIONS).not.toContain('USUARIOS_GESTIONAR');
});
test('solo los perfiles Superadmin activos cuentan para el control de último administrador',()=>{
 const row=(r:string,e:string)=>({payload:{ROL:r,ESTADO:e}});
 expect(activeSuperadmins([row('SUPERADMIN','ACTIVO'),row('SUPERADMIN','INACTIVO'),row('COORDINADOR','ACTIVO')])).toHaveLength(1);
});
