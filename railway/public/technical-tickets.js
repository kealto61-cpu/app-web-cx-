(()=>{
'use strict';
const endpoint='/api/technical/';
const statusNames={ABIERTO:'Abierto',EN_GESTION:'En gestión',GESTIONADO:'Gestionado'};
const actionNames={START:'Inició gestión',NOTE:'Observación',REFER:'Remitido a Compras',PURCHASE:'Recibido por Compras',EXTERNAL:'Gestión externa registrada',CLOSE:'Gestionado'};
const kindNames={FIJO:'Instalación fija',EQUIPO:'Equipo movible',INSUMO:'Insumo'};
const create=(tag,t)=>{const n=document.createElement(tag);if(t!=null)n.textContent=t;return n};
const action=(label,fn,primary=false)=>{const b=create('button',label);b.type='button';b.className=primary?'btn primary':'btn';b.addEventListener('click',fn);return b};
const field=(text,input)=>{const l=create('label');l.append(create('span',text),input);return l};
const option=(id,label)=>{const x=create('option',label);x.value=id;return x};
const select=(blank,entries)=>{const n=create('select');if(blank)n.append(option('',blank));for(const [id,label] of entries)n.append(option(id,label));return n};
const panel=(title)=>{const e=create('section');e.className='card qxt-panel';e.append(create('h3',title));return e};
const grid=(...fields)=>{const d=create('div');d.className='qxt-grid';d.append(...fields);return d};
const table=(headers,rows)=>{const wrap=create('div');wrap.className='qxt-scroll';const t=create('table'),th=create('thead'),body=create('tbody'),h=create('tr');headers.forEach(x=>h.append(create('th',x)));th.append(h);for(const r of rows){const tr=create('tr');for(const v of r){const td=create('td');if(v instanceof Node)td.append(v);else td.textContent=v??'';tr.append(td)}body.append(tr)}t.append(th,body);wrap.append(t);return wrap};
const say=(region,text,error=false)=>{if(error&&text&&globalThis.appAlert){region.textContent='';globalThis.appAlert(text,'error');return;}region.textContent=text?.message||text;region.classList.toggle('qxt-error',error)};
const stamp=x=>x?new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(x)):'—';
let get,identity,root,epoch=0,renderSeq=0,timer=null,key='',alertState=null,sound=null,active=false,reportDialog=null;
function reset(){if(reportDialog?.open)reportDialog.close();epoch++;clearTimeout(timer);timer=null;key='';alertState=null;active=false;identity=null;get=null;if(root)root.replaceChildren();for(const badge of document.querySelectorAll('[data-qxt-badge]')){badge.hidden=true;badge.textContent=''}if(sound)sound.close().catch(()=>{});sound=null}
const maybeSound=()=>{if(!sound||sound.state!=='running')return;const osc=sound.createOscillator(),gain=sound.createGain(),start=sound.currentTime;osc.frequency.value=570;gain.gain.value=.055;gain.gain.exponentialRampToValueAtTime(.001,start+.25);osc.connect(gain);gain.connect(sound.destination);osc.start(start);osc.stop(start+.28)};
async function pulse(expected){
 if(expected!==epoch||!get)return;
 try{
  const m=await get(endpoint+'meta?alerts=1');if(expected!==epoch)return;
  for(const badge of document.querySelectorAll('[data-qxt-badge]')){badge.hidden=!m.count;badge.textContent=m.count>99?'99+':String(m.count);badge.setAttribute('aria-label',m.count+' tickets por recibir')}
  if(alertState!==null&&(m.count>alertState.count||m.count&&m.latest>alertState.latest)){maybeSound();if(root&&active){const note=root.querySelector('[data-qxt-live]');if(note)say(note,'Hay tickets nuevos. Actualiza la bandeja para consultarlos.')}}
  alertState={count:m.count,latest:m.latest};
 }catch{}finally{if(expected===epoch)timer=setTimeout(()=>pulse(expected),25000)}
}
function sync(session,api,enabled){
 const sid=session&&enabled&&!session.mustChangePin?String(session.token||session.user)+'|'+(window.QxSites?.siteId()||''):'';
 if(key===sid)return;
 reset();if(!sid)return;key=sid;get=api;void pulse(epoch);
}
const post=(path,data)=>get(endpoint+path,{method:'POST',body:JSON.stringify(data)});
function pdf(data,institution){
 const {ticket:t,events}=data;if(!window.jspdf?.jsPDF)throw Error('El generador PDF no está disponible. Actualiza la página.');
 const doc=new window.jspdf.jsPDF({unit:'mm',format:'a4'});const margin=18,width=174;let y=18;
 const pdfBrand=window.QxPdfIdentity?.identity(institution||{}),primary=pdfBrand?.accent||[16,42,67];
 const text=v=>String(v??'').replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g,'').replace(/[—–]/g,'-');
 const line=(v,bold=false,size=10)=>{doc.setFont(pdfBrand?.font||'helvetica',bold?'bold':'normal');doc.setFontSize(size);
  for(const row of doc.splitTextToSize(text(v),width)){if(y>272){doc.addPage();y=19;doc.setFontSize(9);doc.text(t.folio,margin,y);y+=8;doc.setFontSize(size)}
   doc.text(row,margin,y);y+=size*.44+1.25;}};
 if(pdfBrand?.logo&&window.QxPdfIdentity.drawLogo(doc,pdfBrand,margin,13,33,12))y=32;
 doc.setTextColor(...primary);line(institution?.name||'Sistema Integral de Gestión Quirúrgica',true,13);line('Ticket técnico · '+t.folio,true,16);doc.setTextColor(35,48,58);y+=3;
 line('Sede: '+identity.site.name);line('Destino: '+identity.departments[t.department]+'  |  Estado: '+statusNames[t.status]);
 line('Reportado por: '+t.reporter+'  |  '+stamp(t.created_at));
 line('Ubicación: '+t.area_label+'  |  Elemento: '+t.asset_label+(t.asset_code?' · '+t.asset_code:''));
 line('Novedad:',true);line(t.description);
 if(t.referred)line('Compras: '+(t.purchase_ack?'Recibido':'Pendiente de recibido'));
 if(t.closed_at)line('Cierre: '+stamp(t.closed_at));
 y+=4;line('Historial de gestión',true,12);
 if(!events.length)line('Sin gestiones registradas.');
 for(const e of events){y+=2;line(actionNames[e.action]+' · '+e.actor_name+' · '+stamp(e.created_at),true);line(e.note);}
 const total=doc.getNumberOfPages();for(let i=1;i<=total;i++){doc.setPage(i);doc.setFontSize(8);doc.setTextColor(85,96,104);doc.text('Registro interno · '+t.folio+' · '+i+'/'+total,margin,286);}
 doc.save(t.folio+'.pdf');
}
const targets={report:'qxTechContent',inbox:'qxTechInbox',purchases:'qxTechPurchases',metrics:'qxTechnicalMetrics',catalog:'qxTechnicalCatalog'};
async function enter(api,session,mode='report'){
 const target=document.getElementById(targets[mode]);if(!target)return;
 active=mode==='inbox'||mode==='purchases';root=target;const turn=epoch,render=++renderSeq;
 const current=()=>epoch===turn&&render===renderSeq&&target.isConnected;
 const live=create('p','Cargando…');live.dataset.qxtLive='1';live.setAttribute('role','status');
 root.replaceChildren(live);
 const data=await api(endpoint+'meta');if(!current())return;
 const allowed={report:data.canReport,inbox:data.canInbox,purchases:data.buying,metrics:data.canIndicators,catalog:data.canConfig};
 if(!allowed[mode]){say(live,'Esta función no está disponible para tu perfil.',true);return;}
 identity=data;say(live,'');target.classList.add('qxoc-surface');
 const content=create('div');content.className='qxt-content';target.append(content);
 let drawSeq=0;
 const pick=async(fn)=>{const n=++drawSeq;content.replaceChildren();try{await fn(n)}catch(e){if(current()&&n===drawSeq)say(live,e,true)}};
 const withButton=(b,fn)=>async()=>{b.disabled=true;try{await fn()}catch(e){if(current())say(live,e,true)}finally{b.disabled=false}};
 const redrawList=()=>pick(inbox);
 function destinations(){
  const p=panel('¿A quién va dirigido el reporte?');
  const cards=grid(...Object.entries(data.departments).map(([key,title])=>{
   const card=action(title,()=>void report(key));
   card.className='card qxoc-module';
   card.replaceChildren(create('strong',title),create('span','Crear reporte'));
   return card;
  }));
  p.append(cards);content.append(p);
 }
 async function report(department){
  if(!data.canReport||!Object.hasOwn(data.departments,department))return;
  if(reportDialog?.open)return;
  const d=create('dialog');d.className='qxoc-dialog qxoc-surface';d.setAttribute('aria-labelledby','qxTechnicalReportHeading');reportDialog=d;
  const title=create('h2','Reportar a '+data.departments[department]);title.id='qxTechnicalReportHeading';
  const toolbar=create('div');toolbar.className='qxoc-dialog-head';toolbar.append(title,action('Cerrar',()=>d.close()));
  const p=create('div'),f=create('form');const notice=create('p');notice.setAttribute('role','alert');
  d.addEventListener('close',()=>{d.remove();if(reportDialog===d)reportDialog=null;});const clientKey=crypto.randomUUID();
  const to=select('Selecciona el destino',Object.entries(data.departments)),by=create('input');by.value=data.name;by.readOnly=true;to.value=department;to.disabled=true;
  const area=select('Selecciona el área',data.areas.map(a=>[a.id,a.label])),asset=select('Selecciona el área primero',[]);asset.disabled=true;
  const other=create('input');other.maxLength=140;const otherLabel=field('Nombre del elemento',other);otherLabel.hidden=true;
  const detail=create('textarea');detail.maxLength=1200;detail.required=true;detail.rows=3;detail.placeholder='Describe la novedad sin incluir datos de pacientes.';
  [to,area,asset].forEach(n=>n.required=true);
  let rev=0;area.onchange=async()=>{const gen=++rev;const tmp=asset.cloneNode(false);try{asset.replaceChildren(option('','Cargando…'));asset.disabled=true;otherLabel.hidden=true;
    const r=area.value?await api(endpoint+'assets?area='+encodeURIComponent(area.value)):{rows:[]};if(!current()||gen!==rev||!asset.isConnected)return;
    tmp.append(option('','Selecciona el elemento'),...r.rows.map(a=>option(a.id,a.label+(a.code?' · '+a.code:'')+' ('+kindNames[a.kind]+')')),option('OTHER','Otro elemento no catalogado'));
    asset.replaceChildren(...tmp.options);asset.disabled=!area.value;
   }catch(e){if(current()&&gen===rev)say(live,e,true)}};
  asset.onchange=()=>{otherLabel.hidden=asset.value!=='OTHER';other.required=!otherLabel.hidden};
  const b=create('button','Generar ticket');b.type='submit';b.className='btn primary';
  f.onsubmit=async e=>{
   e.preventDefault();if(b.disabled||!d.open)return;b.disabled=true;notice.textContent='';
   try{
    const r=await post('tickets',{department:to.value,area:area.value,asset:asset.value,other:other.value,description:detail.value,clientKey});
    if(!current()||!d.open)return;d.close();say(live,'Ticket '+r.ticket.folio+' generado.');
    live.append(' ',action('Descargar PDF',async()=>{try{
     const ticket=await api(endpoint+'tickets?id='+encodeURIComponent(r.ticket.id));
     const brand=await api('/api/programming/identity-public').catch(()=>({}));
     if(current())pdf(ticket,brand.identity);
    }catch(e){if(current())say(live,e,true)}}));
   }catch(error){if(current()&&d.open)say(notice,error,true);}
   finally{b.disabled=false;}
  };
  const fields=create('fieldset');fields.className='qxoc-form-list';fields.append(create('legend','Datos del reporte'),field('1. Dirigido a',to),field('2. Quién reporta',by),field('3. Área o ubicación',area),field('4. Elemento reportado',asset),otherLabel,field('Novedad',detail));
  f.append(notice,fields,b);p.append(f);d.append(toolbar,p);document.body.append(d);d.showModal();
 }
 async function inbox(n){
  const p=panel(mode==='purchases'?'Tickets remitidos a Compras':'Bandeja de '+data.departments[data.department]),filter=select(null,[['','Todos los estados'],...Object.entries(statusNames)]);
  const results=create('div');const soundButton=action(sound?'Sonido activo':'Activar sonido',async()=>{
   try{const C=window.AudioContext||window.webkitAudioContext;if(!C)throw Error();if(!sound)sound=new C();await sound.resume();soundButton.textContent='Sonido activo';}
   catch{say(live,'Este navegador no permite el sonido; la alerta visual sigue disponible.')}
  });
  p.append(grid(field('Estado',filter),action('Actualizar',()=>load(0)),soundButton),results);content.append(p);
  let serial=0;
  async function load(page){const gen=++serial;try{
   const r=await api(endpoint+'tickets?'+new URLSearchParams({status:filter.value,page}));if(!current()||n!==drawSeq||gen!==serial)return;
   results.replaceChildren();
   if(!r.rows.length)results.append(create('p','No hay tickets para este filtro.'));
   else results.append(table(['Ticket','Destino','Ubicación / elemento','Quién reporta','Estado'],r.rows.map(t=>[
    action(t.folio,()=>pick(k=>open(t.id,k))),data.departments[t.department],t.area_label+' · '+t.asset_label,t.reporter,statusNames[t.status]+(t.referred?' · Compras '+(t.purchase_ack?'recibido':'pendiente'):'')
   ])));
   const pages=create('div');pages.className='qxt-actions';if(page)pages.append(action('Anterior',()=>load(page-1)));if(r.next!==null)pages.append(action('Siguiente',()=>load(r.next)));results.append(pages);
  }catch(e){if(current()&&gen===serial)say(live,e,true)}}
  filter.onchange=()=>load(0);await load(0);
 }
 async function open(id,n){
  const r=await api(endpoint+'tickets?id='+encodeURIComponent(id));if(!current()||n!==drawSeq)return;
  const t=r.ticket,p=panel(t.folio+' · '+statusNames[t.status]);
  const top=create('div');top.className='qxt-actions';const dl=action('Descargar PDF',async()=>{
   try{const brand=await api('/api/programming/identity-public').catch(()=>({}));if(current()&&n===drawSeq)pdf(r,brand.identity)}catch(e){if(current())say(live,e,true)}
  });top.append(action('Volver a la bandeja',redrawList),dl);p.append(top);
  p.append(create('p',data.departments[t.department]+' · '+t.area_label+' · '+t.asset_label+(t.asset_code?' · '+t.asset_code:'')),create('p','Reportado por '+t.reporter+' · '+stamp(t.created_at)));
  const note=create('p',t.description);note.className='qxt-note';p.append(note);
  if(t.referred)p.append(create('p','Compras: '+(t.purchase_ack?'recibido':'pendiente de recibido')));
  if(r.events.length)p.append(table(['Acción','Quién / cuándo','Observación'],r.events.map(e=>[actionNames[e.action],e.actor_name+' · '+stamp(e.created_at),e.note])));
  if(t.status!=='GESTIONADO'&&(r.canManage||r.canPurchase)){
   const desc=create('textarea');desc.maxLength=1200;desc.required=true;desc.rows=3;
   const choices=[['NOTE',actionNames.NOTE],['EXTERNAL','Registrar gestión externa']];
   if(r.canManage){
    if(t.status==='ABIERTO')choices.unshift(['START','Iniciar gestión']);
    if(!t.referred)choices.push(['REFER','Remitir a Compras']);
    if(!t.referred||t.purchase_ack)choices.push(['CLOSE','Marcar gestionado']);
   }
   if(r.canPurchase&&!t.purchase_ack)choices.unshift(['PURCHASE','Marcar recibido']);
   const act=select('Selecciona la acción',choices);act.required=true;
   const f=create('form'),save=create('button','Guardar gestión');save.type='submit';save.className='btn primary';
   f.append(grid(field('Acción',act),field('Observación',desc)),save);
   f.onsubmit=e=>{e.preventDefault();void withButton(save,async()=>{if(['REFER','CLOSE'].includes(act.value)&&!confirm(act.value==='REFER'?'¿Remitir este ticket a Compras?':'¿Marcar el ticket como gestionado?'))return;
    await post('actions',{id,action:act.value,note:desc.value});if(current()&&n===drawSeq){say(live,'Gestión registrada.');await pick(k=>open(id,k))}
   })()};p.append(f);
  }
  content.append(p);
 }
 async function metrics(n){
  const p=panel('Indicador de gestión técnica'),start=create('input'),end=create('input');start.type=end.type='date';const box=create('div');
  async function load(){try{
    const r=await api(endpoint+'indicators?'+new URLSearchParams({start:start.value,end:end.value}));if(!current()||n!==drawSeq)return;
    const rows=Object.entries(data.departments).map(([id,label])=>{const own=r.rows.filter(x=>x.department===id);return [label,...Object.keys(statusNames).map(k=>own.find(x=>x.status===k)?.n??0),own.reduce((sum,x)=>sum+x.referred,0),own.reduce((sum,x)=>sum+x.awaiting_purchase,0)]});
    box.replaceChildren(table(['Destino','Abiertos','En gestión','Gestionados','Remitidos a Compras','Pendientes de recibido'],rows));
   }catch(e){if(current()&&n===drawSeq)say(live,e,true)}}
  p.append(grid(field('Desde',start),field('Hasta',end),action('Consultar',load)),box);content.append(p);await load();
 }
 async function catalog(n){
  const p=panel('Catálogo de áreas y elementos');
  p.append(create('p','Las instalaciones fijas sirven para reportar novedades. No se agregan al conteo diario.'));
  const newArea=create('input');newArea.maxLength=80;
  const createArea=action('Agregar área',()=>withButton(createArea,async()=>{await post('areas',{label:newArea.value});if(current()&&n===drawSeq)await enter(api,session,mode)})());
  const area=select('Selecciona el área',data.areas.map(a=>[a.id,a.label])),kind=select(null,Object.entries(kindNames)),label=create('input'),tag=create('input');
  label.maxLength=140;tag.maxLength=60;const items=create('div');let reqNo=0;
  async function load(){const areaId=area.value,seq=++reqNo;items.replaceChildren();if(!areaId)return;
   try{const r=await api(endpoint+'assets?area='+encodeURIComponent(areaId));if(!current()||n!==drawSeq||seq!==reqNo)return;
    items.replaceChildren(r.rows.length?table(['Elemento','Tipo','Código','Acción'],r.rows.map(a=>{const b=action('Archivar',()=>withButton(b,async()=>{if(!confirm('¿Archivar este elemento? Se conserva en los tickets anteriores.'))return;await post('assets',{action:'archive',area:areaId,id:a.id});await load()})());return [a.label,kindNames[a.kind],a.code||'—',b]})):create('p','Esta área aún no tiene elementos.'));
   }catch(e){if(current()&&seq===reqNo)say(live,e,true)}}
  area.onchange=load;
  const add=action('Agregar elemento',()=>withButton(add,async()=>{await post('assets',{area:area.value,label:label.value,code:tag.value,kind:kind.value});label.value='';tag.value='';await load()})(),true);
  p.append(grid(field('Nombre de nueva área',newArea),createArea),grid(field('Área',area),field('Tipo',kind),field('Elemento',label),field('Código o placa (opcional)',tag),add),items);content.append(p);
 }
 await pick({report:destinations,inbox,purchases:inbox,metrics,catalog}[mode]);
}
window.QxTechnical={enter,sync,reset,leave:()=>{active=false;renderSeq++;if(reportDialog?.open)reportDialog.close();}};
})();
