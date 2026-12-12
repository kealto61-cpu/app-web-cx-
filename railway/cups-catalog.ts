export const cupsSchema=`
 create table if not exists qx_cups_catalog(
  code text primary key, procedure text not null, search_key text not null,
  updated_at timestamptz not null default now(), updated_by text not null
 );
`;
export const cupsLimit=20000;
export const foldCups=(v:unknown)=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim();
export function normalizedCups(v:unknown){
 if(typeof v!=='string'&&typeof v!=='number')return '';
 const cleaned=String(v).toUpperCase().trim().replace(/[. -]/g,'');
 return /^[A-Z0-9]{6}$/.test(cleaned)?cleaned:'';
}
export function validatedCupsRows(raw:unknown){
 if(!Array.isArray(raw)||!raw.length||raw.length>cupsLimit)return {error:'Importa entre 1 y 20.000 filas de CUPS.'};
 const rows=new Map<string,{code:string,procedure:string,search_key:string}>();
 for(const [i,row] of raw.entries()){
  const code=normalizedCups(row?.code);
  const procedure=typeof row?.procedure==='string'?row.procedure.trim().replace(/\s+/g,' '):'';
  if(!code||!procedure||procedure.length>200||/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/u.test(procedure))return {error:'Revisa la fila '+(i+1)+': se necesita un CUPS de seis caracteres y un procedimiento de hasta 200.'};
  const search_key=foldCups(procedure),previous=rows.get(code);
  if(previous&&previous.search_key!==search_key)return {error:'El CUPS '+code+' tiene descripciones diferentes en la misma carga.'};
  if(!previous)rows.set(code,{code,procedure,search_key});
 }
 return {rows:[...rows.values()]};
}
export async function handleCups(req:Request,url:URL,d:any){
 const {db,s,permissions,hasPermission,json,permissionDenied,audit}=d;
 const write=hasPermission(permissions,'PROGRAMACION_EDITAR');
 if(!write&&!hasPermission(permissions,'PROGRAMACION_VER'))return permissionDenied('PROGRAMACION_VER');
 if(req.method==='GET'){
  const raw=(url.searchParams.get('q')||'').slice(0,100);
  const term=foldCups(raw),code=term.replace(/[. -]/g,'');
  const rows=await db.unsafe(`
   select code,procedure from qx_cups_catalog
   where $1='' or position($1 in search_key)>0 or ($2<>'' and left(code,length($2))=$2)
   order by (code=$2) desc, (left(code,length($2))=$2) desc,code limit 40
  `,[term,code]);
  return json({rows,canEdit:write});
 }
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 if(!write)return permissionDenied('PROGRAMACION_EDITAR');
 if(Number(req.headers.get('content-length'))>6500000)return json({error:'El archivo supera el tamaño permitido.'},413);
 let raw:string;try{raw=await req.text()}catch{return json({error:'No se pudo leer la carga.'},400);}
 if(raw.length>6500000)return json({error:'El archivo supera el tamaño permitido.'},413);
 let parsed:any;try{parsed=JSON.parse(raw)}catch{return json({error:'Carga inválida.'},400);}
 const validated=validatedCupsRows(parsed?.rows);
 if(!validated.rows)return json({error:validated.error},400);
 const rows=validated.rows;
 await db.begin(async(tx:any)=>{
  await tx.unsafe(`
   insert into qx_cups_catalog(code,procedure,search_key,updated_by)
   select code,procedure,search_key,$2 from jsonb_to_recordset($1::jsonb) as x(code text,procedure text,search_key text)
   on conflict(code) do update set procedure=excluded.procedure,search_key=excluded.search_key,updated_by=excluded.updated_by,updated_at=now()
   where qx_cups_catalog.procedure is distinct from excluded.procedure
  `,[JSON.stringify(rows),s.user||'']);
 });
 await audit(s,'ACTUALIZAR CATÁLOGO CUPS','PROGRAMACIÓN','',rows.length+' códigos registrados o revisados');
 return json({ok:true,total:rows.length});
}
