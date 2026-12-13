import {handleSpecialistCases} from './specialist-cases.ts';
import {randomUUID} from 'node:crypto';
import {isProgramDay,programMinute,overlappingBlockCases,blockPatientsError,blockHasStarted} from './programming-workspace.ts';

export const specialistRole={'ID ROL':'ESPECIALISTA','NOMBRE':'Especialista','DESCRIPCIÓN':'Consulta franjas, envía postulaciones y ve solo su programa publicado.','ESTADO':'ACTIVO','PERMISOS JSON':'[]','SISTEMA':'SI'};
type Range={start:number,end:number};
const normalize=(s:unknown)=>String(s??'').trim().toUpperCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'');
const limit=(v:unknown,n:number)=>typeof v==='string'&&v.length<=n?v.trim():'';
const anesthesia=(v:unknown)=>['ANESTESIA','ANESTESIOLOGIA'].includes(normalize(v));
const intersects=(x:Range,y:Range)=>x.start<y.end&&x.end>y.start;
const range=(start:string,end:string):Range=>({start:programMinute(start),end:programMinute(end)});
const clock=(x:number)=>String(Math.floor(x/60)).padStart(2,'0')+':'+String(x%60).padStart(2,'0');
export function freeFragments(window:Range,busy:Range[]){
 return busy.filter(x=>x.start<x.end&&intersects(window,x)).sort((a,b)=>a.start-b.start).reduce((pieces,b)=>pieces.flatMap(p=>!intersects(p,b)?[p]:[
  ...(p.start<b.start?[{start:p.start,end:b.start}]:[]),...(b.end<p.end?[{start:b.end,end:p.end}]:[])
 ]),[window]);
}
const isId=(id:string)=>/^[a-f0-9-]{36}$/i.test(id);

async function busyFor(db:any,dayLike:string,exact:boolean,mapCase:any){
 const where=exact?'=$1':'like $1';
 const slots=await db.unsafe('select * from qx_program_slot where day '+where,[dayLike]);
 const cases=await db.unsafe('select payload from qx_cases where surgery_date '+where,[dayLike]);
 return [
  ...slots.map((r:any)=>({day:r.day,room:r.room,specialist:r.specialist,anesthesia:anesthesia(r.specialty),...range(r.start_time,r.end_time)})),
  ...cases.map((r:any)=>mapCase(r.payload)).filter((r:any)=>!['CANCELADO','PENDIENTE PROGRAMACIÓN'].includes(r.estado)).flatMap((r:any)=>{
    const start=programMinute(String(r.hora||'').slice(0,5));
    const block={day:r.fecha,room:r.qno,start,end:start+Math.min(1440,Math.max(1,Number(r.tiempoQx)||1))};
    return [{...block,specialist:r.especialista,anesthesia:false},...(r.anestesiologo?[{...block,specialist:r.anestesiologo,anesthesia:true}]:[])];
  })
 ];
}
function available(offer:any,busy:any[],name:string,today:string,now:string,isAnesthesia=false){
 const window=range(offer.start_time,offer.end_time);
 if(offer.day===today)window.start=Math.max(window.start,programMinute(now)+1);
 if(window.start>=window.end)return [];
 return freeFragments(window,busy.filter(b=>b.day===offer.day&&((normalize(b.room)===normalize(offer.room)&&Boolean(b.anesthesia)===isAnesthesia)||(name&&normalize(b.specialist)===normalize(name)))));
}
function approvalOptions(day:string,start:string,end:string,name:string,specialty:string,today:string,now:string,rooms:string[],offers:any[],busy:any[]){
 const requested=range(start,end),isAnesthesia=anesthesia(specialty);
 const allBlocked=(approvalIssue:string,short:string)=>({eligibleRooms:[] as string[],approvalIssue,roomOptions:rooms.map(room=>({room,reason:short}))});
 if(day<today||(day===today&&start<=now))return allBlocked('El horario solicitado ya comenzó o terminó.','Horario pasado');
 if(!name)return allBlocked('El perfil del especialista no tiene nombre registrado.','Falta el perfil');
 const sameDay=busy.filter(b=>b.day===day);
 if(sameDay.some(b=>normalize(b.specialist)===normalize(name)&&intersects(b,requested)))
  return allBlocked('El especialista ya tiene un turno o una cirugía que se cruza con este horario.','Cruce del especialista');
 const windows=offers.filter(o=>o.day===day&&o.open&&rooms.includes(o.room)&&programMinute(o.start_time)<=requested.start&&programMinute(o.end_time)>=requested.end);
 const roomOptions=rooms.map(room=>{
  const matching=windows.filter(o=>o.room===room);
  return {room,reason:!matching.length?'Sin franja habilitada':matching.some(o=>available(o,sameDay,name,today,now,isAnesthesia).some(f=>f.start<=requested.start&&f.end>=requested.end))?'':'Ocupado'};
 });
 const eligibleRooms=roomOptions.filter(x=>!x.reason).map(x=>x.room);
 const approvalIssue=eligibleRooms.length?'':windows.length?'Los quirófanos con franja habilitada ya están ocupados para parte del horario solicitado.':'No hay una franja abierta que cubra todo el horario solicitado.';
 return {eligibleRooms,approvalIssue,roomOptions};
}
const detailQuery=`select b.id,b.offer_id as "offerId",o.day as date,coalesce(sl.room,nullif(b.assigned_room,''),'') as room,b.start_time as start,b.end_time as end,b.status,b.reason,
 b.slot_id as "slotId",b.cancel_status as "cancelStatus",b.cancel_reason as "cancelReason",b.cancel_response as "cancelResponse",b.submitted_at as "submittedAt",b.decided_at as "decidedAt",b.decided_by as "decidedBy"`;
