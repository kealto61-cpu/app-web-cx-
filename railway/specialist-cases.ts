import {auditFileAccess,confirmFileReview,visibleFileReview} from './clinical-file-review.ts';
import {isProgramDay,programMinute} from './programming-workspace.ts';

const fileContexts=['PATIENT_NEW','PATIENT_UPDATE'];
const previewMimes=new Set(['application/pdf','image/png','image/jpeg']);
const pnSig=Buffer.from([137,80,78,71,13,10,26,10]);
export function specialistPreviewMime(mime:any,data:Buffer){
 const value=String(mime||'').trim().toLowerCase();
 if(value==='application/pdf'&&data.length>8&&data.subarray(0,5).toString('ascii')==='%PDF-')return value;
 if(value==='image/png'&&data.length>24&&data.subarray(0,8).equals(pnSig)&&data.subarray(12,16).toString('ascii')==='IHDR')return value;
 if(value==='image/jpeg'&&data.length>4&&data[0]===0xff&&data[1]===0xd8&&data[2]===0xff&&data.at(-2)===0xff&&data.at(-1)===0xd9)return value;
 return '';
}
const active=(c:any)=>!['CANCELADO','CANCELADA','PENDIENTE PROGRAMACIÓN'].includes(String(c.estado||'').trim().toUpperCase());
const normalize=(s:unknown)=>String(s??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();

// Only accounts explicitly linked to a surgical block may see its patients. A name
// on the grid is not proof of account ownership. Signed URLs are not used.
export async function handleSpecialistCases(url:URL,d:any,req?:Request){
 const {sql,s,json,mapCase,withSecurity,audit}=d;
 const confirming=url.pathname.endsWith('/case-review'), attachment=confirming||url.pathname.endsWith('/case-attachment');
 const preview=!confirming&&attachment&&url.searchParams.get('preview')==='1';
 const key=confirming?String((await d.body(req))?.id||''):url.searchParams.get('id')||'';
 const month=url.searchParams.get('month')||'';
 if(!attachment&&!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
 if(attachment&&!/^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i.test(key))return json({error:'Archivo no disponible.'},404);
 const rows=await sql.unsafe(`select q.payload,sl.start_time,sl.end_time,sl.specialist,sl.specialty
 ${attachment?(confirming?'':',a.original_name,a.content_base64,a.mime_type'):',q.case_id'}
 from qx_cases q join qx_program_slot sl on sl.day=q.surgery_date and sl.room=q.payload->>'SALA / QNO'
 and q.surgery_time>=sl.start_time and q.surgery_time<sl.end_time
 ${attachment?'join case_attachments a on a.case_id=q.case_id and a.id=$2::uuid and a.upload_context=any($3::text[])':''}
 where (sl.specialist_uid=$1 or (coalesce(sl.specialist_uid,'')='' and exists (select 1 from qx_specialist_bid b where b.slot_id=sl.id and b.uid=$1 and b.status='APROBADA')))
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
   if(!result.review?.confirmedAt)return json({error:'Abra o descargue el archivo antes de confirmar su revisión.'},409);
   if(result.fresh)await audit(s,'CONFIRMAR REVISIÓN DE SOPORTE','ESPECIALISTAS',item.c.id,key);
   return json({ok:true,review:result.review});
  }
  const bytes=Buffer.from(item.row.content_base64,'base64');
  const previewMime=preview?specialistPreviewMime(item.row.mime_type,bytes):'';
  if(preview&&!previewMime)return json({error:'Vista previa no disponible. Descargue el archivo si reconoce el formato.'},415);
  const reviewerName=String(d.account?.payload?.['NOMBRE']||s.name||'Especialista').trim().slice(0,150);
  await auditFileAccess(sql,key,item.c.id,s.uid,reviewerName);
  const safe=String(item.row.original_name||'archivo').replace(/[^a-zA-Z0-9._-]/g,'_').slice(0,160)||'archivo';
  await audit(s,preview?'ABRIR SOPORTE':'DESCARGAR SOPORTE','ESPECIALISTAS',item.c.id,key);
  const headers={'content-type':previewMime||'application/octet-stream','content-disposition':(preview?'inline':'attachment')+'; filename="'+safe+'"','cache-control':'private, no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer','cross-origin-resource-policy':'same-origin','x-robots-tag':'noindex, nofollow, noarchive'};
  // Serve original bytes only for vetted formats. No open URLs or third-party viewer.
  const secured=withSecurity?withSecurity(headers):headers;
  if(preview)secured['content-security-policy']="default-src 'none'; script-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'";
  return new Response(bytes,{headers:secured});
 }
 const files=allowed.size?await sql.unsafe(`select a.id::text,a.case_id,a.original_name,a.metadata->>'displayName' as display_name,a.size_bytes,a.mime_type,r.reviewer_name,r.accessed_at,r.confirmed_at from case_attachments a
 left join qx_clinical_file_review r on r.attachment_id=a.id and r.case_id=a.case_id and r.reviewer_uid=$3
 where a.case_id=any($1::text[]) and a.upload_context=any($2::text[]) order by a.created_at,a.id`,[[...allowed.keys()],fileContexts,s.uid]):[];
 const byCase=new Map<string,any[]>();
 for(const file of files){
  if(!byCase.has(file.case_id))byCase.set(file.case_id,[]);
  byCase.get(file.case_id)!.push({id:file.id,name:file.original_name,...(file.display_name?{displayName:file.display_name}:{}),size:Number(file.size_bytes),preview:previewMimes.has(String(file.mime_type||'').toLowerCase()),review:file.accessed_at?visibleFileReview(file):null});
 }
 return json({cases:[...allowed.values()].map(({c})=>({id:c.id,date:c.fecha,time:c.hora,room:c.qno,patient:c.paciente,
  document:c.documento,phone:c.telefono,age:c.edad,procedure:c.procedimiento,cups:c.cups,laterality:c.lateralidad,
  extra:(Array.isArray(c.procedimientosAdicionales)?c.procedimientosAdicionales:[]).map((x:any)=>({cups:x.cups,procedure:x.procedimiento,laterality:x.lateralidad})),
  attachments:byCase.get(c.id)||[]}))});
}
