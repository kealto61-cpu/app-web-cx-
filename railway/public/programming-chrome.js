(() => {
 "use strict";
 const fallback={name:'',background:'#F2F7F7',accent:'#17615E',text:'#203638',font:'system',bodySize:13,headingSize:19,logoWidth:168,logo:null,texture:'none',backdropOpacity:10,backdrop:null};
 const fonts={system:'system-ui, sans-serif',arial:'Arial, sans-serif',georgia:'Georgia, serif',segoe:'Segoe UI, system-ui, sans-serif',verdana:'Verdana, Geneva, sans-serif',tahoma:'Tahoma, Arial, sans-serif',trebuchet:'Trebuchet MS, Arial, sans-serif',times:'Times New Roman, Times, serif',courier:'Courier New, Courier, monospace'};
 const labels=['Lu','Ma','Mi','Ju','Vi','Sá','Do'];
 const $=id=>document.getElementById(id);
 const dayText=x=>x?new Intl.DateTimeFormat('es-CO',{weekday:'short',day:'numeric',month:'short',year:'numeric',timeZone:'UTC'}).format(new Date(x+'T12:00:00Z')):'Elige la fecha';
 let api,canEdit,active=false,saved={...fallback},session=null,epoch=0,selectedMonth='',pendingLogo=null,published={...fallback},publicRead=0,logoRead=0,backdropRead=0,pendingBackdrop=null;
 const platformName='QX360';
 const platformTitle='Sistema Integral de Gestión Quirúrgica';
 const modules=Object.freeze({operativo:'Access',programacion:'Planning',especialistas:'Staff',farmacia:'Resources',profilaxis:'Safety',postop:'PASP',indicadores:'Analytics',configuracion:'Admin'});
 function mountBrand(){
  document.title=platformTitle;
  document.querySelectorAll('[data-qx-platform-brand]').forEach(node=>node.remove());
  const make=(text,cls)=>{
   const node=document.createElement('span');
   node.textContent=text;node.className=cls;node.dataset.qxPlatformBrand='';
   return node;
  };
  const pane=$('login')?.querySelector('.auth-brand-pane'),form=$('login')?.querySelector('.auth-form-pane');
  const kicker=pane?.querySelector('.auth-kicker');
  if(kicker){kicker.textContent=platformTitle;pane.prepend(make(platformName,'qx360-wordmark'))}
  const slogan=pane?.querySelector('p');
  if(slogan)slogan.textContent='Conectamos cada etapa de la cirugía.';
  pane?.querySelector('.auth-brand-badges')?.remove();
  form?.prepend(make(platformName,'qx360-mobile-mark'));
  for(const [view,label] of Object.entries(modules)){
   const button=$('qxMainNav')?.querySelector('button[data-view="'+view+'"]');
   if(!button)continue;
   button.dataset.qx360Module='QX360 '+label;
   button.title='QX360 '+label;
  }
 }
 function previewIdentity(f){
  const logo=$('qxIdentityPreviewLogo'),name=$('qxIdentityPreviewName');
  if(!logo||!name)return;
  const source=f.logo?.base64?'data:image/png;base64,'+f.logo.base64:'';
  if(source)logo.src=source;else logo.removeAttribute('src');
  logo.hidden=!source;
  name.textContent=f.name?.trim()||'Nombre de la clínica';
 }
 function colorParts(hex){return [1,3,5].map(i=>parseInt(hex.slice(i,i+2),16));}
 function safeOpacity(f){
  if(![f.background,f.text,f.accent].every(x=>/^#[0-9a-f]{6}$/i.test(x)))return 0;
  const base=colorParts(f.background),foreground=[light(colorParts(f.text)),light(colorParts(f.accent))];
  for(let i=24;i>=0;i--){
   const shade=light(base.map(x=>Math.floor(x*(1-i/100))));
   if(foreground.every(x=>shade>x&&(shade+.05)/(x+.05)>=4.5))return i;
  }
  return 0;
 }
 function backdropStyle(f,host){
  const opacity=Math.min(safeOpacity(f),Math.max(0,Math.round(Number(f.backdropOpacity)||0))),a=opacity/100;
  const ink='rgba(0,0,0,'+a+')';let image='none',size='auto',repeat='repeat';
  if(opacity&&f.texture==='dots'){image='radial-gradient(circle at 2px 2px,'+ink+' 0 1px,transparent 1.3px)';size='16px 16px'}
  if(opacity&&f.texture==='grid'){const thin='rgba(0,0,0,'+(a/2)+')';image='linear-gradient('+thin+' 1px,transparent 1px),linear-gradient(90deg,'+thin+' 1px,transparent 1px)';size='24px 24px'}
  if(opacity&&f.texture==='linen'){image='repeating-linear-gradient(135deg,rgba(0,0,0,'+(a/2)+') 0 1px,transparent 1px 6px)'}
  if(opacity&&f.texture==='image'&&f.backdrop?.base64?.length<=680000&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(f.backdrop.base64)){
   const wash='rgba('+colorParts(f.background).join(',')+','+(1-a)+')';
   image='linear-gradient('+wash+','+wash+'),url("data:image/png;base64,'+f.backdrop.base64+'")';size='cover';repeat='no-repeat';
  }
  for(const [name,value] of Object.entries({backdrop:image,'backdrop-size':size,'backdrop-repeat':repeat}))host.style.setProperty('--qx-ui-'+name,value);
 }
 function css(data){
  const f={...fallback,...data},host=document.body,logo=$('programBrandLogo'),title=$('programInstitutionName');
  for(const [k,v] of Object.entries({background:f.background,accent:f.accent,text:f.text,font:fonts[f.font]||fonts.system,body:f.bodySize+'px',heading:f.headingSize+'px',logo:f.logoWidth+'px'})){
   host.style.setProperty('--qx-ui-'+k,v);
  }
  backdropStyle(f,host);
  if(f.logo?.base64)logo.src='data:image/png;base64,'+f.logo.base64;
  else logo.removeAttribute('src');
  const clinic=String(f.name||'').trim();
  logo.hidden=!f.logo?.base64;
  title.textContent=clinic;
  title.hidden=!clinic;
  if(clinic)title.setAttribute('aria-label',clinic);else title.removeAttribute('aria-label');
  document.title=clinic?clinic+' · '+platformTitle:platformTitle;
  const companionLogo=$('qxCompanionLogo'),companionName=$('qxCompanionInstitution');
  if(companionLogo){
   const source=f.logo?.base64?'data:image/png;base64,'+f.logo.base64:'';
   if(source){if(companionLogo.getAttribute('src')!==source)companionLogo.src=source;}
   else companionLogo.removeAttribute('src');
   companionLogo.hidden=!source;
  }
  if(companionName){companionName.textContent=clinic;companionName.hidden=!clinic;}
  previewIdentity(f);
  const login=$('login');
  login?.classList.add('qx-public-identity');
  const heading=login?.querySelector('.auth-brand-pane h2'),mobile=login?.querySelector('.qx-login-name');
  if(heading)heading.textContent='Conectamos cada etapa de la cirugía.';
  const slogan=login?.querySelector('.auth-brand-pane p');
  if(slogan){slogan.textContent=f.name||'';slogan.hidden=!f.name;}
  if(mobile){mobile.textContent=f.name;mobile.hidden=!f.name}
  for(const holder of login?.querySelectorAll('.auth-brand-logo,.auth-mini-logo')||[]){
   const src=f.logo?.base64?'data:image/png;base64,'+f.logo.base64:'';
   holder.hidden=!src;
   holder.removeAttribute('aria-label');
   let image=holder.firstElementChild;
   if(src){
    if(!image){image=document.createElement('img');image.alt='';holder.replaceChildren(image)}
    if(image.getAttribute('src')!==src)image.src=src;
   }else holder.replaceChildren();
  }
 }
 async function load(s){
  const token=++epoch;
  try{const r=await api('/api/programming/identity');if(token!==epoch||session!==s)return;saved={...fallback,...r.identity};published=saved;if(active&&!$('programIdentityDialog').open)css(saved)}
  catch{}
 }
 async function loadPublic(){
  const id=++publicRead;
  try{
   const r=await fetch('/api/programming/identity-public',{cache:'no-store',credentials:'omit'});
   if(!r.ok)return;
   const payload=await r.json();
   if(id!==publicRead||!payload.identity)return;
   published={...fallback,...payload.identity};
   if(!active){saved=published;css(published)}
  }catch{}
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
   if(!s){session=null;saved=published;pendingLogo=null;pendingBackdrop=null;epoch++;logoRead++;backdropRead++;$('programIdentityDialog').close();css(published);void loadPublic()}
  }
 }
 const mix=(a,b,p)=>a.map((x,i)=>Math.round(x+(b[i]-x)*p));
 const asHex=rgb=>'#'+rgb.map(n=>n.toString(16).padStart(2,'0')).join('');
 function light(rgb){
  return rgb.map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((t,x,i)=>t+x*[.2126,.7152,.0722][i],0);
 }
 function palette(bitmap){
  const sample=document.createElement('canvas'),scale=Math.min(1,72/Math.max(bitmap.width,bitmap.height));
  sample.width=Math.max(1,Math.round(bitmap.width*scale));sample.height=Math.max(1,Math.round(bitmap.height*scale));
  const ctx=sample.getContext('2d',{willReadFrequently:true});ctx.drawImage(bitmap,0,0,sample.width,sample.height);
  const data=ctx.getImageData(0,0,sample.width,sample.height).data,colors=new Map();
  for(let i=0;i<data.length;i+=4){
   const [r,g,b,alpha]=data.subarray(i,i+4),hi=Math.max(r,g,b),lo=Math.min(r,g,b),chroma=hi-lo;
   if(alpha<190||hi>246&&chroma<18)continue;
   const key=[r,g,b].map(n=>Math.floor(n/28)).join(':'),row=colors.get(key)||{rgb:[0,0,0],pixels:0,score:0};
   row.score+=chroma<18?.12:Math.min(1,chroma/90);row.pixels++;row.rgb[0]+=r;row.rgb[1]+=g;row.rgb[2]+=b;colors.set(key,row);
  }
  const winner=[...colors.values()].sort((a,b)=>b.score-a.score)[0];
  if(!winner||winner.pixels<3)return null;
  const origin=winner.rgb.map(v=>Math.round(v/winner.pixels)),white=[255,255,255],ink=[20,28,31];
  const background=mix(white,origin,.075),text=mix(ink,origin,.15);
  let accent=origin;
  for(let i=0;i<24&&(light(background)+.05)/(light(accent)+.05)<5;i++)accent=mix(accent,[0,0,0],.14);
  return {background:asHex(background),accent:asHex(accent),text:asHex(text)};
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
   return {logo:{base64:b64},colors:palette(bitmap)};
  }finally{bitmap.close()}
 }
 async function makeBackdrop(file){
  if(!file||file.size>6000000||!['image/png','image/jpeg','image/webp'].includes(file.type))throw Error('Selecciona un PNG, JPG o WebP de hasta 6 MB.');
  const bitmap=await createImageBitmap(file);
  try{
   if(!bitmap.width||!bitmap.height||bitmap.width*bitmap.height>20000000)throw Error('La imagen es demasiado grande.');
   const canvas=document.createElement('canvas');
   let z=Math.min(1,1440/bitmap.width,900/bitmap.height);
   for(let i=0;i<10;i++){
    canvas.width=Math.max(1,Math.floor(bitmap.width*z));canvas.height=Math.max(1,Math.floor(bitmap.height*z));
    canvas.getContext('2d').drawImage(bitmap,0,0,canvas.width,canvas.height);
    const base64=canvas.toDataURL('image/png').split(',')[1];
    if(base64?.length<=680000)return {base64};
    z*=.72;
   }
   throw Error('No se pudo reducir la imagen. Elige una más liviana.');
  }finally{bitmap.close()}
 }
 function syncBackdrop(f){
  const max=safeOpacity(f), slider=$('qxIdentityBackdropOpacity');
  slider.max=String(max);slider.value=String(Math.min(max,Number(f.backdropOpacity)||0));
  slider.disabled=f.texture==='none'||max===0;
  $('qxIdentityBackdropValue').textContent=slider.value+' %';
  $('qxIdentityBackdropRemove').disabled=!pendingBackdrop;
 }
 function mountBackdropFields(){
  const presets=$('qxIdentityFont');
  for(const [k,label] of [['segoe','Segoe UI'],['verdana','Verdana'],['tahoma','Tahoma'],['trebuchet','Trebuchet MS'],['times','Times New Roman'],['courier','Courier New']])
   presets.add(new Option(label,k));
  const area=document.createElement('fieldset');area.className='qx-backdrop-fields';
  area.innerHTML='<legend>Fondo</legend><label class="field">Estilo<select id="qxIdentityTexture"><option value="none">Liso</option><option value="dots">Puntos suaves</option><option value="grid">Cuadrícula fina</option><option value="linen">Trama diagonal</option><option value="image">Imagen institucional</option></select></label><label class="field">Opacidad del fondo <output id="qxIdentityBackdropValue" for="qxIdentityBackdropOpacity">10 %</output><input type="range" id="qxIdentityBackdropOpacity" min="0" max="24" step="1"></label><label class="field">Imagen de fondo<input type="file" id="qxIdentityBackdropFile" accept="image/png,image/jpeg,image/webp"><small>Imagen pública de la clínica. No incluyas datos de pacientes.</small></label><button type="button" class="btn soft" id="qxIdentityBackdropRemove">Quitar imagen</button>';
  $('qxIdentityFont').closest('.qx-identity-fields').append(area);
  $('qxIdentityBackdropRemove').onclick=()=>{
   backdropRead++;pendingBackdrop=null;$('qxIdentityBackdropFile').value='';
   if($('qxIdentityTexture').value==='image')$('qxIdentityTexture').value='none';applyIdentityPreview();
  };
  $('qxIdentityBackdropFile').addEventListener('change',async e=>{
   const file=e.target.files?.[0];if(!file)return;
   const seq=epoch,request=++backdropRead;
   try{
    const backdrop=await makeBackdrop(file);
    if(seq!==epoch||request!==backdropRead||!$('programIdentityDialog').open)return;
    pendingBackdrop=backdrop;$('qxIdentityTexture').value='image';applyIdentityPreview();$('qxIdentityMessage').textContent='Imagen lista.';
   }catch(error){if(request===backdropRead&&$('programIdentityDialog').open)$('qxIdentityMessage').textContent=error.message}
  });
 }
 function applyIdentityPreview(){const f=read();syncBackdrop(f);css(f);}
 const inputs={name:'qxIdentityName',background:'qxIdentityBackground',accent:'qxIdentityAccent',text:'qxIdentityText',font:'qxIdentityFont',bodySize:'qxIdentityBody',headingSize:'qxIdentityHeading',logoWidth:'qxIdentityLogoWidth',texture:'qxIdentityTexture',backdropOpacity:'qxIdentityBackdropOpacity'};
 function fields(f){for(const [k,id] of Object.entries(inputs))$(id).value=f[k];pendingLogo=f.logo;pendingBackdrop=f.backdrop;$('qxIdentityLogo').value='';$('qxIdentityBackdropFile').value='';syncBackdrop(f)}
 function read(){
  const f=Object.fromEntries(Object.entries(inputs).map(([key,id])=>[key,$(id).value]));
  for(const k of ['bodySize','headingSize','logoWidth'])f[k]=Math.max(({bodySize:12,headingSize:16,logoWidth:68})[k],Math.min(({bodySize:18,headingSize:32,logoWidth:240})[k],Number(f[k])||fallback[k]));
  f.logo=pendingLogo;f.backdrop=pendingBackdrop;f.backdropOpacity=Math.min(safeOpacity(f),Math.max(0,Number(f.backdropOpacity)||0));return f;
 }
 function mount(o){
  ({api,canEdit}=o);
  mountBrand();mountBackdropFields();
  const pane=$('login')?.querySelector('.auth-form-pane'),mobileLogo=pane?.querySelector('.auth-mini-logo');
  if(mobileLogo&&!pane.querySelector('.qx-login-name')){
   const name=document.createElement('strong');name.className='qx-login-name';name.hidden=true;mobileLogo.after(name);
  }
  css(published);void loadPublic();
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
   columns.setAttribute('aria-pressed',String(on));
   columns.title=on?'Menos columnas':'Más columnas';
   columns.setAttribute('aria-label',columns.title);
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
  $('programIdentityBtn').onclick=()=>{if(!canEdit())return;fields(saved);css(saved);$('qxIdentityMessage').textContent='';$('programIdentityDialog').showModal()};
  $('programIdentityDialog').addEventListener('close',()=>{logoRead++;backdropRead++;if(active)css(saved)});
  $('qxIdentityCancel').onclick=()=>$('programIdentityDialog').close();
  $('qxIdentityReset').onclick=()=>{logoRead++;backdropRead++;fields(fallback);applyIdentityPreview()};
  $('qxIdentityRemove').onclick=()=>{logoRead++;pendingLogo=null;$('qxIdentityLogo').value='';css(read())};
  for(const id of Object.values(inputs))$(id).addEventListener('input',applyIdentityPreview);
  $('qxIdentityLogo').addEventListener('change',async e=>{
   if(!e.target.files?.[0])return;
   const seq=epoch,upload=++logoRead;
   try{
    const {logo,colors}=await makeLogo(e.target.files[0]);
    if(seq!==epoch||upload!==logoRead||!$('programIdentityDialog').open)return;
    pendingLogo=logo;
    if(Number($('qxIdentityLogoWidth').value)<148)$('qxIdentityLogoWidth').value=168;
    if(colors)for(const [key,value] of Object.entries(colors))$(inputs[key]).value=value;
    applyIdentityPreview();$('qxIdentityMessage').textContent=colors?'Paleta sugerida. Puedes ajustar los colores antes de guardar.':'Logo listo. Se conservaron los colores actuales.';
   }catch(err){if(seq===epoch&&upload===logoRead&&$('programIdentityDialog').open)$('qxIdentityMessage').textContent=err.message}
  });
  $('qxIdentityForm').onsubmit=async e=>{
   e.preventDefault();const btn=$('qxIdentitySave'),on=session;
   if(btn.disabled||!canEdit())return;btn.disabled=true;$('qxIdentityMessage').textContent='Guardando…';
   try{
    const r=await api('/api/programming/identity',{method:'POST',body:JSON.stringify(read())});
    if(session===on){saved={...fallback,...r.identity};published=saved;publicRead++;if(active)css(saved);$('programIdentityDialog').close()}
   }catch(err){if(session===on)$('qxIdentityMessage').textContent=err.message}
   finally{btn.disabled=false}
  };
 }
 window.QxProgramChrome={mount,setActive,brand:()=>({...saved})};
})();
