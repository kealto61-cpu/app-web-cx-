(() => {
 'use strict';
 const $=id=>document.getElementById(id);
 const newEl=(tag,text,props={})=>{const node=Object.assign(document.createElement(tag),props);if(text)node.textContent=text;return node;};
 const fold=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toUpperCase();
 const codeOf=v=>fold(v).replace(/[. -]/g,'');
 const validCode=v=>/^[A-Z0-9]{6}$/.test(codeOf(v));
 const keys={code:new Set(['CUPS','CODIGO','CODIGO CUPS','CODIGO DEL CUPS','CODIGO DEL PROCEDIMIENTO','CODIGO PROCEDIMIENTO']),procedure:new Set(['PROCEDIMIENTO','DESCRIPCION','DESCRIPCION CUPS','DESCRIPCION DEL CUPS','DESCRIPCION DEL PROCEDIMIENTO','DESCRIPCION PROCEDIMIENTO','NOMBRE DEL PROCEDIMIENTO','DENOMINACION','DENOMINACION DEL PROCEDIMIENTO','DENOMINACION PROCEDIMIENTO','NOMBRE'])};
 const header=s=>fold(s).replace(/[^A-Z0-9 ]/g,' ').replace(/\s+/g,' ').trim();
 function readWorkbook(input,xlsx){
  const book=xlsx.read(input,{type:'array',raw:true,sheetRows:20026});
  const found=[],errors=[],seen=new Map();let recognized=0,number=0;
  for(const sheet of book.SheetNames){
   const page=book.Sheets[sheet];
   if(!page['!ref'])continue;
   const range=xlsx.utils.decode_range(page['!fullref']||page['!ref']);
   if(range.e.r-range.s.r>=20025||range.e.c-range.s.c>256)throw Error('El archivo excede el tamaño permitido. Reduce el rango de datos.');
   const matrix=xlsx.utils.sheet_to_json(book.Sheets[sheet],{header:1,raw:true,defval:'',blankrows:true});
   const cols=matrix.slice(0,25).map(row=>[row.findIndex(x=>keys.code.has(header(x))),row.findIndex(x=>keys.procedure.has(header(x)))]);
   const at=cols.findIndex(x=>x.every(i=>i>=0));if(at===-1)continue;
   recognized++;
   const [a,b]=cols[at];
   for(let i=at+1;i<matrix.length;i++){
    if([a,b].some(c=>page[xlsx.utils.encode_cell({r:i+range.s.r,c:c+range.s.c})]?.f)){
     errors.push(sheet+' · fila '+(i+range.s.r+1)+': pega los valores sin fórmulas.');continue;
    }
    const row=matrix[i],source=row[a],p=String(row[b]??'').trim().replace(/\s+/g,' ');
    if(String(source??'').trim()===''&&!p)continue;
    if(++number>20000)throw Error('El archivo excede 20.000 filas. Divídelo en varios archivos.');
    const c=codeOf(typeof source==='number'&&Number.isSafeInteger(source)&&source>0?String(source).padStart(6,'0'):source);
    if(!validCode(c)||!p||p.length>200){errors.push(sheet+' · fila '+(i+range.s.r+1)+': CUPS o procedimiento inválido.');continue;}
    if(seen.has(c)&&fold(seen.get(c))!==fold(p)){errors.push(sheet+' · fila '+(i+range.s.r+1)+': el CUPS '+c+' tiene dos descripciones.');continue;}
    if(!seen.has(c)){seen.set(c,p);found.push({code:c,procedure:p});}
   }
  }
  if(!recognized)throw Error('No encontré columnas CUPS y Procedimiento (o Descripción).');
  if(!found.length&&!errors.length)throw Error('No hay códigos para importar.');
  return {rows:found,errors};
 }
 const api=(url,options)=>window.api(url,options);
 let newCase=false,fromGrid=false,dlg,filterTimer;
 const catalogPath='/api/programming/cups';
 const buildLabel=(text,control)=>{const label=newEl('label',text,{className:'field'});label.append(control);return label;};
 function setIntake(next){newCase=next;fromGrid=false;$('patientModal')?.classList.toggle('qx-new-cups-intake',next);}
 function installFields(){
  const extras=$('fProcedimientosAdicionales');
  if(!extras||$('qxPrimaryProcedure'))return;
  const section=extras.parentElement, title=section.firstElementChild;
  title.textContent='Procedimiento';section.classList.add('qx-procedure-section');
  const first=newEl('div','',{className:'qx-proc-row qx-proc-main',id:'qxPrimaryProcedure'});
  for(const [id,name,max] of [['fCups','CUPS',32],['fProc','Procedimiento',200],['fLateralidad','Lateralidad',120]]){
   const field=$(id),wrap=field.closest('.field'),label=wrap.querySelector('label');
   label.textContent=name;label.htmlFor=id;field.maxLength=max;wrap.classList.remove('span2');first.append(wrap);
  }
  extras.before(first);
  for(const id of ['fFecha','fHora','fQno']){
   $(id)?.closest('.field')?.classList.add('qx-intake-schedule');
  }
  const files=$('patientFiles'),order=$('qxOrderFile'),read=$('qxReadChosenOrder');
  const clearOrder=()=>{order.replaceChildren();order.hidden=true;read.hidden=true;};
  files.addEventListener('qx-files-updated',()=>{
   clearOrder();
   if(state.editPatientId)return;
   const choices=state.patientFiles.map((file,i)=>({file,i})).filter(x=>isPatientReadableFile(x.file));
   for(const x of choices)order.append(new Option(x.file.name,String(x.i)));
   order.hidden=choices.length<2;read.hidden=!choices.length;
  });
  read.onclick=()=>{const file=state.patientFiles[Number(order.value)];if(file&&!state.editPatientId)readPatientFileIntoForm(file);};
  new MutationObserver(()=>{if(!$('patientModal').classList.contains('show')||!state.patientFiles.length)clearOrder();}).observe($('patientModal'),{attributes:true,attributeFilter:['class']});
  const list=newEl('datalist','',{id:'qxCupsResults'});section.append(list);
  const auto=new WeakMap(),primary=$('fCups');
  const labels=new Map();
  function codeInput(el){return el===primary||el.matches?.('input[data-proc="cups"]');}
  function fieldsFor(el){return el===primary?[$('fProc'),$('fLateralidad')]:[el.closest('.qx-proc-row')?.querySelector('[data-proc="procedimiento"]'),null];}
  let seq=0;
  async function search(el){
   const value=el.value.trim(),id=++seq;
   if(value.length<2){list.replaceChildren();labels.clear();return;}
   try{
    const r=await api(catalogPath+'?q='+encodeURIComponent(value));
    if(id!==seq||el.value.trim()!==value||!$('patientModal').classList.contains('show'))return;
    labels.clear();for(const row of r.rows){labels.set(row.code,row.procedure);}
    list.replaceChildren(...r.rows.map(x=>newEl('option','',{value:x.code,label:x.procedure})));
    const code=codeOf(value),procedure=labels.get(code),[name]=fieldsFor(el);
    if(procedure&&name&&(!name.value.trim()||name.value===auto.get(name))){
     name.value=procedure;auto.set(name,procedure);
    }
   }catch{}
  }
  primary.setAttribute('list',list.id);
  section.addEventListener('focusin',e=>{if(codeInput(e.target))e.target.setAttribute('list',list.id);});
  section.addEventListener('input',e=>{
   const el=e.target;
   if(!codeInput(el))return;
   el.setAttribute('list',list.id);
   const [name]=fieldsFor(el),prior=name&&auto.get(name);
   if(prior&&prior===name.value){name.value='';auto.delete(name);}
   const hit=labels.get(codeOf(el.value));
   if(hit&&name&&!name.value.trim()){name.value=hit;auto.set(name,hit);}
   clearTimeout(filterTimer);filterTimer=setTimeout(()=>void search(el),150);
  });
 }
 function installCatalog(){
  const spot=$('programRegistryBtn');if(!spot||$('qxCupsRegister'))return;
  const button=newEl('button','Registro de CUPS',{type:'button',id:'qxCupsRegister',className:'btn soft',hidden:true});
  button.setAttribute('data-program-edit','');spot.after(button);
  dlg=newEl('dialog','',{id:'qxCupsDialog',className:'panel'});dlg.setAttribute('aria-labelledby','qxCupsTitle');
  const head=newEl('div','',{className:'modal-head'}),close=newEl('button','Cerrar',{type:'button',className:'btn soft'});
  head.append(newEl('h2','Registro de CUPS',{id:'qxCupsTitle'}),close);
  const query=newEl('input','',{type:'search',placeholder:'CUPS o procedimiento',maxLength:100});
  const records=newEl('ul','',{className:'qx-cups-records'}), status=newEl('p');status.setAttribute('role','status');
  const code=newEl('input','',{maxLength:32,required:true}), desc=newEl('input','',{maxLength:200,required:true});
  const manual=newEl('form','',{className:'qx-cups-form'}), save=newEl('button','Guardar CUPS',{type:'submit',className:'btn'});
  window.qxEditIcon?.(save,'save');
  manual.append(buildLabel('CUPS',code),buildLabel('Procedimiento',desc),save);
  const file=newEl('input','',{type:'file',accept:'.xlsx,.xls,.csv'}), preview=newEl('div','',{className:'qx-cups-preview'});
  const importButton=newEl('button','Importar al catálogo',{type:'button',className:'btn',hidden:true});
  const example=newEl('p','Columnas del archivo: CUPS y Procedimiento (o Descripción).');
  const excel=newEl('button','Descargar plantilla Excel',{type:'button',className:'btn soft sm'});
  excel.onclick=()=>{
   try{
    const xlsx=window.XLSX;
    if(!xlsx)throw Error('No se cargó el lector de Excel.');
    const book=xlsx.utils.book_new(),sheet=xlsx.utils.aoa_to_sheet([['CUPS','Procedimiento']]);
    sheet['!cols']=[{wch:18},{wch:90}];sheet['!autofilter']={ref:'A1:B1'};
    xlsx.utils.book_append_sheet(book,sheet,'CUPS');
    const guide=xlsx.utils.aoa_to_sheet([['QX360 · Catálogo de procedimientos'],['Usa una fila por código en la hoja CUPS. Máximo 20.000 filas.'],
     ['Cada código tiene seis caracteres. Usa texto para conservar ceros iniciales.'],['Procedimiento obligatorio, máximo 200 caracteres. Pega valores sin fórmulas.'],
     ['Al importar se actualiza la descripción de los códigos que ya existen.']]);
    guide['!cols']=[{wch:100}];xlsx.utils.book_append_sheet(book,guide,'Guía');
    xlsx.writeFile(book,'Plantilla_CUPS.xlsx');
   }catch(e){status.textContent=e.message;}
  };
  const template=newEl('a','Descargar plantilla CSV',{className:'btn soft sm',download:'Plantilla_CUPS.csv'});
  template.href='data:text/csv;charset=utf-8,%EF%BB%BFCUPS%3BProcedimiento%0D%0A';
  dlg.append(head,newEl('h3','Buscar en el catálogo'),buildLabel('Buscar',query),records,newEl('h3','Registrar un CUPS'),manual,
   newEl('h3','Importar Excel o CSV'),example,excel,template,buildLabel('Archivo de procedimientos',file),preview,importButton,status);
  document.body.append(dlg);
  let pending=[],read=0,fileRead=0,busy=false;
  function setBusy(x){busy=x;save.disabled=x;file.disabled=x;importButton.disabled=x;close.disabled=x;}
  function clearPreview(){fileRead++;pending=[];preview.replaceChildren();importButton.hidden=true;}
  async function refresh(){
   const id=++read;
   try{
    const r=await api(catalogPath+'?q='+encodeURIComponent(query.value));
    if(id!==read||!dlg.open)return;
    records.replaceChildren(...(r.rows.length?r.rows.map(x=>{const row=newEl('li');row.append(newEl('b',x.code),document.createTextNode(' '+x.procedure));return row;}):[newEl('li','Sin coincidencias.')]));
   }catch(e){if(id===read&&dlg.open)status.textContent=e.message;}
  }
  async function saveRows(rows){
   if(busy)return;setBusy(true);
   try{
    const r=await api(catalogPath,{method:'POST',body:JSON.stringify({rows})});
    status.textContent=r.total+' CUPS guardados o actualizados.';clearPreview();file.value='';await refresh();return true;
   }catch(e){status.textContent=e.message;}
   finally{setBusy(false);}
  }
  let queryTimer;
  query.addEventListener('input',()=>{clearTimeout(queryTimer);queryTimer=setTimeout(()=>void refresh(),140);});
  manual.onsubmit=async e=>{e.preventDefault();if(await saveRows([{code:code.value,procedure:desc.value}])){code.value='';desc.value='';}};
  file.onchange=async()=>{
   clearPreview();const id=fileRead,upload=file.files?.[0];if(!upload)return;status.textContent='';
   try{
    if(upload.size>5*1024*1024)throw Error('El archivo supera 5 MB.');
    if(!/\.(xls[x]?|csv)$/i.test(upload.name))throw Error('Selecciona un Excel o CSV.');
    if(!window.XLSX)throw Error('No está disponible el lector de archivos.');
    const r=readWorkbook(await upload.arrayBuffer(),window.XLSX);
    if(id!==fileRead||!dlg.open)return;
    if(r.errors.length){preview.append(newEl('p',r.errors.length+' filas por corregir. No se guardó nada.'),...r.errors.slice(0,8).map(x=>newEl('p',x)));return;}
    pending=r.rows;
    preview.append(newEl('p',pending.length+' códigos listos. Los códigos existentes actualizarán su descripción.'),...pending.slice(0,5).map(x=>newEl('p',x.code+' · '+x.procedure)));
    importButton.hidden=false;
   }catch(e){if(id===fileRead)status.textContent=e.message;}
  };
  importButton.onclick=()=>{if(pending.length)void saveRows(pending);};
  close.onclick=()=>{if(!busy)dlg.close();};
  dlg.addEventListener('cancel',e=>{if(busy)e.preventDefault();});
  dlg.addEventListener('close',()=>{clearPreview();file.value='';query.value='';code.value='';desc.value='';status.textContent='';});
  button.onclick=()=>{if(!dlg.open)dlg.showModal();void refresh();};
 }
 function mount(){installFields();installCatalog();}
 window.QxCups={mount,readWorkbook,validCode,intakeStart:()=>setIntake(true),forEdit:()=>setIntake(false),fromSlot:()=>{fromGrid=true},intakeActive:()=>newCase&&!fromGrid};
 mount();
})();
