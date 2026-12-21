import {expect,test} from 'bun:test';
import {yearsOn,clinicalAge,clinicalFields,caseClinicalFields,stripClinicalFields} from '../patient-clinical';
test('age changes on the birthday and newborns display zero',()=>{
 expect(yearsOn('1990-12-16','2026-12-15')).toBe(35);
 expect(yearsOn('1990-12-16','2026-12-16')).toBe(36);
 expect(yearsOn('2026-12-15','2026-12-15')).toBe(0);
 expect(yearsOn('2026-02-30','2026-12-15')).toBeNull();
 expect(yearsOn('2027-01-01','2026-12-15')).toBeNull();
 expect(clinicalAge({EDAD:'25'},'2026-12-15')).toBe('25');
});
test('BMI uses kilograms and centimeters; absence is not reported as negative allergies',()=>{
 const {patch}=clinicalFields({pesoKg:'81',tallaCm:'180',estadoAlergias:'SI',alergias:' Látex '},'2026-12-15');
 expect(caseClinicalFields(patch!,'2026-12-15')).toMatchObject({pesoKg:81,tallaCm:180,imc:25,estadoAlergias:'SI',alergias:'Látex'});
 expect(caseClinicalFields({EDAD:'25'},'2026-12-15')).toMatchObject({imc:null,estadoAlergias:''});
 expect(stripClinicalFields({...patch,EDAD:'25'})).toEqual({EDAD:'25'});
 expect(clinicalFields({estadoAlergias:'SI'},'2026-12-15').error).toBeTruthy();
 expect(clinicalFields({tallaCm:-20},'2026-12-15').error).toBeTruthy();
 expect(clinicalFields({fechaNacimiento:'2026-12-16'},'2026-12-15').error).toBeTruthy();
 expect(clinicalFields({estadoAlergias:'NO'},'2026-12-15','',patch).patch).toMatchObject({'ESTADO ALERGIAS':'NO','ALERGIAS REGISTRADAS':''});
});
