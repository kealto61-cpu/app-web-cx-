// An absent POP appointment stays absent; surgery dates are never used as a fallback.
export function validateProgrammingAppointment(row: any) {
  const fechaCitaPop=String(row.fechaCitaPop??'').trim(),horaCitaPop=String(row.horaCitaPop??'').trim();
  if(fechaCitaPop){
    const parsed=new Date(fechaCitaPop+'T12:00:00Z');
    if(!/^\d{4}-\d{2}-\d{2}$/.test(fechaCitaPop)||isNaN(parsed.getTime())||parsed.toISOString().slice(0,10)!==fechaCitaPop)return {error:'Fecha de cita POP inválida. Use YYYY-MM-DD.'};
  }
  if(horaCitaPop&&!/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(horaCitaPop))return {error:'Hora de cita POP inválida. Use HH:mm.'};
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
