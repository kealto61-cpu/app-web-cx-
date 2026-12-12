import {expect,test} from 'bun:test';
import {allowedSites,chooseSite,namespaceFor,adaptSiteSql,ident,siteGrants} from '../sites.ts';
const root='qx_preview_sedes',id='86e9c389-3eef-4fc9-b8ef-dbf2859ad03a';
const principal={id:'principal',name:'Principal',namespace:root},secondary={id,name:'Norte',namespace:namespaceFor(root,id)},all=[principal,secondary];
test('permisos por sede: usuarios anteriores conservan solo Principal; SUPERADMIN ve ambas',()=>{
 expect(siteGrants({})).toEqual(['principal']);
 expect(allowedSites(all,{ROL:'PROGRAMACION'})).toEqual([principal]);
 expect(chooseSite(all,{ROL:'PROGRAMACION','SEDES AUTORIZADAS':[id]},null)).toEqual(secondary);
 expect(chooseSite(all,{ROL:'PROGRAMACION','SEDES AUTORIZADAS':[id]},'principal')).toBeUndefined();
 expect(allowedSites(all,{ROL:'SUPERADMIN'})).toEqual(all);
 expect(namespaceFor('otro_tenant',id)).not.toBe(secondary.namespace);
 expect(()=>namespaceFor(root,'public')).toThrow();
 expect(()=>ident('abc";drop')).toThrow();
});
test('PASP y reglas del sitio se aíslan; el directorio institucional de usuarios no cambia',async()=>{
 const t={unsafe:async(q:string)=>q};
 const routed=adaptSiteSql(t,secondary,root,root);
 expect(await routed.unsafe('select * from '+root+'.qx_pasp_episodes')).toBe('select * from '+secondary.namespace+'.qx_pasp_episodes');
 expect(await routed.unsafe('select * from '+ident(root)+'.qx_users')).toBe('select * from '+ident(root)+'.qx_users');
 expect(await routed.unsafe('create schema if not exists '+root+';')).toBe('create schema if not exists '+secondary.namespace+';');
});
