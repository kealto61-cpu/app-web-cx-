/* Three independent spreadsheet consolidations. Individual exports remain unchanged. */
(() => {
  "use strict";
  const institutional=globalThis.document?.documentElement?.dataset?.paspOrigin==='INSTITUCIONAL';
  const paspOrigin=institutional?'INSTITUCIONAL':'SIMULADO';

  const packs={
    kpi:{label:"KPI completo",file:"KPI_completo",type:"KPI_COMPLETO"},
    mci:{label:"MCI completo",file:"MCI_completo",type:"MCI_COMPLETO"},
    pasp:{label:"Seguimiento postoperatorio completo",file:"PASP_consolidado_"+paspOrigin}
  };
  const section=(title,headers,rows)=>({title,headers,rows});
  const rowValues=(row,keys)=>keys.map(key=>row?.[key]);
  function paspSections(data,range){
    if(data?.sourceKind!==paspOrigin)throw Error("El consolidado PASP corresponde a otro entorno.");
    if(data.filters?.from!==range.from||data.filters?.to!==range.to)throw Error("El periodo de PASP no coincide con la selección.");
    const v=data.totals||{},p=data.productivity?.totals||{},metrics=Array.isArray(data.metrics)?data.metrics:[];
    const labels={
      episodes:"Episodios",attempts:"Fichas o intentos",effectiveContacts:"Contactos efectivos",contactedEpisodes:"Episodios con contacto",
      firstCalls:"Primeras llamadas",secondCalls:"Segundas llamadas",escalations:"Escalamientos"
    };
    const result=[
      section("Periodo",["Periodo","Desde (incluido)","Hasta (incluido)","Modo","Alcance"],
        [[range.period,range.from,range.to,paspOrigin,"Consolidado agregado; no contiene fichas ni identificación personal."]]),
      section("Resumen de la cohorte",["Indicador","Resultado","Base de fecha"],Object.entries(labels).map(([key,label])=>[label,v[key],"Fecha de cirugía"]))
    ];
    const metricHeaders=["Indicador","Resultado","Unidad","Numerador","Denominador","Meta","Fórmula","Definición","Frecuencia"];
    function metricRows(scope){
      return metrics.filter(m=>m?.scope===scope).map(row=>[row.label,row.value??"No evaluable",row.unit,row.numerator,row.denominator??"No aplica",row.goal,row.formula,row.definition,row.frequency]);
    }
    result.push(
      section("Indicadores institucionales",metricHeaders,metricRows("INSTITUCIONAL")),
      section("Indicadores de gestión",metricHeaders,metricRows("AMPLIACION")),
      section("Serie por fecha de cirugía",["Fecha","Episodios","Intentos","Contactos efectivos","Primeras llamadas","Segundas llamadas","Escalamientos"],
        (data.series||[]).map(row=>rowValues(row,["date","episodes","attempts","effectiveContacts","firstCalls","secondCalls","escalations"]))),
      section("Productividad de llamadas",["Indicador","Resultado","Base de fecha"],[
        ["Fichas o intentos",p.attempts,"Fecha real de llamada"],
        ["Contactos efectivos",p.effectiveContacts,"Fecha real de llamada"],
        ["Fichas sin responsable verificable",p.unassignedAttempts,"Fecha real de llamada"],
        ["Profesionales con fichas atribuidas",p.professionals,"Fecha real de llamada"]
      ])
    );
    const distributions={
      coordination:"Estado de Coordinación",patientRoute:"Ruta del paciente",contactResult:"Resultado de contacto",
      classifications:"Clasificación de hallazgos",appointment:"Estado de cita POP"
    };
    result.push(section("Distribuciones",["Grupo","Categoría","Casos o registros"],Object.entries(distributions).flatMap(([key,label])=>
      (data.distributions?.[key]||[]).map(row=>[label,row.label,row.count]))));
    result.push(section("Criterios",["Alcance","Criterio"],[
      ...(data.notes||[]).map(note=>["Indicadores de cohorte",note]),
      ...(data.productivity?.notes||[]).map(note=>["Productividad",note])
    ]));
    return result;
  }

  function requestPath(key,range){
    const p=packs[key];
    if(!p)throw Error("Selecciona un consolidado disponible.");
    if(!/^\d{4}-\d{2}-\d{2}$/.test(range?.from)||!/^\d{4}-\d{2}-\d{2}$/.test(range?.to)||range.from>range.to)
      throw Error("Selecciona un periodo válido.");
    const {from,to,period}=range;
    const query=new URLSearchParams({from,to,period});
    if(key==="pasp"){query.set("download","1");return "/api/pasp/indicators?"+query.toString()}
    Object.entries({date:from,month:from.slice(0,7),year:from.slice(0,4),type:p.type}).forEach(([k,value])=>query.set(k,value));
    return "/api/download?"+query.toString();
  }

  function normalizeCell(value){
    if(typeof value==="number"&&Number.isFinite(value))return value;
    if(typeof value==="boolean")return value;
    if(typeof value==="string")return value.slice(0,12000);
    return "";
  }
  function safeSheetName(title,used){
    const base=String(title||"Hoja").replace(/[\\\/?*\[\]:]/g," ").replace(/^[']+|[']+$/g,"").trim().slice(0,31)||"Hoja";
    let name=base,j=2;
    while(used.has(name.toLowerCase())){const suffix=" "+j++;name=base.slice(0,31-suffix.length)+suffix;}
    used.add(name.toLowerCase());
    return name;
  }
  function buildWorkbook(xlsx,sections){
    if(!xlsx?.utils?.aoa_to_sheet||!xlsx?.utils?.book_new||!xlsx?.utils?.book_append_sheet)throw Error("No cargó la exportación de Excel. Actualiza la página.");
    const w=xlsx.utils.book_new(),used=new Set();
    for(const src of sections){
      if(!Array.isArray(src.headers)||!src.headers.length||!Array.isArray(src.rows))throw Error("El servidor devolvió un consolidado incompleto.");
      const data=[src.headers,...(src.rows.length?src.rows:[["Sin registros para el periodo"]])].map(row=>row.map(normalizeCell));
      // SheetJS stores strings as type "s"; there are never formula, link or style objects from the API.
      const ws=xlsx.utils.aoa_to_sheet(data),sheetName=safeSheetName(src.title,used);
      ws["!cols"]=src.headers.map((_,i)=>({wch:Math.min(i===0?42:48,Math.max(14,...data.slice(0,140).map(row=>String(row[i]??"").length+2)))}));
      if(src.rows.length&&ws["!ref"])ws["!autofilter"]={ref:ws["!ref"]};
      xlsx.utils.book_append_sheet(w,ws,sheetName);
    }
    return w;
  }

  function mount({target="qxReportPackages",request,range,session=()=>null,can=()=>false,alert=()=>{},engine=()=>globalThis.XLSX}={}){
    const host=typeof target==="string"?document.getElementById(target):target;
    if(!host||typeof request!=="function")return {refresh(){},clear(){}};
    const controls=document.createElement("div"),status=document.createElement("p"),title=document.createElement("h3"),buttons=new Map();
    controls.style.cssText="display:flex;flex-wrap:wrap;gap:.5rem";
    status.className="muted";status.setAttribute("role","status");
    title.textContent="Consolidados de Excel";
    let active=null,generation=0;
    const allowed=key=>can("DESCARGAS")&&(key!=="pasp"?can("INDICADORES_VER"):["COORDINACION_VER","CUIDADOS_POSTOP","PASP_COORDINACION_GESTIONAR","PASP_SEGURIDAD_GESTIONAR"].some(can));
    function refresh(){
      for(const [key,button] of buttons){button.hidden=!allowed(key);button.style.display=button.hidden?"none":"";button.disabled=active!==null;}
      host.hidden=!session()||![...buttons.keys()].some(allowed);
      host.style.display=host.hidden?"none":"";
    }
    function clear(){
      generation++;active?.abort();active=null;status.textContent="";refresh();
    }
    async function download(key){
      const token=session();
      if(active||!token||!allowed(key))return;
      let selected,path,xlsx;
      try{
        selected=range();path=requestPath(key,selected);xlsx=engine();
        if(typeof xlsx?.writeFile!=="function")throw Error("No cargó la exportación de Excel. Actualiza la página.");
      }catch(error){alert(error?.message||"Selecciona un periodo válido.","error");return;}
      const id=++generation,controller=active=new AbortController(),p=packs[key];
      status.textContent="Preparando "+p.label+"…";refresh();
      try{
        const response=await request(path,{signal:controller.signal});
        if(id!==generation||token!==session()||!allowed(key))return;
        const sections=key==="pasp"?paspSections(response,selected):response?.sections;
        if(key!=="pasp"&&(response?.from!==selected.from||response?.to!==selected.to))throw Error("El servidor devolvió un periodo diferente al seleccionado.");
        if(!Array.isArray(sections)||!sections.length)throw Error("No se recibió el consolidado. Reintenta desde Descargas.");
        const wb=buildWorkbook(xlsx,sections);
        if(id!==generation||token!==session()||!allowed(key))return;
        xlsx.writeFile(wb,p.file+"_"+selected.from+"_a_"+selected.to+".xlsx",{compression:true,bookType:"xlsx"});
        status.textContent="Libro preparado.";
      }catch(error){
        if(id===generation&&token===session()){status.textContent="";alert(error?.message||"No fue posible preparar el consolidado.","error");}
      }finally{if(id===generation){active=null;refresh()}}
    }
    for(const [key,p] of Object.entries(packs)){
      const button=document.createElement("button");
      button.type="button";button.className="btn soft";button.textContent=p.label+" · XLSX";button.addEventListener("click",()=>download(key));
      buttons.set(key,button);controls.append(button);
    }
    host.replaceChildren(title,controls,status);refresh();
    return {refresh,clear};
  }
  globalThis.QxReportPackages={mount,buildWorkbook,paspSections,requestPath};
})();
