import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {companionPushNotice,COMPANION_PUSH_BODY,COMPANION_PUSH_URL} from '../companion-push.ts';
const worker=readFileSync(new URL('../public/sw.js',import.meta.url),'utf8');
const fixture=(tabs=[])=>{
  const handlers={},opened=[],displayed=[],focused=[];
  const clientList=tabs.map((url,index)=>({url,focus:async()=>focused.push(index),navigate:async()=>{throw Error('Unexpected navigation');}}));
  const self={location:{origin:'https://qx.example.test'},registration:{showNotification:async(title,options)=>displayed.push({title,options})},addEventListener:(type,handler)=>{handlers[type]=handler}};
  runInNewContext(worker,{self,clients:{matchAll:async()=>clientList,openWindow:async(url)=>opened.push(url)},URL});
  async function push(input){
    let wait;
    handlers.push({data:{json(){if(input instanceof Error)throw input;return input}},waitUntil(p){wait=p}});
    await wait;
  }
  async function click(input){
    let wait,closed=false;
    handlers.notificationclick({notification:{data:input,close(){closed=true}},waitUntil(p){wait=p}});
    await wait;assert.equal(closed,true);
  }
  return {push,click,opened,displayed,focused};
};
test('QX companion push follows configured brand; no identifiers or medical details in payload',()=>{
 const notice=companionPushNotice('Institución de prueba','patient-TEST-ID','unit-test-secret');
 assert.equal(notice.title,'Institución de prueba · Seguimiento quirúrgico');
 assert.equal(notice.body,COMPANION_PUSH_BODY);
 assert.deepEqual(notice.data,{url:COMPANION_PUSH_URL});
 assert(!JSON.stringify(notice).includes('patient-TEST-ID'));
 assert.match(notice.tag,/^qx-companion-[a-f0-9]{32}$/);
 assert.equal(notice.tag,companionPushNotice('another institution','patient-TEST-ID','unit-test-secret').tag);
 assert.notEqual(notice.tag,companionPushNotice('Institución de prueba','different','unit-test-secret').tag);
 assert.equal(companionPushNotice('','id','unit-test-secret').title,'QX360 · Seguimiento quirúrgico');
});
test('the push handler discards free-text body, identifier, untrusted URL and handles null or malformed JSON',async()=>{
 const f=fixture();
 await f.push({title:'Clínica de prueba · Seguimiento quirúrgico',body:'test sensitive text',tag:'patient-TEST-ID',data:{url:'https://elsewhere.invalid',caseId:'patient-TEST-ID'}});
 await f.push(null);
 await f.push(new Error('bad JSON'));
 for(const n of f.displayed){
   assert.equal(n.options.body,COMPANION_PUSH_BODY);
   assert.equal(n.options.data.url,COMPANION_PUSH_URL);
   assert(!JSON.stringify(n).includes('patient-TEST-ID'));
   assert(!JSON.stringify(n).includes('elsewhere.invalid'));
 }
 assert.equal(f.displayed[0].title,'Clínica de prueba · Seguimiento quirúrgico');
 assert.equal(f.displayed[1].title,'QX360 · Seguimiento quirúrgico');
});
test('notification click opens only same-origin tracking, never takes over the operating workspace',async()=>{
 const f=fixture(['https://qx.example.test/','https://qx.example.test/?programming=1','https://elsewhere.invalid/?follow=1']);
 await f.click({url:'https://elsewhere.invalid/collect'});
 assert.deepEqual(f.opened,['https://qx.example.test/?follow=1']);
 assert.deepEqual(f.focused,[]);
 const g=fixture(['https://qx.example.test/','https://qx.example.test/?follow=1#access-fragment']);
 await g.click({url:'//elsewhere.invalid'});
 assert.deepEqual(g.opened,[]);
 assert.deepEqual(g.focused,[1]);
});
