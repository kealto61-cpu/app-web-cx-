import {expect,test} from 'bun:test';
import {supportsProfileSignature,requiresProfessionalDocument,normalizeProfessionalDocument,specialistProfileSpecialty,validProfileSignature} from '../user-profile-fields';
test('only administrative profiles accept signature; administrative and medical profiles require identification',()=>{
 expect(supportsProfileSignature('ADMIN')).toBe(true);
 expect(supportsProfileSignature('ESPECIALISTA')).toBe(false);
 expect(requiresProfessionalDocument('ESPECIALISTA')).toBe(true);
 expect(requiresProfessionalDocument('ANESTESIÓLOGO')).toBe(true);
 expect(requiresProfessionalDocument('AUXILIAR_ENFERMERIA')).toBe(false);
 expect(normalizeProfessionalDocument(' 000001 ')).toBe('000001');
 expect(normalizeProfessionalDocument('1 000<script>')).toBe('');
 expect(validProfileSignature('data:image/svg+xml;base64,aaaa')).toBe(false);
});
test('preserves specialist scheduling without overloading the Surgery service',()=>{
 expect(specialistProfileSpecialty({ESPECIALIDAD:'Anestesiología',SERVICIO:'Cirugía',CARGO:'Médico'})).toBe('Anestesiología');
 expect(specialistProfileSpecialty({SERVICIO:'Ortopedia',CARGO:'Médico'})).toBe('Ortopedia');
});
