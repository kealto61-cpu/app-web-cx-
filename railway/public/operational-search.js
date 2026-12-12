(() => {
 'use strict';
 const panel=document.getElementById('view-operativo');
 const heading=panel?.querySelector('.hero');
 if(!heading)return;
 const create=(tag,props={})=>Object.assign(document.createElement(tag),props);
 const box=create('div',{className:'qx-op-search'});
 const label=create('label',{htmlFor:'qxOpPatientSearch',textContent:'Buscar paciente'});
 const input=create('input',{id:'qxOpPatientSearch',type:'search',placeholder:'Nombre, documento o procedimiento',autocomplete:'off',maxLength:100});
 const clear=create('button',{type:'button',className:'btn soft sm',textContent:'Limpiar',hidden:true});
 const result=create('span',{className:'qx-op-search-count'});
 result.setAttribute('aria-live','polite');
 box.append(label,input,clear,result);
 const refresh=document.getElementById('refreshOp');
 if(refresh)box.append(refresh);
 heading.classList.add('qx-op-heading-replaced');
 heading.after(box);
 const norm=v=>String(v??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLocaleLowerCase('es-CO');
 const onlyDigits=v=>v.replace(/[.\s-]/g,'');
 const rows='article.patient[data-case-id], #recoveryBody tr[data-case-id]';
 function filter(){
  const value=norm(input.value.trim()),terms=value.split(/\s+/).filter(Boolean);
  const docQuery=onlyDigits(value),searchDoc=/^\d+$/.test(docQuery);
  let matches=0;
  for(const row of panel.querySelectorAll(rows)){
   const fields=row.matches('article')?
    ['.pname','.pdoc','.proc'].map(sel=>row.querySelector(sel)?.textContent||''):
    [row.children[1]?.textContent,row.children[2]?.textContent,row.children[3]?.textContent];
   const text=norm(fields.join(' '));
   const match=!terms.length||(searchDoc&&onlyDigits(norm(fields[1])).includes(docQuery))||terms.every(t=>text.includes(t));
   row.classList.toggle('qx-op-search-hidden',!match);
   if(match)matches++;
  }
  clear.hidden=!terms.length;
  result.textContent=terms.length?(matches===1?'1 paciente encontrado':matches?matches+' pacientes encontrados':'No se encontraron pacientes'):'';
 }
 input.addEventListener('input',filter);
 clear.addEventListener('click',()=>{input.value='';filter();input.focus()});
 // Only observe data containers: updating the search status cannot schedule another filter.
 const observer=new MutationObserver(filter);
 for(const id of ['lane-programado','lane-preparacion','qnoGrid','recoveryBody']){
  const el=document.getElementById(id);if(el)observer.observe(el,{childList:true,subtree:true});
 }
 const login=document.getElementById('login');
 if(login)new MutationObserver(()=>{if(!login.classList.contains('hidden')){input.value='';filter()}}).observe(login,{attributes:true,attributeFilter:['class']});
})();
