import { normalizedCups } from './cups-catalog.ts';
import { validateProgrammingAppointment } from './programming.ts';
import { syncAdministrativePaspAppointment } from './pasp.ts';

export const ADMIN_CASE_PERMISSIONS=['CASOS_ADMIN_VER','CASOS_ADMIN_ORDENES','CASOS_ADMIN_SOPORTES','CASOS_ADMIN_CITA_POP'];
export const administrativeCaseRole={'ID ROL':'GESTOR_ADMINISTRATIVO','NOMBRE':'Gestor administrativo','DESCRIPCIÓN':'Base de pacientes, órdenes, soportes y citas posoperatorias en sus sedes autorizadas.','ESTADO':'ACTIVO','PERMISOS JSON':JSON.stringify(ADMIN_CASE_PERMISSIONS),'SISTEMA':'NO'};
const pending='PENDIENTE PROGRAMACIÓN',cancelled='CANCELADO';
const limits={documento:64,paciente:160,cups:8,procedimiento:200,especialidad:120,lateralidad:32,telefono:40,edad:3,sexo:24,notaAdministrativa:600};
type Field=keyof typeof limits;
const keys={documento:'DOCUMENTO',paciente:'PACIENTE',cups:'CUPS',procedimiento:'PROCEDIMIENTO',especialidad:'ESPECIALIDAD',lateralidad:'LATERALIDAD PROGRAMADA',telefono:'TELÉFONO',edad:'EDAD',sexo:'SEXO',notaAdministrativa:'OBSERVACIÓN ADMINISTRATIVA'};
const identity=new Set(['documento','paciente','cups','procedimiento','especialidad','lateralidad','sexo']);
const bounded=(v:unknown,n:number)=>typeof v==='string'?v.trim().slice(0,n):'';

export function administrativeOrderInput(raw:any){
 if(!raw||typeof raw!=='object'||Array.isArray(raw))return null;
 const out:any={};
 for(const [key,value] of Object.entries(raw)){
  if(!Object.hasOwn(limits,key)||typeof value!=='string'||value.length>limits[key as Field]||/[\p{Cc}\p{Cf}]/u.test(value))return null;
  out[key]=value.trim();
 }
 if(out.cups!==undefined){out.cups=normalizedCups(out.cups);if(!out.cups)return null;}
 if(out.edad&&(!/^\d{1,3}$/.test(out.edad)||Number(out.edad)>120))return null;
 if(['documento','paciente','procedimiento'].some(k=>Object.hasOwn(out,k)&&!out[k]))return null;
 return out;
}

