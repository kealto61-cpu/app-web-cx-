// Intraoperative observations are optional. Missing values never imply that a
// medication was given, that it was not given, or that a duration was zero.
export const DEFAULT_INTRAOPERATIVE_CARD={onEntry:false,onQnoExit:true,onRecoveryExit:false,required:false};
export function normalizeIntraoperativeCard(raw:any={}){
  return Object.fromEntries(Object.entries(DEFAULT_INTRAOPERATIVE_CARD).map(([key,value])=>[key,typeof raw?.[key]==='boolean'?raw[key]:value]));
}
const timeFields={horaIngresoQno:'HORA INGRESO A QNO',horaSalidaQno:'HORA SALIDA DE QNO',horaAnestesia:'HORA INICIO ANESTESIA',horaFinAnestesia:'HORA FIN ANESTESIA',horaInicioCirugia:'HORA INICIO CIRUGÍA / INCISIÓN',horaFinCirugia:'HORA FIN CIRUGÍA',horaProfilaxis:'HORA ADMINISTRACIÓN PROFILAXIS'};
function minutes(value:any){const m=String(value||'').match(/^(\d{2}):(\d{2})$/);return m&&+m[1]<24&&+m[2]<60?+m[1]*60 + +m[2]:null;}
function elapsed(a:any,b:any,overnight=false){const x=minutes(a),y=minutes(b);return x===null||y===null?null:y>=x?y-x:overnight?y-x+1440:null;}
const profTime='HORA ADMINISTRACIÓN PROFILAXIS',incision='HORA INICIO CIRUGÍA / INCISIÓN',profOffset='DÍA PROFILAXIS RESPECTO A INCISIÓN';
const doseColumn='DOSIS PROFILAXIS ADMINISTRADA',overnightColumn='INTRAOPERATORIO CRUZA MEDIANOCHE';
const offsets=['-1','0','1'];
export function prophylaxisInterval(record:any={}):number|null{
 if(String(record['PROFILAXIS ADMINISTRADA']||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'')!=='SI')return null;
 const a=minutes(record[profTime]),b=minutes(record[incision]),offset=String(record[profOffset]??'');
 if(a===null||b===null)return null;
 if(offsets.includes(offset))return b-a-Number(offset)*1440;
 // Legacy hour pairs never imply a midnight rollover by themselves.
 return a<=b?b-a:null;
}
export function intraoperativePatch(body:any={},previous:any={}){
  const patch:any={};
  for(const [field,column] of Object.entries(timeFields)){
    const value=String(body[field]??'').trim();
    if(!value)continue;
    if(minutes(value)===null)return {error:'Revise el formato de la hora registrada.',patch:{}};
    patch[column]=value;
  }
  const prof=String(body.profilaxisAdministrada||'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
  if(prof&&!['SI','NO'].includes(prof))return {error:'Profilaxis no válida.',patch:{}};
  if(prof)patch['PROFILAXIS ADMINISTRADA']=prof==='SI'?'SÍ':'NO';
  const antibiotic=String(body.antibioticoProfilaxis||'').trim();
  if(antibiotic)patch['PROFILAXIS ANTIBIÓTICA / MEDICAMENTO']=antibiotic.slice(0,300);
  const dose=String(body.dosisProfilaxis??'').trim();
  if(dose.length>120)return {error:'La dosis administrada excede 120 caracteres.',patch:{}};
  if(dose)patch[doseColumn]=dose;
  if(body.profilaxisDia!==undefined&&body.profilaxisDia!==''){
   const offset=String(body.profilaxisDia);
   if(!offsets.includes(offset))return {error:'Selecciona el día de profilaxis respecto a la incisión.',patch:{}};
   patch[profOffset]=offset;
  }
  if(body.cruzaMedianoche!==undefined){
   if(typeof body.cruzaMedianoche!=='boolean')return {error:'Indica si la cirugía cruzó medianoche.',patch:{}};
   patch[overnightColumn]=body.cruzaMedianoche;
  }
  const classification=String(body.clasificacionCirugia||'').trim().toUpperCase();
  if(classification&&!['LIMPIA','CONTAMINADA','SUCIA'].includes(classification))return {error:'Clasificación de cirugía no válida.',patch:{}};
  if(classification)patch['CLASIFICACIÓN CIRUGÍA']=classification;
  const merged={...previous,...patch};
  for(const [start,end] of [['HORA INICIO ANESTESIA','HORA FIN ANESTESIA'],['HORA INICIO CIRUGÍA / INCISIÓN','HORA FIN CIRUGÍA']]){
    if((patch[start]||patch[end]||Object.hasOwn(patch,overnightColumn))&&merged[start]&&merged[end]){
     const duration=elapsed(merged[start],merged[end],merged[overnightColumn]===true);
     if(duration===0||duration===null)return {error:'Revisa el orden de inicio y fin. Si corresponde, indica que la cirugía cruzó medianoche.',patch:{}};
    }
  }
  // An explicit negative selection clears conflicting medication data; a blank
  // selection preserves the existing record instead of silently erasing it.
  if(prof==='NO'){
    patch['PROFILAXIS ANTIBIÓTICA / MEDICAMENTO']='';
    patch[profTime]='';patch[doseColumn]='';patch[profOffset]='';
    patch['PROFILAXIS → INCISIÓN (MIN)']='';
  }else if(Object.keys(patch).length){
    const interval=prophylaxisInterval(merged);
    patch['PROFILAXIS → INCISIÓN (MIN)']=interval??'';
  }
  if(String(body.observacion||'').trim())patch['OBSERVACIÓN INTRAOPERATORIA']=String(body.observacion).trim().slice(0,2000);
  return {patch,error:null};
}
export function requiredIntraoperativeError(record:any={}){
  const fields=['HORA INICIO ANESTESIA','HORA FIN ANESTESIA','HORA INICIO CIRUGÍA / INCISIÓN','HORA FIN CIRUGÍA','PROFILAXIS ADMINISTRADA','CLASIFICACIÓN CIRUGÍA'];
  if(fields.some(field=>!String(record[field]||'').trim()))return 'El registro está configurado como obligatorio. Complete tiempos, profilaxis y clasificación antes de continuar.';
  for(const [start,end] of [['HORA INICIO ANESTESIA','HORA FIN ANESTESIA'],['HORA INICIO CIRUGÍA / INCISIÓN','HORA FIN CIRUGÍA']])if(elapsed(record[start],record[end],record[overnightColumn]===true)===null||elapsed(record[start],record[end],record[overnightColumn]===true)===0)return 'Revise los horarios de anestesia y cirugía.';
  if(!['SÍ','NO'].includes(record['PROFILAXIS ADMINISTRADA']))return 'Seleccione si se administró profilaxis.';
  if(!['LIMPIA','CONTAMINADA','SUCIA'].includes(record['CLASIFICACIÓN CIRUGÍA']))return 'Seleccione la clasificación de cirugía.';
  if(record['PROFILAXIS ADMINISTRADA']==='SÍ'&&(!String(record['PROFILAXIS ANTIBIÓTICA / MEDICAMENTO']||'').trim()||!String(record[doseColumn]||'').trim()||prophylaxisInterval(record)===null))return 'Registre antibiótico, dosis administrada y hora de profilaxis. Si corresponde, confirma el día.';
  return null;
}
