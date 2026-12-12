import {createHash,randomUUID} from 'node:crypto';
export const PRIMARY_SITE='principal';
export const siteSchema=`
create table if not exists qx_sites(
 id text primary key,name text not null,namespace text not null unique,created_at timestamptz not null default now()
);
alter table qx_sites add column if not exists phone text not null default '';
alter table qx_sites add column if not exists address text not null default '';
create unique index if not exists qx_sites_name_idx on qx_sites(lower(name));
create table if not exists qx_site_transfers(
 id text primary key,case_id text not null,from_site text not null references qx_sites(id),
 to_site text not null references qx_sites(id),actor text not null,details jsonb not null,
 created_at timestamptz not null default now()
);
`;
export function ident(s:string){
 if(!/^[a-z_][a-z0-9_]{0,62}$/i.test(s))throw new Error('Identificador de datos inválido.');
 return '"'+s+'"';
}
type Site={id:string,name:string,namespace:string,phone?:string,address?:string};
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export function namespaceFor(root:string,id:string){
 if(id===PRIMARY_SITE)return root;
 if(!uuid.test(id))throw new Error('Sede inválida.');
 return 'qx_s_'+createHash('sha256').update(root+':'+id).digest('hex').slice(0,42);
}
export function siteGrants(profile:any){
 return Array.isArray(profile?.['SEDES AUTORIZADAS'])?profile['SEDES AUTORIZADAS']: [PRIMARY_SITE];
}
export const allowedSites=(all:Site[],profile:any)=>profile?.ROL==='SUPERADMIN'?all:all.filter(s=>siteGrants(profile).includes(s.id));
export const publicSite=(x:Site)=>({id:x.id,name:x.name,phone:x.phone??'',address:x.address??''});
export async function siteRows(db:any,root:string):Promise<Site[]>{
 return db.unsafe('select id,name,namespace,phone,address from '+ident(root)+".qx_sites order by (id='principal') desc,name");
}
export async function initSites(db:any,root:string){
 await db.unsafe(siteSchema);
 await db.unsafe('insert into '+ident(root)+'.qx_sites(id,name,namespace) values($1,$2,$3) on conflict(id) do nothing',[PRIMARY_SITE,'Sede principal',root]);
}
export function adaptSiteSql(tx:any,site:Site,root:string,simulation:string){
 // SQL here is application-owned. Only the one legacy qualified simulation namespace is remapped.
 const legacy=new RegExp('\\b'+simulation+'(?=\\.(?:qx_pasp_\\w+|qx_application_settings\\w*|qx_prophylaxis_rules|qx_event_outbox)\\b|\\s*;)','g');
 return {unsafe:(query:string,args:any[]=[])=>tx.unsafe(site.namespace===root?query:query.replace(legacy,site.namespace),args),
  begin:async(f:any)=>f(adaptSiteSql(tx,site,root,simulation))};
}
export async function inSite<T>(db:any,site:Site,root:string,simulation:string,callback:(adapted:any,raw:any)=>Promise<T>){
 return db.begin(async(tx:any)=>{
  await tx.unsafe('set local search_path to '+ident(site.namespace));
  return callback(adaptSiteSql(tx,site,root,simulation),tx);
 });
}
export function chooseSite(all:Site[],profile:any,requested:string|null){
 const accessible=allowedSites(all,profile);
 return requested?accessible.find(x=>x.id===requested):accessible[0];
}
export async function siteAdmin(req:Request,url:URL,d:any){
 const {db,root,account,s,body,json,audit,initialize}=d;
 const suffix=url.pathname.split('/').at(-1),all=await siteRows(db,root),accessible=allowedSites(all,account.payload);
 if(req.method==='GET'){
  if(suffix==='rooms'){
   const target=accessible.find(x=>x.id===url.searchParams.get('id'));
   if(!target)return json({error:'Sede no disponible.'},403);
   return json({site:publicSite(target),qnos:await d.rooms(target)});
  }
  if(suffix!=='sites')return json({error:'Acción no disponible.'},404);
  return json({sites:accessible.map(publicSite),canManage:s.role==='SUPERADMIN'});
 }
 if(req.method!=='POST'||s.role!=='SUPERADMIN'||suffix!=='sites')return json({error:'No tiene permiso para administrar sedes.'},403);
 const origin=req.headers.get('origin');if(origin){let valid=false;try{valid=new URL(origin).host===url.host}catch{}if(!valid)return json({error:'Origen no autorizado.'},403)}
 const b=await body(req),name=typeof b?.name==='string'?b.name.trim():'';
 if(!name||name.length>80||/[\u0000-\u001f]/.test(name))return json({error:'Ingrese un nombre de sede válido (máximo 80 caracteres).'},400);
 const validContact=(value:unknown,max:number)=>value===undefined||(typeof value==='string'&&value.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(value));
 if(!validContact(b.phone,40))return json({error:'Ingrese un teléfono válido (máximo 40 caracteres).'},400);
 if(!validContact(b.address,200))return json({error:'Ingrese una dirección válida (máximo 200 caracteres).'},400);
 const phone:string|undefined=b.phone?.trim(),address:string|undefined=b.address?.trim();
 const rooms=Array.isArray(b?.rooms)?[...new Set<string>(b.rooms.map((q:any)=>String(q??'').trim().toUpperCase()).filter(Boolean))]:[];
 if(!b.id&&(!rooms.length||rooms.length>20||rooms.some(q=>q.length<3||q.length>40)))return json({error:'Ingrese entre 1 y 20 nombres de quirófano válidos.'},400);
 try{
  const site=await db.begin(async(tx:any)=>{
   await tx.unsafe('lock table '+ident(root)+'.qx_sites in share row exclusive mode');
   const current=await siteRows(tx,root);
   if(current.some(r=>r.id!==b.id&&r.name.toLowerCase()===name.toLowerCase()))return {error:'Ya existe una sede con ese nombre.'};
   if(b.id){
    const target=current.find(r=>r.id===b.id);if(!target)return {error:'Sede no encontrada.'};
    await tx.unsafe('update '+ident(root)+'.qx_sites set name=$1,phone=$2,address=$3 where id=$4',[name,phone??target.phone??'',address??target.address??'',target.id]);
    return {...target,name,phone:phone??target.phone??'',address:address??target.address??''};
   }
   if(current.length>=12)return {error:'Se alcanzó el máximo de 12 sedes.'};
   const id=randomUUID(),namespace=namespaceFor(root,id),created={id,namespace,name,phone:phone??'',address:address??''};
   await initialize(tx,created,rooms);
   await tx.unsafe('insert into '+ident(root)+'.qx_sites(id,name,namespace,phone,address) values($1,$2,$3,$4,$5)',[id,name,namespace,created.phone,created.address]);
   return created;
  });
  if(site.error)return json(site,409);
  await audit(s,b.id?'ACTUALIZAR SEDE':'CREAR SEDE','SEDES',site.id,name);
  return json({ok:true,site:publicSite(site)},b.id?200:201);
 }catch(error:any){if(error?.code==='23505')return json({error:'Ya existe una sede con ese nombre.'},409);throw error}
}
