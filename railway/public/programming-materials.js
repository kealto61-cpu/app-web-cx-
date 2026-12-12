(() => {
 "use strict";
 let api,alert,open,close,format,canEdit,record,epoch=0,selectedCase='';
 const $=id=>document.getElementById(id);
 const node=(tag,label)=>{const n=document.createElement(tag);if(label)n.textContent=label;return n};
 const post=(route,data)=>api('/api/programming/'+route,{method:'POST',body:JSON.stringify(data)});
 const on=async(button,work)=>{
  if(button.disabled)return;button.disabled=true;
  try{await work()}catch(e){alert(e.message,'error')}finally{button.disabled=false}
 };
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
  input('type','Tipo',['Instrumental','Material','Insumo']);
  input('description','Descripción',null,180);
  input('specification','Especificación o referencia',null,220);
  input('quantity','Cantidad');
  input('unit','Unidad',null,30);
  input('destination','Destino',['Farmacia','Compras']);
  const remove=node('button','Quitar línea');remove.type='button';remove.className='btn soft sm';remove.onclick=()=>row.remove();row.append(remove);
  if(!canEdit())row.disabled=true;
  rows.append(row);
 }
 async function edit(id,caseRow){
  const n=++epoch;record=null;
  $('materialItems').replaceChildren();$('materialCase').textContent=caseRow?.procedimiento||'Caso quirúrgico';
  $('materialSave').hidden=!canEdit();$('materialAdd').hidden=!canEdit();
  $('materialSave').disabled=true;$('materialAdd').disabled=true;$('materialState').textContent='Cargando…';
  open('programMaterialModal');
  try{
   const r=await api('/api/programming/materials?id='+encodeURIComponent(id));
   if(n!==epoch||!$('programMaterialModal').classList.contains('show'))return;
   record={id,version:r.version,date:caseRow?.fecha};$('materialState').textContent=r.items.length?'':'No hay requerimientos registrados.';
   r.items.forEach(addItem);
  }catch(e){if(n===epoch)$('materialState').textContent=e.message}
  finally{if(n===epoch){$('materialSave').disabled=!record;$('materialAdd').disabled=!record}}
 }
 async function save(){
  if(!record||!canEdit())return;
  const source=record,items=[...$('materialItems').children].map(row=>Object.fromEntries([...row.querySelectorAll('[data-material]')].map(el=>[el.dataset.material,el.value])));
  const r=await post('materials',{id:source.id,expectedVersion:source.version,items});
  if(record===source){record.version=r.version;close('programMaterialModal');alert('Requerimientos guardados.','success')}
 }
 function clear(){epoch++;record=null;$('materialItems').replaceChildren();$('materialCase').textContent='';$('materialState').textContent='';$('materialReportPreview').replaceChildren();$('materialReportState').textContent=''}
 function reportModel(data,kind,destination,f){
  const isPurchase=kind==='purchase';
  return {
   title:isPurchase?'Solicitud de compra de material o insumos':'Requerimientos de cirugía',institution:f.institution||'',
   code:(isPurchase?f.purchaseCode:f.materialsCode)||'',version:(isPurchase?f.purchaseVersion:f.materialsVersion)||'',
   date:data.date,meta:'Destino: '+destination+' · '+data.items.length+' requerimientos',paper:f.paper||'letter',orientation:'landscape',color:f.color,
   issueLabel:isPurchase?'Solicitud interna · Pendiente de aprobación':'Lista para gestión de disponibilidad',confidential:false,
   head:['Caso interno','Quirófano','CUPS','Tipo','Descripción','Especificación','Cantidad','Unidad'],
   sections:[{name:'Elementos solicitados',rows:data.items.map(x=>[x.caseId,x.qno,x.cups,x.type,x.description,x.specification,x.quantity,x.unit])}],
   notes:isPurchase?['Prioridad: _________________________     Fecha requerida: _________________________',
     'Proveedor / cotización: _______________________     Costo estimado: _______________________',
     'Justificación: __________________________________________________________________________',
     'Solicita: __________________________     Revisa Compras: __________________________     Autoriza: __________________________']:
     ['Recibe: ______________________________      Fecha y hora: ______________________________','Disponibilidad / observaciones: _________________________________________________________']
  };
 }
 function mount(o){
  ({api,alert,open,close,format,canEdit}=o);
  $('materialAdd').onclick=()=>addItem();
  $('materialSave').onclick=e=>on(e.currentTarget,save);
  const showReport=(day,caseId='')=>{
   selectedCase=caseId;
   $('materialReportDate').value=day;$('materialReportDate').disabled=Boolean(caseId);
   $('materialReportState').textContent=caseId?'Reporte del caso '+caseId:'Reporte por fecha';
   open('programMaterialReportModal');
  };
  $('materialReportBtn').onclick=()=>showReport($('date').value);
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
   window.QxProgramPrint.printReport(reportModel(r,kind,destination,format()));
   post('print',{mode:kind,ref:date}).catch(()=>{});
  });
  $('materialReportPrint').onclick=e=>request(e.currentTarget,'materials');
  $('materialPurchasePrint').onclick=e=>request(e.currentTarget,'purchase');
 }
 window.QxProgramMaterials={mount,edit,clear,reportModel};
})();
