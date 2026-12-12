import {test,expect} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {handleSpecialistCases} from '../specialist-cases';
import {admissionFields,programmingSchema} from '../programming-workspace';
test('cita dos horas antes, incluida la medianoche',()=>{
 expect(admissionFields('2027-01-01','01:15')).toEqual({'HORA INGRESO PROGRAMADO':'23:15','FECHA INGRESO PROGRAMADO':'2026-12-31'});
 expect(admissionFields('2027-01-01','02:00')).toEqual({'HORA INGRESO PROGRAMADO':'00:00','FECHA INGRESO PROGRAMADO':'2027-01-01'});
});
test('solo la cuenta vinculada ve el caso y sus soportes; cancelar revoca acceso',async()=>{
 const engine=new PGlite(),sql=pgliteAdapter(engine);
 try {
  await sql.unsafe('create table qx_cases(case_id text,surgery_date text,surgery_time text,payload jsonb); create table case_attachments(id uuid,case_id text,original_name text,size_bytes int,content_base64 text,upload_context text,created_at timestamptz default now());'+programmingSchema);
  await sql.unsafe("insert into qx_program_slot(id,day,room,start_time,end_time,specialist,specialty,specialist_uid) values('slot','2027-01-01','QNO 1','07:00','12:00','ANA DEMO','UROLOGÍA','uid-a')");
  const c={id:'case',fecha:'2027-01-01',hora:'08:00',qno:'QNO 1',estado:'PROGRAMADO',especialidad:'UROLOGÍA',especialista:'ANA DEMO',paciente:'Paciente ficticio',procedimiento:'Uno',tiempoQx:45,'SALA / QNO':'QNO 1',codigo:'NO EXPONER'};
  await sql.unsafe('insert into qx_cases values($1,$2,$3,$4::jsonb)',[c.id,c.fecha,c.hora,JSON.stringify(c)]);
  const files=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
  for(let i=0;i<3;i++)await sql.unsafe('insert into case_attachments(id,case_id,original_name,size_bytes,content_base64,upload_context) values($1::uuid,$2,$3,1,$4,$5)',[files[i],c.id,['Historia.pdf','Radiografia.jpg','Solo PASP.pdf'][i],'WA==',i===2?'PASP_CALL':'PATIENT_NEW']);
  const get=(path:string,uid='uid-a')=>handleSpecialistCases(new URL(path,'https://example.invalid/api/specialists/'),{s:{uid},sql,mapCase:(r:any)=>r,audit:async()=>{},json:((r:any,status=200)=>Response.json(r,{status}))});
  const own=await (await get('assigned-cases?month=2027-01')).json();
  expect(own.cases[0].attachments.map(f=>f.name).sort()).toEqual(['Historia.pdf','Radiografia.jpg']);
  expect(JSON.stringify(own)).not.toContain('NO EXPONER');
  expect((await (await get('assigned-cases?month=2027-01','uid-b')).json()).cases).toEqual([]);
  const file=await get('case-attachment?id='+files[0]);
  expect(file.headers.get('content-disposition')).toContain('attachment');expect(await file.text()).toBe('X');
  expect((await get('case-attachment?id='+files[1],'uid-b')).status).toBe(404);
  expect((await get('case-attachment?id='+files[2])).status).toBe(404);
  await sql.unsafe("update qx_cases set payload=jsonb_set(payload,'{estado}','\"CANCELADO\"')");
  expect((await get('case-attachment?id='+files[0])).status).toBe(404);
 }finally{await engine.close();}
});
