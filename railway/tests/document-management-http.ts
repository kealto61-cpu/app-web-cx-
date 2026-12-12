// Integración HTTP aislada: bun run tests/document-management-http.ts
// All database and provider effects are synthetic and disposable.
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import assert from 'node:assert/strict';
const engine=new PGlite();
mock.module('postgres',()=>({default:(_url,options)=>{
 const adapter=pgliteAdapter(engine);
 const ready=options?.connection?.search_path?engine.exec('set search_path=qx_simulation'):Promise.resolve();
 return {...adapter,async unsafe(sql,args=[]){await ready;return adapter.unsafe(sql,args)},async begin(cb){await ready;return adapter.begin(cb)}};
}}));
const pepper='disposable-verified-recovery-auth-test-pepper';
Object.assign(Bun.env,{DATABASE_URL:'postgresql://test@localhost/disposable',DATA_MODE:'SIMULATED',DB_SCHEMA:'qx_simulation',DEMO_ADMIN_PIN:'Synthetic61',PORT:'18839',AUTH_PEPPER:pepper,SESSION_SECRET:'disposable-session-key-not-for-production-use'});
await import('../server.ts');
try{
 const root='http://localhost:18839',fetchApi=(path,options?)=>fetch(root+path,options);
 const source=await (await fetchApi('/')).text();
 assert.ok(source.includes('id="view-documentos"'));assert.ok(source.includes('src="/document-management.js"'));
 assert.equal((await fetchApi('/document-management.js')).status,200);
 assert.equal((await fetchApi('/api/documents')).status,401);
 const login=await fetchApi('/api/login',{method:'POST',body:'{"user":"demo","pin":"Synthetic61"}',headers:{'content-type':'application/json'}});
 assert.equal(login.status,200);
 const cookie=login.headers.get('set-cookie').split(';')[0],auth={cookie};
 const list=async(path='/api/documents')=>await (await fetchApi(path,{headers:auth})).json();
 assert.equal((await list()).rows.length,0);
 const pdf='%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n';
 const form=new FormData();form.set('category','CONTINGENCIA');form.set('title','Plan de contingencia ficticio');form.set('code','FIC-01');form.set('version','1');form.set('file',new File([pdf],'Plan_ficticio.pdf',{type:'application/pdf'}));
 assert.equal((await fetchApi('/api/documents',{method:'POST',headers:{cookie,origin:'https://otro.invalid'},body:form})).status,403);
 const up=await fetchApi('/api/documents',{method:'POST',headers:auth,body:form});
 assert.equal(up.status,201);const {id}=await up.json();
 assert.equal((await list('/api/documents?category=CONTINGENCIA')).rows[0].id,id);
 const download=await fetchApi('/api/documents/download?id='+id,{headers:auth});
 assert.equal(download.status,200);assert.equal(await download.text(),pdf);
 assert.equal((await fetchApi('/api/documents/download?site=sin-acceso&id='+id,{headers:auth})).status,403);
 console.log('OK: signed-in portal, navigation HTML and JS, multipart upload/download, cross-origin rejection, forbidden unauthenticated and site requests.');
 process.exit(0);
}catch(e){console.error(e);process.exit(1)}
