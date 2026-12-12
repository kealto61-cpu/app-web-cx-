const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');

test('Seguimiento postoperatorio abre el módulo vigente sin buscar contenedores retirados',async()=>{
 const html=fs.readFileSync(require.resolve('../public/index.html'),'utf8');
 assert.ok(!html.includes("carePostopReadId"));
 const code=html.slice(html.indexOf('async function showView(v)'), html.indexOf('\nasync function login(){'));
 const events=[],errors=[];
 const context=vm.createContext({
  state:{session:{},view:''},window:{PaspUI:{init:()=>events.push('init'),reload:async()=>events.push('reload')}},
  document:{body:{classList:{toggle(){}}},querySelectorAll:()=>[]},
  QxProgramChrome:{setActive(){}}, showAppStatus:(x)=>{if(x)errors.push(x)}, appAlert:(x)=>errors.push(x)
 });
 const navigate=vm.runInContext(code+'\nshowView',context);
 await navigate('postop');
 assert.deepEqual(events,['init','reload']);assert.deepEqual(errors,[]);
});
