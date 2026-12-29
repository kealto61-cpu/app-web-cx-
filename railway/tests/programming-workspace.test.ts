import {expect,test,beforeAll,afterAll} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {randomUUID} from 'node:crypto';
import {programmingSchema,handleProgrammingWorkspace,normalizeProgramFormat,isProgramDay} from '../programming-workspace.ts';
import {pgliteAdapter} from './pglite-adapter.ts';
const engine=new PGlite(),sql=pgliteAdapter(engine);
const edits:any[]=[];
let rooms=['QNO 1','QNO 2'];
const map:Record<string,string>={id:'ID CASO',fecha:'FECHA CIRUGÍA',hora:'HORA PROGRAMADA',qno:'SALA / QNO',tiempoQx:'TIEMPO QX ESTIMADO (MIN)',paciente:'PACIENTE',estado:'ESTADO ACTUAL',documento:'DOCUMENTO',especialista:'ESPECIALISTA',operado:'OPERADO'};
const mapCase=(raw:any)=>Object.fromEntries(Object.entries(map).map(([k,f])=>[k,raw[f]??'']));
const json=(o:any,s=200)=>new Response(JSON.stringify(o),{status:s});
const support={
 sql,mapCase,randomUUID,json,body:(req:Request)=>req.json(),nowBog:()=>'2026-12-12 09:00',
 hasPermission:(p:string[],s:string)=>p.includes(s),permissionDenied:(p:string)=>json({error:p},403),
 audit:async(...a:any[])=>{edits.push(a)},outbox:async()=>{},
 operationalConfig:async()=>({qnos:rooms}),
 writeSystemConfig:async(_s:any,_k:string,value:string[])=>{rooms=value},
 readSystemConfig:async(key:string,defaults:any)=>{
  const r=await sql.unsafe('select payload from qx_system_config where param=$1',[key]);return r.length?JSON.parse(r[0].payload.VALOR):defaults;
 }
};
const writer={permissions:['PROGRAMACION_VER','PROGRAMACION_EDITAR'],s:{role:'PROGRAMADOR',user:'demo'}};
const admin={...writer,s:{role:'SUPERADMIN',user:'demo-admin'}};
const reader={permissions:['PROGRAMACION_VER'],s:{role:'LECTOR',user:'demo-view'}};
async function req(path:string,payload?:any,profile:any=writer){
 const url=new URL('http://localhost/api/programming/'+path);
 const response=await handleProgrammingWorkspace(new Request(url,payload===undefined?{}:{method:'POST',headers:{origin:url.origin},body:JSON.stringify(payload)}),url,{...support,...profile});
 return {status:response.status,value:await response.json()};
}
beforeAll(async()=>{
 await sql.unsafe(programmingSchema);
 await sql.unsafe(`create table qx_system_config(param text primary key,payload jsonb,updated_at timestamptz);
 create table qx_cases(case_id text primary key,surgery_date text,surgery_time text,document text,procedure_name text,payload jsonb,updated_at timestamptz default now())`);
 const fixtures=[
  ['QX-01','2026-12-12','08:00','900001','QNO 1','Especialista A','PROGRAMADO',45],
  ['QX-02','2026-12-19','08:00','900002','QNO 2','Especialista B','PROGRAMADO',70],
  ['QX-03','2026-12-12','10:00','900003','QNO 1','Especialista A','RECUPERACIÓN',60],
 ];
 for(const [id,day,time,doc,room,dr,estado,duration] of fixtures){
  await sql.unsafe('insert into qx_cases(case_id,surgery_date,surgery_time,document,payload) values($1,$2,$3,$4,$5::jsonb)',[id,day,time,doc,JSON.stringify({'ID CASO':id,'FECHA CIRUGÍA':day,'HORA PROGRAMADA':time,'DOCUMENTO':doc,'PACIENTE':'PERSONA FICTICIA '+id,'SALA / QNO':room,'ESPECIALISTA':dr,'ESTADO ACTUAL':estado,'TIEMPO QX ESTIMADO (MIN)':duration,'FECHA CITA POP':'2027-01-08','TOKEN SEGUIMIENTO':'sintetico'})]);
 }
});
afterAll(()=>engine.close());
test('ficha importada por documento exacto, paciente nuevo y control de permisos',async()=>{
 expect((await req('patient?document=900001')).value.patient.name).toBe('PERSONA FICTICIA QX-01');
 expect((await req('patient?document=900001',undefined,reader)).status).toBe(403);
 expect((await req('patient?document=900005')).value.patient).toBeNull();
 expect((await req('patient',{document:'900005',name:'Ficha ficticia',phone:'3000000000',sex:'F'})).status).toBe(200);
 expect((await req('patient?document=900005')).value.patient.name).toBe('FICHA FICTICIA');
});
test('malla mensual, repetición, cruces por sala y médico, y sin crear casos',async()=>{
 const block={date:'2026-12-05',room:'QNO 1',specialist:'Especialista A',start:'07:00',end:'12:00',repeatWeekly:true};
 expect((await req('grid',block)).value.created).toBe(4);
 expect((await req('grid',{...block,specialist:'Especialista B'})).value.error).toContain('quirófano');
 expect((await req('grid',{...block,room:'QNO 2'})).value.error).toContain('especialista');
 expect((await req('grid',{...block,room:'QNO 3'})).status).toBe(400);
 expect((await req('grid?month=2026-12',undefined,reader)).value.rows.length).toBe(4);
 expect((await req('grid?month=2027-01')).value.rows).toEqual([]);
 expect((await sql.unsafe('select count(*)::int as n from qx_cases'))[0].n).toBe(3);
});
test('reprogramar conserva identidad, cita POP y código; rechaza turnos cruzados, versión vieja y casos atendidos',async()=>{
 const b={id:'QX-01',originalDate:'2026-12-12',originalTime:'08:00',originalRoom:'QNO 1',date:'2026-12-19',time:'08:15',room:'QNO 2'};
 expect((await req('move',b)).value.error).toContain('quirófano');
 expect((await req('move',{...b,id:'QX-03'})).value.error).toContain('aún esté programado');
 expect((await req('move',{...b,room:'QNO 1',time:'12:05'})).value.error).toContain('bloque');
 expect((await req('move',{...b,room:'QNO 1',time:'08:15'})).status).toBe(200);
 expect((await req('move',{...b,room:'QNO 1'})).value.error).toContain('caso cambió');
 const result=await sql.unsafe('select payload from qx_cases where case_id=$1',['QX-01']);
 expect(result[0].payload).toMatchObject({'FECHA CIRUGÍA':'2026-12-19','FECHA CITA POP':'2027-01-08','TOKEN SEGUIMIENTO':'sintetico'});
});
test('identidad y formato se guardan solo por superadmin; imprime un lector autorizado',async()=>{
 const f={title:'Programa demo',code:'QX-F-01',gridCode:'QX-F-02',version:'01',columns:['hora','paciente','teléfono','hora'],color:'#085240',template:null};
 expect(isProgramDay('2026-02-30')).toBe(false);
 expect(normalizeProgramFormat({...f,template:{base64:'aW52YWxpZG8='}})).toBeNull();
 expect((await req('format',f)).status).toBe(403);
 expect((await req('format',f,admin)).value.format).toMatchObject({columns:['hora','paciente'],code:'QX-F-01',gridCode:'QX-F-02',color:'#085240'});
 expect((await req('format',undefined,reader)).value.format.title).toBe('Programa demo');
 expect((await req('print',{mode:'grid',ref:'2026-12'},reader)).status).toBe(200);
 expect((await req('rooms',{rooms:['QNO 1','QNO 2']},writer)).status).toBe(403);
});
test('publicar conserva revisiones y nunca imprime automáticamente cambios del borrador',async()=>{
 const date='2026-12-19';
 expect((await req('publication?date='+date,undefined,reader)).value.publication).toBeNull();
 expect((await req('publication',{date,expectedRevision:0},reader)).status).toBe(403);
 expect((await req('publication',{date,expectedRevision:0})).status).toBe(201);
 const first=(await req('publication?date='+date)).value.publication;
 expect(first.revision).toBe(1);
 expect(first.format.issueLabel).toContain('Rev. 1');
 expect(first.rows).toHaveLength(2);
 expect(first.rows.every((c:any)=>!Object.hasOwn(c,'documento')&&!Object.hasOwn(c,'token'))).toBe(true);
 await sql.unsafe(`update qx_cases set surgery_time='09:40', payload=payload||'{"HORA PROGRAMADA":"09:40"}'::jsonb where case_id='QX-01'`);
 expect((await req('publication?date='+date)).value.publication.rows).toEqual(first.rows);
 expect((await req('publication',{date,expectedRevision:0})).status).toBe(409);
 expect((await req('publication',{date,expectedRevision:1})).status).toBe(201);
 expect((await req('publication',{date,expectedRevision:1})).status).toBe(409);
 const latest=(await req('publication?date='+date)).value;
 expect(latest.publication.revision).toBe(2);
 expect(latest.publication.rows.some((c:any)=>c.hora==='09:40')).toBe(true);
 expect((await req('publication?date='+date+'&revision=1')).value.publication).toEqual(first);
 expect(latest.versions.map((x:any)=>x.revision)).toEqual([2,1]);
});

