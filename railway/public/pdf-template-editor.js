(()=>{
 'use strict';
 const by=id=>document.getElementById(id);
 const fields={title:'Título del documento',institution:'Institución',logo:'Logo institucional',code:'Código',version:'Versión',issued:'Fecha de publicación',patient:'Nombre del paciente',document:'Documento del paciente',procedure:'Procedimiento',cups:'CUPS',date:'Fecha del procedimiento',room:'Quirófano',specialist:'Especialista',notes:'Observaciones',custom:'Texto personalizado'};
 const fixture={patient:'Paciente ficticio',document:'DEMO-001',procedure:'Procedimiento de ejemplo',cups:'000000',date:'15/12/2026',room:'QNO 1',specialist:'Especialista ficticio',notes:'Observación de ejemplo'};
 const sizeLimit=2*1024*1024,maxPages=6;
 let dlg,view,task,source,draft,pendingFile,active,page=1,generation=0,busy=false,paintJob=null;
 const say=text=>{by('qxPdfEditorStatus').textContent=text;};
 const el=(tag,text)=>{const x=document.createElement(tag);if(text!==undefined)x.textContent=text;return x;};
 const fresh=()=>({title:'',code:'',version:'01',issued:'',fields:[],id:null,revision:0});
 const headers={title:'qxPdfTitle',code:'qxPdfCode',version:'qxPdfVersion',issued:'qxPdfIssued'};
 const props={x:'qxPdfX',y:'qxPdfY',w:'qxPdfW',h:'qxPdfH',size:'qxPdfSize',label:'qxPdfLabel'};
 const round=x=>Math.round(x*10)/10;
 const clamp=(x,min,max)=>Math.min(max,Math.max(min,x));
 const chosen=()=>draft?.fields.find(f=>f.id===active);
 function resetSource(){
  ++generation;source=null;paintJob?.cancel();paintJob=null;
  const prev=task;task=null;if(prev)void prev.destroy().catch(()=>{});
 }
 function dispose(){resetSource();draft=null;pendingFile=null;active='';by('qxPdfLayers').replaceChildren();by('qxPdfCanvas').width=1;by('qxPdfCanvas').height=1;}
 function value(key,example=true,label=''){
  const identity=window.QxProgramChrome?.brand?.()||{};
  if(key==='institution')return identity.name||'';
  if(key==='custom')return label;
  if(headers[key])return by(headers[key]).value.trim();
  return example?fixture[key]||'':'';
 }
 function lock(on){busy=on;['qxPdfSave','qxPdfPreview','qxPdfBlank','qxPdfNew','qxPdfFiles','qxPdfFile'].forEach(id=>by(id).disabled=on);}
 function updateInspector(){
  const item=chosen();by('qxPdfInspector').hidden=!item;
  if(item)for(const [prop,id] of Object.entries(props)){by(id).value=item[prop]??'';}
 }
 function limit(f){
  f.w=round(clamp(f.w,3,100));f.h=round(clamp(f.h,2,100));f.x=round(clamp(f.x,0,Math.min(99,100-f.w)));f.y=round(clamp(f.y,0,Math.min(99,100-f.h)));f.size=clamp(f.size,6,48);
 }
 function applyInspector(){
  const f=chosen();if(!f)return;
  for(const [k,id] of Object.entries(props)){const input=by(id);if(k==='label')f[k]=input.value;else if(input.value!==''&&Number.isFinite(Number(input.value)))f[k]=Number(input.value);}
  limit(f);updateInspector();layers();
 }
 function layers(){
  const host=by('qxPdfLayers'),brand=window.QxProgramChrome?.brand?.()||{};host.replaceChildren();
  if(!source||!draft)return;
  for(const f of draft.fields.filter(x=>x.page===page)){
   const b=el('button');b.type='button';b.className='qx-pdf-box';b.title=fields[f.key];b.setAttribute('aria-label',fields[f.key]);b.setAttribute('aria-pressed',String(f.id===active));
   Object.assign(b.style,{left:f.x+'%',top:f.y+'%',width:f.w+'%',height:f.h+'%'});
   const shown=f.key==='logo'?null:value(f.key,true,f.label);
   if(f.key==='logo'&&brand.logo?.base64){const img=el('img');img.alt='';img.src='data:image/png;base64,'+brand.logo.base64;b.append(img);}
   else b.textContent=shown||fields[f.key];
   b.onfocus=()=>{active=f.id;for(const node of host.children)node.setAttribute('aria-pressed',String(node===b));updateInspector();};
   b.onkeydown=e=>{
    const delta={ArrowLeft:[-1,0],ArrowRight:[1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}[e.key];if(!delta)return;e.preventDefault();
    f.x+=delta[0]*(e.shiftKey?5:1);f.y+=delta[1]*(e.shiftKey?5:1);limit(f);b.style.left=f.x+'%';b.style.top=f.y+'%';updateInspector();
   };
   b.onpointerdown=e=>{
    if(e.button!==0)return;e.preventDefault();b.focus();b.setPointerCapture(e.pointerId);
    const start=[e.clientX,e.clientY,f.x,f.y],box=host.getBoundingClientRect();
    b.onpointermove=move=>{
     f.x=start[2]+(move.clientX-start[0])*100/box.width;f.y=start[3]+(move.clientY-start[1])*100/box.height;
     limit(f);b.style.left=f.x+'%';b.style.top=f.y+'%';
    };
    b.onpointerup=b.onpointercancel=()=>{b.onpointermove=null;updateInspector();};
   };
   host.append(b);
  }
 }
 async function paint(){
  if(!source)return;
  const seq=generation,current=page;
  if(paintJob){const last=paintJob;last.cancel();await last.promise.catch(()=>{});}
  if(seq!==generation||current!==page||!source)return;
  const p=await source.getPage(page);if(seq!==generation||current!==page)return;
  const v=p.getViewport({scale:1}),sheet=p.getViewport({scale:Math.min(1.5,1120/Math.max(v.width,v.height))}),canvas=by('qxPdfCanvas');
  canvas.width=Math.ceil(sheet.width);canvas.height=Math.ceil(sheet.height);
  const job=p.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:sheet,annotationMode:0});paintJob=job;
  try{await job.promise;if(seq===generation&&current===page)layers();}
  catch(e){if(e.name!=='RenderingCancelledException'&&seq===generation)say('No se pudo previsualizar esta página.');}
  finally{if(paintJob===job)paintJob=null;}
 }
 async function openBytes(bytes){
  resetSource();const seq=generation,lib=await ensurePdfReader();if(seq!==generation)return false;
  task=lib.getDocument({data:bytes,isEvalSupported:false,enableXfa:false,stopAtErrors:true,maxImageSize:4000000});
  const loaded=await task.promise;
  if(seq!==generation)return false;
  if(loaded.numPages<1||loaded.numPages>maxPages)throw Error('Usa un PDF de 1 a 6 páginas.');
  for(let n=1;n<=loaded.numPages;n++){
   const p=(await loaded.getPage(n)).getViewport({scale:1});
   if(p.width<144||p.height<144||p.width>1800||p.height>1800)throw Error('Este PDF tiene un tamaño de página no admitido.');
  }
  if(seq!==generation)return false;
  source=loaded;page=1;
  by('qxPdfPage').replaceChildren(...Array.from({length:loaded.numPages},(_,i)=>new Option('Página '+(i+1),String(i+1))));
  by('qxPdfPage').value='1';await paint();return seq===generation;
 }
 async function list(selected=''){
  const generationBefore=view;const {rows}=await api('/api/pdf-templates');
  if(generationBefore!==view||!dlg.open)return;
  const items=rows.slice().sort((a,b)=>a.title.localeCompare(b.title,'es'));
  by('qxPdfFiles').replaceChildren(new Option('Formato nuevo',''),...items.map(x=>new Option(x.title+' · '+x.code+' · v'+x.version,x.id)));
  by('qxPdfFiles').value=selected;
 }
 function start(data=fresh()){
  dispose();draft=data;for(const [k,id] of Object.entries(headers))by(id).value=data[k]||'';
  by('qxPdfPage').replaceChildren(new Option('Página 1','1'));by('qxPdfFile').value='';updateInspector();say('');
 }
 async function load(id){
  const current=++view;lock(true);start();if(!id){lock(false);return;}
  try{
   const {row}=await api('/api/pdf-templates?'+new URLSearchParams({id}));
   if(current!==view||!dlg.open)return;const {pdf,...meta}=row;
   start(meta);
   if(!await openBytes(Uint8Array.from(atob(pdf),c=>c.charCodeAt(0))))return;
   say('Guardado · revisión '+meta.revision);
  }catch(e){if(current===view&&dlg.open)say(e.message);}
  finally{if(current===view)lock(false);}
 }
 function add(){
  if(!source||draft.fields.length>=45){say('Sube un PDF o reduce la cantidad de campos.');return;}
  const key=by('qxPdfField').value,f={id:crypto.randomUUID(),key,page,x:10,y:10,w:32,h:8,size:11,label:''};
  draft.fields.push(f);active=f.id;updateInspector();layers();
 }
 async function exportPdf(example){
  if(!source){say('Sube o selecciona una plantilla.');return;}
  if(!window.jspdf?.jsPDF){say('El motor PDF no está disponible.');return;}
  const seq=generation,brand=window.QxPdfIdentity?.identity?.()||{},num=source.numPages;
  let out;
  lock(true);
  try{
   for(let i=1;i<=num;i++){
    if(seq!==generation)return;
    const p=await source.getPage(i),box=p.getViewport({scale:1});
    const orientation=box.width>box.height?'landscape':'portrait',dimensions=[box.width,box.height];
    if(!out)out=new window.jspdf.jsPDF({unit:'pt',format:dimensions,orientation,compress:true});else out.addPage(dimensions,orientation);
    const canvas=el('canvas'),v=p.getViewport({scale:Math.min(2,1550/Math.max(box.width,box.height))});
    canvas.width=Math.ceil(v.width);canvas.height=Math.ceil(v.height);
    await p.render({canvasContext:canvas.getContext('2d',{alpha:false}),viewport:v,annotationMode:0}).promise;
    out.addImage(canvas.toDataURL('image/jpeg',.92),'JPEG',0,0,box.width,box.height);
    canvas.width=1;canvas.height=1;
    out.setTextColor(...(brand.ink||[32,54,56]));out.setFont(brand.font||'helvetica','normal');
    for(const f of draft.fields.filter(x=>x.page===i)){
     const x=f.x*box.width/100,y=f.y*box.height/100,w=f.w*box.width/100,h=f.h*box.height/100;
     if(f.key==='logo'&&brand.logo){window.QxPdfIdentity.drawLogo(out,brand,x,y,w,h);continue;}
     const text=value(f.key,example,f.label);if(!text)continue;
     out.setFontSize(f.size);
     const lines=out.splitTextToSize(text,w).slice(0,Math.max(0,Math.floor(h/(f.size*1.15))));
     if(lines.length)out.text(lines,x,y+f.size);
    }
    if(example){out.setFont('helvetica','bold');out.setFontSize(8);out.setTextColor(110,58,53);out.text('VISTA PREVIA · DATOS FICTICIOS',13,box.height-11);}
   }
   if(seq===generation&&out)out.save((by('qxPdfCode').value.trim()||'Formato').replace(/[^a-z0-9_-]+/gi,'-')+(example?'-Vista-previa':'')+'.pdf');
  }catch(e){if(seq===generation)say(e.message);}
  finally{if(seq===generation)lock(false);}
 }
 function mount(){
  const nav=by('configSubnav'),config=by('view-configuracion');if(!nav||!config||by('qxPdfEditorOpen'))return;
  const button=el('button','Editor de PDF');button.type='button';button.id='qxPdfEditorOpen';button.hidden=true;nav.append(button);
  dlg=el('dialog');dlg.id='qxPdfEditor';dlg.setAttribute('aria-labelledby','qxPdfEditorTitle');
  dlg.innerHTML='<header><h3 id="qxPdfEditorTitle">Editor de PDF</h3><button type="button" id="qxPdfClose" class="btn soft">Cerrar</button></header><p id="qxPdfEditorStatus" role="status"></p><div class="qx-pdf-layout"><section class="qx-pdf-controls"><div class="qx-pdf-toolbar"><label>Plantillas guardadas<select id="qxPdfFiles"></select></label><button type="button" id="qxPdfNew" class="btn soft">Nuevo</button></div><label>Título<input id="qxPdfTitle" maxlength="100"></label><div class="qx-pdf-toolbar"><label>Código<input id="qxPdfCode" maxlength="40"></label><label>Versión<input id="qxPdfVersion" maxlength="20"></label></div><label>Fecha de publicación<input id="qxPdfIssued" type="date"></label><label>PDF institucional en blanco<input id="qxPdfFile" type="file" accept=".pdf,application/pdf"></label><small>Sin datos de pacientes · hasta 2 MB y 6 páginas.</small><div class="qx-pdf-toolbar"><label>Campo<select id="qxPdfField"></select></label><button type="button" id="qxPdfAdd" class="btn soft">Agregar campo</button></div><fieldset id="qxPdfInspector" hidden><legend>Campo seleccionado</legend><div class="qx-pdf-numeric"><label>Izquierda %<input id="qxPdfX" type="number" step="0.1"></label><label>Arriba %<input id="qxPdfY" type="number" step="0.1"></label><label>Ancho %<input id="qxPdfW" type="number" step="0.1"></label><label>Alto %<input id="qxPdfH" type="number" step="0.1"></label><label>Tamaño pt<input id="qxPdfSize" type="number" step="1"></label></div><label>Texto personalizado<input id="qxPdfLabel" maxlength="65"></label><button type="button" id="qxPdfRemove" class="btn soft">Quitar campo</button></fieldset></section><section class="qx-pdf-view"><label>Página<select id="qxPdfPage"></select></label><div class="qx-pdf-paper"><canvas id="qxPdfCanvas" width="1" height="1"></canvas><div id="qxPdfLayers"></div></div></section></div><footer><button type="button" id="qxPdfBlank" class="btn soft">Descargar sin datos</button><button type="button" id="qxPdfPreview" class="btn soft">PDF de prueba</button><button type="button" id="qxPdfSave" class="btn">Guardar plantilla</button></footer>';
  document.body.append(dlg);view=0;
  by('qxPdfField').replaceChildren(...Object.entries(fields).map(([k,v])=>new Option(v,k)));
  new MutationObserver(()=>{button.hidden=!isSuperAdmin();if(button.hidden&&dlg.open)dlg.close();}).observe(config,{attributes:true,attributeFilter:['class']});
  button.onclick=async()=>{if(!isSuperAdmin())return;++view;start();dlg.showModal();lock(false);try{await list()}catch(e){say(e.message)};};
  by('qxPdfClose').onclick=()=>dlg.close();
  dlg.onclose=()=>{if(!dlg.open){++view;dispose();lock(false);}};
  by('qxPdfFiles').onchange=e=>void load(e.target.value);
  by('qxPdfNew').onclick=()=>{view++;by('qxPdfFiles').value='';start();};
  by('qxPdfPage').onchange=e=>{page=Number(e.target.value)||1;active='';updateInspector();void paint();};
  by('qxPdfAdd').onclick=add;
  by('qxPdfRemove').onclick=()=>{draft.fields=draft.fields.filter(f=>f.id!==active);active='';updateInspector();layers();};
  for(const id of Object.values(props))by(id).addEventListener('change',applyInspector);
  for(const id of Object.values(headers))by(id).addEventListener('input',layers);
  by('qxPdfFile').onchange=async e=>{
   const file=e.target.files?.[0],now=view;if(!file)return;
   if(file.size>sizeLimit||!file.name.toLowerCase().endsWith('.pdf')){say('Selecciona un PDF de hasta 2 MB.');return;}
   if(source&&draft.fields.length&&!window.confirm('¿Reemplazar el PDF en este borrador? Se conservan los campos de las páginas que existan.')){e.target.value='';return;}
   lock(true);pendingFile=null;
   try{
    const data=new Uint8Array(await file.arrayBuffer());if(now!==view||!dlg.open)return;
    const content=Array.from(data.subarray(0,5),x=>String.fromCharCode(x)).join('');if(content!=='%PDF-')throw Error('El archivo no es un PDF válido.');
    if(!await openBytes(data.slice()))return;
    let packed='';for(let i=0;i<data.length;i+=8192)packed+=String.fromCharCode(...data.subarray(i,i+8192));
    pendingFile=btoa(packed);draft.fields=draft.fields.filter(f=>f.page<=source.numPages);layers();say('PDF listo. Agrega y ubica los campos.');
   }catch(error){if(view===now&&dlg.open){resetSource();by('qxPdfCanvas').width=1;by('qxPdfLayers').replaceChildren();say(error.message);}}
   finally{if(view===now)lock(false);}
  };
  by('qxPdfPreview').onclick=()=>void exportPdf(true);by('qxPdfBlank').onclick=()=>void exportPdf(false);
  by('qxPdfSave').onclick=async()=>{
   if(busy||!source||!draft||(!draft.id&&!pendingFile)){say('Carga un PDF antes de guardar.');return;}
   const data=Object.fromEntries(Object.entries(headers).map(([k,id])=>[k,by(id).value.trim()]));
   if(!data.title||!data.code||!data.version){say('Completa título, código y versión.');return;}
   const current=view;lock(true);
   try{
    const r=await api('/api/pdf-templates',{method:'POST',body:JSON.stringify({...data,id:draft.id,expectedRevision:draft.revision,fields:draft.fields,pdf:pendingFile})});
    if(view!==current||!dlg.open)return;draft.id=r.id;draft.revision=r.revision;pendingFile=null;
    await list(r.id);if(view===current&&dlg.open)say('Plantilla guardada · revisión '+r.revision);
   }catch(e){if(view===current)say(e.message);}
   finally{if(view===current)lock(false);}
  };
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',mount,{once:true});else mount();
})();
