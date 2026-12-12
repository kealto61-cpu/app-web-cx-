(function(){
 'use strict';let data=null,definitions=null,view='lists',prophylaxis=null,catalogRequest=0;
 const q=id=>document.getElementById(id),safe=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const request=(url,opt)=>typeof api==='function'?api(url,opt):fetch(url,{credentials:'same-origin',...opt}).then(async r=>{const b=await r.json();if(!r.ok)throw Error(b.error);return b;});
 function notify(message){if(typeof appAlert==='function')appAlert(message);}
 function field(name,label,value,type='text'){return '<label class="pasp-field"><span>'+safe(label)+'</span>'+(type==='textarea'?'<textarea name="'+name+'" rows="6">'+safe(value)+'</textarea>':'<input name="'+name+'" type="'+type+'" value="'+safe(value)+'">')+'</label>';}
 function refreshControls(){if(!data)return;for(const [id,values] of Object.entries(data.config.lists||{})){const element=q(id);if(!element)continue;const value=element.value;if(element.tagName==='SELECT')element.innerHTML='<option value=""></option>'+values.map(v=>'<option>'+safe(v)+'</option>').join('');else{let list=q('settings-'+id);if(!list){list=document.createElement('datalist');list.id='settings-'+id;document.body.appendChild(list);element.setAttribute('list',list.id)}list.innerHTML=values.map(v=>'<option value="'+safe(v)+'">').join('')}element.value=value;}}
 function applyBranding(branding){if(!branding)return;document.title=branding.title;const brand=document.querySelector('.brand .logo');if(brand){brand.textContent=branding.brand;brand.setAttribute('aria-label',branding.brand)}const loginTitle=document.querySelector('#login h2');if(loginTitle)loginTitle.textContent=branding.title;const title=document.querySelector('.brand-original strong');if(title)title.textContent=branding.title;const small=document.querySelector('#subtitle');if(small)small.textContent=branding.service;document.documentElement.style.setProperty('--primary',branding.primaryColor);document.documentElement.style.setProperty('--purple',branding.primaryColor);}
 async function load(){data=await request('/api/application-settings');definitions=await request('/api/indicator-definitions');refreshControls();applyBranding(data.config.branding);window.CxSettings.refreshSeconds=data.config.branding.portalRefreshSeconds;return data;}
 function mount(){if(q('config-general-page'))return;const nav=q('configSubnav');if(!nav)return;const button=document.createElement('button');button.textContent='Listas, metas y presentación';button.dataset.config='general-page';nav.appendChild(button);const panel=document.createElement('div');panel.id='config-general-page';panel.className='config-panel';panel.innerHTML='<div class="panel"><h3>Configuración desde la página</h3><p>Edite las listas de captura, las fichas técnicas de indicadores y la presentación del sistema. Los cambios conservan los registros anteriores.</p><nav class="pasp-tabs" aria-label="Secciones de configuración"><button type="button" class="btn active" data-settings-view="lists" aria-pressed="true" aria-controls="applicationSettingsContent">Listas de programación y cancelación</button><button type="button" class="btn soft" data-settings-view="indicators" aria-pressed="false" aria-controls="applicationSettingsContent">Metas y fichas técnicas</button><button type="button" class="btn soft" data-settings-view="branding" aria-pressed="false" aria-controls="applicationSettingsContent">Presentación y actualización</button></nav><div id="applicationSettingsContent"></div></div>';nav.after(panel);button.addEventListener('click',async()=>{document.querySelectorAll('#configSubnav button').forEach(b=>b.classList.toggle('active',b===button));document.querySelectorAll('.config-panel').forEach(p=>p.classList.toggle('active',p===panel));try{await load();render()}catch(e){notify(e.message)}});}
 function syncSettingsTabs(){
  for(const button of document.querySelectorAll('#config-general-page [data-settings-view]')){
   const active=button.dataset.settingsView===view;
   button.classList.toggle('active',active);
   button.classList.toggle('soft',!active);
   button.setAttribute('aria-pressed',String(active));
  }
 }
 function render(){syncSettingsTabs();if(!data)return;const node=q('applicationSettingsContent');if(view==='lists'){const names={fEsp:'Especialidades',fProc:'Procedimientos',fMed:'Especialistas',fSexo:'Sexo',cMomento:'Momentos de cancelación',cCausa:'Motivos seleccionados de cancelación',cAtribuible:'Atribuibilidad',cPrevenible:'Prevenibilidad',cHallazgo:'Hallazgos de cancelación',cRecurso:'Clasificación del recurso'};node.innerHTML='<label class="pasp-field"><span>Lista que desea editar</span><select id="settingsListKey">'+Object.keys(data.config.lists).map(k=>'<option value="'+k+'">'+safe(names[k]||k)+'</option>').join('')+'</select></label><div id="settingsListEditor"></div>';q('settingsListKey').addEventListener('change',renderList);renderList();}
 if(view==='indicators'){node.innerHTML='<p>'+definitions.individualIndicatorCount+' indicadores individuales. Las fórmulas de cálculo permanecen visibles y las metas se editan sin cambiar datos clínicos.</p><label class="pasp-field"><span>Indicador</span><select id="settingsIndicatorKey">'+definitions.metrics.map(m=>'<option value="'+safe(m.id)+'">'+safe(m.group+' · '+m.label)+'</option>').join('')+'</select></label><div id="settingsIndicatorEditor"></div>';q('settingsIndicatorKey').addEventListener('change',renderIndicator);renderIndicator();}
 if(view==='branding'){const b=data.config.branding;node.innerHTML='<form id="settingsBrandForm"><div class="pasp-grid">'+field('title','Nombre de la aplicación',b.title)+field('service','Texto del servicio',b.service)+field('brand','Nombre corto de la institución',b.brand)+field('primaryColor','Color principal',b.primaryColor,'color')+field('portalRefreshSeconds','Actualización del portal abierto, en segundos',b.portalRefreshSeconds,'number')+field('appointmentMaxDays','Plazo institucional de oportunidad de cita POP, en días',data.config.criteria.appointmentMaxDays,'number')+field('reason','Motivo del cambio','','textarea')+'</div><button class="btn" type="submit">Guardar presentación y criterio de cita</button></form>';}}
 function renderList(){const key=q('settingsListKey').value;q('settingsListEditor').innerHTML='<form id="settingsListForm" data-key="'+key+'">'+field('values','Opciones: una por línea',(data.config.lists[key]||[]).join('\n'),'textarea')+field('reason','Motivo del cambio','','textarea')+'<button class="btn" type="submit">Guardar lista</button></form>';}
 function renderIndicator(){const m=definitions.metrics.find(m=>m.id===q('settingsIndicatorKey').value);q('settingsIndicatorEditor').innerHTML='<form id="settingsIndicatorForm" data-key="'+safe(m.id)+'"><div class="pasp-grid">'+field('label','Nombre visible',m.label)+field('goal','Meta institucional',m.goal)+field('definition','Qué mide',m.definition,'textarea')+field('frequency','Periodicidad',m.frequency)+field('owner','Responsable',m.owner)+field('reason','Motivo del cambio','','textarea')+'</div><p><b>Fórmula:</b> '+safe(m.calculationFormula||m.formula)+'</p><p><b>Unidad:</b> '+safe(m.unit)+'</p><p>'+safe(m.limitations)+'</p><button class="btn" type="submit">Guardar ficha técnica y meta</button></form>';}
 function mountCatalog(){
  const trigger=q('profEditCatalog');if(!trigger)return;
  const modal=document.createElement('dialog');modal.id='qxProfilaxisDialog';modal.setAttribute('aria-labelledby','qxProfilaxisTitle');
  modal.innerHTML='<div class="qx-catalog-heading"><h3 id="qxProfilaxisTitle">Catálogo de profilaxis</h3><button type="button" id="qxProfClose" class="btn soft sm">Cerrar</button></div><p id="qxProfState" role="status" aria-live="polite"></p><div id="qxProfContent"></div>';
  document.body.append(modal);
  const read=q('qxProfReadPanel');if(read)modal.append(read);
  read?.querySelector('.toolbar')?.classList.add('qx-catalog-tools');
  let timer;
  q('profSearch')?.addEventListener('input',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(modal.open&&read&&!read.hidden)searchProfilaxisCatalog()},180)});
  q('profSpecialty')?.addEventListener('change',()=>searchProfilaxisCatalog());
  q('qxProfClose').onclick=()=>modal.close();
  modal.addEventListener('close',()=>{catalogRequest++;clearTimeout(timer);prophylaxis=null;q('qxProfContent').replaceChildren();if(read)read.hidden=true;trigger.focus()});
  trigger.onclick=()=>{
   if(trigger.hidden||modal.open)return;
   const admin=typeof isSuperAdmin==='function'&&isSuperAdmin();
   if(read)read.hidden=admin;
   q('qxProfContent').hidden=!admin;modal.showModal();
   if(admin)renderProphylaxis();else{q('qxProfState').textContent='';searchProfilaxisCatalog();q('profSearch')?.focus();}
  };
 }
 const foldProf=value=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase().replace(/\s+/g,' ');
 const keyProf=row=>{const code=foldProf(row['CUPS / GRUPO']).replace(/[. -]/g,'');return JSON.stringify([foldProf(row.ESPECIALIDAD),code?'CUPS:'+code:foldProf(row.PROCEDIMIENTO)]);};
 function addText(host,tag,value){const node=document.createElement(tag);node.textContent=value??'';host.append(node);return node;}
 async function renderProphylaxis(preferred=''){
  const seq=++catalogRequest,status=q('qxProfState'),content=q('qxProfContent');
  status.textContent='Cargando catálogo…';content.replaceChildren();
  try{
   const data=await request('/api/prophylaxis-rules');
   if(seq!==catalogRequest||!q('qxProfilaxisDialog').open)return;
   prophylaxis=data;
   status.textContent=data.rows.length+' reglas en el catálogo';
   content.innerHTML='<div class="qx-catalog-tools"><label class="pasp-field"><span>Buscar</span><input id="qxProfSearch" type="search" placeholder="CUPS, procedimiento o especialidad"></label><button type="button" class="btn soft" id="qxProfNew">Nueva regla</button><button type="button" class="btn soft" id="qxProfTemplate">Plantilla Excel</button><button type="button" class="btn soft" id="qxProfImport">Importar Excel</button></div><div class="table-wrap" tabindex="0" aria-label="Reglas de profilaxis"><table><thead><tr><th>CUPS / Grupo</th><th>Procedimiento</th><th>Especialidad</th><th>Estado</th><th>Acción</th></tr></thead><tbody id="qxProfRows"></tbody></table></div><div class="program-tabbar"><button type="button" class="btn soft sm" id="qxProfPrev">Anterior</button><span id="qxProfPage"></span><button type="button" class="btn soft sm" id="qxProfNext">Siguiente</button></div><div id="settingsProphylaxisEditor"></div><div id="qxProfImportPanel" hidden></div>';
   const search=q('qxProfSearch'),table=q('qxProfRows');let page=0;
   function draw(){
    const term=foldProf(search.value),codeQuery=term.replace(/[. -]/g,'');
    const rows=data.rows.filter(r=>!term||foldProf([r['CUPS / GRUPO'],r.ESPECIALIDAD,r.PROCEDIMIENTO,r['TÉRMINOS SIMILARES / SINÓNIMOS']].join(' ')).includes(term)||codeQuery&&foldProf(r['CUPS / GRUPO']).replace(/[. -]/g,'').includes(codeQuery));
    table.replaceChildren();
    for(const r of rows.slice(page*20,(page+1)*20)){
     const tr=table.insertRow();
     for(const value of [r['CUPS / GRUPO']||'—',r.PROCEDIMIENTO,r.ESPECIALIDAD,r.ESTADO==='ACTIVO'?'Activo':r.APROBACION==='REVISADO'?'Inactivo':'Pendiente de revisión'])addText(tr,'td',value);
     const open=addText(tr.insertCell(),'button','Abrir');open.type='button';open.className='btn soft sm';open.onclick=()=>renderProphylaxisEditor(r);
    }
    if(!rows.length){const cell=table.insertRow().insertCell();cell.colSpan=5;cell.textContent='No hay coincidencias.';}
    q('qxProfPage').textContent=rows.length?(page*20+1)+'–'+Math.min((page+1)*20,rows.length)+' de '+rows.length:'0 resultados';
    q('qxProfPrev').disabled=page===0;q('qxProfNext').disabled=(page+1)*20>=rows.length;
   }
   search.oninput=()=>{page=0;draw()};
   q('qxProfPrev').onclick=()=>{page--;draw()};q('qxProfNext').onclick=()=>{page++;draw()};
   q('qxProfNew').onclick=()=>renderProphylaxisEditor({});
   q('qxProfImport').onclick=()=>renderProphylaxisImport(data,seq);
   q('qxProfTemplate').onclick=()=>{try{window.QxProphylaxisImport.template(window.XLSX,data.fields)}catch(e){status.textContent=e.message}};
   draw();
   if(preferred){const selected=data.rows.find(r=>r.rowOrder===Number(preferred));if(selected)renderProphylaxisEditor(selected,false);}
  }catch(e){if(seq===catalogRequest)status.textContent=e.message}
 }
 function renderProphylaxisEditor(row,focus=true){
  q('qxProfImportPanel').hidden=true;const host=q('settingsProphylaxisEditor');
  const groups=[
   ['Procedimiento',prophylaxis.fields.filter(k=>['CUPS / GRUPO','ESPECIALIDAD','PROCEDIMIENTO','TÉRMINOS SIMILARES / SINÓNIMOS'].includes(k))],
   ['Protocolo institucional',prophylaxis.fields.filter(k=>['ANTIBIÓTICO PRIMERA ELECCIÓN','DOSIS ADULTO','MOMENTO ADMINISTRACIÓN','AJUSTES / CONSIDERACIONES'].includes(k))],
   ['Farmacia',prophylaxis.fields.filter(k=>k.includes('(FARMACIA)'))],
   ['Fuente y versión',prophylaxis.fields.filter(k=>['FUENTE DOCUMENTAL','VERSIÓN'].includes(k))]
  ];
  host.innerHTML='<form id="settingsProphylaxisForm" data-row="'+(row.rowOrder||'')+'"><h4>'+safe(row.PROCEDIMIENTO||'Nueva regla')+'</h4>'+groups.map(([title,fields])=>'<fieldset><legend>'+title+'</legend><div class="pasp-grid">'+fields.map(key=>field(key,key,row[key]||'',key.includes('(FARMACIA)')||key.includes('CONSIDERACIONES')?'textarea':'text')).join('')+'</div></fieldset>').join('')+'<div class="pasp-grid"><label class="pasp-field"><span>Estado</span><select name="ESTADO"><option>INACTIVO</option><option '+(row.ESTADO==='ACTIVO'?'selected':'')+'>ACTIVO</option></select></label><label class="pasp-field"><span>Revisión institucional</span><select name="APROBACION"><option>PENDIENTE</option><option '+(row.APROBACION==='REVISADO'?'selected':'')+'>REVISADO</option></select></label>'+field('reason','Motivo y autoridad del cambio','')+'</div><button class="btn" type="submit">Guardar regla</button></form>';
  if(focus){host.scrollIntoView({block:'nearest'});host.querySelector('input')?.focus();}
 }
 function renderProphylaxisImport(data,seq){
  q('settingsProphylaxisEditor').replaceChildren();const host=q('qxProfImportPanel');host.hidden=false;
  host.innerHTML='<h4>Importar reglas</h4><p>Las reglas nuevas quedan pendientes de revisión. No se reemplazan las existentes.</p><label class="pasp-field"><span>Archivo Excel o CSV</span><input type="file" id="qxProfUpload" accept=".xlsx,.xls,.csv"></label><div id="qxProfPreview" aria-live="polite"></div>'+field('qxProfImportReason','Motivo de la importación','')+'<button type="button" class="btn" id="qxProfCommit" disabled>Guardar importación</button>';
  const chooser=q('qxProfUpload'),preview=q('qxProfPreview'),send=q('qxProfCommit'),reason=host.querySelector('[name=qxProfImportReason]'),status=q('qxProfState');
  let pending=[],fileSeq=0;
  chooser.onchange=async()=>{
   const generation=++fileSeq;preview.replaceChildren();pending=[];send.disabled=true;
   const file=chooser.files[0];if(!file)return;
   try{
    if(!/\.(xlsx|xls|csv)$/i.test(file.name)||file.size>5*1024*1024)throw Error('Selecciona un Excel o CSV de hasta 5 MB.');
    const content=await file.arrayBuffer();
    if(generation!==fileSeq||seq!==catalogRequest||!chooser.isConnected)return;
    const result=window.QxProphylaxisImport.read(content,window.XLSX,data.fields);
    const keys=new Set(),existing=new Set(data.rows.map(keyProf)),errors=[...result.errors];let repeats=0;
    const list=addText(preview,'details','');addText(list,'summary','Ver las filas antes de importar');
    for(const {item,where} of result.rows){
     const key=keyProf(item);if(keys.has(key)){errors.push(where+': regla duplicada en el archivo.');continue;}keys.add(key);
     const old=existing.has(key);if(old)repeats++;else pending.push(item);
     const row=addText(list,'details','');addText(row,'summary',[where,item['CUPS / GRUPO'],item.PROCEDIMIENTO,item.ESPECIALIDAD,old?'Ya existe':'Nueva'].filter(Boolean).join(' · '));
     for(const k of data.fields)if(item[k])addText(row,'p',k+': '+item[k]);
    }
    const summary=document.createElement('p');summary.textContent=pending.length+' nuevas · '+repeats+' existentes'+(errors.length?' · '+errors.length+' errores':'');preview.prepend(summary);
    for(const e of errors.slice(0,25))addText(preview,'p',e);
    send.disabled=!pending.length||Boolean(errors.length);
   }catch(e){if(generation===fileSeq&&seq===catalogRequest)preview.textContent=e.message;}
  };
  send.onclick=async()=>{
   if(!pending.length||send.disabled)return;
   if(!reason.value.trim()){status.textContent='Escribe el motivo de la importación.';reason.focus();return;}
   send.disabled=true;chooser.disabled=true;
   try{
    const r=await request('/api/prophylaxis-rules',{method:'POST',body:JSON.stringify({rows:pending,reason:reason.value})});
    if(seq!==catalogRequest||!q('qxProfilaxisDialog').open)return;
    await renderProphylaxis();
    if(q('qxProfilaxisDialog').open)status.textContent=r.imported+' reglas guardadas, pendientes de revisión.'+(r.skipped.length?' '+r.skipped.length+' ya existían.':'');
   }catch(e){if(seq===catalogRequest){status.textContent=e.message;send.disabled=false;chooser.disabled=false;}}
  };
  host.scrollIntoView({block:'nearest'});chooser.focus();
 }
 async function save(form){const values=Object.fromEntries(new FormData(form));if(!values.reason?.trim())throw Error('Registre el motivo del cambio.');const config=form.id==='settingsProphylaxisForm'?null:structuredClone(data.config);if(form.id==='settingsListForm')config.lists[form.dataset.key]=values.values.split('\n').map(s=>s.trim()).filter(Boolean);if(form.id==='settingsIndicatorForm'){const {reason,...metadata}=values;config.indicatorMetadata[form.dataset.key]=metadata;}if(form.id==='settingsProphylaxisForm'){const rule={};prophylaxis.fields.forEach(key=>rule[key]=form.elements.namedItem(key).value);rule.ESTADO=form.elements.namedItem('ESTADO').value;rule.APROBACION=form.elements.namedItem('APROBACION').value;const row=prophylaxis.rows.find(r=>r.rowOrder===Number(form.dataset.row));const result=await request('/api/prophylaxis-rules',{method:'POST',body:JSON.stringify({rowOrder:row?.rowOrder,expectedVersion:row?.['VERSIÓN CONFIG']||1,rule,reason:values.reason})});if(q('qxProfilaxisDialog').open){await renderProphylaxis(result.rule.rowOrder);if(q('qxProfilaxisDialog').open)q('qxProfState').textContent='Regla guardada.';}return;}if(form.id==='settingsBrandForm'){config.branding={title:values.title,service:values.service,brand:values.brand,primaryColor:values.primaryColor,portalRefreshSeconds:Number(values.portalRefreshSeconds)};config.criteria.appointmentMaxDays=Number(values.appointmentMaxDays);}
 data=await request('/api/application-settings',{method:'POST',body:JSON.stringify({expectedVersion:data.version,config,reason:values.reason})});await load();render();notify('Configuración guardada. Los formularios y las metas usan la nueva versión.');}
 async function start(){mount();mountCatalog();try{const publicData=await request('/api/application-settings/public');applyBranding(publicData.branding);window.CxSettings.refreshSeconds=publicData.branding.portalRefreshSeconds;}catch{}document.addEventListener('click',async e=>{const b=e.target.closest('[data-settings-view]');if(b){view=b.dataset.settingsView;render()}if(e.target.closest('#lb'))setTimeout(()=>load().catch(()=>{}),500)});document.addEventListener('submit',async e=>{if(!['settingsListForm','settingsIndicatorForm','settingsBrandForm','settingsProphylaxisForm'].includes(e.target.id))return;e.preventDefault();const button=e.target.querySelector('button');if(button.disabled)return;button.disabled=true;try{await save(e.target)}catch(error){notify(error.message)}finally{button.disabled=false}});try{await load()}catch{} }
 window.CxSettings={refreshSeconds:15,load,definitions:()=>definitions};document.addEventListener('DOMContentLoaded',start);
}());
