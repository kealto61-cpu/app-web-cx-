/* Surgical-order review runs locally; selecting an order never uploads it. */
(function (root) {
  'use strict';
  const keys = {
    paciente: ['fPaciente', 'Paciente'], documento: ['fDoc', 'Documento'],
    telefono: ['fTel', 'Teléfono'], edad: ['fEdad', 'Edad'], sexo: ['fSexo', 'Sexo'],
    procedimiento: ['fProc', 'Procedimiento'], cups: ['fCups', 'CUPS'],
    especialidad: ['fEsp', 'Especialidad'], ordenante: ['fOrdenante', 'Médico ordenante'],
    tiempoQx: ['fTiempo', 'Duración estimada (min)'], tipoAtencion: ['fTipo', 'Tipo de atención'],
    cama: ['fCama', 'Cama'], fecha: ['fFecha', 'Fecha quirúrgica'], hora: ['fHora', 'Hora quirúrgica'],
    qno: ['fQno', 'Quirófano'], fechaCitaPop: ['fFechaCitaPop', 'Fecha cita POP'],
    horaCitaPop: ['fHoraCitaPop', 'Hora cita POP'], observaciones: ['fObs', 'Observaciones']
  };
  const labels = {
    paciente: ['nombre del paciente','nombre paciente','nombres y apellidos','apellidos y nombres','nombre completo','paciente'],
    documento: ['numero de documento','numero documento','documento de identidad','identificacion del paciente','documento del paciente','documento','identificacion','cedula'],
    telefono: ['telefono','telefono del paciente','celular','numero de contacto'],
    edad:['edad'], sexo:['sexo','genero'],
    procedimiento: ['procedimientos quirurgicos','procedimiento quirurgico','procedimiento solicitado','cirugia propuesta','procedimientos','procedimiento'],
    cups:['codigo cups','cod cups','cups'],
    especialidad:['especialidad quirurgica','especialidad'],
    ordenante:['medico que ordena','medico ordenante','medico solicitante','profesional solicitante','profesional ordenante','ordenante','prescriptor'],
    tiempoQx:['tiempo quirurgico estimado','tiempo quirurgico','duracion estimada','duracion'],
    tipoAtencion:['tipo de atencion','tipo de cirugia','tipo cirugia','modalidad'],
    cama:['cama'], fecha:['fecha de cirugia','fecha cirugia','fecha quirurgica','fecha asignada','fecha programada','fecha qx'],
    hora:['hora de cirugia','hora cirugia','hora quirurgica','hora asignada','hora programada','hora qx'],
    qno:['sala de cirugia','quirofano','qno','sala'],
    fechaCitaPop:['fecha de cita pop','fecha cita pop','fecha cita postoperatoria'],
    horaCitaPop:['hora de cita pop','hora cita pop','hora cita postoperatoria'],
    observaciones:['observaciones','observacion']
  };
  const stop = ['fecha de nacimiento','fecha nacimiento','fecha de solicitud','fecha solicitud','fecha de la orden','fecha de orden','fecha orden','fecha de emision','fecha emision','hora de la orden','hora de orden','hora orden','hora','tipo documento','tipo de documento','nombre','historia clinica','numero de historia clinica','n hc','hc','medico especialista','cirujano tratante','cirujano','especialista','anestesiologo','registro medico','diagnostico','dx','direccion','eps','entidad','prioridad','anestesia','hora final','material','equipos','autorizacion','NIT','IPS'];
  const normalize = x => String(x??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[^a-z0-9]+/g,' ').trim();
  const distinct = v => [...new Map(v.filter(Boolean).map(x=>[normalize(x),x])).values()];
  const alternatives = [...Object.values(labels).flat(),...stop].map(x=>x.toLowerCase()).sort((a,b)=>b.length-a.length).join('|');
  const entryRx = new RegExp('(?:^|[ \\t|])(' + alternatives + ')[ \\t]*[:#–-][ \\t]*','gi');
  const bareRx = new RegExp('^('+alternatives+')[ \\t]*$','i');
  function labelled(text) {
    const result = new Map(), lines = String(text||'').replace(/\r\n?/g,'\n').replace(/\u00a0/g,' ').split(/\n/);
    let pending = '';
    const add = (key,val) => {if (key && val) result.set(key,[...(result.get(key)||[]),val.trim()]);};
    for(const original of lines) {
      const line=original.trim(); if(!line)continue;
      const ascii=line.replace(/[À-ÖØ-öø-ÿ]/g,c=>c.normalize('NFD')[0]);
      const matches=[...ascii.matchAll(entryRx)];
      if(matches.length){
        pending='';
        for(let i=0;i<matches.length;i++){
          const m=matches[i], v=line.slice(m.index+m[0].length,matches[i+1]?.index??line.length).trim();
          const key=normalize(m[1]); if(v)add(key,v); else if(i===matches.length-1)pending=key;
        }
      }else {
        const bare=ascii.match(bareRx);
        if(bare)pending=normalize(bare[1]);
        else if(pending){add(pending,line);pending='';}
      }
    }
    return new Map(Object.entries(labels).map(([key,names])=>[key,names.flatMap(n=>result.get(n)||[])]));
  }
  function patientDocument(raw) {
    const s=String(raw??'').trim().replace(/^(?:CC|TI|CE|PA|RC|PEP|PPT|NUIP|PASAPORTE)(?:\s*[:.]\s*|\s+)/i,'');
    if(/^(?:\d[.\s-]*){4,16}$/.test(s))return s.replace(/\D/g,'');
    if(/^[A-Z0-9-]{5,22}$/i.test(s)&&/\d/.test(s))return s.toUpperCase();
    return '';
  }
  function validatedValue(key,raw,formatDate,formatTime) {
    let s=String(raw??'').trim(); if(!s||s.length>900||/^(?:-|n\/a|no aplica|sin dato)$/i.test(s)) return '';
    if(key==='documento')return patientDocument(s);
    if(key==='fecha'||key==='fechaCitaPop')return formatDate(s);
    if(key==='hora'||key==='horaCitaPop')return formatTime(s);
    if(key==='paciente'||key==='ordenante')return s.length<=120&&!/\d/.test(s)&&s.split(/\s+/).length>=2?s:'';
    if(key==='sexo')return /^f(?:emenin[oa])?$/i.test(s)?'F':/^m(?:asculin[oa])?$/i.test(s)?'M':'';
    if(key==='edad'){const m=s.match(/^(\d{1,3})(?:\s*a(?:ñ|n)os?)?$/i);return m&&+m[1]<=125?m[1]:'';}
    if(key==='tiempoQx'){
      const m=s.match(/^(\d{1,2}):([0-5]\d)$/),n=m?+m[1]*60 + +m[2]:Number(s.match(/^(\d{1,3})(?:\s*(?:min|minutos)\.?)?$/i)?.[1]);
      return Number.isInteger(n)&&n>0&&n<=900?String(n):'';
    }
    if(key==='qno'){const m=s.match(/^(?:QNO\s*|QUIR[ÓO]FANO\s*|SALA\s*)?(\d{1,2})$/i);return m?'QNO '+Number(m[1]):s.slice(0,80);}
    if(key==='telefono'){s=s.replace(/[^+\d]/g,'');return /^\+?\d{7,14}$/.test(s)?s:'';}
    if(key==='cups')return [...new Set(s.match(/\b\d{5,8}\b/g)||[])].join(' / ');
    if(key==='tipoAtencion'){const t=normalize(s);return /^ambulator/.test(t)?'AMBULATORIO':/^hospital|^intern/.test(t)?'HOSPITALIZADO':'';}
    return s.slice(0,key==='procedimiento'||key==='observaciones'?650:120);
  }
  function review(text, fallback, formatDate, formatTime) {
    const extracted=labelled(text);
    const valid=(key,v)=>validatedValue(key,v,formatDate,formatTime);
    const warnings=[], row={};
    for(const key of Object.keys(keys)){
      let values=distinct((extracted.get(key)||[]).map(v=>valid(key,v)));
      if(key==='cups'&&values.length>1)values=[[...new Set(values.flatMap(v=>v.split(' / ')))].join(' / ')];
      if(key==='procedimiento'&&values.length>1)values=[values.join(' · ')];
      // Never infer scheduling from an order date, identity from a history number,
      // or assign the prescriber as surgeon. Structured tables are not accepted here.
      if(!values.length && ['procedimiento','cups'].includes(key)) {
        const v=valid(key,fallback?.[key]); if(v)values=[v];
      }
      if(values.length===1)row[key]=values[0];
      if(values.length>1)warnings.push('Más de un valor para '+keys[key][1].toLowerCase()+'. Complétalo manualmente.');
    }
    const identities=distinct((extracted.get('documento')||[]).map(patientDocument));
    const names=distinct((extracted.get('paciente')||[]).map(v=>valid('paciente',v)));
    return {row,warnings,multiple:identities.length>1||names.length>1};
  }
  function clear(host) {host?.replaceChildren();}
  async function show(file, options) {
    const {modal,status,ready,readText,parse,formatDate,formatTime}=options;
    const existing=modal.querySelector('[data-order-review]'); if(existing)existing.remove();
    const host=document.createElement('div');host.dataset.orderReview='1';
    host.style.marginTop='8px';status.after(host);
    const current=()=>ready()&&host.isConnected&&modal.querySelector('[data-order-review]')===host;
    const cleanup=new MutationObserver(()=>{if(!current()){cleanup.disconnect();host.remove();}});
    cleanup.observe(modal,{attributes:true,attributeFilter:['class'],childList:true,subtree:true});
    const err=message=>{if(current())status.textContent=message;};
    if(file.size>12*1024*1024){err('El lector admite órdenes de hasta 12 MB. Adjunta una versión más liviana.');return;}
    status.textContent='Leyendo orden. Revisa los datos antes de aplicarlos.';
    try{
      const text=await readText(file);
      if(!current())return;
      if(!String(text).trim())throw Error('No se encontró texto legible.');
      if(/\[\[QX_TABLA_FILA\]\]/.test(text)){err('Selecciona una orden quirúrgica individual, no una tabla de programación.');return;}
      const groups=parse(text,file.name), report=review(text,groups.length===1?groups[0]:null,formatDate,formatTime);
      const docs=new Set(groups.map(g=>patientDocument(g.documento)).filter(Boolean));
      const names=new Set(groups.map(g=>normalize(g.paciente)).filter(Boolean));
      if(report.multiple||docs.size>1||names.size>1){err('El archivo parece contener más de un paciente. Selecciona una orden individual.');return;}
      const r=report.row;
      const docInput=modal.querySelector('#fDoc'),nameInput=modal.querySelector('#fPaciente');
      const mismatched=()=>Boolean(
        (docInput.value.trim() && r.documento && patientDocument(docInput.value)!==patientDocument(r.documento)) ||
        ((!docInput.value.trim()||!r.documento) && nameInput.value.trim()&&r.paciente&&normalize(nameInput.value)!==normalize(r.paciente))
      );
      if(mismatched()){err('La identidad de la orden no coincide con el formulario. No se aplicó ningún dato.');return;}
      const fields=Object.entries(r).flatMap(([key,value])=>{
        if(['ordenante','fecha','hora','qno'].includes(key))return [];
        const [id,label]=keys[key],target=modal.querySelector('#'+id);
        if(!target || (target.tagName==='SELECT' && !Array.from(target.options).some(o=>o.value===value)))return [];
        return [{value,target,label,original:target.value}];
      });
      const missing=['paciente','documento','procedimiento'].filter(key=>!r[key]).map(key=>keys[key][1]);
      if(!fields.length){err('No se detectaron campos verificables. Completa el formulario manualmente.');return;}
      err('Orden leída. Selecciona los datos que quieres aplicar.');
      const summary=document.createElement('p');summary.role='status';
      summary.textContent=[missing.length?'Sin dato confirmado: '+missing.join(', ')+'.':'',...report.warnings].filter(Boolean).join(' ');
      host.append(summary);
      fields.forEach(field=>{
        const item=document.createElement('label');item.style.display='block';item.style.overflowWrap='anywhere';
        const input=document.createElement('input');input.type='checkbox'; input.style.cssText='width:auto;min-height:0;height:auto;vertical-align:middle;';
        input.checked=!field.original||normalize(field.original)===normalize(field.value);
        item.append(input,document.createTextNode(' '+field.label+': '+field.value+(field.original&&normalize(field.original)!==normalize(field.value)?' (reemplazar «'+field.original+'»)':'')));
        field.checkbox=input;host.append(item);
      });
      const apply=document.createElement('button');apply.type='button';apply.className='btn soft sm';apply.textContent='Aplicar campos seleccionados';
      apply.addEventListener('click',()=>{
        if(!current()||modal._lockedControls)return;
        if(mismatched()){err('La identidad cambió. Vuelve a leer la orden antes de aplicar datos.');clear(host);return;}
        const selected=fields.filter(f=>f.checkbox.checked);
        if(!selected.length){err('Selecciona al menos un campo.');return;}
        if(selected.some(f=>f.target.value!==f.original)){err('El formulario cambió. Vuelve a leer la orden antes de aplicar datos.');clear(host);return;}
        selected.forEach(f=>{f.target.value=f.value;f.target.dispatchEvent(new Event('input',{bubbles:true}));});
        err('Campos aplicados. Verifica la orden y guarda el paciente por separado.');clear(host);
      });
      const discard=document.createElement('button');discard.type='button';discard.className='btn soft sm';discard.textContent='Descartar lectura';
      discard.addEventListener('click',()=>{err('Lectura descartada. El formulario no cambió.');clear(host);});
      host.append(apply,document.createTextNode(' '),discard);
    }catch(e){err('No fue posible leer la orden: '+(e?.message||'revisa el archivo')+'. Puedes completar el formulario manualmente.');}
  }
  root.CxOrderReader={show,review,patientDocument};
})(globalThis);
