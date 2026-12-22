import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
const html=readFileSync(new URL('../public/index.html',import.meta.url),'utf8');
const start=html.indexOf('const companionPrivateLink=');
const end=html.indexOf('function trackingPortalUrl(',start);
assert(start>=0&&end>start,'the real companion portal tracking functions must be available');
const source=html.slice(start,end);
function fixture(refreshSeconds=15){
  let now=10000,reply,failed=null;
  const timers=[],elements=new Map();
  const node=(id)=>{
   if(!elements.has(id))elements.set(id,{textContent:'',innerHTML:'',value:'',classList:{add(){},remove(){},toggle(){}},setAttribute(){}});
   return elements.get(id);
  };
  node('trackCode').value='123456';
  const scope={location:{hash:'#acceso=sintetico'},URLSearchParams,window:{CxSettings:{refreshSeconds}},$:node,
   esc:(value)=>String(value),norm:(value)=>String(value||'').toLowerCase(),Date:{now:()=>now},
   api:async()=>{if(failed)throw failed;return reply},
   setTimeout:(_,delay)=>{timers.push(delay);return timers.length},clearTimeout:()=>{}};
  const exposed=runInNewContext(source+'\n;({track,refreshLiveTracking,liveTracking,trackingRefreshSeconds})',scope);
  return {scope,exposed,timers,node,reply(value){reply=value;failed=null;},fail(status){failed=Object.assign(new Error('Error sintético'),{status})},advance(ms){now+=ms}};
}
test('the real public tracker displays its configured interval and caps too-frequent automatic requests',async()=>{
 const f=fixture(5);f.reply({active:true,estadoPublico:'Seguimiento activo',aviso:'Aviso sintético'});
 await f.exposed.track();
 assert.equal(f.exposed.trackingRefreshSeconds(),10);
 assert.equal(f.timers.at(-1),10000);
 assert.equal(f.node('trackLiveStatus').textContent,'Actualización automática cada 10 segundos.');
 f.scope.window.CxSettings.refreshSeconds=45;
 await f.exposed.refreshLiveTracking(f.exposed.liveTracking.epoch);
 assert.equal(f.timers.at(-1),45000);
 assert.equal(f.node('trackLiveStatus').textContent,'Actualización automática cada 45 segundos.');
});
test('a throttled tracking request keeps the last state marked stale, waits 60s, and resumes on recovery',async()=>{
 const f=fixture(15);f.reply({active:true,aviso:'Aviso sintético'});await f.exposed.track();
 f.fail(429);await f.exposed.refreshLiveTracking(f.exposed.liveTracking.epoch);
 assert.match(f.node('trackLiveStatus').textContent,/Información sin actualizar.*60 segundos/);
 assert.equal(f.timers.at(-1),60000);
 f.advance(10000);await f.exposed.refreshLiveTracking(f.exposed.liveTracking.epoch);
 assert.equal(f.timers.at(-1),50000);
 f.advance(50000);f.reply({active:true,aviso:'Nuevo aviso'});await f.exposed.refreshLiveTracking(f.exposed.liveTracking.epoch);
 assert.equal(f.timers.at(-1),15000);
 assert.match(f.node('trackResult').innerHTML,/Nuevo aviso/);
});
test('expired or revoked credentials clear the previously displayed notice and stop polling',async()=>{
 for(const status of [401,403,404,410]){
  const f=fixture();f.reply({active:true,aviso:'Aviso sintético'});await f.exposed.track();
  const originalCount=f.timers.length;
  f.fail(status);await f.exposed.refreshLiveTracking(f.exposed.liveTracking.epoch);
  assert.equal(f.exposed.liveTracking.code,'');
  assert.equal(f.exposed.liveTracking.last,null);
  assert(!f.node('trackResult').innerHTML.includes('Aviso sintético'));
  assert.match(f.node('trackResult').innerHTML,/Código de seguimiento inválido/);
  assert.equal(f.timers.length,originalCount);
 }
});
