(()=>{
 'use strict';
  const institutional=globalThis.document?.documentElement?.dataset?.paspOrigin==='INSTITUCIONAL';
  const paspOrigin=institutional?'INSTITUCIONAL':'SIMULADO';

 const $=id=>document.getElementById(id),el=(tag,text)=>{const x=document.createElement(tag);if(text!=null)x.textContent=text;return x};
 const can=permission=>hasUiPermission(permission);
 const session=()=>state.sessionToken;
 const readPasp=()=>['CUIDADOS_POSTOP','COORDINACION_VER','PASP_COORDINACION_GESTIONAR','PASP_SEGURIDAD_GESTIONAR'].some(can);
 const panels={pasp:'Seguimiento postoperatorio',mci:'MCI',kpi:'KPI por especialidad',cancelaciones:'Cancelaciones','soporte-tecnico':'Soporte técnico','control-operativo':'Control operativo','seguridad-paciente':'Seguridad del paciente'};
 const normalizeTab=tab=>['specialty','especialidades'].includes(tab)?'kpi':tab;
 const canTab=tab=>Object.hasOwn(panels,tab)&&(tab==='pasp'?readPasp():tab==='soporte-tecnico'?can('TICKETS_INDICADORES'):tab==='control-operativo'?can('CONTROL_EXPORTAR'):tab==='seguridad-paciente'?can('SEGURIDAD_PACIENTE_GESTIONAR'):can('INDICADORES_VER'));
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
// Comparación mensual. Los datos de las dos consultas solo viven en el panel abierto.
function monthComparison(host,initial,sources,isCurrent){
 const node=(tag,text,cls)=>{const e=document.createElement(tag);if(text!=null)e.textContent=text;if(cls)e.className=cls;return e};
 const number=new Intl.NumberFormat('es-CO',{maximumFractionDigits:2});
 const fmt=v=>Number.isFinite(v)?number.format(v):'—';
 const valid=m=>/^(19|20|21)\d\d-(0[1-9]|1[0-2])$/.test(m);
 const stamp=m=>new Date(m+'-01T12:00:00Z');
 const previous=m=>{const d=stamp(m);d.setUTCMonth(d.getUTCMonth()-1);return d.toISOString().slice(0,7)};
 const label=m=>stamp(m).toLocaleDateString('es-CO',{month:'short',year:'numeric',timeZone:'UTC'}).replace('.','');
 const today=new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Bogota'}).format(new Date());
 const month=valid(initial)?initial:today.slice(0,7);
 const panel=node('details',null,'pm-compare'),toolbar=node('div',null,'pm-fields'),out=node('div'),status=node('p',null,'pm-status');
 const css=node('style',`
.pm-compare{margin:14px 0;padding:0 16px 8px;border:1px solid #d4dfe6;border-radius:8px;background:#fff;color:#16344b;min-width:0;font:14px/1.45 system-ui,sans-serif;container-type:inline-size}
.pm-compare *{box-sizing:border-box}
.pm-compare>summary{padding:14px 0 8px;font-size:16px;font-weight:650;color:#15364c;cursor:pointer}
.pm-compare .pm-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,175px),1fr));gap:12px;padding:8px 0}
.pm-compare .pm-fields label{display:grid;gap:5px;margin:0;min-width:0;font:600 13px system-ui;color:#405863}
.pm-compare .pm-fields :is(select,input){font:400 14px system-ui;min-width:0;width:100%;height:44px;margin:0;padding:6px 9px;background:white;color:#16344b;border:1px solid #b8cbd6;border-radius:6px}
.pm-compare .pm-status,.pm-compare .pm-note{color:#4c6072;font-size:13px;margin:7px 0 12px;line-height:1.5}
.pm-compare .pm-charts{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,300px),1fr));gap:14px;margin:16px 0}
.pm-compare .pm-chart{min-width:0;padding:14px 12px;background:#f5f8fb;border-radius:6px}
.pm-compare .pm-chart strong{display:block;font-size:14px;margin-bottom:8px;color:#15364c}
.pm-compare .pm-pair{display:flex;align-items:center;justify-content:space-around;gap:8px;min-height:145px}
.pm-compare .pm-pair>div{flex:1;text-align:center;font-weight:600;font-size:13px}
.pm-compare .pm-chart svg{display:block;width:100%;height:auto;max-width:450px;margin:auto}
.pm-compare .pm-pair svg{max-width:126px}
.pm-compare .pm-row{display:grid;grid-template-columns:minmax(0,1.7fr) repeat(3,minmax(0,1fr));align-items:center;gap:6px;padding:11px 6px;border-top:1px solid #dce6ee;font-variant-numeric:tabular-nums;overflow-wrap:anywhere}
.pm-compare .pm-row>span:not(:first-child){text-align:right}
.pm-compare .pm-row>span:nth-child(2){color:#006b64;font-weight:650}
.pm-compare .pm-row>span:nth-child(3){color:#415a86}
.pm-compare .pm-row small{font-size:12px;display:block;color:#526679}
.pm-compare .pm-head{font-size:13px;background:#f4f7fa;font-weight:600}
.pm-compare .pm-series{display:flex;justify-content:center;gap:16px;flex-wrap:wrap;font-size:12px}
.pm-compare .pm-series span:before{content:'';display:inline-block;width:21px;border-top:3px solid #00766f;margin:0 6px 3px 0}
.pm-compare .pm-series span+span:before{border-top:3px dashed #496498}
@container(max-width:560px){.pm-compare .pm-row{grid-template-columns:repeat(3,minmax(0,1fr));padding:10px 0;font-size:13px}.pm-compare .pm-row>span:first-child{grid-column:1/-1;font-weight:600}.pm-compare .pm-head>span:first-child{display:none}.pm-compare .pm-row>span:nth-child(2){text-align:left}.pm-compare .pm-row>span:nth-child(3){text-align:center}.pm-compare .pm-chart{padding:10px 6px}}
`);
 const choice=(items,caption)=>{
  const select=node('select');for(const item of items){const option=node('option',item);option.value=item;select.append(option)}
  if(items.length>1){const l=node('label',caption);l.append(select);toolbar.append(l)}
  return select;
 };
 const source=choice(sources.map(s=>s.name),'Indicadores');
 const input=(caption,m)=>{const l=node('label',caption),e=node('input');e.type='month';e.min='1900-01';e.max='2199-12';e.value=m;e.placeholder='AAAA-MM';l.append(e);toolbar.append(l);return e};
 const first=input('Periodo de análisis',month),second=input('Comparar con',previous(month));
 status.setAttribute('role','status');panel.append(node('summary','Comparar periodos'),css,toolbar,status,out);host.append(panel);
 const colors=['#00766f','#496498'];
 function svg(tag,attrs,text){
  const e=document.createElementNS('http://www.w3.org/2000/svg',tag);
  for(const [k,v] of Object.entries(attrs))e.setAttribute(k,String(v));
  if(text!=null)e.textContent=text;return e
 }
 function rings(title,values,names){
  const chart=node('div',null,'pm-chart'),pair=node('div',null,'pm-pair');
  chart.append(node('strong',title),pair);
  values.forEach((v,i)=>{
   const amount=v==null?'—':fmt(v)+' %',item=node('div'),s=svg('svg',{viewBox:'0 0 120 120',role:'img','aria-label':names[i]+' · '+amount});
   const spec={cx:60,cy:60,r:48,fill:'none','stroke-width':8};
   s.append(svg('circle',{...spec,stroke:'#dfe7ee'}));
   if(v!=null)s.append(svg('circle',{...spec,stroke:colors[i],pathLength:100,'stroke-dasharray':Math.max(0,Math.min(100,v))+' 100',transform:'rotate(-90 60 60)'}));
   s.append(svg('text',{x:60,y:65,'text-anchor':'middle','font-size':amount.length>8?12:16,'font-weight':650,fill:colors[i]},amount));
   item.append(s,node('span',names[i]));pair.append(item)
  });
  if(values.some(v=>v>100))chart.append(node('small','El anillo completo representa el 100 %.'));
  return chart
 }
 function trend(title,series,names){
  const chart=node('div',null,'pm-chart'),legend=node('div',null,'pm-series');
  const s=svg('svg',{viewBox:'0 0 350 158',role:'img','aria-label':title+' por día del mes. Valores en el detalle diario.'});
  const max=Math.max(1,...series.flat().filter(Number.isFinite)),end=Math.max(...series.map(a=>a.length),2);
  const x=d=>52+282*d/(end-1),y=v=>125-110*v/max;
  const tick=(u,v,t,anchor='middle')=>svg('text',{x:u,y:v,'font-size':11,fill:'#42586c','text-anchor':anchor},t);
  for(const v of [0,max/2,max]){
   s.append(svg('line',{x1:52,x2:334,y1:y(v),y2:y(v),stroke:'#d5dfe8'}),tick(46,y(v)+4,fmt(v),'end'))
  }
  for(const d of [1,7,14,21,end])if(d<=end)s.append(tick(x(d-1),145,d));
  series.forEach((arr,i)=>{
   legend.append(node('span',names[i]));
   const points=arr.map((v,j)=>v==null?null:x(j)+','+y(v)).filter(Boolean);
   if(points.length)s.append(svg('polyline',{points:points.join(' '),stroke:colors[i],'stroke-width':2.5,'stroke-dasharray':i?'5 4':'none',fill:'none'}));
   arr.forEach((v,j)=>{if(v==null)return;const mark=svg('circle',{cx:x(j),cy:y(v),r:i?1.8:2.4,fill:colors[i]});mark.append(svg('title',{},names[i]+' · Día '+(j+1)+' · '+fmt(v)));s.append(mark)})
  });
  chart.append(node('strong',title),s,legend);return chart
 }
 function row(cols,head=false){
  const r=node('div',null,'pm-row'+(head?' pm-head':''));r.setAttribute('role','row');
  cols.forEach((t,i)=>{const cell=node('span',Array.isArray(t)?t[0]:t);cell.setAttribute('role',head?'columnheader':i?'cell':'rowheader');if(Array.isArray(t))cell.append(node('small',t[1]));r.append(cell)});
  return r
 }
 function render(pair,months,config){
  const names=months.map(label),charts=node('div',null,'pm-charts'),rows=node('div');
  const table=(root,heading)=>{root.setAttribute('role','table');root.setAttribute('aria-label',heading);root.append(row([heading,...names,'Variación'],true))};
  table(rows,'Indicador');
  const compare=(root,name,a,b,unit='')=>{
   const pct=unit==='%',suffix=unit?' '+unit:'',val=v=>v==null?'—':fmt(v)+suffix;
   let delta='—';
   if(Number.isFinite(a)&&Number.isFinite(b)){
    const signed=v=>Math.abs(v)<1e-9?'0':(v>0?'+':'−')+(Math.abs(v)<0.005?'<0,01':fmt(Math.abs(v)));
    const diff=a-b;delta=signed(diff)+(pct?' pp':suffix);
    if(!pct&&b>0)delta=[delta,signed(diff*100/b)+' %']
   }
   root.append(row([name,val(a),val(b),delta]))
  };
  for(const [key,name,unit] of config.metrics)compare(rows,name,pair[0][key],pair[1][key],unit);
  for(const [key,title] of [config.ring,...config.moreRings||[]]){
   const values=pair.map(o=>o[key]);
   if(values.some(Number.isFinite))charts.append(rings(title,values,names))
  }
  let detail;
  if(config.line&&pair.some(o=>o.series?.some(Number.isFinite))){
   const series=pair.map(o=>o.series||[]);
   charts.append(trend(config.line,series,names));
   detail=node('details');const list=node('div');table(list,'Día del mes');
   for(let j=0;j<Math.max(...series.map(a=>a.length));j++)compare(list,'Día '+(j+1),series[0][j],series[1][j],config.lineUnit);
   detail.append(node('summary','Detalle diario acumulado'),list)
  }
  out.replaceChildren();
  if(charts.childElementCount)out.append(charts);
  out.append(rows,node('p','La variación resta el periodo de referencia al de análisis. Las tasas se comparan en puntos porcentuales (pp). El guion indica que falta información o que la tasa no se puede calcular.', 'pm-note'));
  if(detail)out.append(detail);
  if(config.extra)config.extra(pair,out,table,compare);
  for(const [i,o] of pair.entries())if(o.note)out.append(node('p',names[i]+' · '+o.note,'pm-note'))
 }
 let version=0,manual=false,controller;
 function reset(){version++;controller?.abort();out.replaceChildren();status.textContent=''}
 async function refresh(){
  reset();if(!panel.open||!isCurrent())return;
  const id=version,months=[first.value,second.value],config=sources.find(o=>o.name===source.value)||sources[0];
  if(!months.every(valid)||months[0]===months[1]){status.textContent='Elige dos meses distintos entre 1900 y 2199.';return}
  const current=()=>id===version&&panel.open&&isCurrent()&&config.allowed();
  if(!current())return;
  status.textContent='Consultando ambos periodos…';controller=new AbortController();
  try{
   const data=await Promise.all(months.map(m=>config.load(m,controller.signal)));
   if(!current())return;
   const pair=data.map((d,i)=>config.model(d,months[i],today));
   render(pair,months,config);
   const warnings=months.map((m,i)=>m===today.slice(0,7)?label(m)+' está en curso.':m>today.slice(0,7)?label(m)+' es un mes futuro.':'').filter(Boolean);
   status.textContent=[config.note,...warnings].join(' ')
  }catch(e){if(current()){out.replaceChildren();status.textContent='No fue posible comparar los periodos. Revisa tu acceso y vuelve a abrir el panel.'}}
 }
 first.onchange=()=>{if(!manual&&valid(first.value))second.value=previous(first.value);refresh()};
 second.onchange=()=>{manual=true;refresh()};source.onchange=refresh;panel.addEventListener('toggle',refresh);
 return {refresh,dispose:()=>{reset();panel.remove()}}
}
function periodRatio(a,b){return Number.isFinite(a)&&Number.isFinite(b)&&b>0?100*a/b:null}
function periodSeries(month,daily,last){
 const count=Number(month.slice(5));
 const days=new Date(Date.UTC(Number(month.slice(0,4)),count,0)).getUTCDate();
 let sum=0;
 return Array.from({length:days},(_,i)=>{if(i+1>last)return null;sum+=daily[i+1]||0;return sum})
}
 let comparison;
 function comparisonSources(){
  const range=m=>window.QxProgrammingIndicators.monthBounds(m);
  const entries=[
   {tab:'kpi',name:'Cirugía y especialidades',
    load:(m,signal)=>api('/api/kpi?date='+m+'-01&period=MES',{signal}),
    metrics:[['programadasBrutas','Programadas brutas'],['ejecutadas','Realizadas'],['canceladas','Canceladas'],['programadasNetas','Programadas netas'],['rate','Realización sobre netas','%'],['cancelRate','Cancelación sobre brutas','%']],
    ring:['rate','Realización sobre programadas netas'],line:'Cirugías realizadas acumuladas',
    note:'Por fecha de cirugía. La línea muestra el acumulado al cierre de cada día.',
    model:(data,m,today)=>{
     const s=data.summary;if(!s)throw Error('Sin consolidado');
     const last=m<today.slice(0,7)?31:m===today.slice(0,7)?Number(today.slice(-2)):0;
     return {...s,rate:periodRatio(s.ejecutadas,s.programadasNetas),cancelRate:periodRatio(s.canceladas,s.programadasBrutas),
      series:data.dailyExecuted&&s.programadasBrutas?periodSeries(m,data.dailyExecuted,last):[],
      specialties:new Map((data.especialidades||[]).map(r=>[r.especialidad,r.ejecutadas])),
      note:s.programadasBrutas?'':'Sin casos registrados.'}
    },
    extra:(pair,out,table,compare)=>{
     const all=new Set(pair.flatMap(d=>[...d.specialties.keys()]));if(!all.size)return;
     const detail=el('details'),list=el('div');table(list,'Especialidad');
     for(const key of [...all].sort((a,b)=>a.localeCompare(b,'es')))compare(list,key,...pair.map(d=>d.specialties.get(key)??0));
     detail.append(el('summary','Realizadas por especialidad'),list);out.append(detail)
    }},
   {tab:'mci',name:'MCI diario',load:(m,signal)=>api('/api/mci?date='+m+'-01',{signal}),
    metrics:[['days','Días informados'],['target','Meta de los días informados'],['done','Realizadas'],['planned','Programadas netas'],['rate','Cumplimiento','%']],
    ring:['rate','Cumplimiento sobre la meta informada'],line:'Realizadas acumuladas · MCI',
    note:'Solo registros diarios fechados del año y mes seleccionados. Una cifra incompleta no se suma.',
    model:(data,m)=>{
     const rows=(data.daily||[]).filter(r=>r.fecha?.slice(0,7)===m);
     if(!rows.length)return {note:'Sin datos diarios del MCI.'};
     const num=x=>/^\d+$/.test(String(x).trim())?Number(x):null;
     const sum=k=>rows.every(r=>num(r[k])!==null)?rows.reduce((s,r)=>s+num(r[k]),0):null;
     const daily={},dates=new Set(rows.map(r=>r.fecha)),target=sum('metaDiaria'),done=sum('ejecutadas');
     if(dates.size!==rows.length)return {note:'Hay fechas duplicadas. Revisa la base diaria.'};
     let last=0;for(const r of rows){const d=Number(r.fecha.slice(-2));daily[d]=num(r.ejecutadas);last=Math.max(last,d)}
     return {target,done,days:dates.size,planned:sum('programadas'),rate:periodRatio(done,target),series:done==null?[]:periodSeries(m,daily,last)}
    }},
   {tab:'control-operativo',name:'Control operativo',load:(m,signal)=>api('/api/operational-controls/indicators?month='+m,{signal}),
    metrics:[['scheduled','Controles programados'],['onTime','Firmados oportunamente'],['timely','Oportunidad','%'],['pending','Pendientes'],['cleaned','Aseos de área'],['validated','Aseos validados'],['validation','Validación de aseos','%'],['measured','Lecturas evaluadas'],['outside','Fuera de rango'],['deviation','Desviación ambiental','%'],['checked','Verificaciones de carro'],['checkNC','Con no conformidad']],
    ring:['timely','Controles firmados a tiempo'],moreRings:[['validation','Validación de aseos'],['deviation','Lecturas fuera de rango']],note:'Ubicaciones autorizadas. Se aplican los horarios vigentes a los dos meses, hasta la fecha de consulta.',
    model:data=>{const t=data.totals;return {...t,timely:periodRatio(t.onTime,t.scheduled),validation:periodRatio(t.validated,t.cleaned),deviation:periodRatio(t.outside,t.measured)}}},
   {tab:'soporte-tecnico',name:'Soporte técnico',load:(m,signal)=>api('/api/technical/indicators?start='+range(m).from+'&end='+range(m).to,{signal}),
    metrics:[['total','Tickets creados'],['ABIERTO','Abiertos'],['EN_GESTION','En gestión'],['GESTIONADO','Gestionados'],['rate','Gestión','%'],['referred','Remitidos a Compras'],['awaiting','Pendientes de recibido']],
    ring:['rate','Tickets gestionados'],note:'Estado actual de los tickets creados en cada mes.',
    model:({rows})=>{const sum=(key,status)=>rows.reduce((s,r)=>s+(status&&r.status!==status?0:r[key]),0),total=sum('n'),done=sum('n','GESTIONADO');
     return {total,ABIERTO:sum('n','ABIERTO'),EN_GESTION:sum('n','EN_GESTION'),GESTIONADO:done,rate:periodRatio(done,total),referred:sum('referred'),awaiting:sum('awaiting_purchase')}}},
   {tab:'pasp',name:institutional?'PASP':'PASP · Simulado',load:(m,signal)=>api('/api/pasp/indicators?from='+range(m).from+'&to='+range(m).to,{signal}),
    metrics:[['episodes','Episodios'],['attempts','Intentos'],['effectiveContacts','Contactos efectivos'],['first','Cobertura de primera llamada','%'],['second','Cobertura de segunda llamada','%'],['attendance','Asistencia a cita','%']],
    ring:['first','Cobertura de primera llamada'],moreRings:[['second','Cobertura de segunda llamada']],note:institutional?'Cohorte por fecha de cirugía.':'Simulación por fecha de cirugía. No corresponde a pacientes reales.',
    model:data=>{if(data?.sourceKind!==paspOrigin)return {note:'El origen del informe no coincide con la instalación.'};
     const value=id=>{const r=data.metrics?.find(r=>r.id===id&&r.unit==='%');return r?.value==null||r.value===''?null:Number(r.value)};
     return {...data.totals,first:value('first_call_coverage'),second:value('second_call_coverage'),attendance:value('appointment_attendance')}}}
  ];
  return entries.filter(o=>canTab(o.tab)).map(o=>({...o,allowed:()=>canTab(o.tab)}))
 }
 function showPeriodComparison(){
  comparison?.dispose();comparison=null;
  const token=session(),sources=comparisonSources();
  if(!token||!sources.length)return;
  const home=$('qxAnalyticsHome'),slot=$('qxPeriodSlot')||el('div');
  slot.id='qxPeriodSlot';home.prepend(slot);
  comparison=monthComparison(slot,$('date').value.slice(0,7),sources,()=>token===session()&&activeView('indicadores')&&!tab)
 }
 function menu({restoreFocus=false}={}){
  const previous=tab;tab='';
  $('qxAnalyticsTitle').textContent='Indicadores';$('qxAnalyticsHome').hidden=false;$('qxAnalyticsBack').hidden=true;
  for(const b of document.querySelectorAll('[data-qx-analytics]')){
   b.hidden=!canTab(b.dataset.qxAnalytics);b.setAttribute('aria-expanded','false');
  }
  for(const p of document.querySelectorAll('[data-qx-panel]'))p.hidden=true;
  $('qxIndicatorExecutive').hidden=!can('DESCARGAS')||!(readPasp()||can('INDICADORES_VER'));
  showPeriodComparison();
  if(restoreFocus&&previous)document.querySelector('[data-qx-analytics="'+previous+'"]:not([hidden])')?.focus();
 }
 let prophylaxisRun=0;
 async function loadProphylaxisIndicators(){
  const root=$('qxProphylaxisIndicators'),run=++prophylaxisRun,token=session(),date=$('date').value;
  if(!root)return;
  const caption=el('p','Fecha seleccionada: '+date+' · Solo casos con algún dato de profilaxis o clasificación intraoperatoria. No mide cumplimiento del protocolo.');
  const status=el('p','Cargando…');status.setAttribute('role','status');
  root.replaceChildren(el('h3','Registro de profilaxis antibiótica'),caption,status);
  try{
   const {metrics}=await api('/api/profilaxis/indicadores?date='+encodeURIComponent(date));
   if(run!==prophylaxisRun||token!==session()||tab!=='seguridad-paciente')return;
   status.replaceChildren(...Object.entries({total:'Casos con registro',registrada:'Administrada',noRegistrada:'No administrada',pendiente:'Sin respuesta registrada',conMedicamento:'Con medicamento registrado',conTiempo:'Con intervalo registrado'}).map(([key,label])=>el('div',label+': '+metrics[key])));
  }catch(e){if(run===prophylaxisRun&&token===session())status.textContent=e.message;}
 }
 async function select(next,{focus=false}={}){
  if(!canTab(next)||!activeView('indicadores'))return;
  comparison?.dispose();comparison=null;
  tab=next;
  $('qxAnalyticsHome').hidden=true;$('qxAnalyticsBack').hidden=false;$('qxIndicatorExecutive').open=false;
  $('qxAnalyticsTitle').textContent=panels[next];
  for(const e of document.querySelectorAll('[data-qx-analytics]'))e.setAttribute('aria-expanded',String(e.dataset.qxAnalytics===next));
  for(const panel of document.querySelectorAll('[data-qx-panel]'))panel.hidden=panel.dataset.qxPanel!==next;
  if(focus)$('qxAnalyticsTitle').focus();
  try{
   if(next==='pasp'){await window.PaspUI?.activateIndicators();}
   if(next==='seguridad-paciente'){await Promise.all([window.QxSafetyProgram?.summary($('qxSafetyCaseIndicators'),api,false),loadProphylaxisIndicators()]);}
   if(next==='soporte-tecnico')await window.QxTechnical?.enter(api,state.session,'metrics');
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
  comparison?.dispose();comparison=null;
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
