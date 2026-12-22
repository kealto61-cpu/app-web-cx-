import {test} from 'node:test';
import assert from 'node:assert/strict';
import {validateProgrammingAppointment as appointment,validateProgramPrintFields as print} from '../programming.ts';
test('Control POP',()=>{
 assert.ok(appointment({horaCitaPop:'08:00'}).error);
 for(const row of [{},{fechaCitaPop:'2028-02-29'},{fechaCitaPop:'2028-02-29',horaCitaPop:'00:00'}]) assert.ok(!appointment(row).error);
 assert.ok(appointment({fechaCitaPop:'2027-02-29'}).error);
});
test('Procedimientos adicionales',()=>{
 for(const row of [null,'texto',[],{cups:123,procedimiento:45},{cups:'1',procedimiento:'A',lateralidad:1}])
  assert.ok(print({procedimientosAdicionales:[row]}).error);
 assert.deepEqual(print({procedimientosAdicionales:[{}, {cups:'1',procedimiento:'A'}]}).payload?.['PROCEDIMIENTOS ADICIONALES'],[{cups:'1',procedimiento:'A',lateralidad:''}]);
});
