(()=>{
 'use strict';
 const $=id=>document.getElementById(id);
 const loc=()=>new URL(location.href);
 const param=k=>loc().searchParams.get(k);
 let h,sites=[],active='',currentSession=null;
 function options(rows,target){
  return rows.map(r=>{const o=document.createElement('option');o.value=r.id;o.textContent=r.name;o.selected=r.id===target;return o});
 }
 function go(id){
  if(id===active)return;
  const next=loc();next.searchParams.set('site',id);next.searchParams.set('view',h.view());
  const date=$('date').value;if(date)next.searchParams.set('day',date);
  location.assign(next);
 }
 function render(){
  $('qxSiteSelect').replaceChildren(...options(sites,active));
  $('qxSiteSelector').hidden=!active;
 }
 async function load(session){
  currentSession=session;
  const result=await h.api('/api/sites');
  if(currentSession!==session)return;
  sites=result.sites||[];
  active=sites.find(r=>r.id===param('site'))?.id||sites[0]?.id||'';
  render();
 }
 function clear(){currentSession=null;sites=[];active='';$('qxSiteSelector').hidden=true;if($('qxSiteDialog').open)$('qxSiteDialog').close()}
 function grants(selected=['principal']){
  const dest=$('qxUserSites');dest.replaceChildren(...sites.map(r=>{
   const l=document.createElement('label'),c=document.createElement('input');
   c.type='checkbox';c.value=r.id;c.checked=selected.includes(r.id);
   l.append(c,document.createTextNode(r.name));return l;
  }));
 }
 const selectedGrants=()=>[...$('qxUserSites').querySelectorAll('input:checked')].map(x=>x.value);
 function mountContactFields(){
  const nameLabel=$('qxSiteName').closest('label');
  const make=(id,title,type,max,autofill)=>{
   const label=document.createElement('label'),input=document.createElement('input');
   label.className='field';input.id=id;input.type=type;input.maxLength=max;input.autocomplete=autofill;
   label.append(document.createTextNode(title),input);
   return label;
  };
  nameLabel.after(make('qxSitePhone','Teléfono','tel',40,'tel'),make('qxSiteAddress','Dirección','text',200,'street-address'));
 }
 function form(){
  $('qxSiteManageList').replaceChildren(...sites.map(r=>{
   const b=document.createElement('button');b.type='button';b.className='btn soft sm';b.textContent=r.name;b.onclick=()=>{
    $('qxSiteEditId').value=r.id;$('qxSiteName').value=r.name;$('qxSitePhone').value=r.phone||'';$('qxSiteAddress').value=r.address||'';$('qxSiteRoomsLabel').hidden=true;$('qxSiteRooms').required=false;$('qxSiteName').focus();
   };return b;
  }));
 }
 function resetForm(){
  $('qxSiteForm').reset();$('qxSiteEditId').value='';$('qxSiteRoomsLabel').hidden=false;$('qxSiteRooms').required=true;
  $('qxSiteStatus').textContent='';
 }
 function mount(hooks){
  h=hooks;
  if(!$('qxSitePhone'))mountContactFields();
  $('qxSiteSelect').onchange=e=>go(e.target.value);
  $('qxSiteOpen').onclick=async()=>{
   resetForm();$('qxSiteDialog').showModal();
   try{await load(currentSession);form()}catch(e){$('qxSiteStatus').textContent=e.message}
  };
  $('qxSiteClose').onclick=()=>$('qxSiteDialog').close();
  $('qxSiteNew').onclick=resetForm;
  $('qxSiteForm').onsubmit=async e=>{
   e.preventDefault();const button=$('qxSiteSave'),session=currentSession;
   if(button.disabled)return;button.disabled=true;
   try{
    const id=$('qxSiteEditId').value,rooms=$('qxSiteRooms').value.split(/[\n,]/).map(x=>x.trim()).filter(Boolean);
    const r=await h.api('/api/sites',{method:'POST',body:JSON.stringify({id,name:$('qxSiteName').value,phone:$('qxSitePhone').value,address:$('qxSiteAddress').value,rooms})});
    if(session!==currentSession)return;
    await load(session);form();resetForm();
    $('qxSiteStatus').textContent=id?'Sede actualizada.':r.site.name+' creada. Puedes seleccionarla arriba.';
   }catch(e){if(session===currentSession)$('qxSiteStatus').textContent=e.message}
   finally{button.disabled=false}
  };
 }
 function requestUrl(path){
  if(!active||!String(path).startsWith('/api/'))return path;
  const u=new URL(path,location.origin);
  if(!/^\/api\/(?:login|logout|me|change-pin|tracking|push\/)/.test(u.pathname)||u.pathname==='/api/tracking-admin'){
   if(!u.searchParams.has('site'))u.searchParams.set('site',active);
  }
  return u.pathname+u.search;
 }
 window.QxSites={mount,load,clear,requestUrl,grants,selectedGrants,options,go,siteId:()=>active,sites:()=>sites,savedView:()=>param('view'),savedDay:()=>param('day')};
})();
