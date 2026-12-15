(() => {
 "use strict";
 let api,alert,open,close,format,canEdit,record,epoch=0,selectedCase='',sending=new Set();
 const options={
  COMPRAS:{title:'Solicitud de compra',destination:'Compras',type:'Insumo'},
  CENTRAL:{title:'Solicitud de equipos',destination:'Central de Esterilización',type:'Equipo'},
  FARMACIA:{title:'Solicitud a Farmacia',destination:'Farmacia',type:'Insumo'}
 };
 async function chooseDelivery(id,caseRow){
  if(!canEdit()||!id||!caseRow?.fecha)return;
  const site=window.QxSites?.siteId()||'',key=site+'|'+id;
  if(sending.has(key))return;sending.add(key);
  try{
   const r=await api('/api/programming/materials?id='+encodeURIComponent(id));
   if(!canEdit()||site!==(window.QxSites?.siteId()||''))return;
   if(!r.version||!r.items?.length){alert('No hay solicitudes diligenciadas y guardadas para este paciente.');return;}
   const response=await api('/api/pharmacy/send',{method:'POST',body:JSON.stringify({id,version:r.version,day:caseRow.fecha,savedOnly:true})});
   if(site===(window.QxSites?.siteId()||''))alert(response.sent.length?'Solicitudes firmadas y enviadas.':'Estas solicitudes ya se habían enviado.','success');
  }catch(e){if(site===(window.QxSites?.siteId()||''))alert(e.message,'error');}
  finally{sending.delete(key);}
 }

 const $=id=>document.getElementById(id);
 const node=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n};
 const post=(route,data)=>api('/api/programming/'+route,{method:'POST',body:JSON.stringify(data)});
 const on=async(button,work)=>{
  if(button.disabled)return;button.disabled=true;
  try{await work()}catch(e){alert(e.message,'error')}finally{button.disabled=false}
 };
 async function loadCaseFiles(id,target,active=()=>true){
  target.replaceChildren(node('span','Cargando documentos…'));
  try{
   const result=await api('/api/programming/case-files?'+new URLSearchParams({case:id}));
   if(!active())return;
   const list=node('ul');list.className='qx-case-file-list';
   for(const file of result.files||[]){
    const item=node('li'),query=new URLSearchParams({case:id,id:file.id}),link='/api/programming/case-file?'+query;
    item.append(node('span',file.name||'Documento'));
    if(file.preview){
     const preview=node('a','Abrir');preview.className='btn soft sm';
     preview.href=window.QxSites?.requestUrl(link+'&preview=1')||link+'&preview=1';
     preview.target='_blank';preview.rel='noopener noreferrer';item.append(preview);
    }
    const download=node('a','Descargar');download.className='btn soft sm';download.href=window.QxSites?.requestUrl(link)||link;
    download.download='';item.append(download);list.append(item);
   }
   target.replaceChildren(list.childElementCount?list:node('span','Sin documentos adjuntos.'));
  }catch(e){if(active())target.replaceChildren(node('span',e.message||'No se pudieron cargar los documentos.'));}
 }
 const supportLabels={COMPRAS:'Compras',CENTRAL:'Central de Esterilización',INSUMOS:'Farmacia · Insumos',MATERIALES:'Farmacia · Materiales',MEDICAMENTOS:'Farmacia · Medicamentos'};
 async function loadSupportList(id,container,active){
  try{
   const res=await api('/api/pharmacy/supports?'+new URLSearchParams({case:id}));if(!active())return;
   const ul=node('ul');for(const row of res.rows||[])ul.append(node('li',(supportLabels[row.category]||row.category)+' · '+row.name));
   container.replaceChildren(ul.children.length?ul:node('span','No hay soportes logísticos adjuntos.'));
  }catch(e){if(active())container.replaceChildren(node('span',e.message));}
 }
 function addItem(item={}){
  const rows=$('materialItems');if(rows.children.length>=30)return alert('Máximo 30 requerimientos por caso.','error');
  const row=node('fieldset');row.className='program-fields';row.append(node('legend','Requerimiento'));
  function input(name,label,values,maxLength){
   const wrap=node('label',label);wrap.className='field';let el;
   if(values){
    el=node('select');
    for(const value of values){const opt=node('option',value);opt.value=value;el.append(opt)}
   }else el=node('input');
   el.dataset.material=name;
   if(maxLength)el.maxLength=maxLength;
   if(name==='quantity'){el.type='number';el.min='0.01';el.max='100000';el.step='any'}
   el.value=item[name]??values?.[0]??'';wrap.append(el);row.append(wrap);
  }
  const types=['Equipo','Instrumental','Material','Insumo','Medicamento','Soporte'];
  input('type','Tipo',types);
  input('description','Nombre del requerimiento',null,180);
  input('quantity','Cantidad');
  input('destination','Destino',['Farmacia','Compras','Central de Esterilización']);
  row.legacy={unit:item.unit||'unidad',specification:item.specification||''};
  const field=name=>row.querySelector('[data-material="'+name+'"]');
  const hasNoQuantity=()=>field('type').value==='Equipo';
  function updateQuantity(){
   const equipment=hasNoQuantity(),quantity=field('quantity');
   quantity.closest('label').classList.toggle('hidden',equipment);
   quantity.disabled=equipment;
   if(!equipment&&!quantity.value)quantity.value='1';
  }
  field('type').onchange=updateQuantity;
  if(!item.destination&&hasNoQuantity())field('destination').value=options.CENTRAL.destination;
  updateQuantity();
  const remove=node('button','Quitar línea');remove.type='button';remove.className='btn soft sm';remove.onclick=()=>row.remove();row.append(remove);
  if(!canEdit())row.disabled=true;
  rows.append(row);
 }
 const coversCentral=c=>Boolean(String(c?.instrumental||'').trim()||String(c?.equipos||'').trim());
 const named=item=>Boolean(item.description?.trim());
 const hasDestination=(selected,items,c)=>items.some(x=>named(x)&&x.destination===options[selected].destination)||(selected==='CENTRAL'&&coversCentral(c));
 async function edit(id,caseRow,selected=[]){
  const n=++epoch;record=null;$('qxLogisticSupport').hidden=true;
  const label=selected.map(x=>options[x].destination).join(' · ');
  $('materialItems').replaceChildren();$('materialCase').textContent=[label,caseRow?.procedimiento||'Caso quirúrgico',caseRow?.fecha||'Sin fecha programada',caseRow?.qno].filter(Boolean).join(' · ');
  $('materialSendPharmacy').textContent=selected.length===1?'Firmar y enviar a '+label:'Firmar y enviar';
  $('materialSave').hidden=!canEdit();$('materialSendPharmacy').hidden=!canEdit();$('materialSendPharmacy').disabled=true;$('materialAdd').hidden=!canEdit();
  $('materialSave').disabled=true;$('materialAdd').disabled=true;$('materialState').textContent='Cargando…';
  open('programMaterialModal');
  void loadCaseFiles(id,$('materialFiles'),()=>n===epoch&&$('programMaterialModal').classList.contains('show'));
  try{
   const r=await api('/api/programming/materials?id='+encodeURIComponent(id));
   if(n!==epoch||!$('programMaterialModal').classList.contains('show'))return;
   record={id,version:r.version,date:caseRow?.fecha,caseRow,items:r.items,selected};
   const upload=$('qxLogisticSupport');upload.hidden=!canEdit();$('qxLogisticSupportFile').value='';$('qxLogisticSupportStatus').textContent='';
   if(!upload.hidden)void loadSupportList(id,$('qxLogisticSupportList'),()=>n===epoch&&$('programMaterialModal').classList.contains('show'));
   $('materialState').textContent=!record.date?'Puedes guardar los requerimientos. Programa el caso para enviarlos.':r.items.length?'':'Agrega un requerimiento.';
   r.items.forEach(addItem);
   for(const key of selected){
    const destination=options[key];if(!hasDestination(key,r.items,caseRow))addItem({type:destination.type,destination:destination.destination,quantity:1,unit:'unidad'});
   }
  }catch(e){if(n===epoch)$('materialState').textContent=e.message}
  finally{if(n===epoch){$('materialSave').disabled=!record;$('materialSendPharmacy').disabled=!record||!record.date;$('materialAdd').disabled=!record}}
 }
 async function save(send=false){
  if(!record||!canEdit())return;
  const source=record,items=[...$('materialItems').children].map(row=>{
   const fields=Object.fromEntries([...row.querySelectorAll('[data-material]:not(:disabled)')].map(el=>[el.dataset.material,el.value]));
   if(fields.type==='Equipo')return fields;
   return {...fields,...row.legacy};
  });
  if(send){
   if(!source.date)throw Error('Programa el caso para poder enviar la solicitud.');
   const missing=source.selected.filter(key=>!hasDestination(key,items,source.caseRow)).map(key=>options[key].destination);
   if(missing.length)throw Error('Agrega un requerimiento para: '+missing.join(', ')+'.');
   if(!coversCentral(source.caseRow)&&!items.some(named))throw Error('Agrega al menos un requerimiento antes de enviar.');
  }
  const r=await post('materials',{id:source.id,expectedVersion:source.version,items});
  if(record!==source)return;
  record.version=r.version;record.items=r.items;
  if(send){
   const delivery=await api('/api/pharmacy/send',{method:'POST',body:JSON.stringify({id:source.id,version:r.version,...(source.selected.length?{destinations:source.selected}:{})})});
   if(record!==source)return;
   close('programMaterialModal');alert(delivery.sent.length?(source.selected.length?'Solicitud enviada a '+source.selected.map(x=>options[x].destination).join(', ')+'.':'Solicitud enviada.'):'Estos requerimientos ya se habían enviado.','success');
  }else{close('programMaterialModal');alert('Requerimientos guardados.','success');}
 }
 function clear(){epoch++;record=null;$('materialFiles').replaceChildren();$('materialItems').replaceChildren();$('materialCase').textContent='';$('materialState').textContent='';$('materialReportPreview').replaceChildren();$('materialReportState').textContent=''}
 function reportModel(data,kind,destination,f){
  const isPurchase=kind==='purchase';
  return {
   title:isPurchase?'Solicitud de compra de material o insumos':'Requerimientos de cirugía',institution:f.institution||'',
   code:(isPurchase?f.purchaseCode:f.materialsCode)||'',version:(isPurchase?f.purchaseVersion:f.materialsVersion)||'',
   date:data.date,meta:'Destino: '+destination+' · '+data.items.length+' requerimientos',paper:f.paper||'letter',orientation:'landscape',color:f.color,
   issueLabel:isPurchase?'Solicitud interna · Pendiente de aprobación':'Lista para gestión de disponibilidad',confidential:false,
   head:['Caso interno','Quirófano','CUPS','Tipo','Descripción','Cantidad'],
   sections:[{name:'Elementos solicitados',rows:data.items.map(x=>[x.caseId,x.qno,x.cups,x.type,x.description,x.type==='Equipo'?'':x.quantity])}],
   notes:isPurchase?['Prioridad: _________________________     Fecha requerida: _________________________',
     'Proveedor / cotización: _______________________     Costo estimado: _______________________',
     'Justificación: __________________________________________________________________________',
     'Solicita: __________________________     Revisa Compras: __________________________     Autoriza: __________________________']:
     ['Recibe: ______________________________      Fecha y hora: ______________________________','Disponibilidad / observaciones: _________________________________________________________']
  };
 }
 function supplyForm(record,f,brand={}){
  const c=record.caseRow;
  const date=(value)=>/^\d{4}-\d{2}-\d{2}$/.test(value||'')?value.split('-').reverse().join('/'):value;
  const rows=(record.items||[]).filter(x=>['Material','Insumo'].includes(x.type))
   .map((x,i)=>[i+1,x.description,x.specification,x.quantity,x.unit]);
  while(rows.length<6)rows.push([rows.length+1,'','','','']);
  return {layout:'supply-form',title:'Solicitud de insumos para procedimientos quirúrgicos',
   institution:brand.name||f.institution||'',logo:brand.logo||'',code:'FR-CE-001',
   paper:'letter',orientation:'portrait',color:brand.color||f.color,
   fields:[
    {label:'Paciente',value:c.paciente,wide:true},{label:'Documento',value:c.documento},{label:'Edad',value:c.edad},
    {label:'Historia clínica'},{label:'Caso interno',value:record.id},
    {label:'Fecha de cirugía',value:date(c.fecha)},{label:'Hora',value:c.hora},
    {label:'Quirófano',value:c.qno},{label:'Especialidad',value:c.especialidad,wide:true},{label:'CUPS',value:c.cups},
    {label:'Cirujano',value:c.especialista,wide:true},{label:'Instrumentador',wide:true},
    {label:'Procedimiento',value:c.procedimiento,full:true}
   ],
   head:['N.º','Insumo o material','Referencia / especificación','Cant.','Unidad'],
   sections:[{rows}],
   followup:[
    {name:'Solicitado por',fields:['Nombre y firma','Fecha y hora']},
    {name:'Farmacia',fields:['Nombre y firma','Fecha y hora'],options:['Disponible','Solicitar compra']},
    {name:'Compras',fields:['Proveedor','Fecha de entrega']}
   ]};
 }
 function approvedSupply(record,f){
  const c=record.caseRow||{},fmtDay=v=>/^\d{4}-\d{2}-\d{2}$/.test(v||'')?v.split('-').reverse().join('/'):v;
  const detail=(record.items||[]).map((x,i)=>[i+1,x.type,x.description,x.type==='Equipo'?'':x.specification,x.type==='Equipo'?'':x.quantity,x.type==='Equipo'?'':x.unit,x.provider||'']);
  while(detail.length<7)detail.push([detail.length+1,'','','','','','']);
  return {layout:'supply-form',title:'Solicitud de compra, insumos y materiales',code:'FR-CE-001',
   version:'02',publishedDate:fmtDay(f.materialsPublishedDate)||'',institution:f.institution||'',paper:'letter',orientation:'portrait',color:f.color,
   fields:[
    {label:'N.º de solicitud',value:record.number},{label:'Fecha y hora de solicitud',value:record.submittedAt},{label:'Destino',value:record.destination},{label:'Prioridad'},
    {label:'Caso / referencia interna',value:record.id,wide:true},{label:'Fecha y hora de cirugía',value:[fmtDay(c.fecha),c.hora].filter(Boolean).join(' · ')},{label:'Fecha límite de entrega'},
    {label:'CUPS / procedimiento',value:[c.cups,c.procedimiento].filter(Boolean).join(' · '),wide:true},{label:'Especialidad / cirujano',value:[c.especialidad,c.especialista].filter(Boolean).join(' / ')},{label:'Quirófano',value:c.qno},
    {label:'Solicitado por / cargo',wide:true,value:record.author},{label:'Gestión: inicial / modificación / reprogramación',wide:true,value:record.gestion}
   ],
   head:['N.º','Tipo','Descripción / especificación','Referencia / medida','Cant.','Unidad','Proveedor'],
   sections:[{rows:detail}],
   followup:[{name:'Estado de gestión',fields:['Respuesta / cantidad / motivo','Costo estimado (COP)']},{name:'Fecha prevista de entrega',fields:['Soporte', 'Valida (Farmacia / Compras)']},{name:'Firmas',fields:['Solicita (nombre / firma)','Autoriza (nombre / firma)']}],
   printFooter:'Uso interno. Sin identificación de pacientes. No constituye orden de compra.'};
 }
 function internalForm(kind){
  if(!record?.caseRow)return alert('Abra de nuevo el caso.','error');
  const c=record.caseRow,f=format(),support=kind==='instrumental';
  if(!support){
   const model=approvedSupply({...record,items:record.items.filter(x=>['Material','Insumo','Medicamento'].includes(x.type))},f);
   close('programMaterialModal');window.QxProgramPrint.printReport(model);
   post('print',{mode:'materials',ref:c.fecha}).catch(()=>{});
   return;
  }
  if(!window.confirm('El formato contiene datos del paciente. Úselo solo dentro de la institución. ¿Continuar?'))return;
  const items=(record.items||[]).filter(x=>['Equipo','Instrumental','Soporte'].includes(x.type));
  const blank='________________',line=(v)=>String(v??'').trim()||blank,qty=x=>x.type==='Equipo'?'':x.quantity+' '+x.unit;
  const model={title:'Solicitud de equipos y soportes especiales',institution:f.institution||'',
   code:'',version:'',date:c.fecha,meta:'Caso interno: '+record.id,issueLabel:'Uso interno · No enviar a proveedores',paper:'letter',orientation:'portrait',color:f.color,confidential:true,
   intro:['Paciente: '+line(c.paciente)+' · Documento: '+line(c.documento),
    'Historia clínica: '+blank,'Fecha y hora de cirugía: '+line(c.fecha)+' · '+line(c.hora),
    'Especialidad: '+line(c.especialidad)+' · Cirujano: '+line(c.especialista)+' · Sala: '+line(c.qno),
    'Procedimiento: '+line(c.procedimiento)],
   head:['Equipo o soporte','Cantidad','Observaciones'],
   sections:[{name:'Equipos y soportes solicitados',rows:items.length?items.map(x=>[x.description,qty(x),'']):[['','',''],['','',''],['','','']]}],
   notes:['Soportes: □ VAC  □ Torre especial  □ Microscopio  □ Motor  □ Arco en C  □ Navegación  □ Otro',
      'Justificación del soporte: __________________________________________________________',
      'Central de Esterilización: □ Disponible  □ Solicitud enviada a Compras     Fecha y firma: ____________________',
      'Compras: Proveedor: _____________________  Fecha de entrega: _____________________',
      'Observaciones: __________________________________________________________________']
  };
  close('programMaterialModal');window.QxProgramPrint.printReport(model);
  post('print',{mode:'materials',ref:c.fecha}).catch(()=>{});
 }
 function mount(o){
  ({api,alert,open,close,format,canEdit}=o);
  const files=node('section');files.className='panel';files.append(node('h4','Documentos clínicos de consulta (no se envían)'));
  const fileList=node('div');fileList.id='materialFiles';fileList.setAttribute('aria-live','polite');files.append(fileList);
  $('materialItems').after(files);
  const support=node('section');support.className='panel';support.id='qxLogisticSupport';support.hidden=true;
  support.append(node('h4','Soportes de la solicitud por destino'),node('p','Adjunta solo documentos de esa solicitud. No adjuntes historias clínicas ni exámenes.'));
  const dest=node('select');dest.setAttribute('aria-label','Destino del soporte');
  const blank=node('option','Selecciona destino');blank.value='';dest.append(blank);for(const [key,label] of Object.entries(supportLabels)){const o=node('option',label);o.value=key;dest.append(o);}
  const file=node('input');file.id='qxLogisticSupportFile';file.type='file';file.accept='application/pdf,image/png,image/jpeg,image/webp';file.setAttribute('aria-label','Archivo del soporte logístico');
  const status=node('p');status.id='qxLogisticSupportStatus';status.setAttribute('role','status');
  const list=node('div');list.id='qxLogisticSupportList';
  const attach=node('button','Adjuntar soporte');attach.className='btn soft';attach.type='button';
  attach.onclick=()=>on(attach,async()=>{
   if(!record||!canEdit())return;
   const source=record,site=window.QxSites?.siteId()||'';
   const active=()=>record===source&&$('programMaterialModal').classList.contains('show')&&site===(window.QxSites?.siteId()||'');
   if(!dest.value||!file.files?.[0])throw Error('Escoge destino y archivo antes de adjuntar.');
   const f=new FormData();f.set('file',file.files[0]);f.set('caseId',source.id);f.set('context','LOGISTICS_SUPPORT');f.set('category',dest.value);
   const url='/api/attachment',res=await fetch(window.QxSites?.requestUrl(url)||url,{method:'POST',credentials:'same-origin',body:f});
   const value=await res.json();if(!res.ok)throw Error(value.error||'No se pudo guardar el soporte.');
   if(!active())return;file.value='';status.textContent='Soporte guardado para el destino seleccionado.';await loadSupportList(source.id,list,active);
  });
  support.append(dest,file,attach,status,list);files.after(support);

  $('materialAdd').onclick=()=>{const preset=options[record?.selected?.[0]];addItem(preset?{type:preset.type,destination:preset.destination}:{type:'Insumo',destination:'Farmacia'});};
  $('materialSave').onclick=e=>on(e.currentTarget,save);

  $('materialSendPharmacy').onclick=e=>on(e.currentTarget,async()=>{
   const current=record,status=$('materialState');status.textContent='Enviando…';
   try{await save(true)}catch(error){if(record===current)status.textContent=error.message||'No se pudo enviar la solicitud.';}
  });
  $('materialFormA').onclick=()=>internalForm('insumos');$('materialFormB').onclick=()=>internalForm('instrumental');
  const showReport=(day,caseId='')=>{
   selectedCase=caseId;
   $('materialReportDate').value=day;$('materialReportDate').disabled=Boolean(caseId);
   $('materialReportState').textContent=caseId?'Reporte del caso '+caseId:'Reporte por fecha';
   open('programMaterialReportModal');
  };
  $('materialCaseReport').onclick=()=>{
   if(!record?.date)return alert('Primero programe el caso en la agenda.','error');
   close('programMaterialModal');showReport(record.date,record.id);
  };
  const request=async(button,kind)=>on(button,async()=>{
   const date=$('materialReportDate').value,destination=kind==='purchase'?'Compras':$('materialReportDestination').value;
   const query=new URLSearchParams({date,destination});if(selectedCase)query.set('case',selectedCase);
   const r=await api('/api/programming/materials?'+query);
   if(!r.items.length)throw Error('No hay requerimientos registrados para esa fecha y destinatario.');
   if(!$('programMaterialReportModal').classList.contains('show'))return;
   close('programMaterialReportModal');
   const f=format(),model=reportModel(r,kind,destination,f);
   if(kind==='purchase'){
    const grouped=new Map();
    for(const item of r.items){
     if(!grouped.has(item.caseId))grouped.set(item.caseId,{id:item.caseId,destination,caseRow:{fecha:item.date,hora:item.hour,qno:item.qno,cups:item.cups,procedimiento:item.procedure,especialidad:item.specialty,especialista:item.specialist},items:[]});
     grouped.get(item.caseId).items.push(item);
    }
    window.QxProgramPrint.printReport({layout:'supply-packet',forms:[...grouped.values()].map(x=>approvedSupply(x,f)),title:'Solicitud de compra, insumos y materiales',paper:'letter',orientation:'portrait',color:f.color});
   }else window.QxProgramPrint.printReport(model);
   post('print',{mode:kind,ref:date}).catch(()=>{});
  });
  $('materialReportPrint').onclick=e=>request(e.currentTarget,'materials');
  $('materialPurchasePrint').onclick=e=>request(e.currentTarget,'purchase');
 }
 const exports={mount,edit,clear,chooseDelivery,reportModel,supplyForm,approvedSupply,loadCaseFiles};
 globalThis.QxProgramMaterials=exports;
 if(typeof module!=='undefined')module.exports=exports;
})();
