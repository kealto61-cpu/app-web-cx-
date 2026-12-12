(()=>{
 'use strict';
 const $=id=>document.getElementById(id),el=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x};
 const can=permission=>hasUiPermission(permission);
 const session=()=>state.sessionToken;
 const date=()=>$('date')?.value||'';
 const readPasp=()=>['CUIDADOS_POSTOP','COORDINACION_VER','PASP_COORDINACION_GESTIONAR','PASP_SEGURIDAD_GESTIONAR'].some(can);
 const panels={pasp:'Seguimiento postoperatorio',mci:'MCI',kpi:'KPI',specialty:'Por especialidad',cancelaciones:'Cancelaciones'};
 const canTab=tab=>Object.hasOwn(panels,tab)&&(tab==='pasp'?readPasp():can('INDICADORES_VER'));
 const activeView=id=>$('view-'+id)?.classList.contains('active');
 const validDate=v=>/^\d{4}-\d{2}-\d{2}$/.test(v);
 const fold=x=>String(x||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();
 const numeric=x=>x!==null&&x!==''&&x!==undefined&&Number.isFinite(Number(x))?Number(x):null;
 const nf=new Intl.NumberFormat('es-CO',{maximumFractionDigits:2});
 const display=x=>numeric(x)===null?'—':nf.format(Number(x));
 const ratio=(value,denominator)=>Number(denominator)>0&&numeric(value)!==null?nf.format(Number(value))+' %':'—';
 let tab='',rows=[],likeSeq=0,opSeq=0,opStamp=null,opLoading=false,tabSession,shortcut='';
 function hideDuplicatedCollapse(){
  for(const id of ['indicatorKpiDetails','indicatorMciDetails']){
   const d=$(id);if(!d)continue;
   d.open=true;
   const summary=d.querySelector('summary');summary.hidden=true;
   summary.addEventListener('click',e=>e.preventDefault());
  }
 }
 function specialtySort(list){
  return [...(list||[])].sort((a,b)=>(Number(b.ejecutadas)||0)-(Number(a.ejecutadas)||0)||String(a.especialidad).localeCompare(String(b.especialidad),'es'));
 }
 function renderSpecialty(){
  const body=$('qxSpecialtyRows'),q=fold($('qxSpecialtyFilter').value.trim());body.replaceChildren();
  const visible=rows.filter(x=>fold(x.especialidad).includes(q));
  for(const x of visible){
   const r=body.insertRow();
   for(const v of [x.especialidad||'Sin especialidad',display(x.programadasBrutas),display(x.canceladas),display(x.programadasNetas),display(x.ejecutadas),ratio(x.tasaRealizacion,x.programadasNetas),ratio(x.tasaCancelacion,x.programadasBrutas)])r.insertCell().textContent=v;
  }
  if(!visible.length){const cell=body.insertRow().insertCell();cell.colSpan=7;cell.textContent='No hay registros para esta consulta.';}
 }
 async function loadSpecialty(){
  if(!canTab('specialty'))return;
  const stamp=++likeSeq,token=session(),day=date(),period=$('qxSpecialtyPeriod').value;
  const status=$('qxSpecialtyStatus');rows=[];renderSpecialty();
  if(!validDate(day)){status.textContent='Selecciona una fecha.';return;}
  status.textContent='Cargando…';
  try{
   const r=await api('/api/kpi?'+new URLSearchParams({date:day,period}));
   if(stamp!==likeSeq||token!==session()||day!==date()||tab!=='specialty'||!activeView('indicadores'))return;
   rows=specialtySort(r.especialidades);status.textContent=(period==='MES'?day.slice(0,7):day)+' · '+rows.length+' especialidades';renderSpecialty();
  }catch(e){if(stamp===likeSeq&&token===session())status.textContent=e.message;}
 }
 function menu({restoreFocus=false}={}){
  const previous=tab;tab='';likeSeq++;
  $('qxAnalyticsTitle').textContent='Indicadores';$('qxAnalyticsHome').hidden=false;$('qxAnalyticsBack').hidden=true;
  for(const b of document.querySelectorAll('[data-qx-analytics]')){
   b.hidden=!canTab(b.dataset.qxAnalytics);b.setAttribute('aria-expanded','false');
  }
  for(const p of document.querySelectorAll('[data-qx-panel]'))p.hidden=true;
  $('qxIndicatorExecutive').hidden=!can('DESCARGAS')||!(readPasp()||can('INDICADORES_VER'));
  if(restoreFocus&&previous)document.querySelector('[data-qx-analytics="'+previous+'"]:not([hidden])')?.focus();
 }
 async function select(next,{focus=false}={}){
  if(!canTab(next)||!activeView('indicadores'))return;
  tab=next;likeSeq++;
  $('qxAnalyticsHome').hidden=true;$('qxAnalyticsBack').hidden=false;$('qxIndicatorExecutive').open=false;
  $('qxAnalyticsTitle').textContent=panels[next];
  for(const e of document.querySelectorAll('[data-qx-analytics]'))e.setAttribute('aria-expanded',String(e.dataset.qxAnalytics===next));
  for(const panel of document.querySelectorAll('[data-qx-panel]'))panel.hidden=panel.dataset.qxPanel!==next;
  if(focus)$('qxAnalyticsTitle').focus();
  try{
   if(next==='pasp'){await window.PaspUI?.activateIndicators();}
   if(next==='mci'){await loadMci();}
   if(next==='kpi'){await loadKpi();}
   if(next==='specialty'){await loadSpecialty();}
   if(next==='cancelaciones'){await window.QxCancellationModule.enter(state.session);}
  }catch(e){if(activeView('indicadores')&&tab===next)appAlert(e.message,'error');}
 }
 async function enter(){
  if(!session())return;
  if(tabSession!==session()){tabSession=session();tab='';rows=[];likeSeq++;}
  let next=shortcut;shortcut='';
  const currentUrl=new URL(location.href);
  if(currentUrl.searchParams.get('view')==='cancelaciones'){
   currentUrl.searchParams.set('view','indicadores');
   history.replaceState(history.state,'',currentUrl);
   if(!next)next='cancelaciones';
  }
  if(next&&canTab(next))return select(next,{focus:true});
  menu();
 }
 function appendSummary(host,title,list,target){
  const card=el('article');card.className='qx-ind-group';
  const btn=el('button',title);btn.type='button';btn.className='btn soft sm';btn.onclick=async()=>{if(!canTab(target))return;shortcut=target;try{await showView('indicadores')}finally{if(shortcut===target)shortcut=''}};
  card.append(btn);
  const dl=el('dl');dl.className='qx-ind-grid';
  for(const m of list){
   const row=el('div');row.append(el('dt',m.label),el('dd',m.value));dl.append(row);
  }
  card.append(dl);host.append(card);
 }
 async function refreshOperational(force=false){
  const h=$('qxOpsAnalytics'),token=session(),day=date(),month=day.slice(0,7);
  if(!h||!token||!activeView('operativo')||!validDate(day)||(!can('INDICADORES_VER')&&!readPasp())){if(h)h.hidden=true;return;}
  const range=QxProgrammingIndicators.monthBounds(month);
  if(!range)return;
  if(opStamp?.token===token&&opStamp.day===day&&((opLoading)||(!force&&Date.now()-opStamp.ts<45000)))return;
  opStamp={token,day,ts:Date.now()};opLoading=true;const id=++opSeq;
  h.hidden=false;
  h.replaceChildren(el('h3','Resumen de indicadores · '+month));
  const status=el('p','Cargando…');status.className='qx-ind-note';h.append(status);
  const grid=el('div');grid.className='qx-ind-cards';h.append(grid);
  const specs=[];
  if(can('INDICADORES_VER'))specs.push(['KPI','kpi','/api/kpi?period=MES&date='+day,'summarizeKpi',['ejecutadas','canceladas','tasaRealizacion']],['MCI','mci','/api/mci?date='+day,'summarizeMci',['meta','ejecutadas','cumplimiento']]);
  if(readPasp())specs.push(['Seguimiento postoperatorio','pasp','/api/pasp/indicators?'+new URLSearchParams(range),'summarizePasp',['episodes','effectiveContacts','first_call_coverage']]);
  const results=await Promise.allSettled(specs.map(x=>api(x[2])));
  if(id===opSeq)opLoading=false;
  if(id!==opSeq||token!==session()||day!==date()||!activeView('operativo'))return;
  status.textContent='';
  for(let i=0;i<specs.length;i++){
   const [title,target,,fn,keys]=specs[i],r=results[i];
   if(r.status==='fulfilled'){
    const data=QxProgrammingIndicators[fn](r.value),measures=keys.map(key=>data.metrics.find(m=>m.key===key)).filter(Boolean);
    appendSummary(grid,title,measures.length?measures:[{label:'Disponibilidad',value:'Sin datos'}],target);
   }else appendSummary(grid,title,[{label:'Disponibilidad',value:'No disponible'}],target);
  }
 }
 function clear(){
  tab='';shortcut='';rows=[];tabSession=null;opStamp=null;opLoading=false;opSeq++;likeSeq++;
  for(const id of ['qxOpsAnalytics','qxSpecialtyRows','qxSpecialtyStatus','paspIndicatorChart','paspIndicatorList','paspNursingProductivity','paspIndicatorStatus']){
   $(id)?.replaceChildren();
  }
  if($('qxOpsAnalytics'))$('qxOpsAnalytics').hidden=true;
  if($('qxIndicatorExecutive'))$('qxIndicatorExecutive').open=false;
  window.QxCancellationModule?.clear();
  if($('qxAnalyticsHome'))$('qxAnalyticsHome').hidden=false;
  if($('qxAnalyticsBack'))$('qxAnalyticsBack').hidden=true;
  for(const panel of document.querySelectorAll('[data-qx-panel]'))panel.hidden=true;
 }
 function mount(){
  if(!$('qxAnalyticsTabs'))return;
  hideDuplicatedCollapse();
  // The existing PASP module mounts its full detail after the page is parsed.
  const pasp=$('paspIndicators');if(pasp)$('qxAnalyticsPasp').append(pasp);
  $('qxAnalyticsTabs').onclick=e=>{const b=e.target.closest('[data-qx-analytics]');if(b)select(b.dataset.qxAnalytics,{focus:true})};
  $('qxAnalyticsBack').onclick=()=>menu({restoreFocus:true});
  $('qxSpecialtyRefresh').onclick=loadSpecialty;$('qxSpecialtyPeriod').onchange=loadSpecialty;$('qxSpecialtyFilter').oninput=renderSpecialty;
  $('qxIndicatorExecutive').addEventListener('toggle',()=>{if($('qxIndicatorExecutive').open)indicatorsUi.refresh().catch(()=>{})});
  $('date').addEventListener('change',()=>{if(activeView('indicadores')&&tab&&tab!=='cancelaciones')select(tab)});
  const style=el('style');style.textContent='#qxIndicatorExecutive .qx-ind-cards,#qxIndicatorExecutive .qx-ind-toolbar h3{display:none}#qxOpsAnalytics{margin:.65rem 0;padding:.65rem}#qxOpsAnalytics h3{margin:0 0 .45rem}#qxOpsAnalytics .qx-ind-group{box-shadow:none}#view-indicadores [hidden]{display:none!important}.qx-analytics-heading{align-items:center}.qx-analytics-menu{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:.8rem;margin:.8rem 0}.qx-analytics-card{display:flex;flex-direction:column;align-items:flex-start;gap:.4rem;padding:1rem;text-align:left;cursor:pointer;font:inherit;color:inherit;min-height:5.5rem}.qx-analytics-card b{font-size:1.02rem}.qx-analytics-card small{color:var(--muted);line-height:1.3}.qx-analytics-card:hover{border-color:var(--primary)}.qx-analytics-card:focus-visible,#qxAnalyticsBack:focus-visible{outline:2px solid var(--primary);outline-offset:3px}';document.head.append(style);
  $('refreshOp')?.addEventListener('click',()=>refreshOperational(true));
 }
 window.QxAnalyticsTabs={enter,refreshOperational,clear,specialtySort,ratio};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
