(()=>{
'use strict';
const apiPath='/api/patient-safety/', q=id=>document.getElementById(id),host=()=>q('qxPatientSafety');
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const btn=(name,fn)=>{const b=el('button',name);b.className='btn';b.type='button';b.onclick=fn;return b;};
const label=(name,input)=>{const l=el('label');input.setAttribute('aria-label',name);l.append(el('span',name),input);return l;};
const types={description:'textarea',immediate:'textarea',clinicalNotice:'textarea',coordinationNotice:'textarea',occurred:'datetime-local'};
const labels={occurred:'Fecha y hora del suceso o detección (Colombia)',service:'Servicio',description:'Descripción objetiva y cronológica',immediate:'Atención y contención inmediata',clinicalNotice:'Profesional avisado: cargo, fecha/hora y respuesta',coordinationNotice:'Coordinación avisada: fecha/hora y respuesta',risk:'Riesgo activo',urgent:'Atención o traslado urgente (si aplica)',evidence:'Referencia de evidencia preservada, sin adjuntos'};
const classificationLabels={kind:'Tipo de evento',typeOther:'Especifica el tipo',category:'Categoría',categoryOther:'Especifica la categoría',harm:'Daño observado o sospechado'};
const identification={patientState:'Identificación del paciente',patientName:'Nombre completo del paciente',patientDocumentType:'Tipo de documento',patientDocument:'Número de documento',patientReason:'Motivo por el que falta identificarlo'};
const identifiers=['patientName','patientDocumentType','patientDocument'];
const analysisLabels={facts:'Hechos verificados',hypothesis:'Hipótesis (separadas de los hechos)',confirmedType:'Tipo definitivo',confirmedHarm:'Daño definitivo',preventability:'Evitable',actions:'Acciones de mejora',owner:'Responsable del plan',due:'Fecha límite'};
const closureLabels={evidence:'Evidencia de ejecución',verification:'Verificación de efectividad'};
const grid=(...items)=>{const g=Object.assign(el('div'),{className:'qxoc-grid'});g.append(...items);return g;};
function field(type,choices){
 if(choices){const e=el('select');for(const t of ['',...choices])e.append(Object.assign(el('option',t||'Selecciona'),{value:t}));return e;}
 return type==='textarea'?el('textarea'):Object.assign(el('input'),{type:type||'text'});
}
const values=fields=>Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,v.value]));
const stamp=x=>new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x));
const yn=['Sí','No','Indeterminado'];
let epoch=0,reportDialog=null;
async function enter(api,mode='report'){
 const root=mode==='manage'?q('qxSafetyManagement'):host();if(!root)return;
 const turn=++epoch;root.classList.add('qxoc-surface');
 const box=el('section');box.className='card qxoc-panel';
 const live=el('p','Cargando…'),nav=el('div'),view=el('div');
 live.setAttribute('role','status');nav.className='qxoc-actions';
 box.append(live,nav,view);root.replaceChildren(box);
 const current=()=>turn===epoch&&box.isConnected;
 const call=(p,data)=>api(apiPath+p,data===undefined?{}:{method:'POST',body:JSON.stringify(data)});
 let meta,seq=0,activeFilter='open';
 const safe=async(fn,keep=current)=>{try{if(keep())live.textContent='';await fn();}catch(e){if(keep()){if(globalThis.appAlert)globalThis.appAlert(e,'error');else{live.setAttribute('role','alert');live.textContent=e.message||'No se completó la solicitud.';}}}};
 const open=fn=>{const n=++seq;view.replaceChildren();const active=()=>current()&&seq===n;return safe(()=>fn(active),active);};
 const submit=(form,text,fn,active)=>{
  const b=el('button',text);b.className='btn primary';b.type='submit';form.append(b);window.qxEditIcon?.(b,'save',text);
  form.onsubmit=e=>{e.preventDefault();if(b.disabled)return;b.disabled=true;void safe(fn,active).finally(()=>b.disabled=false);};
 };
 function create(){
  if(reportDialog?.open)return;
  const d=el('dialog');reportDialog=d;d.className='qxoc-dialog qxoc-surface qx-safety-report';d.setAttribute('aria-labelledby','qxSafetyReportHeading');
  const title=el('h2','Notificar un evento de seguridad');title.id='qxSafetyReportHeading';
  const top=el('div');top.className='qxoc-dialog-head';const close=btn('Cerrar',()=>d.close());close.classList.add('soft');
  window.qxEditIcon?.(close,'clear','Cerrar reporte');top.append(title,close);
  d.addEventListener('close',()=>{d.remove();if(reportDialog===d)reportDialog=null;});
  document.body.append(d);
  const active=()=>current()&&reportDialog===d&&d.open;
  const form=el('form'),fields={},key=crypto.randomUUID();
  const error=el('p');error.setAttribute('role','alert');form.append(error);
  const author=field('text');author.readOnly=true;author.value=meta.reporter||'';form.append(label('Persona que realiza el reporte',author));
  const sections={
   'Identificación para seguimiento':Object.keys(identification),
   'Datos del suceso':['occurred','service','risk'],
   'Qué pasó y cómo se actuó':['description','immediate','clinicalNotice','coordinationNotice','urgent','evidence']
  };
  const boxes={};for(const [title,keys] of Object.entries(sections)){const b=el('fieldset');b.className='qxoc-form-list';b.append(el('legend',title));form.append(b);for(const k of keys)boxes[k]=b;}

  const choices={risk:yn,patientState:meta.patientStates,patientDocumentType:meta.patientTypes};
  for(const [k,title] of Object.entries({...identification,...labels})){
   const e=field(types[k],choices[k]);
   if(!choices[k]&&k!=='occurred')e.maxLength=k==='patientName'||k==='service'?160:k==='patientDocument'?40:k==='patientReason'?300:k==='description'?2500:k==='immediate'?1200:600;
   e.required=['patientState','occurred','service','description','risk'].includes(k);
   fields[k]=e;const item=label(title,e);item.dataset.safetyField=k;boxes[k].append(item);
  }
  const toggle=()=>{
   for(const k of [...identifiers,'patientReason']){
    const f=fields[k],visible=fields.patientState.value===(k==='patientReason'?'Por confirmar':'Identificado');
    f.parentElement.hidden=!visible;f.disabled=!visible;f.required=visible;
    if(!visible)f.value='';
   }
  };
  fields.patientState.onchange=toggle;toggle();
  const send=el('button','Enviar reporte');send.type='submit';send.className='btn primary';form.append(send);
  form.onsubmit=async(e)=>{
   e.preventDefault();if(!active()||send.disabled)return;send.disabled=true;error.textContent='';
   try{const r=await call('reports',{...values(fields),requestKey:key});if(active()){d.close();view.replaceChildren(el('h3','Reporte recibido'),el('p','Folio: '+r.id),btn('Hacer otro reporte',create));}}
   catch(e){if(active()){if(globalThis.appAlert)globalThis.appAlert(e,'error');else error.textContent=e.message||'No se pudo enviar el reporte.';}}
   finally{send.disabled=false;}
  };
  d.append(top,el('p','Atiende primero y avisa por la ruta institucional. El reporte no reemplaza la historia clínica ni es un canal de urgencias. Evita datos personales innecesarios.'),form);d.showModal();
 }
 async function rows(active,mine=true,page=0){
  const r=await call('reports?'+new URLSearchParams({page:String(page),scope:mine?'mine':'team',filter:mine?'all':activeFilter}));
  if(!active())return;
  view.append(el('h3',mine?'Mis reportes':'Bandeja de casos'));
  if(!mine){
   const tabs=el('div');tabs.className='qxoc-actions';
   for(const [key,title] of [['open','Abiertos'],['closed','Cerrados'],['all','Todos']]){
    const tab=btn(title,()=>{activeFilter=key;return open(a=>rows(a,false));});
    tab.setAttribute('aria-pressed',String(key===activeFilter));tab.className=key===activeFilter?'btn primary':'btn soft';tabs.append(tab);
   }
   view.append(tabs);
  }
  if(!r.rows.length)view.append(el('p','No hay reportes.'));
  for(const t of r.rows){
   const row=el('div');row.className='qxoc-module-section qx-safety-row';
   row.append(el('p',stamp(t.created)+' · '+t.kind+' · '+t.category+' · '+t.status),btn('Abrir reporte',()=>open(a=>detail(t.id,a,mine))));
   view.append(row);
  }
  const navigate=(title,icon,destination)=>{
   const control=btn(title,()=>open(a=>rows(a,mine,destination)));
   window.qxEditIcon?.(control,icon,title);view.append(control);
  };
  if(page)navigate('Anterior','prev',page-1);
  if(r.next!==null)navigate('Siguiente','next',r.next);
 }
 function listDetails(data,dictionary){
  const l=el('dl');for(const [k,title] of Object.entries(dictionary)){if(data[k])l.append(el('dt',title),el('dd',data[k]));}return l;
 }
 async function detail(id,active,mine){
  const r=await call('reports?'+new URLSearchParams({id,scope:mine?'mine':'team'}));
  if(!active())return;
  const t=r.record;
  const d={...t.detail,service:t.detail.service||t.detail.area||t.detail.process,patientState:t.detail.patientState||'No registrada en el reporte original'};
  view.append(btn('Volver a reportes',()=>open(a=>rows(a,mine))),el('h3','Reporte de seguridad del paciente'),el('p','Folio: '+t.id),el('p',stamp(t.created)+' · '+t.status),listDetails(d,{reporter:'Persona que realiza el reporte',...identification,...labels}));
  if(t.kind!=='Pendiente de clasificación')view.append(el('h3',t.detail.classification?'Clasificación de Seguridad del Paciente':'Clasificación del registro anterior'),listDetails({...t.detail,kind:t.kind,category:t.category},classificationLabels));
  else view.append(el('p','Pendiente de clasificación por Seguridad del Paciente.'));
  if(meta.manage&&!mine&&t.status!=='Cerrado'){
   const form=el('form'),fields={};form.append(el('h3','Clasificar evento'));
   for(const [k,title] of Object.entries(classificationLabels)){
    const input=field('text',{kind:meta.types,category:meta.categories,harm:meta.harms}[k]);
    input.value=({kind:t.kind,category:t.category}[k]??t.detail[k])||'';fields[k]=input;form.append(label(title,input));
   }
   const toggle=()=>{for(const [k,parent] of [['typeOther','kind'],['categoryOther','category']]){
    const b=fields[k];b.required=fields[parent].value==='Otro';b.parentElement.hidden=!b.required;
   }};
   fields.kind.onchange=fields.category.onchange=toggle;toggle();
   fields.kind.required=fields.category.required=fields.harm.required=true;
   submit(form,'Guardar clasificación',async()=>{await call('classify',{id,revision:t.revision,...values(fields)});if(active())await open(a=>detail(id,a,mine));},active);
   view.append(form);
  }
  if(meta.manage&&!mine&&t.status!=='Cerrado'&&(!t.detail.patientState||t.detail.patientState==='Por confirmar')){
   const f=el('form'),controls={};f.append(el('h3','Completar identificación del paciente'));
   for(const k of identifiers){const input=field('text',k==='patientDocumentType'?meta.patientTypes:undefined);input.required=true;if(input.tagName==='INPUT')input.maxLength=k==='patientName'?160:40;controls[k]=input;f.append(label(identification[k],input));}
   submit(f,'Guardar identificación',async()=>{await call('identity',{id,revision:t.revision,...values(controls)});if(active())await open(a=>detail(id,a,mine));},active);view.append(f);
  }
  if(meta.manage&&t.history?.length){
   view.append(el('h3','Bitácora de gestión'));
   for(const h of t.history){
    const d=el('div');d.className='qxoc-module-section';d.append(el('strong',stamp(h.at)+' · '+h.actor+' · '+h.from+' → '+h.to),el('p',h.note));
    if(h.classification)d.append(listDetails(h.classification,classificationLabels));
    if(h.analysis)d.append(listDetails(h.analysis,analysisLabels));
    if(h.closure)d.append(listDetails(h.closure,closureLabels));
    view.append(d);
   }
  }
  if(!r.next.length||mine)return;
  const form=el('form'),next=field('',r.next),note=field('textarea'),extra=grid();
  note.required=next.required=true;note.maxLength=1300;
  form.append(el('h3','Gestión y seguimiento'),grid(label('Próximo estado',next),label('Justificación y gestión realizada',note)),extra);
  let more={},key='';
  next.onchange=()=>{
   extra.replaceChildren();more={};key=next.value==='Cerrado'?'closure':next.value==='En plan de mejora'&&t.status==='En análisis'?'analysis':'';
   if(!key)return;
   for(const [k,title] of Object.entries(key==='closure'?closureLabels:analysisLabels)){
    if(key==='analysis'&&t.detail.classification&&['confirmedType','confirmedHarm'].includes(k))continue;
    const e=field(k==='due'?'date':'textarea',{confirmedType:meta.types,confirmedHarm:meta.harms,preventability:yn}[k]);
    e.required=k!=='hypothesis';more[k]=e;extra.append(label(title,e));
   }
  };
  submit(form,'Guardar gestión',async()=>{
   await call('status',{id,status:next.value,note:note.value,revision:t.revision,...(key?{[key]:values(more)}:{})});
   if(active())await open(a=>detail(id,a,mine));
  },active);
  view.append(form);
 }
 await safe(async()=>{
  meta=await call('meta');if(!current())return;
  if(mode==='manage'){
   if(!meta.manage)throw Error('Tu perfil no puede gestionar los reportes.');
   await open(a=>rows(a,false));return;
  }
  const row=btn('Nuevo reporte',create);row.className='qxoc-nav-row';
  row.setAttribute('aria-label','Nuevo reporte');
  const content=el('span');content.append(el('strong','Nuevo reporte'),el('small','Registra un indicio, incidente o posible evento adverso.'));
  const arrow=el('span','›');arrow.setAttribute('aria-hidden','true');row.replaceChildren(content,arrow);const mine=btn('Mis reportes',()=>open(a=>rows(a,true)));
  mine.className='qxoc-nav-row';
  const info=el('span');info.append(el('strong','Mis reportes'),el('small','Consulta los reportes enviados y su estado.'));
  mine.replaceChildren(info,arrow.cloneNode(true));
  const menu=el('div');menu.className='qxoc-list';menu.append(row,mine);view.append(menu);
 });
}
window.QxPatientSafety={enter,manage:api=>enter(api,'manage'),reset(){epoch++;if(reportDialog?.open)reportDialog.close();host()?.replaceChildren();q('qxSafetyManagement')?.replaceChildren();q('qxSafetyCaseIndicators')?.replaceChildren();q('qxProphylaxisIndicators')?.replaceChildren();q('qxSafetyDownloads')?.replaceChildren();}};
})();