test('retirar y volver a programar mantiene el mismo caso, POP y publicación anterior',async()=>{
 const seed=await sql.unsafe('select payload from qx_cases where case_id=$1',['QX-01']);
 const old=seed[0].payload;
 await sql.unsafe("update qx_cases set procedure_name='Artroscopia ficticia',payload=payload||'{\"CUPS\":\"800123\"}'::jsonb where case_id=$1",['QX-01']);
 const input={id:'QX-01',originalDate:old['FECHA CIRUGÍA'],originalTime:old['HORA PROGRAMADA'],originalRoom:old['SALA / QNO'],reason:'Pendiente de autorización ficticia'};
 expect((await req('pending',input,reader)).status).toBe(403);
 expect((await req('pending',input)).status).toBe(200);
 expect((await req('pending?procedure=artroscopía&cups=800123')).value.rows[0].id).toBe('QX-01');
 expect((await req('pending?cups=000000')).value.rows).toEqual([]);
 expect((await req('publication?date=2026-12-19')).value.publication.rows).toHaveLength(2);
 const hold=(await req('pending')).value.rows[0];
 const restore={id:hold.id,pendingAt:hold.pendingAt,date:'2026-12-30',time:'08:30',room:'QNO 1'};
 expect((await req('restore',restore)).value.case.fecha).toBe('2026-12-30');
 expect((await req('restore',restore)).status).toBe(409);
 expect((await req('pending')).value.rows).toEqual([]);
 const chosen=(await sql.unsafe('select payload from qx_cases where case_id=$1',['QX-01']))[0].payload;
 expect(chosen['FECHA CITA POP']).toBe(old['FECHA CITA POP']);expect(chosen['TOKEN SEGUIMIENTO']).toBe(old['TOKEN SEGUIMIENTO']);
});
test('requerimientos filtran por destino, excluyen datos personales y conservan sus versiones',async()=>{
 const row={type:'Instrumental',description:'Instrumento ficticio',specification:'Ref. simulada',quantity:2,unit:'Unidad',destination:'Compras'};
 const row2={...row,type:'Insumo',destination:'Farmacia'};
 expect((await req('materials',{id:'QX-01',expectedVersion:0,items:[{...row,quantity:0}]})).status).toBe(400);
 expect((await req('materials',{id:'QX-01',expectedVersion:0,items:[row,row2]},reader)).status).toBe(403);
 expect((await req('materials',{id:'QX-01',expectedVersion:0,items:[row,row2]})).value.version).toBe(1);
 expect((await req('materials',{id:'QX-01',expectedVersion:0,items:[]})).status).toBe(409);
 expect((await req('materials?id=QX-01')).value.items).toHaveLength(2);
 const report=(await req('materials?date=2026-12-30&destination=Compras',undefined,reader)).value;
 expect(report.items).toHaveLength(1);
 expect(report.items[0]).toMatchObject({caseId:'QX-01',quantity:2,cups:'800123',destination:'Compras'});
 expect(report.items[0]).not.toHaveProperty('paciente');expect(report.items[0]).not.toHaveProperty('documento');expect(report.items[0]).not.toHaveProperty('token');
});
test('Identidad de Programación es editable solo por superadmin y exige contraste',async()=>{
 const look={name:'IPS de prueba',background:'#EFF8F7',accent:'#165A57',text:'#203638',font:'arial',bodySize:14,headingSize:18,logoWidth:104,logo:null,texture:'none',backdropOpacity:10,backdrop:null};
 expect((await req('identity',look,writer)).status).toBe(403);
 expect((await req('identity',{...look,accent:'#E3FFFF'},admin)).status).toBe(400);
 expect((await req('identity',{...look,background:'#203638'},admin)).status).toBe(400);
 expect((await req('identity',{...look,logo:{base64:'PHN2Zz4='}},admin)).status).toBe(400);
 expect((await req('identity',look,admin)).value.identity).toEqual(look);
 expect((await req('identity',undefined,reader)).value.identity).toEqual(look);
});
test('cirujano programado se toma solo de su quirófano y de una franja que cubra todo el caso',async()=>{
 const date='2027-04-19',room='QNO 1',data={date,room,start:'07:00',end:'11:00'};
 expect((await req('grid',{...data,specialist:'Operador Demo',specialty:'Urología'})).status).toBe(200);
 expect((await req('grid',{...data,specialist:'Anestesióloga Demo',specialty:'Anestesiología'})).status).toBe(200);
 expect((await req('grid',{...data,room:'QNO 2',specialist:'Anestesióloga Dos',specialty:'Anestesiología'})).status).toBe(200);
 const get=(qno:string,time:string,duration:number)=>req('surgeon?'+new URLSearchParams({date,room:qno,time,duration:String(duration)}));
 expect((await get(room,'09:00',120)).value.surgeon).toMatchObject({name:'OPERADOR DEMO',specialty:'UROLOGÍA'});
 expect((await get(room,'09:00',121)).value.surgeon).toBeNull();
 expect((await get('QNO 2','09:00',120)).value.surgeon).toBeNull();
 expect((await get(room,'11:00',15)).value.surgeon).toBeNull();
});

