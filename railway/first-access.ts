import { createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto';

const STAFF_ROLES = new Set(['AUXILIAR','AUXILIAR_ENFERMERIA','AUXILIAR_DE_ENFERMERIA','ENFERMERIA','ENFERMERO','ENFERMERA','OPERADOR','OPERATIVO','ASISTENCIAL','GESTOR_ADMINISTRATIVO','PROGRAMACION','FARMACIA','COMPRAS','CENTRAL_ESTERILIZACION','CENTRAL']);
const MEDICAL_ROLES = new Set(['ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
const firstRole = (role:unknown) => String(role||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export const isMedicalFirstAccess = (role:unknown) => MEDICAL_ROLES.has(firstRole(role));
const MAX_AGE = 24 * 60 * 60 * 1000;
export const FIRST_ACCESS_FIELD = 'PRIMER INGRESO PENDIENTE';
export const supportsFirstAccess = (role:unknown) => STAFF_ROLES.has(firstRole(role)) || isMedicalFirstAccess(role);

export const TEMPORARY_PIN_EXPIRES_FIELD='VENCIMIENTO PIN TEMPORAL';
export const TEMPORARY_PIN_USED_FIELD='CÓDIGO TEMPORAL UTILIZADO';
export const TEMPORARY_PIN_MAX_AGE=15*60*1000;
export function issueTemporaryPin(now=Date.now()){
 // Uniform, independent of the institution and the user's personal data.
 return {temporary:String(randomInt(0,1_000_000)).padStart(6,'0'),expiresAt:now+TEMPORARY_PIN_MAX_AGE};
}
export function temporaryPinUsable(expiresAt:unknown,now=Date.now()){
 return expiresAt===undefined||(typeof expiresAt==='number'&&Number.isSafeInteger(expiresAt)&&expiresAt>now);
}

function verifier(secret:string,uid:string,version:string,expiresAt:number,temporary:string,activation:string){
 return createHmac('sha256',secret).update(JSON.stringify(['qx-staff-activate-v1',uid,version,expiresAt,temporary,activation])).digest('hex');
}
type Pending = { verifier:string, version:string, expiresAt:number };
export function makeFirstAccess({institution,lastFour,uid,version,pepper,now=Date.now()}:{institution:unknown,lastFour:unknown,uid:string,version:string,pepper:string,now?:number}){
 const digits=String(lastFour??'');
 const label=String(institution??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]/g,'');
 if(!/^\d{4}$/.test(digits)||!label||label.length>100) return null;
 const temporary=label+digits,activation=randomBytes(16).toString('hex'),expiresAt=now+MAX_AGE;
 const record={verifier:verifier(pepper,uid,version,expiresAt,temporary,activation),version,expiresAt};
 return {record,temporary,activation,expiresAt};
}
export function verifyFirstAccess(record:Pending|undefined,{uid,version,pepper,temporary,activation,now=Date.now()}:{uid:string,version:string,pepper:string,temporary:unknown,activation:unknown,now?:number}){
 if(!record||record.version!==version||!Number.isSafeInteger(record.expiresAt)||record.expiresAt<=now||!/^[a-f0-9]{64}$/.test(record.verifier)||typeof temporary!=='string'||!/^[a-z0-9]{1,100}\d{4}$/.test(temporary)||typeof activation!=='string'||!/^[a-f0-9]{32}$/.test(activation))return false;
 const expected=verifier(pepper,uid,version,record.expiresAt,temporary,activation);
 return timingSafeEqual(Buffer.from(record.verifier,'hex'),Buffer.from(expected,'hex'));
}
