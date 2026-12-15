(()=>{
 'use strict';
 const $=id=>document.getElementById(id),el=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x};
 const can=permission=>hasUiPermission(permission);
 const session=()=>state.sessionToken;
 const readPasp=()=>['CUIDADOS_POSTOP','COORDINACION_VER','PASP_COORDINACION_GESTIONAR','PASP_SEGURIDAD_GESTIONAR'].some(can);
 const panels={pasp:'Seguimiento postoperatorio',mci:'MCI',kpi:'KPI por especialidad',cancelaciones:'Cancelaciones','control-operativo':'Control operativo','seguridad-paciente':'Seguridad del paciente'};
 const normalizeTab=tab=>['specialty','especialidades'].includes(tab)?'kpi':tab;
 const canTab=tab=>Object.hasOwn(panels,tab)&&(tab==='pasp'?readPasp():tab==='control-operativo'?can('CONTROL_EXPORTAR'):tab==='seguridad-paciente'?can('SEGURIDAD_PACIENTE_GESTIONAR'):can('INDICADORES_VER'));
 const activeView=id=>$('view-'+id)?.classList.contains('active');
 let tab='',tabSession;
 function hideDuplicatedCollapse(){
  for(const id of ['indicatorKpiDetails','indicatorMciDetails']){
   const d=$(id);if(!d)continue;
   d.open=true;
   const summary=d.querySelector('summary');summary.hidden=true;
   summary.addEventListener('click',e=>e.preventDefault());
  }
 }
 function menu({restoreFocus=false}={}){
  const previous=tab;tab='';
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
  tab=next;
  $('qxAnalyticsHome').hidden=true;$('qxAnalyticsBack').hidden=false;$('qxIndicatorExecutive').open=false;
  $('qxAnalyticsTitle').textContent=panels[next];
  for(const e of document.querySelectorAll('[data-qx-analytics]'))e.setAttribute('aria-expanded',String(e.dataset.qxAnalytics===next));
  for(const panel of document.querySelectorAll('[data-qx-panel]'))panel.hidden=panel.dataset.qxPanel!==next;
  if(focus)$('qxAnalyticsTitle').focus();
  try{
   if(next==='pasp'){await window.PaspUI?.activateIndicators();}
   if(next==='seguridad-paciente'){await window.QxSafetyProgram?.summary($('qxSafetyIndicators'),api,false);}
   if(next==='control-operativo'){await window.QxOperationalControls?.metrics(api,state.session);}
   if(next==='mci'){await loadMci();}
   if(next==='kpi'){await loadKpi();}
   if(next==='cancelaciones'){await window.QxCancellationModule.enter(state.session);}
  }catch(e){if(activeView('indicadores')&&tab===next)appAlert(e.message,'error');}
 }
 async function enter(){
  if(!session())return;
  if(tabSession!==session()){tabSession=session();tab='';}
  const currentUrl=new URL(location.href),view=currentUrl.searchParams.get('view');
  const legacy=['cancelaciones','kpi','specialty','especialidades'].includes(view)?view:'';
  const next=normalizeTab(currentUrl.searchParams.get('indicator')||legacy);
  if(legacy){
   currentUrl.searchParams.set('view','indicadores');
   if(legacy!=='cancelaciones')currentUrl.searchParams.set('indicator','kpi');
   history.replaceState(history.state,'',currentUrl);
  }
  if(next&&canTab(next))return select(next,{focus:true});
  menu();
 }
 function clear(){
  tab='';tabSession=null;clearKpiDetails();
  for(const id of ['paspIndicatorChart','paspIndicatorList','paspNursingProductivity','paspIndicatorStatus']){
   $(id)?.replaceChildren();
  }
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
  $('qxSpecialtyFilter').oninput=filterKpiSpecialties;
  $('qxIndicatorExecutive').addEventListener('toggle',()=>{if($('qxIndicatorExecutive').open)indicatorsUi.refresh().catch(()=>{})});
  $('date').addEventListener('change',()=>{if(activeView('indicadores')&&tab&&tab!=='cancelaciones')select(tab)});
  const style=el('style');style.textContent='#qxIndicatorExecutive .qx-ind-cards,#qxIndicatorExecutive .qx-ind-toolbar h3{display:none}#view-indicadores [hidden]{display:none!important}.qx-analytics-heading{align-items:center}.qx-analytics-menu{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,230px),1fr));gap:.8rem;margin:.8rem 0}.qx-analytics-card{display:flex;flex-direction:column;align-items:flex-start;gap:.4rem;padding:1rem;text-align:left;cursor:pointer;font:inherit;color:inherit;min-height:5.5rem}.qx-analytics-card b{font-size:1.02rem}.qx-analytics-card small{color:var(--muted);line-height:1.3}.qx-analytics-card:hover{border-color:var(--primary)}.qx-analytics-card:focus-visible,#qxAnalyticsBack:focus-visible{outline:2px solid var(--primary);outline-offset:3px}.kpi-breakdown{display:flex;align-items:center;justify-content:space-between;gap:.8rem;flex-wrap:wrap;margin-top:.8rem}.kpi-breakdown h3,.kpi-breakdown .field{margin:0}#coord-kpi .toolbar{align-items:end}#kpiStatus{font-size:.85rem;color:var(--muted)}';document.head.append(style);
 }
 window.QxAnalyticsTabs={enter,clear};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
