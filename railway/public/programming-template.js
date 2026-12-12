/* Local rendering: no order/patient data is sent to the PDF asset provider. */
(() => {
 "use strict";
 const string=v=>String(v??'').replace(/[\u0000-\u001f]/g,' ').trim().slice(0,1200);
 const proportionalWidths=(labels,total)=>{
  const weight=labels.map(x=>/procedimiento|observaci|recursos/i.test(x)?2.15:/paciente|especialista/i.test(x)?1.45:1);
  const sum=weight.reduce((a,b)=>a+b,0);return weight.map(w=>w*total/sum);
 };
 async function printInstitutional(model,format,{isCurrent=()=>true}={}){
  if(!format?.template?.base64)throw Error('No hay una plantilla institucional.');
  if(typeof ensurePdfReader!=='function'||!window.jspdf?.jsPDF)throw Error('El motor PDF no está disponible.');
  const t=format.template,parser=await ensurePdfReader();
  parser.GlobalWorkerOptions.workerSrc='https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js';
  const bytes=Uint8Array.from(atob(t.base64),c=>c.charCodeAt(0));
  const task=parser.getDocument({data:bytes,isEvalSupported:false,disableFontFace:false,stopAtErrors:true,maxImageSize:4000000});
  let canvas;
  try{
   const source=await task.promise;
   if(source.numPages!==1)throw Error('Sube un formato PDF de una sola página.');
   const page=await source.getPage(1),box=page.getViewport({scale:1});
   if(box.width<210||box.height<210||box.width>1700||box.height>1700)throw Error('Seleccione una plantilla con dimensiones de hoja válidas.');
   const screen=page.getViewport({scale:Math.min(2,1600/Math.max(box.width,box.height))});
   canvas=document.createElement('canvas');canvas.width=Math.ceil(screen.width);canvas.height=Math.ceil(screen.height);
   const context=canvas.getContext('2d',{alpha:false});if(!context)throw Error('No se pudo preparar la plantilla.');
   await page.render({canvasContext:context,viewport:screen}).promise;
   if(!isCurrent())return;
   const scale=25.4/72,w=box.width*scale,h=box.height*scale;
   const options={unit:'mm',format:[w,h],orientation:w>h?'landscape':'portrait',compress:true};
   const pdf=new window.jspdf.jsPDF(options),x=Number(t.left??10),end=h-Number(t.bottom??12),tableW=w-Number(t.right??10)-x,top=Number(t.top??38);
   const cols=proportionalWidths(model.head,tableW);
   if(tableW<90||end-top<45||cols.some(c=>c<7))throw Error('Ajuste los márgenes o reduzca las columnas para que quepa el programa.');
   const background=canvas.toDataURL('image/jpeg',.9);
   let y,first=true;
   const generatePage=name=>{
    if(!first)pdf.addPage([w,h],options.orientation);first=false;
    pdf.addImage(background,'JPEG',0,0,w,h,'template','FAST');
    y=top;pdf.setTextColor(23,35,56);pdf.setFont('helvetica','bold');pdf.setFontSize(11);
    const heading=[model.title,model.date,name].filter(Boolean).map(string).join(' · ');
    const lines=pdf.splitTextToSize(heading,tableW);pdf.text(lines,x,y+4);y+=lines.length*4.5+2;
    pdf.setFont('helvetica','normal');pdf.setFontSize(8);
    const identifying=[model.institution,model.code&&'Código '+model.code,model.version&&'Versión '+model.version,model.publishedDate&&'Publicación '+model.publishedDate].filter(Boolean).map(string).join(' · ');
    if(identifying){const lines=pdf.splitTextToSize(identifying,tableW);pdf.text(lines,x,y+3);y+=lines.length*3.7+1}
    if(model.issueLabel){pdf.setFont('helvetica','bold');pdf.text(string(model.issueLabel),x,y+3);y+=5;pdf.setFont('helvetica','normal');}
    if(model.confidential){pdf.text('Documentación confidencial · Uso interno',x,y+3);y+=5}
    drawLine(model.head,true);
    if(end-y<7)throw Error('No queda espacio para filas. Ajuste los márgenes o reduzca el encabezado.');
   };
   const rowLines=(row,header)=>{
    pdf.setFont('helvetica',header?'bold':'normal');pdf.setFontSize(8);
    return cols.map((c,i)=>pdf.splitTextToSize(string(row[i])||'-',c-2.8));
   };
   function drawLine(row,header=false,section='',continuation=null){
    const lines=continuation??rowLines(row,header),remaining=Math.max(1,...lines.map(a=>a.length));
    const max=Math.max(0,Math.floor((end-y-3)/3.8));
    if(!header&&!max){generatePage(section);return drawLine(row,header,section,lines)}
    const pagesize=header?remaining:Math.min(remaining,max),height=pagesize*3.8+2.8;
    let col=x;pdf.setFont('helvetica',header?'bold':'normal');pdf.setFontSize(8);pdf.setDrawColor(176,188,204);
    for(let i=0;i<cols.length;i++){
     if(header){pdf.setFillColor(238,242,248);pdf.rect(col,y,cols[i],height,'FD')}else{pdf.setFillColor(255,255,255);pdf.rect(col,y,cols[i],height,'FD')}
     if(lines[i].length)pdf.text(lines[i].slice(0,pagesize),col+1.4,y+3.5);
     col+=cols[i];
    }
    y+=height;
    if(!header&&pagesize<remaining){generatePage(section);return drawLine(row,false,section,lines.map(a=>a.slice(pagesize)))}
   }
   for(const section of model.sections){
    generatePage(section.name);
    if(!section.rows.length){pdf.setFontSize(9);pdf.text(model.confidential?'Sin pacientes programados.':'Sin bloques registrados.',x,y+5)}
    for(const r of section.rows)drawLine(r,false,section.name);
   }
   if(model.notes?.length){
    pdf.setFont('helvetica','normal');pdf.setFontSize(8);
    const noteLines=model.notes.flatMap((n)=>pdf.splitTextToSize(string(n),tableW));
    if(y+6+noteLines.length*4>end)generatePage('Datos de solicitud');
    for(const line of noteLines){if(y+6>end)generatePage('Datos de solicitud');y+=4;pdf.text(line,x,y);}
   }
   if(isCurrent())pdf.save((model.confidential?'Programa-quirurgico-':model.notes?.length?'Solicitud-de-compra-':'Malla-especialistas-')+string(model.date).replace(/[^a-z0-9]+/gi,'-')+'.pdf');
  }finally{
   if(canvas){canvas.width=1;canvas.height=1}
   await task.destroy().catch(()=>{});
  }
 }
 window.QxProgramPrintTemplate=printInstitutional;
})();
