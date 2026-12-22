(()=>{
'use strict';
const norm=x=>String(x||'').normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim().replace(/\s+/g,' ');
const types={'cc':'CC','cedula de ciudadania':'CC','ce':'CE','cedula de extranjeria':'CE','ti':'TI','tarjeta de identidad':'TI','pa':'PA','pasaporte':'PA','ppt':'PPT','permiso por proteccion temporal':'PPT','pep':'PEP','permiso especial de permanencia':'PEP','rc':'RC','registro civil':'RC','otro documento':'OT','ot':'OT'};
const allow={uName:'Nombre completo',uJob:'Cargo o especialidad',uDocumentType:'Tipo de documento',uDocument:'Número de documento'};
function parse(content){
 const grouped=[];
 const items=(content.items||[]).filter(i=>typeof i.str==='string'&&i.str.trim()&&i.transform?.length===6).map(i=>({s:i.str.trim(),x:i.transform[4],y:i.transform[5]})).sort((a,b)=>b.y-a.y||a.x-b.x);
 for(const i of items){let row=grouped.at(-1);if(!row||Math.abs(row.y-i.y)>=2){row={y:i.y,c:[]};grouped.push(row);}row.c.push(i);}
 const rows=grouped.map(r=>r.c.sort((a,b)=>a.x-b.x));
 const words=r=>norm(r.map(x=>x.s).join(' ')),head=x=>norm(x.s.replace(/:$/,''));
 const labels=['nombre completo','tipo de documento','numero de documento','cargo o profesion','profesion o cargo','perfil','profesion'];
 if(!items.some(i=>norm(i.s)==='geo')||!rows.some(r=>/ficha (?:para la seccional de salud|sociodemografica del personal|individual del personal)/.test(words(r))))throw Error('No se reconoció una ficha de GEO con texto en la primera página.');
 function value(names){
  for(let n=0;n<rows.length;n++){
   const row=rows[n],j=row.findIndex(i=>names.includes(head(i)));
   if(j<0)continue;
   const right=row[j+1],next=rows[n+1]||[];
   if(j===0&&row.length===2&&!labels.includes(head(right))&&right.x-row[j].x>=25)return right.s;
   const col=next.filter(i=>i.x>=row[j].x-4&&i.x<(right?.x??Infinity)-3&&!labels.includes(head(i)));
   if(col.length)return col.map(c=>c.s).join(' ');
  }
  return '';
 }
 let name=value(['nombre completo']),job=value(['cargo o profesion','profesion o cargo','perfil','profesion']),kind=types[norm(value(['tipo de documento']))],doc=value(['numero de documento']);
 const docShape=/^[\p{L}\d][\p{L}\d.-]{2,39}$/u;
 if(rows.some(r=>words(r).includes('ficha individual del personal'))){
  const i=rows.findIndex(r=>r.map(head).slice(0,5).join('|')==='nombre|documento|profesion o cargo|ingreso|estado');
  const next=rows[i+1];
  if(i<0||rows[i].length!==5||next?.length!==5)throw Error('No se pudo separar la fila de identificación. Usa la ficha sociodemográfica o de la Seccional.');
  const [nc,dc,jc]=next;name=nc.s;job=jc.s;
  const k=dc.s.match(/^(CC|CE|TI|PA|PPT|PEP|RC|OT)[\s:]+([^\s]+)$/i);
  if(k){kind=k[1].toUpperCase();doc=k[2];}else if(docShape.test(dc.s)&&!/^(?:sin|pendiente|null|n\/a)$/i.test(dc.s))doc=dc.s;
 }
 const result={};
 if(name&&name.length<=160&&/[\p{L}]{2}/u.test(name)&&!/[<>\d]/.test(name))result.uName=name;
 if(job&&job.length<=120&&/[\p{L}]{2}/u.test(job)&&!/[<>]/.test(job)&&!/^No\s+(?:aplica|registrado)$/i.test(job))result.uJob=job;
 if(kind)result.uDocumentType=kind;
 if(docShape.test(doc)&&!/^(?:sin|pendiente|null|n\/a)$/i.test(doc))result.uDocument=doc;
 if(!Object.keys(result).length)throw Error('No se pudieron leer los datos de ingreso en la primera página.');
 return result;
}
const root=typeof window!=='undefined'?window:globalThis;
const q=id=>typeof document==='undefined'?null:document.getElementById(id);
let epoch=0;
function open(enabled){
 epoch++;const box=q('qxGeoImport');if(!box)return;
 box.hidden=!enabled;q('qxGeoPdf').value='';q('qxGeoStatus').textContent='';q('qxGeoPreview').replaceChildren();
}
const file=q('qxGeoPdf');
if(file)file.onchange=async()=>{
 const box=q('qxGeoImport'),status=q('qxGeoStatus'),preview=q('qxGeoPreview');
 let f=file.files?.[0],load,pdf,p;const n=++epoch;preview.replaceChildren();file.value='';
 const current=()=>n===epoch&&!box.hidden&&!q('uId').value;
 if(!f||!current())return;
 status.textContent='Leyendo solo la primera página…';
 try{
  if(f.size>10*1024*1024||f.size<5||await f.slice(0,5).text()!=='%PDF-')throw Error('Selecciona un PDF válido de hasta 10 MB.');
  const reader=await ensurePdfReader(),vendor=location.origin+'/vendor/';if(!current())return;
  load=reader.getDocument({data:new Uint8Array(await f.arrayBuffer()),isEvalSupported:false,cMapUrl:vendor+'cmaps/',cMapPacked:true,standardFontDataUrl:vendor+'standard_fonts/',wasmUrl:vendor+'wasm/',iccUrl:vendor+'iccs/'});
  pdf=await load.promise;if(!current())return;
  p=await pdf.getPage(1);const data=parse(await p.getTextContent());if(!current())return;
  const list=document.createElement('ul');
  for(const [id,val] of Object.entries(data)){
   const row=document.createElement('li');row.textContent=allow[id]+': '+(id==='uDocumentType'?(q(id).querySelector('option[value="'+val+'"]')?.textContent||val):val);list.append(row);
  }
  const apply=document.createElement('button');apply.type='button';apply.className='btn';apply.textContent='Usar datos revisados';
  apply.onclick=()=>{
   if(!current())return;
   for(const [id,val] of Object.entries(data)){const input=q(id);if(input&&!input.value.trim()&&(id!=='uDocumentType'||input.querySelector('option[value="'+val+'"]')))input.value=val;}
   preview.replaceChildren();status.textContent='Se llenaron solo los campos vacíos. Revisa el formulario y guarda cuando esté listo.';
  };
  preview.append(list,apply);status.textContent='Verifica los datos. El PDF no se sube y no se importan anexos, roles, contraseñas ni firmas.';
 }catch(e){if(current())status.textContent=e.name==='PasswordException'?'El PDF está protegido. Usa una copia que puedas abrir sin contraseña.':(e.message||'No se pudo leer la ficha.');}
 finally{p?.cleanup();if(load)await load.destroy().catch(()=>{});f=null;}
};
root.QxGeoPersonnel=Object.freeze({open,parse});
})();
