import {resolveReportRange} from './report-range.ts';
import {cancellationSummary} from './cancellation-summary.ts';

type RawCase={id:string;especialidad?:string;estado?:string;momento?:string;atribuible?:string;prevenible?:string;motivoSeleccionadoCancelacion?:string};
const text=(v:unknown)=>typeof v==='string'?v.trim().replace(/\s+/g,' ').slice(0,180):'';
const key=(v:unknown)=>text(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
const pct=(n:number,d:number)=>d?Math.round(n*1000/d)/10:null;
const cancelled=(r:RawCase)=>key(r.estado)==='CANCELADO';
const specialty=(r:RawCase)=>text(r.especialidad)||'Sin especialidad';
const label=(r:RawCase,k:'momento'|'atribuible'|'prevenible')=>text(r[k])||'Sin registrar';
const alpha=(a:string,b:string)=>a.localeCompare(b,'es',{sensitivity:'base'});
function grouped(rows:RawCase[],field:'momento'|'atribuible'|'prevenible'){
 const items=new Map<string,{label:string;value:number}>();
 for(const row of rows){
  const name=label(row,field),id=key(name),o=items.get(id)||{label:name,value:0};o.value++;items.set(id,o);
 }
 return [...items.values()].sort((a,b)=>b.value-a.value||alpha(a.label,b.label));
}
// Denominator is all cases planned for the selected surgical dates, including cancellations.
export function cancellationModuleSummary(rows:RawCase[],selected=''){
 const all=rows.filter(r=>key(r.estado)!=='PENDIENTE PROGRAMACION');
 const filter=key(selected);
 const records=filter?all.filter(r=>key(specialty(r))===filter):all;
 const known=[...new Map(all.map(r=>[key(specialty(r)),specialty(r)])).values()].sort(alpha);
 const rank=new Map<string,{especialidad:string;programadas:number;canceladas:number}>();
 for(const r of records){
  const name=specialty(r),k=key(name),row=rank.get(k)||{especialidad:name,programadas:0,canceladas:0};
  row.programadas++;if(cancelled(r))row.canceladas++;rank.set(k,row);
 }
 const stopped=records.filter(cancelled).map(r=>({...r,estado:'CANCELADO'}));
 const ranked=[...rank.values()].map(x=>({...x,tasa:pct(x.canceladas,x.programadas)}))
  .sort((a,b)=>b.canceladas-a.canceladas||(b.tasa||0)-(a.tasa||0)||alpha(a.especialidad,b.especialidad));
 const reasons=cancellationSummary(stopped).causas;
 return {
  resumen:{programadas:records.length,canceladas:stopped.length,tasa:pct(stopped.length,records.length)},
  opciones:known,especialidades:ranked,causas:reasons,
  momento:grouped(stopped,'momento'),atribuible:grouped(stopped,'atribuible'),prevenible:grouped(stopped,'prevenible')
 };
}

export async function handleCancellationModule(req:Request,url:URL,ctx:any){
 const {sql,permissions,hasPermission,permissionDenied,json,today,site}=ctx;
 if(!hasPermission(permissions,'INDICADORES_VER'))return permissionDenied('INDICADORES_VER');
 if(req.method!=='GET')return json({error:'Método no permitido.'},405);
 let range;
 try{range=resolveReportRange(url.searchParams,today);}catch(e){return json({error:(e as Error).message},400);}
 if((Date.parse(range.to)-Date.parse(range.from))/86400000>365)return json({error:'Selecciona un periodo de hasta 366 días.'},400);
 const wanted=text(url.searchParams.get('specialty'));
 const rows=await sql.unsafe(`
 select q.case_id as id,
  q.payload->>'ESPECIALIDAD' as especialidad,
  q.payload->>'ESTADO ACTUAL' as estado,
  coalesce(nullif(c.payload->>'CAUSA PRINCIPAL',''),q.payload->>'MOTIVO SELECCIONADO CANCELACIÓN') as "motivoSeleccionadoCancelacion",
  c.payload->>'MOMENTO DE LA CANCELACIÓN' as momento,
  c.payload->>'ATRIBUIBLE A' as atribuible,
  c.payload->>'PREVENIBLE' as prevenible
 from qx_cases q
 left join lateral (
  select payload from qx_cancellations
  where case_id=q.case_id and q.payload->>'ESTADO ACTUAL'='CANCELADO'
  order by created_at desc,id desc limit 1
 ) c on true
 where q.surgery_date between $1 and $2
 order by q.surgery_date,q.case_id`,[range.from,range.to]);
 return json({sede:site?.name||'',desde:range.from,hasta:range.to,...cancellationModuleSummary(rows,wanted)});
}
