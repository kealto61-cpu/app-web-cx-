import {normalizedCups} from './cups-catalog.ts';
import {ident} from './sites.ts';

const fold=(value:unknown)=>String(value??'').normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toUpperCase();
export const documentKey=(x:unknown)=>String(x??'').replace(/[^A-Za-z0-9]/g,'').toUpperCase();
export const duplicateMessage='Ya existe un caso con este documento y procedimiento. Usa el caso existente para editarlo o reprogramarlo.';
const procedures=(p:any)=>[ {cups:p.CUPS,procedimiento:p.PROCEDIMIENTO},
 ...(Array.isArray(p['PROCEDIMIENTOS ADICIONALES'])?p['PROCEDIMIENTOS ADICIONALES']:[]) ]
 .map(row=>({code:normalizedCups(row?.cups),name:fold(row?.procedimiento)})).filter(x=>x.name||x.code);
const same=(a:ReturnType<typeof procedures>[number],b:typeof a)=>a.code&&b.code?a.code===b.code:Boolean(a.name&&a.name===b.name);
export function repeatedCaseProcedures(p:any){
 const rows=procedures(p);
 return rows.some((a,i)=>rows.slice(i+1).some(b=>same(a,b)));
}
export function matchingCaseProcedures(a:any,b:any){
 return procedures(a).some(x=>procedures(b).some(y=>same(x,y)));
}
const normalizedDocumentSql="upper(regexp_replace(document, '[^A-Za-z0-9]', '', 'g'))";
export const patientDuplicateIndex=`create index if not exists qx_cases_document_normalized_idx on qx_cases ((${normalizedDocumentSql}));`;
export async function patientProcedureConflict(db:any,sites:{namespace:string}[],p:any){
 const document=documentKey(p.DOCUMENTO);
 if(!document)return 'Ingresa un documento válido.';
 if(repeatedCaseProcedures(p))return 'El mismo procedimiento aparece más de una vez en el caso.';
 const id=String(p['ID CASO']??'');
 for(const site of sites){
  const rows=await db.unsafe(`select payload from ${ident(site.namespace)}.qx_cases
    where ${normalizedDocumentSql}=$1 and case_id<>$2`,[document,id]);
  if(rows.some(r=>matchingCaseProcedures(p,r.payload)))return duplicateMessage;
 }
 return null;
}
