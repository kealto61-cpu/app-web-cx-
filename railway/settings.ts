import {simulationSql} from './simulation-schema.ts';
import catalog from './data/indicator-catalog.json';
import lists from './data/application-lists.json';
export const APPLICATION_DEFAULTS={branding:{title:'Sistema Integral de Gestión Quirúrgica',service:'Flujo quirúrgico del servicio',brand:'AMA',primaryColor:'#44358b',portalRefreshSeconds:15},lists,indicatorMetadata:{},criteria:{appointmentMaxDays:10},sourceKind:'SIMULADO'};
export async function initApplicationSettings(sql){
 await sql.unsafe(simulationSql(`create schema if not exists qx_simulation;create table if not exists qx_simulation.qx_application_settings(id text primary key,version integer not null default 1,payload jsonb not null);create table if not exists qx_simulation.qx_application_settings_history(id text primary key,payload jsonb not null,created_at timestamptz not null default now())`));
 await sql.unsafe(simulationSql("insert into qx_simulation.qx_application_settings(id,payload) values('PAGE',$1::jsonb) on conflict(id) do nothing"),[JSON.stringify(APPLICATION_DEFAULTS)]);
}
export async function readApplicationSettings(sql){const rows=await sql.unsafe(simulationSql("select version,payload from qx_simulation.qx_application_settings where id='PAGE'"));const p=rows[0]?.payload||{};return {version:Number(rows[0]?.version||1),config:{...APPLICATION_DEFAULTS,...p,branding:{...APPLICATION_DEFAULTS.branding,...p.branding,...(p.branding?.title?.trim()?.toLocaleLowerCase('es')==='control de pacientes quirúrgicos'?{title:APPLICATION_DEFAULTS.branding.title}:{})},lists:{...lists,...p.lists},criteria:{...APPLICATION_DEFAULTS.criteria,...p.criteria},indicatorMetadata:Object.fromEntries(Object.entries(p.indicatorMetadata||{}).filter(([id])=>catalog.metrics.some(m=>m.id===id)))}};}
export function indicatorDefinitions(config){return {...catalog,metrics:catalog.metrics.map(item=>({...item,...config.indicatorMetadata?.[item.id],calculationFormula:['PASP_APPOINTMENT_TIMELINESS','PASP_APPOINTMENT_LATE','PASP_APPOINTMENT_OVERDUE_WITHOUT_DATE'].includes(item.id)?item.formula.replace(/10/g,String(config.criteria?.appointmentMaxDays||10)):item.formula}))};}
export function validateApplicationSettings(input){
 const p=structuredClone(input);if(!p||typeof p!=='object'||Array.isArray(p))throw Error('Configuración inválida.');
 const b=p.branding||{};for(const key of ['title','service','brand'])if(typeof b[key]!=='string'||!b[key].trim()||b[key].length>160)throw Error('Revise los textos de presentación.');
 if(!/^#[0-9a-f]{6}$/i.test(b.primaryColor||''))throw Error('El color debe usar formato #RRGGBB.');
 if(!Number.isInteger(Number(b.portalRefreshSeconds))||Number(b.portalRefreshSeconds)<5||Number(b.portalRefreshSeconds)>300)throw Error('La actualización debe estar entre 5 y 300 segundos.');
 b.portalRefreshSeconds=Number(b.portalRefreshSeconds);p.branding=b;
 if(!p.lists||typeof p.lists!=='object'||Array.isArray(p.lists))throw Error('Listas inválidas.');
 for(const [key,values] of Object.entries(p.lists)){if(!Object.hasOwn(lists,key)||!Array.isArray(values)||values.length>250||values.some(v=>typeof v!=='string'||!v.trim()||v.length>180)||new Set(values.map(v=>v.toLocaleLowerCase('es'))).size!==values.length)throw Error('Revise la lista '+key);}
 const allowed=new Set(catalog.metrics.map(m=>m.id));
 for(const [key,value] of Object.entries(p.indicatorMetadata||{})){if(!allowed.has(key)||!value||typeof value!=='object'||Array.isArray(value))throw Error('Indicador inválido.');for(const k of Object.keys(value))if(!['label','goal','definition','frequency','owner'].includes(k))throw Error('El cálculo y denominador no se cambian al editar una ficha técnica.');for(const v of Object.values(value))if(typeof v!=='string'||v.length>2500)throw Error('Texto de indicador inválido.');}
 const max=Number(p.criteria?.appointmentMaxDays);if(!Number.isInteger(max)||max<1||max>365)throw Error('El plazo de cita POP debe estar entre 1 y 365 días.');p.criteria={appointmentMaxDays:max};p.sourceKind='SIMULADO';return p;
}
export const PROPHYLAXIS_FIELDS=['CUPS / GRUPO','ESPECIALIDAD','PROCEDIMIENTO','TÉRMINOS SIMILARES / SINÓNIMOS','ANTIBIÓTICO PRIMERA ELECCIÓN','DOSIS ADULTO','MOMENTO ADMINISTRACIÓN','AJUSTES / CONSIDERACIONES','FUENTE DOCUMENTAL','VERSIÓN','DILUCIÓN (FARMACIA)','ADMINISTRACIÓN (FARMACIA)','INTERACCIONES (FARMACIA)','EFECTOS ADVERSOS (FARMACIA)'];
const rulesTable=simulationSql('qx_simulation.qx_prophylaxis_rules'),historyTable=simulationSql('qx_simulation.qx_application_settings_history');
const foldProf=(v:any)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/\s+/g,' ');
function prophylaxisKey(rule:any){
 const code=foldProf(rule['CUPS / GRUPO']).replace(/[. -]/g,'');
 return JSON.stringify([foldProf(rule.ESPECIALIDAD),code?'CUPS:'+code:foldProf(rule.PROCEDIMIENTO)]);
}
function cleanProphylaxisRule(rule:any){
 if(!rule||typeof rule!=='object'||Array.isArray(rule))throw Error('Regla inválida.');
 const item=Object.fromEntries(PROPHYLAXIS_FIELDS.map(key=>{
  const value=rule[key];
  if(value!=null&&typeof value!=='string'&&typeof value!=='number')throw Error('Revise el campo '+key+'.');
  const text=String(value??'').trim();
  if(text.length>5000)throw Error('El campo '+key+' supera 5.000 caracteres.');
  return [key,text];
 }));
 if(!item.PROCEDIMIENTO||!item.ESPECIALIDAD)throw Error('Procedimiento y especialidad son obligatorios.');
 return item;
}
async function saveProphylaxisRow(tx:any,ctx:any,rowOrder:number,previous:any,rule:any,reason:string){
 const stamp=new Date().toISOString();
 const updated={...rule,'ID REGLA':previous?.['ID REGLA']||'QX-PROF-'+crypto.randomUUID(),
  'VERSIÓN CONFIG':Number(previous?(previous['VERSIÓN CONFIG']||1):0)+1,'ACTUALIZADO POR':ctx.session.user,'ACTUALIZADO EN':stamp};
 await tx.unsafe(previous?'update '+rulesTable+' set payload=$2::jsonb,updated_at=now() where row_order=$1':'insert into '+rulesTable+'(row_order,payload) values($1,$2::jsonb)',[rowOrder,JSON.stringify(updated)]);
 await tx.unsafe('insert into '+historyTable+'(id,payload) values($1,$2::jsonb)',[crypto.randomUUID(),JSON.stringify({area:'PROFILAXIS',rowOrder,previous:previous||null,updated,author:ctx.session.user,reason,changedAt:stamp,sourceKind:'SIMULADO'})]);
 return {rowOrder,...updated};
}
export async function handleProphylaxisConfiguration(req,url,ctx){
 if(url.pathname!=='/api/prophylaxis-rules')return null;
 if(ctx.session?.role!=='SUPERADMIN')return ctx.json({error:'El catálogo institucional requiere SUPERADMIN.'},403);
 if(req.method==='GET'){
  const rows=await ctx.sql.unsafe('select row_order,payload from '+rulesTable+' order by row_order');
  return ctx.json({rows:rows.map(r=>({rowOrder:r.row_order,...r.payload})),fields:PROPHYLAXIS_FIELDS,sourceKind:'SIMULADO'});
 }
 if(req.method!=='POST')return ctx.json({error:'Acción no disponible.'},405);
 try{
  if(Number(req.headers.get('content-length'))>2_000_000)return ctx.json({error:'Importa el archivo en lotes más pequeños.'},413);
  const encoded=await req.text();
  if(encoded.length>2_000_000)return ctx.json({error:'Importa el archivo en lotes más pequeños.'},413);
  const b=JSON.parse(encoded),reason=typeof b?.reason==='string'?b.reason.trim().slice(0,2000):'';
  if(!reason)throw Error('Registre el motivo del cambio.');
  if(Object.hasOwn(b,'rows')){
   if(!Array.isArray(b.rows)||!b.rows.length||b.rows.length>500)throw Error('Carga entre 1 y 500 filas por archivo.');
   const keys=new Set<string>(),candidates=b.rows.map((raw:any,i:number)=>{
    try{
     const item=cleanProphylaxisRule(raw),key=prophylaxisKey(item);
     if(keys.has(key))throw Error('CUPS/especialidad o procedimiento/especialidad duplicado en el archivo.');
     keys.add(key);return {item,key};
    }catch(e){throw Error('Registro '+(i+1)+': '+e.message);}
   });
   const result=await ctx.sql.begin(async tx=>{
    await tx.unsafe('lock table '+rulesTable+' in share row exclusive mode');
    const existing=await tx.unsafe('select row_order,payload from '+rulesTable+' order by row_order');
    const existingKeys=new Set(existing.map((r:any)=>prophylaxisKey(r.payload)));
    let next=Number(existing.at(-1)?.row_order||0)+1,imported=0;const skipped:string[]=[];
    for(const {item,key} of candidates){
     if(existingKeys.has(key)){skipped.push([item['CUPS / GRUPO'],item.PROCEDIMIENTO,item.ESPECIALIDAD].filter(Boolean).join(' · '));continue;}
     await saveProphylaxisRow(tx,ctx,next++,null,{...item,ESTADO:'INACTIVO',APROBACION:'PENDIENTE'},reason);
     imported++;
    }
    return {imported,skipped};
   });
   return ctx.json({ok:true,...result});
  }
  const p=cleanProphylaxisRule(b.rule);
  p.ESTADO=b.rule.ESTADO==='ACTIVO'?'ACTIVO':'INACTIVO';
  p.APROBACION=b.rule.APROBACION==='REVISADO'?'REVISADO':'PENDIENTE';
  if(p.ESTADO==='ACTIVO'&&(p.APROBACION!=='REVISADO'||!p['FUENTE DOCUMENTAL']||!p['VERSIÓN']))throw Error('Para activar una regla documente revisión institucional, fuente y versión.');
  const result=await ctx.sql.begin(async tx=>{
   await tx.unsafe('lock table '+rulesTable+' in share row exclusive mode');
   const existing=b.rowOrder?await tx.unsafe('select payload from '+rulesTable+' where row_order=$1 for update',[Number(b.rowOrder)]):[];
   if(b.rowOrder&&!existing.length)throw Error('Regla no encontrada.');
   const previous=existing[0]?.payload;
   if(previous&&Number(b.expectedVersion)!==Number(previous['VERSIÓN CONFIG']||1))throw Error('La regla cambió. Actualice antes de guardar.');
   const rowOrder=Number(b.rowOrder)||(Number((await tx.unsafe('select coalesce(max(row_order),0) as n from '+rulesTable))[0].n)+1);
   return await saveProphylaxisRow(tx,ctx,rowOrder,previous,p,reason);
  });
  return ctx.json({ok:true,rule:result});
 }catch(e){return ctx.json({error:e.message||'Revise la regla.'},400);}
}
export async function handleApplicationSettings(req,url,ctx){
 if(!['/api/application-settings','/api/application-settings/public','/api/indicator-definitions'].includes(url.pathname))return null;
 if(url.pathname==='/api/application-settings/public'&&req.method==='GET'){const data=await readApplicationSettings(ctx.sql);return ctx.json({branding:data.config.branding,sourceKind:'SIMULADO'});}
 if(!ctx.session)return ctx.json({error:'Sesión no autorizada.'},401);
 if(req.method==='GET'){const data=await readApplicationSettings(ctx.sql);if(url.pathname==='/api/indicator-definitions')return ctx.json(indicatorDefinitions(data.config));return ctx.json(data);}
 if(req.method!=='POST'||url.pathname!=='/api/application-settings')return ctx.json({error:'Acción no disponible.'},405);
 if(ctx.session.role!=='SUPERADMIN')return ctx.json({error:'La configuración general requiere SUPERADMIN.'},403);
 try{const b=await req.json();if(!String(b.reason||'').trim())return ctx.json({error:'Registre el motivo del cambio.'},400);const next=validateApplicationSettings(b.config);
 const result=await ctx.sql.begin(async tx=>{const rows=await tx.unsafe(simulationSql("select version,payload from qx_simulation.qx_application_settings where id='PAGE' for update"));if(Number(b.expectedVersion)!==Number(rows[0].version))return {conflict:true};const version=Number(rows[0].version)+1;await tx.unsafe(simulationSql("update qx_simulation.qx_application_settings set version=$1,payload=$2::jsonb where id='PAGE'"),[version,JSON.stringify(next)]);await tx.unsafe(simulationSql("insert into qx_simulation.qx_application_settings_history(id,payload) values($1,$2::jsonb)"),[crypto.randomUUID(),JSON.stringify({version,previousVersion:rows[0].version,reason:String(b.reason).slice(0,2000),author:ctx.session.user,changedAt:new Date().toISOString(),changedAreas:Object.keys(next),sourceKind:'SIMULADO'})]);return {config:next,version};});
 if(result.conflict)return ctx.json({error:'Otra persona cambió la configuración. Actualice antes de guardar.'},409);return ctx.json({ok:true,...result});
 }catch(error){console.error('APPLICATION_SETTINGS_ERROR',String(error?.message||error));return ctx.json({error:'No se pudo guardar la configuración. Revise los datos e intente nuevamente.'},400);}
}
