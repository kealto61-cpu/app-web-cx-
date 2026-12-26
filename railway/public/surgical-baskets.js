(()=>{
'use strict';
const $=id=>document.getElementById(id);
const el=(tag,text)=>{const e=document.createElement(tag);if(text!==undefined)e.textContent=text;return e;};
const btn=(text,fn,primary=false)=>{const b=el('button',text);b.type='button';b.className=primary?'btn primary':'btn soft';b.onclick=fn;return b;};
const opt=(text,v)=>Object.assign(el('option',text),{value:String(v??'')});
const input=(type,value='',max=180)=>Object.assign(el('input'),{type,value,maxLength:type==='text'?max:524288});
const label=(title,field)=>{const l=el('label');l.className='field';field.setAttribute('aria-label',title);l.append(el('span',title),field);return l;};
const grid=(...items)=>{const v=el('div');v.className='qxoc-grid';v.append(...items);return v;};
const note=(t='')=>{const e=el('p',t);e.setAttribute('role','status');return e;};
const panel=(title)=>{const v=el('section');v.className='panel qxoc-panel';v.append(el('h3',title));return v;};
const site=()=>window.QxSites?.siteId()||'';
const nowMonthDay=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
let api,alert,dialog,seq=0,sending=false;
const send=(path,body)=>api('/api/baskets/'+path,{method:'POST',body:JSON.stringify(body)});
const get=(path,search={})=>api('/api/baskets/'+path+'?'+new URLSearchParams(search));
const job=async(button,status,fn)=>{
 if(button.disabled)return;button.disabled=true;status.textContent='';
 try{await fn();}catch(e){if(status.isConnected){status.setAttribute('role','alert');status.textContent=e.message||'No se completó la acción.';}}finally{button.disabled=false;}
};
function displayUnit(item){
 const unit=String(item.unit||'').trim(),presentation=String(item.presentation||'').trim();
 return !presentation||presentation.toLowerCase()===unit.toLowerCase()?unit:[unit,presentation].filter(Boolean).join(' · ');
}
function itemEditor(groups,initial=[],max=300){
 const box=el('div'),list=el('div'),edits=[];list.className='qxoc-list';
 function add(i={}){
  if(edits.length>=max)return;
  const g=el('select');for(const item of groups)g.append(opt(item,item));g.value=i.group||groups[1]||groups[0]||'';
  const name=input('text',i.name,170),unit=input('text',displayUnit(i),135),quantity=input('number',i.quantity??'');
  name.required=unit.required=quantity.required=true;
  Object.assign(quantity,{min:'0.000001',max:'100000',step:'any'});
  const row=grid(label('Grupo',g),label('Insumo',name),label('Unidad / presentación',unit),label('Cantidad prevista',quantity));
  row.classList.add('qx-basket-item');
  const entry={row,g,name,original:i,unit,quantity};
  row.append(btn('Quitar',()=>{edits.splice(edits.indexOf(entry),1);row.remove();}));
  edits.push(entry);list.append(row);
 }
 const addButton=btn('Agregar insumo',()=>add());
 window.qxEditIcon?.(addButton,'add');
 initial.forEach(add);box.append(list,addButton);
 return {box,data:()=>edits.map(({g,name,original,unit,quantity})=>{
  const unchanged=unit.value===displayUnit(original);
  return {group:g.value,name:name.value,presentation:unchanged?original.presentation||'':'',unit:unchanged?original.unit:unit.value,quantity:quantity.valueAsNumber};
 })};
}
function table(headers,rows){
 const frame=el('div');frame.className='qxoc-scroll';const t=el('table'),head=el('thead'),tr=el('tr'),body=el('tbody');
 for(const h of headers){const e=el('th',h);e.scope='col';tr.append(e);}head.append(tr);
 for(const r of rows){const tr=el('tr');for(const value of r){const cell=el('td');if(value instanceof Node)cell.append(value);else cell.textContent=value??'—';tr.append(cell);}body.append(tr);}
 t.append(head,body);frame.append(t);return frame;
}
function close(){if(dialog?.open)dialog.close();dialog?.remove();dialog=null;seq++;}
async function caseDialog(id){
 if(dialog?.open)return;
 const d=el('dialog'),serial=++seq,start=site();dialog=d;
 d.className='qxoc-dialog qxoc-surface';d.setAttribute('aria-label','Seleccionar canasta de la cirugía');
 const header=el('div');header.className='qxoc-dialog-head';header.append(el('h2','Seleccionar canasta'),btn('Cerrar',()=>d.close()));
 const status=note('Cargando canastas y CUPS del caso…'),content=el('div');d.append(header,status,content);
 d.addEventListener('close',()=>{d.remove();if(dialog===d){dialog=null;seq++;}});
 document.body.append(d);d.showModal();
 const current=()=>dialog===d&&d.open&&serial===seq&&start===site();
 try{
  const [catalog,detail]=await Promise.all([get('catalog'),get('case',{id})]);if(!current())return;
  const a=detail.assignment,cups=el('select'),basket=el('select'),shelf=el('div'),form=el('form');
  cups.append(opt('Selecciona el CUPS principal',''),...detail.procedures.map(x=>opt(x.cups+' · '+x.procedure,x.cups)));
  cups.required=detail.procedures.length>0;
  if(detail.procedures.length===1)cups.value=detail.procedures[0].cups;else if(a?.principalCups)cups.value=a.principalCups;
  basket.required=true;
  const rows=catalog.rows.filter(r=>r.active);
  if(!rows.length){status.textContent='No hay canastas activas. Primero valida el catálogo en Configuración → Canastas quirúrgicas.';return;}
  const refresh=(keep)=>{
   const selected=cups.value,first=rows.filter(r=>selected&&r.cups?.includes(selected));
   const suggest=new Set(first.map(r=>r.id)),other=rows.filter(r=>!suggest.has(r.id));
   basket.replaceChildren(opt('Selecciona una canasta',''),...[...first,...other].map(r=>opt((suggest.has(r.id)?'Sugerida · ':'')+r.name+' · '+r.specialty+' · v'+r.version,r.id)));
   if(keep&&rows.some(r=>r.id===keep))basket.value=keep;
   else if(first.length===1)basket.value=first[0].id;
   if(detail.procedures.length>1&&!selected){basket.value='';basket.disabled=true;}else basket.disabled=false;
   const r=rows.find(r=>r.id===basket.value);shelf.replaceChildren();
   if(r)shelf.append(table(['Insumo','Unidad / presentación','Cantidad prevista'],r.items.map(i=>[i.name,displayUnit(i),i.quantity])));
  };
  cups.onchange=()=>refresh('');
  basket.onchange=()=>refresh(basket.value);
  refresh(a?.basket);
  status.textContent=a?'La versión vigente de la canasta se confirma al guardar. Conserva los insumos adicionales.':'Selecciona el CUPS principal y confirma la canasta antes de enviar.';
  const extras=itemEditor(catalog.groups,a?.extra||[],100);
  const save=el('button','Guardar canasta para esta cirugía');save.className='btn primary';save.type='submit';
  window.qxEditIcon?.(save,'save');
  form.append(grid(label('CUPS principal',cups),label('Canasta activa',basket)),shelf,el('h3','Insumos adicionales'),extras.box,save);content.append(form);
  form.onsubmit=e=>{e.preventDefault();void job(save,status,async()=>{
   const chosen=rows.find(r=>r.id===basket.value);if(!chosen||!current())return;
   await send('case',{id,principalCups:cups.value,basket:chosen.id,version:chosen.version,expectedRevision:a?.revision||0,extra:extras.data()});
   if(current()){d.close();alert('Canasta guardada. Aún no se ha enviado a Farmacia.','success');}
  });};
 }catch(e){if(current())status.textContent=e.message;}
}
const basketHeaders=['Canasta','Especialidad','Grupo','Insumo','Unidad / presentación','Cantidad prevista'];
function basketTemplate(xlsx,groups,row){
 const book=xlsx.utils.book_new();
 const values=(row?.items||[]).map(i=>[row.name,row.specialty,i.group,i.name,displayUnit(i),i.quantity]);
 const sheet=xlsx.utils.aoa_to_sheet([basketHeaders,...values]);
 sheet['!cols']=[32,26,38,42,32,20].map(wch=>({wch}));sheet['!autofilter']={ref:'A1:F1'};
 xlsx.utils.book_append_sheet(book,sheet,'Insumos');
 const guide=xlsx.utils.aoa_to_sheet([
  ['QX360 · Cómo diligenciar la plantilla'],
  ['Una fila por insumo. Repite el nombre y la especialidad en todas las filas de cada canasta.'],
  ['Copia un grupo de la lista inferior. Escribe la unidad o presentación y una cantidad positiva.'],
  ['Usa valores sin fórmulas. Máximo 300 insumos por canasta, 50 canastas y 5.000 filas por archivo.'],
  ['Se actualiza la cantidad si coinciden grupo, insumo y unidad. Los demás insumos se conservan.'],
  ['Las nuevas canastas quedan en borrador. Revisa sus cantidades antes de activarlas.'],
  [],['Grupos admitidos'],...groups.map(g=>[g])]);
 guide['!cols']=[{wch:120}];xlsx.utils.book_append_sheet(book,guide,'Guía');
 return book;
}
const itemKey=i=>JSON.stringify([i.group,i.name,displayUnit(i)]).toLocaleLowerCase('es').normalize('NFKC');
function parseBaskets(input,xlsx,data){
 const book=xlsx.read(input,{type:'array',raw:true,sheetRows:5002,cellFormula:true});
 const sheet=book.Sheets.Insumos||book.Sheets[book.SheetNames[0]];
 if(!sheet?.['!ref'])throw Error('El archivo está vacío.');
 const range=xlsx.utils.decode_range(sheet['!fullref']||sheet['!ref']);
 if(range.e.r>5000||range.e.c>50)throw Error('Revisa el tamaño del archivo. Se admiten 5.000 filas y hasta 51 columnas.');
 const rows=xlsx.utils.sheet_to_json(sheet,{header:1,raw:true,defval:'',blankrows:true,range:0});
 const text=x=>String(x??'').trim(),fold=x=>text(x).toLocaleLowerCase('es').normalize('NFD').replace(/[\u0300-\u036f]/g,'');
 const header=(rows[0]||[]).map(v=>['unidad','presentacion'].includes(fold(v))?'unidad / presentacion':fold(v)),cols=basketHeaders.map(h=>header.indexOf(fold(h)));
 if(cols.some(i=>i<0||header.lastIndexOf(header[i])!==i))throw Error('Usa los seis encabezados originales de la plantilla de insumos.');
 const keyOf=(name,specialty)=>JSON.stringify([name,specialty].map(x=>x.toLocaleLowerCase('es').normalize('NFKC')));
 const catalog=new Map(data.rows.map(b=>[keyOf(b.name,b.specialty),b]));
 const baskets=new Map(),errors=[];let total=0;
 for(let r=1;r<rows.length;r++){
  const row=cols.map(i=>rows[r][i]),error=msg=>errors.push('Fila '+(r+1)+' · '+msg);
  if(cols.some(i=>sheet[xlsx.utils.encode_cell({r,c:i+range.s.c})]?.f)){error('Convierte las fórmulas en valores.');continue;}
  if(row.every(v=>!text(v)))continue;
  const [name,specialty,category,supply,unit,amount]=row.map(text);
  if(!name||!specialty||!supply||!unit){error('Completa canasta, especialidad, insumo y unidad.');continue;}
  if(name.length>130||specialty.length>80||supply.length>170||unit.length>135){error('Algún texto supera el límite de la ficha.');continue;}
  const group=data.groups.find(g=>fold(g)===fold(category));
  if(!group){error('Elige un grupo de la hoja Guía.');continue;}
  const quantity=Number(amount.replace(',','.'));
  if(!/^\d+(?:[.,]\d+)?$/.test(amount)||!(quantity>0&&quantity<=100000)){error('Cantidad no válida. Debe ser positiva y no superar 100.000.');continue;}
  const key=keyOf(name,specialty),existing=catalog.get(key);
  if(!baskets.has(key))baskets.set(key,{name:existing?.name||name,specialty:existing?.specialty||specialty,id:existing?.id,expectedVersion:existing?.version||0,
   active:!!existing?.active,items:new Map((existing?.items||[]).map(i=>[itemKey(i),i])),seen:new Set(),added:0,updated:0});
  const b=baskets.get(key),item={group,name:supply,presentation:'',unit,quantity},id=itemKey(item);
  if(existing&&b.items.size<existing.items.length){error('Hay insumos anteriores con la misma unidad. Revisa la canasta antes de importar.');continue;}
  if(b.seen.has(id)){error('Insumo repetido en '+name+'. Consolida la cantidad en una fila.');continue;}
  b.seen.add(id);
  if(!b.items.has(id))b.added++;else if(b.items.get(id).quantity!==quantity)b.updated++;
  b.items.set(id,b.items.has(id)?{...b.items.get(id),quantity}:item);total++;
  if(b.items.size>300)error('Se superan 300 insumos en '+name+'.');
 }
 if(baskets.size>50)throw Error('Divide la carga en archivos de hasta 50 canastas.');
 if(!total&&!errors.length)throw Error('Diligencia la hoja Insumos antes de cargar el archivo.');
 const batch=[...baskets.values()].map(({seen,items,...b})=>({...b,items:[...items.values()]}));
 if(batch.reduce((n,b)=>n+b.items.length,0)>5000)throw Error('El resultado supera los 5.000 insumos. Divide la carga.');
 return {batch,errors,total};
}
function importPanel(box,host,data,selector,original){
 const area=panel('Carga de insumos por Excel'),preview=el('div'),message=note(),file=input('file');
 file.accept='.xlsx,.xls';let revision=0,pending=null;
 const current=()=>area.isConnected&&original===site();
 const download=row=>{try{
  if(!window.XLSX)throw Error('No se cargó el lector de Excel.');
  window.XLSX.writeFile(basketTemplate(window.XLSX,data.groups,row),row?'Canasta_insumos.xlsx':'Plantilla_insumos_canastas.xlsx');
 }catch(e){message.textContent=e.message;}};
 const blank=btn('Descargar plantilla Excel',()=>download());
 const filled=btn('Descargar canasta seleccionada',()=>download(data.rows.find(r=>r.id===selector.value)));
 const reset=()=>{revision++;pending=null;preview.replaceChildren();apply.hidden=true;message.textContent='';filled.hidden=!selector.value;};
 const apply=btn('Guardar carga en el catálogo',()=>job(apply,message,async()=>{
  if(!pending||!current())return;
  const active=pending.filter(b=>b.active).length;
  if(!confirm('¿Guardar '+pending.length+' canasta(s) en esta sede? '+(active?active+' activas conservarán su estado y se actualizarán. ':'')+'Los insumos omitidos se conservarán.'))return;
  file.disabled=selector.disabled=true;
  try{
   const response=await send('catalog',{batch:pending,site:original});
   if(!current())return;
   alert(response.total+' canasta(s) guardadas. Las nuevas están en borrador.','success');
   await configuration(host);
  }finally{file.disabled=selector.disabled=false;}
 }),true);
 window.qxEditIcon?.(apply,'save');
 selector.addEventListener('change',()=>{file.value='';reset();});
 file.onchange=async()=>{
  reset();const token=revision,upload=file.files?.[0];if(!upload)return;
  try{
   if(!/\.xlsx?$/i.test(upload.name)||upload.size>5*1024*1024)throw Error('Selecciona un Excel de hasta 5 MB.');
   if(!window.XLSX)throw Error('No se cargó el lector de Excel.');
   const bytes=await upload.arrayBuffer();if(!current()||revision!==token)return;
   const {batch,errors,total}=parseBaskets(bytes,window.XLSX,data);
   if(errors.length){
    message.textContent=errors.length+' errores. Corrige el archivo y vuelve a cargarlo. No se guardó nada.';
    preview.append(...errors.slice(0,20).map(x=>el('p',x)));return;
   }
   message.textContent=total+' filas en '+batch.length+' canasta(s). Se conservarán los insumos omitidos.';
   preview.append(table(['Canasta','Especialidad','Estado','Nuevos','Cambios de cantidad','Total final'],batch.map(b=>[b.name,b.specialty,b.id?(b.active?'Activa':'Borrador'):'Nuevo borrador',b.added,b.updated,b.items.length])));
   for(const b of batch){
    const detail=el('details');detail.append(el('summary','Revisar '+b.name+' · '+b.specialty));
    detail.ontoggle=()=>{if(detail.open&&detail.childElementCount===1)detail.append(table(['Grupo','Insumo','Unidad / presentación','Cantidad'],b.items.map(i=>[i.group,i.name,displayUnit(i),i.quantity])));};
    preview.append(detail);
   }
   pending=batch;apply.hidden=false;
  }catch(e){if(current()&&revision===token)message.textContent=e.message;}
 };
 area.append(el('p','Una fila por insumo. Repite la canasta y la especialidad. Consulta los grupos en la hoja Guía. Guarda primero cualquier edición manual pendiente.'),grid(blank,filled),label('Cargar plantilla de insumos',file),message,preview,apply);
 box.append(area);reset();
}
async function configuration(host=$('qxBasketSettings')){
 if(!host)return;
 const box=panel('Canastas quirúrgicas'),status=note('Cargando…');host.replaceChildren(box);box.append(status);
 const original=site();
 try{
  const data=await get('catalog');if(!box.isConnected||original!==site())return;
  status.textContent='Configura los insumos de cada canasta o impórtalos desde Excel.';
  const print=panel('Identificación de la hoja de gasto'),formP=el('form');
  const code=input('text',data.format?.code,55),version=input('text',data.format?.version,25),date=input('date',data.format?.publishedDate),ps=note();
  const saveP=Object.assign(el('button','Guardar identificación'),{type:'submit',className:'btn'});
  window.qxEditIcon?.(saveP,'save');
  formP.append(grid(label('Código del formato',code),label('Versión',version),label('Fecha de publicación',date)),saveP,ps);print.append(formP);box.append(print);
  formP.onsubmit=e=>{e.preventDefault();void job(saveP,ps,async()=>{if(!box.isConnected||original!==site())return;await send('format',{code:code.value,version:version.value,publishedDate:date.value});ps.textContent='Datos del formato guardados.';});};
  const selector=el('select');selector.append(opt('Nueva canasta',''),...data.rows.map(r=>opt(r.name+' · '+r.specialty+(r.active?' (activa)':' (borrador)'),r.id)));
  const area=el('div');box.append(label('Canasta del catálogo',selector),area);
  importPanel(box,host,data,selector,original);
  function edit(){
   const row=data.rows.find(x=>x.id===selector.value);
   const form=el('form'),name=input('text',row?.name,130),specialty=input('text',row?.specialty,80),active=input('checkbox');
   name.required=specialty.required=true;active.checked=!!row?.active;
   const editor=itemEditor(data.groups,row?.items||[]),save=Object.assign(el('button','Guardar canasta'),{type:'submit',className:'btn primary'}),local=note();
   window.qxEditIcon?.(save,'save');
   const toggle=label('Activar',active);toggle.classList.add('qx-basket-active');
   form.append(grid(label('Nombre de la canasta',name),label('Especialidad',specialty),toggle),editor.box,save,local);
   area.replaceChildren(form);
   form.onsubmit=e=>{e.preventDefault();void job(save,local,async()=>{
    if(original!==site()||!box.isConnected)return;
    await send('catalog',{id:row?.id,expectedVersion:row?.version??0,name:name.value,specialty:specialty.value,cups:row?.cups||[],active:active.checked,items:editor.data()});
    alert('Canasta guardada.','success');await configuration(host);
   });};
  }
  selector.onchange=edit;edit();
 }catch(e){if(box.isConnected)status.textContent=e.message;}
}
async function pharmacy(host=$('qxBasketPharmacy')){
 if(!host)return;
 const box=panel('Canastas recibidas · Hoja de gasto'),day=input('date',$('date')?.value||nowMonthDay()),status=note(),out=el('div'),start=site();
 box.append(grid(label('Fecha de cirugía',day)),status,out);host.replaceChildren(box);let ticket=0;
 const refresh=async()=>{
  const n=++ticket;status.textContent='Cargando…';out.replaceChildren();
  try{
   const res=await get('inbox',{day:day.value});if(n!==ticket||start!==site()||!box.isConnected)return;
   status.textContent=res.rows.length?'':'No hay canastas enviadas para esta fecha y sede.';
   if(res.rows.length)out.append(table(['Hora','Quirófano','Procedimiento','Canasta','Formato'],res.rows.map(row=>{
    const dl=btn('Descargar hoja de gasto',()=>job(dl,status,async()=>{
     if(start!==site()||n!==ticket||!box.isConnected)return;
     const {sheet}=await get('sheet',{id:row.id});
     if(start===site()&&n===ticket&&box.isConnected)window.QxBasketExpensePdf.download(sheet,window.QxProgramChrome?.brand?.()||{});
    }));
    return [row.hour,row.room,row.procedure,row.basket+' · v'+row.version,dl];
   })));
  }catch(e){if(n===ticket&&box.isConnected)status.textContent=e.message;}
 };
 day.onchange=refresh;await refresh();
}
function mount(o){
 api=o.api;alert=o.alert;
 $('qxBasketSend')?.addEventListener('click',async e=>{
  const button=e.currentTarget,day=$('date').value,start=site();if(sending||!day)return;
  sending=true;button.disabled=true;
  try{
   const r=await send('send',{day});
   if(start===site()&&day===$('date').value)alert((r.sent?r.sent+' canastas enviadas a Farmacia.':'No hay canastas nuevas para enviar.')+(r.already?' Ya enviadas: '+r.already+'.':'')+(r.skipped?' Omitidas por cambios, datos incompletos o programa no actualizado: '+r.skipped+'.':''),r.sent?'success':'');
  }catch(e){if(start===site())alert(e.message,'error');}
  finally{sending=false;button.disabled=false;}
 });
}
window.QxBaskets={mount,caseDialog,configuration,pharmacy,close};
})();
