(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const categories={PROTOCOLO:'Protocolos institucionales',FORMATO:'Formatos institucionales',CONTINGENCIA:'Contingencia',OTRO:'Otros documentos'};
 const grants=['DOCUMENTOS_VER','OPERACION_VER','PROGRAMACION_VER','COORDINACION_VER','SEGURIDAD_PACIENTE_GESTIONAR'];
 const allowed=session=>Boolean(session&&(['SUPERADMIN','ADMIN'].includes(session.role)||session.permissions?.some(x=>x==='*'||grants.includes(x))));
 const el=(tag,value)=>{const node=document.createElement(tag);if(value)node.textContent=value;return node;};
 let session=null,seq=0,offset=0,timer=0;
 const site=()=>window.QxSites?.siteId()||'';
 const route=path=>window.QxSites?.requestUrl(path)||path;
 const present=()=>Boolean(session&&$('view-documentos')?.classList.contains('active'));
 const fileSize=bytes=>bytes>=1024*1024?(bytes/(1024*1024)).toLocaleString('es-CO',{maximumFractionDigits:1})+' MB':Math.max(1,Math.round(bytes/1024))+' KB';
 function render(rows){
  const dest=$('qxDocsList');dest.replaceChildren();
  for(const [category,label] of Object.entries(categories)){
   const matches=rows.filter(r=>r.category===category);
   if(!matches.length)continue;
   const section=el('section'),header=el('h3',label),list=el('ul');
   for(const row of matches){
    const li=el('li'),link=el('a',row.title),details=el('small',[row.code,row.version?'Versión '+row.version:'',fileSize(row.byte_size)].filter(Boolean).join(' · '));
    link.href=route('/api/documents/download?'+new URLSearchParams({id:row.id}));link.download=row.filename;
    li.append(link,document.createTextNode(' '),details);list.append(li);
   }
   section.append(header,list);dest.append(section);
  }
 }
 async function load(){
  if(!present())return;
  const current=++seq,from=site(),status=$('qxDocsStatus');
  status.textContent='Cargando documentos…';$('qxDocsList').replaceChildren();
  $('qxDocsPrev').hidden=true;$('qxDocsNext').hidden=true;
  const params=new URLSearchParams({category:$('qxDocsCategory').value,q:$('qxDocsQuery').value.trim(),offset:String(offset)});
  try{
   const result=await api('/api/documents?'+params);
   if(current!==seq||from!==site()||!present())return;
   $('qxDocsSite').textContent=result.site;$('qxDocsAdd').hidden=!result.canManage;
   render(result.rows||[]);
   $('qxDocsPrev').hidden=offset===0;$('qxDocsNext').hidden=!result.hasMore;
   status.textContent=result.rows.length?'':'No hay documentos para esta consulta.';
  }catch(e){if(current===seq&&present())status.textContent=e.message;}
 }
 function clear(){
  session=null;seq++;offset=0;clearTimeout(timer);
  $('qxSafetyLibrary')?.replaceChildren();$('qxDocsDialog')?.close();$('qxDocsList')?.replaceChildren();
  for(const id of ['qxDocsSite','qxDocsStatus','qxDocsFormStatus'])if($(id))$(id).textContent='';
  if($('qxDocsAdd'))$('qxDocsAdd').hidden=true;
  if($('qxDocsQuery'))$('qxDocsQuery').value='';
  if($('qxDocsCategory'))$('qxDocsCategory').value='';
 }
 async function enter(current){
  if(session!==current){clear();session=current;}
  await load();
  const library=$('qxSafetyLibrary');if(library&&present()){library.replaceChildren();await window.QxSafetyProgram?.enter(library,api,{site:$('qxDocsSite')?.textContent||''});}
 }
 function mount(){
  const dialog=$('qxDocsDialog'),form=$('qxDocsForm');
  if(!dialog||!form)return;
  $('qxDocsCategory').onchange=()=>{offset=0;load();};
  $('qxDocsQuery').oninput=()=>{offset=0;clearTimeout(timer);timer=setTimeout(load,150);};
  $('qxDocsPrev').onclick=()=>{offset=Math.max(0,offset-25);load();};
  $('qxDocsNext').onclick=()=>{offset+=25;load();};
  $('qxDocsAdd').onclick=()=>{form.reset();$('qxDocsFormStatus').textContent='';dialog.showModal();};
  $('qxDocsClose').onclick=()=>dialog.close();
  form.onsubmit=async event=>{
   event.preventDefault();
   const status=$('qxDocsFormStatus'),button=$('qxDocsSave'),from=site(),on=session;
   if(button.disabled||!on)return;
   const data=new FormData(form),file=data.get('file');
   if(!(file instanceof File)||file.size>8*1024*1024){status.textContent='Selecciona un PDF de hasta 8 MB.';return}
   button.disabled=true;status.textContent='Guardando documento…';
   try{
    const res=await fetch(route('/api/documents'),{method:'POST',credentials:'same-origin',body:data});
    const result=await res.json();
    if(!res.ok)throw Error(result.error||'No se pudo guardar el documento.');
    if(on!==session||from!==site()||!present())return;
    dialog.close();offset=0;
    $('qxDocsQuery').value='';$('qxDocsCategory').value=String(data.get('category'));
    await load();
    if(on===session&&present())appAlert('Documento guardado.','success');
   }catch(e){if(on===session&&dialog.open)status.textContent=e.message;}
   finally{button.disabled=false;}
  };
 }
 window.QxDocumentManagement={enter,clear,allowed};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
