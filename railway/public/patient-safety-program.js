(()=>{
'use strict';
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const card=title=>{const e=el('section');e.className='qxoc-module-section';e.append(el('h3',title));return e;};
const button=(title,fn)=>{const b=el('button',title);b.className='btn';b.type='button';b.onclick=fn;return b;};
const sections={PROTOCOLO:'Programa y guías',FORMATO:'Formatos y anexos',CONTINGENCIA:'Contingencia',OTRO:'Planes, matrices e indicadores'};
const expected=[
 'Programa institucional de Seguridad del Paciente',
 'Instrumentos operativos de Seguridad del Paciente',
 'Plan de trabajo e indicadores 2027',
 'Matriz de metas internacionales y brechas',
 'Identificación y trazabilidad',
 'Comunicación segura, SBAR y resultados críticos',
 'Medicamentos de alto riesgo',
 'Cirugía segura, verificación y conteos',
 'Prevención de caídas',
 'Recuperación, transfusión, egreso y continuidad',
 'Prevención de lesiones y riesgos anestésico-quirúrgicos'
];
const forms=[
 ['Notificación inicial (anexo 1)',[
  'Fecha y hora del suceso o detección, sede y servicio','Paciente: nombre completo, tipo y número de documento (si aplica)','Persona que realiza el reporte','Descripción objetiva y cronológica','Atención y contención inmediata','Avisos a profesional y Coordinación: hora y respuesta','Riesgo activo, urgencia y evidencia preservada']],
 ['Control y seguimiento (anexo 2)',[
  'Folio, fecha de recepción y servicio','Paciente: nombre completo, tipo y número de documento (si aplica)','Clasificación y prioridad de revisión','Estado: recibido, análisis, plan, verificación, cerrado o reabierto','Responsable y fecha límite','Seguimiento, evidencias y decisión']],
 ['Análisis de incidentes y eventos (anexo 3)',[
  'Folio, cronología y hechos verificados','Paciente: nombre completo, tipo y número de documento (si aplica)','Hipótesis y factores contribuyentes','Clasificación final, daño y evitabilidad','Conclusión del análisis y necesidad de plan de mejora']],
 ['Plan de mejora y verificación (anexo 4)',[
  'Folio y hallazgo confirmado','Paciente: nombre completo, tipo y número de documento (si aplica)','Acciones, responsables y plazos','Evidencia de ejecución','Verificación de efectividad y decisión de cierre']]
];
function printBlank(title,fields,site){
 const PDF=window.jspdf?.jsPDF;if(!PDF)throw Error('No se pudo abrir el generador de PDF.');
 const doc=new PDF(), w=doc.internal.pageSize.getWidth(), h=doc.internal.pageSize.getHeight();let y=0;
 const heading=()=>{
  y=12;
  doc.setFont('helvetica','bold');doc.setFontSize(8);doc.setTextColor(window.QxProgramChrome?.brand?.().accent||'#17615E');
  const siteLines=doc.splitTextToSize(site||'Programa institucional',w-32);
  doc.text(siteLines,16,y);y+=siteLines.length*3.3+2;
  doc.setFontSize(12);doc.text(title,16,y);y+=5;
  doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor(75,88,98);
  doc.text('BORRADOR V01 · Material de apoyo, no sustituye el formato institucional aprobado.',16,y);y+=10;
 };
 heading();
 for(const text of fields){
  const lines=doc.splitTextToSize(text,w-32);
  if(y+lines.length*5+23>h-12){doc.addPage();heading();}
  doc.setFont('helvetica','bold');doc.text(lines,16,y);y+=lines.length*5;
  doc.setDrawColor(157,170,185);doc.line(16,y+5,w-16,y+5);doc.line(16,y+13,w-16,y+13);y+=23;
 }
 doc.save('QX360_SP_'+title.match(/anexo (\d+)/)?.[1]+'_Borrador_V01.pdf');
}
function label(title,control){const node=el('label');control.setAttribute('aria-label',title);node.append(el('span',title),control);return node;}
const route=path=>window.QxSites?.requestUrl(path)||path;
const base='/api/documents?program=seguridad';
async function enter(root,api,meta){
 const guide=card('Programa de Seguridad del Paciente');
 guide.append(el('p','Consulta el programa, guías, formatos y demás documentos de la sede. Los documentos en borrador no se muestran al equipo asistencial.'));
 const process=el('ol');['Notificar y contener el riesgo por la ruta institucional','Clasificar y analizar los hechos','Asignar un plan de mejora','Verificar la efectividad y documentar el cierre'].forEach(x=>process.append(el('li',x)));guide.append(process);
 const status=el('p');status.setAttribute('role','status');
 const docs=card('Biblioteca institucional');const table=el('div');docs.append(status,table);root.append(guide,docs);
 let page=0;
 const text=(str)=>{status.textContent=str;};
 async function safe(fn){try{return await fn();}catch(e){text(e.message||'No se completó la solicitud.');}}
 const get=async()=>api(base+'&offset='+page*25);
 async function refresh(){
  const r=await get();if(!root.isConnected)return r;
  table.replaceChildren();text(r.rows.length?'':'Todavía no hay documentos publicados para este perfil en la sede.');
  for(const [k,name] of Object.entries(sections)){
   const rows=r.rows.filter(d=>d.category===k);if(!rows.length)continue;
   const group=card(name),list=el('ul');
   for(const d of rows){
    const li=el('li'),a=el('a',d.title);
    a.href=route('/api/documents/download?'+new URLSearchParams({program:'seguridad',id:d.id}));a.download=d.filename;
    li.append(a,el('small',' · '+[d.code,d.version?'Versión '+d.version:'',d.program_status==='VIGENTE'?'Vigente':'Borrador'].filter(Boolean).join(' · ')));
    if(d.program_status==='BORRADOR'&&r.canPublish){
     const publish=button('Marcar vigente',()=>safe(async()=>{
      if(!window.confirm('¿Confirmas que este documento ya tiene aprobación institucional para publicarse en la sede?'))return;
      publish.disabled=true;
      try{
       await api('/api/documents/status?program=seguridad',{method:'POST',body:JSON.stringify({id:d.id,confirmApproved:true})});
       if(root.isConnected){await refresh();text('Documento publicado como vigente.');}
      }finally{publish.disabled=false;}
     }));
     li.append(publish);
    }
    list.append(li);
   }
   group.append(list);table.append(group);
  }
  if(page)table.append(button('Anterior',()=>safe(()=>{page--;return refresh();})));
  if(r.hasMore)table.append(button('Siguiente',()=>safe(()=>{page++;return refresh();})));
  return r;
 }
 const state=await safe(refresh);if(!root.isConnected||!state?.canManage)return;
 const work=card('Instrumentos de trabajo · Borrador V01');
 work.append(el('p','Ejemplares de apoyo basados en los instrumentos del programa. No se presentan como documentos aprobados.'));
 const controls=el('div');controls.className='qxoc-actions';
 for(const [title,fields] of forms)controls.append(button('PDF · '+title,()=>safe(()=>printBlank(title,fields,meta.site))));
 work.append(controls);
 const inventory=el('details');inventory.append(el('summary','Inventario de documentos de referencia (V01, borradores)'));
 const pending=el('ul');expected.forEach(name=>pending.append(el('li',name)));inventory.append(pending);work.append(inventory);root.append(work);
 const upload=card('Añadir documento del programa'),form=el('form'),fields=el('div');fields.className='qxoc-grid';
 function input(type,name,max=180){return Object.assign(el('input'),{type,name,maxLength:max});}
 const title=input('text','title');title.required=true;
 const code=input('text','code',60),version=input('text','version',30);
 const file=input('file','file');file.required=true;file.accept='application/pdf,.pdf';
 const category=el('select');category.name='category';
 for(const [key,name] of Object.entries(sections))category.append(Object.assign(el('option',name),{value:key}));
 const publishing=el('select');publishing.name='program_status';publishing.append(Object.assign(el('option','Guardar como borrador'),{value:'BORRADOR'}));
 if(state.canPublish)publishing.append(Object.assign(el('option','Publicar documento ya aprobado'),{value:'VIGENTE'}));
 const confirmed=input('checkbox','confirmed'),check=label('Confirmo que este documento tiene aprobación institucional',confirmed);check.className='qxoc-inline';check.hidden=true;
 publishing.onchange=()=>{check.hidden=publishing.value!=='VIGENTE';confirmed.required=!check.hidden;confirmed.checked=false;};
 fields.append(label('Categoría',category),label('Título documental',title),label('Código',code),label('Versión',version),label('Archivo PDF',file),label('Estado',publishing),check);
 const save=el('button','Guardar');save.type='submit';save.className='btn primary';
 form.append(fields,save);upload.append(form);root.append(upload);
 form.onsubmit=e=>{e.preventDefault();if(save.disabled)return;save.disabled=true;void safe(async()=>{
  const res=await fetch(route(base),{method:'POST',credentials:'same-origin',body:new FormData(form)});
  const json=await res.json();if(!res.ok)throw Error(json.error||'No se pudo guardar el PDF.');
  if(!root.isConnected)return;form.reset();publishing.onchange();page=0;await refresh();text('Documento guardado.');
 }).finally(()=>{save.disabled=false;});};
}
async function summary(root,api,download){
 if(!root)return;
 const section=card(download?'Descargar consolidado de Seguridad del Paciente':'Indicadores de Seguridad del Paciente');
 const month=Object.assign(el('input'),{type:'month',value:new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit'}).format(new Date())});
 const status=el('div');section.append(label('Mes',month),status);root.replaceChildren(section);
 const path='/api/patient-safety/totals';
 if(download){
  const link=el('a','Descargar CSV por estado y clasificación');link.className='btn';
  const reset=()=>{link.hidden=!month.value;link.href=route(path+'?'+new URLSearchParams({month:month.value,download:'1'}));};month.onchange=reset;reset();
  section.append(link,el('p','Consolidado sin nombres, documentos ni narrativas.'));
  return;
 }
 let serial=0;
 const refresh=async()=>{
  const turn=++serial;if(!month.value){status.textContent='Selecciona un mes.';return;}
  try{
   const data=await api(path+'?'+new URLSearchParams({month:month.value}));if(turn!==serial||!section.isConnected)return;
   const l=el('ul');for(const row of data.rows)l.append(el('li',row.status+' · '+row.kind+': '+row.n));
   status.replaceChildren(el('strong','Reportes recibidos en el mes: '+data.total),l);
  }catch(e){if(turn===serial&&section.isConnected)status.textContent=e.message;}
 };
 month.onchange=refresh;await refresh();
}
window.QxSafetyProgram={enter,summary};
})();
