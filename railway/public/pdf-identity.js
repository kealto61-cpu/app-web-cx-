/* Branding for downloadable jsPDF documents. The QR and bearer code remain intact. */
(()=>{
 'use strict';
 const rgb=(value,fallback)=>/^#[a-f0-9]{6}$/i.test(value||'')?[1,3,5].map(i=>parseInt(value.slice(i,i+2),16)):fallback;
 const blend=(a,r)=>a.map(value=>Math.round(value*r+255*(1-r)));
 const clip=(x,min,max)=>Math.min(max,Math.max(min,x));
 const scale=(value,min,max,fallback)=>Number.isFinite(value)?clip(value,min,max):fallback;
 function identity(source=globalThis.QxProgramChrome?.brand?.()||{}){
  const accent=rgb(source.accent,[23,97,94]),ink=rgb(source.text,[32,54,56]),background=rgb(source.background,[242,247,247]);
  return {name:String(source.name||'Servicio de Cirugía').trim().slice(0,100),accent,ink,background,line:blend(accent,.3),font:['georgia','times'].includes(source.font)?'times':source.font==='courier'?'courier':'helvetica',cssFont:{georgia:'Georgia, serif',arial:'Arial, sans-serif',system:'system-ui, sans-serif',segoe:'Segoe UI, system-ui, sans-serif',verdana:'Verdana, Geneva, sans-serif',tahoma:'Tahoma, Arial, sans-serif',trebuchet:'Trebuchet MS, Arial, sans-serif',times:'Times New Roman, Times, serif',courier:'Courier New, Courier, monospace'}[source.font]||'Arial, sans-serif',
   headings:scale(source.headingSize,16,25,19),body:scale(source.bodySize,12,16,13),logoWidth:scale(source.logoWidth,68,170,108),
   logo:typeof source.logo?.base64==='string'&&source.logo.base64.length<=350000&&/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(source.logo.base64)?'data:image/png;base64,'+source.logo.base64:''};
 }
 function drawLogo(doc,brand,x,y,maxWidth,maxHeight,{center=false}={}){
  if(!brand.logo)return 0;
  try{
   const {width,height}=doc.getImageProperties(brand.logo);
   if(!(width>0&&height>0))return 0;
   const fit=Math.min(maxWidth/width,maxHeight/height);
   doc.addImage(brand.logo,'PNG',center?x-width*fit/2:x,y,width*fit,height*fit,'brand-logo','FAST');
   return width*fit;
  }catch{return 0}
 }
 function fitLine(doc,text,maxW,fontSize){const t=String(text||'');doc.setFontSize(fontSize);const w=doc.getTextWidth(t);if(w>maxW)doc.setFontSize(Math.max(5,fontSize*maxW/w));return t}
 function brandedLabel(doc,brand,value,x,y,options={}){
  const content=String(value??''),align=options.align||'left',variant=options.variant||'normal';
  const nominal=options.size||10,maxW=options.maxWidth||100,ink=options.ink||brand.ink;
  doc.setFont(brand.font,variant);doc.setTextColor(...ink);
  if(typeof document==='undefined'){
   doc.text(fitLine(doc,content,maxW,nominal),x,y,{align});return;
  }
  const canvas=document.createElement('canvas'),context=canvas.getContext('2d');
  if(!context||!content){doc.text(fitLine(doc,content,maxW,nominal),x,y,{align});return}
  const pxPerMm=9,perPt=25.4/72*pxPerMm;
  const font=(size)=>(variant==='bold'?'700 ':variant==='italic'?'italic ':'')+(size*perPt)+'px '+brand.cssFont;
  context.font=font(nominal);
  const measure=context.measureText(content).width;
  const size=Math.min(nominal,nominal*(maxW*pxPerMm-3)/Math.max(1,measure));
  context.font=font(size);
  canvas.width=Math.ceil(context.measureText(content).width)+3;
  canvas.height=Math.ceil(size*perPt*1.55);
  const baseline=Math.ceil(size*perPt*1.1);
  context.font=font(size);context.fillStyle='rgb('+ink.join(',')+')';context.textBaseline='alphabetic';context.fillText(content,0,baseline);
  const width=canvas.width/pxPerMm,x0=align==='center'?x-width/2:x;
  try{
   doc.addImage(canvas,'PNG',x0,y-baseline/pxPerMm,width,canvas.height/pxPerMm,undefined,'FAST');
   doc.setFontSize(size);doc.text(content,x,y,{align,renderingMode:'invisible'});
  }catch{doc.text(fitLine(doc,content,maxW,nominal),x,y,{align})}
 }
 function tokenCards(doc,rows,qr,date,brand=identity()){
  const stamp=String(date??'').split('-').reverse().join('-'),w=92,h=64;
  rows.forEach((p,i)=>{
   if(i>0&&i%8===0)doc.addPage();
   const index=i%8,x=10+(index%2)*98,y=12+Math.floor(index/2)*69;
   doc.setDrawColor(...brand.line);doc.roundedRect(x,y,w,h,2,2);
   doc.setFillColor(...brand.background);doc.roundedRect(x,y,w,10,2,2,'F');
   doc.setDrawColor(...brand.accent);doc.setLineWidth(.5);doc.line(x+3,y+10,x+w-3,y+10);
   const logo=drawLogo(doc,brand,x+4,y+1.2,Math.min(24,brand.logoWidth/4.2),7.5),left=x+4+(logo?logo+2:0);
   doc.setTextColor(...brand.ink);doc.setFont(brand.font,'bold');
   brandedLabel(doc,brand,brand.name,left,y+6.5,{size:brand.headings/1.85,maxWidth:w-(left-x)-4,variant:'bold'});
   brandedLabel(doc,brand,'SEGUIMIENTO QUIRÚRGICO',x+4,y+14,{size:7.5,ink:brand.accent,variant:'bold'});
   doc.setTextColor(...brand.ink);doc.setFont(brand.font,'normal');doc.setFontSize(6);
   brandedLabel(doc,brand,(p.codigo?p.codigo+' · ':'')+stamp,x+4,y+18,{size:6});
   brandedLabel(doc,brand,'Paciente: '+String(p.paciente||'Paciente'),x+4,y+23,{maxWidth:82,size:brand.body*.63,variant:'bold'});
   brandedLabel(doc,brand,'Documento: '+String(p.documento||'—')+'   ·   Edad: '+(p.edad?String(p.edad)+' años':'—'),x+4,y+28,{maxWidth:82,size:brand.body*.54});
   brandedLabel(doc,brand,'TOKEN',x+40,y+35,{size:7.5,ink:brand.accent,variant:'bold'});
   const token=String(p.token??'');brandedLabel(doc,brand,token,x+40,y+43,{maxWidth:48,size:10,ink:brand.accent,variant:'bold'});
   doc.addImage(qr,'PNG',x+4,y+32,31,31,'tracking-general','FAST');
   doc.setTextColor(...brand.ink);doc.setFont(brand.font,'normal');doc.setFontSize(6);
   brandedLabel(doc,brand,'Escanee el QR general e ingrese',x+40,y+50,{size:6});
   brandedLabel(doc,brand,'este token de seguimiento.',x+40,y+54,{size:6});
   brandedLabel(doc,brand,'Uso exclusivo del acompañante.',x+40,y+60,{size:6,variant:'italic'});
  });
  return doc;
 }
 function generalQr(doc,qr,brand=identity()){
  doc.setDrawColor(...brand.accent);doc.setLineWidth(.8);doc.line(18,51,192,51);
  const hasLogo=drawLogo(doc,brand,105,12,Math.min(68,brand.logoWidth/2.3),16,{center:true});
  doc.setFont(brand.font,'bold');doc.setTextColor(...brand.ink);
  brandedLabel(doc,brand,brand.name,105,hasLogo?36:29,{align:'center',size:brand.headings,maxWidth:166,variant:'bold'});
  brandedLabel(doc,brand,'Seguimiento del proceso quirúrgico',105,46,{align:'center',size:15,maxWidth:166,ink:brand.accent,variant:'bold'});
  doc.addImage(qr,'PNG',40,65,130,130,'tracking-general','FAST');
  doc.setTextColor(...brand.ink);doc.setFont(brand.font,'normal');doc.setFontSize(brand.body);
  brandedLabel(doc,brand,'Escanee el código QR e ingrese el token de seguimiento',105,215,{align:'center',size:brand.body,maxWidth:175});
  brandedLabel(doc,brand,'entregado por el personal de cirugía.',105,222,{align:'center',size:brand.body,maxWidth:175});
  return doc;
 }
 globalThis.QxPdfIdentity={identity,drawLogo,fitLine,brandedLabel,tokenCards,generalQr};
})();
