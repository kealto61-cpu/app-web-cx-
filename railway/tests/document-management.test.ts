import {test,expect} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {documentManagementPage} from '../document-management-page';
import {DOCUMENT_MAX_BYTES,documentManagementSchema,handleDocumentManagement} from '../document-management';
import {programmingIntakePage} from '../intake-page';
import {adaptSiteSql,inSite} from '../sites';
const appUrl='http://localhost/api';
const pdf='%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\n%%EOF\n';
const site={id:'demo',name:'Sede sintética A',namespace:'qx_doc_synthetic_a'};
const other={id:'other',name:'Sede sintética B',namespace:'qx_doc_synthetic_b'};
test('la vista se añade sin alterar PDF embebido ni la última etiqueta de CUPS',async()=>{
 const source=await Bun.file('./public/index.html').text();
 const output=programmingIntakePage(documentManagementPage(source));
 expect(output).toContain('id="view-documentos"');
 expect(output).toContain('id="qxDocsCategory"');
 expect(output.endsWith('<script src="/cups-catalog.js"></script></body></html>')).toBe(true);
 expect(output.indexOf('/document-management.js')).toBe(output.lastIndexOf('/document-management.js'));
});
test('archivos institucionales: permisos, filtro, aislamiento de sedes, descarga y contención de tamaño',async()=>{
 const engine=new PGlite(),db=pgliteAdapter(engine),events:any[]=[];
 try{
  for(const s of [site,other]){
   await db.unsafe('create schema '+s.namespace);
   await inSite(db,s,'qx_doc_root','qx_simulation',database=>database.unsafe(documentManagementSchema));
  }
  const invoke=(site:any,url:string,role='ADMIN',permissions:string[]=[],form?:FormData,headers?:HeadersInit)=>
   inSite(db,site,'qx_doc_root','qx_simulation',sql=>{
    const u=new URL(appUrl+url),req=new Request(u,form?{method:'POST',body:form,headers}:{headers});
    return handleDocumentManagement(req,u,{sql,s:{role,user:'demosintetico'},site,permissions,hasPermission:(p,k)=>p.includes(k),json:(value,status=200)=>Response.json(value,{status}),withSecurity:h=>h,audit:async (...args)=>events.push(args)});
   });
  function payload(category='PROTOCOLO',name='Protocolo ficticio',code='PR-FIC-001',version='1',bytes=pdf){
   const f=new FormData();
   for(const [k,v] of Object.entries({category,title:name,code,version}))f.set(k,v);
   f.set('file',new File([bytes],'Plan sintético #1.pdf',{type:'application/pdf'}));
   return f;
  }
  expect((await invoke(site,'/documents','OPERATIVO')).status).toBe(403);
  expect((await invoke(site,'/documents','OPERATIVO',['OPERACION_VER'],payload())).status).toBe(403);
  expect((await invoke(site,'/documents','ADMIN',[],payload('NO_EXISTE'))).status).toBe(400);
  expect((await invoke(site,'/documents','SUPERADMIN',[],payload('PROTOCOLO','Inválido','INV','0','<!doctype html>'))).status).toBe(415);
  expect((await invoke(site,'/documents','ADMIN',[],payload(),{'content-length':String(DOCUMENT_MAX_BYTES+65537)})).status).toBe(413);
  const up=await invoke(site,'/documents','ADMIN',[],payload());
  expect(up.status).toBe(201);
  const {id}=await up.json();
  const raw=await engine.query<any>('select content_base64 from qx_doc_synthetic_a.qx_institutional_document where id=$1::uuid',[id]);
  expect(raw.rows[0].content_base64.startsWith('qx.v1:')).toBe(true);
  expect(raw.rows[0].content_base64).not.toContain(Buffer.from(pdf).toString('base64'));
  expect((await invoke(site,'/documents','ADMIN',[],payload())).status).toBe(409);
  expect((await invoke(site,'/documents','ADMIN',[],payload('FORMATO','Formato ficticio','FR-FIC-001'))).status).toBe(201);
  expect((await invoke(site,'/documents','ADMIN',[],payload('CONTINGENCIA','Contingencia ficticia','CO-FIC-001'))).status).toBe(201);
  const results=await (await invoke(site,'/documents?category=PROTOCOLO&q=pr-fic','OPERATIVO',['DOCUMENTOS_VER'])).json();
  expect(results).toMatchObject({site:site.name,canManage:false,hasMore:false});
  expect(results.rows).toHaveLength(1);
  expect(results.rows[0]).toMatchObject({id,title:'Protocolo ficticio',code:'PR-FIC-001',version:'1',category:'PROTOCOLO'});
  expect(results.rows[0].content_base64).toBeUndefined();
  expect((await (await invoke(other,'/documents')).json()).rows).toEqual([]);
  expect((await invoke(other,'/documents/download?id='+id)).status).toBe(404);
  expect((await invoke(site,'/documents/download?id='+id,'OPERATIVO')).status).toBe(403);
  const download=await invoke(site,'/documents/download?id='+id,'OPERATIVO',['OPERACION_VER']);
  expect(download.status).toBe(200);
  expect(download.headers.get('content-disposition')).toContain('attachment;');
  expect(download.headers.get('content-disposition')).toContain('Plan%20sint%C3%A9tico%20%231.pdf');
  expect(download.headers.get('cache-control')).toContain('no-store');
  expect(await download.text()).toBe(pdf);
  expect(events).toHaveLength(3);
 }finally{await engine.close();}
});
