// An absent POP appointment stays absent; surgery dates are never used as a fallback.
export function validateProgrammingAppointment(row: any) {
  const fechaCitaPop=String(row.fechaCitaPop??'').trim(),horaCitaPop=String(row.horaCitaPop??'').trim();
  if(fechaCitaPop){
    const parsed=new Date(fechaCitaPop+'T12:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(fechaCitaPop)||isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==fechaCitaPop)return {error:'Fecha de cita POP inválida. Use YYYY-MM-DD.'};
  }
  if(horaCitaPop&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(horaCitaPop))return {error:'Hora de cita POP inválida. Use HH:mm.'};
  if(horaCitaPop&&!fechaCitaPop)return {error:'Indique la fecha de la cita POP o deje la hora vacía.'};
  return {fechaCitaPop,horaCitaPop};
}

export const supportColumns={instrumental:'INSTRUMENTAL PROGRAMADO',casaComercial:'CASA COMERCIAL DEL INSTRUMENTAL',equipos:'EQUIPOS PROGRAMADOS',ayudante:'AYUDANTE QUIRÚRGICO'} as const;
export function validateSurgicalSupport(body:any,previous:any={}){
 const values=Object.fromEntries(Object.entries(supportColumns).map(([k,key])=>{
  const value=Object.hasOwn(body,k)?body[k]:previous[key];
  return [k,typeof value==='string'?value.trim():''];
 }));
 if(Object.values(values).some(v=>v.length>300))return {error:'Los campos de apoyo quirúrgico admiten hasta 300 caracteres.'};
 if(values.instrumental&&!values.casaComercial)return {error:'Indique la casa comercial del instrumental. Si es institucional, escriba «Propio». ' .trim()};
 if(!values.instrumental)values.casaComercial='';
 return {payload:Object.fromEntries(Object.entries(supportColumns).map(([k,key])=>[key,values[k]]))};
}

export function validateProgramPrintFields(b:any,previous:any={}){
 const scalar={horaIngreso:'HORA INGRESO PROGRAMADO',anestesia:'TIPO ANESTESIA PROGRAMADA',anestesiologo:'ANESTESIÓLOGO PROGRAMADO',asegurador:'ASEGURADOR PROGRAMADO',ordenante:'MÉDICO ORDENANTE',lateralidad:'LATERALIDAD PROGRAMADA',insumos:'INSUMOS PROGRAMADOS'};
 const payload:Record<string,any>={};
 for(const [key,field] of Object.entries(scalar)){
  if(!Object.hasOwn(b,key))continue;
  const v=typeof b[key]==='string'?b[key].trim():'';
  if(v.length>(key==='insumos'?300:120))return {error:'Revise la longitud de los campos del programa.'};
  if(key==='anestesia'&&v&&!['G','R','L'].includes(v))return {error:'El tipo de anestesia debe ser G, R o L.'};
  if(key==='horaIngreso'&&v&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(v))return {error:'La hora de ingreso no es válida.'};
  payload[field]=v;
 }
 if(Object.hasOwn(b,'procedimientosAdicionales')){
  if(!Array.isArray(b.procedimientosAdicionales)||b.procedimientosAdicionales.length>15)return {error:'Registre máximo 15 procedimientos adicionales.'};
  const rows=[];
  for(const p of b.procedimientosAdicionales){
   const fields=['cups','procedimiento','lateralidad'];
   if(!p||typeof p!=='object'||Array.isArray(p)||fields.some(k=>p[k]!=null&&typeof p[k]!=='string'))
    return {error:'Revise el formato de CUPS, procedimiento y lateralidad en las filas adicionales.'};
   const clean=Object.fromEntries(fields.map(k=>[k,typeof p?.[k]==='string'?p[k].trim():'']));
   if(!Object.values(clean).some(Boolean))continue;
   if(!clean.cups||!/^[\p{L}\p{N}][\p{L}\p{N} .-]{0,31}$/u.test(clean.cups)||!clean.procedimiento||clean.procedimiento.length>200||clean.lateralidad.length>40)return {error:'Complete CUPS y procedimiento en cada fila adicional.'};
   rows.push(clean);
  }
  payload['PROCEDIMIENTOS ADICIONALES']=rows;
 }
 return {payload};
}
