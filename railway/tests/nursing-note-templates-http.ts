// Standalone integration check against disposable PostgreSQL-compatible storage.
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {mock} from 'bun:test';
import {PGlite} from '@electric-sql/pglite';
import {pgliteAdapter} from './pglite-adapter';
const engine = new PGlite();
mock.module('postgres', () => ({default: (_url, options) => {
  const adapter = pgliteAdapter(engine);
  const ready = options?.connection?.search_path ? engine.exec('set search_path=qx_simulation') : Promise.resolve();
  return {...adapter, async unsafe(sql,args=[]) {await ready; return adapter.unsafe(sql,args)}, async begin(callback){await ready;return adapter.begin(callback)}};
}}));
const pin = 'NursingTest7';
Object.assign(Bun.env, {
  DATABASE_URL:'postgresql://local@localhost/never-connect', DATA_MODE:'SIMULATED', DB_SCHEMA:'qx_simulation',
  DEMO_ADMIN_PIN:pin, PORT:'18869', SESSION_SECRET:randomBytes(32).toString('hex'), AUTH_PEPPER:randomBytes(32).toString('hex')
});
await import('../server.ts');
const base = 'http://127.0.0.1:18869';
const route = '/api/nursing-note-templates';
let receivedCookie = '';
async function request(path, expected, cookie = '', payload?:object, origin?:string) {
  const response = await fetch(base + path, {
    ...(payload === undefined ? {} : {method:'POST',body:JSON.stringify(payload)}),
    headers:{'content-type':'application/json',...(cookie ? {cookie} : {}),...(origin ? {origin} : {})}
  });
  const data = await response.json();
  receivedCookie = response.headers.get('set-cookie')?.split(';')[0] ?? '';
  assert.equal(response.status,expected,path + ': ' + JSON.stringify(data));
  return data as any;
}
async function login(user:string) {
  await request('/api/login',200,'',{user,pin});
  assert(receivedCookie);
  return receivedCookie;
}
try {
  await request(route,401);
  const admin = await login('demo');
  for (const [id, permisos] of [
    ['COORDINADOR',['OPERACION_VER','COORDINACION_VER']],
    ['ENFERMERIA_TEST',['OPERACION_VER','COORDINACION_VER']],
    ['AUXILIAR_TEST',['OPERACION_FLUJO']],
    ['SIN_OPERATIVO_TEST',['PROGRAMACION_VER']]
  ] as [string,string[]][]) {
    await request('/api/roles',200,admin,{id,nombre:id,permisos});
    await request('/api/users',200,admin,{usuario:id.toLowerCase(),rol:id,nombre:id,cargo:id,pin,document:'DOC-'+id.replaceAll('_','-'),documentType:'OT'});
  }
  const coord = await login('coordinador');
  const nurse = await login('enfermeria_test');
  const aux = await login('auxiliar_test');
  const other = await login('sin_operativo_test');
  const note = {title:'Nota de prueba',text:'Hora: [ ]\nDescripción: [ ]'};
  assert.deepEqual(await request(route,200,coord),{templates:[],canCreate:true});
  await request(route,403,coord,note,'https://different.invalid');
  await request(route,400,coord,{title:'Nueva',text:' '});
  const created = await request(route,201,coord,note);
  assert.equal(created.template.text,note.text);
  await request(route,409,coord,{...note,title:note.title.toUpperCase()});
  for(const reader of [nurse,aux]) {
    assert.deepEqual(await request(route,200,reader),{templates:[created.template],canCreate:false});
    await request(route,403,reader,{title:'Prohibida',text:'[ ]'});
  }
  await request(route,403,other);
  await request(route,403,other,note);
  const {site} = await request('/api/sites',201,admin,{name:'Sede ficticia dos',rooms:['QNO 2']});
  const secondRoute = route + '?site=' + encodeURIComponent(site.id);
  await request(secondRoute,403,coord);
  assert.deepEqual(await request(secondRoute,200,admin),{templates:[],canCreate:true});
  const separate = await request(secondRoute,201,admin,{...note,text:'Plantilla exclusiva de segunda sede'});
  assert.notEqual(separate.template.id,created.template.id);
  assert.deepEqual(await request(route,200,aux),{templates:[created.template],canCreate:false});
  console.log('PASS: Coordinación guarda plantillas; enfermería y auxiliares solo leen; demás accesos rechazados.');
} finally {
  await engine.close();
  process.exitCode ||= 0;
}
process.exit();
