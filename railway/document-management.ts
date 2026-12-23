import {encodeFile,decodeFile} from './record-vault.ts';
import {createHash,randomUUID} from 'node:crypto';
export const DOCUMENT_MAX_BYTES=8*1024*1024;
export const documentCategories=['PROTOCOLO','FORMATO','CONTINGENCIA','OTRO'] as const;
export const documentReadPermissions=['DOCUMENTOS_VER','OPERACION_VER','PROGRAMACION_VER','COORDINACION_VER'] as const;
export const documentManagementSchema=`
create table if not exists qx_institutional_document(
 id uuid primary key, category text not null check(category in ('PROTOCOLO','FORMATO','CONTINGENCIA','OTRO')),
 title varchar(180) not null, code varchar(60) not null default '', version varchar(30) not null default '',
 filename varchar(180) not null, byte_size integer not null check(byte_size between 1 and 8388608),
 digest char(64) not null, content_base64 text not null, created_by text not null,
 created_at timestamptz not null default now()
);
alter table qx_institutional_document add column if not exists program text not null default '';
alter table qx_institutional_document add column if not exists program_status text not null default '';
create index if not exists qx_institutional_document_program on qx_institutional_document(program,program_status,category,created_at desc);
create index if not exists qx_institutional_document_list on qx_institutional_document(category,created_at desc);
create unique index if not exists qx_institutional_document_code on qx_institutional_document(lower(code),lower(version)) where code <> '';
create unique index if not exists qx_institutional_document_unique on qx_institutional_document(category,lower(title),lower(code),lower(version),digest);
`;
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const clean=(value:FormDataEntryValue|null)=>typeof value==='string'?value.trim().replace(/[\r\n\t ]+/g,' '):null;
const safeName=(value:string)=>{
 const name=value.split(/[/\\]/).at(-1)||'documento.pdf';
 const stem=name.replace(/\.pdf$/i,'').replace(/[\x00-\x1f\x7f]/g,'').trim();
 return (Array.from(stem).slice(0,150).join('')||'documento')+'.pdf';
};
function isPdf(buf:Buffer){
 // Allow only a well-formed envelope; download as an attachment rather than inline content.
 const tail=buf.subarray(Math.max(0,buf.length-1024)).toString('latin1');
 return buf.length>=24&&/^%PDF-(?:1\.[0-7]|2\.0)(?:\r\n|\r|\n)/.test(buf.subarray(0,16).toString('latin1'))&&/%%EOF[\x00\x09\x0a\x0c\x0d\x20]*$/.test(tail);
}
type Ctx={sql:any;s:{user:string;role:string};permissions:string[];hasPermission:(p:string[],k:string)=>boolean;json:(data:unknown,status?:number)=>Response;withSecurity:(headers:Record<string,string>)=>HeadersInit;audit:(...args:any[])=>Promise<unknown>;site:{name?:string}};
export async function handleDocumentManagement(req:Request,url:URL,c:Ctx){
 const {s,permissions,hasPermission,json,sql,withSecurity,audit}=c;
 const program=url.searchParams.get('program')||'';
 if(program&&program!=='seguridad')return json({error:'Programa documental inválido.'},400);
 const editor=['SUPERADMIN','ADMIN'].includes(s.role);
 const manager=editor||Boolean(program&&hasPermission(permissions,'SEGURIDAD_PACIENTE_GESTIONAR'));
 if(!program&&!manager&&!hasPermission(permissions,'SEGURIDAD_PACIENTE_GESTIONAR')&&!documentReadPermissions.some(permission=>hasPermission(permissions,permission)))return json({error:'No tienes permiso para consultar documentos institucionales.'},403);
 if(url.pathname==='/api/documents/status'){
  if(req.method!=='POST')return json({error:'Acción no disponible.'},405);
  if(!editor||program!=='seguridad')return json({error:'Solo administración puede publicar documentos vigentes.'},403);
  let b;try{b=await req.json();}catch{return json({error:'Datos inválidos.'},400);}
  if(!uuid.test(String(b?.id||''))||b?.confirmApproved!==true)return json({error:'Confirma primero la aprobación institucional.'},400);
  const [doc]=await sql.unsafe("update qx_institutional_document set program_status='VIGENTE' where id=$1::uuid and program=$2 and program_status='BORRADOR' returning id",[b.id,program]);
  if(!doc)return json({error:'No se encontró un borrador pendiente con ese folio.'},404);
  await audit(s,'PUBLICAR DOCUMENTO','SEGURIDAD DEL PACIENTE',b.id,'VIGENTE');return json({ok:true});
 }
 if(url.pathname==='/api/documents/download'&&req.method==='GET'){
  const id=url.searchParams.get('id')||'';
  if(!uuid.test(id))return json({error:'Documento no disponible.'},404);
  const [row]=await sql.unsafe(`select filename,content_base64 from qx_institutional_document where id=$1::uuid and program=$2 and (program_status<>'BORRADOR' or $3::boolean)`,[id,program,manager]);
  if(!row)return json({error:'Documento no disponible en esta sede.'},404);
  const name=safeName(row.filename),ascii=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^A-Za-z0-9._ -]/g,'_');
  return new Response(new Uint8Array(decodeFile(id,row.content_base64)),{headers:withSecurity({
   'content-type':'application/pdf','cache-control':'private, no-store','x-content-type-options':'nosniff',
   'content-disposition':"attachment; filename=\""+ascii+"\"; filename*=UTF-8''"+encodeURIComponent(name).replace(/['()*]/g,x=>'%'+x.charCodeAt(0).toString(16))
  })});
 }
 if(url.pathname!=='/api/documents')return json({error:'Acción no disponible.'},404);
 if(req.method==='GET'){
  const category=url.searchParams.get('category')||'',query=(url.searchParams.get('q')||'').trim().slice(0,180);
  if(category&&!documentCategories.includes(category as any))return json({error:'Categoría inválida.'},400);
  const offset=Number(url.searchParams.get('offset')||0);
  if(!Number.isInteger(offset)||offset<0||offset>20000)return json({error:'Página inválida.'},400);
  const rows=await sql.unsafe(`select id,category,title,code,version,filename,byte_size,created_at,program_status from qx_institutional_document
   where ($1='' or category=$1) and ($2='' or strpos(lower(concat_ws(' ', title,code,filename)),lower($2))>0) and program=$4 and (program_status<>'BORRADOR' or $5::boolean)
   order by category,created_at desc,id limit 26 offset $3`,[category,query,offset,program,manager]);
  return json({site:c.site?.name||'',canManage:manager,canPublish:editor,rows:rows.slice(0,25),hasMore:rows.length>25});
 }
 if(req.method!=='POST')return json({error:'Acción no disponible.'},405);
 if(!manager)return json({error:'Solo administración puede cargar documentos.'},403);
 if(!String(req.headers.get('content-type')||'').startsWith('multipart/form-data;'))return json({error:'Selecciona un archivo PDF.'},415);
 if(Number(req.headers.get('content-length')||0)>DOCUMENT_MAX_BYTES+65536)return json({error:'El archivo supera el límite de 8 MB.'},413);
 let form:FormData;
 try{
  // Also bound requests without a Content-Length header, before parsing multipart.
  const reader=req.body?.getReader();if(!reader)return json({error:'Selecciona un archivo PDF.'},400);
  let size=0;const chunks:Uint8Array[]=[];
  for(;;){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>DOCUMENT_MAX_BYTES+65536){await reader.cancel();return json({error:'El archivo supera el límite de 8 MB.'},413);}chunks.push(value);}
  const body=Buffer.concat(chunks);
  form=await new Response(new Uint8Array(body),{headers:{'content-type':req.headers.get('content-type')!}}).formData();
 }catch{return json({error:'No se pudo leer el archivo.'},400);}
 const status=program?clean(form.get('program_status'))||'BORRADOR':'';
 if(program&&!['BORRADOR','VIGENTE'].includes(status))return json({error:'Estado documental inválido.'},400);
 if(status==='VIGENTE'&&!editor)return json({error:'Solo administración puede publicar documentos vigentes.'},403);
 if(status==='VIGENTE'&&form.get('confirmed')!=='on')return json({error:'Confirma que el documento cuenta con aprobación institucional.'},400);
 const file=form.get('file'),category=clean(form.get('category')),title=clean(form.get('title')),code=clean(form.get('code'))??'',version=clean(form.get('version'))??'';
 if(!category||!documentCategories.includes(category as any)||!title||title.length>180||code.length>60||version.length>30)return json({error:'Revisa la categoría, el título, el código y la versión.'},400);
 if([title,code,version].some(v=>/[\x00-\x1f\x7f]/.test(v)))return json({error:'Los campos contienen caracteres no válidos.'},400);
 if(!(file instanceof File)||!file.size)return json({error:'Selecciona un archivo PDF.'},400);
 if(file.size>DOCUMENT_MAX_BYTES)return json({error:'El archivo supera el límite de 8 MB.'},413);
 const bytes=Buffer.from(await file.arrayBuffer());
 if(!/\.pdf$/i.test(file.name)||!isPdf(bytes))return json({error:'El archivo no es un PDF válido.'},415);
 const id=randomUUID(),digest=createHash('sha256').update(bytes).digest('hex');
 const inserted=await sql.unsafe(`insert into qx_institutional_document(id,category,title,code,version,filename,byte_size,digest,content_base64,created_by,program,program_status)
  values($1::uuid,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) on conflict do nothing returning id`,
  [id,category,title,code,version,safeName(file.name),file.size,digest,encodeFile(id,bytes),s.user,program,status]);
 if(!inserted.length)return json({error:'Ya existe el documento o el código y la versión en esta sede.'},409);
 await audit(s,'CARGAR DOCUMENTO','GESTIÓN DOCUMENTAL',id,category);
 return json({ok:true,id},201);
}
