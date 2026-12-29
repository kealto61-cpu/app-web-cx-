/* Editable native renderers for the approved institutional designs; no PDF is used as a bitmap. */
(()=>{
 'use strict';
 const trim=(v,n=220)=>String(v??'').trim().slice(0,n);
 const canonical=v=>trim(v).normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase();
 const when=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):trim(v);
 const minutes=v=>/^([01]\d|2[0-3]):[0-5]\d$/.test(v||'')?Number(v.slice(0,2))*60+Number(v.slice(3)):NaN;
 const isAnesthesia=v=>['ANESTESIA','ANESTESIOLOGIA'].includes(canonical(v));
 const shortDay=['D','L','M','M','J','V','S'];
 const label=(v)=>v===''||v==null?'—':String(v);
 const clock=v=>{const m=/^([01]?\d|2[0-3]):([0-5]\d)(?::[0-5]\d)?$/.exec(trim(v));return m?m[1].padStart(2,'0')+':'+m[2]:'';};
 const hours=v=>{const n=Math.round(Number(v));return Number.isFinite(n)&&n>0?String(Math.floor(n/60)).padStart(2,'0')+':'+String(n%60).padStart(2,'0'):'';};
 const anesthesia=(v)=>({G:'G',GENERAL:'G',R:'R',REGIONAL:'R',L:'L',LOCAL:'L'})[canonical(v)]||'';
 const join=(...v)=>v.map(x=>trim(x)).filter(Boolean).join(' / ');
 function program({rows=[],date,room='',rooms=[],format={}}){
  const selected=rows.filter(x=>(!date||x.fecha===date)&&(!room||canonical(x.qno)===canonical(room))&&(format.includeCancelled||!['CANCELADO','CANCELADA'].includes(canonical(x.estado))));
  selected.sort((a,b)=>clock(a.hora).localeCompare(clock(b.hora))||trim(a.paciente).localeCompare(trim(b.paciente),'es'));
  const map=new Map();
  for(const name of room?[room]:rooms)map.set(canonical(name),[]);
  for(const r of selected){
   const key=canonical(r.qno)||'Sin quirófano';
   if(!map.has(key))map.set(key,[]);
   map.get(key).push(r);
  }
  return {layout:'approved-program',title:'Programa quirúrgico del día: '+when(date),code:format.code||'FR-CE-002',version:format.version||'05',publishedDate:when(format.publishedDate),date:when(date),issueLabel:[format.site&&'Sede: '+format.site,format.issueLabel].filter(Boolean).join(' · '),institution:format.institution,orientation:'landscape',paper:'letter',confidential:true,head:['N.º','Hora de cirugía','Nombre del paciente','CUPS','Procedimiento / lateralidad','Anest.','Duración'],sections:[...map].map(([name,list])=>({name,patients:list.map((r,i)=>({
   first:[i+1,clock(r.hora),r.paciente,r.cups,join(r.procedimiento,r.lateralidad),anesthesia(r.anestesia),hours(r.tiempoQx)],
   extra:(Array.isArray(r.procedimientosAdicionales)?r.procedimientosAdicionales:[]).map(p=>[p.cups,join(p.procedimiento,p.lateralidad)]),
   info:[['Edad',r.edad],['Cédula',r.documento],['Contacto',r.telefono],['Cirujano',trim(r.especialista)||'Sin asignar'],['Asegurador',r.asegurador],['Especialidad',r.especialidad]],
   requirements:[['Instrumental',join(r.instrumental,r.casaComercial)],['Insumos',r.insumos],['Equipos',r.equipos]],
   observations:r.observaciones
  }))}))};
 }
 function malla({rows=[],month,format={},rooms=[],view='specialty',specialty=''}){
  if(!/^\d{4}-(0[1-9]|1[0-2])$/.test(month||''))throw Error('Selecciona el mes de la malla.');
  const [year,m]=month.split('-').map(Number),last=new Date(Date.UTC(year,m,0)).getUTCDate();
  const days=Array.from({length:31},(_,i)=>({number:String(i+1).padStart(2,'0'),label:i<last?shortDay[new Date(Date.UTC(year,m-1,i+1)).getUTCDay()]:'',valid:i<last}));
  const grouped=Array.from({length:last},()=>[]);
  for(const entry of rows){
   if(String(entry.date||'').slice(0,7)!==month||!entry.specialist)continue;
   const i=Number(entry.date.slice(8))-1;
   if(!grouped[i])continue;
   grouped[i].push({...entry,from:minutes(entry.start),to:minutes(entry.end),anesthesia:isAnesthesia(entry.specialty)});
  }
  const all=grouped.flat(),an=view==='anesthesia',con=view==='consolidated';
  const model={layout:'approved-roster',title:con?'Consolidado general mensual de asignaciones quirúrgicas':an?'Malla mensual de anestesiología':'Malla mensual de especialistas',
   code:con?'FR-CE-006':an?'FR-CE-005':(format.gridCode||'FR-CE-004'),version:con?'03':(format.gridVersion||'04'),publishedDate:when(format.gridPublishedDate),
   date:month,issueLabel:format.site?'Sede: '+format.site:'',institution:format.institution,paper:con?'a1':'a3',orientation:'landscape',days,
   head:con?['Quirófano','Franja horaria']:['Profesional'],sections:[]};
  const cells=(f)=>days.map((x,i)=>x.valid?f(grouped[i]):null);
  if(con){
   const roomsList=[...new Set([...rooms,...all.map(r=>r.room)].filter(Boolean))];
   const range=r=>[r.start,r.end].join('–');
   model.roomCount=roomsList.length;
   model.sections=[{name:'',rows:roomsList.flatMap(room=>Array.from({length:12},(_,i)=>{
    const from=420+i*60,to=from+60,pad=n=>String(n).padStart(2,'0');
    return {labels:[room,pad(i+7)+':00–'+pad(i+8)+':00'],roomStart:i===0,cells:cells(day=>{
     const assignments=day.filter(r=>r.room===room&&r.from<to&&r.to>from),surgery=assignments.filter(r=>!r.anesthesia),anes=assignments.filter(r=>r.anesthesia);
     const interval=r=>Math.max(from,r.from)<Math.min(to,r.to);
     return [...surgery.map(x=>{
      const lo=Math.max(from,x.from),hi=Math.min(to,x.to),matching=anes.filter(a=>a.from<hi&&a.to>lo).sort((a,b)=>a.from-b.from);
      let edge=lo;for(const a of matching)if(a.from<=edge)edge=Math.max(edge,a.to);
      const covered=edge>=hi;
      const name=trim(x.specialist);
      return {heading:name,slotId:x.id,specialty:x.specialty,range:range(x),anesthesia:matching.map(a=>({name:a.specialist,range:range(a),slotId:a.id})),detail:covered?'Anestesia: '+[...new Set(matching.map(a=>a.specialist))].join(' / '):'Pendiente asignar anestesiólogo',pending:!covered};
     }),...(!surgery.length?anes.filter(interval).map(a=>({heading:'',anesthesia:[{name:a.specialist,range:range(a),slotId:a.id}],detail:'Anestesia'})):[])];
    })};
   }))}];
   return model;
  }
  const names=[...new Set(all.filter(r=>an?r.anesthesia:!r.anesthesia).map(r=>trim(r.specialty)||'Sin especialidad'))];
  const selected=an?['Anestesiología']:specialty?[specialty]:names.length?names:['Sin especialidad'];
  model.sections=selected.map(group=>{
   const match=r=>an?r.anesthesia:!r.anesthesia&&canonical(trim(r.specialty)||'Sin especialidad')===canonical(group);
   const people=[...new Set(all.filter(match).map(x=>x.specialist))].sort((a,b)=>a.localeCompare(b,'es'));
   return {name:group,rows:people.map(person=>({labels:[person],cells:cells(day=>day.filter(r=>match(r)&&r.specialist===person).map(r=>({heading:r.room,detail:r.start+'–'+r.end,slotId:r.id})))}))};
  });
  return model;
 }
 const e=(tag,text='',cls='')=>{const el=document.createElement(tag);el.textContent=text==null?'':text;if(cls)el.className=cls;return el};
 function labeledRows(items,cls){
  const el=e('div','',cls);
  for(const [k,v] of items){const x=e('span');x.append(e('b',k+': '),document.createTextNode(label(v)));el.append(x);}
  return el;
 }
 function programPages(model){
  const pages=[];let groups=[],cost=0;
  const flush=()=>{if(groups.length)pages.push({programSections:groups});groups=[];cost=0};
  for(const group of model.sections)for(const x of group.patients){
   const estimate=4+x.extra.length+Math.floor(String(x.observations||'').length/130)+Math.floor(Math.max(...x.requirements.map(r=>String(r[1]||'').length))/52);
   // Leave room for repeated report and column headings on physical pages.
   if(cost&&cost+estimate+(groups.at(-1)?.name===group.name?0:2)>22)flush();
   if(groups.at(-1)?.name!==group.name){groups.push({name:group.name,patients:[]});cost+=2}
   groups.at(-1).patients.push(x);cost+=estimate;
  }
  flush();return pages.length?pages:[{programSections:[]}];
 }
 function renderProgram(page,model){
  for(const group of model.sections){
   if(!group.patients.length)continue;
   const title=e('h2',group.name,'qx-approved-room');page.append(title);
   const labels=e('div','','qx-approved-case-first qx-approved-labels');
   for(const t of model.head)labels.append(e('b',t));page.append(labels);
   for(const patient of group.patients){
    const box=e('article','','qx-approved-case'),first=e('div','','qx-approved-case-first');
    for(const v of patient.first)first.append(e('span',label(v)));box.append(first);
    for(const [cups,procedure] of patient.extra){
     const x=e('div','','qx-approved-case-first qx-approved-extra');
     x.append(e('span'),e('span'),e('span','CUPS adicional'),e('span',label(cups)),e('span',label(procedure)),e('span'),e('span'));box.append(x);
    }
    box.append(labeledRows(patient.info,'qx-approved-case-detail'),labeledRows(patient.requirements,'qx-approved-case-support'),labeledRows([['Observaciones',patient.observations]],'qx-approved-case-notes'));page.append(box);
   }
  }
  if(!model.sections.some(s=>s.patients.length))page.append(e('p','Sin pacientes programados.'));

 }
 function renderConsolidated(page,model,section){
  page.classList.add('qx-consolidated-sheet');
  page.style.setProperty('--qx-hour-height',Math.min(24,Math.floor(1152/Math.max(48,model.roomCount*12)))+'pt');
  const header=page.querySelector('header'),title=header?.querySelector('h1');
  if(title){
   title.before(e('p','Servicio de cirugía','qx-con-service'));
   const context=e('div','','qx-print-context');
   context.append(e('p','Mes completo · Franjas de 07:00 a 19:00 · Especialista y anestesia','qx-con-subtitle'),
    labeledRows([['Mes y año',model.date],['Sede',model.issueLabel.replace(/^Sede: /,'')]],'qx-con-meta'));
   header.querySelector('.qx-print-context')?.remove();
   header.append(context);
  }
  const tbl=e('table','','qx-approved-roster consolidated'),thead=e('thead'),headers=e('tr');
  for(const k of model.head){const th=e('th',k,'qx-roster-label');th.scope='col';headers.append(th);}
  for(const day of model.days){
   const th=e('th','','qx-roster-day'+(day.valid?'':' void'));th.scope='col';
   if(!day.valid)th.setAttribute('aria-label',day.number+': día no aplicable');
   th.append(e('b',day.number),e('small',day.label));headers.append(th);
  }
  thead.append(headers);tbl.append(thead);
  let body;
  for(const row of section.rows){
   if(row.roomStart){body=e('tbody');tbl.append(body);}
   const tr=e('tr');
   if(row.roomStart){const room=e('th',row.labels[0],'qx-con-room');room.rowSpan=12;room.scope='rowgroup';tr.append(room);}
   const hour=e('th',row.labels[1],'qx-con-hour');hour.scope='row';tr.append(hour);
   for(const cell of row.cells){
    const td=e('td','',cell===null?'void':'');
    const top=e('div','','qx-con-surgical'),bottom=e('div','','qx-con-anesthesia'),staff=new Map();
    for(const event of cell||[]){
     if(event.heading){const x=e('div');x.append(e('b',event.heading),e('small',join(event.specialty,event.range)));top.append(x);}
     for(const a of event.anesthesia||[])staff.set(a.name+'|'+a.range,a);
    }
    for(const a of staff.values()){const x=e('div');x.append(e('b',a.name),e('small',a.range));bottom.append(x);}
    if(cell?.some(x=>x.pending))bottom.append(e('small','Pendiente asignar anestesiólogo','pending'));
    td.append(top,bottom);
    tr.append(td);
   }
   body.append(tr);
  }
  page.append(tbl);
  if(!section.rows.length)page.append(e('p','Sin asignaciones para este mes.'));
  page.append(e('p','Arriba: especialista, especialidad y horario. Abajo: anestesiólogo y horario. Las fechas que no existen en el mes quedan vacías.','qx-con-caption'),
   labeledRows([['Usuario que realiza la gestión','________________________'],['Fecha y hora','________________________']],'qx-con-meta qx-con-signoff'));
  const footer=e('footer','','qx-con-footer');footer.append(e('span','Uso interno restringido.'),e('span',model.code+' V'+model.version));page.append(footer);
 }
 function renderRoster(page,model,section){
  if(model.paper==='a1')return renderConsolidated(page,model,section);
  if(section.name)page.append(e('h2',section.name));
  const tbl=e('table','','qx-approved-roster'+(model.paper==='a1'?' consolidated':'')),thead=e('thead'),headers=e('tr'),body=e('tbody');
  for(const k of model.head)headers.append(e('th',k,'qx-roster-label'));
  for(const day of model.days){
   const cell=e('th','','qx-roster-day'+(day.valid?'':' void'));
   cell.append(e('b',day.number),e('small',day.label));headers.append(cell);
  }
  thead.append(headers);
  for(const row of section.rows){
   const tr=e('tr');for(const v of row.labels)tr.append(e('th',v,'qx-roster-label'));
   for(const cell of row.cells){
    const td=e('td','',cell===null?'void':'');
    for(const event of cell||[]){const item=e('div','','qx-roster-event');item.append(e('b',event.heading),e('small',event.detail,event.pending?'pending':''));td.append(item);}
    tr.append(td);
   }
   body.append(tr);
  }
  tbl.append(thead,body);page.append(tbl);
  if(!section.rows.length)page.append(e('p','Sin asignaciones para este mes.'));
 }
 const fields={horaIngreso:'fHoraIngreso',anestesia:'fAnestesia',asegurador:'fAsegurador',lateralidad:'fLateralidad'};
 const el=id=>document.getElementById(id);
 function extraField(initial={}){
  const list=el('fProcedimientosAdicionales');if(list.children.length>=15)return;
  const row=e('div','','qx-proc-row');
  for(const [id,label,max] of [['cups','CUPS',32],['procedimiento','Procedimiento',200],['lateralidad','Lateralidad',40]]){
   const input=e('input');input.dataset.proc=id;input.setAttribute('aria-label',label);input.placeholder=label;input.maxLength=max;input.value=initial[id]||'';row.append(input);
  }
  const remove=e('button','Quitar','btn soft sm');remove.type='button';remove.onclick=()=>row.remove();row.append(remove);list.append(row);
 }
 function readFields(){
  const result=Object.fromEntries(Object.entries(fields).map(([k,id])=>[k,el(id).value]));
  Object.assign(result,window.QxAffiliation?.read());
  result.procedimientosAdicionales=[...el('fProcedimientosAdicionales').children].map(row=>Object.fromEntries([...row.querySelectorAll('input')].map(x=>[x.dataset.proc,x.value])));
  return result;
 }
 function fillFields(row){
  window.QxAffiliation?.fill(row);
  fillDuration(row.tiempoQx);
  for(const [key,id] of Object.entries(fields))el(id).value=row[key]??'';
  el('fProcedimientosAdicionales').replaceChildren();
  for(const initial of row.procedimientosAdicionales||[])extraField(initial);
 }
 let reqEpoch=0,reqVersion=0;
 function addRequirement(item={}){
  const target=el('fCaseRequirements');if(target.children.length>=30){el('fRequirementStatus').textContent='Máximo 30 requerimientos.';return;}
  const row=e('div','','qx-case-requirement');
  const field=(key,label,options)=>{
   const wrap=e('label',label),input=e(options?'select':'input');
   input.dataset.qxRequirement=key;input.setAttribute('aria-label',label);
   for(const value of options||[]){const option=e('option',value);option.value=value;input.append(option);}
   input.value=item[key]??(key==='type'?'Equipo':key==='quantity'?'1':key==='destination'?'Central de Esterilización':'');
   wrap.append(input);row.append(wrap);return input;
  };
  const types=['Equipo','Instrumental','Insumo','Material','Medicamento','Soporte'];
  const type=field('type','Tipo de requerimiento',types),name=field('description','Nombre del requerimiento');
  name.maxLength=180;name.placeholder='Ej. torre de video o malla 2 × 2';
  const quantity=field('quantity','Cantidad');quantity.type='number';quantity.min='0.01';quantity.max='100000';quantity.step='any';
  const route=field('destination','Destino',['Central de Esterilización','Farmacia','Compras']);
  const toggle=()=>{const one=type.value==='Equipo';quantity.parentElement.hidden=one;quantity.disabled=one;if(!one&&!quantity.value)quantity.value='1';};
  type.onchange=()=>{route.value=['Equipo','Instrumental'].includes(type.value)?'Central de Esterilización':'Farmacia';toggle();};
  const remove=e('button','Quitar','btn soft sm');remove.type='button';remove.onclick=()=>row.remove();row.append(remove);
  row.previousFields={unit:item.unit||'unidad',specification:item.specification||''};target.append(row);toggle();
 }
 function confirmRequirementVersion(version){if(Number.isInteger(version))reqVersion=version;}
 async function loadPatientRequirements(id,api){
  const serial=++reqEpoch,display=el('fCaseRequirements'),status=el('fRequirementStatus'),add=el('fAddRequirement');
  display.replaceChildren();add.disabled=false;status.textContent='';reqVersion=id?null:0;
  if(!id)return;
  add.disabled=true;status.textContent='Cargando requerimientos…';
  try{
   const response=await api('/api/programming/materials?id='+encodeURIComponent(id));
   if(serial!==reqEpoch)return;
   confirmRequirementVersion(response.version);
   response.items.forEach(addRequirement);status.textContent='';add.disabled=false;
  }catch(error){if(serial===reqEpoch)status.textContent=error.message||'No se pudieron cargar los requerimientos.';}
 }
 function patientRequirements(){
  if(reqVersion===null)throw Error('Espera a que carguen los requerimientos o vuelve a abrir la ficha.');
  const items=[...el('fCaseRequirements').children].map(row=>{
   const item=Object.fromEntries([...row.querySelectorAll('[data-qx-requirement]')].map(i=>[i.dataset.qxRequirement,i.value]));
   item.description=item.description.trim();
   if(!item.description)throw Error('Escribe el nombre de cada requerimiento o quita la fila vacía.');
   if(item.type==='Equipo'){delete item.quantity;return item;}
   if(!Number.isFinite(Number(item.quantity))||Number(item.quantity)<=0||Number(item.quantity)>100000)throw Error('Escribe una cantidad válida para cada insumo.');
   return {...item,...row.previousFields};
  });
  return {requirements:items,requirementsVersion:reqVersion};
 }
 function fillDuration(raw){
  const total=Number(raw);
  if(!Number.isInteger(total)||total<1||total>1440){el('fTiempo').value='';el('fDurationHours').value='';el('fDurationMinutes').value='';return;}
  el('fTiempo').value=String(total);el('fDurationHours').value=String(Math.floor(total/60));el('fDurationMinutes').value=String(total%60);
 }
 function duration(required=false){
  const h=el('fDurationHours'),m=el('fDurationMinutes'),hour=Number(h.value),minute=Number(m.value),total=hour*60+minute;
  const valid=h.validity.valid&&m.validity.valid&&Number.isInteger(hour)&&Number.isInteger(minute)&&total>=1&&total<=1440;
  if(!valid&&required){if(!h.validity.valid)h.reportValidity();else if(!m.validity.valid)m.reportValidity();else h.focus();throw Error('Indica la duración de la cirugía en horas y minutos.');}
  el('fTiempo').value=valid?String(total):'';
  return el('fTiempo').value;
 }
 function mountFields(){
  el('fAddProcedimiento').onclick=()=>extraField();
  el('fAddRequirement').onclick=()=>addRequirement();
  el('fDurationHours').oninput=el('fDurationMinutes').oninput=()=>duration();
  el('fTiempo').oninput=()=>fillDuration(el('fTiempo').value);
 }

 globalThis.QxApprovedFormats={program,malla,isAnesthesia,programPages,renderProgram,renderRoster,readFields,fillFields,mountFields,duration,patientRequirements,loadPatientRequirements,confirmRequirementVersion};
})();
