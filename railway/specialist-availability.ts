import {randomUUID} from 'node:crypto';
import {isProgramDay,programMinute} from './programming-workspace.ts';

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
const detailQuery=`select b.id,b.offer_id as "offerId",o.day as date,o.room,b.start_time as start,b.end_time as end,b.status,b.reason,
 b.slot_id as "slotId",b.submitted_at as "submittedAt",b.decided_at as "decidedAt",b.decided_by as "decidedBy"`;
const joins=' from qx_specialist_bid b join qx_specialist_offer o on o.id=b.offer_id';
const userFields=`,u.payload->>'NOMBRE' as specialist,u.payload->>'SERVICIO' as specialty`;
export async function handleSpecialistAvailability(req:Request,url:URL,d:any){
 const {sql,s,userTable='qx_users',permissions,hasPermission,json,body,audit,operationalConfig,mapCase,nowBog}=d;
 const specialist=s.role==='ESPECIALISTA',admin=!specialist&&hasPermission(permissions,'PROGRAMACION_EDITAR');
 const path=url.pathname.split('/').at(-1);
 if(!(specialist||admin))return json({error:'No tiene permiso para esta acción.'},403);
 const [today,local]=nowBog().split(' '),now=local.slice(0,5);
 const cfg=await operationalConfig(),rooms:string[]=cfg.qnos;
 const accountName=String(d.account?.payload?.['NOMBRE']||'').trim(),isAnesthetist=anesthesia(d.account?.payload?.['SERVICIO']);
 if(req.method==='GET'&&path==='program'){
  if(!specialist)return json({error:'Esta vista corresponde al especialista.'},403);
  const month=url.searchParams.get('month')||'';
  if(!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
  const rows=await sql.unsafe(`select p.day,p.revision,p.snapshot from qx_program_publication p
   join (select day,max(revision) as revision from qx_program_publication where day like $1 group by day) current_revision
    on current_revision.day=p.day and current_revision.revision=p.revision
   where exists (select 1 from qx_specialist_bid b join qx_program_slot slot on slot.id=b.slot_id where b.uid=$2 and b.status='APROBADA' and slot.day=p.day)
   order by p.day`,[month+'-%',s.uid]);
  const own=await sql.unsafe(`select slot.day,slot.room,slot.specialist,slot.specialty,slot.start_time,slot.end_time
   from qx_specialist_bid b join qx_program_slot slot on slot.id=b.slot_id
   where b.uid=$1 and b.status='APROBADA' and slot.day like $2`,[s.uid,month+'-%']);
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
 if(req.method==='GET'&&path==='availability'){
  const month=url.searchParams.get('month')||'';
  if(!isProgramDay(month+'-01'))return json({error:'Seleccione un mes válido.'},400);
  const prefix=month+'-%';
  const [offers,requests,busy]=await Promise.all([
   sql.unsafe('select * from qx_specialist_offer where day like $1 order by day,start_time,room',[prefix]),
   admin?sql.unsafe(detailQuery+userFields+joins+' left join '+userTable+' u on u.user_id=b.uid where o.day like $1 order by case when b.status=\'PENDIENTE\' then 0 else 1 end,o.day,b.start_time,b.submitted_at',[prefix]):
    sql.unsafe(`select b.id,o.day as date,o.room,b.start_time as start,b.end_time as end,b.status,b.reason`+joins+' where o.day like $1 and b.uid=$2 order by o.day,b.start_time',[prefix,s.uid]),
   specialist?Promise.all([busyFor(sql,prefix,false,mapCase),d.otherBusy?.(prefix,accountName)||[]]).then(x=>x.flat()):[]
  ]);
  const slots=admin?offers.map((o:any)=>({id:o.id,date:o.day,room:o.room,start:o.start_time,end:o.end_time,open:o.open})):
   offers.filter((o:any)=>o.open&&o.day>=today&&rooms.includes(o.room)).flatMap((o:any)=>available(o,busy,accountName,today,now,isAnesthetist).map(r=>({id:o.id,date:o.day,room:o.room,start:clock(r.start),end:clock(r.end)})));
  return json({slots,requests,rooms:admin?rooms:undefined,today,month});
 }
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 const origin=req.headers.get('origin');
 if(origin){let same=false;try{const actual=new URL(origin);same=['http:','https:'].includes(actual.protocol)&&actual.host===url.host}catch{}if(!same)return json({error:'Origen no autorizado.'},403)}
 const b=await body(req);
 if(path==='offers'&&admin){
  const day=limit(b?.date,10),room=limit(b?.room,40),start=limit(b?.start,5),end=limit(b?.end,5),id=limit(b?.id,36);
  if(b?.action==='close'){
   if(!isId(id))return json({error:'Franja inválida.'},400);
   const closed=await sql.begin(async(tx:any)=>{
    const hit=await tx.unsafe('update qx_specialist_offer set open=false where id=$1 and open returning id',[id]);
    if(hit.length)await tx.unsafe("update qx_specialist_bid set status='NO DISPONIBLE',decided_at=now(),decided_by=$2,reason='La franja fue cerrada por Programación.' where offer_id=$1 and status='PENDIENTE'",[id,s.user]);
    return hit.length;
   });
   if(!closed)return json({error:'La franja ya está cerrada o no existe.'},409);
   await audit(s,'CERRAR FRANJA','MALLA DE ESPECIALISTAS',id,'Postulaciones cerradas');return json({ok:true});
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
  const offerId=limit(b?.offerId,36),start=limit(b?.start,5),end=limit(b?.end,5),r=range(start,end);
  if(!isId(offerId)||!(r.start<r.end)||!accountName)return json({error:'Seleccione una franja y un horario válido.'},400);
  const result=await sql.begin(async(tx:any)=>{
   const offers=await tx.unsafe('select * from qx_specialist_offer where id=$1 for update',[offerId]),o=offers[0];
   if(!o?.open||o.day<today||!rooms.includes(o.room))return {error:'Esa franja ya no está disponible.'};
   const busy=await busyFor(tx,o.day,true,mapCase);
   const cross=await d.across?.(tx,{fecha:o.day,hora:start,end,especialista:accountName});
   if(cross)return {error:cross};
   if(!available(o,busy,accountName,today,now,isAnesthetist).some(a=>a.start<=r.start&&a.end>=r.end))return {error:'Ese horario ya no está disponible o se cruza con un turno suyo.'};
   const dup=await tx.unsafe("select id from qx_specialist_bid where uid=$1 and offer_id=$2 and start_time=$3 and end_time=$4 and status='PENDIENTE'",[s.uid,offerId,start,end]);
   if(dup.length)return {id:dup[0].id,repeated:true};
   const id=randomUUID();
   await tx.unsafe('insert into qx_specialist_bid(id,offer_id,uid,start_time,end_time) values($1,$2,$3,$4,$5)',[id,offerId,s.uid,start,end]);
   return {id};
  });
  if(result.error)return json(result,409);
  if(!result.repeated)await audit(s,'POSTULAR FRANJA','MALLA DE ESPECIALISTAS',result.id,start+'–'+end);
  return json({ok:true,...result},result.repeated?200:201);
 }
 if(path==='decision'&&admin){
  const id=limit(b?.id,36),action=b?.action,why=limit(b?.reason,240);
  if(!isId(id)||!['approve','reject'].includes(action))return json({error:'Decisión inválida.'},400);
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
   const requested=range(r.start_time,r.end_time);
   const busy=await busyFor(tx,o.day,true,mapCase);
   if(!o.open||o.day<today||!rooms.includes(o.room)||!available(o,busy,profile.NOMBRE,today,now,anesthesia(profile.SERVICIO)).some(a=>a.start<=requested.start&&a.end>=requested.end))return {error:'La franja ya se ocupó, cerró o se cruza con otro turno del especialista.',code:409};
   const cross=await d.across?.(tx,{fecha:o.day,hora:r.start_time,end:r.end_time,especialista:profile.NOMBRE});
   if(cross)return {error:cross,code:409};
   const key=randomUUID();
   await tx.unsafe('insert into qx_program_slot(id,day,room,specialist,specialty,start_time,end_time) values($1,$2,$3,$4,$5,$6,$7)',[key,o.day,o.room,String(profile.NOMBRE).trim().toUpperCase(),String(profile.SERVICIO||'').trim().toUpperCase(),r.start_time,r.end_time]);
   await tx.unsafe("update qx_specialist_bid set status='APROBADA',slot_id=$2,decided_at=now(),decided_by=$3 where id=$1",[id,key,s.user]);
   const contenders=await tx.unsafe(`select b.id,b.uid,o.room,u.payload->>'SERVICIO' as specialty from qx_specialist_bid b join qx_specialist_offer o on b.offer_id=o.id
    left join ${userTable} u on u.user_id=b.uid where b.status='PENDIENTE' and o.day=$1 and (o.room=$2 or b.uid=$3) and b.start_time<$4 and b.end_time>$5`,
    [o.day,o.room,r.uid,r.end_time,r.start_time]);
   const expired=contenders.filter((x:any)=>x.uid===r.uid||anesthesia(x.specialty)===anesthesia(profile.SERVICIO)).map((x:any)=>x.id);
   if(expired.length)await tx.unsafe("update qx_specialist_bid set status='NO DISPONIBLE',decided_at=now(),decided_by=$1,reason='Otro turno aprobado se cruza con este horario.' where id=any($2::text[])",[s.user,expired]);
   return {slotId:key};
  });
  if(result.error)return json({error:result.error},result.code);
  if(!result.repeated)await audit(s,action==='approve'?'APROBAR POSTULACIÓN':'RECHAZAR POSTULACIÓN','MALLA DE ESPECIALISTAS',id,result.slotId||why);
  return json({ok:true,...result});
 }
 return json({error:'No tiene permiso para esta acción.'},403);
}
