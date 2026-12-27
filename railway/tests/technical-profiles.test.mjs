import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {handleTechnicalTickets,technicalRoles,TECH_DEPTS} from '../technical-tickets.ts';
const page=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
function between(start,end){
 const a=page.indexOf(start),b=page.indexOf(end,a);
 assert.ok(a>=0&&b>a);
 return page.slice(a,b);
}
const roles=technicalRoles.map(r=>({id:r['ID ROL'],nombre:r.NOMBRE,permisos:JSON.parse(r['PERMISOS JSON']),estado:r.ESTADO}));
const superAdmin={id:'SUPERADMIN',nombre:'Superadministrador',permisos:['*'],estado:'ACTIVO'};
function ui(){
 const elements=new Map();
 const $=id=>{
  if(!elements.has(id))elements.set(id,{value:'',addEventListener(){},classList:{toggle(){}}});
  return elements.get(id);
 };
 const state={roles:[superAdmin,...roles,{id:'PRUEBA',estado:'INACTIVO'}]};
 const profiles=Function('state','$','esc',between('function hasUiPermission(p)','function canSeeLogistics')+
  between('function canOpenTechnicalInbox()', 'function canOpenTechnicalPurchases()')+
  between('const qxDepartments=', 'function renderProfileDirectory()')+
  'return {fillRoleSelect,describeUserProfile,canOpenTechnicalInbox,qxProfileGroups}') (state,$,String);
 return {...profiles,state,$};
}
test('Sistemas normal, Mantenimiento y Biomédicos tienen bandeja propia y no reciben permisos administrativos',async()=>{
 const {state,canOpenTechnicalInbox}=ui();
 assert.deepEqual(roles.map(r=>r.id).sort(),['BIOMEDICOS','MANTENIMIENTO','SISTEMAS']);
 for(const role of roles){
  assert.deepEqual(role.permisos,['TICKETS_REPORTAR','TICKETS_GESTIONAR']);
  state.session={role:role.id,permissions:role.permisos};
  assert.equal(canOpenTechnicalInbox(),true);
  const db={unsafe:async (sql,args)=>{
   if(sql.includes('count(*)'))return [{n:0,latest:''}];
   assert.equal(args[0],role.id);
   assert.equal(args[1],false);
   assert.match(sql,/department=\$1/);
   return [];
  }};
  const call=path=>{
   const url=new URL('https://example.invalid/api/technical/'+path);
   return handleTechnicalTickets(new Request(url),url,{sql:db,s:{uid:'fixture',role:role.id},
    site:{id:'fixture',name:'Prueba'},permissions:state.session.permissions,hasPermission:(list,p)=>list.includes(p),json:(data,status=200)=>({data,status})});
  };
  const {data}=await call('meta?alerts=1');
  assert.equal(data.department,role.id);assert.ok(TECH_DEPTS[data.department]);
  assert.equal(data.canInbox,true);assert.equal(data.canConfig,false);
  assert.equal((await call('tickets')).status,200);
  state.session.permissions=['TICKETS_REPORTAR'];
  assert.equal(canOpenTechnicalInbox(),false);
  assert.equal((await call('tickets')).status,403);
 }
 state.session={role:'SUPERADMIN',permissions:['*']};
 assert.equal(canOpenTechnicalInbox(),false);
});
test('Selector separado, sin elevación por defecto y sin perfiles inactivos',()=>{
 const {$,fillRoleSelect,describeUserProfile}=ui(),select=$('uRole');
 fillRoleSelect(select,'');
 assert.equal(select.value,'');
 assert.match(select.innerHTML,/Soporte técnico.*Sistemas · Normal.*Mantenimiento.*Biomédicos.*Superadministración.*Superadministrador/);
 assert.ok(!select.innerHTML.includes('PRUEBA'));
 for(const role of roles){
  fillRoleSelect(select,role.id);assert.equal(select.value,role.id);
  assert.ok($('qxRoleScope').textContent.includes(TECH_DEPTS[role.id]));
 }
 select.value='SUPERADMIN';describeUserProfile();assert.match($('qxRoleScope').textContent,/Acceso total/);
 fillRoleSelect(select,'PRUEBA');assert.equal(select.value,'');
});
test('El traslado de sede solo aparece al reprogramar un caso',()=>{
 assert.ok(!between('id="roleModal"','id="roleDescription"').includes('moveSite'));
 for(const id of ['moveSite','moveSiteReason']){
  assert.equal(page.split('id="'+id+'"').length,2);
  assert.ok(between('id="programMoveModal"','id="programMoveSave"').includes('id="'+id+'"'));
 }
});
test('Buscar, restaurar, marcar por grupo y proteger Superadministración',()=>{
 const {$,state}=ui(),root=$('rolePermissions');
 Object.defineProperty(root,'innerHTML',{set(html){
  this.children=Array.from(html.matchAll(/<section\b[\s\S]*?<\/section>/g),([block])=>{
   const controls={'[data-qx-group-check]':{},small:{},details:{}};
   const items=Array.from(block.matchAll(/data-role-permission="(\w+)"([^>]*)>([\s\S]*?)<\/label>/g),([,code,attrs,body])=>{
    const label={textContent:body.replace(/<[^>]+>/g,' ')};
    return {dataset:{rolePermission:code},checked:attrs.includes('checked'),disabled:attrs.includes('disabled'),closest:()=>label};
   });
   return {items,querySelector:sel=>controls[sel],querySelectorAll:()=>items};
  });
 }});
 const render=Function('$','state','esc',between('function norm(v)','\n')+between('const PERMISSION_LABELS=', 'async function loadRolesAdmin()')+';return renderRolePermissions')($,state,String);
 const all=['OPERACION_VER','TICKETS_REPORTAR','TICKETS_GESTIONAR','TICKETS_CATALOGO'];
 $('roleEditingId').value='SISTEMAS';render(all,roles[0].permisos,false);
 const first=root.children[0],toggle=first.querySelector('[data-qx-group-check]');
 assert.equal(first.items.length,3);assert.ok(toggle.indeterminate);
 const query=$('qxPermissionSearch');query.value='catalogo';query.oninput();
 assert.ok(toggle.disabled);assert.ok(root.children[1].hidden);
 query.value='';query.oninput();assert.ok(!toggle.disabled);
 toggle.checked=true;toggle.onchange();assert.ok(first.items.every(c=>c.checked));
 $('qxPermissionClear').onclick();assert.ok(first.items.every(c=>!c.checked));
 $('qxPermissionReset').onclick();assert.deepEqual(first.items.filter(c=>c.checked).map(c=>c.dataset.rolePermission),roles[0].permisos);
 $('roleEditingId').value='SUPERADMIN';render(all,all,true);
 assert.ok(root.children.every(g=>g.querySelector('[data-qx-group-check]').disabled&&g.items.every(c=>c.checked&&c.disabled)));
 assert.equal($('qxPermissionClear').hidden,true);
});
