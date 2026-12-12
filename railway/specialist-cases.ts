import {auditFileAccess,confirmFileReview,visibleFileReview} from './clinical-file-review.ts';
import {isProgramDay,programMinute} from './programming-workspace.ts';

const fileContexts=['PATIENT_NEW','PATIENT_UPDATE'];
const active=(c:any)=>!['CANCELADO','CANCELADA','PENDIENTE PROGRAMACIÓN'].includes(String(c.estado||'').trim().toUpperCase());
const normalize=(s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();

// Only accounts explicitly linked to a surgical block may see its patients. A name
// on the grid is not proof of account ownership. Signed URLs are not used.
export async function handleSpecialistCases(url:URL,d:any,req?:Request){
 const {sql,s,json,mapCase,withSecurity,audit}=d;
 const confirming=url.pathname.endsWith('/case-review'), attachment=confirming||url.pathname.endsWith('/case-attachment');
 const key=confirming?String((await d.body(req))?.id||''):url.searchParams.get('id')||'';
 const month=url.searchParams.get('month')||'';
 if(!attachment&&!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
 if(attachment&&!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key))return json({error:'Archivo no disponible.'},404);
 const rows=await sql.unsafe(`select q.payload,sl.start_time,sl.end_time,sl.specialist,sl.specialty
 ${attachment?(confirming?'':',a.original_name,a.content_base64'):',q.case_id'}
 from qx_cases q join qx_program_slot sl on sl.day=q.surgery_date and sl.room=q.payload->>'SALA / QNO'
 and q.surgery_time>=sl.start_time and q.surgery_time<sl.end_time
 ${attachment?'join case_attachments a on a.case_id=q.case_id and a.id=$2::uuid and a.upload_context=any($3::text[])':''}
 where (sl.specialist_uid=$1 or exists (select 1 from qx_specialist_bid b where b.slot_id=sl.id and b.uid=$1 and b.status='APROBADA'))
 ${attachment?'':'and q.surgery_date like $2'} order by q.surgery_date,q.surgery_time`,
 attachment?[s.uid,key,fileContexts]:[s.uid,month+'-%']);
 const allowed=new Map<string,{row:any;c:any}>();
 for(const row of rows){
  const c=mapCase(row.payload),start=programMinute(c.hora),end=start+Math.max(1,Number(c.tiempoQx)||1);
  if(!c.id||!active(c)||!Number.isFinite(start)||programMinute(row.start_time)>start||!(programMinute(row.end_time)>=end))continue;
  if(['ANESTESIA','ANESTESIOLOGIA'].includes(normalize(row.specialty)))continue;
  if(c.especialista&&normalize(c.especialista)!==normalize(row.specialist))continue;
  if(c.especialidad&&row.specialty&&normalize(c.especialidad)!==normalize(row.specialty))continue;
  allowed.set(c.id,{row,c});
 }
 if(attachment){
  const item=allowed.values().next().value;
  if(!item)return json({error:'Archivo no disponible.'},404);
  if(confirming){
   const result=await confirmFileReview(sql,key,item.c.id,s.uid);
   if(!result.review?.confirmedAt)return json({error:'Descargue el archivo antes de confirmar su revisión.'},409);
   if(result.fresh)await audit(s,'CONFIRMAR REVISIÓN DE SOPORTE','ESPECIALISTAS',item.c.id,key);
   return json({ok:true,review:result.review});
  }
  const reviewerName=String(d.account?.payload?.['NOMBRE']||s.name||'Especialista').trim().slice(0,150);
  await auditFileAccess(sql,key,item.c.id,s.uid,reviewerName);
  const safe=String(item.row.original_name||'archivo').replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,160)||'archivo';
  await audit(s,'DESCARGAR SOPORTE','ESPECIALISTAS',item.c.id,key);
  const headers={'content-type':'application/octet-stream','content-disposition':'attachment; filename="'+safe+'"','cache-control':'no-store','x-content-type-options':'nosniff'};
  return new Response(Buffer.from(item.row.content_base64,'base64'),{headers:withSecurity?withSecurity(headers):headers});
 }
 const files=allowed.size?await sql.unsafe(`select a.id::text,a.case_id,a.original_name,a.size_bytes,r.reviewer_name,r.accessed_at,r.confirmed_at from case_attachments a
 left join qx_clinical_file_review r on r.attachment_id=a.id and r.case_id=a.case_id and r.reviewer_uid=$3
 where a.case_id=any($1::text[]) and a.upload_context=any($2::text[]) order by a.created_at,a.id`,[[...allowed.keys()],fileContexts,s.uid]):[];
 const byCase=new Map<string,any[]>();
 for(const file of files){
  if(!byCase.has(file.case_id))byCase.set(file.case_id,[]);
  byCase.get(file.case_id)!.push({id:file.id,name:file.original_name,size:Number(file.size_bytes),review:file.accessed_at?visibleFileReview(file):null});
 }
 return json({cases:[...allowed.values()].map(({c})=>({id:c.id,date:c.fecha,time:c.hora,room:c.qno,patient:c.paciente,
  document:c.documento,phone:c.telefono,age:c.edad,procedure:c.procedimiento,cups:c.cups,laterality:c.lateralidad,
  extra:(Array.isArray(c.procedimientosAdicionales)?c.procedimientosAdicionales:[]).map((x:any)=>({cups:x.cups,procedure:x.procedimiento,laterality:x.lateralidad})),
  attachments:byCase.get(c.id)||[]}))});
}
