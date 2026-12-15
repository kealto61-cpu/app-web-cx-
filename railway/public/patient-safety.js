(()=>{
'use strict';
const apiPath='/api/patient-safety/', q=id=>document.getElementById(id),host=()=>q('qxPatientSafety');
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const btn=(name,fn)=>{const b=el('button',name);b.className='btn';b.type='button';b.onclick=fn;return b;};
const label=(name,input)=>{const l=el('label');input.setAttribute('aria-label',name);l.append(el('span',name),input);return l;};
const types={description:'textarea',immediate:'textarea',clinicalNotice:'textarea',coordinationNotice:'textarea',occurred:'datetime-local'};
const labels={occurred:'Fecha y hora del suceso o detección (Colombia)',area:'Área',process:'Proceso',episode:'Identificador interno del episodio (si aplica)',source:'Fuente del reporte',kind:'Tipo inicial (provisional)',harm:'Daño observado o sospechado',category:'Categoría',description:'Descripción objetiva y cronológica',immediate:'Atención y contención inmediata',clinicalNotice:'Profesional avisado: cargo, fecha/hora y respuesta',coordinationNotice:'Coordinación avisada: fecha/hora y respuesta',risk:'Riesgo activo',urgent:'Atención o traslado urgente (si aplica)',evidence:'Referencia de evidencia preservada, sin adjuntos',typeOther:'Otro tipo',categoryOther:'Otra categoría'};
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
 let meta,seq=0;
 const safe=async(fn,keep=current)=>{try{if(keep())live.textContent='';await fn();}catch(e){if(keep()){live.setAttribute('role','alert');live.textContent=e.message||'No se completó la solicitud.';}}};
 const open=fn=>{const n=++seq;view.replaceChildren();const active=()=>current()&&seq===n;return safe(()=>fn(active),active);};
 const submit=(form,text,fn,active)=>{
  const b=el('button',text);b.className='btn primary';b.type='submit';form.append(b);
  form.onsubmit=e=>{e.preventDefault();if(b.disabled)return;b.disabled=true;void safe(fn,active).finally(()=>b.disabled=false);};
 };
 function create(){
  if(reportDialog?.open)return;
  const d=el('dialog');reportDialog=d;d.className='qxoc-dialog qxoc-surface';d.setAttribute('aria-labelledby','qxSafetyReportHeading');
  const title=el('h2','Notificar un evento de seguridad');title.id='qxSafetyReportHeading';
  const top=el('div');top.className='qxoc-dialog-head';top.append(title,btn('Cerrar',()=>d.close()));
  d.addEventListener('close',()=>{d.remove();if(reportDialog===d)reportDialog=null;});
  document.body.append(d);
  const active=()=>current()&&reportDialog===d&&d.open;
  const form=el('form'),fields={},key=crypto.randomUUID();
  const error=el('p');error.setAttribute('role','alert');form.append(error);
  const sections={
   'Datos del suceso':['occurred','area','process','episode','source'],
   'Clasificación inicial':['kind','typeOther','harm','category','categoryOther','risk'],
   'Qué pasó y cómo se actuó':['description','immediate','clinicalNotice','coordinationNotice','urgent','evidence']
  };
  const boxes={};for(const [title,keys] of Object.entries(sections)){const b=el('fieldset');b.className='qxoc-form-list';b.append(el('legend',title));form.append(b);for(const k of keys)boxes[k]=b;}

  const choices={kind:meta.types,category:meta.categories,harm:meta.harms,risk:yn};
  for(const [k,title] of Object.entries(labels)){
   const e=field(types[k],choices[k]);
   if(!choices[k]&&k!=='occurred')e.maxLength=k==='description'?2500:k==='immediate'?1200:600;
   e.required=['occurred','area','process','source','kind','harm','category','description','risk'].includes(k);
   fields[k]=e;boxes[k].append(label(title,e));
  }
  const toggle=()=>{for(const [k,selector] of [['typeOther','kind'],['categoryOther','category']]){
   const on=fields[selector].value==='Otro';fields[k].parentElement.hidden=!on;fields[k].required=on;
  }};
  fields.kind.onchange=fields.category.onchange=toggle;toggle();
  const send=el('button','Enviar reporte');send.type='submit';send.className='btn primary';form.append(send);
  form.onsubmit=async(e)=>{
   e.preventDefault();if(!active()||send.disabled)return;send.disabled=true;error.textContent='';
   try{const r=await call('reports',{...values(fields),requestKey:key});if(active()){d.close();view.replaceChildren(el('h3','Reporte recibido'),el('p','Folio: '+r.id),btn('Hacer otro reporte',create));}}
   catch(e){if(active())error.textContent=e.message||'No se pudo enviar el reporte.';}
   finally{send.disabled=false;}
  };
  d.append(top,el('p','Atiende primero y avisa por la ruta institucional. El reporte no reemplaza la historia clínica ni es un canal de urgencias. Evita datos personales innecesarios.'),form);d.showModal();
 }
 async function rows(active,mine=true,page=0){
  const r=await call('reports?'+new URLSearchParams({page:String(page),scope:mine?'mine':'team'}));
  if(!active())return;
  view.append(el('h3',mine?'Mis reportes':'Gestión de reportes'));
  if(!r.rows.length)view.append(el('p','No hay reportes.'));
  for(const t of r.rows){
   const row=el('div');row.className='qxoc-module-section';
   row.append(el('p',stamp(t.created)+' · '+t.kind+' · '+t.category+' · '+t.status),btn('Abrir reporte',()=>open(a=>detail(t.id,a,mine))));
   view.append(row);
  }
  if(page)view.append(btn('Anterior',()=>open(a=>rows(a,mine,page-1))));
  if(r.next!==null)view.append(btn('Siguiente',()=>open(a=>rows(a,mine,r.next))));
 }
 function listDetails(data,dictionary){
  const l=el('dl');for(const [k,title] of Object.entries(dictionary)){if(data[k])l.append(el('dt',title),el('dd',data[k]));}return l;
 }
 async function detail(id,active,mine){
  const r=await call('reports?'+new URLSearchParams({id,scope:mine?'mine':'team'}));
  if(!active())return;
  const t=r.record;view.append(btn('Volver a reportes',()=>open(a=>rows(a,mine))),el('h3','Reporte de seguridad del paciente'),el('p','Folio: '+t.id),el('p',stamp(t.created)+' · '+t.status),listDetails({...t.detail,kind:t.kind,category:t.category},labels));
  if(meta.manage&&t.history?.length){
   view.append(el('h3','Bitácora de gestión'));
   for(const h of t.history){
    const d=el('div');d.className='qxoc-module-section';d.append(el('strong',stamp(h.at)+' · '+h.actor+' · '+h.from+' → '+h.to),el('p',h.note));
    if(h.analysis)d.append(listDetails(h.analysis,analysisLabels));
    if(h.closure)d.append(listDetails(h.closure,closureLabels));
    view.append(d);
   }
  }
  if(!r.next.length||mine)return;
  const form=el('form'),next=field('',r.next),note=field('textarea'),extra=grid();
  note.required=next.required=true;note.maxLength=1300;
  form.append(grid(label('Próximo estado',next),label('Justificación y gestión realizada',note)),extra);
  let more={},key='';
  next.onchange=()=>{
   extra.replaceChildren();more={};key=next.value==='Cerrado'?'closure':next.value==='En plan de mejora'&&t.status==='En análisis'?'analysis':'';
   if(!key)return;
   for(const [k,title] of Object.entries(key==='closure'?closureLabels:analysisLabels)){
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
  const arrow=el('span','›');arrow.setAttribute('aria-hidden','true');row.replaceChildren(content,arrow);view.append(row);
 });
}
window.QxPatientSafety={enter,manage:api=>enter(api,'manage'),reset(){epoch++;if(reportDialog?.open)reportDialog.close();host()?.replaceChildren();q('qxSafetyManagement')?.replaceChildren();q('qxSafetyIndicators')?.replaceChildren();q('qxSafetyDownloads')?.replaceChildren();}};
})();
