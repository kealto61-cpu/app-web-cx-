const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const source=fs.readFileSync(require.resolve('../public/programming-workspace.js'),'utf8');
const print=fs.readFileSync(require.resolve('../public/programming-print.js'),'utf8');

test('format editor only in settings; printing controls preserved',()=>{
 assert.match(print,/host\.append\(all,room,one,template,msg\)/);
 assert.doesNotMatch(print,/const edit=button\("Formatos institucionales"/);
 assert.match(source,/hooks=o;\s*mountFormatSettings\(\)/);
});
test('opens editable current site format for Superadmin, saves using original endpoint',async()=>{
 const byId=new Map(),node=()=>({children:[],dataset:{},setAttribute(){},append(...xs){this.children.push(...xs)},after(el){byId.set(el.id,el)},classList:{contains:c=>c==='active'}});
 const nav=node();byId.set('configSubnav',nav);
 let role='SUPERADMIN',calls=[],saved,canConfigure=true;
 const sandbox={window:{QxProgramPrint:{editFormat:(cfg,update)=>{saved={cfg,update}}}},document:{createElement:node},hooks:{role:()=>role,api:async(path)=>{calls.push(path);return {format:{title:'Formato vigente'},canConfigure}}},$:id=>byId.get(id),formatSession:0,post:async (action,data)=>{calls.push([action,data]);return {format:data}},refresh:()=>{}};
 vm.runInNewContext(source.slice(source.indexOf(' function mountFormatSettings(){'),source.indexOf(' function mount(o){'))+';mountFormatSettings();mountFormatSettings()',sandbox);
 assert.equal(nav.children.length,1);
 assert.equal(nav.children[0].dataset.config,'formatos');
 const [title,editor,note]=byId.get('config-formatos').children[0].children;
 assert.equal(title.textContent,'Formatos institucionales');
 role='PROGRAMACION';await editor.onclick();assert.equal(calls.length,0);
 role='SUPERADMIN';canConfigure=false;await editor.onclick();assert.equal(saved,undefined);assert.match(note.textContent,/permiso/);
 canConfigure=true;await editor.onclick();assert.equal(saved.cfg.title,'Formato vigente');
 await saved.update({title:'Otro'});assert.deepEqual(calls.at(-1),['format',{title:'Otro'}]);assert.equal(note.textContent,'Formatos guardados.');
 sandbox.formatSession++;await assert.rejects(saved.update({title:'No escribir'}),/Inicia sesión/);
});
