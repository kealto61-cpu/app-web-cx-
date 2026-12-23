import {encodeCase} from './record-vault.ts';
import {randomUUID} from 'node:crypto';
import {allowedSites,ident} from './sites.ts';
import {admissionFields,isProgramDay,programMinute,resolveScheduledSurgeon,schedulingConflict} from './programming-workspace.ts';
import {receiveSiteTransfer} from './pharmacy.ts';
const text=(s:any,n:number)=>typeof s==='string'?s.trim().slice(0,n):'';
const name=(s:any)=>String(s??'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const duration=(x:any)=>Math.min(1440,Math.max(1,Number(x)||1));
export async function crossSiteConflict(raw:any,all:any[],current:any,item:any,mapCase:any,except=''){
 const day=item.fecha,start=programMinute(item.hora),end=item.end?programMinute(item.end):start+duration(item.tiempoQx);
 if(!(start<end))return null;
 for(const site of all){
  if(site.id===current.id)continue;
  const ns=ident(site.namespace);
  const rows=await raw.unsafe('select payload from '+ns+'.qx_cases where surgery_date=$1 and case_id<>$2',[day,except]);
  for(const {payload} of rows){
   const r=mapCase(payload),a=programMinute(String(r.hora||'').slice(0,5));
   if(['CANCELADO','PENDIENTE PROGRAMACIÓN'].includes(r.estado)||!(a<end&&a+duration(r.tiempoQx)>start))continue;
   if(item.documento&&r.documento===item.documento)return 'El paciente ya tiene un procedimiento que se cruza en otra sede.';
   if(item.especialista&&name(r.especialista)===name(item.especialista))return 'El especialista ya tiene un procedimiento que se cruza en otra sede.';
  }
  if(!item.especialista)continue;
  const slots=await raw.unsafe('select specialist,start_time,end_time from '+ns+'.qx_program_slot where day=$1',[day]);
  if(slots.some((r:any)=>name(r.specialist)===name(item.especialista)&&programMinute(r.start_time)<end&&programMinute(r.end_time)>start))return 'El especialista ya está asignado en otra sede en ese horario.';
 }
 return null;
}
export async function crossSiteSpecialistBusy(raw:any,all:any[],current:any,prefix:string,specialist:string){
 const result:any[]=[];
 if(!specialist)return result;
 for(const row of all){
  if(row.id===current.id)continue;
  const ns=ident(row.namespace);
  const existing=await raw.unsafe('select day,specialist,start_time,end_time from '+ns+'.qx_program_slot where day like $1',[prefix]);
  for(const r of existing)if(name(r.specialist)===name(specialist))result.push({day:r.day,room:'',specialist,start:programMinute(r.start_time),end:programMinute(r.end_time)});
  const cases=await raw.unsafe(`select surgery_date,payload->>'ESPECIALISTA' as specialist,payload->>'HORA PROGRAMADA' as hour,payload->>'TIEMPO QX ESTIMADO (MIN)' as duration from ${ns}.qx_cases
   where surgery_date like $1 and coalesce(payload->>'ESTADO ACTUAL','') not in ('CANCELADO','PENDIENTE PROGRAMACIÓN')`,[prefix]);
  for(const r of cases)if(name(r.specialist)===name(specialist)){const start=programMinute(r.hour);result.push({day:r.surgery_date,room:'',specialist,start,end:start+duration(r.duration)})}
 }
 return result;
}
export async function transferCase(req:Request,url:URL,d:any){
 const {raw,db,all,root,site,account,s,body,json,mapCase,nowBog}=d;
 const origin=req.headers.get('origin');if(origin){let allowed=false;try{allowed=new URL(origin).host===url.host}catch{}if(!allowed)return json({error:'Origen no autorizado.'},403)}
 const b=await body(req),target=allowedSites(all,account.payload).find(x=>x.id===b?.target);
 if(!target||target.id===site.id)return json({error:'Seleccione otra sede autorizada.'},403);
 const id=text(b.id,128),date=text(b.date,10),time=text(b.time,5),room=text(b.room,40).toUpperCase(),reason=text(b.reason,250);
 if(!id||!reason||!isProgramDay(date)||!Number.isFinite(programMinute(time)))return json({error:'Complete fecha, hora, quirófano y motivo del traslado.'},400);
 const source=ident(site.namespace),to=ident(target.namespace);
 const [cfg]=await raw.unsafe("select payload from "+to+".qx_system_config where param='QNO HABILITADOS'");
 let rooms=[];try{rooms=JSON.parse(cfg?.payload?.VALOR||'[]')}catch{}
 if(target.id==='principal'&&!cfg)rooms=['QNO 1','QNO 2','QNO 3'];
 if(!Array.isArray(rooms)||!rooms.includes(room))return json({error:'El quirófano no está habilitado en la sede de destino.'},400);
 const [row]=await raw.unsafe('select * from '+source+'.qx_cases where case_id=$1 for update',[id]);
 if(!row)return json({error:'El caso ya no está en esta sede.'},404);
 const p=row.payload,c=mapCase(p),pending=c.estado==='PENDIENTE PROGRAMACIÓN';
 if(c.operado||!(c.estado==='PROGRAMADO'||pending))return json({error:'Solo se puede trasladar un caso pendiente o programado que no ha iniciado su atención.'},409);
 if(pending){
  const [old]=await raw.unsafe('select pending_at from '+source+'.qx_program_pending where case_id=$1',[id]);
  if(old?.pending_at!==b.pendingAt)return json({error:'El pendiente cambió. Actualice antes de trasladarlo.'},409);
 }else if(c.fecha!==b.originalDate||c.hora!==b.originalTime||c.qno!==b.originalRoom)return json({error:'El programa cambió. Actualice antes de trasladar.'},409);
 const duplicate=await d.duplicate?.(raw,p);if(duplicate)return json({error:duplicate},409);
 const qualified={unsafe:(q:string,args:any[])=>raw.unsafe(q.replace(/\b(qx_cases|qx_program_slot)\b/g,to+'.$1'),args)};
 const proposed={...c,fecha:date,hora:time,qno:room};
 const assignment=await resolveScheduledSurgeon(qualified,proposed);
 if(assignment.error)return json({error:assignment.error},409);
 if(assignment.slot){proposed.especialista=assignment.slot.specialist;proposed.especialidad=assignment.slot.specialty||proposed.especialidad;}
 const conflict=await schedulingConflict(qualified,mapCase,proposed,id)||await crossSiteConflict(raw,all,target,proposed,mapCase,id);
 if(conflict)return json({error:conflict},409);
 // Historical logistics stay in the source site; the new destination sees a new unsigned system notice.
 await raw.unsafe('update '+source+'.qx_pharmacy_request set procedure_snapshot=coalesce(procedure_snapshot,$2),schedule_day=coalesce(schedule_day,$3),schedule_hour=coalesce(schedule_hour,$4),schedule_room=coalesce(schedule_room,$5) where case_id=$1',[id,c.procedimiento,c.fecha,c.hora,c.qno]);
 const notices=await raw.unsafe(`select distinct on(category,route_key) category,route_key,referral_note,items,schedule_day,schedule_hour,schedule_room,before_day,before_hour,before_room from ${source}.qx_pharmacy_request
  where case_id=$1 and superseded_at is null and event_type<>'CANCELADA' order by category,route_key,id desc`,[id]);
 const next={...p,...admissionFields(date,time),'ESPECIALISTA':proposed.especialista,'ESPECIALIDAD':proposed.especialidad,'FECHA CIRUGÍA':date,'HORA PROGRAMADA':time,'SALA / QNO':room,'ESTADO ACTUAL':'PROGRAMADO','CAMA / UBICACIÓN PROGRAMADA':'','ÚLTIMA ACTUALIZACIÓN WEB':nowBog(),'USUARIO ÚLTIMO MOVIMIENTO':s.user,'AVISO ACOMPAÑANTE':'','AVISO ACOMPAÑANTE ID':'','FECHA/HORA AVISO ACOMPAÑANTE':''};
 await raw.unsafe('insert into '+to+'.qx_cases(case_id,surgery_date,surgery_time,document,procedure_name,tracking_token,payload,created_at,updated_at) values($1,$2,$3,$4,$5,$6,$7::jsonb,$8,now())',[id,date,time,row.document,row.procedure_name,row.tracking_token,encodeCase(next),row.created_at]);
 await raw.unsafe('insert into '+to+'.qx_program_material_request select * from '+source+'.qx_program_material_request where case_id=$1',[id]);
 await raw.unsafe('delete from '+source+'.qx_program_material_request where case_id=$1',[id]);
 await raw.unsafe('insert into '+to+'.case_attachments select * from '+source+".case_attachments where case_id=$1 and upload_context<>'LOGISTICS_SUPPORT'",[id]);
 await raw.unsafe('insert into '+to+'.qx_clinical_file_review(attachment_id,case_id,reviewer_uid,reviewer_name,accessed_at,confirmed_at) select attachment_id,case_id,reviewer_uid,reviewer_name,accessed_at,confirmed_at from '+source+'.qx_clinical_file_review where case_id=$1',[id]);
 await raw.unsafe('delete from '+source+".case_attachments where case_id=$1 and upload_context<>'LOGISTICS_SUPPORT'",[id]);
 await raw.unsafe('delete from '+source+'.qx_program_pending where case_id=$1',[id]);
 await d.notifyLogisticsChange(db,id,p,{...next,'FECHA CIRUGÍA':'','HORA PROGRAMADA':'','SALA / QNO':''},'SIN_FECHA');
 const destinationDb={unsafe:(q:string,args:any[])=>raw.unsafe(q.replace(/\bqx_pharmacy_request\b/g,to+'.qx_pharmacy_request'),args)};
 await receiveSiteTransfer(destinationDb,id,p,next,site.name,notices);
 await raw.unsafe('delete from '+source+'.qx_cases where case_id=$1',[id]);
 const details={reason,from:{site:site.name,date:c.fecha,time:c.hora,room:c.qno},to:{site:target.name,date,time,room}};
 await raw.unsafe('insert into '+ident(root)+'.qx_site_transfers(id,case_id,from_site,to_site,actor,details) values($1,$2,$3,$4,$5,$6::jsonb)',[randomUUID(),id,site.id,target.id,s.user,JSON.stringify(details)]);
 for(const schema of [source,to]){
  await raw.unsafe('insert into '+schema+'.qx_audit_log(payload) values($1::jsonb)',[JSON.stringify({'MARCA TEMPORAL':nowBog(),'USUARIO':s.user,'ROL':s.role,'ACCIÓN':'TRASLADAR SEDE','MÓDULO':'PROGRAMACIÓN','ID CASO':id,'DETALLE':JSON.stringify(details),'RESULTADO':'OK'})]);
 }
 return json({ok:true,site:{id:target.id,name:target.name},case:mapCase(next)});
}
