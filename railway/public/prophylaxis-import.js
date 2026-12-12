(function(root){
 'use strict';
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().trim().replace(/[^A-Z0-9]+/g,' ').trim();
 const aliases={
  'CUPS / GRUPO':['CUPS','CÓDIGO CUPS','CÓDIGO DEL PROCEDIMIENTO','GRUPO CUPS'],
  'ESPECIALIDAD':['SERVICIO','ESPECIALIDAD QUIRÚRGICA'],
  'PROCEDIMIENTO':['DESCRIPCIÓN','DESCRIPCIÓN DEL PROCEDIMIENTO','NOMBRE DEL PROCEDIMIENTO'],
  'TÉRMINOS SIMILARES / SINÓNIMOS':['SINÓNIMOS','TÉRMINOS SIMILARES'],
  'ANTIBIÓTICO PRIMERA ELECCIÓN':['ANTIBIÓTICO','MEDICAMENTO','ANTIBIÓTICO DE PRIMERA ELECCIÓN'],
  'DOSIS ADULTO':['DOSIS','DOSIS EN ADULTOS'],
  'MOMENTO ADMINISTRACIÓN':['MOMENTO','MOMENTO DE ADMINISTRACIÓN','TIEMPO'],
  'AJUSTES / CONSIDERACIONES':['OBSERVACIONES','CONSIDERACIONES','AJUSTES'],
  'FUENTE DOCUMENTAL':['FUENTE','REFERENCIA','DOCUMENTO FUENTE'],
  'VERSIÓN':['VERSION DEL PROTOCOLO'],
  'DILUCIÓN (FARMACIA)':['DILUCIÓN'],'ADMINISTRACIÓN (FARMACIA)':['ADMINISTRACIÓN','VÍA DE ADMINISTRACIÓN'],
  'INTERACCIONES (FARMACIA)':['INTERACCIONES'],'EFECTOS ADVERSOS (FARMACIA)':['EFECTOS ADVERSOS']
 };
 function read(buf,xlsx,fields){
  const wb=xlsx.read(buf,{type:'array',raw:true,sheetRows:522});
  const keys=Object.fromEntries(fields.flatMap(k=>[k,...(aliases[k]||[])].map(name=>[norm(name),k])));
  const rows=[],errors=[],found=[];let total=0;
  for(const sheet of wb.SheetNames){
   const ws=wb.Sheets[sheet],matrix=xlsx.utils.sheet_to_json(ws,{header:1,raw:true,blankrows:true,defval:''});
   const indexes=matrix.slice(0,20).map(r=>r.map(x=>keys[norm(x)]||''));
   const at=indexes.findIndex(r=>r.includes('PROCEDIMIENTO')&&r.includes('ESPECIALIDAD'));
   if(at<0)continue;
   const columns=indexes[at];found.push(sheet);
   if(new Set(columns.filter(Boolean)).size!==columns.filter(Boolean).length){errors.push(sheet+': hay columnas equivalentes repetidas.');continue;}
   const origin=xlsx.utils.decode_range(ws['!ref']||'A1').s;
   for(let i=at+1;i<matrix.length;i++){
    const line=matrix[i],item={};let formulas=false;
    columns.forEach((k,j)=>{
     if(!k)return;
     const cell=ws[xlsx.utils.encode_cell({r:origin.r+i,c:origin.c+j})];
     if(cell?.f||cell?.F)formulas=true;
     const v=line[j];
     item[k]=k==='CUPS / GRUPO'&&typeof v==='number'&&Number.isSafeInteger(v)&&v>0?String(v).padStart(6,'0'):String(v??'').trim();
    });
    if(!formulas&&!Object.values(item).some(Boolean))continue;
    if(++total>500)throw Error('Máximo 500 filas por archivo. Divide la carga.');
    const where=sheet+' · fila '+(origin.r+i+1);
    if(formulas){errors.push(where+': pega solo valores, no fórmulas.');continue;}
    if(!item.PROCEDIMIENTO||!item.ESPECIALIDAD){errors.push(where+': faltan procedimiento o especialidad.');continue;}
    if(Object.values(item).some(v=>v.length>5000)){errors.push(where+': un campo supera 5.000 caracteres.');continue;}
    rows.push({item,where});
   }
  }
  if(!found.length)throw Error('No encontré una hoja con las columnas Procedimiento y Especialidad.');
  if(!rows.length&&!errors.length)throw Error('El archivo no tiene filas para importar.');
  return {rows,errors};
 }
 function template(xlsx,fields){
  const wb=xlsx.utils.book_new(),sheet=xlsx.utils.aoa_to_sheet([fields]);
  sheet['!cols']=fields.map(x=>({wch:Math.min(36,Math.max(16,x.length+2))}));
  xlsx.utils.book_append_sheet(wb,sheet,'Profilaxis');
  xlsx.writeFile(wb,'Plantilla_catalogo_profilaxis.xlsx');
 }
 root.QxProphylaxisImport={read,template};
 if(typeof module!=='undefined')module.exports=root.QxProphylaxisImport;
})(globalThis);
