import {test,expect} from 'bun:test';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {jsPDF} from 'jspdf';
import {pgliteAdapter} from './pglite-adapter';
import {pdfEditorSchema,handlePdfEditor,normalizePdfEditorDraft} from '../pdf-template-editor';
const pdf=Buffer.from(new jsPDF().output('arraybuffer')).toString('base64');
const field={id:randomUUID(),key:'patient',page:1,x:10,y:12,w:34,h:8,size:11,label:''};
const original={title:'Formato ficticio',code:'FR-TEST',version:'01',issued:'2026-12-12',pdf,fields:[field]};
test('plantillas PDF rechazan campos fuera de la página y tipos no válidos',()=>{
 expect(normalizePdfEditorDraft(original)).not.toBeNull();
 expect(normalizePdfEditorDraft({...original,pdf:'dGV4dG8='})).toBeNull();
 expect(normalizePdfEditorDraft({...original,fields:[{...field,x:90}]})).toBeNull();
 expect(normalizePdfEditorDraft({...original,fields:[{...field,key:'OTRO'}]})).toBeNull();
});
test('solo Superadmin crea, edita y lista sin exponer el PDF en el índice',async()=>{
 const db=new PGlite();const sql=pgliteAdapter(db);
 try{
  await sql.unsafe(pdfEditorSchema);
  async function call(body?:any,path='',role='SUPERADMIN'){
   const url=new URL('https://fixture.invalid/api/pdf-templates'+path);
   const req=new Request(url,body?{method:'POST',body:JSON.stringify(body)}:undefined);
   const r=await handlePdfEditor(req,url,{sql,s:{role,user:'simulacro'},json:(value,status=200)=>Response.json(value,{status}),audit:()=>{}});return {status:r.status,body:await r.json()};
  }
  expect((await call(original,'','PROGRAMACION')).status).toBe(403);
  const created=(await call(original)).body;expect(created.revision).toBe(1);
  const revised=await call({...original,pdf:null,id:created.id,expectedRevision:1,title:'Cambio de prueba'});
  expect(revised.body.revision).toBe(2);
  expect((await call({...original,pdf:null,id:created.id,expectedRevision:1})).status).toBe(409);
  const {rows}=(await call()).body;expect(rows[0].title).toBe('Cambio de prueba');expect(rows[0].pdf).toBeUndefined();
  expect((await call(undefined,'?id='+created.id)).body.row.fields[0]).toEqual(field);
  expect((await sql.unsafe('select count(*)::int as n from qx_pdf_editor_files'))[0].n).toBe(1);
  expect((await sql.unsafe('select count(*)::int as n from qx_pdf_editor_templates'))[0].n).toBe(2);
 }finally{await db.close();}
});
