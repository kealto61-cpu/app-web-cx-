import {afterAll,beforeAll,expect,test} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter.ts';
import {programmingSchema,handleProgrammingWorkspace} from '../programming-workspace.ts';
import {freeFragments,handleSpecialistAvailability} from '../specialist-availability.ts';
const engine=new PGlite(),sql=pgliteAdapter(engine);
const admin={uid:'admin',role:'PROGRAMACION',user:'programacion'},a={uid:'a',role:'ESPECIALISTA',user:'especialista-a'},b={uid:'b',role:'ESPECIALISTA',user:'especialista-b'};
const profiles:any={a:{NOMBRE:'Ana Demo',ROL:'ESPECIALISTA',ESTADO:'ACTIVO',SERVICIO:'Urología'},b:{NOMBRE:'Bea Demo',ROL:'ESPECIALISTA',ESTADO:'ACTIVO',SERVICIO:'Cirugía general'}};
const conf={qnos:['QNO 1','QNO 2']};
const common={sql,json:(data:any,status=200)=>Response.json(data,{status}),hasPermission:(p:string[],k:string)=>p.includes(k),audit:async()=>{},operationalConfig:async()=>conf,mapCase:(p:any)=>p,nowBog:()=>'2026-12-12 09:00:00',body:(req:Request)=>req.json(),randomUUID:()=>crypto.randomUUID()};
beforeAll(async()=>{
 await sql.unsafe('create table qx_users(user_id text primary key,payload jsonb not null);create table qx_cases(surgery_date text,payload jsonb);'+programmingSchema);
 for(const id of ['a','b'])await sql.unsafe('insert into qx_users values($1,$2::jsonb)',[id,JSON.stringify(profiles[id])]);
});
afterAll(()=>engine.close());
async function call(s:any,path:string,payload?:any,opts:any={}){
 const url=new URL('https://qx.example/api/specialists/'+path);
 const res=await handleSpecialistAvailability(new Request(url,payload?{method:'POST',body:JSON.stringify(payload),headers:opts.headers}:{}),url,{...common,s,account:{payload:profiles[s.uid]},permissions:s===admin?['PROGRAMACION_EDITAR']:[],...opts});
 return {status:res.status,data:await res.json()};
}
const availability=(s:any,month='2026-12')=>call(s,'availability?month='+month);
async function open(date:string,room='QNO 1',start='07:00',end='13:00'){
 return call(admin,'offers',{date,room,start,end});
}
const post=(s:any,date:string,start:string,end:string)=>call(s,'requests',{date,start,end});
test('combina intervalos superpuestos y conserva los tramos restantes',()=>{
 expect(freeFragments({start:420,end:780},[{start:480,end:540},{start:500,end:630},{start:660,end:690}])).toEqual([{start:420,end:480},{start:630,end:660},{start:690,end:780}]);
});
test('un especialista postula una parte; una aprobación actualiza la malla sin dobles reservas',async()=>{
 expect((await open('2026-12-14')).status).toBe(201);
 const first=(await availability(a)).data.slots[0];
 expect(first).toMatchObject({date:'2026-12-14',start:'07:00',end:'13:00'});
 expect((await call(a,'offers',{date:'2026-12-15'})).status).toBe(403);
 expect((await open('2026-12-14','QNO 1','08:00','12:00')).status).toBe(409);
 expect((await post(a,first.date,'06:30','10:00')).status).toBe(409);
 const x=await post(a,first.date,'08:00','10:00'),y=await post(b,first.date,'09:00','11:00');
 expect(x.status).toBe(201);expect(y.status).toBe(201);
 expect((await post(a,first.date,'08:00','10:00')).data.id).toBe(x.data.id);
 expect(await sql.unsafe('select id from qx_program_slot')).toHaveLength(0);
 expect((await availability(a)).data.requests).toHaveLength(1);
 expect((await call(a,'decision',{id:x.data.id,action:'approve',room:'QNO 1'})).status).toBe(403);
 const [one,two]=await Promise.all([call(admin,'decision',{id:x.data.id,action:'approve',room:'QNO 1'}),call(admin,'decision',{id:y.data.id,action:'approve',room:'QNO 1'})]);
 expect([one.status,two.status].sort()).toEqual([200,409]);
 const winner=one.status===200?a:b;const winnerId=one.status===200?x.data.id:y.data.id;
 const loser=winner===a?b:a,slotId=one.data.slotId||two.data.slotId;
 const url=new URL('https://qx.example/api/programming/grid?month=2026-12');
 const grid=await handleProgrammingWorkspace(new Request(url),url,{...common,s:admin,permissions:['PROGRAMACION_EDITAR']});
 expect((await grid.json()).rows).toEqual([expect.objectContaining({id:slotId,room:'QNO 1',specialist:profiles[winner.uid].NOMBRE.toUpperCase()})]);
 expect((await availability(winner)).data.requests[0].status).toBe('APROBADA');
 expect((await availability(loser)).data.requests[0].status).toBe('PENDIENTE');
 expect((await availability(loser)).data.slots).toHaveLength(2);
 expect((await call(admin,'decision',{id:winnerId,action:'approve',room:'QNO 1'})).data.repeated).toBe(true);
 expect(await sql.unsafe('select id from qx_program_slot')).toHaveLength(1);
});
test('rechazos, cierres y cruces con la agenda respetan alcance y no exponen datos clínicos',async()=>{
 expect((await open('2026-12-17')).status).toBe(201);
 await sql.unsafe('insert into qx_cases values ($1,$2::jsonb)',['2026-12-17',JSON.stringify({fecha:'2026-12-17',hora:'08:00',tiempoQx:60,estado:'PROGRAMADO',paciente:'Nombre jamás visible',qno:'QNO 1'})]);
 const av=await availability(a),rows=av.data.slots.filter((x:any)=>x.date==='2026-12-17');
 expect(JSON.stringify(av)).not.toContain('Nombre jamás visible');
 expect(rows.map((x:any)=>[x.start,x.end])).toEqual([['07:00','08:00'],['09:00','13:00']]);
 const first=await post(a,rows[0].date,'07:00','08:00'),second=await post(b,rows[0].date,'09:00','13:00');
 expect((await call(admin,'decision',{id:first.data.id,action:'reject',reason:'Requiere otro horario'})).status).toBe(200);
 expect((await call(admin,'offers',{id:(await availability(admin)).data.slots.find((r:any)=>r.date==='2026-12-17').id,action:'close'})).status).toBe(200);
 expect((await availability(a)).data.requests.find((r:any)=>r.id===first.data.id).reason).toBe('Requiere otro horario');
 expect((await availability(b)).data.requests.find((r:any)=>r.id===second.data.id).status).toBe('PENDIENTE');
 expect((await availability(a)).data.slots.some((r:any)=>r.date==='2026-12-17')).toBe(false);
});
test('Programación asigna sala y decide cancelación, con notificación y protección de los casos',async()=>{
 const date='2026-12-23',start='08:00',end='10:00';
 await open(date);await open(date,'QNO 2');
 const base=(await availability(a)).data.slots.filter((r:any)=>r.date===date);
 expect(base).toHaveLength(1);expect(base[0].room).toBeUndefined();expect(base[0].id).toBeUndefined();
 expect((await call(a,'requests',{date,start,end,room:'QNO 1'})).status).toBe(400);
 const created=await post(a,date,start,end);expect(created.status).toBe(201);
 const id=created.data.id,notify=(s:any=admin)=>call(s,'notifications');
 expect((await notify(a)).status).toBe(403);
 expect((await notify()).data.total).toBeGreaterThan(0);
 expect((await call(admin,'decision',{id,action:'approve'})).status).toBe(400);
 expect((await call(admin,'decision',{id,action:'approve',room:'QNO 2'})).status).toBe(200);
 const my=async()=> (await availability(a)).data.requests.find((r:any)=>r.id===id);
 expect(await my()).toMatchObject({room:'QNO 2',status:'APROBADA',canCancel:true});
 const started=(await call(a,'availability?month=2026-12',undefined,{nowBog:()=>date+' 23:00:00'})).data.requests.find((r:any)=>r.id===id);
 expect(started.canCancel).toBe(false);
 expect((await call(b,'cancel-request',{id,reason:'Ajeno'})).status).toBe(409);
 expect((await call(a,'cancel-request',{id,reason:'Imprevisto'})).status).toBe(201);
 expect((await call(a,'cancel-request',{id,reason:'Duplicado'})).status).toBe(409);
 expect(await my()).toMatchObject({room:'QNO 2',status:'APROBADA',cancelStatus:'PENDIENTE',canCancel:false});
 expect((await availability(admin)).data.requests.find((r:any)=>r.id===id)).toMatchObject({cancelReason:'Imprevisto',cancelStatus:'PENDIENTE'});
 await sql.unsafe('insert into qx_cases values ($1,$2::jsonb)',[date,JSON.stringify({fecha:date,hora:start,tiempoQx:60,estado:'PROGRAMADO',qno:'QNO 2'})]);
 expect((await call(admin,'cancel-decision',{id,action:'approve'})).status).toBe(409);
 expect((await call(admin,'cancel-decision',{id,action:'reject',reason:'Hay pacientes'})).status).toBe(200);
 expect(await my()).toMatchObject({status:'APROBADA',cancelStatus:'RECHAZADA',cancelResponse:'Hay pacientes'});
 await sql.unsafe('delete from qx_cases where surgery_date=$1',[date]);
 expect((await call(a,'cancel-request',{id,reason:'Solicitud actualizada'})).status).toBe(201);
 expect((await call(admin,'cancel-decision',{id,action:'approve'})).status).toBe(200);
 expect(await my()).toMatchObject({room:'QNO 2',status:'CANCELADA',cancelStatus:'APROBADA'});
 expect(await sql.unsafe('select * from qx_program_slot where day=$1',[date])).toHaveLength(0);
});

