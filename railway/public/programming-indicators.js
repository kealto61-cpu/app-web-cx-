/* Resumen de Coordinación: reutiliza los resultados agregados autorizados del servidor. */
(() => {
  "use strict";
  const institutional=globalThis.document?.documentElement?.dataset?.paspOrigin==='INSTITUCIONAL';
  const paspOrigin=institutional?'INSTITUCIONAL':'SIMULADO';


  const css=`
    .qx-ind-dashboard{display:grid;gap:.65rem;margin-block:.7rem}
    .qx-ind-dashboard[hidden], .qx-ind-dashboard [hidden]{display:none!important}
    .qx-ind-toolbar{display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:.65rem}
    .qx-ind-toolbar h3,.qx-ind-group h4{margin:0;color:var(--qx-institution-ink,var(--navy,#20344b))}
    .qx-ind-controls{display:flex;align-items:center;flex-wrap:wrap;gap:.4rem}
    .qx-ind-controls label{display:flex;align-items:center;gap:.35rem;font-weight:600;font-size:.86em}
    .qx-ind-controls input{border:1px solid var(--line,#d6dfe8);border-radius:.45rem;padding:.35rem;min-width:0;font:inherit;background:#fff;color:inherit}
    .qx-ind-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,19rem),1fr));gap:.5rem}
    .qx-ind-group{display:grid;align-content:start;gap:.44rem;padding:.72rem;border:1px solid var(--line,#dce4ed);border-radius:.68rem;background:#fff}
    .qx-ind-group header{display:flex;align-items:center;justify-content:space-between;gap:.3rem;position:static;background:none;border:0;padding:0}
    .qx-ind-note,.qx-ind-group p,.qx-ind-details{margin:0;font-size:.83em;color:#455971}
    .qx-ind-note:empty{display:none}
    .qx-ind-badge{border-radius:999px;background:#f7edce;color:#633b0d;font-weight:700;font-size:.75em;padding:.18rem .45rem;white-space:nowrap}
    .qx-ind-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:.36rem;margin:0}
    .qx-ind-grid div{background:var(--qx-institution-subtle,#f4f7fa);border-radius:.42rem;padding:.34rem .42rem}
    .qx-ind-grid dt{font-size:.74em;color:#304660;line-height:1.16}
    .qx-ind-grid dd{font-size:1.19em;font-weight:750;line-height:1.15;margin:.19rem 0 0;overflow-wrap:anywhere;color:#142c46;font-variant-numeric:tabular-nums}
    .qx-ind-grid dd.is-text{font-size:.84em}
    .qx-ind-details summary{cursor:pointer;font-weight:600;margin-top:.2rem}
    .qx-ind-details dl{margin:.35rem 0 0;display:grid;grid-template-columns:1fr auto;gap:.26rem .45rem;font-size:.95em}
    .qx-ind-details dt,.qx-ind-details dd{margin:0}
    .qx-ind-details dd{text-align:right;font-weight:650}
    @media(max-width:440px){.qx-ind-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.qx-ind-toolbar{align-items:flex-start}}
  `;
  const notEvaluable="No evaluable";
  const rawText=(v,max=150)=>String(v??"").trim().slice(0,max);
  const n=(v)=>v===null||v===""||v===undefined||!Number.isFinite(Number(v))?null:Number(v);
  const nf=new Intl.NumberFormat("es-CO",{maximumFractionDigits:2});
  const formatValue=(v,suffix="")=>n(v)===null?notEvaluable:nf.format(n(v))+suffix;
  const count=(key,label,s)=>({key,label,value:formatValue(s?.[key])});
  const pct=(key,label,s,denominator)=>({key,label,value:n(s?.[denominator])>0?formatValue(s?.[key],"%"):notEvaluable});
  const isMonth=(v)=>/^\d{4}-(?:0[1-9]|1[0-2])$/.test(v);
  function monthBounds(month){
    if(!isMonth(month))return null;
    const d=new Date(month+"-01T12:00:00.000Z");
    d.setUTCMonth(d.getUTCMonth()+1,0);
    return {from:month+"-01",to:d.toISOString().slice(0,10)};
  }
  function monthLabel(month){
    if(!isMonth(month))return "";
    const value=new Intl.DateTimeFormat("es-CO",{month:"long",year:"numeric",timeZone:"UTC"}).format(new Date(month+"-01T12:00:00Z"));
    return value.charAt(0).toUpperCase()+value.slice(1);
  }
  const family=(key,title,note,metrics=[],more=[],badge="")=>({key,title,note,metrics,more,badge});
  function summarizeKpi(response){
    if(!response?.summary)return family("kpi","Indicadores quirúrgicos","Indicadores no disponibles.");
    const s=response.summary;
    const metrics=[count("programadasBrutas","Programadas brutas",s),count("ejecutadas","Realizadas",s),count("canceladas","Canceladas",s),
      count("programadasNetas","Programadas netas",s),pct("tasaRealizacion","Realización",s,"programadasNetas"),pct("tasaCancelacion","Tasa de cancelación",s,"programadasBrutas")];
    return {...family("kpi","Indicadores quirúrgicos",n(s.programadasBrutas)===0?"Sin casos registrados en el mes.":"Cohorte por fecha de cirugía.",metrics),source:s};
  }
  function hasMciValue(v){
    const s=rawText(v,70);
    return Boolean(s)&&!["—","-","N/A","NO EVALUABLE","SIN DATOS"].includes(s.toUpperCase());
  }
  function summarizeMci(response){
    const s=response?.metrics;
    if(!s)return family("mci","MCI","MCI no disponible.");
    const sourceExists=(!["","SIN DATOS"].includes(rawText(s.estado).toUpperCase())
      ||["meta","programadas","ejecutadas","brecha"].some(k=>(n(s[k])??0)!==0)
      ||["cumplimiento","tasaRealizacion","proyeccion"].some(k=>hasMciValue(s[k])));
    if(!sourceExists)return family("mci","MCI",response.daily?.length?"Hay registros diarios, pero no un consolidado mensual.":"Sin consolidado MCI para este mes.");
    const display=k=>hasMciValue(s[k])?(typeof s[k]==="number"?formatValue(s[k]):rawText(s[k],70)):notEvaluable;
    const metrics=[["meta","Meta"],["programadas","Programadas netas"],["ejecutadas","Realizadas"],["cumplimiento","Cumplimiento"],["brecha","Brecha"],["proyeccion","Proyección"]]
      .map(([key,label])=>({key,label,value:display(key)}));
    return family("mci","MCI","Datos del consolidado institucional.",metrics);
  }
  function summarizePasp(response){
    if(response?.sourceKind!==paspOrigin)return family("pasp","Seguimiento posoperatorio (PASP)","No disponible. El origen no coincide con esta instalación.");
    const totals=response.totals||{};
    const selected=[
      count("episodes","Episodios",totals),count("attempts","Fichas / intentos",totals),count("effectiveContacts","Contactos efectivos",totals)
    ];
    const featured=new Set(["first_call_coverage","second_call_coverage","appointment_attendance"]);
    const details=[];
    for(const item of (Array.isArray(response.metrics)?response.metrics:[])){
      if(!item||typeof item!=="object"||!rawText(item.label)||!rawText(item.id))continue;
      const key=rawText(item.id,80),unit=rawText(item.unit,25);
      const value=formatValue(item.value,unit==="%"?"%":unit?" "+unit:"");
      const detail={key,label:rawText(item.label),value};
      (featured.has(key)?selected:details).push(detail);
    }
    return family("pasp","Seguimiento posoperatorio (PASP)",institutional?"Cohorte por fecha de cirugía.":"Cohorte por fecha de cirugía. No corresponde a pacientes reales.",selected,details,paspOrigin);
  }
  function printModel(groups,month,format={}){
    const rows=[];
    for(const group of groups){
      const title=group.title+(group.badge?" · "+group.badge:"");
      if(group.note)rows.push([title,"Fuente / estado",group.note]);
      for(const metric of group.metrics)rows.push([title,metric.label,metric.value]);
    }
    const date=rawText(format.indicatorsPublishedDate,10);
    return {
      title:"Tablero de indicadores quirúrgicos", institution:rawText(format.institution,100),
      code:rawText(format.indicatorsCode,40),version:rawText(format.indicatorsVersion,24),
      publishedDate:/^\d{4}-\d{2}-\d{2}$/.test(date)?date.split("-").reverse().join("/"):"",
      date:monthLabel(month),meta:"Consolidado mensual · Sin datos individuales",
      head:["Grupo","Indicador","Resultado"],
      sections:[{name:"",rows}],paper:format.paper==="a4"?"a4":"letter",orientation:"landscape",
      color:/^#[0-9a-f]{6}$/i.test(format.color)?format.color:"#293b55",confidential:true
    };
  }
  function approvedReport(groups,month,format={},actor=''){
    const original=printModel(groups,month,format),kpi=groups.find(g=>g.key==='kpi'),pasp=groups.find(g=>g.key==='pasp');
    const measure=(label,denominator,value)=>[label,denominator,value??notEvaluable,'','',''];
    const s=kpi?.source;
    const realized=s&&Number(s.programadasBrutas)>0?formatValue(100*Number(s.ejecutadas)/Number(s.programadasBrutas),'%'):notEvaluable;
    const sections=[
      {name:'01 · Producción y desempeño quirúrgico',rows:[
        measure('Cirugías programadas','Total de la cohorte',formatValue(s?.programadasBrutas)),measure('Cirugías realizadas','Casos realizados',formatValue(s?.ejecutadas)),
        measure('Cumplimiento de agenda','Realizadas / programadas',realized),measure('Suspensiones','Suspendidas / programadas'),
        measure('Reprogramación quirúrgica','Reprogramadas / programadas'),measure('Ocupación de quirófanos','Minutos utilizados / disponibles'),measure('Inicio oportuno de la primera cirugía','Primeras a tiempo / programadas'),measure('Disponibilidad de insumos','Casos completos / programados')
      ],notes:['Lectura gerencial / factores operativos y decisiones: __________________________________________________']},
      {name:'02 · Seguimiento postoperatorio (PASP)',rows:[
        measure('Captación','Captados / elegibles'),measure('Oportunidad de llamada 1 (24 h)','Intentos a tiempo / plazo cumplido'),measure('Oportunidad de llamada 2 (día 5)','Intentos a tiempo / plazo cumplido'),
        measure('Contacto efectivo L1','Contactados / plazo cumplido'),measure('Contacto efectivo L2','Contactados / plazo cumplido'),
        measure('Asistencia a cita POP','Asistencias / citas vencidas aplicables'),measure('Escalamiento prioritario oportuno','Alertas oportunas / prioritarias'),
        measure('Cierre por seguimiento','Cerrados por seguimiento / elegibles'),measure('Cierre por imposibilidad de contacto','Cerrados por no contacto / elegibles')
      ],notes:[pasp?.badge==='INSTITUCIONAL'?'Cohorte institucional por fecha de cirugía.':pasp?.badge==='SIMULADO'?'PASP disponible en modo simulado. No se sustituyen indicadores por métricas de otro denominador.':'Sin fuente PASP validada para estos indicadores.','Hallazgos y acciones prioritarias PASP: ____________________________________________________________']},
      {name:'03 · Seguridad del paciente y plan de mejora',rows:[
        measure('Consultas no programadas','Casos de seguimiento'),measure('Reingresos','Casos en la cohorte'),measure('Reportes de seguridad','Con registro en Seguridad del Paciente'),measure('Alertas prioritarias','Total de alertas con clasificación prioritaria')
      ],actionPlan:true,notes:['Conclusión gerencial / decisión de dirección: ______________________________________________________']}
    ];
    const end=monthBounds(month)?.to||'';
    for(const section of sections){section.intro=['Periodo evaluado: '+original.date+'   |   Sede / servicio: '+(format.site||'—')+' / Cirugía   |   Fecha de corte: '+end];section.notes.push('Usuario que realiza la gestión: '+rawText(actor,100)+'    |    Fecha de emisión: '+new Date().toLocaleString('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'numeric',day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}));}
    return {...original,title:'Informe gerencial de indicadores quirúrgicos',code:format.indicatorsCode||'FR-CE-003',version:format.indicatorsVersion||'01',
      meta:'',head:['Indicador','Denominador / unidad','Actual','Anterior','Meta','Análisis breve'],sections};
  }
  function el(tag,txt,cls){
    const node=document.createElement(tag);
    if(txt!==undefined)node.textContent=txt;
    if(cls)node.className=cls;
    return node;
  }
  function btn(label,handler){
    const button=el("button",label,"btn soft sm");button.type="button";button.addEventListener("click",handler);return button;
  }
  function renderCard(group){
    const card=el("article",undefined,"qx-ind-group");
    const header=el("header");
    header.append(el("h4",group.title));
    if(group.badge)header.append(el("strong",group.badge,"qx-ind-badge"));
    card.append(header);
    if(group.note)card.append(el("p",group.note));
    if(group.metrics.length){
      const grid=el("dl",undefined,"qx-ind-grid");
      for(const metric of group.metrics){
        const item=el("div");item.append(el("dt",metric.label),el("dd",metric.value,metric.value.length>11?"is-text":""));
        grid.append(item);
      }
      card.append(grid);
    }
    if(group.more.length){
      const detail=el("details",undefined,"qx-ind-details"),list=el("dl");
      for(const metric of group.more)list.append(el("dt",metric.label),el("dd",metric.value));
      detail.append(el("summary","Más indicadores PASP"),list);card.append(detail);
    }
    return card;
  }
  function mount({container="programmingIndicators",request,getDate=()=>"",getFormat=()=>({}),getSession=()=>true,getActor=()=>"",can=()=>false,onPrint}={}){
    const host=typeof container==="string"?document.getElementById(container):container;
    if(!host||typeof request!=="function")return {refresh:()=>{},clear:()=>{}};
    let seq=0,current=[],currentMonth="",currentUser=null,globalDate="",controller=null;
    const readKpi=()=>can("INDICADORES_VER");
    const readPasp=()=>can("COORDINACION_VER")||can("CUIDADOS_POSTOP")||can("PASP_COORDINACION_GESTIONAR")||can("PASP_SEGURIDAD_GESTIONAR");
    const printAllowed=()=>can("DESCARGAS");
    const tool=el("div",undefined,"qx-ind-toolbar"),controls=el("div",undefined,"qx-ind-controls");
    const month=el("input"),label=el("label","Mes");
    month.type="month";label.append(month);
    const status=el("p",undefined,"qx-ind-note");status.setAttribute("role","status");
    const cards=el("div",undefined,"qx-ind-cards");
    const print=btn("Imprimir tablero",()=>{
      if(currentUser!==getSession()||!current.length||currentMonth!==month.value||!printAllowed())return;
      const report=globalThis.QxProgramPrint;
      if(!report?.printReport){status.textContent="La impresión no está disponible en este navegador.";return}
      report.printReport(approvedReport(current,currentMonth,getFormat()||{},getActor()));
      Promise.resolve().then(()=>onPrint?.({mode:"indicators",ref:currentMonth})).catch(()=>{});
    });
    async function refresh({keepMonth=false}={}){
      const user=getSession(),kpi=readKpi(),pasp=readPasp(),newGlobalDate=rawText(getDate(),10);
      const nextMonth=newGlobalDate.slice(0,7);
      if(!keepMonth&&newGlobalDate!==globalDate&&isMonth(nextMonth))month.value=nextMonth;
      globalDate=newGlobalDate;
      if(!month.value&&isMonth(nextMonth))month.value=nextMonth;
      const range=monthBounds(month.value),id=++seq,chosen=month.value;
      controller?.abort();controller=null;current=[];currentMonth="";currentUser=null;
      cards.replaceChildren();print.disabled=true;print.hidden=!printAllowed();
      host.hidden=!user||!(kpi||pasp);
      if(host.hidden)return;
      if(!range){status.textContent="Selecciona un mes válido.";return;}
      controller=new AbortController();
      const options={signal:controller.signal};
      status.textContent="Cargando indicadores…";
      const definitions=[];
      if(kpi){
        const date=encodeURIComponent(range.from);
        definitions.push(["kpi","Indicadores quirúrgicos","/api/kpi?date="+date+"&period=MES",summarizeKpi],
          ["mci","MCI","/api/mci?date="+date,summarizeMci]);
      }
      if(pasp)definitions.push(["pasp","Seguimiento posoperatorio (PASP)","/api/pasp/indicators?from="+encodeURIComponent(range.from)+"&to="+encodeURIComponent(range.to),summarizePasp]);
      const settled=await Promise.allSettled(definitions.map(([, ,path])=>Promise.resolve().then(()=>request(path,options))));
      if(id!==seq||getSession()!==user||month.value!==chosen)return;
      current=settled.map((r,i)=>{
        const [key,title,,transform]=definitions[i];
        if(r.status==="fulfilled")return transform(r.value);
        const reason=String(r.reason?.message||r.reason||"");
        return family(key,title,"No se pudo cargar. Usa Actualizar para reintentar.");
      });
      currentMonth=chosen;currentUser=user;
      cards.replaceChildren(...current.map(renderCard));
      status.textContent=monthLabel(chosen);
      print.disabled=false;
    }
    function clear(){
      seq++;controller?.abort();controller=null;current=[];currentMonth="";currentUser=null;globalDate="";month.value="";
      cards.replaceChildren();print.disabled=true;status.textContent="";host.hidden=true;
    }
    const update=btn("Actualizar",()=>refresh({keepMonth:true}));
    month.addEventListener("change",()=>refresh({keepMonth:true}));
    controls.append(label,update,print);tool.append(el("h3","Tablero de indicadores"),controls);
    host.classList.add("qx-ind-dashboard");host.replaceChildren(tool,status,cards);host.hidden=true;
    return {refresh,clear};
  }
  if(typeof document!=="undefined")document.head.append(el("style",css));
  globalThis.QxProgrammingIndicators={mount,monthBounds,summarizeKpi,summarizeMci,summarizePasp,printModel,approvedReport};
})();
