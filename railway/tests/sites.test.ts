import {expect,test} from 'bun:test';
import {allowedSites,chooseSite,namespaceFor,adaptSiteSql,ident,siteGrants,siteSchema,siteAdmin} from '../sites.ts';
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
test('sede: alta y edición de contactos, predeterminados vacíos, validación y permisos',async()=>{
 const rows=[{...principal,phone:'',address:''},{...secondary,phone:'',address:''}],events:string[]=[];
 const db:any={begin:(f:any)=>f(db),unsafe:async(q:string,a:any[]=[])=>{
  if(q.startsWith('select '))return rows.map(r=>({...r}));
  if(q.startsWith('insert ')){const [id,name,namespace,phone,address]=a;rows.push({id,name,namespace,phone,address});}
  if(q.startsWith('update ')){const [name,phone,address,id]=a;Object.assign(rows.find(r=>r.id===id)!,{name,phone,address});}
 }};
 function send(method:string,role:string,data?:unknown,suffix='',grants?:string[]){
  const url=new URL('https://example.invalid/api/sites'+suffix);
  return siteAdmin(new Request(url,{method}),url,{db,root,account:{payload:{ROL:role,...(grants?{'SEDES AUTORIZADAS':grants}:{})}},s:{role},
   body:async()=>data,json:(p:any,status=200)=>({p,status}),audit:async(_s:any,event:string)=>events.push(event),initialize:async()=>{},rooms:async()=>[]});
 }
 expect(siteSchema).toContain("add column if not exists phone text not null default ''");
 expect(siteSchema).toContain("add column if not exists address text not null default ''");
 const create=await send('POST','SUPERADMIN',{name:'Oriente',rooms:['QNO 1'],phone:' +57 601 555 0000 ext. 7 ',address:' Calle 12 # 3-45 '});
 expect(create.status).toBe(201);
 expect(create.p.site).toEqual({id:create.p.site.id,name:'Oriente',phone:'+57 601 555 0000 ext. 7',address:'Calle 12 # 3-45'});
 const sid=create.p.site.id;
 expect((await send('GET','PROGRAMACION')).p.sites).toEqual([{id:'principal',name:'Principal',address:'',phone:''}]);
 expect((await send('GET','PROGRAMACION',undefined,'',[sid])).p.sites).toEqual([create.p.site]);
 expect((await send('POST','PROGRAMACION',{id:sid,name:'Oriente',phone:'1'})).status).toBe(403);
 expect((await send('POST','SUPERADMIN',{id:sid,name:'Oriente',address:'x'.repeat(201)})).status).toBe(400);
 expect((await send('POST','SUPERADMIN',{id:sid,name:'Oriente',phone:123})).status).toBe(400);
 expect((await send('POST','SUPERADMIN',{id:sid,name:'Oriente',phone:'\u0000'})).status).toBe(400);
 expect((await send('POST','SUPERADMIN',{id:sid,name:'Oriente 2'})).p.site.phone).toBe(create.p.site.phone);
 const update=await send('POST','SUPERADMIN',{id:sid,name:'Oriente 2',phone:'',address:'Nueva dirección'});
 expect(update.p.site).toEqual({id:sid,name:'Oriente 2',phone:'',address:'Nueva dirección'});
 expect(events).toEqual(['CREAR SEDE','ACTUALIZAR SEDE','ACTUALIZAR SEDE']);
});
