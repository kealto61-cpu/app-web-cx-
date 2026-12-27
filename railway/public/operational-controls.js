(()=>{
'use strict';
const base='/api/operational-controls/';
const KINDS={
  ENV_AREA:['FR-CE-009','Factores ambientales por área'],
  CLEAN_AREA:['FR-CE-010','Aseos de áreas'],
  CLEAN_CART:['FR-CE-011','Aseos del carro de paro'],
  CART_CHECK:['FR-CE-012','Verificación diaria del carro de paro'],
  CART_COUNT:['FR-CE-014','Inventario del carro de paro'],
  ENV_CART:['FR-CE-015','Factores ambientales del carro'],
  SERVICE_COUNT:['FR-CE-016','Inventario del servicio quirúrgico']
};
const MODULES={
  cleaning:['Aseos',['CLEAN_AREA'],'Rutinario, cierre o terminal.'],
  environment:['Factores ambientales',['ENV_AREA'],'Registra temperatura y humedad de las áreas.'],
  cart:['Carro de paro',['ENV_CART','CART_CHECK','CART_COUNT','CLEAN_CART'],'Ambiente, verificación diaria, inventario interno y aseo.'],
  inventory:['Inventario del servicio',['SERVICE_COUNT'],'Registra el conteo de insumos del servicio.']
};
const el=(tag,txt,cls)=>{const node=document.createElement(tag);if(txt!=null)node.textContent=txt;if(cls)node.className=cls;return node};
const button=(label,fn,primary=false)=>{const b=el('button',label,primary?'btn primary':'btn');b.type='button';b.addEventListener('click',fn);return b};
function back(name,action){
 const b=button('←',action);b.className='btn soft qxoc-back';b.setAttribute('aria-label',name);b.title=name;return b;
}
const note=t=>el('p',t,'qxoc-note');
const grid=(...items)=>{const d=el('div',null,'qxoc-grid');d.append(...items);return d};
const actions=(...items)=>{const d=el('div',null,'qxoc-actions');d.append(...items);return d};
const label=(txt,target,cls)=>{const l=el('label',null,cls);if(target.matches?.('input,select,textarea'))target.setAttribute('aria-label',txt);l.append(el('span',txt),target);return l};
const panel=(title)=>{const s=el('section',null,'card qxoc-panel');s.append(el('h3',title));return s};
const field=(type,params={})=>Object.assign(el(type==='textarea'?'textarea':'input'),type==='textarea'?params:{type,...params});
const option=(value,text)=>Object.assign(el('option',text),{value});
function select(entries,blank=''){const t=el('select');if(blank)t.append(option('',blank));for(const [value,text] of entries)t.append(option(value,text));return t;}
const legend=t=>{const s=el('fieldset');s.append(el('legend',t));return s};
const today=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const monthNow=()=>today().slice(0,7);
const normalizePlace=p=>typeof p==='string'?{key:p,name:p,type:'AREA'}:{...p,key:p.key??p.id,name:p.name??p.label,type:p.type??p.kind??'AREA'};
const recNote=r=>r.data?.note||r.note||'';
const recPlace=r=>typeof r.place==='string'?r.place:r.place?.name??r.place?.label??r.place?.key??'';
const recActor=r=>typeof r.actor==='string'?r.actor:r.actor?.name??r.actor?.displayName??'';
const isCart=k=>k.endsWith('_CART')||k.startsWith('CART_');
const shiftKinds=new Set(['ENV_AREA','ENV_CART','CART_CHECK','SERVICE_COUNT']);
const threeShifts=new Set(['ENV_AREA','ENV_CART','SERVICE_COUNT']);
const threeOptions=[['M','Mañana (M)'],['T','Tarde (T)'],['N','Noche (N)']];
const duties=k=>threeShifts.has(k)?threeOptions:shifts;
const shifts=[['C','C · mañana / corrido'],['N','N · noche']];
const shiftOf=r=>r.data?.shift||r.shift||'Sin turno asignado';
const post=(api,path,body)=>api(base+path,{method:'POST',body:JSON.stringify(body)});
const query=(path,fields={})=>base+path+'?'+new URLSearchParams(fields);
function newKey(){
 if(crypto.randomUUID)return crypto.randomUUID();
 const a=crypto.getRandomValues(new Uint8Array(16));a[6]=(a[6]&15)|64;a[8]=(a[8]&63)|128;
 const h=Array.from(a,n=>n.toString(16).padStart(2,'0')).join('');
 return h.replace(/^(.{8})(.{4})(.{4})(.{4})/,'$1-$2-$3-$4-');
}
function say(region,text='',error=false){if(error&&text&&globalThis.appAlert){region.textContent='';globalThis.appAlert(text,'error');return;}region.textContent=text?.message||text;region.classList.toggle('qxoc-error',error);if(error)region.setAttribute('role','alert');else region.setAttribute('role','status');}
function table(headers,rows){const wrap=el('div',null,'qxoc-scroll');wrap.tabIndex=0;wrap.setAttribute('aria-label','Tabla desplazable');const table=el('table'),head=el('thead'),hr=el('tr'),body=el('tbody');for(const h of headers){const th=el('th',h);th.scope='col';hr.append(th);}head.append(hr);for(const row of rows){const tr=el('tr');for(const value of row){const td=el('td');if(value instanceof Node)td.append(value);else td.textContent=value??'—';tr.append(td);}body.append(tr);}table.append(head,body);wrap.append(table);return wrap;}
function signature(title='Firma manual'){
 const box=legend(title),c=el('canvas',null,'qxoc-signature');c.width=720;c.height=200;c.setAttribute('aria-label',title+'; dibuja con el dedo o el mouse');const ctx=c.getContext('2d');ctx.strokeStyle='#132433';ctx.lineWidth=4;ctx.lineCap='round';ctx.lineJoin='round';let started=null,first=null,previous=null,hasInk=false;
 const point=e=>{const rect=c.getBoundingClientRect();return {x:Math.max(0,Math.min(c.width,(e.clientX-rect.left)*c.width/rect.width)),y:Math.max(0,Math.min(c.height,(e.clientY-rect.top)*c.height/rect.height))}};
 const drawing=e=>{if(e.pointerId!==started)return;const now=point(e);if(Math.hypot(now.x-first.x,now.y-first.y)>8)hasInk=true;ctx.beginPath();ctx.moveTo(previous.x,previous.y);ctx.lineTo(now.x,now.y);ctx.stroke();previous=now;};
 c.addEventListener('pointerdown',e=>{if(started!==null||e.button!==0)return;e.preventDefault();started=e.pointerId;c.setPointerCapture(e.pointerId);first=previous=point(e);});
 c.addEventListener('pointermove',drawing);
 c.addEventListener('pointerup',e=>{if(e.pointerId===started){drawing(e);started=null;}});
 c.addEventListener('pointercancel',e=>{if(e.pointerId===started)started=null;});
 box.append(note('Dibuja tu firma. El nombre y la hora se vinculan a tu sesión.'),c,actions(button('Borrar firma',()=>{started=null;hasInk=false;ctx.clearRect(0,0,c.width,c.height);})));
 return {box,value(){if(!hasInk)throw new Error('Falta la firma manual.');return c.toDataURL('image/png');}};
}
function fileData(file){
 if(!file)throw new Error('Adjunta la foto de la pantalla del desfibrilador.');
 if(!['image/jpeg','image/png'].includes(file.type))throw new Error('Usa una imagen JPEG o PNG.');
 if(file.size>1_400_000)throw new Error('La foto no debe superar 1,4 MB.');
 return new Promise((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=()=>reject(new Error('No se pudo leer la foto.'));r.readAsDataURL(file);});
}
function outputImage(source,description){
 if(typeof source!=='string'||!/^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(source))return null;
 const img=el('img',null,'qxoc-evidence');img.src=source;img.alt=description;return img;
}
let generation=0,sessionKey='',heartbeat=null,reminder=null,reminderToken='',manualDialog=null;
function closeReminder(){
 const d=reminder;reminder=null;reminderToken='';if(d){d.close();d.remove();}
}
const isReminderView=view=>view==='operationcontrols'||view==='indicadores';
function closeManual(){if(manualDialog?.open)manualDialog.close();manualDialog?.remove();manualDialog=null;}
function viewChanged(view){if(!isReminderView(view))closeReminder();if(view!=='operationcontrols')closeManual();}
function openReminder(api,session,canShow,run,meta,onClinical){
 if(!canShow()||typeof HTMLDialogElement==='undefined'||typeof HTMLDialogElement.prototype.showModal!=='function')return;
 const first=(meta.alerts||[]).find(a=>a.blocking&&!a.bypassed);
 if(!first){closeReminder();return;}
 const token=meta.day+'|'+first.id;
 if(reminder?.open&&reminderToken===token)return;
 if(reminder?.open)closeReminder();
 if(document.querySelector('dialog[open], .modal.show, .modal.open'))return;
 const d=el('dialog',null,'qxoc-dialog qxoc-surface');
 reminder=d;reminderToken=token;
 const head=el('h2','Control operativo pendiente');head.id='qxocReminderHeading';d.setAttribute('aria-labelledby',head.id);
 const body=el('div');
 d.append(head,note('Completa el registro programado para continuar en esta pantalla.'),body);
 if(onClinical)d.append(actions(button('Ir a Operativo sin cerrar el pendiente',()=>onClinical())));
 const mount=()=>enter(api,session,{host:body,required:first,onResolved:m=>{
   if(run!==generation||reminder!==d||reminderToken!==token)return;
   closeReminder();openReminder(api,session,canShow,run,m,onClinical);
 }});
 d.append(actions(button('Volver a cargar el formulario',()=>{if(!body.querySelector('form'))void mount();})));
 d.addEventListener('cancel',e=>e.preventDefault());
 d.addEventListener('close',()=>{d.remove();if(d===reminder)closeReminder();});
 document.body.append(d);d.showModal();
 void mount();
}
function reset(){
 generation++;sessionKey='';clearTimeout(heartbeat);heartbeat=null;closeReminder();closeManual();
 for(const id of ['qxOperationalContent','qxOperationalSettings','qxOperationalMetrics','qxOperationalReports'])document.getElementById(id)?.replaceChildren();
 const badge=document.getElementById('qxOperationalBadge');if(badge){badge.hidden=true;badge.textContent='';}
}
function sync(session,api,enabled,view=()=>null,onClinical){
 const key=session&&enabled&&!session.mustChangePin?String(session.token||session.user)+'|'+(window.QxSites?.siteId()||''):'';
 if(key===sessionKey)return;reset();if(!key)return;sessionKey=key;const run=generation;
 async function tick(){
   try{const m=await api(base+'meta?alerts=1');if(run!==generation)return;const n=(m.alerts||[]).filter(x=>!x.bypassed).length + Number(m.reviewCount||0);const b=document.getElementById('qxOperationalBadge');if(b){b.hidden=!n;b.textContent=n>99?'99+':String(n);b.setAttribute('aria-label',n+' controles operativos pendientes');}
    const canShow=()=>run===generation&&isReminderView(view());
    openReminder(api,session,canShow,run,m,onClinical);
   }
   catch{}finally{if(run===generation)heartbeat=setTimeout(tick,15000);}
 }
 void tick();
}
function noticeState(a){return a.bypassed?'Excepción registrada':a.late?'Vencido':'Pendiente';}
function setRecordButton(form,name){const b=button(name,()=>{},true);b.type='submit';form.append(actions(b));return b;}
const cleaningTypes={RUTINARIO:'Rutinario',CIERRE:'Cierre',TERMINAL:'Terminal'};
// Los registros históricos conservan el tipo con el que fueron firmados.
const cleanLabel={...cleaningTypes,DIARIO:'Terminal diario',SEMANAL:'Aseo profundo semanal'};
const summary=r=>{
 const d=r.data||{};
 if(r.kind.startsWith('ENV'))return d.temp+' °C · '+d.humidity+' % HR'+(d.outside?' · Fuera de rango':d.limits?'':' · Sin rango para evaluar');
 if(r.kind.startsWith('CLEAN'))return cleanLabel[d.frequency]||'Aseo registrado';
 if(r.kind==='CART_CHECK')return 'Sello '+d.seal+(d.sealStatus?' ('+d.sealStatus+')':'')+' · '+(d.items||[]).filter(i=>i.status==='NC').length+' NC';
 return (d.items||[]).length+' referencias o lotes';
};
function approval(r){return r.review?.status==='VALIDATED'?'Validado':r.review?.status==='RETURNED'?'Devuelto':r.kind==='CLEAN_AREA'?'Pendiente de validación':'Firmado';}
async function enter(api,session,options={}){
 const {host=document.getElementById('qxOperationalContent'),settings=false,metrics=false,reports=false,required=null,formPreset=null,onResolved=()=>{}}=options;
 if(!host)return;
 host.classList.add('qxoc-surface');
 const run=generation;const live=el('p','Cargando controles…');live.setAttribute('role','status');
 const tabs=el('div',null,'qxoc-tabs');const content=el('div');const alertBar=el('div');host.replaceChildren(live,tabs,content,alertBar);
 const current=()=>run===generation&&live.isConnected;
 let view=0,meta;
 const load=async()=>{meta=await api(base+'meta');meta.places=(meta.places||[]).map(normalizePlace);return meta;};
 const allowsKind=(p,k)=>!p.kinds?.length||p.kinds.includes(k);
 const canAt=(p,k)=>allowsKind(p,k)&&!!(p.access||meta.access)[isCart(k)?'cart':'record'];
 const has=k=>meta.places.some(p=>p.active!==false&&(p.type==='CART')===isCart(k)&&canAt(p,k));
 const visible=(k)=>k==='CLEAN_AREA'&&!!meta.access.review||has(k)||!!meta.access.export||!!meta.access.config;
 const safe=async(b,fn)=>{if(b)b.disabled=true;say(live);try{await fn();}catch(e){if(current())say(live,e,true);}finally{if(b)b.disabled=false;}};
 const page=(fn,arg)=>{const id=++view;content.replaceChildren();const main=el('div');content.append(main);void safe(null,()=>fn(main,arg,()=>current()&&id===view));};
 const findPlace=key=>meta.places.find(x=>x.key===key);
 const kindOptions=(f)=>Object.keys(KINDS).filter(f).map(k=>[k,KINDS[k][1]]);
 const placeOptions=(kind,includeInactive=false,captureOnly=false)=>meta.places.filter(p=>(p.type==='CART')===isCart(kind)&&(includeInactive||p.active!==false)&&(!captureOnly||canAt(p,kind))).map(p=>[p.key,p.name+(p.location?' · '+p.location:'')]);
 const refresh=async()=>{await load();if(current()&&!required&&!settings&&!formPreset)drawAlerts();};
 function drawAlerts(){
  alertBar.replaceChildren();const pending=(meta.alerts||[]).filter(x=>!x.bypassed);if(!pending.length)return;
  const app=panel('Registros programados pendientes');app.append(note('Los avisos no interrumpen la atención ni bloquean los módulos clínicos.'));
  for(const a of pending){
   const box=el('div',null,'qxoc-warning');box.append(el('strong',noticeState(a)+' · '+(KINDS[a.kind]?.[1]||a.kind)+' · '+(findPlace(a.place)?.name||a.place)+' · '+a.at+(a.shift?' · '+a.shift:'')));
   const links=actions();if(findPlace(a.place)?.active!==false&&findPlace(a.place)&&canAt(findPlace(a.place),a.kind))links.append(button('Registrar',()=>manual({kind:a.kind,place:a.place,slot:a.id,shift:a.shift,fixed:true})));
   if(a.blocking&&meta.access.config){const form=el('form');form.hidden=true;const reason=field('textarea',{rows:2,required:true,maxLength:400});form.append(label('Motivo de excepción',reason));const submit=setRecordButton(form,'Guardar excepción');form.onsubmit=e=>{e.preventDefault();void safe(submit,async()=>{await post(api,'bypass',{id:a.id,note:reason.value});await refresh();if(current())say(live,'Excepción registrada en la bitácora.');});};links.append(button('Registrar excepción',()=>{form.hidden=!form.hidden;if(!form.hidden)reason.focus();}));box.append(links,form);}else box.append(links);
   app.append(box);
  }
  alertBar.append(app);
 }
 async function capture(root,preset={}){
  if(preset.areaKey&&!formPreset)root.append(actions(back('Volver al área',()=>page(areaTasks,preset.areaKey))));
  const box=panel(preset.kind?KINDS[preset.kind][1]:'Registrar control operativo'),form=el('form');
  const kind=select(kindOptions(has),'Selecciona el registro');kind.required=true;
  const place=select([],'Selecciona la ubicación');place.required=true;
  const dynamic=el('div',null,'qxoc-fields');
  if(preset.place&&preset.fixed){
   form.append(note('Servicio / área: '+(findPlace(preset.place)?.name||preset.place)),dynamic);
  }else form.append(grid(label('Registro',kind),label('Ubicación',place)),dynamic);
  box.append(note('La fecha, la hora y el responsable quedan asociados al registro al guardar.'),form);root.append(box);
  if(preset.fixed&&preset.place){
   const target=findPlace(preset.place);
   if(!target||target.active===false||!canAt(target,preset.kind)){
    box.replaceChildren(note('El control ya no está disponible en esta ubicación.'));return;
   }
  }
  if(preset.kind)kind.value=preset.kind;
  if(preset.fixed||required)kind.disabled=true;
  if(required)place.disabled=true;
  let collect=null,clientKey=newKey(),fieldSequence=0;
  const updatePlaces=()=>{place.replaceChildren(option('','Selecciona la ubicación'),...placeOptions(kind.value,false,true).map(([k,n])=>option(k,n)));if(preset.place)place.value=preset.place;drawFields();};
  const drawFields=async()=>{
   const seq=++fieldSequence;dynamic.replaceChildren();collect=null;clientKey=newKey();form.onsubmit=e=>e.preventDefault();const site=findPlace(place.value);const k=kind.value;if(!site||!k)return;
   const sign=signature();const weekday=new Date((meta.day||today())+'T12:00:00Z').getUTCDay();
   const scheduled=(meta.schedules||[]).filter(s=>s.active!==false&&s.place===site.key&&s.kind===k&&(s.days||[]).includes(weekday));
   const shift=select(duties(k),'Selecciona un turno');
   const usesShift=shiftKinds.has(k);
   shift.required=usesShift;if(required)shift.disabled=true;
   const chosenSchedule=scheduled.find(x=>x.id===preset.slot);
   if(usesShift)shift.value=preset.shift||chosenSchedule?.shift||'';
   const slot=select([],'Selecciona una franja');if(required)slot.disabled=true;
   const slotLabel=label('Franja',slot),slotHint=note('');
   const slotRefresh=()=>{
    const matches=scheduled.filter(x=>!usesShift||!!shift.value&&x.shift===shift.value);
    const open=matches.filter(x=>!meta.time||x.at<=meta.time);
    slot.replaceChildren(option('','Selecciona una franja'),...open.map(x=>option(x.id,x.at)));
    slot.required=matches.length>0&&k!=='CART_CHECK';slotLabel.hidden=!matches.length;
    if(open.length===1)slot.value=open[0].id;
    if(open.some(x=>x.id===preset.slot))slot.value=preset.slot;
    slotHint.textContent=matches.length&&!open.length?'La franja abre a las '+matches[0].at+'.':'';
    if(matches.length&&!open.length&&k==='CART_CHECK')slot.required=true;
   };
   if(usesShift&&threeShifts.has(k)){
    const g=legend('Turno del registro');g.classList.add('qxoc-shift-choice');
    for(const [value,txt] of threeOptions){
     const radio=field('radio',{name:'record-duty-'+clientKey,value,required:true,checked:shift.value===value,disabled:!!required});
     radio.onchange=()=>{if(radio.checked){shift.value=value;slotRefresh();}};
     g.append(label(txt,radio,'qxoc-inline'));
    }
    dynamic.append(g);
   }else if(usesShift)dynamic.append(label('Turno del registro',shift));
   shift.onchange=slotRefresh;dynamic.append(slotLabel,slotHint);slotRefresh();
   if(k.startsWith('ENV')){
    const t=field('number',{required:true,step:'any'}),h=field('number',{required:true,step:'any',min:0,max:100});
    const detail=field('textarea',{maxLength:650,rows:2});const l=site.limits;
    const tl=l?.tempMin??l?.minTemp,th=l?.tempMax??l?.maxTemp,hl=l?.humidityMin??l?.minHumidity,hh=l?.humidityMax??l?.maxHumidity;
    const range=(a,b)=>a!=null&&b!=null;
    const warning=note('');warning.setAttribute('role','status');
    const check=()=>{const outside=!!((t.value!==''&&range(tl,th)&&(+t.value<tl||+t.value>th))||(h.value!==''&&range(hl,hh)&&(+h.value<hl||+h.value>hh)));detail.required=outside;warning.textContent=outside?'Fuera de rango. Registra la novedad antes de firmar.':!range(tl,th)||!range(hl,hh)?'No hay límites completos aprobados para evaluar esta ubicación.':'';};
    t.oninput=h.oninput=check;check();
    dynamic.append(grid(label('Temperatura (°C)',t),label('Humedad relativa (%)',h)),warning,label('Reporte si está fuera de rango',detail));
    collect=async()=>({data:{temp:t.valueAsNumber,humidity:h.valueAsNumber,note:detail.value,slot:slot.value||undefined}});
   }else if(k.startsWith('CLEAN')){
    const frequency=select(Object.entries(cleaningTypes),'Selecciona el tipo de aseo');frequency.required=true;const worker=field('text',{required:true,maxLength:140,autocomplete:'off'});
    dynamic.append(grid(label('Tipo de aseo',frequency),...(k==='CLEAN_AREA'?[label('Persona de Servicios Generales que realizó el aseo',worker)]:[])));
    dynamic.append(note(k==='CLEAN_AREA'?'Firma el auxiliar que registra. El jefe responsable del día recibe el aseo para validarlo.':'Firma únicamente el profesional de enfermería que realizó el aseo.'));
    collect=async()=>({data:{frequency:frequency.value,...(k==='CLEAN_AREA'?{worker:worker.value}:{})}});
   }else if(k==='CART_CHECK'){
    const seal=field('text',{required:true,maxLength:80,autocomplete:'off'});
    const sealStatus=select([['C','C · íntegro'],['NC','NC · no íntegro']],'Selecciona el estado del candado');sealStatus.required=true;
    const evidence=field('file',{required:true,accept:'image/jpeg,image/png'});
    const details=field('textarea',{maxLength:650,rows:2});
    const items=(site.checkItems?.length?site.checkItems:meta.checkItems||[]).map(i=>typeof i==='string'?i:i.name).filter(Boolean);
    if(!items.length){dynamic.append(note('Este carro aún no tiene una lista de chequeo configurada.'));return;}
    const codes=items.map(name=>{const s=select([['C','C · Cumple'],['NC','NC · No cumple']],'Elige C o NC');s.required=true;return {name,s};});
    codes.forEach(({s})=>s.onchange=()=>details.required=sealStatus.value==='NC'||codes.some(({s})=>s.value==='NC'));
    sealStatus.onchange=()=>details.required=sealStatus.value==='NC'||codes.some(({s})=>s.value==='NC');
    const f=legend('Lista de chequeo');f.append(grid(...codes.map(({name,s})=>label(name,s))));
    dynamic.append(grid(label('Estado del candado',sealStatus),label('Número de sello o SIN SELLO si no está disponible',seal),label('Foto de la pantalla del desfibrilador',evidence)),note('Adjunta solo la evidencia del equipo. No incluyas pacientes ni información clínica.'),f,label('Reporte de la novedad',details));
    if(preset.focusDischarge){evidence.tabIndex=0;requestAnimationFrame(()=>{if(evidence.isConnected)evidence.focus();});}
    collect=async()=>({photo:await fileData(evidence.files[0]),data:{seal:seal.value,sealStatus:sealStatus.value,items:codes.map(({name,s})=>({name,status:s.value})),note:details.value}});
   }else if(k==='SERVICE_COUNT'){
    const loading=note('Cargando inventario de Coordinación…');dynamic.append(loading);
    let inventory;
    try{inventory=await api(query('inventory-catalog',{place:site.key}));}
    catch(e){if(current()&&fieldSequence===seq){loading.textContent='';say(live,e,true);}return;}
    if(!current()||fieldSequence!==seq||!dynamic.isConnected)return;
    if(!inventory.items?.length){loading.textContent='Coordinación aún no ha definido el inventario para esta área.';return;}
    loading.textContent='Revisa cada insumo y digita la cantidad que encontraste.';
    const inputs=inventory.items.map(item=>({item,value:field('number',{min:0,max:10000000,step:'any',required:true})}));
    const list=el('div',null,'qxoc-list');
    for(const {item,value} of inputs){
     const row=el('div',null,'qxoc-record-row'),name=el('div');
     name.append(el('strong',item.name),note('Esperada: '+item.required+' '+item.unit));
     row.append(name,label('Cantidad encontrada · '+item.name,value));list.append(row);
    }
    dynamic.append(list);
    collect=async()=>({data:{catalogRevision:inventory.revision,items:inputs.map(({item,value})=>({id:item.id,count:value.valueAsNumber}))}});
   }else{
    const list=legend('Insumos y cantidades'),items=el('div',null,'qxoc-items'),lines=[];
    const addLine=()=>{
     const row=legend('Insumo');const name=field('text',{required:true,maxLength:140});const required=field('number',{min:0,step:'any'});const count=field('number',{required:true,min:0,step:'any'});const unit=field('text',{maxLength:40});const lot=field('text',{maxLength:80});const expiry=field('date');const obs=field('text',{maxLength:340});
     const entry={name,required,count,unit,lot,expiry,obs};
     row.append(grid(label('Nombre y presentación',name),label('Cantidad que debe haber (una vez por referencia)',required),label('Cantidad encontrada',count),label('Unidad, si aplica',unit),label('Lote, si aplica',lot),label('Vencimiento, si aplica',expiry),label('Observaciones',obs)),button('Quitar insumo',()=>{if(lines.length===1){say(live,'El inventario necesita al menos un insumo.',true);return;}lines.splice(lines.indexOf(entry),1);row.remove();}));
     lines.push(entry);items.append(row);
    };
    addLine();list.append(items,button('Agregar insumo',addLine));
    const next=field('date',{min:meta.day||today(),required:k==='CART_COUNT'});
    const oldSeal=field('text',{required:k==='CART_COUNT',maxLength:80}),newSeal=field('text',{required:k==='CART_COUNT',maxLength:80});
    const obs=field('textarea',{rows:2,maxLength:650});const co=field('checkbox');const n=field('text',{maxLength:140});
    const coSign=signature('Firma manual de la segunda persona');const extra=el('div');extra.hidden=true;extra.append(label('Nombre de la segunda persona que contó',n),coSign.box);
    co.onchange=()=>{extra.hidden=!co.checked;n.required=co.checked;if(co.checked)n.focus();};
    dynamic.append(list,grid(label('Próximo conteo',next),...(k==='CART_COUNT'?[label('Sello retirado',oldSeal),label('Sello nuevo',newSeal)]:[])),label('Observaciones generales',obs),label('Participó una segunda persona en el conteo',co,'qxoc-inline'),extra);
    collect=async()=>({data:{items:lines.map(x=>({name:x.name.value,required:x.required.value===''?null:x.required.valueAsNumber,count:x.count.valueAsNumber,unit:x.unit.value,lot:x.lot.value,expiry:x.expiry.value,note:x.obs.value})),nextDate:next.value,oldSeal:oldSeal.value,newSeal:newSeal.value,note:obs.value,...(co.checked?{coName:n.value,coSignature:coSign.value()}:{})}});
   }
   const locked=(meta.alerts||[]).filter(a=>a.blocking&&!a.bypassed);
   if(locked.length&&!locked.some(a=>a.place===site.key&&a.kind===k)){
    const msg=el('p','Hay un control prioritario pendiente. Regístralo o deja una excepción para continuar con este formulario administrativo.','qxoc-warning');dynamic.append(msg);return;
   }
   dynamic.append(sign.box);const submit=setRecordButton(dynamic,'Firmar y guardar');
   form.onsubmit=e=>{e.preventDefault();void safe(submit,async()=>{
    const signature=sign.value();const fields=await collect();
    await post(api,'records',{kind:k,place:site.key,signature,clientKey,...fields,data:{...fields.data,slot:slot.value||undefined,shift:usesShift?shift.value:undefined}});if(required||formPreset){await refresh();if(current())onResolved(meta);return;}await refresh();if(!current())return;page(browse,{kind:k,place:site.key,group:preset.group});say(live,'Registro firmado y guardado.');
   });};
  };
  kind.onchange=updatePlaces;place.onchange=drawFields;updatePlaces();
 }
 function manual(preset){
  if(manualDialog?.open)return;
  const d=el('dialog',null,'qxoc-dialog qxoc-surface'),title=el('h2','Nuevo registro'),body=el('div');
  title.id='qxocCaptureHeading';d.setAttribute('aria-labelledby',title.id);
  const toolbar=el('div',null,'qxoc-dialog-head');toolbar.append(title,button('Cerrar',()=>d.close()));
  d.append(toolbar,body);manualDialog=d;
  d.addEventListener('close',()=>{d.remove();if(manualDialog===d)manualDialog=null;});
  document.body.append(d);d.showModal();
  void enter(api,session,{host:body,formPreset:{...preset,fixed:true},onResolved:m=>{
   if(!d.open||manualDialog!==d)return;
   d.close();if(current()){meta=m;drawAlerts();say(live,'Registro firmado y guardado.');}
  }});
 }
 function cartPicker(){
  if(manualDialog?.open)return;
  const d=el('dialog',null,'qxoc-dialog qxoc-surface'),title=el('h2','Carros activos'),body=el('div');
  title.id='qxocCartsHeading';d.setAttribute('aria-labelledby',title.id);
  let goBack=()=>d.close();
  const previous=back('Volver a Control operativo',()=>goBack()),head=el('div',null,'qxoc-dialog-head');
  head.append(previous,title,button('Cerrar',()=>d.close()));d.append(head,body);
  const step=(heading,label,onBack)=>{title.textContent=heading;previous.setAttribute('aria-label',label);previous.title=label;goBack=onBack;title.tabIndex=-1;if(d.open)title.focus();};
  const card=(name,desc,open)=>{
   const b=button(name,open);b.className='card qxoc-module qxoc-choice-card';b.replaceChildren(el('strong',name),el('span',desc));return b;
  };
  const kinds=MODULES.cart[1];
  const chooseCart=()=>{
   step('Carros activos','Volver a Control operativo',()=>d.close());
   const deck=el('div',null,'qxoc-card-grid');
   for(const p of meta.places.filter(p=>p.type==='CART'&&p.active!==false&&kinds.some(k=>allowsKind(p,k)&&(canAt(p,k)||meta.access.export||meta.access.config)))){
    deck.append(card(p.name,p.location||'Elegir carro',()=>chooseTask(p.key)));
   }
   body.replaceChildren(deck.children.length?deck:note('No hay carros de paro activos para tu perfil.'));
  };
  const chooseTask=(key,saved=false)=>{
   const p=findPlace(key);
   if(!p||p.active===false){chooseCart();return;}
   step(p.name,'Volver a los carros activos',chooseCart);
   const deck=el('div',null,'qxoc-card-grid');
   const tasks=[
    ['CART_CHECK','Lista de chequeo','Candado, sello y verificación diaria.'],
    ['CART_COUNT','Conteo / inventario','Cantidades, lotes y vencimientos.'],
    ['CART_CHECK','Descarga del desfibrilador','Evidencia en la misma verificación diaria, sin crear otro registro.',true],
    ['ENV_CART','Factores ambientales','Temperatura y humedad.'],
    ['CLEAN_CART','Aseos','Rutinario, cierre o terminal.']
   ];
   for(const [kind,name,description,focusDischarge] of tasks){
    if(!allowsKind(p,kind))continue;
    if(canAt(p,kind))deck.append(card(name,description,()=>captureCart(kind,name,Boolean(focusDischarge))));
    else if(!focusDischarge&&(meta.access.export||meta.access.config))deck.append(card(name,'Consultar registros',()=>{d.close();page(browse,{kind,place:p.key,group:'cart'});}));
   }
   body.replaceChildren(...(saved?[el('p','Registro firmado y guardado.','qxoc-note')]:[]),deck);
   function captureCart(kind,name,focusDischarge){
    step(name+' · '+p.name,'Volver a las opciones del carro',()=>chooseTask(p.key));
    const capture=el('div');body.replaceChildren(capture);
    void enter(api,session,{host:capture,formPreset:{kind,place:p.key,fixed:true,focusDischarge},onResolved:m=>{
     if(!d.open||manualDialog!==d||!capture.isConnected||!current())return;
     meta=m;drawAlerts();chooseTask(p.key,true);
    }});
   }
  };
  manualDialog=d;d.addEventListener('close',()=>{d.remove();if(manualDialog===d)manualDialog=null;});
  document.body.append(d);chooseCart();d.showModal();
 }
 const areaKinds=['ENV_AREA','CLEAN_AREA','SERVICE_COUNT'];
 const availableAt=(p,k)=>allowsKind(p,k)&&(canAt(p,k)||p.access?.export||meta.access.config||
   (!p.access&&meta.access.export)||(k==='CLEAN_AREA'&&(p.access||meta.access).review));
 function navRow(name,description,action){
  const row=button(name,action),copy=el('span'),suffix=el('span','›');
  row.className='qxoc-nav-row';suffix.setAttribute('aria-hidden','true');
  copy.append(el('strong',name));if(description)copy.append(el('small',description));
  row.append(copy,suffix);return row;
 }
 function home(root,focusArea){
  const list=el('div',null,'qxoc-list'),heading=el('h3','Áreas');
  root.append(heading,list);
  for(const p of meta.places){
   if(p.type!=='AREA'||p.active===false||!areaKinds.some(k=>availableAt(p,k)))continue;
   const row=navRow(p.name,p.location,()=>page(areaTasks,p.key));list.append(row);
   if(p.key===focusArea)row.focus();
  }
  if(!list.children.length)list.replaceWith(note('No hay áreas activas habilitadas para tu perfil.'));
  const tools=el('div',null,'qxoc-list');
  if(meta.places.some(p=>p.type==='CART'&&p.active!==false&&MODULES.cart[1].some(k=>availableAt(p,k))))
   tools.append(navRow('Carro de paro','Selecciona el carro y el control.',cartPicker));
  if(Object.keys(KINDS).some(visible))
   tools.append(navRow('Historial de registros',meta.access.review?'Consulta y validación de aseos.':'Consultar registros por mes y ubicación.',()=>page(browse,{home:true})));
  if(tools.children.length)root.append(el('h3','Otros controles'),tools);
 }
 function areaTasks(root,key){
  const p=findPlace(key);
  if(!p||p.active===false||p.type!=='AREA'){page(home);return;}
  const title=el('h3',p.name),head=el('div',null,'qxoc-dialog-head'),list=el('div',null,'qxoc-list');
  head.append(back('Volver a las áreas',()=>page(home,key)),title);
  root.append(head,list);title.tabIndex=-1;title.focus();
  for(const group of ['environment','cleaning','inventory']){
   const [name,[kind],hint]=MODULES[group];
   if(!availableAt(p,kind)||!canAt(p,kind))continue;
   list.append(navRow(name,hint,()=>manual({kind,place:key})));
  }
  const review=(p.access||meta.access).review&&allowsKind(p,'CLEAN_AREA');
  list.append(navRow(review?'Ver registros y validar aseos':'Ver registros',p.name,()=>page(browse,{areaKey:key,place:key,kind:review?'CLEAN_AREA':''})));
 }
 async function browse(root,preset={},still){
  if(preset.areaKey)root.append(actions(back('Volver al área',()=>page(areaTasks,preset.areaKey))));
  else if(preset.group==='cart')root.append(actions(back('Volver a los carros',()=>{page(home);cartPicker();})));
  else if(preset.home)root.append(actions(back('Volver a las áreas',()=>page(home))));
  const box=panel(reports?'Formatos de Control operativo':'Registros de Control operativo');root.append(box);
  const period=field('month',{value:preset.month||monthNow()});
  const kind=select(reports?Object.entries(KINDS).map(([k,[code,title]])=>[k,code+' · '+title]):kindOptions(k=>preset.areaKey?areaKinds.includes(k)&&availableAt(findPlace(preset.areaKey),k):visible(k)&&(!preset.group||MODULES[preset.group][1].includes(k))),reports?'Selecciona un formato':preset.group?'':'Todos los registros');
  const place=select([],'Todas las ubicaciones');
  const sub=el('div'),out=el('div');box.append(grid(label('Mes',period),label('Registro',kind),label('Ubicación',place)),sub,out);
  kind.value=preset.kind||'';
  const setPlace=v=>{
   const available=kind.value?placeOptions(kind.value,true):meta.places.map(p=>[p.key,p.name+(p.location?' · '+p.location:'')]);
   place.replaceChildren(option('','Todas las ubicaciones'),...available.map(([k,n])=>option(k,n)));place.value=available.some(([k])=>k===v)?v:'';
  };setPlace(preset.place);if(preset.areaKey)place.disabled=true;
  let refreshId=0;
  const loadRows=async()=>{
   const req=++refreshId;out.replaceChildren(...(reports?[]:[note('Cargando registros…')]));sub.replaceChildren();
   if(!period.value){out.replaceChildren(note('Selecciona un mes.'));return;}
   const filter={month:period.value,...(kind.value?{kind:kind.value}:{}),...(place.value?{place:place.value}:{})};
   if(reports){
    if(filter.kind&&(filter.place||!filter.kind.startsWith('ENV')&&filter.kind!=='CART_CHECK')){
     const makePdf=(label,attachEvidence=false)=>{
      let dl;dl=button(label,()=>safe(dl,async()=>{
      const detail=await post(api,'export',filter);
      if(attachEvidence){
       for(const row of detail.records.filter(r=>r.hasPhoto)){
        if(!still()||req!==refreshId)return;
        try{row.photo=(await api(query('evidence',{id:row.id}))).photo;}catch{throw new Error('No se pudo abrir la evidencia del '+row.day+'. Descarga la matriz sin anexos o vuelve a intentar.');}
       }
      }if(!still()||req!==refreshId)return;
      const renderer=window.QxOperationalControlsPdf;
      if(!renderer?.download)throw new Error('No está disponible el generador de PDF. Actualiza la página.');
      let identity={};try{identity=await api('/api/programming/identity-public');identity=identity.identity||identity;}catch{}
      await renderer.download({...filter,...detail,place:findPlace(filter.place),places:meta.places,brand:window.QxProgramChrome?.brand?.()||identity,siteName:meta.site?.name,viewer:meta.name});
     }),!attachEvidence);return dl;};sub.append(actions(makePdf('Descargar PDF'),...(filter.kind==='CART_CHECK'?[makePdf('PDF con fotos',true)]:[])));
    }else sub.append(note('Selecciona un tipo de registro y, para matrices diarias, una ubicación. Se descarga un formato por vez.'));
    return;
   }
   const r=await api(query('records',filter));if(!still()||req!==refreshId)return;
   const rows=r.records||[];out.replaceChildren();if(!rows.length){out.append(note('No hay registros para estos filtros.'));return;}
   out.append(table(['Fecha y hora','Turno','Registro','Ubicación','Registró','Resultado','Estado','Detalle'],rows.map(item=>[
    item.day+' '+item.time,shiftKinds.has(item.kind)?shiftOf(item):'—',KINDS[item.kind]?.[1],item.placeName||recPlace(item),recActor(item),summary(item),approval(item),
    button('Ver registro',()=>page(detailRecord,{id:item.id,previous:{...filter,group:preset.group,areaKey:preset.areaKey,home:preset.home},summary:item}))
   ])));
  };
  const update=()=>safe(null,loadRows);kind.onchange=()=>{setPlace(place.value);void update();};place.onchange=period.onchange=()=>void update();
  await loadRows();
 }
 async function detailRecord(root,{id,previous,summary:initial},still){
  const back=button('Volver a registros',()=>page(browse,previous));root.append(actions(back));
  const r=await api(query('records',{id}));if(!still())return;const item=r.record||r.records?.[0]||initial;
  const box=panel(KINDS[item.kind]?.[1]||'Detalle del registro'),d=item.data||{};
  box.append(el('p',(item.placeName||recPlace(item))+' · '+item.day+' '+item.time+(shiftKinds.has(item.kind)?' · '+shiftOf(item):'')),el('p','Registró: '+recActor(item)+' · '+approval(item)),el('p',summary(item)));
  if(d.worker)box.append(el('p',(item.kind==='CLEAN_AREA'?'Realizó (Servicios Generales): ':'Realizó: ')+d.worker));
  if(recNote(item))box.append(el('p',recNote(item)));
  if(item.kind==='CART_CHECK'){
   if(d.items?.length)box.append(table(['Criterio','Resultado'],d.items.map(i=>[i.name,i.status])));
   const target=el('div');const b=button('Ver foto adjunta',()=>safe(b,async()=>{
    const fetched=await api(query('evidence',{id:item.id}));if(!still())return;
    const pic=outputImage(fetched.photo,'Evidencia de la pantalla del desfibrilador');if(!pic)throw new Error('No se encontró una fotografía.');
    target.replaceChildren(pic);
   }));box.append(actions(b),target);
  }else if(['CART_COUNT','SERVICE_COUNT'].includes(item.kind)&&d.items?.length){
   box.append(table(['Insumo','Objetivo','Contado','Lote','Vence','Observación'],d.items.map(i=>[i.name,i.required,i.count,i.lot||'—',i.expiry||'—',i.note||'—'])));
   if(d.nextDate)box.append(el('p','Próximo conteo: '+d.nextDate));
   if(d.oldSeal||d.newSeal)box.append(el('p','Sello retirado: '+d.oldSeal+' · Sello nuevo: '+d.newSeal));
   if(d.coName)box.append(el('p','Segundo participante: '+d.coName));
  }
  const sig=outputImage(item.signature,'Firma de quien registró');if(sig)box.append(sig);
  if(item.review){
   const v=item.review;box.append(el('p',(v.status==='VALIDATED'?'Validó: ':'Devolvió: ')+(v.actor?.name||v.actor||'')+' · '+[v.day,v.time].filter(Boolean).join(' ')));
   if(v.note)box.append(el('p',v.note));const vSignature=outputImage(v.signature,'Firma de validación');if(vSignature)box.append(vSignature);
  }
  root.append(box);
  if(item.amendments?.length){
   const log=panel('Rectificaciones firmadas');
   for(const a of item.amendments){
    const signed=el('div');signed.append(el('p',a.day+' '+a.time+' · '+a.actor),el('p',a.note));
    const ink=outputImage(a.signature,'Firma de rectificación');if(ink)signed.append(ink);
    log.append(signed);
   }
   root.append(log);
  }
  if(r.canAmend||item.canAmend){
   const am=panel('Rectificar sin sustituir el registro'),form=el('form');
   const reason=field('textarea',{rows:3,maxLength:800,required:true}),sign=signature('Firma manual de rectificación');
   form.append(label('Motivo y aclaración',reason),sign.box);const submit=setRecordButton(form,'Guardar rectificación');
   form.onsubmit=e=>{e.preventDefault();void safe(submit,async()=>{await post(api,'amendments',{id:item.id,note:reason.value,signature:sign.value()});if(!still())return;page(detailRecord,{id:item.id,previous,summary:item});say(live,'Rectificación guardada. El registro original se conserva.');});};
   am.append(form);root.append(am);
  }
  if(item.kind==='CLEAN_AREA'&&!item.review&&meta.access.review){
   if(item.day===meta.day&&meta.chief?.name&&meta.name!==meta.chief.name){box.append(note('Validación a cargo de '+meta.chief.name+'.'));return;}
   const review=panel('Validar aseo · '+summary(item)),form=el('form');
   const choice=select([['VALIDATED','Validar'],['RETURNED','Devolver']], 'Selecciona una decisión');choice.required=true;
   const obs=field('textarea',{rows:2,maxLength:650});const sign=signature('Firma manual del jefe que valida');sign.box.hidden=true;
   choice.onchange=()=>{sign.box.hidden=choice.value!=='VALIDATED';obs.required=choice.value==='RETURNED';};
   form.append(grid(label('Decisión',choice),label('Observación',obs)),sign.box);const b=setRecordButton(form,'Guardar decisión');
   form.onsubmit=e=>{e.preventDefault();void safe(b,async()=>{
    await post(api,'review',{id:item.id,status:choice.value,note:obs.value,signature:choice.value==='VALIDATED'?sign.value():undefined});
    await refresh();if(!still())return;page(detailRecord,{id:item.id,previous,summary:item});say(live,'Decisión registrada.');
   });};review.append(form);root.append(review);
  }
 }
 async function indicators(root,_arg,still){
  const box=panel('Indicadores de Control operativo'),period=field('month',{value:monthNow()});
  const place=select(meta.places.filter(p=>(p.access||meta.access).export).map(p=>[p.key,p.name]),'Todas las ubicaciones autorizadas'),out=el('div');
  root.append(box);box.append(grid(label('Mes',period),label('Ubicación',place)),out);
  let pending=0;
  const fetchMetrics=async()=>{
   const id=++pending;if(!period.value){out.replaceChildren(note('Selecciona el mes.'));return;}
   out.replaceChildren(note('Calculando indicadores…'));
   const m=await api(query('indicators',{month:period.value,...(place.value?{place:place.value}:{})}));
   if(!still()||id!==pending)return;
   const t=m.totals||{},ratio=(a,b)=>b?a+' de '+b+' ('+(100*a/b).toLocaleString('es-CO',{maximumFractionDigits:1})+' %)':'No aplica';
   out.replaceChildren(table(['Indicador','Resultado'],[
    ['Firmados oportunos / programados',ratio(t.onTime,t.scheduled)],['Pendientes de registro',t.pending??'—'],
    ['Aseos validados / registrados',ratio(t.validated,t.cleaned)],['Lecturas desviadas / evaluadas',ratio(t.outside,t.measured)],
    ['Verificaciones con NC / firmadas',ratio(t.checkNC,t.checked)]
   ]));
  };
  period.onchange=place.onchange=()=>void safe(null,fetchMetrics);await fetchMetrics();
 }
 async function config(root){
  const box=panel('Ubicaciones y carros de paro'),form=el('form');let editKey='';
  const list=select(meta.places.map(p=>[p.key,p.name]),'Crear nueva ubicación');
  const name=field('text',{maxLength:100,required:true}),type=select([['AREA','Área adicional sin personal fijo'],['CART','Carro de paro']]);
  const where=field('text',{maxLength:100});
  const placeActive=field('checkbox',{checked:true}),restricted=field('checkbox');
  const items=field('textarea',{rows:4,maxLength:3000});
  const itemsLabel=label('Criterios aprobados de chequeo (uno por línea)',items);itemsLabel.hidden=true;
  const values=['tempMin','tempMax','humidityMin','humidityMax'];
  const numberFields=values.map((_,i)=>field('number',{step:'any',...(i>=2?{min:0,max:100}:{})}));
  const ranges=legend('Límites ambientales institucionales');
  ranges.append(note('Deja sin diligenciar si aún no hay un rango aprobado. No se asigna un rango por defecto.'),grid(...['Temperatura mínima (°C)','Temperatura máxima (°C)','Humedad mínima (%)','Humedad máxima (%)'].map((s,i)=>label(s,numberFields[i]))));
  const enabled=legend('Controles habilitados por ubicación');
  const enabledKinds=Object.keys(KINDS).map(k=>({k,check:field('checkbox',{checked:true})}));
  const suggestions=button('Usar propuesta como base',()=>{
   if(items.value.trim())return say(live,'La propuesta no reemplaza criterios ya escritos.',true);
   items.value=['Acceso, limpieza e integridad del carro','Ruedas y frenos','Desfibrilador y batería','Verificación de descarga conforme al fabricante','Palas, parches, cables y accesorios','Monitor y accesorios','Tabla rígida de RCP','Funcionamiento del aspirador','Disponibilidad de oxígeno','Bolsa-válvula-mascarilla','Elementos de vía aérea','Dotación externa e inventario vigente'].join('\n');
   say(live,'Propuesta editable; valida cada criterio antes de guardarlo.');
  });
  const suggestionsRow=actions(suggestions);
  function setType(){const cart=type.value==='CART';itemsLabel.hidden=suggestionsRow.hidden=!cart;where.required=cart;
   const legendTitle=enabled.querySelector('legend');
   enabled.replaceChildren(legendTitle,grid(...enabledKinds.filter(x=>isCart(x.k)===cart).map(x=>label(KINDS[x.k][1],x.check,'qxoc-inline'))));
  }
  function pullPlace(){
   editKey=list.value;const p=findPlace(editKey);name.value=p?.name||'';type.value=p?.type||'AREA';type.disabled=!!p;where.value=p?.location||'';placeActive.checked=p?.active!==false;restricted.checked=p?.restricted===true;items.value=(p?.checkItems||[]).join('\n');enabledKinds.forEach(x=>x.check.checked=!p?.kinds?.length||p.kinds.includes(x.k));numberFields.forEach((f,i)=>f.value=p?.limits?.[values[i]]??'');setType();
  }
  list.onchange=pullPlace;type.onchange=setType;
  form.append(label('Ubicación para editar',list),grid(label('Nombre',name),label('Tipo',type),label('Ubicación física o referencia',where)),label('Disponible para nuevos registros',placeActive,'qxoc-inline'),label('Restringir acceso a permisos explícitos por ubicación',restricted,'qxoc-inline'),note('Las áreas adicionales y los carros no se asignan a personal fijo. Desactivar conserva el historial.'),itemsLabel,suggestionsRow,enabled,ranges);
  const submit=setRecordButton(form,'Guardar ubicación');pullPlace();
  const limits=()=>{
   const v=numberFields.map(f=>f.value===''?null:f.valueAsNumber);
   if(v.every(x=>x===null))return null;
   if(v.some(x=>x===null)||v[0]>=v[1]||v[2]>=v[3])throw new Error('Ingresa los cuatro límites. Cada mínimo debe ser menor que el máximo.');
   return Object.fromEntries(values.map((k,i)=>[k,v[i]]));
  };
  form.onsubmit=e=>{e.preventDefault();void safe(submit,async()=>{
   const kinds=enabledKinds.filter(x=>x.check.checked&&isCart(x.k)===(type.value==='CART')).map(x=>x.k);if(!kinds.length)throw new Error('Habilita por lo menos un control para la ubicación.');
   await post(api,'places',{kinds,key:editKey||undefined,name:name.value,type:type.value,location:where.value,active:placeActive.checked,restricted:restricted.checked,limits:limits(),checkItems:items.value.split(/\r?\n/).map(t=>t.trim()).filter(Boolean)});
   await refresh();page(config);say(live,'Ubicación guardada.');
  });};
  box.append(form);root.append(box);
  if(meta.users?.length){
   const grants=panel('Permisos por usuario y ubicación'), gf=el('form');
   const gp=select(meta.places.map(p=>[p.key,p.name]),'Selecciona una ubicación');
   const gu=select(meta.users.map(u=>[u.id,u.name+(u.role?' · '+u.role:'')]),'Selecciona un usuario');
   gp.required=gu.required=true;
   const choices=[['record','Registrar controles de área'],['cart','Registrar controles de carro'],['review','Validar aseos según asignación'],['export','Exportar registros y consultar evidencias']];
   const checks=choices.map(()=>field('checkbox'));
   const applyGrant=()=>{const selected=(meta.grants||[]).find(g=>g.place===gp.value&&g.userId===gu.value);checks.forEach((c,i)=>c.checked=!!selected?.actions?.includes(choices[i][0]));};
   gp.onchange=gu.onchange=applyGrant;grants.append(note('Estos permisos se aplican únicamente a la ubicación de esta sede. Dejar todas las opciones desmarcadas retira la asignación explícita.'));
   gf.append(grid(label('Ubicación del permiso',gp),label('Usuario de la sede',gu)),grid(...choices.map((x,i)=>label(x[1],checks[i],'qxoc-inline'))));
   const gs=setRecordButton(gf,'Guardar permisos');
   gf.onsubmit=e=>{e.preventDefault();void safe(gs,async()=>{await post(api,'grants',{place:gp.value,userId:gu.value,actions:choices.filter((_,i)=>checks[i].checked).map(x=>x[0])});await refresh();page(config);say(live,'Permisos guardados.');});};
   grants.append(gf);root.append(grants);
  }
  const chief=panel('Jefe responsable del día');
  chief.append(note(meta.chief?'Responsable del día: '+meta.chief.name:'Todavía no se ha designado al responsable del día para esta sede.'));
  const persons=select((meta.chiefs||[]).map(p=>[p.id,p.name+(p.job?' · '+p.job:'')]),'Selecciona un enfermero activo');
  const cf=el('form');cf.append(label('Enfermero responsable',persons));persons.required=true;const cs=setRecordButton(cf,'Designar responsable');
  cf.onsubmit=e=>{e.preventDefault();void safe(cs,async()=>{await post(api,'chief',{userId:persons.value});await refresh();page(config);say(live,'Jefe responsable asignado.');});};chief.append(cf);root.append(chief);
  const ic=panel('Inventario del servicio · Entrega del puesto'),picker=select(meta.places.filter(p=>p.type==='AREA'&&p.active&&allowsKind(p,'SERVICE_COUNT')).map(p=>[p.key,p.name]),'Selecciona un área'),catalogHost=el('div');
  ic.append(note('Coordinación define las referencias y la cantidad esperada. El auxiliar solo registra el conteo y firma.'),label('Área del inventario',picker),catalogHost);root.prepend(ic);
  let catalogTurn=0;
  const editCatalog=async()=>{
   const n=++catalogTurn,key=picker.value;catalogHost.replaceChildren();if(!key)return;
   const d=await api(query('inventory-catalog',{place:key}));if(n!==catalogTurn||!catalogHost.isConnected)return;
   const f=el('form'),rows=el('div'),items=[];
   const add=(stored={})=>{
    const itemName=field('text',{required:true,maxLength:140,value:stored.name||''}),unit=field('text',{required:true,maxLength:40,value:stored.unit||''}),required=field('number',{required:true,min:0,max:10000000,step:'any',value:stored.required??''});
    const row=grid(label('Insumo',itemName),label('Unidad',unit),label('Cantidad esperada',required)),ref={id:stored.id,itemName,unit,required};
    row.append(button('Quitar',()=>{items.splice(items.indexOf(ref),1);row.remove();}));items.push(ref);rows.append(row);
   };
   if(d.items.length)d.items.forEach(add);else add();
   f.append(rows,actions(button('Agregar insumo',()=>add())));const save=setRecordButton(f,'Guardar inventario esperado');
   f.onsubmit=e=>{e.preventDefault();void safe(save,async()=>{
    await post(api,'inventory-catalog',{place:key,revision:d.revision,items:items.map(({id,itemName,unit,required})=>({id,name:itemName.value,unit:unit.value,required:required.valueAsNumber}))});
    if(n===catalogTurn){await editCatalog();say(live,'Inventario esperado guardado.');}
   });};
   let dirty=false;
   f.addEventListener('input',()=>{dirty=true});
   f.addEventListener('click',e=>{if(e.target.closest('button[type=button]'))dirty=true});
   const valid=()=>current()&&catalogHost.isConnected&&n===catalogTurn&&key===picker.value;
   window.QxCatalogExcel.mount(catalogHost,{
    site:meta.site,area:{id:key,label:findPlace(key).name},rows:d.items,revision:d.revision,current:valid,
    save:async changes=>{
     if(dirty)throw Error('Guarda los cambios manuales antes de importar.');
     if(!valid())return;
     await post(api,'inventory-catalog',{place:key,revision:d.revision,items:changes});
     if(valid()){await editCatalog();say(live,'Inventario actualizado.');}
    }
   });
   catalogHost.append(f);
  };
  picker.onchange=()=>void safe(null,editCatalog);
  const sbox=panel('Horarios y recordatorios'),sf=el('form');
  sbox.append(note('Hora de Colombia. La ventana obligatoria se abre al vencer la hora programada en Control operativo o Indicadores. La duración indica cuándo pasa a vencido; no bloquea la atención clínica.'));
  const entries=meta.schedules||[], edit=select(entries.map(x=>[x.id,(findPlace(x.place)?.name||x.place)+' · '+(KINDS[x.kind]?.[1]||x.kind)+' · '+x.at+(x.shift?' · '+x.shift:x.legacy?' · Sin turno asignado':'')+(x.active===false?' · Inactivo':'')]),'Crear nueva programación');
  const what=select(kindOptions(()=>true),'Selecciona un registro'),whereNext=select([],'Selecciona una ubicación');
  const duty=select(shifts,'Selecciona un turno'),dutyLabel=label('Turno del aviso',duty);
  const time=field('time',{required:true}),duration=field('number',{min:1,max:720,required:true,value:60});
  const locking=field('checkbox',{checked:true}),active=field('checkbox',{checked:true});
  const chooseDays=legend('Días de la semana'), names=['Domingo','Lunes','Martes','Miércoles','Jueves','Viernes','Sábado'];
  const dayInputs=names.map((n,i)=>field('checkbox',{checked:i>=1&&i<=5}));
  chooseDays.append(grid(...names.map((n,i)=>label(n,dayInputs[i],'qxoc-inline'))));
  what.required=whereNext.required=true;
  const recalc=()=>{duty.replaceChildren(option('','Selecciona un turno'),...duties(what.value).map(([v,t])=>option(v,t)));dutyLabel.hidden=!(duty.required=shiftKinds.has(what.value));whereNext.replaceChildren(option('','Selecciona una ubicación'),...placeOptions(what.value).filter(([key])=>allowsKind(findPlace(key),what.value)).map(([k,n])=>option(k,n)));};
  what.onchange=recalc;
  edit.onchange=()=>{
   const e=entries.find(x=>x.id===edit.value);what.value=e?.kind||'';recalc();duty.value=e?.shift||'';whereNext.value=e?.place||'';time.value=e?.at||'';duration.value=e?.window??60;locking.checked=e?!!e.blocking:true;active.checked=e?.active!==false;dayInputs.forEach((f,i)=>f.checked=e?.days?e.days.includes(i):i>=1&&i<=5);
  };
  sf.append(label('Programación para editar',edit),grid(label('Registro',what),label('Ubicación',whereNext),label('Hora del aviso',time),dutyLabel,label('Ventana para registrar (minutos)',duration)),chooseDays,label('Abrir ventana obligatoria de registro',locking,'qxoc-inline'),label('Programación activa',active,'qxoc-inline'));
  recalc();
  const ss=setRecordButton(sf,'Guardar horario');sf.onsubmit=e=>{
   e.preventDefault();void safe(ss,async()=>{
    const days=dayInputs.flatMap((f,i)=>f.checked?[i]:[]);if(!days.length)throw new Error('Selecciona por lo menos un día.');
    await post(api,'schedules',{id:edit.value||undefined,kind:what.value,place:whereNext.value,shift:shiftKinds.has(what.value)?duty.value:undefined,at:time.value,window:duration.valueAsNumber,days,blocking:locking.checked,active:active.checked});await refresh();page(config);say(live,'Horario guardado.');
   });
  };
  sbox.append(sf);root.append(sbox);
 }
 try{
   await load();if(!current())return;say(live);
   if(formPreset){page(capture,formPreset);return;}
   if(metrics||reports){if(!meta.access.export)throw new Error('No tienes permiso para consultar o descargar Control operativo.');page(metrics?indicators:browse);return;}
   if(settings){if(!meta.access.config)throw new Error('No tienes permiso para configurar Control operativo.');page(config);return;}
   if(required){
    const pending=(meta.alerts||[]).find(a=>a.id===required.id&&a.blocking&&!a.bypassed);
    if(!pending){onResolved(meta);return;}
    page(capture,{kind:pending.kind,place:pending.place,slot:pending.id,shift:pending.shift});
    if(meta.access.config){
     const form=el('form'),reason=field('textarea',{rows:2,required:true,maxLength:400});
     form.hidden=true;form.append(label('Motivo de excepción',reason));
     const save=setRecordButton(form,'Guardar excepción');
     form.onsubmit=e=>{e.preventDefault();void safe(save,async()=>{await post(api,'bypass',{id:pending.id,note:reason.value});await refresh();if(current())onResolved(meta);});};
     tabs.append(button('Registrar excepción',()=>{form.hidden=!form.hidden;if(!form.hidden)reason.focus();}),form);
    }
    return;
   }
   drawAlerts();
   page(home);
 }catch(e){if(current())say(live,e,true);}
}
window.QxOperationalControls=Object.freeze({enter,sync,reset,viewChanged,metrics:(api,s)=>enter(api,s,{metrics:true,host:document.getElementById('qxOperationalMetrics')}),reports:(api,s)=>enter(api,s,{reports:true,host:document.getElementById('qxOperationalReports')}),settings:(api,session)=>enter(api,session,{settings:true,host:document.getElementById('qxOperationalSettings')}),leave:()=>{closeManual();const host=document.getElementById('qxOperationalContent');if(host)host.replaceChildren();}});
})();