export async function handleAdministrativeCases(req:Request,url:URL,ctx:any){
 const {sql,s,permissions,hasPermission,json,permissionDenied,audit,body,mapCase,saveCasePayload,outbox,nowBog,patientConflict}=ctx;
 const [view,orders,supports,pop]=ADMIN_CASE_PERMISSIONS;
 const can=(p:string)=>hasPermission(permissions,p);
 if(!can(view))return permissionDenied(view);
 const id=bounded(url.searchParams.get('id'),140);
 const publicCase=(p:any)=>{
  const x=mapCase(p),beforeSurgery=x.estado===pending,active=x.estado!==cancelled;
  return {...Object.fromEntries(Object.entries(keys).map(([k,v])=>[k,String(p?.[v]??'')])),
   id:x.id,fecha:x.fecha,hora:x.hora,qno:x.qno,estado:x.estado,fechaCitaPop:x.fechaCitaPop,horaCitaPop:x.horaCitaPop,
   canEdit:active&&can(orders),canEditOrder:beforeSurgery&&can(orders),canAttach:active&&can(supports),canSetPop:active&&Boolean(x.fecha)&&can(pop)};
 };
 if(req.method==='GET'){
  if(id){
   const [r]=await sql.unsafe('select payload,updated_at::text as version from qx_cases where case_id=$1',[id]);
   if(!r)return json({error:'Caso no encontrado en esta sede.'},404);
   const files=can(supports)?await sql.unsafe("select original_name as name,metadata->>'displayName' as label from case_attachments where case_id=$1 and upload_context in ('PATIENT_NEW','PATIENT_UPDATE') order by created_at,id",[id]):[];
   return json({case:publicCase(r.payload),version:r.version,files});
  }
  const q=bounded(url.searchParams.get('q'),120),page=Math.min(1000,Math.max(0,parseInt(url.searchParams.get('page')||'0',10)||0));
  const rows=await sql.unsafe(`select payload from qx_cases where document<>''
   and position(translate(upper($1),'ÁÉÍÓÚÜÑ','AEIOUUN') in translate(upper(concat_ws(' ',document,payload->>'PACIENTE',payload->>'CUPS',procedure_name)),'ÁÉÍÓÚÜÑ','AEIOUUN'))>0
   order by updated_at desc,case_id limit 31 offset $2`,[q,page*30]);
  return json({rows:rows.slice(0,30).map(x=>publicCase(x.payload)),hasMore:rows.length>30});
 }
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 if(Number(req.headers.get('content-length'))>12288)return json({error:'Formulario demasiado grande.'},413);
 const b=await body(req),isPop=b?.action==='appointment',isEdit=b?.action==='edit';
 if(!(isPop||isEdit))return json({error:'Acción no disponible.'},400);
 const grant=isPop?pop:orders;if(!can(grant))return permissionDenied(grant);
 if(Object.keys(b).some(k=>!['action','id','version',isPop?'appointment':'fields'].includes(k)))return json({error:'El formulario contiene campos no permitidos.'},400);
 const fields=isEdit?administrativeOrderInput(b.fields):null;
 const ap=isPop&&b.appointment&&Object.keys(b.appointment).every(k=>['fechaCitaPop','horaCitaPop'].includes(k))?validateProgrammingAppointment(b.appointment):null;
 if(isEdit&&(!fields||!Object.keys(fields).length))return json({error:'Revisa los datos de la orden.'},400);
 if(isPop&&(!ap||ap.error||!ap.fechaCitaPop||!ap.horaCitaPop))return json({error:'Digita la fecha y hora de la cita posoperatoria.'},400);
 const caseId=bounded(b.id,140),version=bounded(b.version,80);
 if(!caseId||!version)return json({error:'Vuelve a abrir la ficha antes de guardar.'},400);
 const result=await sql.begin(async(tx:any)=>{
  const [row]=await tx.unsafe('select payload,updated_at::text as version from qx_cases where case_id=$1 for update',[caseId]);
  if(!row)return {error:'Caso no encontrado en esta sede.',status:404};
  if(row.version!==version)return {error:'El caso cambió. Vuelve a abrir la ficha.',status:409};
  const x=mapCase(row.payload),next={...row.payload};
  if(x.estado===cancelled)return {error:'Este caso está cancelado.',status:409};
  if(isPop){
   if(!x.fecha||ap!.fechaCitaPop!<x.fecha||(ap!.fechaCitaPop===x.fecha&&ap!.horaCitaPop!<=String(x.hora||'').slice(0,5)))return {error:'La cita debe ser posterior a la programación de la cirugía.',status:400};
   const synced=await syncAdministrativePaspAppointment(tx,s,caseId,ap!.fechaCitaPop!,ap!.horaCitaPop!);
   if(!synced)return {error:'El seguimiento ya se cerró o la cita tiene un estado final.',status:409};
   next['FECHA CITA POP']=ap!.fechaCitaPop;next['HORA CITA POP']=ap!.horaCitaPop;
  }else{
   if(x.estado!==pending&&Object.keys(fields).some(k=>identity.has(k)))return {error:'La orden ya está programada. Solo se pueden editar los datos administrativos.',status:409};
   for(const [k,v] of Object.entries(fields))next[keys[k as Field]]=v;
   if(Object.keys(fields).some(k=>['documento','cups','procedimiento'].includes(k))){
    const conflict=await patientConflict?.(tx,next);
    if(conflict)return {error:conflict,status:409};
   }
  }
  next['ÚLTIMA ACTUALIZACIÓN WEB']=nowBog();next['USUARIO ÚLTIMO MOVIMIENTO']=s.user;
  await saveCasePayload(next,tx);
  return {next};
 });
 if(result.error)return json({error:result.error},result.status);
 await outbox('PACIENTE',caseId,'EDITAR',result.next);
 await audit(s,isPop?'ASIGNAR CITA POP':'EDITAR ORDEN ADMINISTRATIVA','BASE DE PACIENTES',caseId,isPop?'Cita posoperatoria actualizada':'Datos administrativos actualizados');
 return json({ok:true,case:publicCase(result.next)});
}
