(() => {
 "use strict";
 const fallback={name:'',background:'#F2F7F7',accent:'#17615E',text:'#203638',font:'system',bodySize:13,headingSize:19,logoWidth:108,logo:null};
 const fonts={system:'system-ui, sans-serif',arial:'Arial, sans-serif',georgia:'Georgia, serif'};
 const labels=['Lu','Ma','Mi','Ju','Vi','Sá','Do'];
 const $=id=>document.getElementById(id);
 const dayText=x=>x?new Intl.DateTimeFormat('es-CO',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(x+'T12:00:00Z')):'Elige la fecha';
 let api,canEdit,active=false,saved={...fallback},session=null,epoch=0,selectedMonth='',pendingLogo=null;
 function css(data){
  const f={...fallback,...data},host=document.body,logo=$('programBrandLogo'),title=$('programInstitutionName');
  for(const [k,v] of Object.entries({background:f.background,accent:f.accent,text:f.text,font:fonts[f.font]||fonts.system,body:f.bodySize+'px',heading:f.headingSize+'px',logo:f.logoWidth+'px'})){
   host.style.setProperty('--qx-ui-'+k,v);
  }
  if(f.logo?.base64)logo.src='data:image/png;base64,'+f.logo.base64;
  else logo.removeAttribute('src');
  logo.hidden=!f.logo?.base64;title.textContent=f.name||'Cirugía';
  title.setAttribute('aria-label',f.name||'Cirugía');
 }
 async function load(s){
  const token=++epoch;
  try{const r=await api('/api/programming/identity');if(token!==epoch||session!==s)return;saved={...fallback,...r.identity};if(active)css(saved)}
  catch{}
 }
 function closeCalendar(focus=false){
  $('programCalendar').hidden=true;$('programCalendarButton').setAttribute('aria-expanded','false');
  if(focus)$('programCalendarButton').focus();
 }
 function syncDate(){
  const day=$('date').value;$('programCalendarLabel').textContent=dayText(day);
  $('programCalendarButton').setAttribute('aria-label','Calendario de cirugía: '+dayText(day));
 }
 function renderCalendar(focusDay){
  const day=$('date').value,grid=$('programCalendarGrid'),date=new Date(selectedMonth+'-01T12:00:00Z');
  $('programCalendarMonth').textContent=new Intl.DateTimeFormat('es-CO',{month:'long',year:'numeric',timeZone:'UTC'}).format(date);
  grid.replaceChildren();
  for(const dayLabel of labels){const t=document.createElement('span');t.textContent=dayLabel;t.className='qx-calendar-weekday';grid.append(t)}
  for(let i=0;i<(date.getUTCDay()+6)%7;i++)grid.append(document.createElement('span'));
  const end=new Date(Date.UTC(date.getUTCFullYear(),date.getUTCMonth()+1,0)).getUTCDate();
  for(let i=1;i<=end;i++){
   const value=selectedMonth+'-'+String(i).padStart(2,'0'),btn=document.createElement('button');
   btn.type='button';btn.textContent=String(i);btn.dataset.calendarDate=value;
   btn.setAttribute('aria-label',dayText(value));
   btn.setAttribute('aria-pressed',String(value===day));
   btn.onclick=()=>{const input=$('date');input.value=value;closeCalendar(true);syncDate();input.dispatchEvent(new Event('change'))};
   grid.append(btn);
  }
  if(focusDay){
   const button=[...grid.querySelectorAll('button')].find(x=>x.dataset.calendarDate===focusDay)||grid.querySelector('button');
   button?.focus();
  }
 }
 function shiftMonth(offset){
  const d=new Date(selectedMonth+'-01T12:00:00Z');d.setUTCMonth(d.getUTCMonth()+offset);
  const next=d.toISOString().slice(0,7);if(!/^\d{4}-\d{2}$/.test(next))return;
  selectedMonth=next;renderCalendar();
 }
 function setNav(open,restore=false){
  document.body.classList.toggle('qx-nav-open',open);
  $('qxNavToggle').setAttribute('aria-expanded',String(open));
  if(open)$('qxMainNav').querySelector('button.active:not(.hidden),button:not(.hidden)')?.focus();
  if(restore)$('qxNavToggle').focus();
 }
 function setActive(on,s,view){
  active=Boolean(s);document.body.classList.toggle('qx-program-chrome',on);document.body.classList.toggle('qx-institution-ui',Boolean(s));document.body.classList.toggle('qx-indicators-view',view==='indicadores');
  setNav(false);
  $('programIdentityBtn').hidden=!canEdit();
  if(s){
   css(saved);syncDate();if(!on)closeCalendar();
   if(s&&s!==session){session=s;load(s)}
  }else{
   closeCalendar();
   if(!s){session=null;saved={...fallback};pendingLogo=null;epoch++;$('programIdentityDialog').close()}
  }
 }
 async function makeLogo(file){
  if(!file||file.size>4000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Elige PNG, JPG o WebP de hasta 4 MB.');
  const bitmap=await createImageBitmap(file);
  try{
   if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>16000000)throw Error('El logo es demasiado grande.');
   const bitmapScale=Math.min(1,600/bitmap.width,300/bitmap.height);
   const cvs=document.createElement('canvas');cvs.width=Math.max(1,Math.floor(bitmap.width*bitmapScale));cvs.height=Math.max(1,Math.floor(bitmap.height*bitmapScale));
   cvs.getContext('2d').drawImage(bitmap,0,0,cvs.width,cvs.height);
   let b64=cvs.toDataURL('image/png').split(',')[1];
   if(b64.length>350000){const smaller=document.createElement('canvas');smaller.width=Math.max(1,Math.floor(cvs.width*0.62));smaller.height=Math.max(1,Math.floor(cvs.height*0.62));smaller.getContext('2d').drawImage(cvs,0,0,smaller.width,smaller.height);b64=smaller.toDataURL('image/png').split(',')[1]}
   if(b64.length>350000)throw Error('El logo es demasiado pesado. Usa una imagen más sencilla.');
   return {base64:b64};
  }finally{bitmap.close()}
 }
 const inputs={name:'qxIdentityName',background:'qxIdentityBackground',accent:'qxIdentityAccent',text:'qxIdentityText',font:'qxIdentityFont',bodySize:'qxIdentityBody',headingSize:'qxIdentityHeading',logoWidth:'qxIdentityLogoWidth'};
 function fields(f){for(const [k,id] of Object.entries(inputs))$(id).value=f[k];pendingLogo=f.logo;$('qxIdentityLogo').value=''}
 function read(){
  const f=Object.fromEntries(Object.entries(inputs).map(([key,id])=>[key,$(id).value]));
  for(const k of ['bodySize','headingSize','logoWidth'])f[k]=Math.max(({bodySize:12,headingSize:16,logoWidth:68})[k],Math.min(({bodySize:16,headingSize:25,logoWidth:170})[k],Number(f[k])||fallback[k]));
  f.logo=pendingLogo;return f;
 }
 function mount(o){
  ({api,canEdit}=o);
  const toggle=$('qxNavToggle'),compact=window.matchMedia('(max-width:1023px)'),columns=$('qxAgendaColumns');
  toggle.onclick=()=>setNav(toggle.getAttribute('aria-expanded')!=='true');
  compact.addEventListener('change',()=>setNav(false));
  document.addEventListener('pointerdown',e=>{
   if(active&&!e.target.closest('#qxMainNav,#qxNavToggle'))setNav(false);
  });
  document.addEventListener('keydown',e=>{
   if(e.key==='Escape'&&toggle.getAttribute('aria-expanded')==='true'){e.preventDefault();setNav(false,true)}
  });
  $('qxMainNav').addEventListener('click',e=>{
   if(compact.matches&&e.target.closest('button[data-view]'))setNav(false,true);
  });
  columns.onclick=()=>{
   const on=$('programAgenda').classList.toggle('qx-show-columns');
   columns.setAttribute('aria-pressed',String(on));columns.textContent=on?'Menos columnas':'Más columnas';
  };
  $('programCalendarButton').onclick=()=>{
   if(!$('programCalendar').hidden){closeCalendar();return}
   const day=$('date').value;if(!day)return;
   selectedMonth=day.slice(0,7);$('programCalendar').hidden=false;$('programCalendarButton').setAttribute('aria-expanded','true');renderCalendar(day);
  };
  $('programCalendarPrev').onclick=()=>shiftMonth(-1);$('programCalendarNext').onclick=()=>shiftMonth(1);
  document.addEventListener('pointerdown',e=>{if(active&&!e.target.closest('#programCalendarWrap'))closeCalendar()});
  $('programCalendarWrap').addEventListener('keydown',e=>{
   if(e.key==='Escape'&&!$('programCalendar').hidden){e.preventDefault();closeCalendar(true);return}
   const delta={ArrowLeft:-1,ArrowRight:1,ArrowUp:-7,ArrowDown:7}[e.key],date=e.target.dataset.calendarDate;
   if(!delta||!date)return;e.preventDefault();
   const target=new Date(date+'T12:00:00Z');target.setUTCDate(target.getUTCDate()+delta);
   const iso=target.toISOString().slice(0,10);selectedMonth=iso.slice(0,7);renderCalendar(iso);
  });
  $('date').addEventListener('change',syncDate);
  $('programIdentityBtn').onclick=()=>{if(!canEdit())return;fields(saved);$('qxIdentityMessage').textContent='';$('programIdentityDialog').showModal()};
  $('programIdentityDialog').addEventListener('close',()=>{if(active)css(saved)});
  $('qxIdentityCancel').onclick=()=>$('programIdentityDialog').close();
  $('qxIdentityReset').onclick=()=>{fields(fallback);css(read())};
  $('qxIdentityRemove').onclick=()=>{pendingLogo=null;$('qxIdentityLogo').value='';css(read())};
  for(const id of Object.values(inputs))$(id).addEventListener('input',()=>css(read()));
  $('qxIdentityLogo').addEventListener('change',async e=>{
   if(!e.target.files?.[0])return;
   const seq=epoch;
   try{const logo=await makeLogo(e.target.files[0]);if(seq===epoch&&$('programIdentityDialog').open){pendingLogo=logo;css(read());$('qxIdentityMessage').textContent='Logo listo para guardar.'}}
   catch(err){if(seq===epoch)$('qxIdentityMessage').textContent=err.message}
  });
  $('qxIdentityForm').onsubmit=async e=>{
   e.preventDefault();const btn=$('qxIdentitySave'),on=session;
   if(btn.disabled||!canEdit())return;btn.disabled=true;$('qxIdentityMessage').textContent='Guardando…';
   try{
    const r=await api('/api/programming/identity',{method:'POST',body:JSON.stringify(read())});
    if(session===on){saved=r.identity;if(active)css(saved);$('programIdentityDialog').close()}
   }catch(err){if(session===on)$('qxIdentityMessage').textContent=err.message}
   finally{btn.disabled=false}
  };
 }
 window.QxProgramChrome={mount,setActive};
})();
