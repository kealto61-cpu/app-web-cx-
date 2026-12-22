(()=>{
 'use strict';
 function mount(){
  const sub=document.getElementById('configSubnav'),section=document.getElementById('view-configuracion');
  if(!sub||!section)return;
  const button=document.createElement('button');button.type='button';button.textContent='Cargar simulacro';button.hidden=true;sub.append(button);
  const dlg=document.createElement('dialog');dlg.id='qxDemoSeed';dlg.setAttribute('aria-labelledby','qxDemoSeedTitle');
  dlg.style.maxWidth='min(90vw, 700px)';
  dlg.innerHTML='<h3 id="qxDemoSeedTitle">Simulacro de quirófanos</h3><p id="qxDemoStatus" role="status"></p><pre id="qxDemoAccess" style="white-space:pre-wrap"></pre><div class="modal-actions"><button class="btn soft" type="button" data-qx-demo-close>Cerrar</button><button class="btn soft" type="button" data-qx-demo-docs hidden>Completar documentos ficticios</button><button class="btn" type="button" data-qx-demo-start>Cargar datos ficticios</button></div>';
  document.body.append(dlg);
  const start=dlg.querySelector('[data-qx-demo-start]'),repair=dlg.querySelector('[data-qx-demo-docs]'),close=dlg.querySelector('[data-qx-demo-close]'),status=document.getElementById('qxDemoStatus'),access=document.getElementById('qxDemoAccess');
  let simulation=false;
  fetch('/health',{cache:'no-store'}).then(r=>r.ok?r.json():null).then(x=>{simulation=x?.dataMode==='SIMULATED'&&x?.schema==='qx_simulation';button.hidden=!(simulation&&isSuperAdmin());}).catch(()=>{});
  new MutationObserver(()=>{button.hidden=!(simulation&&isSuperAdmin());if(button.hidden&&dlg.open&&!close.disabled)dlg.close();}).observe(section,{attributes:true,attributeFilter:['class']});
  async function verify({write=false}={}){
   if(!dlg.open||!simulation||!isSuperAdmin())return;
   status.textContent=write?'Completando documentos…':'Verificando el simulacro…';start.disabled=repair.disabled=true;
   if(write)close.disabled=true;
   try{
    const res=await fetch('/api/simulation/synthetic-documents',{method:write?'POST':'GET',credentials:'same-origin',cache:'no-store'});
    const x=await res.json();if(!res.ok)throw Error(x.error);
    if(!dlg.open)return;
    start.hidden=x.exists;repair.hidden=!x.exists||(!x.invalid&&!x.updated);
    if(!x.exists){status.textContent='Aún no hay un simulacro cargado.';start.disabled=false;return;}
    status.textContent=(x.day?'Sede principal · '+x.day+': '+x.agenda+' en agenda, '+x.published+' publicados, '+x.attachments+' con adjuntos. ':'No hay fecha de agenda confirmada. ')+x.verified+' perfiles con documento ficticio.'+(write&&x.updated?' Se completaron '+x.updated+'.':'');
    repair.hidden=x.invalid===0;repair.disabled=x.invalid===0;
   }catch(e){if(dlg.open)status.textContent=e.message||'No se pudo verificar el simulacro.';}
   finally{close.disabled=false;}
  }
  button.onclick=()=>{if(simulation&&isSuperAdmin()&&!dlg.open){status.textContent='';access.textContent='';start.hidden=false;repair.hidden=true;dlg.showModal();verify();}};
  repair.onclick=()=>verify({write:true});
  close.onclick=()=>dlg.close();dlg.onclose=()=>{access.textContent='';};
  dlg.oncancel=e=>{if(close.disabled)e.preventDefault();};
  start.onclick=async()=>{
   if(!simulation||!isSuperAdmin()||start.disabled)return;
   start.disabled=true;close.disabled=true;access.textContent='';status.textContent='Cargando el simulacro…';
   try{
    const res=await fetch('/api/simulation/seed-multi-room',{method:'POST',credentials:'same-origin',cache:'no-store',headers:{'Content-Type':'application/json'},body:'{}'});
    const r=await res.json();
    if(r.access?.length)access.textContent='Usuarios ficticios · copia sus contraseñas antes de cerrar\n\n'+r.access.map(x=>x.role+'\n'+x.user+'  /  '+x.pin).join('\n\n');
    if(!res.ok){status.textContent=r.error||'No se completó la carga.';return;}
    const x=r.summary;
    status.textContent='Agenda: '+x.published+' · '+x.rooms.join(', ')+' · '+x.patients+' pacientes. Cupos pendientes: '+x.pendingDates.join(' y ')+' ('+x.pending+'). Cancelación pendiente: '+x.cancel+'. Solicitudes en Farmacia, Central y Compras.';
   }catch{status.textContent='No se pudo confirmar la carga. Revisa Programación antes de volver a intentar.';}
   finally{close.disabled=false;}
  };
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
