import {ident,siteRows,PRIMARY_SITE} from './sites.ts';

const licenseKey='QX360 LICENCIA INSTITUCIONAL';
export const moduleNames=['Operación','Programación','Especialistas','Coordinación','Acompañantes','Farmacia y recursos','Control operativo','Profilaxis','Seguimiento postoperatorio','Seguridad del paciente','Soporte técnico','Indicadores','Documentos'];
const validDay=(day:unknown)=>typeof day==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(day)&&Number.isFinite(Date.parse(day))&&new Date(day).toISOString().slice(0,10)===day;
export function validLicense(b:any){
 return Boolean(b&&Number.isSafeInteger(b.version)&&b.version>=0&&b.version<2147483647&&
  validDay(b.start)&&(b.end===''||validDay(b.end)&&b.end>=b.start)&&
  Array.isArray(b.modules)&&b.modules.length&&b.modules.length<=moduleNames.length&&
  new Set(b.modules).size===b.modules.length&&b.modules.every((x:string)=>moduleNames.includes(x)));
}
export function licenseState(license:any,today:string){
 if(!license)return 'Sin registrar';
 if(today<license.start)return 'Próxima';
 if(!license.end)return 'Sin vencimiento';
 if(license.end<today)return 'Vencida';
 return Date.parse(license.end)-Date.parse(today)<=30*86400000?'Vence pronto':'Vigente';
}
async function saveLicense(db:any,s:any,b:any){
 const value={start:b.start,end:b.end,modules:b.modules,version:b.version+1};
 const payload=JSON.stringify({'PARÁMETRO':licenseKey,VALOR:JSON.stringify(value),version:value.version,'ACTUALIZADO POR':s.user});
 return db.begin(async(tx:any)=>{
  const rows=b.version===0?
   await tx.unsafe('insert into qx_system_config(param,payload) values($1,$2::jsonb) on conflict(param) do nothing returning param',[licenseKey,payload]):
   await tx.unsafe("update qx_system_config set payload=$2::jsonb,updated_at=now() where param=$1 and payload->>'version'=$3 returning param",[licenseKey,payload,String(b.version)]);
  if(!rows.length)return false;
  await tx.unsafe('insert into qx_audit_log(payload) values($1::jsonb)',[JSON.stringify({'USUARIO':s.user,'ROL':s.role,'MÓDULO':'LICENCIA','ACCIÓN':'ACTUALIZAR LICENCIA','RESULTADO':'OK','DETALLE':'Versión '+value.version})]);
  return true;
 });
}
// Only namespaces from the installation's site registry are interpolated.
function union(sites:any[],table:string,columns:string){
 return sites.map((site,i)=>'select '+i+' as branch,'+columns+' from '+ident(site.namespace)+'.'+table).join(' union all ');
}
export async function ownerDashboard(req:Request,url:URL,d:any){
 const {s,db,root,json}=d;
 if(s.role!=='SUPERADMIN')return json({error:'Acceso reservado a Superadministración.'},403);
 const part=url.pathname.split('/').at(-1);
 if(part==='license'&&req.method==='POST'){
  if(Number(req.headers.get('content-length'))>4096)return json({error:'Registro demasiado grande.'},413);
  const b=await req.json().catch(()=>null);
  if(!validLicense(b))return json({error:'Revisa las fechas y selecciona los módulos contratados.'},400);
  return await saveLicense(db,s,b)?json({ok:true}):json({error:'La licencia cambió en otra sesión. Actualiza el escritorio antes de guardar.'},409);
 }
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
  const license=await d.readConfig(licenseKey,null);
  const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format();
  const branches=sites.map((site,i)=>{
   const stat=stats.find((r:any)=>Number(r.branch)===i);
   return {id:site.id,name:site.name,phone:site.phone,address:site.address,pending:stat.pending,working:stat.working};
  });
  return json({name:identity.name||'Mi clínica',branches,counts,license,modules:moduleNames,licenseState:licenseState(license,today),today,mode:d.mode});
 }
 const page=Number(url.searchParams.get('page')||0);
 if(!Number.isSafeInteger(page)||page<0||page>10000)return json({error:'Página no válida.'},400);
 const state=url.searchParams.get('status')||'';
 if(!['','ABIERTO','EN_GESTION','GESTIONADO'].includes(state))return json({error:'Filtro inválido.'},400);
 // Do not project clinical identifiers, free text, credentials or ticket descriptions.
 const from=audit?union(sites,'qx_audit_log',`id,created_at,payload->>'MÓDULO' as area,payload->>'ACCIÓN' as action,payload->>'USUARIO' as actor,payload->>'RESULTADO' as result`):
  union(sites,'qx_technical_tickets','id,created_at,folio,department,status');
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
