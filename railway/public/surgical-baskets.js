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
function itemEditor(groups,initial=[],max=300){
 const box=el('div'),list=el('div'),edits=[];list.className='qxoc-list';
 function add(i={}){
  if(edits.length>=max)return;
  const g=el('select');for(const item of groups)g.append(opt(item,item));g.value=i.group||groups[1]||groups[0]||'';
  const name=input('text',i.name,170),present=input('text',i.presentation,100),unit=input('text',i.unit,30),quantity=input('number',i.quantity??'');
  name.required=unit.required=quantity.required=true;
  Object.assign(quantity,{min:'0.000001',max:'100000',step:'any'});
  const row=grid(label('Grupo',g),label('Insumo',name),label('Presentación',present),label('Unidad',unit),label('Cantidad prevista',quantity));
  row.classList.add('qx-basket-item');
  const entry={row,g,name,present,unit,quantity};
  row.append(btn('Quitar',()=>{edits.splice(edits.indexOf(entry),1);row.remove();}));
  edits.push(entry);list.append(row);
 }
 initial.forEach(add);box.append(list,btn('Agregar insumo',()=>add()));
 return {box,data:()=>edits.map(({g,name,present,unit,quantity})=>({group:g.value,name:name.value,presentation:present.value,unit:unit.value,quantity:quantity.valueAsNumber}))};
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
   if(r)shelf.append(table(['Insumo y presentación','Unidad','Cantidad prevista'],r.items.map(i=>[[i.name,i.presentation].filter(Boolean).join(' · '),i.unit,i.quantity])));
  };
  cups.onchange=()=>refresh('');
  basket.onchange=()=>refresh(basket.value);
  refresh(a?.basket);
  status.textContent=a?'La versión vigente de la canasta se confirma al guardar. Conserva los insumos adicionales.':'Selecciona el CUPS principal y confirma la canasta antes de enviar.';
  const extras=itemEditor(catalog.groups,a?.extra||[],100);
  const save=el('button','Guardar canasta para esta cirugía');save.className='btn primary';save.type='submit';
  form.append(grid(label('CUPS principal',cups),label('Canasta activa',basket)),shelf,el('h3','Insumos adicionales'),extras.box,save);content.append(form);
  form.onsubmit=e=>{e.preventDefault();void job(save,status,async()=>{
   const chosen=rows.find(r=>r.id===basket.value);if(!chosen||!current())return;
   await send('case',{id,principalCups:cups.value,basket:chosen.id,version:chosen.version,expectedRevision:a?.revision||0,extra:extras.data()});
   if(current()){d.close();alert('Canasta guardada. Aún no se ha enviado a Farmacia.','success');}
  });};
 }catch(e){if(current())status.textContent=e.message;}
}
async function configuration(host=$('qxBasketSettings')){
 if(!host)return;
 const box=panel('Canastas quirúrgicas'),status=note('Cargando…');host.replaceChildren(box);box.append(status);
 const original=site();
 try{
  const data=await get('catalog');if(!box.isConnected||original!==site())return;
  status.textContent='Configura el contenido previsto. Una canasta se activa solo tras validar sus cantidades.';
  const print=panel('Identificación de la hoja de gasto'),formP=el('form');
  const code=input('text',data.format?.code,55),version=input('text',data.format?.version,25),date=input('date',data.format?.publishedDate),ps=note();
  const saveP=Object.assign(el('button','Guardar identificación'),{type:'submit',className:'btn'});
  formP.append(grid(label('Código del formato',code),label('Versión',version),label('Fecha de publicación',date)),saveP,ps);print.append(formP);box.append(print);
  formP.onsubmit=e=>{e.preventDefault();void job(saveP,ps,async()=>{if(!box.isConnected||original!==site())return;await send('format',{code:code.value,version:version.value,publishedDate:date.value});ps.textContent='Datos del formato guardados.';});};
  const selector=el('select');selector.append(opt('Nueva canasta',''),...data.rows.map(r=>opt(r.name+' · '+r.specialty+(r.active?' (activa)':' (borrador)'),r.id)));
  const area=el('div');box.append(label('Canasta del catálogo',selector),area);
  function edit(){
   const row=data.rows.find(x=>x.id===selector.value);
   const form=el('form'),name=input('text',row?.name,130),specialty=input('text',row?.specialty,80),cups=el('textarea'),active=input('checkbox');
   name.required=specialty.required=true;cups.rows=2;cups.maxLength=4500;cups.value=(row?.cups||[]).join(', ');active.checked=!!row?.active;
   const editor=itemEditor(data.groups,row?.items||[]),save=Object.assign(el('button','Guardar canasta'),{type:'submit',className:'btn primary'}),local=note();
   form.append(grid(label('Nombre de la canasta',name),label('Especialidad',specialty),label('CUPS asociados (separados por coma o línea)',cups),label('Activar después de validar las cantidades',active)),editor.box,save,local);
   area.replaceChildren(form);
   form.onsubmit=e=>{e.preventDefault();void job(save,local,async()=>{
    if(original!==site()||!box.isConnected)return;
    await send('catalog',{id:row?.id,expectedVersion:row?.version??0,name:name.value,specialty:specialty.value,cups:cups.value.split(/[,;\n]/).map(x=>x.trim()).filter(Boolean),active:active.checked,items:editor.data()});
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
