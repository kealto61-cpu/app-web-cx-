import {expect,test} from 'bun:test';
import {makeFirstAccess,supportsFirstAccess,verifyFirstAccess} from '../first-access';
const data={institution:'Clínica Aurora',lastFour:'0123',uid:'staff-one',version:'1',pepper:'test-pepper-with-no-production-secret',now:1000};
test('uses only last four, normalizes institutional name and never stores plaintext activation material',()=>{
 const generated=makeFirstAccess(data)!;
 expect(generated.temporary).toBe('clinicaaurora0123');
 expect(generated.activation).toHaveLength(32);
 expect(generated.activation).not.toBe(makeFirstAccess(data)?.activation);
 expect(Object.keys(generated.record).sort()).toEqual(['expiresAt','verifier','version']);
 expect(makeFirstAccess({...data,lastFour:'1099990123'})).toBeNull();
 expect(makeFirstAccess({...data,institution:''})).toBeNull();
});
test('activation requires both factors, exact account/version, and expires',()=>{
 const {record,temporary,activation,expiresAt}=makeFirstAccess(data)!;
 const values={...data,temporary,activation};
 expect(verifyFirstAccess(record,values)).toBe(true);
 expect(verifyFirstAccess(record,{...values,activation:''})).toBe(false);
 expect(verifyFirstAccess(record,{...values,temporary:'clinicaaurora9999'})).toBe(false);
 expect(verifyFirstAccess(record,{...values,uid:'other'})).toBe(false);
 expect(verifyFirstAccess(record,{...values,version:'2'})).toBe(false);
 expect(verifyFirstAccess(record,{...values,now:expiresAt})).toBe(false);
 expect(verifyFirstAccess(undefined,values)).toBe(false);
});
test('first-access supports operational roles without enabling privileged roles',()=>{
 expect(supportsFirstAccess('AUXILIAR_ENFERMERIA')).toBe(true);
 expect(supportsFirstAccess('ESPECIALISTA')).toBe(true);
 for(const role of ['FARMACIA','PROGRAMACION','COMPRAS','CENTRAL_ESTERILIZACION'])expect(supportsFirstAccess(role)).toBe(true);
 for(const role of ['SUPERADMIN','ADMIN','COORDINADOR','AUDITOR','DESCONOCIDO'])expect(supportsFirstAccess(role)).toBe(false);
});
