/** Narrow hooks into the legacy HTML. Keep approved print fields and order-reader IDs stable. */
export function programmingIntakePage(source:string){
 let page=source;
 function unique(old:string,next:string){
  const at=page.indexOf(old);
  if(at<0||page.indexOf(old,at+old.length)>=0)throw new Error('Ancla del ingreso quirúrgico no coincide.');
  page=page.slice(0,at)+next+page.slice(at+old.length);
 }
 unique('function openPatient(){','function openPatient(){window.QxCups?.intakeStart();');
 unique('function editPatient(id){','function editPatient(id){window.QxCups?.forEdit();');
 const validate="  if(payload.instrumental.trim()&&!payload.casaComercial.trim())";
 unique(validate,`  const pendingIntake=!editingId&&Boolean(window.QxCups?.intakeActive());
  if(pendingIntake){
   if(!payload.documento.trim()||!payload.paciente.trim()||!payload.procedimiento.trim()||!window.QxCups.validCode(payload.cups)){
    appAlert('Completa documento, paciente, CUPS de seis caracteres y procedimiento.','error');return;
   }
   payload.pending=true;
   for(const key of ['fecha','hora','qno','horaIngreso'])delete payload[key];
  }
`+validate);
 const redirect='    const visibleDate=state.boardDate';
 unique(redirect,`    if(saved.pending||saved.case?.estado==='PENDIENTE PROGRAMACIÓN'){
     state.editPatientId=null;closeModal('patientModal');
     window.QxProgrammingWorkspace?.showPending();
     appAlert('Paciente guardado en Pendientes. Desde allí puedes programarlo.','success');
     return;
    }
`+redirect);
 const scripts='<script src="/operational-search.js"></script><link rel="stylesheet" href="/cups-catalog.css"><script src="/cups-catalog.js"></script>';
 return page.replace(/<\/body>\s*<\/html>\s*$/i,scripts+'</body></html>');
}
