import {BASKET_CONFIGURATION} from './surgical-baskets.ts';
import {PASP_PERMISSION_CATALOG} from './pasp.ts';
import {safetyManage} from './patient-safety.ts';
import {CONTROL_PERMISSIONS} from './operational-controls.ts';
import {TICKET_PERMISSIONS} from './technical-tickets.ts';
import {ADMIN_CASE_PERMISSIONS} from './administrative-cases.ts';
export const GRANTABLE_PERMISSIONS=[
 'OPERACION_VER','OPERACION_FLUJO','OPERACION_GESTIONAR','PROGRAMACION_VER','PROGRAMACION_EDITAR','COORDINACION_VER',
 'INDICADORES_VER','DOCUMENTOS_VER','DESCARGAS','REINTERVENCIONES_REVISAR','PROFILAXIS_PREQX','CUIDADOS_POSTOP',...PASP_PERMISSION_CATALOG,...ADMIN_CASE_PERMISSIONS,...TICKET_PERMISSIONS,...CONTROL_PERMISSIONS,safetyManage,BASKET_CONFIGURATION
];
export function grantable(value:unknown){
 if(!Array.isArray(value))return null;
 const items=[...new Set(value.map(x=>String(x).trim()).filter(Boolean))];
 return items.every(x=>GRANTABLE_PERMISSIONS.includes(x))?items:null;
}
export function activeSuperadmins(users:any[]){
 return users.filter(u=>String(u?.payload?.['ROL']||'').toUpperCase()==='SUPERADMIN'&&String(u?.payload?.['ESTADO']||'').toUpperCase()==='ACTIVO');
}
