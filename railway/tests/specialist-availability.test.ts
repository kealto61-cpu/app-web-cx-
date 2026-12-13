import {afterAll,beforeAll,expect,test} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter.ts';
import {programmingSchema,handleProgrammingWorkspace} from '../programming-workspace.ts';
import {freeFragments,handleSpecialistAvailability} from '../specialist-availability.ts';
const engine=new PGlite(),sql=pgliteAdapter(engine);
const admin={uid:'admin',role:'PROGRAMACION',user:'programacion'},a={uid:'a',role:'ESPECIALISTA',user:'especialista-a'},b={uid:'b',role:'ESPECIALISTA',user:'especialista-b'};
const profiles:any={a:{NOMBRE:'Ana Demo',ROL:'ESPECIALISTA',ESTADO:'ACTIVO',SERVICIO:'Urología'},b:{NOMBRE:'Bea Demo',ROL:'ESPECIALISTA',ESTADO:'ACTIVO',SERVICIO:'Cirugía general'},anes:{NOMBRE:'Profesional anestesia',ROL:'ESPECIALISTA',ESTADO:'ACTIVO',SERVICIO:'Anestesiología'}};
const conf={qnos:['QNO 1','QNO 2']};
const common={sql,json:(data:any,status=200)=>Response.json(data,{status}),hasPermission:(p:string[],k:string)=>p.includes(k),audit:async()=>{},operationalConfig:async()=>conf,mapCase:(p:any)=>p,nowBog:()=>'2026-12-12 09:00:00',body:(req:Request)=>req.json(),randomUUID:()=>crypto.randomUUID()};
beforeAll(async()=>{
 await sql.unsafe('create table qx_users(user_id text primary key,payload jsonb not null);create table qx_cases(surgery_date text,payload jsonb);'+programmingSchema);
 for(const id of ['a','b','anes'])await sql.unsafe('insert into qx_users values($1,$2::jsonb)',[id,JSON.stringify(profiles[id])]);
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
 const offer=(await availability(admin)).data.slots.find((r:any)=>r.date==='2026-12-17');
 const blocked=await call(admin,'offers',{id:offer.id,action:'close'});
 expect(blocked.status).toBe(409);
 expect(blocked.data.cases[0].patient).toBe('Nombre jamás visible');
 expect((await call(a,'block-cases?kind=offer&id='+offer.id)).status).toBe(403);
 expect((await call(admin,'block-cases?kind=offer&id='+offer.id)).data.cases[0].patient).toBe('Nombre jamás visible');
 await sql.unsafe('delete from qx_cases where surgery_date=$1',['2026-12-17']);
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
test('bandeja muestra solo salas que cubren toda la solicitud y explica cambios de disponibilidad',async()=>{
 const day='2026-12-30';
 await open(day,'QNO 1','07:00','13:00');
 await open(day,'QNO 2','07:00','09:00');
 const request=await post(a,day,'08:00','10:00');
 expect(request.status).toBe(201);
 const id=request.data.id;
 const inbox=async()=> (await availability(admin)).data.requests.find((r:any)=>r.id===id);
 expect(await inbox()).toMatchObject({eligibleRooms:['QNO 1'],approvalIssue:'',
  roomOptions:[{room:'QNO 1',reason:''},{room:'QNO 2',reason:'Sin franja habilitada'}]});
 expect((await open(day,'QNO 2','10:00','13:00')).status).toBe(201); // Adjacent fragments do not cover 08:00–10:00 in one room.
 expect((await availability(a)).data.requests.find((r:any)=>r.id===id).eligibleRooms).toBeUndefined();
 const stale=await call(admin,'decision',{id,action:'approve',room:'QNO 2'});
 expect(stale.status).toBe(409);
 expect(stale.data.error).toContain('QNO 1');
 await sql.unsafe('insert into qx_cases values($1,$2::jsonb)',[day,JSON.stringify({fecha:day,hora:'09:30',tiempoQx:15,estado:'PROGRAMADO',qno:'QNO 1'})]);
 expect(await inbox()).toMatchObject({eligibleRooms:[],approvalIssue:expect.stringContaining('ocupados'),
  roomOptions:[{room:'QNO 1',reason:'Ocupado'},{room:'QNO 2',reason:'Sin franja habilitada'}]});
 const rejectedRoom=await call(admin,'decision',{id,action:'approve',room:'QNO 1'});
 expect(rejectedRoom.status).toBe(409);
 expect(rejectedRoom.data.error).toContain('ocupados');
 const config=(await availability(admin)).data.slots.find((r:any)=>r.date===day&&r.room==='QNO 1');
 await sql.unsafe('delete from qx_cases where surgery_date=$1',[day]);
 expect((await call(admin,'offers',{id:config.id,action:'close'})).status).toBe(200);
 expect(await inbox()).toMatchObject({eligibleRooms:[],approvalIssue:expect.stringContaining('No hay una franja abierta')});
});

test('apertura mensual ISO omite fechas pasadas o iniciadas y conserva turnos y ofertas',async()=>{
 const month='2029-02',today='2029-02-12',opts={nowBog:()=>today+' 09:00:00'};
 const block={room:'QNO 1',start:'08:00',end:'11:00',month,weekdays:[1,2,5]};
 const openedDate='2029-02-13',closedDate='2029-02-16',assignedDate='2029-02-20';
 for(const date of [openedDate,closedDate]){
  expect((await call(admin,'offers',{date,room:block.room,start:'08:00',end:'11:00'},opts)).status).toBe(201);
 }
 const [closed]=await sql.unsafe('select * from qx_specialist_offer where day=$1',[closedDate]);
 expect((await call(admin,'offers',{action:'close',id:closed.id},opts)).status).toBe(200);
 await sql.unsafe(`insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time)
  values($1,$2,$3,'Persona ficticia','Especialidad','08:00','11:00'),($4,$2,$3,'Persona ficticia 2','Anestesiología','08:00','11:00')`,[crypto.randomUUID(),assignedDate,block.room,crypto.randomUUID()]);
 const selected=await call(admin,'offers',block,opts);
 expect(selected.status).toBe(201);
 expect(selected.data).toMatchObject({count:4,created:4,createdDates:['2029-02-19','2029-02-23','2029-02-26','2029-02-27']});
 expect(selected.data.skipped).toEqual([
  {date:'2029-02-02',reason:'PASADA'},{date:'2029-02-05',reason:'PASADA'},{date:'2029-02-06',reason:'PASADA'},
  {date:'2029-02-09',reason:'PASADA'},{date:today,reason:'INICIADA'},{date:openedDate,reason:'FRANJA_ABIERTA'},
  {date:closedDate,reason:'FRANJA_CERRADA'},{date:assignedDate,reason:'TURNO_EXISTENTE'}
 ]);
 const [stillClosed]=await sql.unsafe('select * from qx_specialist_offer where day=$1',[closedDate]);
 expect(stillClosed).toEqual({...closed,open:false});
 expect(await sql.unsafe('select id from qx_specialist_offer where day=$1',[assignedDate])).toHaveLength(0);
 expect(await sql.unsafe('select id from qx_program_slot where day=$1',[assignedDate])).toHaveLength(2);
 const repeated=await call(admin,'offers',block,opts);
 expect(repeated.status).toBe(200);expect(repeated.data.created).toBe(0);
 expect((await call(a,'offers',block,opts)).status).toBe(403);
 for(const variant of [{month:'2029-13'},{weekdays:[]},{weekdays:[0]},{weekdays:['1']},{start:'25:00'},{date:today},{repeatWeekly:true}]){
  expect((await call(admin,'offers',{...block,...variant},opts)).status).toBe(400);
 }
});

test('apertura mensual rollback completo si falla una de las escrituras',async()=>{
 const month='2032-02',room='QNO 1',start='07:00',end='09:00';
 expect(await sql.unsafe('select id from qx_specialist_offer where day like $1',[month+'-%'])).toHaveLength(0);
 const failing={...sql,begin:(callback:any)=>sql.begin(async(tx:any)=>{
  let inserts=0;
  return callback({...tx,unsafe:(query:string,args:any[])=>{
   if(query.startsWith('insert into qx_specialist_offer')&&++inserts===2)throw Error('Fallo sintético');
   return tx.unsafe(query,args);
  }});
 })};
 await expect(call(admin,'offers',{month,room,start,end,weekdays:[1,7]},{sql:failing})).rejects.toThrow('Fallo sintético');
 expect(await sql.unsafe('select id from qx_specialist_offer where day like $1',[month+'-%'])).toHaveLength(0);
 const retried=await call(admin,'offers',{month,room,start,end,weekdays:[1,7]});
 expect(retried.status).toBe(201);
 expect(retried.data.createdDates).toContain('2032-02-29');
 expect(retried.data.createdDates.every((day:string)=>/^2032-02-/.test(day))).toBe(true);
});

test('solo Anestesia comparte sala con una especialidad y la devolución exige motivo',async()=>{
 const date='2033-01-10',start='08:00',end='10:00',anes={uid:'anes',role:'ESPECIALISTA',user:'anestesia'};
 await open(date,'QNO 1','07:00','13:00');
 const first=await post(a,date,start,end),other=await post(b,date,start,end),parallel=await post(anes,date,start,end);
 expect([first.status,other.status,parallel.status]).toEqual([201,201,201]);
 const approve=(id:string)=>call(admin,'decision',{id,action:'approve',room:'QNO 1'});
 const accepted=await approve(first.data.id);expect(accepted.status).toBe(200);
 expect((await approve(other.data.id)).status).toBe(409);
 expect((await approve(parallel.data.id)).status).toBe(200);
 expect(await sql.unsafe('select id from qx_program_slot where day=$1',[date])).toHaveLength(2);
 expect((await call(a,'return-hours',{id:first.data.id,reason:'Cambio'})).status).toBe(403);
 expect((await call(admin,'return-hours',{id:first.data.id,reason:'   '})).status).toBe(400);
 expect((await call(admin,'return-hours',{id:first.data.id,reason:'Cambio de disponibilidad'})).status).toBe(200);
 expect(await sql.unsafe('select id from qx_program_slot where day=$1',[date])).toHaveLength(1);
 expect((await availability(a,'2033-01')).data.requests[0]).toMatchObject({status:'CANCELADA',cancelStatus:'DEVUELTA',cancelResponse:'Cambio de disponibilidad',room:'QNO 1'});
 expect((await approve(other.data.id)).status).toBe(200);
});
test('la cancelación de una franja ya retirada se puede aprobar sin motivo y reintentar',async()=>{
 const date='2033-01-11';await open(date,'QNO 1','07:00','13:00');
 const r=await post(a,date,'08:00','10:00'),id=r.data.id;
 const accepted=await call(admin,'decision',{id,action:'approve',room:'QNO 1'});
 expect(accepted.status).toBe(200);
 expect((await call(a,'cancel-request',{id,reason:'No disponible'})).status).toBe(201);
 await sql.unsafe('delete from qx_program_slot where id=$1',[accepted.data.slotId]);
 expect((await call(admin,'cancel-decision',{id,action:'approve'})).status).toBe(200);
 expect((await call(admin,'cancel-decision',{id,action:'approve'})).data.repeated).toBe(true);
 expect((await availability(a,'2033-01')).data.requests.find((r:any)=>r.id===id)).toMatchObject({status:'CANCELADA',cancelStatus:'APROBADA'});
});


test('dos quirófanos disponibles, bloque aprobado editable y protegido mientras tenga pacientes',async()=>{
 const day='2027-08-16';
 for(const room of conf.qnos)expect((await open(day,room)).status).toBe(201);
 const request=await post(a,day,'08:00','10:00');
 expect(request.status).toBe(201);
 const id=request.data.id;
 const inbox=await availability(admin,'2027-08');
 expect(inbox.data.requests.find((r:any)=>r.id===id)).toMatchObject({eligibleRooms:conf.qnos,
  roomOptions:conf.qnos.map(room=>({room,reason:''}))});
 expect(inbox.data.booked).toHaveLength(0);
 const approved=await call(admin,'decision',{id,action:'approve',room:'QNO 1'});
 expect(approved.status).toBe(200);
 const patch={id,date:day,room:'QNO 2',start:'08:30',end:'10:00'};
 const payload={id:'caso-ficticio',paciente:'Paciente ficticio',fecha:day,hora:'07:45',tiempoQx:45,estado:'PROGRAMADO',qno:'QNO 1'};
 await sql.unsafe('insert into qx_cases values($1,$2::jsonb)',[day,JSON.stringify(payload)]);
 const conflicts=[{id:payload.id,patient:payload.paciente,date:day,time:payload.hora,status:payload.estado,canMove:true}];
 expect((await call(admin,'block-cases?kind=approved&id='+id)).data.cases).toEqual(conflicts);
 expect(await call(admin,'edit-block',patch)).toMatchObject({status:409,data:{cases:conflicts}});
 expect(await call(admin,'return-hours',{id,reason:'Corrección'})).toMatchObject({status:409,data:{cases:conflicts}});
 expect((await availability(admin,'2027-08')).data.booked).toMatchObject([{room:'QNO 1',specialist:'ANA DEMO',start:'08:00'}]);
 await sql.unsafe('update qx_cases set payload=$2::jsonb where surgery_date=$1',[day,JSON.stringify({...payload,estado:'CANCELADO'})]);
 expect((await call(admin,'edit-block',patch)).status).toBe(200);
 expect((await availability(admin,'2027-08')).data.booked).toMatchObject([{room:'QNO 2',specialist:'ANA DEMO',start:'08:30'}]);
 expect((await availability(a,'2027-08')).data.requests.find((r:any)=>r.id===id)).toMatchObject({room:'QNO 2',start:'08:30',end:'10:00'});
});

test('editar cupo sin casos actualiza el calendario; manual no puede editarse ni borrarse con un paciente',async()=>{
 const day='2027-09-20';
 expect((await open(day)).status).toBe(201);
 const offer=(await availability(admin,'2027-09')).data.slots[0];
 expect((await call(admin,'offers',{action:'edit',id:offer.id,date:day,room:'QNO 2',start:'10:00',end:'12:00'})).status).toBe(200);
 expect((await availability(admin,'2027-09')).data.slots).toMatchObject([{id:offer.id,room:'QNO 2',start:'10:00'}]);
 const gridWrite=async(path:string,payload?:any)=>{
  const u=new URL('https://qx.example/api/programming/'+path);
  const r=await handleProgrammingWorkspace(new Request(u,payload?{method:'POST',body:JSON.stringify(payload)}:{}),u,{...common,s:admin,permissions:['PROGRAMACION_EDITAR']});
  return {status:r.status,data:await r.json()};
 };
 const block=await gridWrite('grid',{date:day,room:'QNO 2',start:'10:00',end:'12:00',specialist:'Cirujana demo',specialty:'Cirugía'});
 expect(block.status).toBe(200);
 const p={id:'caso-bloqueado',paciente:'Paciente ficticio',fecha:day,hora:'11:00',tiempoQx:25,estado:'PROGRAMADO',qno:'QNO 2'};
 await sql.unsafe('insert into qx_cases values($1,$2::jsonb)',[day,JSON.stringify(p)]);
 const id=block.data.id;
 expect((await gridWrite('block-cases?id='+id)).data.cases).toMatchObject([{id:p.id,canMove:true}]);
 expect((await gridWrite('grid',{action:'delete',id})).status).toBe(409);
 expect((await gridWrite('grid',{id,date:day,room:'QNO 2',start:'10:00',end:'13:00',specialist:'Cirujana demo',specialty:'Cirugía'})).status).toBe(409);
 expect((await call(admin,'offers',{action:'edit',id:offer.id,date:day,room:'QNO 1',start:'10:00',end:'12:00'})).status).toBe(409);
});
