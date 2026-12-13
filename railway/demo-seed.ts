import {randomBytes} from 'node:crypto';
import {demoAttachments,demoPatients} from './demo-fixtures.ts';

export const demoMarker='SIMULACRO MALLA MULTI QNO 01';
export const demoNursingAccount=(user:unknown,role:unknown)=>{
 const match=/^(ensayo[a-f0-9]{6})\.enfermeria$/.exec(String(user||''));
 return !!match&&role==='ENFERMERIA_'+match[1].toUpperCase();
};
const demoRoleBySlug:Record<string,string>={programacion:'PROGRAMACION',farmacia:'FARMACIA',compras:'COMPRAS',central:'CENTRAL_ESTERILIZACION',especialista1:'ESPECIALISTA',especialista2:'ESPECIALISTA',especialista3:'ESPECIALISTA'};
const demoSlugs=['programacion','enfermeria','farmacia','compras','central','especialista1','especialista2','especialista3'];
function demoDocument(run:string,slug:string){
 return 'FICT-'+run+'-'+String(9100+demoSlugs.indexOf(slug)).padStart(4,'0');
}
export async function demoDocumentStatus(req:Request,{sql,s,json,decode,encode,audit}:any){
 if(s.role!=='SUPERADMIN')return json({error:'Solo Superadmin puede verificar el simulacro.'},403);
 const repair=req.method==='POST';
 const [marker]=await sql.unsafe('select payload from qx_system_config where param=$1',[demoMarker]);
 const summary=marker?.payload;
 if(!summary||!/^ensayo[a-f0-9]{6}$/.test(String(summary.run)))return json({exists:false});
 const run=String(summary.run);
 const data=await sql.begin(async(tx:any)=>{
  const users=await tx.unsafe('select user_id,username,payload from qx_users where username=any($1::text[]) order by username'+(repair?' for update':''),[demoSlugs.map(x=>run+'.'+x)]);
  let verified=0,updated=0,invalid=0;
  for(const {user_id,username,payload} of users){
   const slug=username.slice(run.length+1);
   if(!(Object.hasOwn(demoRoleBySlug,slug)&&demoRoleBySlug[slug]===payload.ROL)&&!demoNursingAccount(username,payload.ROL))continue;
   if(payload['PRIMER INGRESO PENDIENTE']&&repair){invalid++;continue;}
   let doc='';
   try{if(payload['DOCUMENTO PERFIL CIFRADO'])doc=decode(user_id,payload['DOCUMENTO PERFIL CIFRADO']);}catch{invalid++;continue;}
   if(doc&&!/^FICT-/i.test(doc)){invalid++;continue;}
   if(/\d{4}$/.test(doc)){verified++;continue;}
   if(!repair){invalid++;continue;}
   const value={...payload,'DOCUMENTO PERFIL CIFRADO':encode(user_id,demoDocument(run,slug)),'TIPO DOCUMENTO PERFIL':'OT'};
   await tx.unsafe('update qx_users set payload=$2::jsonb,updated_at=now() where user_id=$1',[user_id,JSON.stringify(value)]);
   updated++;verified++;
  }
  return {verified,updated,invalid};
 });
 if(repair&&data.updated)await audit(s,'COMPLETAR DOCUMENTOS FICTICIOS','SIMULACRO','',String(data.updated)+' perfiles');
 const day=typeof summary.published==='string'?summary.published:'';
 const cases=day?await sql.unsafe("select q.case_id,exists(select 1 from case_attachments a where a.case_id=q.case_id and a.upload_context in ('PATIENT_NEW','PATIENT_UPDATE')) as attached from qx_cases q where q.surgery_date=$1 and q.payload->>'DOCUMENTO' like $2",[day,'FICT-'+run+'-%']):[];
 const published=day?await sql.unsafe('select snapshot from qx_program_publication where day=$1 order by revision desc limit 1',[day]):[];
 const ids=new Set(cases.map((r:any)=>r.case_id));
 return json({exists:true,day,status:summary.state,agenda:cases.length,published:(published[0]?.snapshot?.rows||[]).filter((r:any)=>ids.has(r.id)).length,attachments:cases.filter((r:any)=>r.attached).length,...data});
}
const pin=()=>randomBytes(8).toString('hex');
// Deliberately use a verified 1-pixel fixture rather than a person's signature.
const sig='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR2sAAAAASUVORK5CYII=';
export async function seedQxDemo(req:Request,{sql,s,json,call}:any){
 if(s.role!=='SUPERADMIN')return json({error:'Solo Superadmin puede cargar el simulacro.'},403);
 const auth=String(req.headers.get('cookie')||''),origin=new URL(req.url).origin;
 const cookies=new Map<string,string>([['admin',auth]]);
 const access:Array<{role:string,user:string,pin:string}>=[];
 const tomorrow=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota'}).format(new Date());
 const date=(n:number)=>new Date(Date.parse(tomorrow+'T12:00:00Z')+n*86400000).toISOString().slice(0,10);
 const prefix='ensayo'+randomBytes(3).toString('hex');
 let phase='Verificar fechas',reserved=false;
 async function api(actor:string,path:string,payload?:any,needStatus=200){
  const result:Response=await call(new Request(origin+path,{
   headers:{'content-type':'application/json',origin,cookie:cookies.get(actor)||''},
   ...(payload!==undefined?{method:'POST',body:JSON.stringify(payload)}:{})
  }));
  const body=await result.json();
  if(result.status!==needStatus||typeof body.error==='string')throw Error('Paso rechazado por la app ('+result.status+').');
  const cookie=result.headers.get('set-cookie')?.split(';')[0];if(cookie)cookies.set(actor,cookie);
  return body;
 }
 async function login(actor:string,user:string,secret:string){
  const r=await api(actor,'/api/login',{user,pin:secret});
  if(!r.ok||r.requiresOtp||!cookies.get(actor))throw Error('No se pudo iniciar sesión con un perfil ficticio.');
  return r;
 }
 const stored=async()=>{const [row]=await sql.unsafe('select payload from qx_system_config where param=$1',[demoMarker]);return row?.payload;};
 if(await stored())return json({error:'Ya hay un simulacro de malla registrado. No se duplicaron los datos.',summary:await stored()},409);
 try{
  const excluded=await sql.unsafe(`select distinct surgery_date as day from qx_cases where surgery_date between $1 and $2
   union select day from qx_program_publication where day between $1 and $2
   union select day from qx_program_slot where day between $1 and $2
   union select day from qx_specialist_offer where day between $1 and $2`,[date(3),date(35)]);
  const days=Array.from({length:29},(_,i)=>date(3+i)).filter(day=>!excluded.some((x:any)=>x.day===day));
  if(days.length<4)return json({error:'No hay cuatro fechas libres para no tocar el programa existente.'},409);
  const calendar=await api('admin','/api/specialists/availability?month='+days[0].slice(0,7));
  const rooms=(calendar.rooms||[]).slice(0,3) as string[];
  if(rooms.length<2)return json({error:'Habilita al menos dos quirófanos en la sede principal para el simulacro.'},409);
  const [published,cancel,test1,test2]=days;
  const initial={state:'EN_CURSO',run:prefix,rooms,published,cancel,pendingDates:[test1,test2]};
  const rows=await sql.unsafe('insert into qx_system_config(param,payload) values($1,$2::jsonb) on conflict do nothing returning param',[demoMarker,JSON.stringify(initial)]);
  if(!rows.length)return json({error:'Ya hay una carga en curso.'},409);
  reserved=true;
  phase='Crear cuentas de prueba';
  const nurseRole='ENFERMERIA_'+prefix.toUpperCase();
  await api('admin','/api/roles',{id:nurseRole,nombre:'Enfermería · Simulacro',permisos:['OPERACION_VER','OPERACION_FLUJO','OPERACION_GESTIONAR','PASP_LLAMADAS_REGISTRAR','CUIDADOS_POSTOP']});
  const names=['Laura Méndez · Ficticia','Daniel Torres · Ficticio','Sara Ríos · Ficticia'],specialties=['CIRUGÍA GENERAL','UROLOGÍA','GINECOLOGÍA'];
  const defs=[
   ['programacion','PROGRAMACION','Programación ficticia','Programación'],
   ['enfermeria',nurseRole,'Enfermería ficticia','Enfermero profesional'],
   ['farmacia','FARMACIA','Farmacia ficticia','Farmacéutico'],
   ['compras','COMPRAS','Compras ficticias','Compras'],
   ['central','CENTRAL_ESTERILIZACION','Central ficticia','Central de Esterilización'],
   ...rooms.map((_,i)=>['especialista'+(i+1),'ESPECIALISTA',names[i],specialties[i]])
  ];
  for(const [slug,role,name,job] of defs){
   const user=prefix+'.'+slug,temporary=pin(),secret=role==='ESPECIALISTA'?pin():temporary;
   await api('admin','/api/users',{usuario:user,rol:role,nombre:name,cargo:job,pin:temporary,sites:['principal'],documentType:'OT',document:demoDocument(prefix,slug)});
   access.push({role:slug,user,pin:role==='ESPECIALISTA'?temporary:secret});
   if(role==='ESPECIALISTA'){
    await login(slug,user,temporary);
    await api(slug,'/api/change-pin',{currentPin:temporary,newPin:secret});
    access[access.length-1].pin=secret;await login(slug,user,secret);
   }else if(slug==='programacion')await login(slug,user,secret);
  }
  phase='Abrir cupos y construir malla';
  const open=(day:string,room:string,start:string,end:string)=>api('programacion','/api/specialists/offers',{date:day,room,start,end},201);
  const ask=(actor:string,day:string,start:string,end:string)=>api(actor,'/api/specialists/requests',{date:day,start,end},201);
  const accept=(id:string,room:string)=>api('programacion','/api/specialists/decision',{id,action:'approve',room});
  for(let i=0;i<rooms.length;i++){
   const start=['08:00','08:15','08:30'][i],end=['11:00','11:15','11:30'][i];
   await open(published,rooms[i],start,end);const bid=await ask('especialista'+(i+1),published,start,end);
   await accept(bid.id,rooms[i]);
  }
  await open(cancel,rooms[0],'08:00','11:00');
  const cancelled=await ask('especialista1',cancel,'08:00','11:00');
  await accept(cancelled.id,rooms[0]);
  await api('especialista1','/api/specialists/cancel-request',{id:cancelled.id,reason:'Simulacro: franja sin pacientes para practicar aprobación de cancelación.'},201);
  const pendingIds:string[]=[];
  for(let i=0;i<rooms.length;i++){
   const start=['13:00','13:30','14:00'][i],end=['14:30','15:00','15:30'][i];
   for(const day of [test1,test2])await open(day,rooms[i],start,end);
   const bid=await api('especialista'+(i+1),'/api/specialists/requests',{dates:[test1,test2],start,end},201);
   if(bid.created!==2)throw Error('No se creó el lote por fecha.');
   pendingIds.push(...bid.requests.map((r:any)=>r.id));
  }
  phase='Programar pacientes y publicar agenda ficticia';
  const ids:string[]=[];
  const demoData=(index:number,pending=false)=>{
   const persona=demoPatients[index],document='FICT-'+prefix+'-'+(pending?'P'+(index-6):index+1);
   return {documento:document,paciente:persona.name+' · FICTICIO',edad:String(persona.age),sexo:persona.sex,
    telefono:'00000000'+String(index+1).padStart(2,'0'),procedimiento:persona.procedure,cups:String(123451+index),
    especialidad:persona.specialty,tipoAtencion:'AMBULATORIO',cama:'AMB',asegurador:'Aseguradora ficticia',
    tiempoQx:'35',observaciones:'Registro ficticio de prueba. No corresponde a una persona ni a una indicación clínica.'};
  };
  for(let i=0;i<rooms.length;i++)for(let j=0;j<2;j++){
   const n=i*2+j+1,hour=j===0?'09:00':'10:00';
   const r=await api('programacion','/api/patient',{...demoData(n-1),fecha:published,hora:hour,qno:rooms[i]});
   if(String(r.case?.especialista||'').toUpperCase()!==names[i].toUpperCase())throw Error('El caso no coincidió con su especialista de malla.');
   ids.push(r.case.id);
  }
  for(let i=0;i<2;i++)await api('programacion','/api/patient',{...demoData(6+i,true),pending:true},201);
  const agenda=await api('programacion','/api/board?date='+published);
  if(agenda.rows.length!==ids.length||agenda.rows.some((r:any)=>!ids.includes(r.id)))throw Error('La fecha contiene casos ajenos; no se publicó.');
  await api('programacion','/api/programming/publication',{date:published,expectedRevision:0},201);
  phase='Adjuntar soportes ficticios';
  for(const id of ids.filter((_,i)=>i%2===0))for(const asset of demoAttachments){
   const form=new FormData();form.set('caseId',id);form.set('context','PATIENT_NEW');
   form.set('file',new File([Buffer.from(asset.data,'base64')],asset.name,{type:asset.mime}));
   const opened:Response=await call(new Request(origin+'/api/attachment',{method:'POST',headers:{origin,cookie:cookies.get('programacion')||''},body:form}));
   if(!opened.ok)throw Error('No se guardó el soporte ficticio.');
  }
  phase='Verificar solicitudes pendientes y logística';
  await api('programacion','/api/logistics-signature',{name:'Programación ficticia',document:'FICT-'+prefix,job:'Simulación',png:sig});
  const materials=await api('programacion','/api/programming/materials',{id:ids[0],expectedVersion:0,items:[
   {type:'Material',description:'Material ficticio',quantity:1,unit:'unidad',destination:'Farmacia'},
   {type:'Insumo',description:'Insumo ficticio',quantity:2,unit:'unidad',destination:'Farmacia'},
   {type:'Medicamento',description:'Medicamento ficticio sin indicación clínica',quantity:1,unit:'unidad',destination:'Farmacia'},
   {type:'Insumo',description:'Compra ficticia',quantity:1,unit:'unidad',destination:'Compras'},
   {type:'Instrumental',description:'Caja ficticia',quantity:1,unit:'unidad',destination:'Central de Esterilización'}
  ]});
  await api('programacion','/api/pharmacy/send',{id:ids[0],version:materials.version});
  const central=await api('programacion','/api/pharmacy/batch?category=CENTRAL&day='+published);
  if(central.cases.length!==1||!central.cases.some((x:any)=>x.id===ids[0]||x.caseId===ids[0]))throw Error('No se enviaron registros ajenos a Central.');
  await api('programacion','/api/pharmacy/batch',{category:'CENTRAL',day:published,token:central.token});
  const months=[...new Set([test1,test2,cancel].map(d=>d.slice(0,7)))];
  const records=(await Promise.all(months.map(m=>api('programacion','/api/specialists/availability?month='+m)))).flatMap(a=>a.requests);
  if(pendingIds.some(id=>!records.some((r:any)=>r.id===id&&r.status==='PENDIENTE'))||!records.some((r:any)=>r.id===cancelled.id&&r.cancelStatus==='PENDIENTE'))throw Error('No coinciden las solicitudes para aprobación.');
  const summary={...initial,state:'COMPLETO',patients:ids.length,waiting:2,specialists:rooms.length,pending:pendingIds.length};
  await sql.unsafe('update qx_system_config set payload=$2::jsonb,updated_at=now() where param=$1',[demoMarker,JSON.stringify(summary)]);
  return json({summary,access},201);
 }catch(error){
  if(reserved)await sql.unsafe('update qx_system_config set payload=$2::jsonb,updated_at=now() where param=$1',[demoMarker,JSON.stringify({state:'PARCIAL',phase,run:prefix})]);
  return json({error:'No se completó: '+phase+'. '+(error instanceof Error?error.message:'Revisa la configuración.'),access},400);
 }
}
