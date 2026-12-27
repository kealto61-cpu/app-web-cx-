import {ident,siteRows,PRIMARY_SITE} from './sites.ts';

// Only namespaces from the installation's site registry are interpolated.
function union(sites:any[],table:string,columns:string){
 return sites.map((site,i)=>'select '+i+' as branch,'+columns+' from '+ident(site.namespace)+'.'+table).join(' union all ');
}
export async function ownerDashboard(req:Request,url:URL,d:any){
 const {s,db,root,json}=d;
 if(s.role!=='SUPERADMIN')return json({error:'Acceso reservado a Superadministración.'},403);
 const part=url.pathname.split('/').at(-1);
 if(req.method!=='GET')return json({error:'Método no permitido.'},405);
 if(!['summary','audit','support'].includes(part||''))return json({error:'Opción desconocida.'},404);
 const all=await siteRows(db,root);
 const branch=url.searchParams.get('branch');
 const audit=part==='audit',globalOnly=audit&&branch==='institution';
 const sites=part==='summary'||!branch?all:all.filter(x=>x.id===(globalOnly?PRIMARY_SITE:branch));
 if(!sites.length)return json({error:'Sede no disponible.'},404);
 if(part==='summary'){
  const [counts]=await db.unsafe(`select
   (select count(*)::int from qx_users where payload->>'ESTADO'='ACTIVO') as users,
   (select count(*)::int from qx_users where payload->>'ESTADO'='ACTIVO' and payload->>'ROL'='SUPERADMIN') as admins,
   (select count(*)::int from qx_roles where payload->>'ESTADO'='ACTIVO') as profiles`);
  const stats=await db.unsafe(union(sites,'qx_technical_tickets',"count(*) filter(where status='ABIERTO')::int as pending,count(*) filter(where status='EN_GESTION')::int as working"));
  const identity=await d.identity();
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format();
  const branches=sites.map((site,i)=>{
   const stat=stats.find((r:any)=>Number(r.branch)===i);
   return {id:site.id,name:site.name,phone:site.phone,address:site.address,pending:stat.pending,working:stat.working};
  });
  return json({name:identity.name||'Mi clínica',branches,counts,today,mode:d.mode});
 }
 const page=Number(url.searchParams.get('page')||0);
 if(!Number.isSafeInteger(page)||page<0||page>10000)return json({error:'Página no válida.'},400);
 const state=url.searchParams.get('status')||'';
 if(!['','ABIERTO','EN_GESTION','GESTIONADO'].includes(state))return json({error:'Filtro inválido.'},400);
 // Do not project clinical identifiers, free text, credentials or ticket descriptions.
 const from=audit?union(sites,'qx_audit_log',`id,created_at,payload->>'MÓDULO' as area,payload->>'ACCIÓN' as action,payload->>'USUARIO' as actor,payload->>'RESULTADO' as result`):
  union(sites,'qx_technical_tickets','id,created_at,folio,department,status');
 // Keep historical administrative entries scoped to the institution.
 const institutional="(coalesce(area,'') in ('ACCESO','LICENCIA','USUARIOS','SEDES') or coalesce(action,'')='ACTUALIZAR IDENTIDAD')";
 const filters=[];
 if(audit&&branch)filters.push(globalOnly?institutional:'not '+institutional);
 if(audit&&url.searchParams.get('logins')==='1')filters.push("area='ACCESO' and action='INICIO DE SESIÓN'");
 if(!audit)filters.push("($2::text='' or status=$2)");
 const where=filters.length?'where '+filters.join(' and '):'';
 const rows=await db.unsafe('select * from ('+from+') events '+where+' order by created_at desc,branch,id desc limit 21 offset $1',audit?[page*20]:[page*20,state]);
 return json({more:rows.length>20,rows:rows.slice(0,20).map(({branch,id,...r}:any)=>({
  ...r,site:audit&&(['ACCESO','LICENCIA','USUARIOS','SEDES'].includes(r.area)||r.action==='ACTUALIZAR IDENTIDAD')?'Institucional':sites[branch].name
 }))});
}
