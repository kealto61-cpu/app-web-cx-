import {test,expect} from 'bun:test';
import {adminRailwayPage} from '../admin-railway-page';
import {handleRailwayAdminAccess,railwayAdminAccess} from '../admin-railway-access';
import {programmingIntakePage} from '../intake-page.ts';
import {cancellationModulePage} from '../cancellation-module-page.ts';
import {documentManagementPage} from '../document-management-page.ts';
import {analyticsPage} from '../analytics-page.ts';
const project='3cf70db0-0f10-4442-bbd7-e27600d19fad',service='0ea3c5f9-5399-413d-b15c-41e99d388b6e',database='05384d20-cd44-41be-a6f9-68bc75c1aea6',environment='a04d35c8-1db6-4935-b6eb-388e639812fd';
const env={RAILWAY_PROJECT_ID:project,RAILWAY_SERVICE_ID:service,QX_RAILWAY_POSTGRES_SERVICE_ID:database,RAILWAY_ENVIRONMENT_ID:environment,QX_RESEND_API_KEY:'test-secret-value',QX_AUTH_EMAIL_FROM:'only@example.invalid'};
test('los accesos de Railway se derivan del entorno sin devolver secretos ni estado de respaldos',()=>{
 const value=railwayAdminAccess(env);
 expect(value).toEqual({recoveryConfigured:true,railway:{app:'https://railway.com/project/'+project+'/service/'+service+'?environmentId='+environment,appService:true,database:'https://railway.com/project/'+project+'/service/'+database+'?environmentId='+environment,databaseService:true}});
 expect(JSON.stringify(value)).not.toMatch(/test-secret-value|only@example|backup|active/);
 expect(railwayAdminAccess({...env,RAILWAY_PROJECT_ID:'outside.invalid',QX_RESEND_API_KEY:' '}).railway.app).toBeNull();
 expect(railwayAdminAccess({...env,QX_RAILWAY_POSTGRES_SERVICE_ID:'javascript:alert(1)'}).railway.database).toBe('https://railway.com/project/'+project+'?environmentId='+environment);
 expect(railwayAdminAccess({...env,QX_RAILWAY_POSTGRES_SERVICE_ID:service}).railway.databaseService).toBe(false);
 expect(railwayAdminAccess({}).railway).toEqual({app:null,appService:false,database:null,databaseService:false});
});
test('los enlaces se entregan únicamente a SUPERADMIN y el endpoint no ejecuta cambios',async()=>{
 const get=new Request('https://example.invalid/api/admin/railway-access'),post=new Request(get,{method:'POST'}),json=(value,status=200)=>Response.json(value,{status});
 expect(handleRailwayAdminAccess(get,'ADMIN',env,json).status).toBe(403);
 expect(handleRailwayAdminAccess(get,'',env,json).status).toBe(403);
 expect(handleRailwayAdminAccess(post,'SUPERADMIN',env,json).status).toBe(405);
 expect((await handleRailwayAdminAccess(get,'SUPERADMIN',env,json).json()).railway.databaseService).toBe(true);
});
test('el panel mantiene usuarios y seguridad personal y agrega acciones de infraestructura y tarjetas de sede',async()=>{
 const source=await Bun.file('./public/index.html').text(),content=analyticsPage(programmingIntakePage(documentManagementPage(cancellationModulePage(adminRailwayPage(source)))));
 for(const control of ['qxRailwayRecovery','qxRailwayBackups','qxConfigOpenSecurity','qxConfigOpenUsers','qxUserSites'])expect(content.split('id="'+control+'"')).toHaveLength(2);
 expect(content).toContain('qx-user-sites-field');
 expect(content).toContain('Este panel no confirma si hay respaldos activos.');
 expect(content).toContain('if(tab==="acceso")await window.QxRailwayAccess?.load();');
 expect(content).toContain('Mi correo y autenticador');
 expect(content).toContain('Gestionar usuarios y contraseñas');
});
