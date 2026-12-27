(()=>{
 'use strict';
 const endpoint='/api/technical/devices?';
 const types={FIJO:'Instalación fija',EQUIPO:'Equipo movible',INSUMO:'Insumo'};
 const el=(tag,label,cls)=>{const e=document.createElement(tag);if(label!=null)e.textContent=label;if(cls)e.className=cls;return e};
 const btn=(t,fn,primary=false)=>{const b=el('button',t,primary?'btn primary':'btn soft sm');b.type='button';b.onclick=fn;return b};
 const flat=({profile,...r})=>({...r,...profile});
 const asDay=v=>v?v.split('-').reverse().join('/'):'Sin registro';
 const text=v=>String(v||'Sin registro').replace(/[\x00-\x1f]/g,' ');
 async function photoData(file){
  if(!file||!/^image\/(jpeg|png|webp)$/.test(file.type)||file.size>12582912)throw Error('Selecciona una foto JPG, PNG o WebP de máximo 12 MB.');
  const u=URL.createObjectURL(file),img=new Image();
  try{
   img.src=u;await img.decode();
   const scale=Math.min(1,1280/Math.max(img.naturalWidth,img.naturalHeight)),canvas=el('canvas');
   canvas.width=Math.max(1,Math.round(img.naturalWidth*scale));canvas.height=Math.max(1,Math.round(img.naturalHeight*scale));
   const c=canvas.getContext('2d');c.fillStyle='#fff';c.fillRect(0,0,canvas.width,canvas.height);c.drawImage(img,0,0,canvas.width,canvas.height);
   for(const quality of [.84,.7,.55,.4]){
    const jpg=canvas.toDataURL('image/jpeg',quality);
    if(jpg.startsWith('data:image/jpeg;base64,')&&jpg.length<890000)return jpg;
   }
   throw Error('Prueba con una foto más pequeña.');
  }finally{URL.revokeObjectURL(u)}
 }
 function pdf(d,brand){
  if(!window.jspdf?.jsPDF)throw Error('No se cargó el generador PDF. Actualiza la página.');
  const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'}),r=flat(d.item);
  const identity=window.QxPdfIdentity?.identity(brand||{}),accent=identity?.accent||[15,88,94];
  const font=(size,bold=false,color=[24,51,71])=>{doc.setFont(identity?.font||'helvetica',bold?'bold':'normal');doc.setFontSize(size);doc.setTextColor(...color)};
  function header(){
   const logo=identity?.logo&&window.QxPdfIdentity.drawLogo(doc,identity,15,12,32,13);
   font(10,true,accent);doc.text(doc.splitTextToSize(text(brand?.name||'QX360'),logo?140:177),logo?52:15,18);
   font(18,true);doc.text('Ficha técnica del dispositivo',15,36);
   doc.setDrawColor(...accent);doc.setLineWidth(.6);doc.line(15,41,195,41);
  }
  header();
  doc.setFillColor(242,247,248);doc.roundedRect(15,47,180,51,2,2,'F');
  let y=54;
  if(r.photo){
   const pic=doc.getImageProperties(r.photo),ratio=Math.min(61/pic.width,43/pic.height);
   const w=pic.width*ratio,h=pic.height*ratio;
   doc.addImage(r.photo,'JPEG',159-w/2,72.5-h/2,w,h);
  }else{font(10,false,[83,104,117]);doc.text('Sin foto registrada',159,74,{align:'center'})}
  font(9,true,accent);doc.text('DISPOSITIVO',20,y);y+=6;
  let titleSize=11,name;
  do{font(titleSize,true);name=doc.splitTextToSize(text(r.label),102);titleSize--}while(name.length>5&&titleSize>=8);
  doc.text(name,20,y);
  y+=name.length*4.7+2;font(9,true,accent);doc.text('ACTIVO FIJO / PLACA',20,y);font(10);doc.text(doc.splitTextToSize(text(r.code),102),20,y+5);
  y=106;
  function space(h){if(y+h>277){doc.addPage();header();y=50}}
  function group(title){
   space(28);font(11,true,accent);doc.text(title,15,y);y+=7;
  }
  function line(label,v){
   font(10);const lines=doc.splitTextToSize(text(v),125),height=lines.length*4.5+4;
   space(height);font(9,true,[72,96,111]);doc.text(label,15,y);font(10);doc.text(lines,66,y);
   y+=height;doc.setDrawColor(218,228,232);doc.setLineWidth(.2);doc.line(15,y-5,195,y-5);
  }
  group('Identificación y ubicación');
  line('Tipo',types[r.kind]);line('Marca',r.brand);line('Modelo',r.model);line('Número de serie',r.serial);
  line('Sede',d.site);line('Área',d.area);line('Ubicación exacta',r.location);
  y+=3;group('Mantenimiento preventivo');line('Último realizado',asDay(r.preventive));line('Realizado por',r.provider);
  if(r.notes){y+=3;line('Observaciones',r.notes)}
  const pages=doc.getNumberOfPages(),stamp=new Intl.DateTimeFormat('es-CO',{dateStyle:'short',timeStyle:'short',hourCycle:'h23',timeZone:'America/Bogota'}).format(new Date());
  for(let i=1;i<=pages;i++){
   doc.setPage(i);font(8,false,[72,96,111]);doc.text('QX360  ·  '+stamp+'  ·  Hora de Colombia',15,286);doc.text(i+' / '+pages,195,286,{align:'right'});
  }
  doc.save('Ficha_'+(r.code||r.label).replace(/[^a-z0-9_-]/gi,'_').slice(0,60)+'.pdf');
 }
 async function download(api,id,current,ticket=''){
  const [d,brand]=await Promise.all([api(endpoint+new URLSearchParams({id,ticket})),api('/api/programming/identity-public').catch(()=>({}))]);
  if(current())pdf(d,brand.identity);
 }
 function mount(root,{api,data,current}){
  const area=el('select'),areaField=el('label','Área del catálogo'),host=el('div'),msg=el('p');
  area.append(new Option('Selecciona un área',''));for(const r of data.areas)area.append(new Option(r.label,r.id));
  areaField.append(area);msg.setAttribute('role','status');root.append(areaField,msg,host);
  let generation=0;
  async function load(message=''){
   const turn=++generation,key=area.value,valid=()=>turn===generation&&current()&&host.isConnected;
   host.replaceChildren();msg.textContent=message;
   if(!key)return;
   const path=endpoint+'area='+encodeURIComponent(key),selected=data.areas.find(a=>a.id===key);
   try{
    const result=await api(path);if(!valid())return;
    const rows=result.rows.map(flat),editor=el('div'),toolbar=el('div',null,'qx-bulk-actions'),search=el('input'),list=el('div',null,'qxt-scroll');
    let editSeq=0;
    const safe=async fn=>{try{await fn()}catch(e){if(valid())msg.textContent=e.message}};
    const store=async changes=>{
     if(!valid())return;
     const r=await api(path,{method:'POST',body:JSON.stringify({site:data.site.id,rows:changes})});
     if(valid())await load('Fichas guardadas · '+r.count);
    };
    window.QxCatalogExcel.mount(host,{site:data.site,area:selected,tech:true,rows,current:valid,save:async changes=>{
     if(editor.childElementCount)throw Error('Guarda o cancela la edición manual antes de importar.');
     await store(changes);
    }});
    function edit(item={}){
     if(editor.childElementCount&&!confirm('¿Descartar la edición abierta?'))return;
     const seq=++editSeq;
     const form=el('form',null,'qx-device-form'),fields=el('div',null,'qxt-grid'),inputs={},status=el('p');
     status.setAttribute('role','status');
     form.append(el('h4',item.id?'Editar ficha':'Nuevo elemento'),fields);
     for(const [k,name,len] of window.QxCatalogExcel.devices){
      const label=el('label',k==='code'?'Activo fijo / placa':k==='provider'?'Quién hizo el preventivo':name);
      const input=el(k==='kind'?'select':k==='notes'?'textarea':'input');
      if(k==='kind')for(const [code,title] of Object.entries(types))input.append(new Option(title,code));
      else if(k==='preventive'){input.type='date';input.max=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota'}).format(new Date())}
      else input.maxLength=len;
      input.required=k==='label'||k==='kind';input.value=item[k]||(k==='kind'?'EQUIPO':'');inputs[k]=input;
      label.append(input);fields.append(label);
     }
     const photo=el('input'),photoLabel=el('label','Foto del dispositivo'),img=el('img'),buttons=el('div',null,'qx-bulk-actions'),save=el('button','Guardar ficha','btn primary');
     photo.type='file';photo.accept='image/jpeg,image/png,image/webp';img.alt='Foto del dispositivo';img.hidden=!item.photo;if(item.photo)img.src=item.photo;
     let pending,photoSeq=0;
     photo.onchange=async()=>{
      const chosen=photo.files[0],v=++photoSeq;
      pending=undefined;img.hidden=!item.photo;if(item.photo)img.src=item.photo;
      status.textContent='';save.disabled=!!chosen;if(!chosen)return;
      try{const encoded=await photoData(chosen);if(v===photoSeq){pending=encoded;img.src=encoded;img.hidden=false}}
      catch(e){if(v===photoSeq){photo.value='';status.textContent=e.message}}
      finally{if(v===photoSeq)save.disabled=false}
     };
     photoLabel.append(photo);save.type='submit';
     buttons.append(save,btn('Cancelar',()=>{editSeq++;editor.replaceChildren()}));
     form.append(photoLabel,el('small','Solo el dispositivo, sin pacientes ni documentos. JPG, PNG o WebP.'),img,status,buttons);
     form.onsubmit=async e=>{
      e.preventDefault();if(!valid()||save.disabled||seq!==editSeq)return;
      const row=Object.fromEntries(Object.entries(inputs).map(([k,t])=>[k,t.value.trim()]));
      if(!!row.preventive!==!!row.provider){status.textContent='Completa la fecha del preventivo y quién lo realizó.';return}
      if(item.id){row.id=item.id;row.revision=item.revision}
      if(pending)row.photo=pending;
      save.disabled=true;status.textContent='Guardando…';
      try{await store([row])}catch(e){if(valid())status.textContent=e.message}finally{save.disabled=false}
     };
     editor.replaceChildren(form);inputs.label.focus();
    }
    function show(){
     const table=el('table'),head=el('tr'),term=search.value.trim().toLocaleLowerCase('es');
     for(const name of ['Elemento','Tipo','Activo fijo','Ubicación','Último preventivo','Acciones'])head.append(el('th',name));
     table.append(head);
     for(const row of rows){
      if(term&&![row.label,row.code,row.serial,row.brand,row.model,row.location].join(' ').toLocaleLowerCase('es').includes(term))continue;
      const tr=el('tr'),td=el('td'),actions=el('div',null,'qx-bulk-actions');
      for(const v of [row.label,types[row.kind],row.code,row.location,asDay(row.preventive)])tr.append(el('td',v||'—'));
      actions.append(btn('Editar',()=>safe(async()=>{const d=await api(endpoint+'id='+encodeURIComponent(row.id));if(valid())edit(flat(d.item))})),
       btn('Ficha PDF',()=>safe(()=>download(api,row.id,valid))),
       btn('Archivar',()=>safe(async()=>{
        if(editor.childElementCount)throw Error('Guarda o cancela la edición antes de archivar.');
        if(!confirm('¿Archivar '+row.label+'? Se conservan los reportes anteriores.'))return;
        await api('/api/technical/assets',{method:'POST',body:JSON.stringify({action:'archive',area:key,id:row.id,revision:row.revision})});
        if(valid())await load('Elemento archivado.');
       })));
      td.append(actions);tr.append(td);table.append(tr);
     }
     list.replaceChildren(table.rows.length>1?table:el('p',rows.length?'Sin coincidencias.':'Esta área aún no tiene elementos.'));
    }
    search.type='search';search.placeholder='Buscar por nombre, placa, serie o ubicación';search.setAttribute('aria-label',search.placeholder);search.oninput=show;
    toolbar.append(btn('Agregar elemento',()=>edit(),true),search);host.append(toolbar,editor,list);show();
   }catch(e){if(valid())msg.textContent=e.message}
  }
  area.onchange=()=>load();
 }
 window.QxDevices={mount,download,pdf};
})();
