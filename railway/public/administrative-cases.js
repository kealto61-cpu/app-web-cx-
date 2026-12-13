(()=>{
 'use strict';
 const $=id=>document.getElementById(id),apiPath='/api/administrative-cases';
 const grant={view:'CASOS_ADMIN_VER',orders:'CASOS_ADMIN_ORDENES',supports:'CASOS_ADMIN_SOPORTES',pop:'CASOS_ADMIN_CITA_POP'};
 const fields=[
  ['documento','Documento',64],['paciente','Paciente',160],['telefono','Teléfono',40,'tel'],['edad','Edad',3],
  ['sexo','Sexo',24],['cups','CUPS',8],['procedimiento','Procedimiento',200],['especialidad','Especialidad',120],
  ['lateralidad','Lateralidad',32],['notaAdministrativa','Nota administrativa',600]
 ];
 const lockedAfterBooking=new Set(['documento','paciente','cups','procedimiento','especialidad','lateralidad','sexo']);
 const examples=['Valoración de anestesia','Laboratorios','Imágenes diagnósticas','Historia clínica'];
 let hooks,session=null,seq=0,detailSeq=0,page=0,selected=null;
 const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n};
 const button=(label,action)=>{const n=el('button',label);n.className='btn soft sm';n.type='button';n.onclick=action;return n;};
 const text=(id,value)=>{$(id).textContent=value;};
 const can=p=>hooks.can(p);
 const post=(path,data)=>hooks.api(path,{method:'POST',body:JSON.stringify(data)});
 async function load(newPage=0){
  if(!session)return;
  const ticket=++seq,query=$('qxGestSearch').value.trim();
  text('qxGestStatus','Consultando…');$('qxGestRows').replaceChildren();
  $('qxGestPrev').disabled=true;$('qxGestNext').disabled=true;
  try{
   const result=await hooks.api(apiPath+'?'+new URLSearchParams({q:query,page:String(newPage)}));
   if(ticket!==seq||!session)return;
   page=newPage;$('qxGestPrev').disabled=page===0;$('qxGestNext').disabled=!result.hasMore;
   text('qxGestStatus',result.rows.length?'Página '+(page+1):'No hay casos con ese filtro.');
   for(const r of result.rows){
    const tr=el('tr');
    for(const value of [[r.paciente,r.documento],[r.procedimiento,r.cups],[r.fecha,r.hora,r.qno],[r.fechaCitaPop,r.horaCitaPop],[r.estado]])tr.append(el('td',value.filter(Boolean).join(' · ')||'—'));
    const actions=el('td');actions.append(button('Ver ficha',()=>open(r.id)));tr.append(actions);$('qxGestRows').append(tr);
   }
  }catch(error){if(ticket===seq&&session)text('qxGestStatus',error.message);}
 }
 function render(record){
  selected=record;
  const r=record?.case,create=!r;
  text('qxGestTitle',create?'Registrar orden quirúrgica':r.paciente);
  text('qxGestSummary',r?[r.documento,r.procedimiento,r.fecha?[r.fecha,r.hora,r.qno].filter(Boolean).join(' · '):'Sin fecha quirúrgica',r.estado].filter(Boolean).join(' | '):'El caso queda pendiente de programar.');
  const container=$('qxGestOrderFields');container.replaceChildren();
  for(const [key,label,max,type] of fields){
   const wrap=el('label',label),input=el('input');
   wrap.className='field';input.name=key;input.type=type||'text';input.maxLength=max;input.value=r?.[key]||'';
   input.required=['documento','paciente','cups','procedimiento'].includes(key);
   if(key==='edad')input.inputMode='numeric';
   input.readOnly=!create&&(!r.canEdit||(!r.canEditOrder&&lockedAfterBooking.has(key)));
   wrap.append(input);container.append(wrap);
  }
  $('qxGestOrderSave').hidden=create?!can(grant.orders):!r.canEdit;
  $('qxGestPopForm').hidden=!r?.canSetPop;
  $('qxGestPopDate').value=r?.fechaCitaPop||'';$('qxGestPopTime').value=r?.horaCitaPop||'';
  if(r?.fecha)$('qxGestPopDate').min=r.fecha;else $('qxGestPopDate').removeAttribute('min');
  $('qxGestSupportForm').hidden=!r?.canAttach;$('qxGestSupportInput').value='';$('qxGestSupportNames').replaceChildren();
  const files=$('qxGestFiles');files.replaceChildren(...(record?.files||[]).map(f=>el('li',f.label||f.name)));
  if(r?.canAttach&&!record.files.length)files.append(el('li','Sin archivos adjuntos.'));
 }
 async function open(id){
  const ticket=++detailSeq;
  text('qxGestModalStatus','');
  if(!id){render(null);$('qxGestDialog').showModal();return;}
  try{
   const r=await hooks.api(apiPath+'?id='+encodeURIComponent(id));
   if(ticket!==detailSeq||!session)return;
   render(r);if(!$('qxGestDialog').open)$('qxGestDialog').showModal();
  }catch(error){if(ticket===detailSeq&&session)text('qxGestStatus',error.message);}
 }
 function formTask(form,task){
  $(form).onsubmit=async event=>{
   event.preventDefault();const b=event.submitter||$(form).querySelector('button[type=submit]'),ticket=detailSeq;
   if(!session||b.disabled)return;b.disabled=true;text('qxGestModalStatus','Guardando…');
   try{
    const result=await task();
    if(ticket!==detailSeq||!session)return;
    if(result?.id)await open(result.id);
    if(!session||!$('qxGestDialog').open)return;
    text('qxGestModalStatus',result?.message||'Guardado.');await load(page);
   }catch(error){if(ticket===detailSeq&&session)text('qxGestModalStatus',error.message);}
   finally{b.disabled=false;}
  };
 }
 function mount(o){
  hooks=o;$('qxGestSearchForm').onsubmit=e=>{e.preventDefault();load(0);};
  $('qxGestPrev').onclick=()=>load(page-1);$('qxGestNext').onclick=()=>load(page+1);
  $('qxGestNew').onclick=()=>open('');$('qxGestClose').onclick=()=>$('qxGestDialog').close();
  $('qxGestDialog').addEventListener('close',()=>{detailSeq++;selected=null;$('qxGestOrderFields').replaceChildren();$('qxGestFiles').replaceChildren();$('qxGestSupportNames').replaceChildren();$('qxGestSupportInput').value='';});
  formTask('qxGestOrderForm',async()=>{
   const record=selected,r=record?.case,data=Object.fromEntries([...$('qxGestOrderFields').querySelectorAll('input:not([readonly])')].map(i=>[i.name,i.value]));
   if(r){
    const changes=Object.fromEntries(Object.entries(data).filter(([k,v])=>v.trim()!==String(r[k]||'').trim()));
    if(!Object.keys(changes).length)return {message:'No hay cambios por guardar.'};
    await post(apiPath,{action:'edit',id:r.id,version:record.version,fields:changes});
    return {id:r.id,message:'Datos guardados.'};
   }
   const res=await post('/api/patient',{...data,pending:true});return {id:res.id,message:can(grant.supports)?'Orden guardada. Puedes adjuntar los soportes.':'Orden guardada.'};
  });
  formTask('qxGestPopForm',async()=>{
   const record=selected;if(!record?.case.canSetPop)throw Error('La cita no está disponible para este caso.');
   await post(apiPath,{action:'appointment',id:record.case.id,version:record.version,appointment:{fechaCitaPop:$('qxGestPopDate').value,horaCitaPop:$('qxGestPopTime').value}});
   return {id:record.case.id,message:'Cita posoperatoria guardada.'};
  });
  $('qxGestDocNames').replaceChildren(...examples.map(n=>new Option(n,n)));
  $('qxGestSupportInput').onchange=()=>{
   const names=$('qxGestSupportNames');names.replaceChildren();
   for(const f of $('qxGestSupportInput').files){
    const row=el('label',f.name),i=el('input');row.className='field';
    i.setAttribute('list','qxGestDocNames');i.setAttribute('aria-label','Nombre del documento: '+f.name);i.placeholder='Nombre del documento';i.maxLength=100;row.append(i);names.append(row);
   }
  };
  formTask('qxGestSupportForm',async()=>{
   const record=selected;if(!record?.case.canAttach)throw Error('No se pueden adjuntar archivos a este caso.');
   const files=[...$('qxGestSupportInput').files],names=[...$('qxGestSupportNames').querySelectorAll('input')].map(i=>i.value.trim());
   if(!files.length)throw Error('Selecciona al menos un archivo.');
   let sent=0;
   for(const [index,file] of files.entries()){
    try{await hooks.upload(file,record.case.id,'PATIENT_UPDATE',{},names[index]);sent++;}
    catch(error){await open(record.case.id);text('qxGestModalStatus',(sent?sent+' archivo(s) guardado(s). ':'')+'No se subió '+file.name+': '+error.message+'. Selecciona de nuevo los archivos pendientes.');return {stop:true};}
   }
   return {id:record.case.id,message:'Soportes guardados.'};
  });
 }
 window.QxAdministrativeCases={mount,enter(s){if(s!==session){session=s;$('qxGestSearch').value='';} $('qxGestNew').hidden=!can(grant.orders);return load(0);},clear(){session=null;selected=null;seq++;detailSeq++;$('qxGestRows')?.replaceChildren();if($('qxGestDialog')?.open)$('qxGestDialog').close();}};
})();
