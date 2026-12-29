import { createCipheriv,createDecipheriv,randomBytes,hkdfSync } from 'node:crypto';

// One independently generated root per institutional installation. Sites share
// that installation so that authorised site transfers can retain their UUIDs.
const prefix='qx.v1:';
const marker='_qxClinicalV1';
const columns=['FECHA NACIMIENTO','PESO KG','TALLA CM','ESTADO ALERGIAS','ALERGIAS REGISTRADAS','ANTECEDENTES PATOLOGICOS','ANTECEDENTES QUIRURGICOS'];
function key(scope:string){
 const value=process.env.QX360_RECORD_KEY_V1||'';
 if(!/^[a-f0-9]{64}$/.test(value))throw Error('Falta la llave de registros de QX360.');
 return Buffer.from(hkdfSync('sha256',Buffer.from(value,'hex'),Buffer.alloc(0),'qx360/v1/'+scope,32));
}
function context(scope:string,id:string){
 if(typeof id!=='string'||!id)throw Error('Falta el identificador de registro.');
 return Buffer.from(JSON.stringify([prefix,scope,id]));
}
function wrap(scope:string,id:string,bytes:Buffer){
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',key(scope),iv);
 cipher.setAAD(context(scope,id));
 const sealed=Buffer.concat([cipher.update(bytes),cipher.final()]);
 return prefix+Buffer.concat([iv,cipher.getAuthTag(),sealed]).toString('base64');
}
function unwrap(scope:string,id:string,sealed:string){
 if(typeof sealed!=='string'||!sealed.startsWith(prefix))throw Error('Formato de registro inválido.');
 const input=sealed.slice(prefix.length),packed=Buffer.from(input,'base64');
 if(packed.length<28||packed.toString('base64')!==input)throw Error('Registro incompleto.');
 const decipher=createDecipheriv('aes-256-gcm',key(scope),packed.subarray(0,12));
 decipher.setAAD(context(scope,id));
 decipher.setAuthTag(packed.subarray(12,28));
 return Buffer.concat([decipher.update(packed.subarray(28)),decipher.final()]);
}
export function encodeCase(payload:Record<string,unknown>){
 const row={...payload},privateFields:Record<string,unknown>={};
 if(Object.hasOwn(row,marker))throw Error('Datos clínicos ya protegidos.');
 for(const k of columns)if(Object.hasOwn(row,k)){privateFields[k]=row[k];delete row[k]}
 if(Object.keys(privateFields).length){
  row[marker]=wrap('clinical',row['ID CASO'] as string,Buffer.from(JSON.stringify(privateFields)));
 }
 return JSON.stringify(row);
}
export function decodeRecord(value:any){
 if(!value||typeof value!=='object'||!Object.hasOwn(value,marker))return value;
 const fields=JSON.parse(unwrap('clinical',value['ID CASO'],value[marker]).toString('utf8'));
 if(Object.keys(fields).some(k=>!columns.includes(k))||columns.some(k=>Object.hasOwn(value,k)))throw Error('Registro clínico contradictorio.');
 const row={...value,...fields};delete row[marker];return row;
}
export function encodeFile(id:string,data:Buffer,caseId=''){
 return wrap(caseId?'attachment':'document',JSON.stringify([caseId,id.toLowerCase()]),data);
}
export function decodeFile(id:string,data:string,caseId=''){
 // Legacy base64 cannot contain a dot or colon. Reject malformed envelopes.
 if(!data.startsWith(prefix)){
  const decoded=Buffer.from(data,'base64');
  if(decoded.toString('base64')!==data)throw Error('Formato de adjunto inválido.');
  return decoded;
 }
 return unwrap(caseId?'attachment':'document',JSON.stringify([caseId,id.toLowerCase()]),data);
}
export async function checkVault(db:any){
 const probe=wrap('guard','v1',Buffer.from('QX360'));
 await db.unsafe('create table if not exists qx_record_guard(version integer primary key,marker text not null)');
 await db.unsafe('insert into qx_record_guard(version,marker) values(1,$1) on conflict do nothing',[probe]);
 const [row]=await db.unsafe('select marker from qx_record_guard where version=1');
 if(unwrap('guard','v1',row.marker).toString()!=='QX360')throw Error('Llave incorrecta para esta instalación.');
}

// The PASP indexes filter by origin, date, area and status. Authenticate their
// routing values as well as the encrypted content.
const paspIndexes=['id','sourceCaseId','surgeryDate','area','status'];
function route(value:any){
 return Object.fromEntries(paspIndexes.filter(k=>Object.hasOwn(value,k)&&value[k]!==undefined).map(k=>[k,value[k]]));
}
export function encodePasp(value:any){
 if(typeof value.id!=='string'||!value.id)throw Error('Falta el ID de seguimiento.');
 const visible=route(value);
 return JSON.stringify({...visible,_qxPaspV1:wrap('pasp',JSON.stringify(visible),Buffer.from(JSON.stringify(value)))});
}
export function openPasp(value:any){
 if(!value||typeof value!=='object'||!Object.hasOwn(value,'_qxPaspV1'))return value;
 const id=JSON.stringify(route(value));
 const record=JSON.parse(unwrap('pasp',id,value._qxPaspV1).toString('utf8'));
 if(JSON.stringify(route(record))!==id)throw Error('Referencia PASP no válida.');
 return record;
}
function safety(site:string,id:string,item:any,history:boolean){
 const ref=JSON.stringify([site,id.toLowerCase()]);
 return {_qxSafetyV1:wrap(history?'event':'report',ref,Buffer.from(JSON.stringify(item)))};
}
export function encodeSafety(site:string,id:string,item:any){
 return JSON.stringify(Array.isArray(item)?item.map(x=>safety(site,id,x,true)):safety(site,id,item,false));
}
export function openSafety(site:string,id:string,row:any){
 const ref=JSON.stringify([site,id.toLowerCase()]);
 function read(item:any,history:boolean){
  if(!item||!Object.hasOwn(item,'_qxSafetyV1'))return item;
  return JSON.parse(unwrap(history?'event':'report',ref,item._qxSafetyV1).toString('utf8'));
 }
 row.detail=read(row.detail,false);
 if(Array.isArray(row.history))row.history=row.history.map((x:any)=>read(x,true));
}

// The current patient affiliation belongs to the institution, not the public agenda.
export function sealAffiliation(document:string,value:object){
 return wrap('affiliation',document,Buffer.from(JSON.stringify(value)));
}
export function readAffiliation(document:string,value?:string){
 return value?JSON.parse(unwrap('affiliation',document,value).toString('utf8')):null;
}
