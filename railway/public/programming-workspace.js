(() => {
 "use strict";
 let hooks,grid=[],format={},sequence=0,mode="agenda",published=null,revisionSeq=0,pending=[],pendingSeq=0,formatSession=0;
 const $=id=>document.getElementById(id);
 const registryView=()=>new URL(location.href).searchParams.get('registro')==='1';
 const registryUrl=(open=true)=>{
  const q=new URLSearchParams({view:'programacion'});
  if(open)q.set('registro','1');
  const site=window.QxSites?.siteId();if(site)q.set('site',site);
  const date=$('date').value;if(date)q.set('day',date);
  return '/?'+q;
 };
 let recordDialog;
 const registryFields=['registryDocument','registryDocumentType','registryName','registryPhone','registryAge','registrySex','registrySpecialty'];
 const select=(label,values,selected="")=>[["",label],...values.map(v=>[v,v])].map(([v,k])=>'<option value="'+hooks.esc(v)+'" '+(v===selected?'selected':'')+'>'+hooks.esc(k)+'</option>').join('');
 const set=(id,v)=>{$(id).value=v??''};
 const post=(action,payload)=>hooks.api('/api/programming/'+action,{method:'POST',body:JSON.stringify(payload)});
 const status=(message,kind)=>hooks.alert(message,kind||'success');
 const canEdit=()=>hooks.can('PROGRAMACION_EDITAR');
 const confirmWorking=(id,fn)=>async()=>{let b=$(id);if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){if(e.cases?.length)window.QxSpecialistAvailability.showBlockCases(e.cases);else status(e,'error')}finally{b.disabled=false}};
 function permissions(){
  document.querySelectorAll('[data-program-edit]').forEach(x=>x.hidden=!canEdit());
  $('programRegistryBtn').hidden=!canEdit();
  $('programRegistryBtn').href=registryUrl();
  $('programTemplateGrid').hidden=!format.gridTemplate;
  const day=$('date').value;
  $('programPublish').hidden=!canEdit()||mode!=='agenda';
  $('newPatient').hidden=!canEdit()||mode!=='registry';
  $('programPrintMenu').hidden=!['agenda','published'].includes(mode)||(mode==='published'&&!published?.publication);
 }
 function dateMonth(){return $('date').value.slice(0,7)}
 async function readFormat(){
  try{const r=await hooks.api('/api/programming/format');format=r.format??{};refresh()}catch(e){status(e,'error')}
 }
 let print;
 async function loadGrid(){
  const current=++sequence,month=$('programMonth').value;
  $('programGridStatus').textContent='Cargando malla…';
  try{
   const d=await hooks.api('/api/programming/grid?month='+encodeURIComponent(month));
   if(current!==sequence||month!==$('programMonth').value)return;
   grid=d.rows||[];const s=$('programGridSpecialty'),selected=s.value;
   s.replaceChildren(new Option('Consolidado',''),...[...new Set(grid.map(x=>x.specialty||'Sin especialidad'))].sort().map(x=>new Option(x,x)));
   if([...s.options].some(x=>x.value===selected))s.value=selected;
   renderGrid();$('programGridStatus').textContent=grid.length+' bloques en el mes';
  }catch(e){if(current===sequence){grid=[];renderGrid();status(e,'error')}}
 }
 function gridVisible(){
  const specialty=$('programGridSpecialty').value,room=$('programGridRoom').value,sp=$('programGridSpecialist').value.toLocaleUpperCase('es-CO').trim();
  return grid.filter(r=>(!specialty||(r.specialty||'Sin especialidad')===specialty)&&(!room||r.room===room)&&(!sp||r.specialist.toLocaleUpperCase('es-CO').includes(sp)));
 }
 function renderGrid(){
  const e=hooks.esc,roster=$('qxMonthlyRoster'),month=$('programMonth').value,selection=$('programGridSpecialty').value;
  roster.replaceChildren();
  const returnable=new Map(grid.filter(r=>r.approvedBidId).map(r=>[r.id,r]));
  const shownReturns=new Set();
  const returned=(slot)=>{
   const record=returnable.get(slot);
   if(!canEdit()||!record||shownReturns.has(slot))return null;
   shownReturns.add(slot);return window.QxSpecialistAvailability.makeReturnButton(record);
  };
  if(/^\d{4}-\d{2}$/.test(month)&&grid.length){
   const view=!selection?'consolidated':window.QxApprovedFormats.isAnesthesia(selection)?'anesthesia':'specialty';
   const model=window.QxApprovedFormats.malla({rows:grid,month,format,rooms:hooks.rooms(),view,specialty:selection});
   const node=(tag,value='')=>{const n=document.createElement(tag);n.textContent=value;return n;};
   for(const section of model.sections){
    const table=node('table'),head=table.createTHead().insertRow(),body=table.createTBody();
    table.className='qx-screen-roster';
    for(const label of [...model.head,...model.days.filter(d=>d.valid).map(d=>d.label+' '+d.number)])head.append(node('th',label));
    for(const row of section.rows){
     const line=body.insertRow();for(const label of row.labels)line.append(node('th',label));
     for(const cell of row.cells.filter(c=>c!==null)){
      const td=line.insertCell();
      for(const x of cell){
       if(x.heading){
        const heading=node('strong',x.heading),action=returned(x.slotId);
        td.append(heading);if(action)td.append(action);td.append(node('small',[x.specialty,x.range].filter(Boolean).join(' · ')));
       }
       for(const a of x.anesthesia||[]){
        const label=node('small','Anestesia: '+a.name+' · '+a.range),action=returned(a.slotId);
        if(action)label.append(action);td.append(label);
       }
       if(x.pending)td.append(node('small','Sin anestesia asignada'));
       if(!x.anesthesia&&x.detail)td.append(node('small',x.detail));
      }
     }
    }
    roster.append(table);
   }
  }else roster.textContent='Sin bloques registrados.';
  $('programGridBody').innerHTML=gridVisible().map(r=>'<tr><td>'+e(r.date)+'</td><td>'+e(r.room)+'</td><td>'+e(r.start)+' a '+e(r.end)+'</td><td>'+e(r.specialist)+'</td><td>'+e(r.specialty)+'</td><td>'+(canEdit()?'<button class="btn soft sm" data-block-edit="'+e(r.id)+'">Editar</button> <button class="btn soft sm" data-block-use="'+e(r.id)+'">Programar</button>':'—')+'</td></tr>').join('')||'<tr><td colspan="6">Sin bloques registrados.</td></tr>';
 }
 async function loadPublished(revision){
  const date=$('date').value,k=++revisionSeq;
  published=null;renderPublished();$('publishedMeta').textContent='Cargando…';
  try{
   const data=await hooks.api('/api/programming/publication?format=FR-CE-002&date='+encodeURIComponent(date)+(revision?'&revision='+encodeURIComponent(revision):''));
   if(k!==revisionSeq||date!==$('date').value||mode!=='published')return;
   published=data;renderPublished();
  }catch(e){if(k===revisionSeq)status(e,'error')}
 }
 function renderPublished(){
  const pub=published?.publication,e=hooks.esc;
  $('publishedRevision').innerHTML=(published?.versions||[]).map((v,i)=>'<option value="'+e(v.revision)+'" '+(v.revision===pub?.revision?'selected':'')+'>Rev. '+e(v.revision)+(i===0?' · vigente':'')+'</option>').join('');
  $('publishedRevision').disabled=!pub;
  $('publishedMeta').textContent=pub?'Emitido '+pub.issuedAt+' · '+pub.issuedBy+(pub.reason?' · '+pub.reason:''):'No hay programa publicado para esta fecha.';
  const table=$('publishedTable');let report;
  if(pub)report=window.QxProgramPrint.buildSchedule({rows:pub.rows,date:pub.date,rooms:pub.rooms,format:{...pub.format,separateRooms:false}});
  table.querySelector('thead').innerHTML=report?'<tr>'+report.head.map(x=>'<th scope="col">'+e(x)+'</th>').join('')+'</tr>':'';
  table.querySelector('tbody').innerHTML=report?report.sections.flatMap(x=>x.rows).map(row=>'<tr>'+row.map(x=>'<td>'+e(x??'')+'</td>').join('')+'</tr>').join(''):'';
  table.hidden=!pub;refresh();
 }
 async function loadPending(page=0){
  if(mode!=='registry')return;
  const n=++pendingSeq;
  $('pendingStatus').textContent='Cargando pacientes…';
  $('pendingPrev').disabled=true;$('pendingNext').disabled=true;
  $('pendingBody').replaceChildren();
  try{
   const selected=$('registryFilterStatus').value;
   const params=new URLSearchParams({page:String(page),q:$('pendingProcedure').value,cups:$('pendingCups').value,
    procedure:$('pendingProcedureName').value,specialty:$('registryFilterSpecialty').value,
    status:['pending','reschedule'].includes(selected)?selected:'all',caseStatus:['pending','reschedule','all'].includes(selected)?'':selected});
   const r=await hooks.api('/api/programming/registry?'+params);
   if(pendingSeq!==n||mode!=='registry')return;
   pending=r.rows||[];
   $('pendingStatus').textContent=pending.length?'Página '+(page+1):'No hay pacientes con esos filtros.';
   $('pendingPrev').disabled=page<=0;$('pendingNext').disabled=!r.hasMore;
   $('pendingPrev').onclick=()=>loadPending(page-1);$('pendingNext').onclick=()=>loadPending(page+1);
   const e=hooks.esc;
   const pair=(main,secondary)=>e(main||'—')+(secondary?'<br><small>'+e(secondary)+'</small>':'');
   const paths={view:'<path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z"/><circle cx="12" cy="12" r="3"/>',
    edit:'<path d="m4 20 4-.8L19 8l-3-3L5 16l-1 4Zm10-13 3 3"/>',
    schedule:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M3 10h18M8 3v4m8-4v4m-7 9 2 2 4-4"/>'};
   const action=(kind,label,attr,id)=>'<button type="button" class="btn soft sm qx-registry-icon" title="'+label+'" aria-label="'+label+'" '+attr+'="'+e(id)+'"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+paths[kind]+'</svg></button>';
   $('pendingBody').innerHTML=pending.map(c=>'<tr><td><div class="qx-registry-actions">'+
    (c.canSchedule||c.canReschedule?action('schedule',c.canReschedule?'Reprogramar':c.pendingAt?'Programar':'Cambiar horario','data-program-restore',c.id):'')+
    (c.canEditCase?action('edit','Editar','data-registry-edit',c.id):'')+
    action('view','Ver ficha','data-registry-record',c.id)+'</div></td><td>'+pair(c.paciente,[c.tipoDocumento,c.documento].filter(Boolean).join(' '))+'</td><td>'+pair(c.especialidad,c.especialista)+
    '</td><td>'+pair(c.procedimiento,c.cups)+'</td><td>'+pair(c.telefono,c.edad!==null&&c.edad!==undefined&&c.edad!==''?c.edad+' años':'')+
    '</td><td>'+pair([c.fecha,c.hora].filter(Boolean).join(' '),c.qno||[c.priorDate,c.priorTime,c.priorRoom].filter(Boolean).join(' · '))+
    '</td><td>'+pair(c.published&&c.estado==='PROGRAMADO'?'Publicado':c.estado,c.reason)+'</td></tr>').join('');
  }catch(e){if(n===pendingSeq)status(e,'error')}
 }
 function switchPanel(panel){
  mode=panel;
  $('programRegistryPage').hidden=panel!=='registry';
  document.body.classList.toggle('qx-registry-view',panel==='registry');
  $('programPrintMenu').open=false;
  $('programAgenda').hidden=panel!=='agenda';$('programGrid').hidden=panel!=='grid';$('programPublished').hidden=panel!=='published';
  $('programmingPrintControls').hidden=panel==='grid'||panel==='registry';
  if(panel==='published')loadPublished();else refresh();
  document.querySelectorAll('[data-program-tab]').forEach(x=>{const chosen=x.dataset.programTab===panel;x.classList.toggle('active',chosen);x.setAttribute('aria-pressed',String(chosen))});
  if(panel==='grid'){
   if(!$('programMonth').value)set('programMonth',dateMonth());
   $('programGridRoom').innerHTML=select('Todos los quirófanos',hooks.rooms(),$('programGridRoom').value);
   loadGrid();
  }
 }
 let accountRequest=0;
 async function openGrid(r){
  const request=++accountRequest,site=window.QxSites?.siteId();
  if(r){
   try{if(await window.QxSpecialistAvailability.checkBlock('manual',r.id))return;}
   catch(e){status(e,'error');return;}
   if(request!==accountRequest||site!==window.QxSites?.siteId())return;
  }
  const accounts=$('blockSpecialistAccount');
  accounts.replaceChildren(new Option('Ingresar nombre manualmente',''));accounts.disabled=true;
  $('blockSpecialist').closest('.field').hidden=Boolean(r?.specialistUid);$('blockSpecialty').readOnly=Boolean(r?.specialistUid);
  if(r?.specialistUid)accounts.append(new Option(r.specialist,r.specialistUid,true,true));
  $('programBlockModal').dataset.id=r?.id||'';
  set('blockDate',r?.date||($('date').value.startsWith($('programMonth').value)?$('date').value:$('programMonth').value+'-01'));
  $('blockRoom').innerHTML=select('Seleccione quirófano',hooks.rooms(),r?.room||'');
  for(const [k,v] of Object.entries({blockStart:r?.start,blockEnd:r?.end,blockSpecialist:r?.specialist,blockSpecialty:r?.specialty}))set(k,v);
  $('programBlockDelete').hidden=!r;$('blockRepeatField').hidden=Boolean(r);$('blockRepeat').checked=false;hooks.open('programBlockModal');
  try{
   const {rows}=await hooks.api('/api/programming/specialist-accounts');
   if(request!==accountRequest||site!==window.QxSites?.siteId()||!$('programBlockModal').classList.contains('show'))return;
   accounts.replaceChildren(new Option('Ingresar nombre manualmente',''),...rows.map(r=>{const o=new Option(r.name+' · '+(r.specialty||'Sin especialidad')+' ('+r.username+')',r.id);o.dataset.name=r.name;o.dataset.specialty=r.specialty||'';return o;}));
   if(r?.specialistUid&&!rows.some(x=>x.id===r.specialistUid))accounts.append(new Option(r.specialist+' · Cuenta no disponible',r.specialistUid));
   accounts.value=r?.specialistUid||'';accounts.disabled=false;accounts.dispatchEvent(new Event('change'));
  }catch(e){if(request===accountRequest)status(e,'error');}
 }
 function openRegistry(){
  if(!canEdit())return;
  $('registryBack').href=registryUrl(false);
  switchPanel('registry');
  $('pendingProcedure').focus();
  void loadPending();
 }
 const coverageFields=['eps','regimen','sisben','copago','rango'];
 let registryCoverage,caseCoverage,lookupId=0;
 function mountCoverage(prefix,anchor){
  const card=document.createElement('fieldset');
  card.className='qx-coverage';
  const title=document.createElement('legend');title.textContent='Afiliación y copago';card.append(title);
  const body=document.createElement('div');card.append(body);
  const fields={};
  function field(key,label,options){
   const wrap=document.createElement('label');wrap.className='field';
   const caption=document.createElement('span');caption.textContent=label;
   const input=document.createElement(options?'select':'input');
   input.id=prefix+key;input.autocomplete='off';
   if(options)for(const item of ['',...options])input.add(new Option(item||'Sin registrar',item));
   wrap.append(caption,input);body.append(wrap);fields[key]=input;
   return input;
  }
  const eps=field('eps','EPS');eps.placeholder='Nombre de la EPS';eps.maxLength=120;
  field('regimen','Régimen',['Contributivo','Subsidiado','Especial o de excepción','Particular','Otro']);
  field('sisben','Sisbén IV',['Sin clasificación','No aplica',...Object.entries({A:5,B:7,C:18,D:21}).flatMap(([group,n])=>Array.from({length:n},(_,i)=>group+(i+1)))]);
  const copay=field('copago','¿Aplica copago?',['Sí','No','Exento','No aplica','Por verificar']);
  const range=field('rango','Rango de copago');range.maxLength=45;range.placeholder='A, B, C u otro';
  const options=document.createElement('datalist');options.id=prefix+'ranges';range.setAttribute('list',options.id);
  for(const item of ['A','B','C'])options.append(new Option(item,item));card.append(options);
  function sync(){
   const applies=copay.value==='Sí';
   range.parentElement.hidden=!applies;range.required=applies;
   if(!applies)range.value='';
  }
  copay.addEventListener('change',sync);
  anchor.after(card);
  const values=()=>Object.fromEntries(coverageFields.map(k=>[k,fields[k].value.trim()]));
  let version=0,initial='',force=false;
  const dirty=()=>force||JSON.stringify(values())!==initial;
  function fill(a={},fromRegistry=false){
   for(const k of coverageFields)fields[k].value=a?.[k]||'';
   sync();version=a?.version||0;initial=JSON.stringify(values());force=fromRegistry;
  }
  function read(){
   return dirty()?{affiliation:{...values(),version}}:{};
  }
  fill();return {fill,read,dirty,values,eps,card,snapshot:()=>({...values(),version})};
 }
 function setupCoverage(){
  const style=document.createElement('style');
  style.textContent='.qx-coverage{grid-column:1/-1;min-width:0;margin:8px 0;padding:10px 12px 14px;border:1px solid var(--line,#d7e3e7);border-radius:12px}.qx-coverage legend{padding:0 6px;font-size:14px;font-weight:700}.qx-coverage>div{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(148px,100%),1fr));gap:10px}.qx-coverage .field{min-width:0;display:grid;gap:5px}.qx-coverage .field[hidden]{display:none!important}.qx-coverage .field>span{font-size:13px;font-weight:600}.qx-coverage :is(input,select){width:100%;min-width:0;min-height:38px}';
  style.textContent+="@media(max-width:660px){#patientModal .formgrid{grid-template-columns:repeat(2,minmax(0,1fr))!important}#patientModal .formgrid>*{min-width:0;max-width:100%;grid-column:1/-1!important}#patientModal .qx-coverage>div,#programRegistryPage .qx-coverage>div{grid-template-columns:minmax(0,1fr)}#patientModal .qx-coverage{width:100%;box-sizing:border-box}#programRegistryPage .program-fields{grid-template-columns:minmax(0,1fr)}}";
  document.head.append(style);
  registryCoverage=mountCoverage('registry_', $('registrySpecialty').closest('.program-fields'));
  caseCoverage=mountCoverage('patient_', $('fQuirurgicos').closest('.field'));
  const doc=$('fDoc');
  async function lookup(){
   const number=doc.value.trim(),token=++lookupId;
   if(!canEdit()||number.length<3||caseCoverage.dirty())return;
   try{
    const data=await hooks.api('/api/programming/patient?document='+encodeURIComponent(number));
    if(token!==lookupId||number!==doc.value.trim()||caseCoverage.dirty()||!canEdit())return;
    caseCoverage.fill(data.patient?.affiliation);
   }catch(error){if(token===lookupId)status(error,'error');}
  }
  doc.addEventListener('input',()=>{lookupId++;caseCoverage.fill();});
  doc.addEventListener('change',lookup);
  window.QxAffiliation={
   fill(row){
    lookupId++;caseCoverage.fill(row.affiliation);
    caseCoverage.card.hidden=!canEdit();
    if(row.documento&&!row.affiliation)void lookup();
   },
   read:()=>canEdit()?caseCoverage.read():{}
  };
 }
 function fillRegistry(p){
  registryCoverage.fill(p?.affiliation);
  set('registryDocumentType',p?.documentType);set('registryName',p?.name);set('registryPhone',p?.phone);
  set('registryAge',p?.age);set('registrySex',p?.sex);set('registrySpecialty',p?.specialty);
  $('programPatientStatus').textContent=p?'Ficha encontrada.':'No hay ficha para ese documento.';
 }
 function registryPayload(){return {...registryCoverage.read(),document:$('registryDocument').value.trim(),documentType:$('registryDocumentType').value,
  name:$('registryName').value.trim(),phone:$('registryPhone').value.trim(),age:$('registryAge').value,
  sex:$('registrySex').value,specialty:$('registrySpecialty').value.trim()}}
 async function lookupRegistry(document){
  const r=await hooks.api('/api/programming/patient?document='+encodeURIComponent(document));
  if(mode==='registry'&&$('registryDocument').value.trim()===document)fillRegistry(r.patient);
 }
 let moveRead=0;
 async function moveRooms(){
  const dest=$('moveSite').value,cur=window.QxSites?.siteId(),other=dest&&dest!==cur,k=++moveRead;
  const p=$('programMoveModal')._record;
  $('moveSiteReasonField').hidden=!other;
  $('qxMoveDuration').hidden=other||!p?.pendingAt;
  if(!other){
   $('moveRoom').innerHTML=select('Seleccione quirófano',hooks.rooms(),String(p?.qno||p?.priorRoom||'').toUpperCase());return;
  }
  $('moveRoom').innerHTML=select('Cargando quirófanos…',[]);
  try{
   const r=await hooks.api('/api/sites/rooms?id='+encodeURIComponent(dest));
   if(k===moveRead)$('moveRoom').innerHTML=select('Seleccione quirófano',r.qnos||[]);
  }catch(e){if(k===moveRead){$('moveRoom').innerHTML=select('Sin quirófanos',[]);status(e,'error')}}
 }
 async function viewRegistry(button,id){
  if(!canEdit()||button.disabled||recordDialog.open)return;
  button.disabled=true;
  const session=currentSession,n=pendingSeq,site=window.QxSites?.siteId();
  const current=()=>currentSession===session&&mode==='registry'&&pendingSeq===n&&site===window.QxSites?.siteId();
  const content=recordDialog.querySelector('[data-record-content]');
  const el=(tag,value)=>{const node=document.createElement(tag);if(value!==undefined)node.textContent=value;return node;};
  try{
   const {case:c}=await hooks.api('/api/programming/registry-case?'+new URLSearchParams({id,view:'1'}));
   if(!current()||c?.id!==id)return;
   const section=(title,fields)=>{
    const group=el('section');group.append(el('h4',title));const dl=el('dl');dl.className='qx-case-details';
    for(const [key,value] of fields){const field=el('div');field.append(el('dt',key),el('dd',value||'—'));dl.append(field);}
    group.append(dl);return group;
   };
   const date=(day,hour)=>[day,hour].filter(Boolean).join(' · ');
   const procedures=(c.procedimientosAdicionales||[]).map(p=>[p.cups,p.procedimiento,p.lateralidad].filter(Boolean).join(' · ')).join('\n');
   const requirements=(c.requerimientos||[]).map(r=>[r.type,r.description,r.quantity,r.destination].filter(Boolean).join(' · ')).join('\n');
   const files=el('section'),fileList=el('div');fileList.setAttribute('aria-live','polite');files.append(el('h4','Documentos adjuntos'),fileList);
   content.replaceChildren(
    section('Identificación',[['Nombre',c.paciente],['Documento',[c.tipoDocumento,c.documento].filter(Boolean).join(' ')],['Teléfono',c.telefono],['Edad',c.edad],['Sexo',c.sexo],['Asegurador',c.asegurador]]),
    section('Afiliación y copago',[['EPS',c.affiliation?.eps],['Régimen',c.affiliation?.regimen],['Sisbén IV',c.affiliation?.sisben],['Aplica copago',c.affiliation?.copago],...(c.affiliation?.copago==='Sí'?[['Rango de copago',c.affiliation.rango]]:[])]),
    section('Información clínica',[
     ['Alergias',c.estadoAlergias==='SI'?(c.alergias||'Confirmadas, sin detalle'):c.estadoAlergias==='NO'?'No refiere':c.estadoAlergias==='DESCONOCIDAS'?'Se desconoce':'Sin registrar'],
     ['Antecedentes patológicos',c.antecedentesPatologicos||'Sin registrar'],['Antecedentes quirúrgicos',c.antecedentesQuirurgicos||'Sin registrar']]),
    section('Cirugía',[['CUPS',c.cups],['Procedimiento',c.procedimiento],['Lateralidad',c.lateralidad],['Procedimientos adicionales',procedures],['Especialidad',c.especialidad],['Especialista',c.especialista],['Quirófano',c.qno],['Fecha y hora',date(c.fecha,c.hora)],['Hora de ingreso',c.horaIngreso],['Tiempo estimado',c.tiempoQx?c.tiempoQx+' min':''],['Tipo de atención',c.tipoAtencion],['Cama / ubicación',c.cama],['Ayudante quirúrgico',c.ayudante],['Estado',c.estado],['Motivo de cancelación',c.motivoCancelacion],['Cita postoperatoria',date(c.fechaCitaPop,c.horaCitaPop)],['Observaciones',c.observaciones]]),
    section('Requerimientos',[['Detalle',requirements],['Insumos',c.insumos],['Equipos',c.equipos],['Instrumental',c.instrumental],['Casa comercial',c.casaComercial]]),
    files);
   recordDialog.showModal();
   void window.QxProgramMaterials.loadCaseFiles(id,fileList,()=>current()&&recordDialog.open&&content.contains(fileList));
  }catch(error){if(current())status(error,'error');}
  finally{button.disabled=false;}
 }
 async function editRegistry(button,id){
  if(!canEdit()||button.disabled)return;
  const session=currentSession,n=pendingSeq,site=window.QxSites?.siteId();
  button.disabled=true;
  try{
   const r=await hooks.api('/api/programming/registry-case?id='+encodeURIComponent(id));
   if(currentSession===session&&mode==='registry'&&pendingSeq===n&&site===window.QxSites?.siteId()&&r.case?.id===id)hooks.editPatient(id,r.case);
  }catch(error){if(currentSession===session&&mode==='registry'&&pendingSeq===n)status(error,'error');}
  finally{button.disabled=false;}
 }
 function openMove(id,fromRegistry=false){
  const p=(fromRegistry?pending:hooks.rows()).find(x=>x.id===id);
  if(!canEdit()||!p||(fromRegistry?!(p.canSchedule||p.canReschedule):p.estado!=='PROGRAMADO'))return;
  $('programMoveTitle').textContent=p.canReschedule?'Reprogramar caso':fromRegistry&&p.pendingAt?'Programar caso':'Cambiar horario';
  $('programMoveSave').textContent=p.canReschedule?'Reprogramar':fromRegistry&&p.pendingAt?'Programar':'Guardar horario';
  $('programMoveModal')._record=p;$('programMoveLabel').textContent=p.paciente+' · '+[p.fecha||p.priorDate,p.hora||p.priorTime].filter(Boolean).join(' · ');
  set('moveDate',p.fecha||$('date').value);set('moveHour',String(p.hora||p.priorTime||'').slice(0,5));
  const sites=(window.QxSites?.sites()||[]).filter(s=>!(p.legacyPending||p.canReschedule)||s.id===window.QxSites?.siteId());
  $('moveSiteField').hidden=sites.length<2;
  $('moveSite').replaceChildren(...(window.QxSites?.options(sites,window.QxSites.siteId())||[]));
  const d=Number(p.tiempoQx)||0;set('moveDurationHours',d?Math.floor(d/60):'');set('moveDurationMinutes',d?d%60:'');
  set('moveSiteReason','');moveRooms();
  hooks.open('programMoveModal');return true;
 }
 function clear(){
  formatSession++;
  const editor=$('qx-print-dialog');if(editor?.open)editor.close();
  if(recordDialog?.open)recordDialog.close();
  sequence++;revisionSeq++;pendingSeq++;pending=[];grid=[];format={};published=null;
  $('pendingBody').innerHTML="";$('pendingStatus').textContent="";set('pendingProcedure','');set('pendingProcedureName','');set('pendingCups','');mode="agenda";
  $('publishedTable').querySelector('thead').innerHTML="";$('publishedTable').querySelector('tbody').innerHTML="";$('publishedMeta').textContent="";$('publishedRevision').replaceChildren();
  for(const id of ['programGridBody','programGridStatus','programMoveLabel','programPatientStatus'])$(id).textContent='';
  lookupId++;registryCoverage?.fill();caseCoverage?.fill();
  for(const id of [...registryFields,'registryFilterSpecialty','programGridSpecialist','programMonth'])set(id,'');
  set('registryFilterStatus','all');$('programRegistryPage').hidden=true;document.body.classList.remove('qx-registry-view');
  $('programMoveModal')._record=null;
  window.QxProgramPrint?.clear();
  window.QxProgramMaterials?.clear();
  window.QxOrderReader?.clear?.();
 }
 function refresh(){
  permissions();print?.refresh();
  const url=new URL(location.href),id=url.searchParams.get('moveCase');
  if(id&&hooks.loaded()&&canEdit()&&$('view-programacion').classList.contains('active')&&$('date').value===url.searchParams.get('day')){
   url.searchParams.delete('moveCase');history.replaceState(history.state,'',url);
   if(!openMove(id))status('El paciente ya no está programado para esta fecha.','error');
  }
 }
 function mountFormatSettings(){
  const nav=$('configSubnav');
  if(!nav||$('config-formatos'))return;
  const tab=document.createElement('button');tab.type='button';tab.dataset.config='formatos';tab.hidden=true;tab.textContent='Formatos institucionales';
  nav.append(tab);
  const panel=document.createElement('div');panel.id='config-formatos';panel.className='config-panel';
  const card=document.createElement('section');card.className='panel';
  const title=document.createElement('h3');title.textContent=tab.textContent;
  const edit=document.createElement('button');edit.type='button';edit.className='btn soft';edit.textContent='Editar formatos';
  const note=document.createElement('p');note.setAttribute('role','status');
  card.append(title,edit,note);panel.append(card);nav.after(panel);
  edit.onclick=async()=>{
   if(edit.disabled||hooks.role()!=='SUPERADMIN')return;
   const session=formatSession,valid=()=>session===formatSession&&hooks.role()==='SUPERADMIN';
   edit.disabled=true;note.textContent='';
   try{
    const result=await hooks.api('/api/programming/format');
    if(!valid()||!panel.classList.contains('active'))return;
    if(!result.canConfigure)throw Error('No tienes permiso para editar los formatos.');
    window.QxProgramPrint.editFormat(result.format,async cfg=>{
     if(!valid())throw Error('Inicia sesión para editar los formatos.');
     const saved=await post('format',cfg);
     if(valid()){format=saved.format;refresh();if(hooks.alert)hooks.alert('Formatos guardados.','success');else note.textContent='Formatos guardados.';}
    });
   }catch(error){if(valid()){if(hooks.alert)hooks.alert(error,'error');else note.textContent=error.message||'No se pudieron cargar los formatos.';}}
   finally{edit.disabled=false;}
  };
 }
 function mount(o){
  hooks=o;
  setupCoverage();
  mountFormatSettings();
  const registry=document.createElement('section');registry.id='programRegistryPage';registry.className='panel';registry.hidden=true;
  registry.append($('programPatientModal').querySelector('.modal-card'));$('view-programacion').append(registry);
  const registryStyle=document.createElement('style');
  registryStyle.textContent='.qx-registry-view #view-programacion>.program-heading,.qx-registry-view #view-programacion>.program-tabs{display:none!important}#programRegistryPage>.modal-card{width:100%;max-width:none;border:0;box-shadow:none;padding:0;background:transparent}#programRegistryPage .program-fields{margin:.6rem 0}#programRegistryPage #programPending{margin-bottom:1.5rem}#programRegistryPage .table-wrap{overflow:auto}#programRegistryPage .table-wrap th{white-space:nowrap}.qx-registry-actions{display:flex;gap:.22rem;align-items:center;white-space:nowrap}.qx-registry-actions .qx-registry-icon{display:inline-grid;place-items:center;width:34px;height:34px;padding:0} .qx-registry-icon:focus-visible{outline:2px solid var(--primary);outline-offset:2px}';
  registryStyle.textContent+='#qxRegistryRecord{width:min(900px,94vw);max-height:90vh;border:1px solid currentColor;border-radius:12px;background:var(--card,#fff);color:inherit;padding:1rem}#qxRegistryRecord h4{margin-bottom:.35rem}.qx-case-details{display:grid;grid-template-columns:repeat(auto-fit,minmax(13rem,1fr));gap:.45rem .75rem;margin:.35rem 0 .85rem}.qx-case-details dt{font-weight:700}.qx-case-details dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.qx-case-file-list{padding:0;margin:.35rem 0;list-style:none}.qx-case-file-list li{display:flex;align-items:center;flex-wrap:wrap;gap:.45rem;margin:.3rem 0;overflow-wrap:anywhere}.qx-case-file-list li span{flex:1 1 13rem}';
  document.head.append(registryStyle);
  recordDialog=document.createElement('dialog');recordDialog.id='qxRegistryRecord';recordDialog.setAttribute('aria-labelledby','qxRegistryRecordTitle');
  recordDialog.innerHTML='<header class="modal-head"><h3 id="qxRegistryRecordTitle">Ficha del paciente</h3><form method="dialog"><button class="btn soft sm">Cerrar</button></form></header><div data-record-content></div>';
  recordDialog.onclose=()=>recordDialog.querySelector('[data-record-content]').replaceChildren();
  document.body.append(recordDialog);
  window.QxProgramMaterials.mount({api:hooks.api,alert:hooks.alert,open:hooks.open,close:hooks.close,format:()=>format,canEdit});
  print=window.QxProgramPrint.mount({
   getRows:()=>mode==="published"?published?.publication?.rows??null:hooks.loaded()?hooks.rows():null,
   getDate:()=>$('date').value,getRooms:()=>mode==='published'?published?.publication?.rooms??[]:hooks.rooms(),
   canPrint:()=>mode!=='grid'&&(mode!=='published'||Boolean(published?.publication))&&(hooks.can('PROGRAMACION_VER')||canEdit()),
   getFormat:()=>mode==='published'?published?.publication?.format??{}:{...format,issueLabel:'BORRADOR · No vigente'},
   getSession:()=>mode==='published'?published:currentSession,printTemplate:window.QxProgramPrintTemplate,onPrint:payload=>post('print',payload)
  });
  document.querySelectorAll('[data-program-tab]').forEach(b=>b.onclick=()=>switchPanel(b.dataset.programTab));
  $('pendingSearch').onsubmit=e=>{e.preventDefault();loadPending()};
  $('registryFilterStatus').onchange=()=>loadPending();
  $('pendingBody').onclick=e=>{
   const restore=e.target.closest('[data-program-restore]');if(restore)return openMove(restore.dataset.programRestore,true);
   const edit=e.target.closest('[data-registry-edit]');if(edit){void editRegistry(edit,edit.dataset.registryEdit);return;}
   const use=e.target.closest('[data-registry-record]');
   if(use)void viewRegistry(use,use.dataset.registryRecord);
  };
  document.addEventListener('pointerdown',e=>{const menu=$('programPrintMenu');if(!menu.contains(e.target))menu.open=false});
  $('publishedRevision').onchange=()=>loadPublished($('publishedRevision').value);
  $('programPublish').onclick=confirmWorking('programPublish',async()=>{
   const date=$('date').value,session=currentSession;
   if(!hooks.loaded())throw Error('Espera a que cargue el borrador.');
   const d=await hooks.api('/api/programming/publication?date='+encodeURIComponent(date));
   if(session!==currentSession||date!==$('date').value||mode!=='agenda'||!canEdit())return;
   const r=await post('publication',{date,expectedRevision:d.versions[0]?.revision||0});
   if(session!==currentSession)return;
   if(date===$('date').value&&mode==='agenda')switchPanel('published');
   status('Programa publicado. Rev. '+r.revision+'.');
  });
  $('programRegistryFind').onclick=confirmWorking('programRegistryFind',()=>lookupRegistry($('registryDocument').value.trim()));
  $('registryDocument').oninput=()=>{fillRegistry(null);$('programPatientStatus').textContent='';};
  $('programRegistrySave').onclick=confirmWorking('programRegistrySave',async()=>{
   const r=await post('patient',registryPayload());
   if($('registryDocument').value.trim()===r.patient.document)fillRegistry(r.patient);status('Ficha guardada.');
  });
  $('programRegistryUse').onclick=()=>{
   const p=registryPayload();
   if(!p.document||!p.name)return status('Busca o diligencia la ficha.','error');
   hooks.newPatient();
   caseCoverage.fill(registryCoverage.snapshot(),Boolean(p.affiliation));
   for(const [k,v] of Object.entries({fTipoDocumento:p.documentType,fDoc:p.document,fPaciente:p.name,fTel:p.phone,fSexo:p.sex,fEdad:p.age,fEsp:p.specialty}))set(k,v);
  };
  const accountSelect=document.createElement('select');accountSelect.id='blockSpecialistAccount';
  const accountLabel=document.createElement('label');accountLabel.className='field';accountLabel.textContent='Seleccionar especialista';accountLabel.append(accountSelect);
  $('blockSpecialist').closest('.field').after(accountLabel);
  accountSelect.onchange=()=>{
   const option=accountSelect.selectedOptions[0],linked=Boolean(option?.value);
   if(linked&&option.dataset.name){set('blockSpecialist',option.dataset.name);set('blockSpecialty',option.dataset.specialty);}
   $('blockSpecialist').closest('.field').hidden=linked;
   $('blockSpecialty').readOnly=linked;
  };
  const manage=$('qxManageBlocks'),gridPanel=$('programGrid'),filters=$('programGridBody').closest('.table-wrap');
  manage.append($('programAddBlock'),filters);
  for(const id of ['programGridRoom','programGridSpecialist','programPrintGrid','programPrintAnesthesia','programPrintConsolidated','programTemplateGrid']){
   const control=$(id);if(control.closest('label'))control.closest('label').hidden=true;else control.hidden=true;
  }
  const style=document.createElement('style');style.textContent='.qx-screen-roster{min-width:100%;width:max-content}.qx-screen-roster thead th{position:sticky;top:0;background:var(--surface,#fff);z-index:1}.qx-screen-roster td{min-width:7rem;vertical-align:top}.qx-screen-roster td small{display:block;white-space:normal;margin:2px 0}.qx-screen-roster tbody th{position:sticky;left:0;background:var(--surface,#fff)}#qxMonthlyRoster{max-height:65vh;overflow:auto}#qxManageBlocks{margin-top:.6rem}#qxManageBlocks>summary{cursor:pointer}#programTemplateGrid{display:none}';document.head.append(style);
  $('programMonth').onchange=loadGrid;
  $('programGridRoom').onchange=renderGrid;
  $('programGridSpecialty').onchange=renderGrid;
  $('programGridSpecialist').oninput=renderGrid;
  $('programAddBlock').onclick=()=>openGrid();
  const printRoster=view=>()=>{
   const month=$('programMonth').value;if(!month)return;
   const rows=view==='specialty'?gridVisible():grid;
   window.QxProgramPrint.printReport(window.QxApprovedFormats.malla({rows,month,format,rooms:hooks.rooms(),view:view==='specialty'&&window.QxApprovedFormats.isAnesthesia($('programGridSpecialty').value)?'anesthesia':view,specialty:$('programGridSpecialty').value}));
   post('print',{mode:'grid',ref:month}).catch(()=>{});
  };
  $('programPrintGrid').onclick=printRoster('specialty');
  $('programPrintAnesthesia').onclick=printRoster('anesthesia');
  $('programPrintConsolidated').onclick=printRoster('consolidated');
  $('programTemplateGrid').onclick=confirmWorking('programTemplateGrid',async()=>{
   const month=$('programMonth').value,session=currentSession;
   await window.QxProgramPrintTemplate(window.QxProgramPrint.buildGrid({rows:gridVisible(),month,format}),{...format,template:format.gridTemplate},{isCurrent:()=>currentSession===session&&$('programMonth').value===month});
   if(currentSession===session)await post('print',{mode:'grid',ref:month});
  });
  $('programGridBody').addEventListener('click',e=>{
   const target=e.target.closest('[data-block-edit],[data-block-use]');
   if(!target)return;
   const r=grid.find(x=>x.id===(target.dataset.blockEdit||target.dataset.blockUse));if(!r)return;
   if(target.dataset.blockEdit)return openGrid(r);
   if(window.QxApprovedFormats.isAnesthesia(r.specialty)){status('Este bloque corresponde a anestesia. Se asocia a los casos de ese quirófano.');return}
   hooks.newPatient();
   for(const [k,v] of Object.entries({fFecha:r.date,fHora:r.start,fQno:r.room,fMed:r.specialist,fEsp:r.specialty}))set(k,v);
   window.QxCups?.fromSlot();
  });
  $('programBlockSave').onclick=confirmWorking('programBlockSave',async()=>{
   const date=$('blockDate').value;
   const id=$('programBlockModal').dataset.id;
   if(id&&await window.QxSpecialistAvailability.checkBlock('manual',id))return;
   await post('grid',{id,date,room:$('blockRoom').value,start:$('blockStart').value,end:$('blockEnd').value,specialist:$('blockSpecialist').value,specialistUid:$('blockSpecialistAccount').value,specialty:$('blockSpecialty').value,repeatWeekly:$('blockRepeat').checked});
   hooks.close('programBlockModal');set('programMonth',date.slice(0,7));await loadGrid();status('Bloque guardado.');
  });
  $('programBlockDelete').onclick=confirmWorking('programBlockDelete',async()=>{
   if(await window.QxSpecialistAvailability.checkBlock('manual',$('programBlockModal').dataset.id))return;
   if(!window.confirm('¿Eliminar este bloque de la malla? No se eliminan pacientes.'))return;
   await post('grid',{action:'delete',id:$('programBlockModal').dataset.id});hooks.close('programBlockModal');await loadGrid();status('Bloque eliminado.');
  });
  $('progBody').addEventListener('click',async e=>{
   const move=e.target.closest('[data-program-move]'),withdraw=e.target.closest('[data-program-withdraw]');
   const edit=e.target.closest('[data-program-edit]'),cancel=e.target.closest('[data-program-cancel]'),basket=e.target.closest('[data-program-basket]');
   if(edit?.dataset.programEdit){hooks.editPatient(edit.dataset.programEdit);return;}
   if(cancel){window.openCancel?.(cancel.dataset.programCancel);return;}
   if(basket){window.QxBaskets?.caseDialog(basket.dataset.programBasket);return;}
   const send=e.target.closest('[data-program-send]');
   if(send){const id=send.dataset.programSend;window.QxProgramMaterials.chooseDelivery(id,hooks.rows().find(x=>x.id===id));return;}
   const mat=e.target.closest('[data-program-materials]');if(mat){const id=mat.dataset.programMaterials;window.QxProgramMaterials.edit(id,hooks.rows().find(x=>x.id===id));return}
   if(move){openMove(move.dataset.programMove);return}
   const p=withdraw&&hooks.rows().find(x=>x.id===withdraw.dataset.programWithdraw);
   if(!p||p.estado!=='PROGRAMADO')return;
   const modal=$('programWithdrawModal'),button=$('programWithdrawConfirm'),field=$('withdrawReasonField');
   modal._record=p;modal._requiresReason=false;
   $('programWithdrawLabel').textContent=p.paciente+' · '+p.fecha+' '+p.hora;
   set('withdrawReason','');field.hidden=true;button.disabled=true;
   $('programWithdrawStatus').textContent='Comprobando el programa…';hooks.open('programWithdrawModal');
   try{
    const data=await hooks.api('/api/programming/pending?id='+encodeURIComponent(p.id));
    if(modal._record!==p)return;
    modal._requiresReason=data.requiresReason===true;
    field.hidden=!modal._requiresReason;
    $('programWithdrawStatus').textContent=modal._requiresReason?'Este caso figura en el programa publicado.':'';
    button.disabled=false;
   }catch(error){if(modal._record===p)status(error,'error');}
  });
  $('programWithdrawConfirm').onclick=confirmWorking('programWithdrawConfirm',async()=>{
   const modal=$('programWithdrawModal'),p=modal._record;if(!p)return;
   const reason=$('withdrawReason').value.trim(),message=$('programWithdrawStatus');
   if(modal._requiresReason&&!reason){message.textContent='Indica el motivo del retiro.';$('withdrawReason').focus();return;}
   try{
    await post('pending',{id:p.id,originalDate:p.fecha,originalTime:p.hora,originalRoom:p.qno,...(reason?{reason}:{})});
   }catch(error){
    message.textContent=error.message;
    if(!modal._requiresReason&&/programa publicado/i.test(error.message)){
     modal._requiresReason=true;$('withdrawReasonField').hidden=false;$('withdrawReason').focus();
    }
    return;
   }
   hooks.close('programWithdrawModal');await hooks.reload();status('Paciente enviado a Base de pacientes.');
  });
  $('moveSite').onchange=moveRooms;
  $('programMoveSave').onclick=confirmWorking('programMoveSave',async()=>{
   const p=$('programMoveModal')._record;if(!p)return;
   const target=$('moveSite').value,transfer=target&&target!==window.QxSites?.siteId();
   let duration={};
   if(p.pendingAt&&!transfer){
    const h=$('moveDurationHours'),m=$('moveDurationMinutes'),total=Number(h.value)*60+Number(m.value);
    if(!h.validity.valid||!m.validity.valid||!Number.isInteger(total)||total<1||total>1440)throw Error('Indica la duración de la cirugía en horas y minutos.');
    duration={tiempoQx:total};
   }
   const res=await post(transfer?'transfer':p.canReschedule?'reschedule':p.pendingAt?'restore':'move',{...duration,id:p.id,pendingAt:p.pendingAt,originalDate:p.fecha,originalTime:p.hora,originalRoom:p.qno,date:$('moveDate').value,time:$('moveHour').value,room:$('moveRoom').value,target,reason:$('moveSiteReason').value});
   hooks.close('programMoveModal');
   if(!transfer)set('date',$('moveDate').value);
   if(mode==='registry')await loadPending();else{switchPanel('agenda');await hooks.reload();}status(transfer?'Caso trasladado a '+res.site.name+'.':p.canReschedule?'Caso reprogramado. Publica el programa para que aparezca en Operativo.':p.pendingAt||mode==='registry'?'Caso programado.':'Horario actualizado.');
  });
  refresh();
 }
 let currentSession=null;
 window.QxProgrammingWorkspace={mount,refresh,showPending:()=>window.location.assign(registryUrl()),reloadRegistry:()=>mode==='registry'?loadPending():undefined,reloadGrid:loadGrid,clear(){clear();currentSession=null},enter(s){refresh();if(currentSession!==s){currentSession=s;readFormat();if(registryView()&&canEdit())openRegistry();else switchPanel('agenda')}else if(mode==='published'&&published?.publication?.date!==$('date').value){loadPublished()}}};
})();