test('Enviar a Base pide motivo solo si el caso figura en la última revisión publicada',async()=>{
 const day='2027-02-01';
 const add=async(id:string,hour:string)=>{
  const row={'ID CASO':id,'FECHA CIRUGÍA':day,'HORA PROGRAMADA':hour,'SALA / QNO':'QNO 1','PACIENTE':'PERSONA FICTICIA '+id,'ESTADO ACTUAL':'PROGRAMADO','TIEMPO QX ESTIMADO (MIN)':45};
  await sql.unsafe('insert into qx_cases(case_id,surgery_date,surgery_time,payload) values($1,$2,$3,$4::jsonb)',[id,day,hour,JSON.stringify(row)]);
  return {id,originalDate:day,originalTime:hour,originalRoom:'QNO 1'};
 };
 const published=await add('WITHDRAW-PUBLISHED','08:00');
 expect((await req('publication',{date:day,expectedRevision:0})).status).toBe(201);
 const draft=await add('WITHDRAW-DRAFT','09:00');
 expect((await req('pending?id='+draft.id,undefined,reader)).status).toBe(403);
 expect((await req('pending?id='+draft.id)).value.requiresReason).toBe(false);
 expect((await req('pending?id='+published.id)).value.requiresReason).toBe(true);
 expect((await req('pending',draft)).status).toBe(200);
 expect((await req('pending',published)).status).toBe(400);
 expect((await req('pending',{...published,reason:'Reprogramación ficticia'})).status).toBe(200);
 expect((await req('publication?date='+day)).value.publication.rows.map((x:any)=>x.id)).toEqual([published.id]);
});

test('Afiliación cifrada en ficha, rango condicional y consulta por documento',async()=>{
 const document='EPS-FICT',patient={document,name:'Paciente QA',phone:'',sex:''};
 const a={eps:'Entidad ficticia',regimen:'Subsidiado',sisben:'D21',copago:'Sí',rango:'A',version:0};
 expect((await req('patient',{...patient,affiliation:a},reader)).status).toBe(403);
 for(const invalid of [{copago:'No'},{sisben:'B8'},{rango:''},{regimen:'xxx'}]){
  expect((await req('patient',{...patient,affiliation:{...a,...invalid}})).status).toBe(400);
 }
 const save=await req('patient',{...patient,affiliation:a});
 expect(save.value.patient.affiliation).toEqual({...a,version:1});
 const raw=await sql.unsafe('select affiliation from qx_program_patient where document=$1',[document]);
 expect(raw[0].affiliation).not.toContain(a.eps);
 await req('patient',patient);
 expect((await req('patient?document='+document)).value.patient.affiliation).toEqual({...a,version:1});
 const ex={...a,copago:'Exento',rango:'',version:1};
 expect((await req('patient',{...patient,affiliation:ex})).value.patient.affiliation).toEqual({...ex,version:2});
});
