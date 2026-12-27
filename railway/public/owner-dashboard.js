(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const esc=x=>String(x??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const paths={
  home:'M3 21h18M5 21V3h14v18M12 6v6M9 9h6M10 21v-5h4v5',
  sites:'M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0M15 10a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  users:'M13 8a4 4 0 1 1-8 0 4 4 0 0 1 8 0M2 21v-2a5 5 0 0 1 5-5h4a5 5 0 0 1 5 5v2M16 4a4 4 0 0 1 0 8M18 15q4 1 4 6',
  profiles:'M12 2l9 4v5q0 7-9 11-9-4-9-11V6zM8 12l3 3 5-6',
  license:'M3 5h18v14H3zM3 10h18M7 15h4',
  audit:'M3 11a9 9 0 1 1 2 7M3 5v6h6M12 7v5l4 2',
  infra:'M3 3h18v7H3zM3 14h18v7H3zM7 6.5h1M7 17.5h1M13 6.5h4M13 17.5h4',
  support:'M3 15v-4a9 9 0 1 1 18 0v6q0 4-5 4h-4M3 11h4v7H5q-2 0-2-2zM21 11h-4v7h4',
  go:'M4 12h16M14 6l6 6-6 6',refresh:'M20 11a8 8 0 1 0-2 7M20 4v7h-7',
  save:'M4 3h12l5 5v13H3V3zM8 3v6h8V3M8 21v-8h8v8',
  edit:'M4 16L17 3l4 4L8 20l-5 1zM14 6l4 4'
 };
 const icon=k=>'<svg viewBox="0 0 24 24" aria-hidden="true"><path d="'+paths[k]+'"/></svg>';
 const tabs={home:'Institución',sites:'Sedes',users:'Usuarios',profiles:'Perfiles y permisos',license:'Licencia',audit:'Auditoría',infra:'Infraestructura',support:'Soporte'};
 const states={ABIERTO:'Abierto',EN_GESTION:'En gestión',GESTIONADO:'Gestionado'};
 const teams={SISTEMAS:'Sistemas',MANTENIMIENTO:'Mantenimiento',BIOMEDICOS:'Biomédicos'};
 const endpoint='/api/admin/owner/';
 const button=(key,label,symbol='go')=>'<button type="button" data-act="'+key+'">'+icon(symbol)+esc(label)+'</button>';
 const heading=(title,note,actions='')=>'<div class="od-heading"><div><h2>'+esc(title)+'</h2><p>'+esc(note)+'</p></div>'+actions+'</div>';
 const date=value=>value?value.split('-').reverse().join('/'):'Sin vencimiento';
 const timestamp=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',dateStyle:'short',timeStyle:'short',hourCycle:'h23'});
 const metric=(key,title,value,note)=>'<button type="button" data-tab="'+key+'" class="od-stat"><span>'+icon(key)+esc(title)+'</span><strong>'+esc(value)+'</strong><small>'+esc(note)+'</small></button>';
 const options=items=>items.map(([id,name])=>'<option value="'+esc(id)+'">'+esc(name)+'</option>').join('');
 let live=null;
 function leave(){
  if(!live)return;
  live.controller.abort();live=null;
  $('view-owner').replaceChildren();
 }
 async function enter(h){
  leave();
  const root=$('view-owner'),controller=new AbortController(),ctx={controller};
  live=ctx;
  let tab='home',data,serial=0,page=0;
  const current=n=>live===ctx&&n===serial;
  const read=(path,opt={})=>h.api(path,{...opt,signal:controller.signal});
  const site=()=>data.branches.find(x=>x.id===h.siteId())||data.branches[0];
  const panel=()=>$('odPanel');
  function fail(target,error){
   if(error.status===401){h.expired();return}
   target.innerHTML='<p role="alert">'+esc(error.message)+'</p>'+button('reload','Volver a intentar','refresh');
   if(target===root)target.innerHTML+=button('operate','Ingresar a la institución');
  }
  async function load(message=''){
   const n=++serial;
   root.innerHTML='<p role="status">Consultando la instalación…</p>';
   try{
    const next=await read(endpoint+'summary');
    if(!current(n))return;
    data=next;
    root.innerHTML='<div class="od-hero"><div><small>QX360 &nbsp; / &nbsp; Superadministración</small><h1>'+esc(data.name)+'</h1><span>'+esc(site().name)+' · '+(data.mode==='SIMULATED'?'Simulación':'Producción')+'</span></div><div class="od-actions"><button type="button" class="od-refresh" data-act="reload" title="Actualizar" aria-label="Actualizar">'+icon('refresh')+'</button>'+button('operate','Ingresar a la institución')+'</div></div>'+
      '<nav class="od-nav" aria-label="Administración institucional">'+Object.entries(tabs).map(([k,name])=>'<button type="button" data-tab="'+k+'">'+icon(k)+name+'</button>').join('')+'</nav><div id="odPanel"></div>';
    render(message);
   }catch(e){if(current(n))fail(root,e)}
  }
  function render(message=''){
   ++serial;page=0;
   root.querySelectorAll('.od-nav button').forEach(b=>b.dataset.tab===tab?b.setAttribute('aria-current','page'):b.removeAttribute('aria-current'));
   const p=panel(),s=site(),c=data.counts,l=data.license;
   if(tab==='home'){
    const total=k=>data.branches.reduce((sum,b)=>sum+Number(b[k]),0);
    p.innerHTML=heading('Resumen de la clínica','Todas las sedes · '+date(data.today),button('identity','Identidad institucional','edit'))+
     '<div class="od-stats">'+metric('sites','Sedes',data.branches.length,'Sedes y quirófanos')+metric('users','Usuarios activos',c.users,c.admins+' con perfil de superadministración')+
     metric('profiles','Perfiles activos',c.profiles,'Permisos por función')+metric('support','Solicitudes abiertas',total('pending'),total('working')+' en gestión')+'</div>'+
     '<div class="od-pair"><article><small>Sede seleccionada</small><h3>'+esc(s.name)+'</h3><p>'+esc([s.address,s.phone].filter(Boolean).join(' · ')||'Sin datos de contacto registrados')+'</p>'+button('operacion','Configurar quirófanos','sites')+'</article>'+
     '<article><small>Licencia institucional</small><h3>'+esc(data.licenseState)+'</h3><p>'+esc(l?l.modules.length+' módulos · '+(l.end?'Hasta el '+date(l.end):'Sin vencimiento'):'Registra las fechas y los módulos contratados.')+'</p>'+button('license','Gestionar licencia','license')+'</article></div>';
   }else if(tab==='sites'){
    p.innerHTML=heading('Sedes y quirófanos','El selector superior define la sede que vas a configurar.',button('sites','Gestionar sedes','edit'))+
     '<div class="od-pair">'+data.branches.map(b=>'<article><small>'+(s.id===b.id?'Sede seleccionada':'Sede')+'</small><h3>'+esc(b.name)+'</h3><p>'+esc([b.address,b.phone].filter(Boolean).join(' · ')||'Sin datos de contacto registrados')+'</p>'+
     (s.id===b.id?'<p id="odRooms" role="status">Consultando quirófanos…</p>'+button('operacion','Configurar quirófanos','edit'):'<button type="button" data-branch="'+esc(b.id)+'">'+icon('sites')+'Seleccionar sede</button>')+'</article>').join('')+'</div>';
    const n=serial;
    read('/api/sites/rooms?id='+encodeURIComponent(s.id)).then(r=>{if(current(n))$('odRooms').textContent='Quirófanos · '+(r.qnos.join(', ')||'Sin configurar')}).catch(e=>{if(current(n))fail($('odRooms'),e)});
   }else if(tab==='users'||tab==='profiles'||tab==='infra'){
    const cards={
     users:[['Usuarios activos',c.users,'Revisa cuentas, perfiles asignados y sedes autorizadas.','usuarios','Administrar usuarios'],['Superadministradores',c.admins,'Cuentas activas con acceso a toda la instalación.','acceso','Seguridad y recuperación']],
     profiles:[['Perfiles activos',c.profiles,'Define qué puede consultar o modificar cada perfil.','roles','Editar permisos'],['Asignación','Usuarios y sedes','Asigna el perfil y delimita las sedes de cada usuario.','usuarios','Asignar perfiles']],
     infra:[['Base de datos','PostgreSQL','Consulta completada para esta instalación. El estado de los respaldos se verifica en Railway.','acceso','Acceso y respaldos'],['Correo','Recuperación de cuentas','Consulta la configuración del remitente de recuperación.','acceso','Revisar remitente']]
    };
    p.innerHTML=heading(tabs[tab],'Configuración institucional')+'<div class="od-pair">'+cards[tab].map(([k,v,note,act,label])=>'<article><small>'+k+'</small><h3>'+esc(v)+'</h3><p>'+note+'</p>'+button(act,label)+'</article>').join('')+'</div>';
   }else if(tab==='license'){
    p.innerHTML=heading('Licencia institucional · '+data.licenseState,'El registro aplica a toda la clínica. El vencimiento no suspende la operación.')+
     '<form id="odLicense"><div class="od-filters"><label>Inicio<input type="date" required name="start" value="'+esc(l?.start||data.today)+'"></label><label>Vencimiento (opcional)<input type="date" name="end" value="'+esc(l?.end)+'"></label></div>'+
     '<fieldset><legend>Módulos contratados</legend>'+data.modules.map(m=>'<label><input type="checkbox" name="modules" value="'+esc(m)+'" '+(l?.modules.includes(m)?'checked':'')+'>'+esc(m)+'</label>').join('')+'</fieldset>'+
     '<div class="od-actions"><button type="submit" title="Guardar licencia" aria-label="Guardar licencia">'+icon('save')+'</button><span id="odMessage" role="status">'+esc(message)+'</span></div></form>';
    $('odLicense').onsubmit=save;
   }else{
    const audit=tab==='audit';
    p.innerHTML=heading(audit?'Auditoría':'Solicitudes técnicas',audit?'Movimientos e inicios de sesión · Hora de Colombia':'Sistemas, Mantenimiento y Biomédicos · Hora de Colombia',audit?'':button('soporte-tecnico','Configurar catálogo','edit'))+
     '<div class="od-filters"><label>Sede<select id="odBranch"><option value="">Todas las sedes</option>'+(audit?'<option value="institution">Institucional</option>':'')+options(data.branches.map(b=>[b.id,b.name]))+'</select></label>'+
     '<label>'+(audit?'Actividad':'Estado')+'<select id="odFilter">'+(audit?options([['','Todos los movimientos'],['1','Inicios de sesión']]):options([['','Todos los estados'],...Object.entries(states)]))+'</select></label></div><div id="odLog" aria-live="polite"></div>';
    $('odFilter').onchange=$('odBranch').onchange=()=>{
     if(audit){
      const login=$('odFilter').value==='1';
      if(login)$('odBranch').value='institution';
      $('odBranch').disabled=login;
     }
     page=0;records();
    };
    records();
   }
  }
  async function records(){
   const n=++serial,target=$('odLog'),audit=tab==='audit',filter=$('odFilter').value;
   const params=new URLSearchParams({page:String(page),branch:$('odBranch').value,[audit?'logins':'status']:filter});
   target.textContent='Consultando registros…';
   try{
    const result=await read(endpoint+tab+'?'+params);
    if(!current(n))return;
    const keys=audit?['Fecha y hora','Sede','Usuario','Módulo','Acción','Resultado']:['Fecha y hora','Sede','Folio','Área','Estado'];
    const rows=result.rows.map(r=>[timestamp.format(new Date(r.created_at)),r.site,...(audit?[r.actor,r.area,r.action,r.result]:[r.folio,teams[r.department],states[r.status]])]);
    target.innerHTML=(rows.length?'<div class="od-scroll"><table><thead><tr>'+keys.map(k=>'<th scope="col">'+k+'</th>').join('')+'</tr></thead><tbody>'+rows.map(row=>'<tr>'+row.map(v=>'<td>'+esc(v||'—')+'</td>').join('')+'</tr>').join('')+'</tbody></table></div>':'<p>Sin registros para esta selección.</p>')+
     '<div class="od-actions">'+(page?button('prev','Anterior','audit'):'')+'<span>Página '+(page+1)+'</span>'+(result.more?button('next','Siguiente'):'')+'</div>';
   }catch(e){if(current(n))fail(target,e)}
  }
  async function save(e){
   e.preventDefault();
   const form=e.currentTarget,button=form.querySelector('[type=submit]'),msg=$('odMessage');
   if(button.disabled)return;
   const values=new FormData(form),payload={version:data.license?.version||0,start:values.get('start'),end:values.get('end'),modules:values.getAll('modules')};
   if(payload.end&&payload.end<payload.start){msg.textContent='El vencimiento debe ser igual o posterior al inicio.';return}
   if(!payload.modules.length){msg.textContent='Selecciona al menos un módulo.';return}
   const n=serial;button.disabled=true;msg.textContent='Guardando…';
   try{
    await read(endpoint+'license',{method:'POST',body:JSON.stringify(payload)});
    if(current(n))await load('Licencia guardada.');
    else if(live===ctx)await load();
   }catch(e){if(current(n)){if(e.status===401)h.expired();else msg.textContent=e.message}}
   finally{button.disabled=false}
  }
  root.addEventListener('click',e=>{
   const b=e.target.closest('button');
   if(!b||b.disabled)return;
   const {act,tab:next,branch}=b.dataset;
   if(next){tab=next;render();return}
   if(branch){h.switchSite(branch);return}
   if(act==='reload')return void load();
   if(act==='operate')return void h.operate();
   if(act==='license'){tab=act;render();return}
   if(act==='prev'||act==='next'){page+=act==='next'?1:-1;return void records()}
   if(['usuarios','roles','acceso','operacion','soporte-tecnico'].includes(act))return void h.settings(act);
   if(act==='identity'||act==='sites'){
    const identity=act==='identity';
    $(identity?'programIdentityDialog':'qxSiteDialog').addEventListener('close',()=>{if(live===ctx)void load()},{once:true,signal:controller.signal});
    $(identity?'programIdentityBtn':'qxSiteOpen').click();
   }
  },{signal:controller.signal});
  await load();
 }
 window.QxOwner={enter,leave};
})();
