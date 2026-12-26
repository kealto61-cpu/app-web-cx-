const columns={fechaNacimiento:'FECHA NACIMIENTO',pesoKg:'PESO KG',tallaCm:'TALLA CM',estadoAlergias:'ESTADO ALERGIAS',alergias:'ALERGIAS REGISTRADAS',
 antecedentesPatologicos:'ANTECEDENTES PATOLOGICOS',antecedentesQuirurgicos:'ANTECEDENTES QUIRURGICOS'} as const;
const allergyStates=new Set(['SI','NO','DESCONOCIDAS','']);
type Values=Record<string,unknown>;
function validDate(value:unknown): value is string {
 if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(value)||value<'1900-01-01')return false;
 const d=new Date(value+'T12:00:00Z');
 return Number.isFinite(d.valueOf())&&d.toISOString().slice(0,10)===value;
}
export function yearsOn(birth:unknown,day:unknown): number|null {
 if(!validDate(birth)||!validDate(day)||birth>day)return null;
 return Number(day.slice(0,4))-Number(birth.slice(0,4))-Number(day.slice(5)<birth.slice(5));
}
function positiveMeasure(v:unknown,max:number): number|null {
 if(typeof v!=='number'&&(typeof v!=='string'||!/^\d+(?:[.,]\d{1,2})?$/.test(v.trim())))return null;
 const n=typeof v==='number'?v:Number(v.trim().replace(',','.'));
 return Number.isFinite(n)&&n>=.01&&n<=max&&Math.abs(n*100-Math.round(n*100))<1e-7?n:null;
}
export function clinicalFields(input:Values,today:string,surgeryDay:unknown='',previous:Values={}){
 const patch:Values={};
 const oldBirth=previous[columns.fechaNacimiento];
 let birth=oldBirth;
 if(Object.hasOwn(input,'fechaNacimiento')){
  birth=input.fechaNacimiento;
  if(birth!==''&&(!validDate(birth)||birth>today||validDate(surgeryDay)&&birth>surgeryDay))return {error:'La fecha de nacimiento no es válida o es posterior a la cirugía.'} as const;
  patch[columns.fechaNacimiento]=birth;
  if(!birth&&oldBirth&&!Object.hasOwn(input,'edad'))patch.EDAD='';
 }
 for(const [key,max,title] of [['pesoKg',1000,'peso en kg'],['tallaCm',300,'talla en cm']] as const){
  if(!Object.hasOwn(input,key))continue;
  const value=input[key],n=value===''?'':positiveMeasure(value,max);
  if(n===null)return {error:'Ingresa '+title+' con un valor positivo y hasta dos decimales, o deja el campo vacío.'} as const;
  patch[columns[key]]=n;
 }
 if(Object.hasOwn(input,'estadoAlergias')||Object.hasOwn(input,'alergias')){
  const status=input.estadoAlergias??previous[columns.estadoAlergias]??'';
  if(typeof status!=='string'||!allergyStates.has(status))return {error:'Selecciona el estado de alergias.'} as const;
  const detail=input.alergias??previous[columns.alergias]??'';
  if(typeof detail!=='string'||detail.trim().length>240)return {error:'El detalle de alergias no puede superar 240 caracteres.'} as const;
  if(status==='SI'&&!detail.trim())return {error:'Indica a qué es alérgico el paciente.'} as const;
  patch[columns.estadoAlergias]=status;
  patch[columns.alergias]=status==='SI'?detail.trim():'';
 }
 for(const [key,label] of [['antecedentesPatologicos','patológicos'],['antecedentesQuirurgicos','quirúrgicos']] as const){
  if(!Object.hasOwn(input,key))continue;
  const text=input[key];
  if(typeof text!=='string'||text.length>2000||text.includes('\0'))return {error:'Revisa los antecedentes '+label+'. Se admiten hasta 2.000 caracteres.'} as const;
  patch[columns[key]]=text.trim();
 }
 return {patch} as const;
}
export function clinicalAge(payload:Values,today:string){
 const birth=payload[columns.fechaNacimiento],date=payload['FECHA CIRUGÍA'];
 return (validDate(birth)&&birth<=today?yearsOn(birth,validDate(date)?date:today):null)??payload.EDAD??'';
}
export function caseClinicalFields(payload:Values,today:string){
 const birth=payload[columns.fechaNacimiento],rawStatus=payload[columns.estadoAlergias];
 const pesoKg=positiveMeasure(payload[columns.pesoKg],1000),tallaCm=positiveMeasure(payload[columns.tallaCm],300);
 const estadoAlergias=typeof rawStatus==='string'&&allergyStates.has(rawStatus)?rawStatus:'';
 return {fechaNacimiento:validDate(birth)&&birth<=today?birth:'',pesoKg,tallaCm,
  imc:pesoKg!==null&&tallaCm!==null?Math.round(pesoKg/(tallaCm/100)**2*10)/10:null,
  antecedentesPatologicos:String(payload[columns.antecedentesPatologicos]??''),
  antecedentesQuirurgicos:String(payload[columns.antecedentesQuirurgicos]??''),
  estadoAlergias,alergias:estadoAlergias==='SI'?String(payload[columns.alergias]??'').trim():''};
}
// These clinical details are only needed on the authenticated clinical screens.
export function stripClinicalFields(payload:Values){
 return Object.fromEntries(Object.entries(payload).filter(([k])=>!Object.values(columns).some(column=>column===k)));
}
