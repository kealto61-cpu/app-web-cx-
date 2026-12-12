import {ident} from './sites';
type Profile={id:string,name:string,job:string,role:string,roleName:string};
const folded=(value:unknown)=>String(value??'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toUpperCase().replace(/[^A-Z0-9]+/g,' ').trim();
export function eligibleTurnChief(row:Profile){
 const job=folded(row.job), role=folded(row.role), roleName=folded(row.roleName);
 const nursing=/\b(?:ENFERMER[OA]S?|ENFERMERIA)\b/;
 const exclude=/\b(?:AUX(?:ILIAR(?:ES)?)?|TECNIC[OA]S?|ESTUDIANTE|PRACTICANTE)\b/;
 return Boolean(row.id&&row.name?.trim()&&roleName&&
   !exclude.test([job,role,roleName].join(' '))&&
   (nursing.test(job)||nursing.test(role)||nursing.test(roleName)));
}
export async function listTurnChiefs(db:any,selectedId?:string,root?:string){
 const prefix=root?ident(root)+'.':'';
 const rows=await db.unsafe(`select u.user_id as id,u.payload->>'NOMBRE' as name,
  u.payload->>'CARGO' as job,u.payload->>'ROL' as role,r.payload->>'NOMBRE' as "roleName"
  from ${prefix}qx_users u join ${prefix}qx_roles r on upper(r.payload->>'ID ROL')=upper(u.payload->>'ROL')
  where upper(u.payload->>'ESTADO')='ACTIVO' and upper(coalesce(r.payload->>'ESTADO','ACTIVO'))='ACTIVO'
  ${selectedId?'and u.user_id=$1':''}
  order by lower(u.payload->>'NOMBRE'),u.user_id`,selectedId?[selectedId]:[]);
 return rows.filter(eligibleTurnChief).map(({id,name,job}:Profile)=>({id,name:name.trim(),job:job?.trim()||''}));
}
