/* Programación quirúrgica: formato e impresión aislados de los demás módulos. */
(() => {
  "use strict";
  const columns = {
    hora:"Hora", paciente:"Paciente", documento:"Documento", procedimiento:"Procedimiento",
    especialidad:"Especialidad", especialista:"Especialista", qno:"Quirófano", estado:"Estado",
    tipoAtencion:"Tipo de atención", cups:"CUPS", tiempoQx:"Duración (min)",
    recursos:"Recursos / alertas", observaciones:"Observaciones", instrumental:"Instrumental", casaComercial:"Casa comercial", equipos:"Equipos", ayudante:"Ayudante quirúrgico"
  };
  const defaults = {
    title:"Programa quirúrgico", institution:"", code:"", version:"", publishedDate:"", gridTitle:"Malla quirúrgica de especialistas", gridCode:"", gridVersion:"", gridPublishedDate:"", materialsCode:"",materialsVersion:"",purchaseCode:"",purchaseVersion:"", orientation:"landscape", paper:"letter", color:"#293b55",
    columns:["hora","paciente","documento","procedimiento","especialista","qno","estado"],
    includeCancelled:false, separateRooms:true
  };
  const storageKey="qx.programming.print.format.v1";
  const css = `
    #qx-print-report{display:none}
    @media print{
      body.qx-program-printing{display:block!important;padding:0!important;margin:0!important;background:#fff!important;color:#172338!important}
      body.qx-program-printing > :not(#qx-print-report){display:none!important}
      body.qx-program-printing > #qx-print-report{display:block!important;font:10pt/1.3 var(--qx-ui-font,Arial,sans-serif);color:#172338;}
      #qx-print-report header{border-bottom:2pt solid #293b55;margin:0 0 9pt;padding:0 0 7pt;position:static;background:none;color:inherit}
      #qx-print-report header .qx-print-metadata{float:right;text-align:right;font-weight:700;margin-left:10pt}
      #qx-print-report h1{font:700 19pt/1.1 var(--qx-ui-font,Arial,sans-serif);margin:2pt 0 4pt;color:#172338}
      #qx-print-report h2{font:700 12pt/1.2 var(--qx-ui-font,Arial,sans-serif);margin:9pt 0 6pt;break-after:avoid;color:#172338}
      #qx-print-report p{margin:2pt 0}
      #qx-print-report table{min-width:0;width:100%;border-collapse:collapse;table-layout:auto}
      #qx-print-report thead{display:table-header-group}
      #qx-print-report th,#qx-print-report td{border:.5pt solid #bbc5d3;padding:4pt 5pt;vertical-align:top;overflow-wrap:anywhere;font-size:9pt;line-height:1.3;position:static;text-align:left;color:#172338;white-space:normal}
      #qx-print-report th{font-weight:700;background:#ebeff4}
      #qx-print-report tr{break-inside:avoid}
      #qx-print-report .qx-print-page+.qx-print-page{break-before:page}
      #qx-print-report .qx-print-signatures{display:flex;gap:14pt;margin:10pt 0;break-inside:avoid}
      #qx-print-report .qx-print-signer{flex:1;padding:7pt;border:.5pt solid #aab3b9;overflow-wrap:anywhere}
      #qx-print-report .qx-print-signer img{display:block;width:auto;max-width:120pt;height:auto;max-height:42pt;margin:0 0 5pt;object-fit:contain}
      #qx-print-report .qx-print-signer-role{display:block;font-size:8pt;margin-top:4pt;color:#394964}
      #qx-print-report .qx-print-confidential{font-size:8pt;margin-top:6pt;color:#394964}
      #qx-print-report .qx-supply{--form-accent:#293b55;color:#1e2831}
      #qx-print-report .qx-supply header{display:grid;grid-template-columns:minmax(0,1fr) 106pt;gap:14pt;align-items:center;padding:0 0 10pt;margin:0 0 12pt;border-bottom:1.6pt solid var(--form-accent)}
      #qx-print-report .qx-supply-brand{display:flex;gap:10pt;align-items:center}
      #qx-print-report .qx-supply-logo{display:block;max-width:72pt;max-height:40pt;object-fit:contain}
      #qx-print-report .qx-supply h1{font-size:16pt;line-height:1.12;margin:3pt 0 0;color:#1e2831}
      #qx-print-report .qx-supply-meta{border-left:.5pt solid #aab3b9;padding-left:10pt;font-size:8pt;line-height:1.45}
      #qx-print-report .qx-supply-kicker{font-size:8pt;text-transform:uppercase;font-weight:700;letter-spacing:.06em;color:var(--form-accent)}
      #qx-print-report .qx-supply h2{font-size:10pt;margin:12pt 0 5pt}
      #qx-print-report .qx-supply-data{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));border-top:.5pt solid #aab3b9;border-left:.5pt solid #aab3b9}
      #qx-print-report .qx-supply-field{display:block;min-width:0;padding:4pt 6pt;min-height:32pt;box-sizing:border-box;border-right:.5pt solid #aab3b9;border-bottom:.5pt solid #aab3b9;overflow-wrap:anywhere}
      #qx-print-report .qx-supply-field.wide{grid-column:span 2}
      #qx-print-report .qx-supply-field.full{grid-column:1/-1}
      #qx-print-report .qx-supply-field span:first-child{display:block;font-size:8.5pt;color:#47545d}
      #qx-print-report .qx-supply-value{display:block;margin-top:2pt;font-weight:700;font-size:10pt}
      #qx-print-report .qx-supply table{table-layout:fixed}
      #qx-print-report .qx-supply th,#qx-print-report .qx-supply td{border-color:#aab3b9;padding:4pt 5pt;box-sizing:border-box}
      #qx-print-report .qx-supply td{height:23pt}
      #qx-print-report .qx-supply th:first-child,#qx-print-report .qx-supply td:first-child{text-align:center;width:5%}
      #qx-print-report .qx-supply th:nth-child(2){width:37%}
      #qx-print-report .qx-supply th:nth-child(3){width:32%}
      #qx-print-report .qx-supply th:nth-child(4){width:10%}
      #qx-print-report .qx-supply td:nth-child(4){text-align:right}
      #qx-print-report .qx-supply-followup{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6pt;break-inside:avoid}
      #qx-print-report .qx-supply-followup section{border:.5pt solid #aab3b9;padding:6pt;break-inside:avoid}
      #qx-print-report .qx-supply-followup h3{margin:0 0 5pt;font-size:9pt}
      #qx-print-report .qx-supply-followup p{padding-top:13pt;border-bottom:.5pt solid #c1c7cb;margin:0 0 4pt;font-size:8pt}
      #qx-print-report .qx-supply-options{display:flex;flex-wrap:wrap;gap:4pt 8pt;font-size:7.5pt}
      #qx-print-report .qx-supply-options i{display:inline-block;vertical-align:-1pt;border:.6pt solid #4e5961;width:7pt;height:7pt;margin-right:3pt}
      #qx-print-report .qx-supply-observations{height:48pt;border:.5pt solid #aab3b9;break-inside:avoid}
      #qx-print-report .qx-supply-foot{font-size:8pt;border-top:.5pt solid #aab3b9;color:#47545d;margin-top:10pt;padding-top:4pt}
    }
    .qx-print-controls{display:flex;gap:.5rem;align-items:center;flex-wrap:wrap;margin-bottom:.6rem}
    .qx-print-controls[hidden],.qx-print-controls [hidden]{display:none!important}
    .qx-print-controls select,.qx-print-field input,.qx-print-field select{border:1px solid var(--line,#cbd5e1);border-radius:.45rem;padding:.5rem;color:inherit;background:#fff;font:inherit}
    #qx-print-dialog{max-width:min(40rem,calc(100vw - 1.25rem));max-height:calc(100dvh - 2rem);border:0;border-radius:.8rem;padding:1rem;color:#172338;box-shadow:0 10px 50px #15223850}
    #qx-print-dialog::backdrop{background:#17233885}
    .qx-print-fields{display:grid;grid-template-columns:repeat(auto-fit,minmax(11rem,1fr));gap:.6rem}
    .qx-print-field{display:grid;gap:.2rem}
    .qx-print-fields input,.qx-print-fields select{min-width:0}
    .qx-print-column-list{display:grid;gap:.25rem;margin:.5rem 0;padding:0;list-style:none}
    .qx-print-column-list li{display:flex;align-items:center;gap:.35rem}
    .qx-print-column-list label{flex:1;display:flex;align-items:center;gap:.4rem}
    .qx-print-actions{display:flex;gap:.5rem;justify-content:flex-end;flex-wrap:wrap;margin-top:.8rem}
    .qx-print-output-note{font-size:.9em;min-height:1.2em}
  `;
  const tidy=(value,max=140)=>String(value??"").trim().slice(0,max);
  const qnoKey=(value)=>tidy(value).toUpperCase();
  function normalizedFormat(raw={}){
    const src=raw&&typeof raw==="object"?raw:{};
    const known=(keys)=>Array.isArray(keys)?[...new Set(keys.filter(key=>Object.prototype.hasOwnProperty.call(columns,key)))]:[];
    const selected=known(src.columns);
    return {
      title:tidy(src.title,80)||defaults.title,
      institution:tidy(src.institution,100),
      code:tidy(src.code,40),
      version:tidy(src.version,24),
      publishedDate:tidy(src.publishedDate,10),
      gridTitle:tidy(src.gridTitle,80)||defaults.gridTitle,
      gridCode:tidy(src.gridCode,40),
      gridVersion:tidy(src.gridVersion,24),
      gridPublishedDate:tidy(src.gridPublishedDate,10),
      materialsCode:tidy(src.materialsCode,40),materialsVersion:tidy(src.materialsVersion,24),materialsPublishedDate:tidy(src.materialsPublishedDate,10),
      purchaseCode:tidy(src.purchaseCode,40),purchaseVersion:tidy(src.purchaseVersion,24),
      indicatorsCode:tidy(src.indicatorsCode,40),indicatorsVersion:tidy(src.indicatorsVersion,24),indicatorsPublishedDate:tidy(src.indicatorsPublishedDate,10),
      orientation:src.orientation==="portrait"?"portrait":"landscape",
      paper:src.paper==="a4"?"a4":"letter",
      color:/^#[0-9a-f]{6}$/i.test(src.color)?src.color:defaults.color,
      columns:selected.length?selected:[...defaults.columns],
      order:[...new Set([...known(src.order),...selected,...Object.keys(columns)])],
      includeCancelled:src.includeCancelled===true,
      separateRooms:src.separateRooms!==false
    };
  }
  function readFormat(){try{return normalizedFormat(JSON.parse(localStorage.getItem(storageKey)||"{}"))}catch{return normalizedFormat()}}
  function dateLabel(date){
    const raw=tidy(date,10),p=raw.split("-");
    return p.length===3?p.reverse().join("/"):raw;
  }
  function buildSchedule({rows=[],date,room="",rooms=[],format,forPrint=false}={}){
    const config=normalizedFormat(format||currentFormat?.()||readFormat());
    const selected=(Array.isArray(rows)?rows:[]).filter(p=>p&&(!date||String(p.fecha??p.date??"")===date)
      &&(!room||qnoKey(p.qno??p.room)===qnoKey(room))
      &&(config.includeCancelled||!["CANCELADO","CANCELADA"].includes(qnoKey(p.estado))));
    const ordered=[...selected].sort((a,b)=>String(a.hora??"").localeCompare(String(b.hora??""))||String(a.paciente??"").localeCompare(String(b.paciente??""),"es"));
    const configured=forPrint?config.columns.filter(key=>key!=="estado"):config.columns;
    const selectedFields=configured.length?configured:defaults.columns.filter(key=>key!=="estado");
    const fields=forPrint?[...new Set(["hora",...selectedFields,"especialista"])]:selectedFields;
    const table=list=>list.map(p=>fields.map(key=>forPrint&&key==="especialista"?tidy(p[key])||"Sin asignar":p[key]??""));
    const groups=new Map();
    if(!room&&config.separateRooms){
      for(const name of rooms)if(qnoKey(name))groups.set(qnoKey(name),[]);
      for(const p of ordered){
        const key=qnoKey(p.qno??p.room)||"Sin quirófano";
        if(!groups.has(key))groups.set(key,[]);
        groups.get(key).push(p);
      }
    }
    const sections=groups.size?[...groups].map(([name,list])=>({name,rows:table(list)})):
      [{name:room||"Todos los quirófanos",rows:table(ordered)}];
    return {title:config.title,institution:config.institution,code:config.code,version:config.version,publishedDate:dateLabel(config.publishedDate),date:dateLabel(date),issueLabel:[tidy(format?.site,80),tidy(format?.issueLabel,160)].filter(Boolean).join(" · "),meta:ordered.length+" caso"+(ordered.length===1?"":"s"),head:fields.map(key=>forPrint&&key==="hora"?"Hora de cirugía":forPrint&&key==="especialista"?"Cirujano":columns[key]),sections,paper:config.paper,orientation:config.orientation,color:config.color,confidential:true};
  }
  function buildGrid({rows=[],month,format}={}){
    const config=normalizedFormat(format||currentFormat?.()||readFormat());
    const byDay=new Map();
    const src=(Array.isArray(rows)?rows:[]).map(entry=>({
      date:entry.date??entry.fecha,room:entry.room??entry.qno, specialist:entry.specialist??entry.especialista,
      specialty:entry.specialty??entry.especialidad,start:entry.start??entry.inicio,end:entry.end??entry.fin,
      notes:entry.notes??entry.nota??entry.observaciones??entry.notas
    })).filter(entry=>entry.date&&(!month||String(entry.date).slice(0,7)===month));
    src.sort((a,b)=>String(a.date).localeCompare(String(b.date))||String(a.start??"").localeCompare(String(b.start??""))||String(a.room??"").localeCompare(String(b.room??"")));
    for(const entry of src){
      if(!byDay.has(entry.date))byDay.set(entry.date,[]);
      byDay.get(entry.date).push([dateLabel(entry.date),entry.room,entry.start,entry.end,entry.specialist,entry.specialty,entry.notes]);
    }
    return {title:config.gridTitle,institution:config.institution,code:config.gridCode,version:config.gridVersion,publishedDate:dateLabel(config.gridPublishedDate),date:tidy(month,7),issueLabel:tidy(format?.site,80),meta:src.length+" bloque"+(src.length===1?"":"s"),head:["Fecha","Quirófano","Inicio","Fin","Especialista","Especialidad","Observaciones"],
      sections:[{name:"",rows:[...byDay.values()].flat()}],paper:config.paper,orientation:"landscape",color:config.color,confidential:false};
  }
  function elem(tag,string,cls){
    const node=document.createElement(tag);
    if(string!==undefined)node.textContent=String(string??"");
    if(cls)node.className=cls;
    return node;
  }
  let printing=null, currentFormat=null;
  function stopPrint(){
    if(!printing)return;
    printing.report.remove();printing.pageSettings.remove();
    document.body.classList.remove("qx-program-printing");
    window.removeEventListener("afterprint",stopPrint);
    window.removeEventListener("pagehide",stopPrint);
    document.title=printing.oldTitle;
    printing=null;
  }
  function renderSupplyForm(model){
    const page=elem("section",undefined,"qx-print-page qx-supply"),header=elem("header",undefined,"qx-print-compact");
    if(/^#[0-9a-f]{6}$/i.test(model.color||""))page.style.setProperty("--form-accent",model.color);
    const brand=elem("div",undefined,"qx-supply-brand"),labels=elem("div"),metadata=elem("div",undefined,"qx-supply-meta");
    if(/^data:image\/png;base64,[A-Za-z0-9+/=]{1,350000}$/.test(model.logo||"")){
      const logo=elem("img",undefined,"qx-supply-logo");logo.src=model.logo;logo.alt="";brand.append(logo);
    }
    labels.append(elem("div",model.institution||"Servicio de cirugía","qx-supply-kicker"),elem("h1",model.title));
    brand.append(labels);
    metadata.append(elem("p","Código: "+model.code),elem("p","Versión: "+(model.version||"__________")),elem("p","Publicación: "+(model.publishedDate||"__________")));
    header.append(brand,metadata);page.append(header,elem("h2","01 · Identificación de la solicitud"));
    const data=elem("div",undefined,"qx-supply-data");
    for(const field of model.fields){
      const box=elem("div",undefined,"qx-supply-field"+(field.full?" full":field.wide?" wide":""));
      box.append(elem("span",field.label),elem("span",field.value,"qx-supply-value"));data.append(box);
    }
    page.append(data,elem("h2","02 · Detalle de los elementos requeridos"));
    const table=elem("table"),thead=elem("thead"),tr=elem("tr"),tbody=elem("tbody");
    for(const label of model.head){const th=elem("th",label);th.scope="col";tr.append(th)}
    thead.append(tr);
    for(const row of model.sections[0].rows){const line=elem("tr");for(const value of row)line.append(elem("td",value));tbody.append(line)}
    table.append(thead,tbody);page.append(table,elem("h2","Justificación / observaciones / alternativa autorizada"),elem("div",undefined,"qx-supply-observations"));
    page.append(elem("h2","03 · Respuesta y trazabilidad de Farmacia / Compras"));
    const grid=elem("div",undefined,"qx-supply-followup");
    for(const step of model.followup){
      const cell=elem("section");cell.append(elem("h3",step.name));
      if(step.options?.length){
        const choices=elem("div",undefined,"qx-supply-options");
        for(const option of step.options){const label=elem("span");label.append(elem("i"),document.createTextNode(option));choices.append(label)}
        cell.append(choices);
      }
      for(const label of step.fields)cell.append(elem("p",label));
      grid.append(cell);
    }
    page.append(grid);
    if(model.signatures?.length)page.append(signerBlock(model.signatures));
    for(const note of model.notes||[])page.append(elem("p",note,"qx-print-confidential"));
    page.append(elem("footer",model.printFooter||"Uso interno · Información confidencial · No enviar a proveedores","qx-supply-foot"));
    return page;
  }
  const signatureDateTime = new Intl.DateTimeFormat('es-CO',{
    timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',
    hour:'2-digit',minute:'2-digit',hourCycle:'h23'
  });
  function signerBlock(signatures){
    const host=elem('aside',undefined,'qx-print-signatures');
    for(const signer of signatures){
      const card=elem('section',undefined,'qx-print-signer');
      if(signer.label)card.setAttribute('aria-label',signer.label);
      if(typeof signer.png==='string'&&/^iVBORw0KGgo[A-Za-z0-9+/]+={0,2}$/.test(signer.png)&&signer.png.length<=350000){
        const img=elem('img');img.src='data:image/png;base64,'+signer.png;img.alt='Firma registrada';card.append(img);
      }
      const documentType=String(signer.documentType||signer.tipoDocumento||'').trim();
      const documentNumber=String(signer.document??'').trim();
      const documentLabel=documentNumber?(documentType||'Documento')+': '+documentNumber:'';
      let at=signer.at;
      if(typeof signer.signedAt==='string'&&/^\d{4}-\d{2}-\d{2}T.*(?:Z|[+-]\d{2}:\d{2})$/i.test(signer.signedAt)){
        const stamp=new Date(signer.signedAt);
        if(!Number.isNaN(stamp.valueOf()))at=signatureDateTime.format(stamp);
      }
      if(signer.name)card.append(elem('b',signer.name));
      for(const line of [documentLabel,signer.job,at])if(line)card.append(elem('p',line));
      if(signer.label)card.append(elem('span',signer.label,'qx-print-signer-role'));
      host.append(card);
    }
    return host;
  }
  function printDoc(model){
    stopPrint();
    const brand=globalThis.QxProgramChrome?.brand?.()||{};
    const accent=/^#[a-f0-9]{6}$/i.test(brand.accent||'')?brand.accent:model.color||'#293b55';
    const ink=/^#[a-f0-9]{6}$/i.test(brand.text||'')?brand.text:'#172338';
    const font={system:'system-ui, sans-serif',arial:'Arial, sans-serif',georgia:'Georgia, serif'}[brand.font]||'Arial, sans-serif';
    const logo=brand.logo?.base64&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(brand.logo.base64)&&brand.logo.base64.length<=350000?'data:image/png;base64,'+brand.logo.base64:'';
    model={...model,institution:brand.name||model.institution,color:accent,logo:logo||model.logo||''};
    const report=elem("main"); report.id="qx-print-report"; report.setAttribute("aria-hidden","true");
    report.style.setProperty('--print-accent',accent);report.style.setProperty('--print-ink',ink);
    report.style.setProperty('--print-tint','color-mix(in srgb, '+accent+' 12%, white)');
    report.style.fontFamily=font;report.style.color=ink;report.style.fontSize=(Number.isFinite(brand.bodySize)?Math.round(brand.bodySize*.75):10)+'pt';
    report.style.setProperty('--print-heading',(Number.isFinite(brand.headingSize)?Math.round(brand.headingSize*.85):17)+'pt');
    if(model.layout==="supply-form")report.append(renderSupplyForm(model));
    else if(model.layout==="supply-packet")for(const f of model.forms)report.append(renderSupplyForm({...f,institution:brand.name||f.institution,color:accent,logo}));
    else for(const section of (model.layout==='approved-program'?globalThis.QxApprovedFormats.programPages(model):model.sections)){

      const page=elem("section",undefined,"qx-print-page"),header=elem("header",undefined,"qx-print-compact");
      header.style.borderBottomColor=model.color;
      const branding=elem("div",undefined,"qx-print-heading-brand"),copy=elem("div",undefined,"qx-print-heading-copy");
      if(model.logo){const img=elem('img',undefined,'qx-report-logo');img.src=model.logo;img.alt='';branding.append(img)}
      if(model.institution)copy.append(elem("p",model.institution,"qx-print-institution"));
      copy.append(elem("h1",model.title));branding.append(copy);header.append(branding);
      if(model.code||model.version||model.publishedDate){
        const md=elem("div",undefined,"qx-print-metadata");
        const identifier=[model.code&&"Código: "+model.code,model.version&&"Versión: "+model.version].filter(Boolean).join(" · ");
        if(identifier)md.append(elem("p",identifier));
        if(model.publishedDate||/^FR-CE-00[1-6]$/.test(model.code||""))md.append(elem("p","Publicación: "+(model.publishedDate||"Sin fecha registrada")));
        header.append(md);
      }
      const context=[model.layout!=='approved-program'&&model.date,model.meta,model.issueLabel,model.layout==='approved-program'&&"Uso interno · G: general, R: regional, L: local"].filter(Boolean);
      if(context.length)header.append(elem("p",context.join(" · "),"qx-print-issue qx-print-context"));
      page.append(header);
      if(section.intro?.length){const details=elem("div");for(const line of section.intro)details.append(elem("p",line));page.append(details)}
      if(model.intro?.length){const details=elem("div");for(const line of model.intro)details.append(elem("p",line));page.append(details)}
      if(model.layout==='approved-program')globalThis.QxApprovedFormats.renderProgram(page,{...model,sections:section.programSections});
      else if(model.layout==='approved-roster')globalThis.QxApprovedFormats.renderRoster(page,model,section);
      else{
      if(section.name)page.append(elem("h2",section.name));
      if(section.head||model.head){
        const table=elem("table"),thead=elem("thead"),tr=elem("tr"),tbody=elem("tbody");
        for(const label of section.head||model.head){const th=elem("th",label);th.scope="col";tr.append(th)}
        thead.append(tr);
        for(const row of section.rows){
          const line=elem("tr");
          for(const value of row)line.append(elem("td",value===undefined||value===null||value===""?"—":String(value)));
          tbody.append(line);
        }
        table.append(thead,tbody);
        page.append(table);
      }else page.append(elem("p",model.emptyMessage||(model.confidential?"Sin pacientes programados.":"Sin bloques registrados.")));
      }
      if(section.actionPlan){
        const t=elem('table'),h=elem('tr'),b=elem('tr'),tHead=elem('thead'),tBody=elem('tbody');
        for(const k of ['Hallazgo / riesgo','Acción de mejora','Responsable','Fecha compromiso','Estado']){h.append(elem('th',k));b.append(elem('td',' '))}
        tHead.append(h);tBody.append(b);t.append(tHead,tBody);page.append(elem('h2','Plan de acción y seguimiento gerencial'),t);
      }
      for(const note of section.notes||[])page.append(elem("p",note,"qx-print-confidential"));
      if(model.signatures?.length)page.append(signerBlock(model.signatures));
      for(const note of model.notes||[])page.append(elem("p",note,"qx-print-confidential"));
      if(model.confidential&&model.layout!=='approved-program')page.append(elem("p","Documentación confidencial · Uso interno","qx-print-confidential"));
      report.append(page);
    }
    const pageSettings=elem("style","@page { size: "+({a1:"841mm 594mm",a3:"A3",a4:"A4"}[model.paper]||"letter")+(model.paper==="a1"?"":" "+(model.orientation==="portrait"?"portrait":"landscape"))+"; margin: 11mm; }");
    printing={report,pageSettings,oldTitle:document.title};
    document.head.append(pageSettings);document.body.append(report);
    document.body.classList.add("qx-program-printing");
    window.addEventListener("afterprint",stopPrint,{once:true});
    window.addEventListener("pagehide",stopPrint,{once:true});
    document.title=model.title||"Programación quirúrgica";
    const current=printing;
    const start=()=>{if(printing!==current)return;try{window.print()}catch(error){stopPrint();throw error}if(printing===current)setTimeout(()=>{if(printing===current)stopPrint()},180000);};
    if(report.querySelector('img'))return Promise.allSettled([...report.querySelectorAll('img')].map(img=>img.decode())).then(start);
    start();
  }
  const printSchedule=(options)=>printDoc(globalThis.QxApprovedFormats?.program(options)||buildSchedule({...options,forPrint:true}));
  const printGrid=(options)=>printDoc(buildGrid(options));

  function button(label,cls,click){
    const control=elem("button",label,cls||"btn soft sm");
    control.type="button";control.addEventListener("click",click);return control;
  }
  async function pdfFileData(file){
    if(file.size<6||file.size>2*1024*1024)throw Error("Selecciona un PDF de máximo 2 MB.");
    const bytes=new Uint8Array(await file.slice(0,5).arrayBuffer());
    if(![37,80,68,70,45].every((b,i)=>bytes[i]===b))throw Error("El archivo no tiene un encabezado PDF válido.");
    return new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result||"").split(",")[1]||"");
      reader.onerror=()=>reject(Error("No se pudo leer el PDF."));
      reader.readAsDataURL(file);
    });
  }
  function showDialog(initial,save,remote){
    if(document.getElementById("qx-print-dialog"))return;
    const config=normalizedFormat(initial),dialog=elem("dialog");
    dialog.id="qx-print-dialog";
    const heading=elem("h3","Formatos institucionales");heading.id="qx-print-dialog-title";
    dialog.setAttribute("aria-labelledby",heading.id);dialog.append(heading,elem("p",remote?"Formato institucional del programa.":"Los ajustes se guardan en este navegador."));
    const fields=elem("div",undefined,"qx-print-fields");
    function field(label,control){const wrap=elem("label",label,"qx-print-field");wrap.append(control);fields.append(wrap);return control}
    function select(items,value){const choice=elem("select");for(const [key,name] of items){const op=elem("option",name);op.value=key;choice.append(op)}choice.value=value;return choice}
    const title=field("Título",elem("input"));title.value=config.title;title.maxLength=80;
    const institution=field("Institución",elem("input"));institution.value=config.institution;institution.maxLength=100;
    const code=field("Código",elem("input"));code.value=config.code;code.maxLength=40;
    const version=field("Versión",elem("input"));version.value=config.version;version.maxLength=24;
    const pub=field("Fecha de publicación",elem("input"));pub.type="date";pub.value=config.publishedDate;
    const gridTitle=field("Título de la malla",elem("input"));gridTitle.value=config.gridTitle;gridTitle.maxLength=80;
    const gridCode=field("Código de la malla",elem("input"));gridCode.value=config.gridCode;gridCode.maxLength=40;
    const gridVersion=field("Versión de la malla",elem("input"));gridVersion.value=config.gridVersion;gridVersion.maxLength=24;
    const gridPub=field("Publicación de la malla",elem("input"));gridPub.type="date";gridPub.value=config.gridPublishedDate;
    const materialsCode=field("Código de requerimientos",elem("input"));materialsCode.value=config.materialsCode;
    const materialsVersion=field("Versión de requerimientos",elem("input"));materialsVersion.value=config.materialsVersion;
    const materialsDate=field("Publicación de solicitud FR-CE-001",elem("input"));materialsDate.type="date";materialsDate.value=config.materialsPublishedDate;
    const purchaseCode=field("Código de solicitud de compra",elem("input"));purchaseCode.value=config.purchaseCode;
    const purchaseVersion=field("Versión de solicitud de compra",elem("input"));purchaseVersion.value=config.purchaseVersion;
    const indicatorsCode=field("Código del tablero",elem("input"));indicatorsCode.value=config.indicatorsCode;
    const indicatorsVersion=field("Versión del tablero",elem("input"));indicatorsVersion.value=config.indicatorsVersion;
    const indicatorsDate=field("Publicación del formato de tablero",elem("input"));indicatorsDate.type="date";indicatorsDate.value=config.indicatorsPublishedDate;
    const paper=field("Papel",select([["letter","Carta"],["a4","A4"]],config.paper));
    const orientation=field("Orientación",select([["landscape","Horizontal"],["portrait","Vertical"]],config.orientation));
    const color=field("Color de la plantilla externa",elem("input"));color.type="color";color.value=config.color;
    dialog.append(fields);
    function checkbox(label,checked){const wrap=elem("label"),input=elem("input");input.type="checkbox";input.checked=checked;wrap.append(input,document.createTextNode(" "+label));return {wrap,input}}
    const options=elem("div",undefined,"qx-print-controls"),
      cancelOpt=checkbox("Incluir cancelados",config.includeCancelled),
      groupOpt=checkbox("Separar quirófanos por página",config.separateRooms);
    options.append(cancelOpt.wrap,groupOpt.wrap);
    const list=elem("ul",undefined,"qx-print-column-list"),order=config.order.slice(),selected=new Set(config.columns);
    dialog.append(options,elem("strong","Columnas y orden"),list);
    function render(focusKey,dir){
      list.replaceChildren();
      order.forEach((key,i)=>{
        const li=elem("li"),control=checkbox(columns[key],selected.has(key));
        control.input.addEventListener("change",()=>control.input.checked?selected.add(key):selected.delete(key));
        const move=delta=>{
          const next=i+delta;
          [order[i],order[next]]=[order[next],order[i]];render(key,delta);
        };
        const up=button("↑",null,()=>move(-1)),down=button("↓",null,()=>move(1));
        up.setAttribute("aria-label","Subir "+columns[key]);down.setAttribute("aria-label","Bajar "+columns[key]);
        up.disabled=i===0;down.disabled=i===order.length-1;
        li.append(control.wrap,up,down);list.append(li);
        if(focusKey===key){const target=dir<0?up:down;if(target.disabled)control.input.focus();else target.focus()}
      });
    }
    render();
    const mapMargins={
      top:["Margen superior (mm)",38,145],left:["Margen izquierdo (mm)",10,45],
      right:["Margen derecho (mm)",10,45],bottom:["Margen inferior (mm)",12,65]
    };
    function templateEditor(key,label){
      const oldTemplate=initial?.[key]?.base64?initial[key]:null;
      const box=elem("fieldset");box.append(elem("legend",label));
      const tplName=elem("p",oldTemplate?"Actual: "+oldTemplate.name:"No hay plantilla cargada.");
      const fileLabel=elem("label","Subir PDF (máximo 2 MB)","qx-print-field"),file=elem("input");
      file.type="file";file.accept=".pdf,application/pdf";fileLabel.append(file);
      const remove=checkbox("Quitar plantilla actual",false);remove.wrap.hidden=!oldTemplate;
      file.addEventListener("change",()=>{if(file.files?.length)remove.input.checked=false;});
      remove.input.addEventListener("change",()=>{if(remove.input.checked)file.value="";});
      const margins=elem("div",undefined,"qx-print-fields"),pads={};
      for(const [m,[title,standard,max]] of Object.entries(mapMargins)){
        const wrap=elem("label",title,"qx-print-field"),num=elem("input");
        num.type="number";num.min=0;num.max=max;num.step=1;num.value=oldTemplate?.[m]??standard;
        wrap.append(num);margins.append(wrap);pads[m]=num;
      }
      box.append(tplName,fileLabel,remove.wrap,margins);dialog.append(box);
      return async()=>{
        let tpl=remove.input.checked?null:oldTemplate;
        const upload=file.files?.[0];if(upload)tpl={base64:await pdfFileData(upload),name:upload.name};
        return tpl?{...tpl,...Object.fromEntries(Object.entries(pads).map(([m,input])=>{
          const [,standard,max]=mapMargins[m],val=input.value===""?standard:Number(input.value);
          return [m,Number.isFinite(val)?Math.max(0,Math.min(val,max)):standard];
        }))}:null;
      };
    }
    if(remote)dialog.append(elem("p","Los formatos aprobados usan la marca de Identidad. Para una plantilla externa, sube un PDF en blanco de una página y sin datos de pacientes."));
    const readDaily=remote?templateEditor("template","Plantilla PDF · Programa diario"):null;
    const readGrid=remote?templateEditor("gridTemplate","Plantilla PDF · Malla de especialistas"):null;
    const readPurchase=remote?templateEditor("purchaseTemplate","Plantilla PDF · Solicitud de compra"):null;
    const message=elem("p",undefined,"qx-print-output-note");message.setAttribute("role","status");
    const actions=elem("div",undefined,"qx-print-actions");
    function close(){if(dialog.open)dialog.close();dialog.remove()}
    const cancelButton=button("Cancelar",null,close);
    const saveButton=button("Guardar formato","btn",async()=>{
      if(!selected.size){message.textContent="Selecciona por lo menos una columna.";return}
      saveButton.disabled=true;cancelButton.disabled=true;message.textContent="Guardando el formato…";
      try{
        const payload=normalizedFormat({title:title.value,institution:institution.value,code:code.value,version:version.value,publishedDate:pub.value,
          gridTitle:gridTitle.value,gridCode:gridCode.value,gridVersion:gridVersion.value,gridPublishedDate:gridPub.value,
          materialsCode:materialsCode.value,materialsVersion:materialsVersion.value,materialsPublishedDate:materialsDate.value,purchaseCode:purchaseCode.value,purchaseVersion:purchaseVersion.value,indicatorsCode:indicatorsCode.value,indicatorsVersion:indicatorsVersion.value,indicatorsPublishedDate:indicatorsDate.value,orientation:orientation.value,paper:paper.value,color:color.value,columns:order.filter(key=>selected.has(key)),order,includeCancelled:cancelOpt.input.checked,separateRooms:groupOpt.input.checked});
        if(remote){payload.template=await readDaily();payload.gridTemplate=await readGrid();payload.purchaseTemplate=await readPurchase();}
        await save(payload);
        close();
      }catch(error){message.textContent=error?.message||"No se pudo guardar el formato.";}
      finally{saveButton.disabled=false;cancelButton.disabled=false;}
    });
    actions.append(cancelButton,saveButton);
    dialog.append(message,actions);
    dialog.addEventListener("close",()=>dialog.remove(),{once:true});
    dialog.addEventListener("click",event=>{if(event.target===dialog){const b=dialog.getBoundingClientRect();if(event.clientX<b.left||event.clientX>b.right||event.clientY<b.top||event.clientY>b.bottom)close()}});
    document.body.append(dialog);dialog.showModal();
  }
  function mount({container="programmingPrintControls",getRows=()=>[],getDate=()=>"",getRooms=()=>[],canPrint=()=>true,getFormat,printTemplate,onPrint,notify,getSession=()=>null}={}){
    const host=typeof container==="string"?document.getElementById(container):container;
    if(!host)return {refresh:()=>{}};
    if(typeof getFormat==="function")currentFormat=getFormat;
    host.replaceChildren();host.classList.add("qx-print-controls");
    const room=elem("select");room.setAttribute("aria-label","Quirófano a imprimir");
    const msg=elem("span",undefined,"qx-print-output-note");msg.setAttribute("role","status");
    const info=(message)=>{msg.textContent=message;notify?.(message)};
    async function run(selected,withTemplate=false){
      try{
        if(!canPrint())return;
        const date=getDate(),session=getSession();
        if(!date){info("Selecciona la fecha del programa.");return}
        const data=getRows();
        if(!Array.isArray(data)){info("Espera a que cargue el programa del día.");return}
        msg.textContent="";
        const format=getFormat?.()||readFormat(), options={rows:data,date,room:selected,rooms:getRooms(),format};
        if(withTemplate&&printTemplate&&format.template){
          msg.textContent="Preparando PDF…";
          await printTemplate(buildSchedule({...options,forPrint:true}),format,{isCurrent:()=>canPrint()&&getDate()===date&&getSession()===session});
          msg.textContent="";
        }else printSchedule(options);
        Promise.resolve(onPrint?.({mode:"schedule",ref:date})).catch(()=>{});
      }catch(error){info(error?.message||"No fue posible abrir la impresión.");}
    }
    const all=button("Imprimir todos",null,()=>run(""));
    const one=button("Imprimir quirófano",null,()=>{if(room.value)run(room.value);else info("Selecciona el quirófano.")});
    const template=button("PDF sobre plantilla externa",null,()=>run(room.value,true));
    function refresh(){
      const data=getRows();
      const current=room.value,rooms=[...new Set([...(getRooms()||[]),...(Array.isArray(data)?data:[]).filter(p=>String(p.fecha??"")===getDate()).map(p=>p.qno)].map(qnoKey).filter(Boolean))];
      room.replaceChildren();
      const first=elem("option","Selecciona quirófano");first.value="";room.append(first);
      for(const name of rooms){const option=elem("option",name);option.value=name;room.append(option)}
      room.value=rooms.includes(current)?current:"";
      host.hidden=!canPrint();
      template.hidden=!printTemplate||!getFormat?.()?.template;
      if(host.hidden)stopPrint();
      one.disabled=!rooms.length;room.disabled=!rooms.length;
    }
    host.append(all,room,one,template,msg);
    refresh();
    return {refresh,clear:stopPrint};
  }
  if(typeof document!=="undefined")document.head.append(elem("style",css));
  const exports={mount,editFormat:(format,save)=>showDialog(format,save,true),buildSchedule,buildGrid,printSchedule,printGrid,printReport:printDoc,clear:stopPrint};
  globalThis.QxProgramPrint=exports;
  if(typeof module!=="undefined")module.exports=exports;
})();
