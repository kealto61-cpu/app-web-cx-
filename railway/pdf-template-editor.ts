import {createHash,randomUUID} from 'node:crypto';

export const pdfEditorSchema=`
create table if not exists qx_pdf_editor_files(
 digest text primary key,pdf text not null
);
create table if not exists qx_pdf_editor_templates(
 id text not null,revision integer not null,title text not null,code text not null,
 version text not null,issued text not null,digest text not null references qx_pdf_editor_files(digest),
 fields jsonb not null,created_at timestamptz not null default now(),created_by text not null,
 primary key(id,revision)
);
`;
export const pdfEditorFields=['title','institution','logo','code','version','issued','patient','document','procedure','cups','date','room','specialist','notes','custom'];
const CAP=2900000;
const trim=(s:unknown,n:number)=>typeof s==='string'?s.replace(/[\u0000-\u001f\u007f]/g,' ').trim().slice(0,n):'';
const validId=(s:unknown)=>typeof s==='string'&&/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(s);
const number=(s:unknown,a:number,b:number)=>typeof s==='number'&&Number.isFinite(s)&&s>=a&&s<=b;
export function normalizePdfEditorDraft(a:any){
 const title=trim(a?.title,100),code=trim(a?.code,40),version=trim(a?.version,20),issued=trim(a?.issued,10);
 if(!title||!code||!version||(issued&&!/^\d{4}-\d{2}-\d{2}$/.test(issued))||!Array.isArray(a.fields)||a.fields.length>45)return null;
 const ids=new Set<string>(),fields=[];
 for(const f of a.fields){
  if(!f||!pdfEditorFields.includes(f.key)||!validId(f.id)||ids.has(f.id)||!number(f.page,1,6)||!Number.isInteger(f.page)||
    !number(f.x,0,99)||!number(f.y,0,99)||!number(f.w,3,100)||!number(f.h,2,100)||f.x+f.w>100.01||f.y+f.h>100.01||!number(f.size,6,48))return null;
  ids.add(f.id);fields.push({id:f.id,key:f.key,page:f.page,x:f.x,y:f.y,w:f.w,h:f.h,size:f.size,label:trim(f.label,65)});
 }
 if(a.id!=null&&(!validId(a.id)||!Number.isSafeInteger(a.expectedRevision)||a.expectedRevision<1))return null;
 const pdf=a.pdf;
 if(pdf!=null){
  if(typeof pdf!=='string'||pdf.length>2796204||pdf.length%4||!/^JVBERi0[A-Za-z0-9+/]*={0,2}$/.test(pdf))return null;
  const bytes=Buffer.from(pdf,'base64');if(bytes.length<100||bytes.length>2*1024*1024||bytes.toString('base64')!==pdf)return null;
  if(!bytes.subarray(-2048).toString('ascii').includes('%%EOF'))return null;
 }
 if(a.id==null&&!pdf)return null;
 return {title,code,version,issued,fields,pdf,id:a.id||null,expectedRevision:a.expectedRevision||0};
}
async function readDraft(req:Request){
 if(Number(req.headers.get('content-length'))>CAP)return {large:true};
 const r=req.body?.getReader();if(!r)return {};
 let count=0;const parts:Uint8Array[]=[];
 try{
  for(;;){const {done,value}=await r.read();if(done)break;count+=value.byteLength;if(count>CAP){await r.cancel().catch(()=>{});return {large:true};}parts.push(value);}
  return {draft:normalizePdfEditorDraft(JSON.parse(Buffer.concat(parts,count).toString('utf8')))};
 }catch{return {}}finally{r.releaseLock();}
}
export async function handlePdfEditor(req:Request,url:URL,{sql,s,json,audit}:any){
 if(s.role!=='SUPERADMIN')return json({error:'Solo Superadmin puede editar plantillas.'},403);
 const id=url.searchParams.get('id');
 if(req.method==='GET'){
  if(!id){
   const rows=await sql.unsafe(`select distinct on(id) id,revision,title,code,version,issued from qx_pdf_editor_templates order by id,revision desc limit 80`);
   return json({rows});
  }
  if(!validId(id))return json({error:'Formato no válido.'},400);
  const [row]=await sql.unsafe(`select t.id,t.revision,t.title,t.code,t.version,t.issued,t.fields,f.pdf from qx_pdf_editor_templates t
   join qx_pdf_editor_files f on f.digest=t.digest where t.id=$1 order by t.revision desc limit 1`,[id]);
  return row?json({row}):json({error:'No se encontró la plantilla.'},404);
 }
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 const parsed=await readDraft(req);
 if(parsed.large)return json({error:'El PDF no debe superar 2 MB.'},413);
 const d=parsed.draft;if(!d)return json({error:'Revisa los campos y sube un PDF válido de hasta 2 MB.'},400);
 const result=await sql.begin(async(tx:any)=>{
  await tx.unsafe('lock table qx_pdf_editor_templates in share row exclusive mode');
  const index=d.id||randomUUID();
  const [existing]=await tx.unsafe('select revision,digest from qx_pdf_editor_templates where id=$1 order by revision desc limit 1',[index]);
  if(d.id&&Number(existing?.revision)!==d.expectedRevision)return {error:'Otra persona cambió la plantilla. Ábrela de nuevo.'};
  if(!d.id){
   const [count]=await tx.unsafe('select count(distinct id)::int as total from qx_pdf_editor_templates');
   if(count.total>=60)return {error:'Se alcanzó el límite de plantillas en esta sede.'};
  }
  if((existing?.revision||0)>=50)return {error:'Esta plantilla alcanzó 50 revisiones. Crea un formato nuevo.'};
  const digest=d.pdf?createHash('sha256').update(d.pdf).digest('hex'):existing.digest;
  if(d.pdf)await tx.unsafe('insert into qx_pdf_editor_files(digest,pdf) values($1,$2) on conflict do nothing',[digest,d.pdf]);
  const revision=(existing?.revision||0)+1;
  await tx.unsafe(`insert into qx_pdf_editor_templates(id,revision,title,code,version,issued,digest,fields,created_by)
   values($1,$2,$3,$4,$5,$6,$7,$8::jsonb,$9)`,[index,revision,d.title,d.code,d.version,d.issued,digest,JSON.stringify(d.fields),String(s.user||'')]);
  return {id:index,revision};
 });
 if(result.error)return json(result,409);
 await audit(s,'GUARDAR PLANTILLA PDF','GESTIÓN DOCUMENTAL',result.id,'Revisión '+result.revision);
 return json({ok:true,...result},201);
}
