(()=>{
 'use strict';
 const inventory=[['name','Insumo',140],['unit','Unidad',40],['required','Cantidad esperada',20]];
 const devices=[['label','Elemento',140],['kind','Tipo',30],['code','Activo fijo o placa',60],['brand','Marca',80],['model','Modelo',80],['serial','Serie',100],['location','Ubicación exacta',140],['preventive','Último preventivo',10],['provider','Realizado por',150],['notes','Observaciones',400]];
 const norm=x=>String(x??'').trim().normalize('NFKC').toLocaleLowerCase('es');
 const schema=o=>o.tech?devices:inventory;
 const sheetName=o=>o.tech?'Dispositivos':'Inventario';
 const meta=o=>['QX360-v1',sheetName(o),o.site.id,o.area.id,o.revision||'-',...o.rows.map(r=>r.id+'/'+(r.revision||0)).sort()];
 function download(x,o,empty){
  const cols=schema(o),book=x.utils.book_new();
  const data=[cols.map(c=>c[1])];
  if(!empty)for(const row of o.rows)data.push(cols.map(([key])=>row[key]??''));
  const page=x.utils.aoa_to_sheet(data);
  page['!cols']=cols.map(([k,name])=>({wch:Math.max(name.length+6,['name','provider','label','notes'].includes(k)?36:22)}));
  // Blank text cells preserve leading zeros when a plate or serial number is typed in Excel.
  for(let j=0;j<cols.length;j++)if(['code','serial','preventive'].includes(cols[j][0])){
   for(let i=1;i<=500;i++){
    const pos=x.utils.encode_cell({r:i,c:j});
    page[pos]??={t:'s',v:''};page[pos].z='@';
   }
  }
  if(o.tech)page['!ref']='A1:J501';
  x.utils.book_append_sheet(book,page,sheetName(o));
  const guide=x.utils.aoa_to_sheet([
   ['QX360 · '+sheetName(o)],[o.site.name+' · '+o.area.label],
   ['Usa una fila por referencia. Conserva las hojas y los encabezados. No utilices fórmulas.'],
   [o.tech?'Tipos: EQUIPO, FIJO o INSUMO. El nombre y el tipo son obligatorios. Hasta 500 por área.':'Indica insumo, unidad y cantidad esperada. Hasta 100 referencias por área.'],
   [o.tech?'Usa la placa para identificar cada equipo. Sin placa se compara por nombre.':'La coincidencia por insumo y unidad actualiza la cantidad esperada.'],
   [o.tech?'Fecha del último preventivo en AAAA-MM-DD y nombre de quien lo realizó. Adjunta la foto en la ficha.':'Usa cantidades de 0 a 10000000. Esta hoja no reemplaza el conteo firmado.'],
   ['Las filas omitidas no se eliminan. Revisa los cambios antes de confirmar en QX360.']
  ]);
  guide['!cols']=[{wch:115}];x.utils.book_append_sheet(book,guide,'Guía');
  x.utils.book_append_sheet(book,x.utils.aoa_to_sheet(meta(o).map(v=>[v])),'Control');
  book.Workbook={Sheets:book.SheetNames.map(name=>({name,Hidden:name==='Control'?1:0}))};
  x.writeFile(book,(empty?'Plantilla_':'Base_')+sheetName(o)+'_'+o.area.label.replace(/[^a-z0-9_-]/gi,'_')+'.xlsx');
 }
 function parse(x,book,o){
  const sheet=book.Sheets[sheetName(o)],ctrl=book.Sheets.Control,cols=schema(o),max=o.tech?500:100;
  if(!sheet||!ctrl)throw Error('Usa la plantilla de '+sheetName(o)+' descargada en esta área.');
  const expected=meta(o);
  if(expected.some((v,i)=>ctrl['A'+(i+1)]?.v!==v)||ctrl['A'+(expected.length+1)]?.v)throw Error('La base corresponde a otra sede, área o versión. Descarga la base actual.');
  const range=x.utils.decode_range(sheet['!fullref']||sheet['!ref']||'A1');
  if(range.e.r>max||range.e.c>=cols.length)throw Error('Conserva las columnas originales y usa máximo '+max+' filas.');
  const cell=(r,c)=>sheet[x.utils.encode_cell({r,c})];
  if(cols.some(([,title],j)=>cell(0,j)?.f||cell(0,j)?.v!==title))throw Error('Conserva los encabezados originales.');
  const key=r=>o.tech?(r.code?'placa:'+norm(r.code):'nombre:'+norm(r.label)):JSON.stringify([norm(r.name),norm(r.unit)]);
  const indexed=new Map(),seen=new Set(),changes=[];
  for(const r of o.rows){const k=key(r);indexed.set(k,indexed.has(k)?null:r)}
  let added=0;
  for(let i=1;i<=range.e.r;i++){
   const row={},bad=msg=>{throw Error('Fila '+(i+1)+' · '+msg)};
   for(const [j,[k,title,length]] of cols.entries()){
    const c=cell(i,j);
    if(c?.f||c?.F||c?.t==='e'||c?.t==='b')bad('Usa valores válidos sin fórmulas en '+title+'.');
    let v=c?.v??'';
    if(k==='preventive'&&typeof v==='number'){
     const d=x.SSF.parse_date_code(v,{date1904:!!book.Workbook?.WBProps?.date1904});
     if(!d)bad('Revisa la fecha.');
     v=[d.y,String(d.m).padStart(2,'0'),String(d.d).padStart(2,'0')].join('-');
    }
    if((k==='serial'||k==='code')&&typeof v==='number'){
     if(!Number.isSafeInteger(v)||v<0)bad('Usa texto para la placa o serie.');
     v=c.w||String(v);
    }
    v=String(v).trim();
    if(v.length>length||/[\x00-\x1f\x7f]/.test(v))bad('Revisa '+title+' (máximo '+length+' caracteres).');
    row[k]=v;
   }
   if(!Object.values(row).some(Boolean))continue;
   if(o.tech){
    row.kind=({'equipo movible':'EQUIPO','instalación fija':'FIJO'})[norm(row.kind)]||row.kind.toUpperCase();
    if(!row.label||!['FIJO','EQUIPO','INSUMO'].includes(row.kind))bad('Escribe el elemento y su tipo (EQUIPO, FIJO o INSUMO).');
    if(row.preventive&&!/^\d{4}-\d{2}-\d{2}$/.test(row.preventive))bad('Usa AAAA-MM-DD para el preventivo.');
   }else{
    if(!row.name||!row.unit||!/^\d+([.,]\d+)?$/.test(row.required))bad('Completa insumo, unidad y cantidad esperada.');
    row.required=Number(row.required.replace(',','.'));
    if(row.required>1e7)bad('Cantidad fuera de rango.');
   }
   const k=key(row),old=indexed.get(k);
   if(old===null)bad('Hay placas repetidas. Revisa las fichas manualmente.');
   if(seen.has(k))bad('El registro está repetido en el archivo.');
   seen.add(k);
   if(o.tech&&!!row.provider!==!!row.preventive)bad('Completa la fecha del preventivo y quién lo realizó.');
   if(old){
    if(o.tech)for(const [name] of cols)if(!row[name])row[name]=old[name]||'';
    if(cols.every(([name])=>(old[name]??'')===row[name]))continue;
    row.id=old.id;if(o.tech)row.revision=old.revision;
   }else added++;
   changes.push(row);
  }
  if(o.rows.length+added>max)throw Error('Se superarían '+max+' registros activos en esta área.');
  if(!seen.size)throw Error('La plantilla está vacía.');
  const updates=new Map(changes.filter(r=>r.id).map(r=>[r.id,r]));
  const merged=o.rows.map(r=>updates.get(r.id)||r).concat(changes.filter(r=>!r.id));
  return {changes,added,rows:o.tech?changes:merged};
 }
 function mount(host,o){
  const make=(tag,label)=>{const el=document.createElement(tag);if(label)el.textContent=label;return el};
  const box=make('div'),actions=make('div'),file=make('input'),status=make('p'),preview=make('div');
  box.className='qx-bulk';actions.className='qx-bulk-actions';file.type='file';file.hidden=true;file.accept='.xlsx';
  status.setAttribute('role','status');
  const button=(title,fn)=>{const b=make('button',title);b.type='button';b.className='btn soft sm';b.onclick=fn;return b};
  const run=async fn=>{try{if(!window.XLSX)throw Error('Actualiza la página para cargar Excel.');await fn(window.XLSX)}catch(e){status.textContent=e.message}};
  const guard=()=>host.isConnected&&o.current();
  const open=button('Cargar Excel',()=>{file.value='';file.click()});
  actions.append(button('Plantilla Excel',()=>run(x=>download(x,o,true))),button('Descargar base',()=>run(x=>download(x,o,false))),open);
  file.onchange=()=>run(async x=>{
   preview.replaceChildren();const f=file.files[0];if(!f)return;
   if(!/\.xlsx$/i.test(f.name)||f.size>4*1024*1024)throw Error('Selecciona un Excel .xlsx de hasta 4 MB.');
   status.textContent='Revisando el archivo…';
   const bytes=await f.arrayBuffer();if(!guard())return;
   const result=parse(x,x.read(bytes,{type:'array',cellFormula:true,sheetRows:510}),o);
   if(!result.changes.length){status.textContent='La base ya está al día.';return}
   status.textContent=o.site.name+' · '+o.area.label+' · Nuevos '+result.added+' · Cambios '+(result.changes.length-result.added)+'. Se conservan los demás registros.';
   const list=make('div'),table=make('table'),head=make('tr');
   list.className='qx-bulk-preview';head.append(make('th','Acción'),...schema(o).map(([,name])=>make('th',name)));table.append(head);
   for(const row of result.changes){
    const tr=make('tr');tr.append(make('td',row.id?'Actualizar':'Agregar'),...schema(o).map(([k])=>make('td',String(row[k]??''))));table.append(tr);
   }
   const confirm=button('Confirmar carga',()=>run(async()=>{
    if(!guard()||confirm.disabled)return;
    confirm.disabled=true;open.disabled=true;
    try{await o.save(result.rows)}finally{confirm.disabled=false;open.disabled=false}
   }));
   confirm.className='btn primary';list.append(table);
   preview.append(list,confirm,button('Cancelar',()=>{preview.replaceChildren();status.textContent=''}));
  });
  box.append(actions,file,status,preview);host.append(box);
 }
 window.QxCatalogExcel={mount,parse,download,devices};
})();
