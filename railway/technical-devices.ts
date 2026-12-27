import {randomUUID} from 'node:crypto';

export const deviceSchema=`
alter table qx_technical_assets add column if not exists profile jsonb not null default '{}';
alter table qx_technical_assets add column if not exists photo text;
alter table qx_technical_assets add column if not exists revision int not null default 1;
`;
const fields={label:140,code:60,kind:12,brand:80,model:80,serial:100,location:140,preventive:10,provider:150,notes:400};
const trimKey=(s:string)=>s.normalize('NFKC').toLocaleLowerCase('es').trim();
const projection='id,area,label,code,kind,revision,profile,photo is not null as photographed';
export function validDevicePhoto(photo:unknown){
 if(typeof photo!=='string'||photo.length>890000||!/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+={0,2}$/.test(photo))return false;
 const b=Buffer.from(photo.slice(23),'base64');
 if(b.length<100||b[0]!==255||b[1]!==216||b.at(-2)!==255||b.at(-1)!==217)return false;
 for(let i=2;i+9<b.length&&b[i]===255;){
  const mark=b[i+1],size=b.readUInt16BE(i+2);
  if(size<2||i+2+size>b.length)return false;
  if([192,193,194].includes(mark)){
   const height=b.readUInt16BE(i+5),width=b.readUInt16BE(i+7);
   return size>=11&&width>0&&height>0&&width<=1600&&height<=1600;
  }
  i+=size+2;
 }
 return false;
}
export function prepareDevices(input:any,existing:any[],today:string){
 if(!Array.isArray(input)||!input.length||input.length>500)throw Error('Carga entre 1 y 500 filas.');
 const ids=new Set(),keys=new Map(),plates=new Map();
 for(const r of existing){
  keys.set(JSON.stringify([trimKey(r.label),trimKey(r.code)]),r.id);
  if(r.code)plates.set(trimKey(r.code),r.id);
 }
 const originals=new Map(existing.filter(r=>r.active).map(r=>[r.id,r]));
 const rows=input.map((item:any,index:number)=>{
  const bad=(msg:string)=>{throw Error('Registro '+(index+1)+' · '+msg)};
  if(!item||typeof item!=='object')bad('Registro no válido.');
  const row:any={};
  for(const [k,length] of Object.entries(fields)){
   const value=item[k]??'';
   if(typeof value!=='string'||value.trim().length>length||/[\x00-\x1f\x7f]/.test(value))bad('Revisa el contenido y la longitud de los campos.');
   row[k]=value.trim();
  }
  const {label,code,kind,...profile}=row;
  if(!label||!['EQUIPO','FIJO','INSUMO'].includes(kind))bad('Falta el nombre o el tipo de elemento.');
  const old=originals.get(item.id);
  if(item.id&&(!old||old.revision!==item.revision||ids.has(item.id)))bad('La ficha cambió o está repetida. Descarga la base actual.');
  const id=old?.id||randomUUID(),key=JSON.stringify([trimKey(label),trimKey(code)]);
  if(keys.has(key)&&keys.get(key)!==id)bad('El elemento ya existe o está archivado. Revisa el nombre y la placa.');
  if(code&&plates.has(trimKey(code))&&plates.get(trimKey(code))!==id&&trimKey(old?.code||'')!==trimKey(code))bad('El código o placa ya está registrado.');
  ids.add(id);keys.set(key,id);if(code)plates.set(trimKey(code),id);
  const date=profile.preventive;
  if(date&&(!/^\d{4}-\d\d-\d\d$/.test(date)||!Number.isFinite(Date.parse(date))||new Date(date).toISOString().slice(0,10)!==date||date>today))bad('Fecha de mantenimiento inválida o futura.');
  if(Boolean(date)!==Boolean(profile.provider))bad('Registra juntos la fecha y quién realizó el mantenimiento.');
  if(item.photo!==undefined&&(input.length!==1||!validDevicePhoto(item.photo)))bad('La foto no es válida.');
  return {id,label,code,kind,profile,photo:item.photo??null};
 });
 if(originals.size+rows.filter(r=>!originals.has(r.id)).length>500)throw Error('El catálogo admite 500 elementos activos por área.');
 return rows;
}
export async function devices(req:Request,url:URL,d:any){
 const {sql,s,json,config,assigned,listAreas,readBody,site}=d;
 const error=(message:string,status=400)=>json({error:message},status);
 const id=url.searchParams.get('id');
 if(id&&req.method==='GET'){
  const ticket=url.searchParams.get('ticket')||'';
  if(!config&&!(assigned&&ticket))return error('Sin permiso para consultar esta ficha.',403);
  const [r]=await sql.unsafe('select '+projection+',photo from qx_technical_assets a where a.id=$1 and (($2::boolean and a.active) or exists(select 1 from qx_technical_tickets t where t.id=$3 and t.asset=a.id and t.department=$4))',[id,config,ticket,assigned||'']);
  if(!r)return error('Ficha no disponible.',404);
  const area=(await listAreas()).find((a:any)=>a.id===r.area);
  return json({item:r,site:site.name,area:area?.label||r.area});
 }
 if(!config)return error('No puede gestionar el catálogo técnico.',403);
 const area=url.searchParams.get('area');
 if(!area||!(await listAreas()).some((r:any)=>r.id===area))return error('Selecciona un área de esta sede.');
 if(req.method==='GET'){
  return json({rows:await sql.unsafe('select '+projection+' from qx_technical_assets where area=$1 and active order by label,id',[area])});
 }
 if(req.method!=='POST')return error('Método no permitido.',405);
 const b=await readBody(req,2200000);
 if(!b||b.site!==site.id)return error('Revisa la sede y el tamaño del archivo.');
 // The server serializes writes by installation and runs this handler inside the selected site's transaction.
 const stored=await sql.unsafe('select id,active,label,code,revision from qx_technical_assets where area=$1',[area]);
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format();
 let rows;
 try{rows=prepareDevices(b.rows,stored,today)}catch(e){return error((e as Error).message,409)}
 await sql.unsafe(`insert into qx_technical_assets as a(id,area,label,kind,code,profile,photo)
 select id,$1,label,kind,code,profile,photo from jsonb_to_recordset($2::jsonb) as x(id text,label text,kind text,code text,profile jsonb,photo text)
 on conflict(id) do update set label=excluded.label,kind=excluded.kind,code=excluded.code,
 profile=excluded.profile,photo=coalesce(excluded.photo,a.photo),revision=a.revision+1`,[area,JSON.stringify(rows)]);
 await sql.unsafe('insert into qx_audit_log(payload) values($1::jsonb)',[JSON.stringify({USUARIO:s.user,ROL:s.role,'MÓDULO':'SOPORTE TÉCNICO','ACCIÓN':'GUARDAR FICHAS',RESULTADO:'OK',DETALLE:area+' · '+rows.map(r=>r.id).join(',')})]);
 return json({ok:true,count:rows.length});
}
