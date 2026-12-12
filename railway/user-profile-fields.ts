import {normalizeLogisticsSignature} from './logistics-signature.ts';
const ADMIN=new Set(['SUPERADMIN','ADMIN','ADMINISTRADOR','ADMINISTRATIVO','COORDINADOR','PROGRAMACION','PROGRAMADOR','COMPRAS','FARMACIA','CENTRAL_ESTERILIZACION']);
const MEDICAL=new Set(['ESPECIALISTA','MEDICO','MEDICO_GENERAL','MEDICO_ESPECIALISTA','ANESTESIOLOGO','CIRUJANO']);
const roleCode=(role:unknown)=>String(role??'').trim().normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
export const supportsProfileSignature=(role:unknown)=>ADMIN.has(roleCode(role));
export const requiresProfessionalDocument=(role:unknown)=>supportsProfileSignature(role)||MEDICAL.has(roleCode(role));
const documentTypes=new Set(['CC','CE','TI','PA','PPT','PEP','RC','OT']);
export const normalizeDocumentType=(value:unknown)=>typeof value==='string'&&documentTypes.has(value.trim().toUpperCase())?value.trim().toUpperCase():'';
export const normalizeProfessionalDocument=(value:unknown)=>typeof value==='string'&&/^[\p{L}\d][\p{L}\d.-]{2,39}$/u.test(value.trim())?value.trim():'';
export function specialistProfileSpecialty(user:any){
 const service=String(user?.SERVICIO??'').trim();
 return String(user?.ESPECIALIDAD||((roleCode(service)!=='CIRUGIA')?service:'')||user?.CARGO||'').trim();
}
export function validProfileSignature(png:unknown){
 // Reuse the bounded PNG parser. Identity is stored separately from this image;
 // this is not the personal logistics signature and cannot approve anything.
 return Boolean(normalizeLogisticsSignature({png,name:'Perfil',document:'DOCUMENTO',job:'Cargo'}));
}
