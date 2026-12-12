import {test,expect} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
import {listTurnChiefs} from '../turn-chief';
test('lista enfermería profesional activa sin restringir sede ni exponer el perfil',async()=>{
 const engine=new PGlite();
 try{
  const db=pgliteAdapter(engine);
  await db.unsafe('create table qx_users(user_id text,payload jsonb); create table qx_roles(payload jsonb);');
  for(const [code,name,state] of [['ENFERMERIA','Enfermería profesional','ACTIVO'],['OPERADOR','Operativo','ACTIVO'],['INACTIVO','Enfermería','INACTIVO']])
   await db.unsafe('insert into qx_roles values($1::jsonb)',[JSON.stringify({'ID ROL':code,NOMBRE:name,ESTADO:state})]);
  for(const [id,name,job,role,state,site] of [
   ['USR-1','Ana','Enfermera jefe','ENFERMERIA','ACTIVO','norte'],
   ['USR-2','Bruno','Enfermero profesional','OPERADOR','ACTIVO','sur'],
   ['USR-3','Carmen','Auxiliar de enfermería','ENFERMERIA','ACTIVO','norte'],
   ['USR-4','Diego','Enfermero','OPERADOR','INACTIVO','norte'],
   ['USR-5','Ema','Enfermera','INACTIVO','ACTIVO','principal'],
   ['USR-6','Fabio','Médico','OPERADOR','ACTIVO','sur']
  ]) await db.unsafe('insert into qx_users values($1,$2::jsonb)',[id,JSON.stringify({NOMBRE:name,CARGO:job,ROL:role,ESTADO:state,'SEDES AUTORIZADAS':[site],'DOCUMENTO PERFIL CIFRADO':'FICTICIO','HASH PIN':'FICTICIO'})]);
  expect(await listTurnChiefs(db)).toEqual([{id:'USR-1',name:'Ana',job:'Enfermera jefe'},{id:'USR-2',name:'Bruno',job:'Enfermero profesional'}]);
  expect(await listTurnChiefs(db,'USR-2')).toHaveLength(1);
  expect(await listTurnChiefs(db,'USR-3')).toEqual([]);
 }finally{await engine.close()}
});
