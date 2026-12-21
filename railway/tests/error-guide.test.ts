import {test,expect} from 'bun:test';
import {getErrorGuide} from '../error-guide.ts';
test('manual: acceso existente y catálogo completo',()=>{
  const catalog=getErrorGuide('SUPERADMIN',[]);
  expect(catalog).toHaveLength(13);
  expect(new Set(catalog!.map(row=>row.code)).size).toBe(13);
  for(const row of catalog!) {
    expect(row.code).toMatch(/^QX-[A-Z]{3,4}-[0-9]{3}$/);
    expect(row.cause&&row.review&&row.module).toBeTruthy();
  }
  for(const role of ['SISTEMAS','MANTENIMIENTO','BIOMEDICOS']){
    expect(getErrorGuide(role,['TICKETS_GESTIONAR'])).toEqual(catalog);
    expect(getErrorGuide(role,['TICKETS_REPORTAR'])).toBeNull();
  }
  expect(getErrorGuide('ENFERMERIA',['TICKETS_GESTIONAR'])).toBeNull();
  expect(getErrorGuide('',[])).toBeNull();
});
test('clasificación y textos redactados sin errores internos',async()=>{
  await import('../public/error-notices.js');
  const n=(globalThis as any).QxErrorNotices;
  expect(n.classify('detalle',429)).toBe('QX-AUTH-003');
  expect(n.classify('error de servidor',503)).toBe('QX-SRV-002');
  expect(n.classify('Selecciona el enfermero responsable del turno.')).toBe('QX-OPS-001');
  expect(n.classify('No hay programa publicado.')).toBe('QX-PRO-001');
  expect(n.classify('Usuario o PIN incorrectos.',401,'QX-AUTH-002')).toBe('QX-AUTH-002');
  expect(n.safeText('detalle interno que no debe salir','QX-SRV-002')).not.toContain('interno');
  expect(n.safeText('TypeError: detalle interno','QX-SRV-001')).not.toContain('TypeError');
});
