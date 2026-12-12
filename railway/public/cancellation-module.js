(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const el=(tag,content)=>{const n=document.createElement(tag);if(content!==undefined)n.textContent=String(content);return n;};
 const num=new Intl.NumberFormat('es-CO',{maximumFractionDigits:1});
 const percent=v=>v==null?'—':num.format(v)+' %';
 const isoDate=value=>/^\d{4}-\d{2}-\d{2}$/.test(value)?value.split('-').reverse().join('/'):'';
 let session=null,seq=0,result=null;
 const visible=()=>Boolean(session&&$('view-indicadores')?.classList.contains('active')&&!$('qxAnalyticsCancel')?.hidden&&hasUiPermission('INDICADORES_VER'));
 const context=()=>window.QxSites?.siteId()||'';
 function filterMode(){
  const mode=$('qxCancelPeriod').value;
  $('qxCancelMonthField').hidden=mode!=='MES';
  for(const key of ['From','To'])$('qxCancel'+key+'Field').hidden=mode!=='RANGO';
 }
 function drawRanking(){
  if(!result)return;
  const sort=$('qxCancelSort').value,rows=[...result.especialidades];
  if(sort==='tasa')rows.sort((a,b)=>b.tasa-a.tasa||b.canceladas-a.canceladas||a.especialidad.localeCompare(b.especialidad,'es'));
  const body=$('qxCancelRank');body.replaceChildren();
  for(const item of rows){
   const tr=el('tr');for(const value of [item.especialidad,num.format(item.programadas),num.format(item.canceladas),percent(item.tasa)])tr.append(el('td',value));
   body.append(tr);
  }
  if(!rows.length){const tr=el('tr'),td=el('td','No hay cirugías programadas para esta selección.');td.colSpan=4;tr.append(td);body.append(tr);}
 }
 function breakdown(rows,title,total){
  const panel=el('section');panel.className='panel';panel.style.minWidth='0';panel.append(el('h3',title));
  if(!rows.length){panel.append(el('p','Sin cancelaciones en el periodo.'));return panel;}
  const list=el('ol');list.style.paddingInlineStart='24px';
  for(const item of rows){
   const li=el('li'),name=el('span',item.label),value=el('strong',num.format(item.value)+' · '+percent(total?100*item.value/total:null));
   li.style.marginBottom='10px';
   li.append(name,document.createTextNode(' — '),value);
   list.append(li);
  }
  panel.append(list);return panel;
 }
 function draw(){
  $('qxCancelScope').textContent=[result.sede,[isoDate(result.desde),isoDate(result.hasta)].filter(Boolean).join(' al ')].filter(Boolean).join(' · ');
  const metrics=$('qxCancelMetrics');metrics.replaceChildren();
  for(const [label,n] of [['Programadas',num.format(result.resumen.programadas)],['Canceladas',num.format(result.resumen.canceladas)],['Tasa de cancelación',percent(result.resumen.tasa)]]){
   const card=el('div');card.className='metric';
   card.append(el('span',label),el('b',n));metrics.append(card);
  }
  $('qxCancelBreakdowns').replaceChildren(...[
   ['Motivo seleccionado',result.causas],['Momento de la cancelación',result.momento],
   ['Atribuible a',result.atribuible],['Prevenibilidad',result.prevenible]
  ].map(([title,rows])=>breakdown(rows,title,result.resumen.canceladas)));
  $('qxCancelDashboard').hidden=false;drawRanking();
 }
 async function load(){
  if(!visible())return;
  const id=++seq,site=context(),status=$('qxCancelStatus'),day=$('date').value;
  const mode=$('qxCancelPeriod').value,selected=$('qxCancelSpecialty').value;
  const q=new URLSearchParams({period:mode,date:day});
  if(mode==='MES')q.set('month',$('qxCancelMonth').value);
  if(mode==='RANGO'){q.set('from',$('qxCancelFrom').value);q.set('to',$('qxCancelTo').value);}
  if(selected)q.set('specialty',selected);
  status.textContent='Consultando cancelaciones…';$('qxCancelDashboard').hidden=true;
  try{
   const response=await api('/api/cancellations/summary?'+q);
   if(id!==seq||site!==context()||!visible())return;
   const filter=$('qxCancelSpecialty');filter.replaceChildren(new Option('Todas las especialidades',''),...response.opciones.map(x=>new Option(x,x)));
   if(selected&&!response.opciones.includes(selected))filter.append(new Option(selected+' (sin casos)',selected));
   filter.value=selected;result=response;draw();status.textContent='';
  }catch(e){if(id===seq&&visible())status.textContent=e.message;}
 }
 async function enter(current){
  if(session!==current){
   clear();session=current;
   const date=$('date').value;
   $('qxCancelMonth').value=date.slice(0,7);$('qxCancelFrom').value=date;$('qxCancelTo').value=date;
  }
  filterMode();return load();
 }
 function clear(){
  session=null;seq++;result=null;
  for(const id of ['qxCancelRank','qxCancelBreakdowns','qxCancelMetrics'])$(id)?.replaceChildren();
  if($('qxCancelDashboard'))$('qxCancelDashboard').hidden=true;
  for(const key of ['Scope','Status'])if($('qxCancel'+key))$('qxCancel'+key).textContent='';
  if($('qxCancelPeriod'))$('qxCancelPeriod').value='MES';
  if($('qxCancelSpecialty'))$('qxCancelSpecialty').replaceChildren(new Option('Todas las especialidades',''));
 }
 function mount(){
  $('qxCancelFilters').addEventListener('submit',event=>{event.preventDefault();load();});
  $('qxCancelPeriod').onchange=filterMode;
  $('qxCancelSort').onchange=drawRanking;
  $('qxCancelSpecialty').onchange=load;
  $('date').addEventListener('change',()=>{if(visible()&&$('qxCancelPeriod').value==='DIA')load();});
 }
 window.QxCancellationModule={enter,clear};
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
