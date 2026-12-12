(() => {
 "use strict";
 let hooks,grid=[],format={},sequence=0,mode="agenda",published=null,revisionSeq=0,pending=[],pendingSeq=0;
 const $=id=>document.getElementById(id);
 const select=(label,values,selected="")=>[["",label],...values.map(v=>[v,v])].map(([v,k])=>'<option value="'+hooks.esc(v)+'" '+(v===selected?'selected':'')+'>'+hooks.esc(k)+'</option>').join('');
 const set=(id,v)=>{$(id).value=v??''};
 const post=(action,payload)=>hooks.api('/api/programming/'+action,{method:'POST',body:JSON.stringify(payload)});
 const status=(message,kind)=>hooks.alert(message,kind||'success');
 const canEdit=()=>hooks.can('PROGRAMACION_EDITAR');
 const confirmWorking=(id,fn)=>async()=>{let b=$(id);if(b.disabled)return;b.disabled=true;try{await fn()}catch(e){status(e.message,'error')}finally{b.disabled=false}};
 function permissions(){
  document.querySelectorAll('[data-program-edit]').forEach(x=>x.hidden=!canEdit());
  $('newPatient').hidden=mode==='published';
  $('programRegistryBtn').hidden=!canEdit()||mode==='published';
  $('programTemplateGrid').hidden=!format.gridTemplate;
  const day=$('date').value;
  $('programPublish').hidden=!canEdit()||mode!=='agenda';
  $('newPatient').hidden=mode!=='agenda';
  $('programPrintMenu').hidden=!['agenda','published'].includes(mode)||(mode==='published'&&!published?.publication);
 }
 function dateMonth(){return $('date').value.slice(0,7)}
 async function readFormat(){
  try{const r=await hooks.api('/api/programming/format');format=r.format??{};refresh()}catch(e){status(e.message,'error')}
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
  }catch(e){if(current===sequence){grid=[];renderGrid();$('programGridStatus').textContent=e.message}}
 }
 function gridVisible(){
  const specialty=$('programGridSpecialty').value,room=$('programGridRoom').value,sp=$('programGridSpecialist').value.toLocaleUpperCase('es-CO').trim();
  return grid.filter(r=>(!specialty||(r.specialty||'Sin especialidad')===specialty)&&(!room||r.room===room)&&(!sp||r.specialist.toLocaleUpperCase('es-CO').includes(sp)));
 }
 function renderGrid(){
  const e=hooks.esc,roster=$('qxMonthlyRoster'),month=$('programMonth').value,selection=$('programGridSpecialty').value;
  roster.replaceChildren();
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
       if(x.heading)td.append(node('strong',x.heading),node('small',[x.specialty,x.range].filter(Boolean).join(' · ')));
       for(const a of x.anesthesia||[])td.append(node('small','Anestesia: '+a.name+' · '+a.range));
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
  }catch(e){if(k===revisionSeq)$('publishedMeta').textContent=e.message}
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
  const n=++pendingSeq;
  $('pendingStatus').textContent='Cargando…';
  $('pendingPrev').disabled=true;$('pendingNext').disabled=true;
  try{
   const params=new URLSearchParams({page:String(page),procedure:$('pendingProcedure').value,cups:$('pendingCups').value});
   const r=await hooks.api('/api/programming/pending?'+params);
   if(pendingSeq!==n||mode!=='pending')return;
   pending=r.rows||[];
   const e=hooks.esc;
   $('pendingStatus').textContent=pending.length?'Página '+(page+1):'No hay casos pendientes con esos filtros.';
   $('pendingPrev').disabled=page<=0;$('pendingNext').disabled=!r.hasMore;
   $('pendingPrev').onclick=()=>loadPending(page-1);$('pendingNext').onclick=()=>loadPending(page+1);
   $('pendingBody').innerHTML=pending.map(c=>'<tr><td>'+e(c.paciente)+'<br><small>'+e(c.documento)+'</small></td><td>'+e(c.procedimiento)+'</td><td>'+e(c.cups||'—')+'</td><td>'+e([c.priorDate,c.priorTime,c.priorRoom].filter(Boolean).join(' · '))+'</td><td>'+e(c.reason)+'</td><td>'+(canEdit()?'<button class="btn soft sm" data-program-restore="'+e(c.id)+'">Volver a programar</button>':'—')+'</td></tr>').join('');
  }catch(e){if(n===pendingSeq)$('pendingStatus').textContent=e.message}
 }
 function switchPanel(panel){
  mode=panel;
  $('programPrintMenu').open=false;
  $('programAgenda').hidden=panel!=='agenda';$('programGrid').hidden=panel!=='grid';$('programPublished').hidden=panel!=='published';
  $('programmingPrintControls').hidden=panel==='grid';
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
  }catch(e){if(request===accountRequest)status(e.message,'error');}
 }
 function openRegistry(){
  if(!canEdit())return;
  for(const k of ['registryDocument','registryName','registryPhone','registrySex'])set(k,'');
  $('programPatientStatus').textContent='';set('pendingProcedure','');set('pendingCups','');hooks.open('programPatientModal');$('registryDocument').focus();void loadPending();
 }
 function fillRegistry(p){
  set('registryName',p?.name);set('registryPhone',p?.phone);set('registrySex',p?.sex);
  $('programPatientStatus').textContent=p?'Ficha encontrada.':'No hay ficha para ese documento.';
 }
 function registryPayload(){return {document:$('registryDocument').value.trim(),name:$('registryName').value.trim(),phone:$('registryPhone').value.trim(),sex:$('registrySex').value}}
 let moveRead=0;
 async function moveRooms(){
  const dest=$('moveSite').value,cur=window.QxSites?.siteId(),other=dest&&dest!==cur,k=++moveRead;
  const p=$('programMoveModal')._record;
  $('moveSiteReasonField').hidden=!other;
  if(!other){
   $('moveRoom').innerHTML=select('Seleccione quirófano',hooks.rooms(),String(p?.qno||p?.priorRoom||'').toUpperCase());return;
  }
  $('moveRoom').innerHTML=select('Cargando quirófanos…',[]);
  try{
   const r=await hooks.api('/api/sites/rooms?id='+encodeURIComponent(dest));
   if(k===moveRead)$('moveRoom').innerHTML=select('Seleccione quirófano',r.qnos||[]);
  }catch(e){if(k===moveRead){$('moveRoom').innerHTML=select('Sin quirófanos',[]);status(e.message,'error')}}
 }
 function openMove(id,fromRegistry=false){
  const p=(fromRegistry?pending:hooks.rows()).find(x=>x.id===id);
  if(!p||(!fromRegistry&&p.estado!=='PROGRAMADO'))return;
  if(fromRegistry)hooks.close('programPatientModal');
  $('programMoveTitle').textContent=p.pendingAt?'Volver a programar':'Reprogramar caso';
  $('programMoveModal')._record=p;$('programMoveLabel').textContent=p.paciente+' · '+[p.fecha||p.priorDate,p.hora||p.priorTime].filter(Boolean).join(' · ');
  set('moveDate',p.fecha||$('date').value);set('moveHour',String(p.hora||p.priorTime||'').slice(0,5));
  const sites=window.QxSites?.sites()||[];
  $('moveSiteField').hidden=sites.length<2;
  $('moveSite').replaceChildren(...(window.QxSites?.options(sites,window.QxSites.siteId())||[]));
  set('moveSiteReason','');moveRooms();
  hooks.open('programMoveModal');
 }
 function clear(){
  sequence++;revisionSeq++;pendingSeq++;pending=[];grid=[];format={};published=null;
  $('pendingBody').innerHTML="";$('pendingStatus').textContent="";set('pendingProcedure','');set('pendingCups','');mode="agenda";
  $('publishedTable').querySelector('thead').innerHTML="";$('publishedTable').querySelector('tbody').innerHTML="";$('publishedMeta').textContent="";$('publishedRevision').replaceChildren();
  for(const id of ['programGridBody','programGridStatus','programMoveLabel','programPatientStatus'])$(id).textContent='';
  for(const id of ['registryDocument','registryName','registryPhone','registrySex','programGridSpecialist','programMonth'])set(id,'');
  $('programMoveModal')._record=null;
  window.QxProgramPrint?.clear();
  window.QxProgramMaterials?.clear();
  window.QxOrderReader?.clear?.();
 }
 function refresh(){
  permissions();print?.refresh();
 }
 function mount(o){
  hooks=o;
  window.QxProgramMaterials.mount({api:hooks.api,alert:hooks.alert,open:hooks.open,close:hooks.close,format:()=>format,canEdit});
  print=window.QxProgramPrint.mount({
   getRows:()=>mode==="published"?published?.publication?.rows??null:hooks.loaded()?hooks.rows():null,
   getDate:()=>$('date').value,getRooms:()=>mode==='published'?published?.publication?.rooms??[]:hooks.rooms(),
   canPrint:()=>mode!=='grid'&&(mode!=='published'||Boolean(published?.publication))&&(hooks.can('PROGRAMACION_VER')||canEdit()),
   canEdit:()=>mode==='agenda'&&hooks.role()==='SUPERADMIN',
   getFormat:()=>mode==='published'?published?.publication?.format??{}:{...format,issueLabel:'BORRADOR · No vigente'},
   saveFormat:async cfg=>{const r=await post('format',cfg);format=r.format;refresh()},
   getSession:()=>mode==='published'?published:currentSession,printTemplate:window.QxProgramPrintTemplate,onPrint:payload=>post('print',payload)
  });
  document.querySelectorAll('[data-program-tab]').forEach(b=>b.onclick=()=>switchPanel(b.dataset.programTab));
  $('pendingSearch').onsubmit=e=>{e.preventDefault();loadPending()};
  $('pendingBody').onclick=e=>{const b=e.target.closest('[data-program-restore]');if(b)openMove(b.dataset.programRestore,true)};
  document.addEventListener('pointerdown',e=>{const menu=$('programPrintMenu');if(!menu.contains(e.target))menu.open=false});
  $('publishedRevision').onchange=()=>loadPublished($('publishedRevision').value);
  $('programPublish').onclick=confirmWorking('programPublish',async()=>{
   const date=$('date').value;
   if(!hooks.loaded())throw Error('Espere a que cargue el borrador.');
   const d=await hooks.api('/api/programming/publication?date='+encodeURIComponent(date));
   if(date!==$('date').value||mode!=='agenda'||!canEdit())return;
   const revision=d.versions[0]?.revision||0;
   $('programPublishModal')._snapshot={date,revision};
   $('programPublishTitle').textContent=revision?'Publicar nueva revisión':'Publicar programa';
   $('programPublishLabel').textContent=date+' · Rev. '+(revision+1)+(revision?' · La anterior seguirá en el historial.':'');
   set('publishReason','');hooks.open('programPublishModal');
  });
  $('programPublishConfirm').onclick=confirmWorking('programPublishConfirm',async()=>{
   const data=$('programPublishModal')._snapshot;if(!data||data.date!==$('date').value)throw Error('La fecha cambió. Abra de nuevo el programa.');
   const r=await post('publication',{date:data.date,expectedRevision:data.revision,reason:$('publishReason').value});
   hooks.close('programPublishModal');switchPanel('published');status('Programa publicado. Rev. '+r.revision+'.');
  });
  $('programRegistryBtn').onclick=openRegistry;
  $('programRegistryFind').onclick=confirmWorking('programRegistryFind',async()=>{
   const document=$('registryDocument').value.trim(),r=await hooks.api('/api/programming/patient?document='+encodeURIComponent(document));
   if($('registryDocument').value.trim()===document&&$('programPatientModal').classList.contains('show'))fillRegistry(r.patient);
  });
  $('registryDocument').oninput=()=>fillRegistry(null);
  $('programRegistrySave').onclick=confirmWorking('programRegistrySave',async()=>{
   const r=await post('patient',registryPayload());
   if($('registryDocument').value.trim()===r.patient.document)fillRegistry(r.patient);status('Ficha guardada.');
  });
  $('programRegistryUse').onclick=()=>{
   const p=registryPayload();
   if(!p.document||!p.name)return status('Busque o diligencie la ficha.','error');
   hooks.close('programPatientModal');hooks.newPatient();
   for(const [k,v] of Object.entries({fDoc:p.document,fPaciente:p.name,fTel:p.phone,fSexo:p.sex}))set(k,v);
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
   await post('grid',{id:$('programBlockModal').dataset.id,date,room:$('blockRoom').value,start:$('blockStart').value,end:$('blockEnd').value,specialist:$('blockSpecialist').value,specialistUid:$('blockSpecialistAccount').value,specialty:$('blockSpecialty').value,repeatWeekly:$('blockRepeat').checked});
   hooks.close('programBlockModal');set('programMonth',date.slice(0,7));await loadGrid();status('Bloque guardado.');
  });
  $('programBlockDelete').onclick=confirmWorking('programBlockDelete',async()=>{
   if(!window.confirm('¿Eliminar este bloque de la malla? No se eliminan pacientes.'))return;
   await post('grid',{action:'delete',id:$('programBlockModal').dataset.id});hooks.close('programBlockModal');await loadGrid();status('Bloque eliminado.');
  });
  $('progBody').addEventListener('click',e=>{
   const move=e.target.closest('[data-program-move]'),withdraw=e.target.closest('[data-program-withdraw]');
   const send=e.target.closest('[data-program-send]');
   if(send){const id=send.dataset.programSend;window.QxProgramMaterials.chooseDelivery(id,hooks.rows().find(x=>x.id===id));return;}
   const mat=e.target.closest('[data-program-materials]');if(mat){const id=mat.dataset.programMaterials;window.QxProgramMaterials.edit(id,hooks.rows().find(x=>x.id===id));return}
   if(move){openMove(move.dataset.programMove);return}
   const p=withdraw&&hooks.rows().find(x=>x.id===withdraw.dataset.programWithdraw);
   if(!p||p.estado!=='PROGRAMADO')return;
   $('programWithdrawModal')._record=p;$('programWithdrawLabel').textContent=p.paciente+' · '+p.fecha+' '+p.hora;
   set('withdrawReason','');hooks.open('programWithdrawModal');
  });
  $('programWithdrawConfirm').onclick=confirmWorking('programWithdrawConfirm',async()=>{
   const p=$('programWithdrawModal')._record;if(!p)return;
   await post('pending',{id:p.id,originalDate:p.fecha,originalTime:p.hora,originalRoom:p.qno,reason:$('withdrawReason').value});
   hooks.close('programWithdrawModal');await hooks.reload();openRegistry();status('Paciente enviado a Base de pacientes.');
  });
  $('moveSite').onchange=moveRooms;
  $('programMoveSave').onclick=confirmWorking('programMoveSave',async()=>{
   const p=$('programMoveModal')._record;if(!p)return;
   const target=$('moveSite').value,transfer=target&&target!==window.QxSites?.siteId();
   const res=await post(transfer?'transfer':p.pendingAt?'restore':'move',{id:p.id,pendingAt:p.pendingAt,originalDate:p.fecha,originalTime:p.hora,originalRoom:p.qno,date:$('moveDate').value,time:$('moveHour').value,room:$('moveRoom').value,target,reason:$('moveSiteReason').value});
   hooks.close('programMoveModal');
   if(!transfer)set('date',$('moveDate').value);
   switchPanel('agenda');await hooks.reload();status(transfer?'Caso trasladado a '+res.site.name+'.':p.pendingAt?'Pendiente programado.':'Caso reprogramado.');
  });
  refresh();
 }
 let currentSession=null;
 window.QxProgrammingWorkspace={mount,refresh,showPending:openRegistry,reloadGrid:loadGrid,clear(){clear();currentSession=null},enter(s){refresh();if(currentSession!==s){currentSession=s;readFormat();switchPanel('agenda')}else if(mode==='published'&&published?.publication?.date!==$('date').value){loadPublished()}}};
})();
