(()=>{
'use strict';
const root=typeof window==='undefined'?globalThis:window;
const clean=x=>String(x??'').replace(/[\p{Cc}\p{Cf}]/gu,' ').trim();
const idOnly=x=>clean(x).replace(/[^a-zA-Z0-9_-]/g,'').slice(0,36);
const color=x=>/^#[a-f0-9]{6}$/i.test(x||'')?x:'#17615E';
const day=x=>/^\d{4}-\d{2}-\d{2}$/.test(x||'')?x.split('-').reverse().join('/'):clean(x);
const groups=['Medicamentos y soluciones','Insumos médico-quirúrgicos','Instrumental y elementos especiales','Suturas','Hojas de bisturí'];
const formatQuantity=new Intl.NumberFormat('es-CO',{useGrouping:false,maximumFractionDigits:6});
function build(sheet,brand={},options={}){
 const PDF=options.jsPDF||root.jspdf?.jsPDF;
 if(!PDF)throw Error('No se pudo abrir el generador de PDF.');
 if(!sheet||!Array.isArray(sheet.items)||!sheet.items.length)throw Error('La hoja no tiene insumos diligenciados.');
 const accent=color(brand.accent),ink='#172F34',steel='#435B62',line='#C8D8DA',tint=[234,243,242],M=9,gap=4;
 const raw=[];let n=0;
 function list(name,rows){
  if(!rows.length)return;raw.push({kind:'group',name});
  for(const row of rows)raw.push({kind:'item',index:++n,name:clean(row.name),unit:[...new Map([row.unit,row.presentation].map(clean).filter(Boolean).map(v=>[v.toLowerCase(),v])).values()].join(' · '),quantity:formatQuantity.format(row.quantity)});
 }
 for(const g of groups)list(g,sheet.items.filter(i=>g===i.group));
 list('Otros insumos',sheet.items.filter(i=>!groups.includes(i.group)));
 list('Insumos adicionales de Programación',sheet.extras||[]);
 function prepared(paper){
  const d=new PDF({unit:'mm',format:paper==='oficio'?[216,330]:paper==='a3'?'a3':'letter',orientation:'portrait'}),W=d.internal.pageSize.getWidth(),H=d.internal.pageSize.getHeight();
  const B=W-2*M,panel=(B-gap)/2,stops=[0,5,panel-43,panel-32,panel-24,panel-16,panel-8,panel];
  const width=col=>stops[col+1]-stops[col];
  function wrap(value,max,size,style='normal'){
   d.setFont('helvetica',style);d.setFontSize(size);return d.splitTextToSize(clean(value)||'—',max);
  }
  const headerFields=[
   [['Paciente',sheet.name],['Documento',sheet.document],['Cirugía',[day(sheet.day),sheet.hour].filter(Boolean).join(' · ')]],
   [['Especialista que opera',sheet.surgeon],['Canasta',(sheet.basket||'')+(sheet.basketVersion?' · v'+sheet.basketVersion:'')],['Quirófano',sheet.room]],
   [['Procedimiento',[sheet.principalCups?'CUPS '+clean(sheet.principalCups):'',sheet.principalProcedure||sheet.procedure].filter(Boolean).join(' · ')]]
  ];
  const plannedFields=headerFields.map(rows=>{
   const widths=rows.length===1?[B]:[B*.39,B*.35,B*.26];
   const fields=rows.map(([heading,value],i)=>({text:wrap(heading+': '+(clean(value)||'—'),widths[i]-3,7.7),width:widths[i]}));
   return {fields,height:Math.max(...fields.map(f=>f.text.length))*3.15+.55};
  });
  const headY=18+plannedFields.reduce((sum,r)=>sum+r.height,0)+2, tableTop=headY+4.6;
  const bottom=H-13,lines=raw.map(i=>{
   if(i.kind==='group'){const title=wrap(i.name,panel-4,7.45,'bold');return {...i,title,height:Math.max(4.3,1.4+title.length*3.05)};}
   const primary=wrap(i.name,width(1)-2.2,7.65),unit=wrap(i.unit,width(2)-1.8,7.0);
   const num=wrap(i.quantity,width(3)-1.5,7.6,'bold');
   return {...i,primary,unit,num,height:Math.max(4.0,1.05+2.95*Math.max(primary.length,unit.length,num.length))};
  });
  const faces=[];let page=[],col=[],space=bottom-tableTop,group=null;
  function nextColumn(){
   page.push(col);col=[];space=bottom-tableTop;
   if(page.length===2){faces.push(page);page=[];}
  }
  function add(r){col.push(r);space-=r.height;}
  for(let i=0;i<lines.length;i++){
   const r=lines[i];
   if(r.kind==='group'){
    if(col.length&&space<r.height+(lines[i+1]?.height||0))nextColumn();
    group=r;add(r);
   }else{
    if(col.length&&space<r.height){
     nextColumn();if(group)add(group);
    }
    add(r);
   }
  }
  if(col.length)page.push(col);if(page.length)faces.push(page);
  return {d,W,H,B,panel,stops,width,headY,tableTop,plannedFields,faces,paper,wrap};
 }
 let m=prepared('carta');
 if(m.faces.length>2){
  const oficio=prepared('oficio');
  if(oficio.faces.length<m.faces.length)m=oficio;
  if(m.faces.length>2){const a3=prepared('a3');if(a3.faces.length<m.faces.length)m=a3;}
 }
 const {d,W,H,B,panel,stops,width,headY,tableTop,plannedFields,faces,paper,wrap}=m;
 const brandName=clean(brand.name||'QX360'),format=sheet.format||{};
 function write(value,x,y,size,fill=ink,style='normal',align='left'){
  d.setFont('helvetica',style);d.setFontSize(size);d.setTextColor(fill);d.text(value,x,y,{align,lineHeightFactor:1.07});
 }
 function header(){
  d.setDrawColor(accent);d.setLineWidth(.4);d.line(M,6.5,W-M,6.5);
  let x=M;
  if(/^data:image\/(png|jpeg);base64,[a-zA-Z0-9+/=]+$/.test(brand.logo||'')){
   try{const p=d.getImageProperties(brand.logo),ratio=Math.min(14/p.width,6/p.height);d.addImage(brand.logo,p.fileType,M,7.5,p.width*ratio,p.height*ratio);x=M+16;}catch{}
  }
  write(wrap(brandName,W/2-25-x,8.2,'bold')[0],x,10.1,8.2,accent,'bold');
  write(wrap(clean(sheet.site||'Sede'),W/2-25-x,7)[0],x,13.2,7,steel);
  write('Hoja de gasto',W/2,12.1,11.5,ink,'bold','center');
  const version=format.version&&clean(format.version).toLowerCase()!=='borrador'?'v. '+clean(format.version):'Borrador';
  write(wrap([clean(format.code)||'Código por asignar',version].join(' · '),54,7.15).slice(0,2),W-M,9.9,7.15,steel,'normal','right');
  if(format.publishedDate)write('Publicación '+day(format.publishedDate),W-M,14.1,7.05,steel,'normal','right');
  d.setDrawColor(line);d.setLineWidth(.25);d.line(M,15.6,W-M,15.6);
  let y=18;
  for(const row of plannedFields){
   let dx=M;
   for(const f of row.fields){
    write(f.text,dx+1,y,7.7);
    dx+=f.width;
   }
   y+=row.height;
  }

 }
 function drawColumn(entries,x){
  d.setFillColor(accent);d.rect(x,headY,panel,4.6,'F');
  for(const [i,title] of ['#','Insumo','Unidad','E','A','D','T'].entries()){
   const centered=i!==1;
   write(title,x+stops[i]+(centered?width(i)/2:1),headY+3.15,7.2,'#FFFFFF','bold',centered?'center':'left');
  }
  let y=tableTop,alternate=false;
  for(const r of entries){
   d.setDrawColor(line);d.setLineWidth(.18);
   if(r.kind==='group'){
    d.setFillColor(...tint);d.rect(x,y,panel,r.height,'FD');
    write(r.title,x+1.4,y+2.75,7.45,accent,'bold');
   }else{
    if(alternate){d.setFillColor(248,251,251);d.rect(x,y,panel,r.height,'F');}
    d.rect(x,y,panel,r.height);for(const edge of stops.slice(1,-1))d.line(x+edge,y,x+edge,y+r.height);
    write(String(r.index),x+width(0)/2,y+2.85,7.1,steel,'normal','center');
    write(r.primary,x+stops[1]+1,y+2.85,7.65);
    write(r.unit,x+stops[2]+width(2)/2,y+2.85,7,steel,'normal','center');
    write(r.num,x+stops[3]+width(3)/2,y+2.85,7.6,ink,'bold','center');
    alternate=!alternate;
   }
   y+=r.height;
  }
 }
 for(const [idx,columns] of faces.entries()){
  if(idx)d.addPage();header();
  for(const [k,rows] of columns.entries())drawColumn(rows,M+k*(panel+gap));
  d.setDrawColor(line);d.setLineWidth(.24);d.line(M,H-11,W-M,H-11);
  write('E = Entregado   ·   A = Adición   ·   D = Devuelto   ·   T = Total',M,H-8.2,7.15,ink,'bold');
  write(options.example?'QX360 · Datos ficticios. Formato de ejemplo, no aprobado.':'QX360 · Uso interno · Contiene datos del paciente.',M,H-4.8,7.0,steel);
  write((paper==='oficio'?'Oficio 216 × 330 mm':paper==='a3'?'A3':'Carta')+' · '+(faces.length===2?'Doble faz · ':'')+(idx+1)+' de '+faces.length,W-M,H-4.8,7.0,steel,'normal','right');
 }
 return d;
}
root.QxBasketExpensePdf={build,download:(sheet,brand)=>build(sheet,brand).save('QX360_Hoja_de_gasto_'+(idOnly(sheet.id)||'interno')+'.pdf')};
})();