test('varias fechas en un solo envío, sin parciales, con aprobación independiente',async()=>{
 const first='2026-12-24',second='2026-12-25',closed='2026-12-26',start='07:00',end='08:00';
 for(const date of [first,second])expect((await open(date)).status).toBe(201);
 const batch=(dates:string[])=>call(a,'requests',{dates,start,end});
 const rejected=await batch([first,closed]);expect(rejected.status).toBe(409);
 expect(rejected.data.error).toContain(closed);
 expect((await availability(a)).data.requests.some((r:any)=>r.date===first)).toBe(false);
 const sent=await batch([second,first,first]);expect(sent.status).toBe(201);expect(sent.data.created).toBe(2);
 const [one,two]=sent.data.requests;expect(one.date).toBe(first);expect(two.date).toBe(second);
 expect((await batch([first,second])).data.created).toBe(0);
 expect((await call(admin,'decision',{id:one.id,action:'approve',room:'QNO 1'})).status).toBe(200);
 expect((await availability(a)).data.requests.find((r:any)=>r.id===two.id).status).toBe('PENDIENTE');
});

test('calendario mensual: muestra tramos ocupados sin datos privados y envía horarios distintos juntos',async()=>{
 const first='2027-01-14',second='2027-01-15';
 await open(first,'QNO 1','07:00','13:00');await open(second,'QNO 1','10:00','15:00');
 await sql.unsafe('insert into qx_cases values ($1,$2::jsonb)',[first,JSON.stringify({fecha:first,hora:'08:00',tiempoQx:60,estado:'PROGRAMADO',paciente:'Caso privado',qno:'QNO 1'})]);
 const calendar=(await availability(a,'2027-01')).data;
 expect(calendar.unavailable).toEqual([{date:first,start:'08:00',end:'09:00'}]);
 expect(JSON.stringify(calendar.unavailable)).not.toMatch(/Caso privado|QNO/);
 const x={date:first,start:'07:00',end:'08:00'},y={date:second,start:'10:00',end:'13:30'};
 const send=(selections:any[])=>call(a,'requests',{selections});
 expect((await send([x,{date:first,start:'07:15',end:'08:00'}])).status).toBe(400);
 expect((await send([x,{...y,start:'09:00'}])).status).toBe(409);
 expect((await availability(a,'2027-01')).data.requests).toEqual([]);
 const sent=await send([x,y]);expect(sent.status).toBe(201);expect(sent.data.created).toBe(2);
 expect(sent.data.requests.map(({date,start,end}:any)=>({date,start,end}))).toEqual([x,y]);
 expect((await send([x,y])).data.created).toBe(0);
 expect((await call(admin,'decision',{id:sent.data.requests[0].id,action:'approve',room:'QNO 1'})).status).toBe(200);
 expect((await availability(a,'2027-01')).data.requests.map((r:any)=>r.status)).toEqual(['APROBADA','PENDIENTE']);
});
