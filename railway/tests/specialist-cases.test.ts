import {test,expect} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {clinicalFileReviewSchema,enrichClinicalFileReviews} from '../clinical-file-review';
import {handleSpecialistCases} from '../specialist-cases';
import {admissionFields,programmingSchema} from '../programming-workspace';
test('cita dos horas antes, incluida la medianoche',()=>{
 expect(admissionFields('2027-01-01','01:15')).toEqual({'HORA INGRESO PROGRAMADO':'23:15','FECHA INGRESO PROGRAMADO':'2026-12-31'});
 expect(admissionFields('2027-01-01','02:00')).toEqual({'HORA INGRESO PROGRAMADO':'00:00','FECHA INGRESO PROGRAMADO':'2027-01-01'});
});
test('solo la cuenta vinculada ve el caso y sus soportes; cancelar revoca acceso',async()=>{
 const engine=new PGlite(),sql=pgliteAdapter(engine);
 try {
  await sql.unsafe('create table qx_cases(case_id text,surgery_date text,surgery_time text,payload jsonb); create table case_attachments(id uuid primary key,case_id text,original_name text,metadata jsonb,mime_type text,size_bytes int,content_base64 text,upload_context text,created_at timestamptz default now());'+programmingSchema+clinicalFileReviewSchema);
  await sql.unsafe("insert into qx_program_slot(id,day,room,start_time,end_time,specialist,specialty,specialist_uid) values('slot','2027-01-01','QNO 1','07:00','12:00','ANA DEMO','UROLOGÍA','uid-a')");
  const c={id:'case',fecha:'2027-01-01',hora:'08:00',qno:'QNO 1',estado:'PROGRAMADO',especialidad:'UROLOGÍA',especialista:'ANA DEMO',paciente:'Paciente ficticio',procedimiento:'Uno',tiempoQx:45,'SALA / QNO':'QNO 1',codigo:'NO EXPONER'};
  await sql.unsafe('insert into qx_cases values($1,$2,$3,$4::jsonb)',[c.id,c.fecha,c.hora,JSON.stringify(c)]);
  const files=[crypto.randomUUID(),crypto.randomUUID(),crypto.randomUUID()];
  for(let i=0;i<3;i++)await sql.unsafe('insert into case_attachments(id,case_id,original_name,size_bytes,content_base64,upload_context) values($1::uuid,$2,$3,1,$4,$5)',[files[i],c.id,['Historia.pdf','Radiografia.jpg','Solo PASP.pdf'][i],'WA==',i===2?'PASP_CALL':'PATIENT_NEW']);
  await sql.unsafe("update case_attachments set metadata = jsonb_build_object('displayName','Valoración de anestesia') where id=$1::uuid",[files[0]]);
 const events:string[]=[];
  const get=(path:string,uid='uid-a',req?:Request)=>handleSpecialistCases(new URL(path,'https://example.invalid/api/specialists/'),{
   s:{uid,user:'PRIVATE_USERNAME'},account:{payload:{NOMBRE:'Ana Demostración'}},sql,mapCase:(r:any)=>r,
   audit:async(_:any,action:string)=>{events.push(action)},json:((r:any,status=200)=>Response.json(r,{status})),body:(r:Request)=>r.json()
  },req);
  const confirm=(id:string,uid='uid-a')=>get('case-review',uid,new Request('https://example.invalid/api/specialists/case-review',{method:'POST',body:JSON.stringify({id,name:'Nombre Suplantado'})}));
  const own=await (await get('assigned-cases?month=2027-01')).json();
  expect(own.cases[0].attachments.map(f=>f.name).sort()).toEqual(['Historia.pdf','Radiografia.jpg']);
  expect(own.cases[0].attachments.find(f=>f.id===files[0]).displayName).toBe('Valoración de anestesia');
 expect(own.cases[0].attachments.find(f=>f.id===files[1]).displayName).toBeUndefined();
 expect(JSON.stringify(own)).not.toContain('NO EXPONER');
  expect((await (await get('assigned-cases?month=2027-01','uid-b')).json()).cases).toEqual([]);
  expect(own.cases[0].attachments.every(f=>f.review===null)).toBe(true);
  expect((await confirm(files[0])).status).toBe(409);
  expect((await confirm(files[0],'uid-b')).status).toBe(404);
  const file=await get('case-attachment?id='+files[0]);
  expect(file.headers.get('content-disposition')).toContain('attachment');expect(await file.text()).toBe('X');
  let [{docReviews}]=await enrichClinicalFileReviews(sql,[c]);
  expect(docReviews).toEqual([{name:'Ana Demostración',downloaded:1,confirmed:0,accessedAt:expect.anything(),confirmedAt:null}]);
  const firstReview=await (await confirm(files[0])).json();
  expect(firstReview).toEqual({ok:true,review:{name:'Ana Demostración',accessedAt:expect.anything(),confirmedAt:expect.anything()}});
  expect(JSON.stringify(firstReview)).not.toContain('PRIVATE_USERNAME');
  expect(await (await confirm(files[0])).json()).toEqual(firstReview);
  expect(events.filter(x=>x==='CONFIRMAR REVISIÓN DE SOPORTE')).toHaveLength(1);
  const refreshed=await (await get('assigned-cases?month=2027-01')).json();
  expect(refreshed.cases[0].attachments.find(f=>f.id===files[0]).review).toEqual(firstReview.review);
  ;[{docReviews}]=await enrichClinicalFileReviews(sql,[c]);
  expect(docReviews[0].confirmed).toBe(1);
  expect(JSON.stringify(await enrichClinicalFileReviews(sql,[{id:'other'}]))).not.toContain('Ana Demostración');
  expect((await get('case-attachment?id='+files[1],'uid-b')).status).toBe(404);
  expect((await get('case-attachment?id='+files[2])).status).toBe(404);
  expect((await confirm(files[2])).status).toBe(404);
  await sql.unsafe("update qx_cases set payload=jsonb_set(payload,'{estado}','\"CANCELADO\"')");
  expect((await get('case-attachment?id='+files[0])).status).toBe(404);
  expect((await confirm(files[0])).status).toBe(404);
 }finally{await engine.close();}
});
