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
const post=(s:any,offerId:string,start:string,end:string)=>call(s,'requests',{offerId,start,end});
test('combina intervalos superpuestos y conserva los tramos restantes',()=>{
 expect(freeFragments({start:420,end:780},[{start:480,end:540},{start:500,end:630},{start:660,end:690}])).toEqual([{start:420,end:480},{start:630,end:660},{start:690,end:780}]);
});
test('un especialista postula una parte; una aprobación actualiza la malla sin dobles reservas',async()=>{
 expect((await open('2026-12-14')).status).toBe(201);
 const first=(await availability(a)).data.slots[0];
 expect(first).toMatchObject({date:'2026-12-14',room:'QNO 1',start:'07:00',end:'13:00'});
 expect((await call(a,'offers',{date:'2026-12-15'})).status).toBe(403);
 expect((await open('2026-12-14','QNO 1','08:00','12:00')).status).toBe(409);
 expect((await post(a,first.id,'06:30','10:00')).status).toBe(409);
 const x=await post(a,first.id,'08:00','10:00'),y=await post(b,first.id,'09:00','11:00');
 expect(x.status).toBe(201);expect(y.status).toBe(201);
 expect((await post(a,first.id,'08:00','10:00')).data.id).toBe(x.data.id);
 expect(await sql.unsafe('select id from qx_program_slot')).toHaveLength(0);
 expect((await availability(a)).data.requests).toHaveLength(1);
 expect((await call(a,'decision',{id:x.data.id,action:'approve'})).status).toBe(403);
 const [one,two]=await Promise.all([call(admin,'decision',{id:x.data.id,action:'approve'}),call(admin,'decision',{id:y.data.id,action:'approve'})]);
 expect([one.status,two.status].sort()).toEqual([200,409]);
 const winner=one.status===200?a:b;const winnerId=one.status===200?x.data.id:y.data.id;
 const loser=winner===a?b:a,slotId=one.data.slotId||two.data.slotId;
 const url=new URL('https://qx.example/api/programming/grid?month=2026-12');
 const grid=await handleProgrammingWorkspace(new Request(url),url,{...common,s:admin,permissions:['PROGRAMACION_EDITAR']});
 expect((await grid.json()).rows).toEqual([expect.objectContaining({id:slotId,room:'QNO 1',specialist:profiles[winner.uid].NOMBRE.toUpperCase()})]);
 expect((await availability(winner)).data.requests[0].status).toBe('APROBADA');
 expect((await availability(loser)).data.requests[0].status).toBe('NO DISPONIBLE');
 expect((await availability(loser)).data.slots).toHaveLength(2);
 expect((await call(admin,'decision',{id:winnerId,action:'approve'})).data.repeated).toBe(true);
 expect(await sql.unsafe('select id from qx_program_slot')).toHaveLength(1);
});
test('rechazos, cierres y cruces con la agenda respetan alcance y no exponen datos clínicos',async()=>{
 expect((await open('2026-12-17')).status).toBe(201);
 await sql.unsafe('insert into qx_cases values ($1,$2::jsonb)',['2026-12-17',JSON.stringify({fecha:'2026-12-17',hora:'08:00',tiempoQx:60,estado:'PROGRAMADO',paciente:'Nombre jamás visible',qno:'QNO 1'})]);
 const av=await availability(a),rows=av.data.slots.filter((x:any)=>x.date==='2026-12-17');
 expect(JSON.stringify(av)).not.toContain('Nombre jamás visible');
 expect(rows.map((x:any)=>[x.start,x.end])).toEqual([['07:00','08:00'],['09:00','13:00']]);
 const first=await post(a,rows[0].id,'07:00','08:00'),second=await post(b,rows[0].id,'09:00','13:00');
 expect((await call(admin,'decision',{id:first.data.id,action:'reject',reason:'Requiere otro horario'})).status).toBe(200);
 expect((await call(admin,'offers',{id:rows[0].id,action:'close'})).status).toBe(200);
 expect((await availability(a)).data.requests.find((r:any)=>r.id===first.data.id).reason).toBe('Requiere otro horario');
 expect((await availability(b)).data.requests.find((r:any)=>r.id===second.data.id).status).toBe('NO DISPONIBLE');
 expect((await availability(a)).data.slots.some((r:any)=>r.date==='2026-12-17')).toBe(false);
});