const joins=' from qx_specialist_bid b join qx_specialist_offer o on o.id=b.offer_id left join qx_program_slot sl on sl.id=b.slot_id';
const userFields=`,u.payload->>'NOMBRE' as specialist,u.payload->>'SERVICIO' as specialty`;
type OfferSkipReason='PASADA'|'INICIADA'|'TURNO_EXISTENTE'|'FRANJA_ABIERTA'|'FRANJA_CERRADA';
function monthlyOfferDates(month:string,weekdays:number[]){
 const wanted=new Set(weekdays),dates:string[]=[];
 const day=new Date(month+'-01T12:00:00Z');
 for(let i=1;i<=31;i++){
  const key=month+'-'+String(i).padStart(2,'0');
  day.setUTCDate(i);
  if(day.getUTCDate()!==i)break;
  if(wanted.has(day.getUTCDay()||7))dates.push(key);
 }
 return dates;
}
async function openMonthlyOffers(db:any,s:any,{month,weekdays,room,start,end,today,now}:{month:string;weekdays:number[];room:string;start:string;end:string;today:string;now:string}){
 const dates=monthlyOfferDates(month,weekdays),createdDates:string[]=[],skipped:{date:string;reason:OfferSkipReason}[]=[];
 const eligible=dates.some(day=>day>today||(day===today&&start>now));
 if(!eligible)return {createdDates,skipped:dates.map(date=>({date,reason:date<today?'PASADA':'INICIADA'}))};
 return db.begin(async(tx:any)=>{
  // The approval and manual-grid writes acquire the slot lock before offers.
  // Hold both through the scans and all inserts so a new assignment or offer
  // cannot slip in between validation and creation.
  await tx.unsafe('lock table qx_program_slot in share mode');
  await tx.unsafe('lock table qx_specialist_offer in share row exclusive mode');
  const args=[month+'-%',room,end,start];
  const offers=await tx.unsafe('select day,open from qx_specialist_offer where day like $1 and room=$2 and start_time<$3 and end_time>$4',args);
  const assignments=await tx.unsafe('select day,specialty,start_time,end_time from qx_program_slot where day like $1 and room=$2 and start_time<$3 and end_time>$4',args);
  const openDays=new Set(offers.filter((o:any)=>o.open).map((o:any)=>o.day));
  const closedDays=new Set(offers.filter((o:any)=>!o.open).map((o:any)=>o.day));
  const requested=range(start,end);
  const assignedDays=new Set(dates.filter(day=>[false,true].every(track=>!freeFragments(requested,
   assignments.filter((r:any)=>r.day===day&&anesthesia(r.specialty)===track).map((r:any)=>range(r.start_time,r.end_time))).length)));
  for(const date of dates){
   const reason:OfferSkipReason|undefined=date<today?'PASADA':date===today&&start<=now?'INICIADA':
      assignedDays.has(date)?'TURNO_EXISTENTE':openDays.has(date)?'FRANJA_ABIERTA':closedDays.has(date)?'FRANJA_CERRADA':undefined;
   if(reason){skipped.push({date,reason});continue;}
   await tx.unsafe('insert into qx_specialist_offer(id,day,room,start_time,end_time,created_by) values($1,$2,$3,$4,$5,$6)',[randomUUID(),date,room,start,end,s.user]);
   createdDates.push(date);
  }
  return {createdDates,skipped};
 });
}
export async function handleSpecialistAvailability(req:Request,url:URL,d:any){
 const {sql,s,userTable='qx_users',permissions,hasPermission,json,body,audit,operationalConfig,mapCase,nowBog}=d;
 const specialist=s.role==='ESPECIALISTA',admin=!specialist&&hasPermission(permissions,'PROGRAMACION_EDITAR');
 const path=url.pathname.split('/').at(-1);
 if(!(specialist||admin))return json({error:'No tiene permiso para esta acción.'},403);
 if(path==='assigned-cases'||path==='case-attachment'||path==='case-review'){
  if(!specialist)return json({error:'Esta vista corresponde al especialista.'},403);
  if(req.method!==(path==='case-review'?'POST':'GET'))return json({error:'Método no permitido.'},405);
  return await handleSpecialistCases(url,d,req);
 }
 const [today,local]=nowBog().split(' '),now=local.slice(0,5);
 const cfg=await operationalConfig(),rooms:string[]=cfg.qnos;
 const accountName=String(d.account?.payload?.['NOMBRE']||'').trim(),isAnesthetist=anesthesia(d.account?.payload?.['SERVICIO']);
 if(req.method==='GET'&&path==='program'){
  if(!specialist)return json({error:'Esta vista corresponde al especialista.'},403);
  const day=url.searchParams.get('date')||'',month=day?day.slice(0,7):url.searchParams.get('month')||'';
  if(day?!isProgramDay(day):!isProgramDay(month+'-01'))return json({error:'Selecciona una fecha válida.'},400);
  const pattern=day||month+'-%';
  const ownership="(slot.specialist_uid=$2 or (coalesce(slot.specialist_uid,'')='' and exists (select 1 from qx_specialist_bid b where b.slot_id=slot.id and b.uid=$2 and b.status='APROBADA')))";
  const rows=await sql.unsafe(`select p.day,p.revision,p.snapshot from qx_program_publication p
   join (select day,max(revision) as revision from qx_program_publication where day like $1 group by day) current_revision
   on current_revision.day=p.day and current_revision.revision=p.revision
   where exists (select 1 from qx_program_slot slot where slot.day=p.day and ${ownership})
   order by p.day`,[pattern,s.uid]);
  const own=await sql.unsafe(`select slot.day,slot.room,slot.specialist,slot.specialty,slot.start_time,slot.end_time
   from qx_program_slot slot where slot.day like $1 and ${ownership}`,[pattern,s.uid]);
  const program=rows.flatMap((p:any)=>(Array.isArray(p.snapshot?.rows)?p.snapshot.rows:[])
   .filter((c:any)=>{
     if(c.fecha!==p.day||['CANCELADO','CANCELADA'].includes(normalize(c.estado)))return false;
     const start=programMinute(c.hora),end=start+Math.max(1,Number(c.tiempoQx)||1);
     return own.some((slot:any)=>slot.day===p.day&&normalize(slot.room)===normalize(c.qno)&&
       programMinute(slot.start_time)<=start&&programMinute(slot.end_time)>=end&&
       normalize(slot.specialist)===normalize(anesthesia(slot.specialty)?c.anestesiologo:c.especialista));
   })
   .map((c:any)=>({date:p.day,time:c.hora,room:c.qno,patient:c.paciente,procedure:c.procedimiento,revision:p.revision})));
  return json({program});
 }
 if(req.method==='GET'&&path==='notifications'){
  if(!admin)return json({error:'Solo Programación puede ver estas notificaciones.'},403);
  const pending=await sql.unsafe(`select left(o.day,7) as month,count(*)::int as total from qx_specialist_bid b
    join qx_specialist_offer o on o.id=b.offer_id
    where (b.status='PENDIENTE' and o.day>=$1) or b.cancel_status='PENDIENTE'
    group by left(o.day,7) order by month`,[today]);
  return json({pending,total:pending.reduce((sum:number,r:any)=>sum+Number(r.total),0)});
 }
 if(req.method==='GET'&&path==='block-cases'){
  if(!admin)return json({error:'Solo Programación puede revisar estas franjas.'},403);
  const id=url.searchParams.get('id')||'',kind=url.searchParams.get('kind');
  if(!isId(id)||!['offer','approved'].includes(kind||''))return json({error:'Franja inválida.'},400);
  const [block]=await sql.unsafe(kind==='offer'?'select * from qx_specialist_offer where id=$1':"select sl.* from qx_program_slot sl join qx_specialist_bid b on sl.id=b.slot_id where b.id=$1 and b.status='APROBADA'",[id]);
  if(!block)return json({error:'La franja ya no existe.'},404);
  return json({cases:await overlappingBlockCases(sql,block,mapCase)});
 }
 if(req.method==='GET'&&path==='availability'){
  const month=url.searchParams.get('month')||'';
  if(!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
  const prefix=month+'-%';
  const [offers,requests,busy]=await Promise.all([
   sql.unsafe('select * from qx_specialist_offer where day like $1 order by day,start_time,room',[prefix]),
   admin?sql.unsafe(detailQuery+userFields+joins+' left join '+userTable+' u on u.user_id=b.uid where o.day like $1 order by case when b.status=\'PENDIENTE\' then 0 else 1 end,o.day,b.start_time,b.submitted_at',[prefix]):
    sql.unsafe(`select b.id,o.day as date,coalesce(sl.room,nullif(b.assigned_room,''),'') as room,b.start_time as start,b.end_time as end,b.status,b.reason,b.cancel_status as "cancelStatus",b.cancel_reason as "cancelReason",b.cancel_response as "cancelResponse",
    coalesce(b.status='APROBADA' and b.cancel_status<>'PENDIENTE' and (sl.day>$3 or (sl.day=$3 and sl.start_time>$4)),false) as "canCancel"`+joins+' where o.day like $1 and b.uid=$2 order by o.day,b.start_time',[prefix,s.uid,today,now]),
   specialist?Promise.all([busyFor(sql,prefix,false,mapCase),d.otherBusy?.(prefix,accountName)||[]]).then(x=>x.flat()):busyFor(sql,prefix,false,mapCase)
  ]);
  const ownPending=requests.filter((r:any)=>r.status==='PENDIENTE').map((r:any)=>({day:r.date,room:'',specialist:accountName,...range(r.start,r.end)}));
  const publishedOffers=offers.filter((o:any)=>o.open&&o.day>=today&&rooms.includes(o.room));
  const distinct=(entries:any[])=>[...new Map(entries.map(r=>[[r.date,r.start,r.end].join('|'),r])).values()];
  const slots=admin?offers.map((o:any)=>({id:o.id,date:o.day,room:o.room,start:o.start_time,end:o.end_time,open:o.open})):
   distinct(publishedOffers.flatMap((o:any)=>available(o,[...busy,...ownPending],accountName,today,now,isAnesthetist).map(r=>({date:o.day,start:clock(r.start),end:clock(r.end)}))));
  // The specialist receives only date/time availability, never room, names or case details.
  const freeByDay=new Map<string,Range[]>();
  if(specialist)for(const r of slots){const ranges=freeByDay.get(r.date)||[];ranges.push(range(r.start,r.end));freeByDay.set(r.date,ranges);}
  const unavailable=specialist?distinct(publishedOffers.flatMap((o:any)=>freeFragments(range(o.start_time,o.end_time),freeByDay.get(o.day)||[])
   .map(r=>({date:o.day,start:clock(r.start),end:clock(r.end)})))):undefined;
  const inbox=admin?requests.map((r:any)=>r.status==='PENDIENTE'?{...r,...approvalOptions(r.date,r.start,r.end,r.specialist,r.specialty,today,now,rooms,offers,busy)}
   :{...r,canReturn:r.status==='APROBADA'&&Boolean(r.slotId)&&(r.date>today||(r.date===today&&r.start>now))}):requests;
  const booked=admin?await sql.unsafe(`select sl.id,sl.day as date,sl.room,sl.specialist,sl.specialty,sl.specialist_uid as "specialistUid",sl.start_time as start,sl.end_time as end,
     b.id as "approvedBidId",b.cancel_status as "cancelStatus" from qx_program_slot sl left join qx_specialist_bid b on b.slot_id=sl.id and b.status='APROBADA'
     where sl.day like $1 order by sl.day,sl.room,sl.start_time`,[prefix]):undefined;
  return json({slots,requests:inbox,unavailable,booked,rooms:admin?rooms:undefined,today,now,month});
 }
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 const origin=req.headers.get('origin');
 if(origin){let same=false;try{const actual=new URL(origin);same=['http:','https:'].includes(actual.protocol)&&actual.host===url.host}catch{}if(!same)return json({error:'Origen no autorizado.'},403)}
 const b=await body(req);
 if(path==='offers'&&admin){
  const day=limit(b?.date,10),room=limit(b?.room,40),start=limit(b?.start,5),end=limit(b?.end,5),id=limit(b?.id,36);
  if(b?.action==='close'||b?.action==='edit'){
   const edit=b.action==='edit';
   if(!isId(id))return json({error:'Franja inválida.'},400);
   if(edit&&(!isProgramDay(day)||!rooms.includes(room)||!(programMinute(start)<programMinute(end))||blockHasStarted({day,start_time:start},today+' '+now)))
    return json({error:'Seleccione un quirófano habilitado y una franja futura válida.'},400);
   const result=await sql.begin(async(tx:any)=>{
    await tx.unsafe('lock table qx_cases in share row exclusive mode');
    await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
    await tx.unsafe('lock table qx_specialist_offer in share row exclusive mode');
    const [old]=await tx.unsafe('select * from qx_specialist_offer where id=$1 for update',[id]);
    if(!old?.open)return {error:'La franja ya está cerrada o no existe.'};
    const cases=await overlappingBlockCases(tx,old,mapCase);if(cases.length)return {error:blockPatientsError,cases};
    if(blockHasStarted(old,today+' '+now))return {error:'La franja ya inició.'};
    if(edit){
     if((await tx.unsafe("select 1 from qx_specialist_bid where offer_id=$1 and status in ('PENDIENTE','APROBADA')",[id])).length)
      return {error:'Resuelve las solicitudes pendientes o ajusta el turno aprobado desde su propia tarjeta.'};
     if((await tx.unsafe('select id from qx_specialist_offer where id<>$1 and day=$2 and room=$3 and (open and start_time<$5 and end_time>$4 or start_time=$4 and end_time=$5)',[id,day,room,start,end])).length)
      return {error:'Ya existe una franja para ese horario.'};
     const destinationCases=await overlappingBlockCases(tx,{day,room,start_time:start,end_time:end},mapCase);if(destinationCases.length)return {error:blockPatientsError,cases:destinationCases};
     await tx.unsafe('update qx_specialist_offer set day=$2,room=$3,start_time=$4,end_time=$5 where id=$1',[id,day,room,start,end]);
    }else await tx.unsafe('update qx_specialist_offer set open=false where id=$1',[id]);
    return {ok:true};
   });
   if(result.error)return json(result,409);
   await audit(s,edit?'EDITAR FRANJA':'CERRAR FRANJA','MALLA DE ESPECIALISTAS',id,edit?day+' · '+room:'Postulaciones cerradas');
   return json(result);
  }
  if(Object.hasOwn(b||{},'month')||Object.hasOwn(b||{},'weekdays')){
   const month=limit(b?.month,7),weekdays=b?.weekdays;
   if(b?.date||b?.repeatWeekly===true||!isProgramDay(month+'-01')||!rooms.includes(room)||!(programMinute(start)<programMinute(end))||
      !Array.isArray(weekdays)||weekdays.length<1||weekdays.length>7||weekdays.some((day:unknown)=>typeof day!=='number'||!Number.isInteger(day)||day<1||day>7))
    return json({error:'Seleccione un mes válido, los días de la semana y una franja para un quirófano habilitado.'},400);
   const result=await openMonthlyOffers(sql,s,{month,weekdays,room,start,end,today,now});
   const count=result.createdDates.length;
   if(count)await audit(s,'ABRIR FRANJAS MENSUALES','MALLA DE ESPECIALISTAS','',room+' · '+result.createdDates.join(', '));
   return json({ok:true,count,created:count,...result},count?201:200);
  }
  if(!isProgramDay(day)||day<today||!rooms.includes(room)||!(programMinute(start)<programMinute(end))||(day===today&&start<=now))return json({error:'Seleccione un quirófano habilitado y una franja futura válida.'},400);
  const dates=[day];
  if(b?.repeatWeekly===true){
   const next=new Date(day+'T12:00:00Z');
   for(let i=0;i<4;i++){next.setUTCDate(next.getUTCDate()+7);const d=next.toISOString().slice(0,10);if(d.slice(0,7)!==day.slice(0,7))break;dates.push(d)}
  }
  const created=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_specialist_offer in share row exclusive mode');
   for(const date of dates){
    const overlaps=await tx.unsafe('select id from qx_specialist_offer where day=$1 and room=$2 and open and start_time<$3 and end_time>$4',[date,room,end,start]);
    if(overlaps.length)return {error:date+': ya hay una franja abierta que se cruza.'};
   }
   for(const date of dates)await tx.unsafe('insert into qx_specialist_offer(id,day,room,start_time,end_time,created_by) values($1,$2,$3,$4,$5,$6) on conflict(day,room,start_time,end_time) do update set open=true,created_by=excluded.created_by,created_at=now()',[randomUUID(),date,room,start,end,s.user]);
   return {count:dates.length};
  });
  if(created.error)return json(created,409);
  await audit(s,'ABRIR FRANJAS','MALLA DE ESPECIALISTAS','',room+' · '+dates.join(', '));return json({ok:true,...created},201);
 }
 if(path==='requests'&&specialist){
  const different=Object.hasOwn(b||{},'selections'),multiple=different||Object.hasOwn(b||{},'dates');
  const input=different?b.selections:(Array.isArray(b?.dates)?b.dates:[b?.date]).map((date:unknown)=>({date,start:b?.start,end:b?.end}));
  if(!Array.isArray(input)||!input.length||input.length>62||(!different&&input.length>31)||!accountName||b?.room||b?.offerId)
   return json({error:'Selecciona hasta 62 cupos. Programación asigna el quirófano.'},400);
  const selected=input.map((v:any)=>({day:limit(v?.date,10),start:limit(v?.start,5),end:limit(v?.end,5),invalid:!!(v?.room||v?.offerId)}));
  if(selected.some(e=>e.invalid||!isProgramDay(e.day)||e.day<today||(e.day===today&&e.start<=now)||!(programMinute(e.start)<programMinute(e.end))))
   return json({error:'Selecciona fechas válidas y horarios futuros, sin asignar quirófano.'},400);
  const choices=[...new Map(selected.map(e=>[[e.day,e.start,e.end].join('|'),e])).values()].sort((a,b)=>a.day.localeCompare(b.day)||a.start.localeCompare(b.start));
  if(choices.some((e,i)=>i>0&&choices[i-1].day===e.day&&choices[i-1].end>e.start))
   return json({error:'No puedes solicitar horarios que se cruzan.'},400);
  const result=await sql.begin(async(tx:any)=>{
   const entries:{day:string;start:string;end:string;offer?:string;id:string;repeated?:boolean}[]=[];
   for(const day of [...new Set(choices.map(e=>e.day))]){
    const offers=await tx.unsafe('select * from qx_specialist_offer where day=$1 and open order by id for update',[day]);
    const pending=await tx.unsafe("select b.id,b.start_time,b.end_time from qx_specialist_bid b join qx_specialist_offer o on o.id=b.offer_id where b.uid=$1 and o.day=$2 and b.status='PENDIENTE'",[s.uid,day]);
    const busy=await busyFor(tx,day,true,mapCase);
    for(const {start,end} of choices.filter(e=>e.day===day)){
     const dup=pending.find((v:any)=>v.start_time===start&&v.end_time===end);
     if(dup){entries.push({day,start,end,id:dup.id,repeated:true});continue;}
     const r=range(start,end);
     if(pending.some((v:any)=>intersects(r,range(v.start_time,v.end_time))))return {error:day+': ese horario se cruza con una solicitud pendiente.'};
     const cross=await d.across?.(tx,{fecha:day,hora:start,end,especialista:accountName});
     if(cross)return {error:day+': '+cross};
     const offer=offers.find((x:any)=>rooms.includes(x.room)&&available(x,busy,accountName,today,now,isAnesthetist).some(a=>a.start<=r.start&&a.end>=r.end));
     if(!offer)return {error:day+': ese horario ya no está disponible o se cruza con un turno suyo.'};
     entries.push({day,start,end,offer:offer.id,id:randomUUID()});
    }
   }
   for(const e of entries)if(e.offer)await tx.unsafe('insert into qx_specialist_bid(id,offer_id,uid,start_time,end_time) values($1,$2,$3,$4,$5)',[e.id,e.offer,s.uid,e.start,e.end]);
   return {entries};
  });
  if(result.error)return json(result,409);
  const added=result.entries.filter((e:any)=>!e.repeated);
  for(const e of added)await audit(s,'POSTULAR FRANJA','MALLA DE ESPECIALISTAS',e.id,e.day+' '+e.start+'–'+e.end);
  const response=multiple?{requests:result.entries.map(({day,id,repeated,start,end}:any)=>({date:day,id,repeated:Boolean(repeated),...(different?{start,end}:{})})),created:added.length}:{id:result.entries[0].id,...(added.length?{}:{repeated:true})};
  return json({ok:true,...response},added.length?201:200);
 }
 if(path==='cancel-request'&&specialist){
  const id=limit(b?.id,36),reason=limit(b?.reason,240);
  if(!isId(id)||!reason)return json({error:'Indique el motivo de cancelación.'},400);
  const result=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_program_slot in share mode');
   return tx.unsafe(`update qx_specialist_bid b set cancel_status='PENDIENTE',cancel_reason=$3,cancel_requested_at=now(),
    cancel_decided_at=null,cancel_decided_by='',cancel_response='',assigned_room=sl.room
    from qx_program_slot sl where b.id=$1 and b.uid=$2 and sl.id=b.slot_id and b.status='APROBADA'
    and b.cancel_status<>'PENDIENTE' and sl.day>=$4 and (sl.day>$4 or sl.start_time>$5) returning b.id`,[id,s.uid,reason,today,now]);
  });
  if(!result.length)return json({error:'El turno no está disponible para solicitar su cancelación.'},409);
  await audit(s,'SOLICITAR CANCELACIÓN DE TURNO','MALLA DE ESPECIALISTAS',id,reason);
  return json({ok:true},201);
 }
 if(path==='edit-block'&&admin){
  const id=limit(b?.id,36),room=normalize(b?.room),start=limit(b?.start,5),end=limit(b?.end,5),day=limit(b?.date,10);
  if(!isId(id)||!rooms.includes(room)||!(programMinute(start)<programMinute(end))||!isProgramDay(day)||blockHasStarted({day,start_time:start},today+' '+now))
   return json({error:'Seleccione un quirófano habilitado y una franja futura válida.'},400);
  const result=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_cases in share row exclusive mode');
   await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
   const [bid]=await tx.unsafe("select * from qx_specialist_bid where id=$1 and status='APROBADA' for update",[id]);
   if(!bid)return {error:'El turno ya no está en la malla.'};
   const [slot]=await tx.unsafe('select * from qx_program_slot where id=$1',[bid.slot_id]);
   if(!slot)return {error:'El turno ya no está en la malla.'};
   const linkedCases=await overlappingBlockCases(tx,slot,mapCase);if(linkedCases.length)return {error:blockPatientsError,cases:linkedCases};
   if(blockHasStarted(slot,today+' '+now))return {error:'El turno ya inició.'};
   if(bid.cancel_status==='PENDIENTE')return {error:'Resuelve primero la solicitud de cancelación.'};
   // Do not silently expand or move the availability submitted by the specialist.
   if(day!==slot.day||start<bid.start_time||end>bid.end_time)return {error:'Para ampliar o cambiar la fecha, devuelve las horas y solicita una nueva postulación.'};
   const target={day,room,start_time:start,end_time:end};
   const cases=await overlappingBlockCases(tx,target,mapCase);if(cases.length)return {error:blockPatientsError,cases};
   const others=await tx.unsafe('select * from qx_program_slot where id<>$1 and day=$2 and start_time<$3 and end_time>$4',[slot.id,day,end,start]);
   if(others.some((r:any)=>(normalize(r.room)===room&&anesthesia(r.specialty)===anesthesia(slot.specialty))||normalize(r.specialist)===normalize(slot.specialist)))
    return {error:'El quirófano o el especialista ya tiene un turno en ese horario.'};
   const cross=await d.across?.(tx,{fecha:day,hora:start,end,especialista:slot.specialist});
   if(cross)return {error:cross};
   if(room!==normalize(slot.room)&&!(await tx.unsafe('select id from qx_specialist_offer where day=$1 and room=$2 and open and start_time<=$3 and end_time>=$4',[day,room,start,end])).length)
    return {error:'Ese quirófano no tiene una franja habilitada para el horario.'};
   await tx.unsafe('update qx_program_slot set room=$2,start_time=$3,end_time=$4 where id=$1',[slot.id,room,start,end]);
   await tx.unsafe('update qx_specialist_bid set assigned_room=$2,start_time=$3,end_time=$4 where id=$1',[id,room,start,end]);
   return {ok:true};
  });
  if(result.error)return json(result,409);
  await audit(s,'EDITAR TURNO APROBADO','MALLA DE ESPECIALISTAS',id,day+' · '+room+' · '+start+'–'+end);
  return json(result);
 }
 if((path==='cancel-decision'||path==='return-hours')&&admin){
  const returning=path==='return-hours',id=limit(b?.id,36),action=returning?'approve':b?.action,reason=limit(b?.reason,240);
  if(!isId(id)||!['approve','reject'].includes(action))return json({error:'Decisión inválida.'},400);
  if(returning&&!reason)return json({error:'Escribe una observación de hasta 240 caracteres.'},400);
  const result=await sql.begin(async(tx:any)=>{
   await tx.unsafe('lock table qx_cases in share row exclusive mode');
   await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
   const [bid]=await tx.unsafe('select * from qx_specialist_bid where id=$1 for update',[id]);
   if(!bid)return {error:'La solicitud no existe.'};
   if(!returning&&action==='approve'&&bid.status==='CANCELADA'&&bid.cancel_status==='APROBADA')return {ok:true,repeated:true};
   if(bid.status!=='APROBADA'||!returning&&bid.cancel_status!=='PENDIENTE')return {error:'La solicitud ya fue resuelta o no existe.'};
   if(action==='approve'){
    const [slot]=await tx.unsafe('select * from qx_program_slot where id=$1',[bid.slot_id]);
    if(returning&&!slot)return {error:'El turno ya no está en la malla.'};
    // A legacy cancellation can still be resolved when its slot was already removed.
    if(slot){
     if(slot.day<today||(slot.day===today&&slot.start_time<=now))return {error:'El turno ya inició. Registra el cambio por el flujo operativo.'};
     const cases=await overlappingBlockCases(tx,slot,mapCase);
     if(cases.length)return {error:'Hay pacientes programados en esa franja. Reubícalos antes de retirarla.',cases};
     await tx.unsafe('delete from qx_program_slot where id=$1',[bid.slot_id]);
    }
   }
   await tx.unsafe("update qx_specialist_bid set status=case when $5::boolean then 'CANCELADA' else status end,cancel_status=$2,cancel_decided_at=now(),cancel_decided_by=$3,cancel_response=$4 where id=$1",
    [id,returning?'DEVUELTA':action==='approve'?'APROBADA':'RECHAZADA',s.user,reason,action==='approve']);
   return {ok:true};
  });
  if(result.error)return json(result,409);
  if(!result.repeated)await audit(s,returning?'DEVOLVER HORAS':action==='approve'?'APROBAR CANCELACIÓN DE TURNO':'RECHAZAR CANCELACIÓN DE TURNO','MALLA DE ESPECIALISTAS',id,reason);
  return json(result);
 }
 if(path==='decision'&&admin){
  const id=limit(b?.id,36),action=b?.action,why=limit(b?.reason,240),room=normalize(b?.room);
  if(!isId(id)||!['approve','reject'].includes(action))return json({error:'Decisión inválida.'},400);
  if(action==='approve'&&!rooms.includes(room))return json({error:'Seleccione un quirófano habilitado.'},400);
  const result=await sql.begin(async(tx:any)=>{
   // Shared with manual grid writes; case scheduling takes qx_cases first.
   await tx.unsafe('lock table qx_cases in share row exclusive mode');
   await tx.unsafe('lock table qx_program_slot in share row exclusive mode');
   const ref=await tx.unsafe('select offer_id from qx_specialist_bid where id=$1',[id]);
   if(!ref.length)return {error:'La solicitud no existe.',code:404};
   const [o]=await tx.unsafe('select * from qx_specialist_offer where id=$1 for update',[ref[0].offer_id]);
   const [r]=await tx.unsafe('select * from qx_specialist_bid where id=$1 for update',[id]);
   if(r.status!=='PENDIENTE'){
    if(action==='approve'&&r.status==='APROBADA')return {slotId:r.slot_id,repeated:true};
    return {error:'La solicitud ya fue resuelta.',code:409};
   }
   if(action==='reject'){
    await tx.unsafe("update qx_specialist_bid set status='RECHAZADA',decided_at=now(),decided_by=$2,reason=$3 where id=$1",[id,s.user,why]);return {rejected:true};
   }
   const [u]=await tx.unsafe('select payload from '+userTable+' where user_id=$1',[r.uid]);
   const profile=u?.payload||{};
   if(!profile.NOMBRE||profile.ROL!=='ESPECIALISTA'||profile.ESTADO!=='ACTIVO')return {error:'La cuenta del especialista no está activa.',code:409};
   const busy=await busyFor(tx,o.day,true,mapCase);
   const options=await tx.unsafe('select * from qx_specialist_offer where day=$1 and open',[o.day]);
   const check=approvalOptions(o.day,r.start_time,r.end_time,profile.NOMBRE,profile.SERVICIO,today,now,rooms,options,busy);
   if(!check.eligibleRooms.includes(room))return {error:check.approvalIssue||room+' ya no cubre todo el horario solicitado. Sigue disponible: '+check.eligibleRooms.join(', ')+'.',code:409};
   const cross=await d.across?.(tx,{fecha:o.day,hora:r.start_time,end:r.end_time,especialista:profile.NOMBRE});
   if(cross)return {error:cross,code:409};
   const key=randomUUID();
   await tx.unsafe('insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time,specialist_uid) values($1,$2,$3,$4,$5,$6,$7,$8)',[key,o.day,room,String(profile.NOMBRE).trim().toUpperCase(),String(profile.SERVICIO||'').trim().toUpperCase(),r.start_time,r.end_time,r.uid]);
   await tx.unsafe("update qx_specialist_bid set status='APROBADA',slot_id=$2,decided_at=now(),decided_by=$3,assigned_room=$4 where id=$1",[id,key,s.user,room]);
   return {slotId:key};
  });
  if(result.error)return json({error:result.error},result.code);
  if(!result.repeated)await audit(s,action==='approve'?'APROBAR POSTULACIÓN':'RECHAZAR POSTULACIÓN','MALLA DE ESPECIALISTAS',id,result.slotId||why);
  return json({ok:true,...result});
 }
 return json({error:'No tiene permiso para esta acción.'},403);
}
