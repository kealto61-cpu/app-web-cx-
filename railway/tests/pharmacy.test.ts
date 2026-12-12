import {describe,expect,test} from 'bun:test';
import {canUsePharmacy,pharmacyProgram,splitPharmacyRequest,handlePharmacy} from '../pharmacy.ts';

describe('Farmacia',()=>{
 test('envía cada línea a una sola bandeja y omite destinos ajenos',()=>{
  const line={description:'Ejemplo',unit:'unidad',quantity:2};
  const grouped=splitPharmacyRequest([
   {...line,type:'Material',destination:'Farmacia'},{...line,type:'Instrumental',destination:'Farmacia'},
   {...line,type:'Insumo',destination:'Farmacia'},{...line,type:'Medicamento',destination:'Farmacia'},
   {...line,type:'Medicamento',destination:'Compras'},
   {...line,type:'Instrumental',destination:'Central de Esterilización'},
   {...line,quantity:0,type:'Insumo',destination:'Farmacia'}
  ]);
  expect([...grouped].map(([k,v])=>[k,v.length])).toEqual([['MATERIALES',2],['INSUMOS',1],['MEDICAMENTOS',1],['COMPRAS',1]]);
 });
 test('programa de logística no devuelve identidad ni otros datos del paciente',()=>{
  const source={rows:[{id:'FIC-QX-1',paciente:'Paciente demo',documento:'DOC',telefono:'TEL',observaciones:'PRIVADO',instrumental:'Caja',qno:'1',especialista:'Profesional demo',casaComercial:'Propio'},{id:'QX-2',estado:'CANCELADO'}]};
  expect(pharmacyProgram(source)).toEqual([{caseId:'FIC-QX-1',hour:'',room:'1',procedure:'',specialist:'Profesional demo',equipment:'',instrumental:'Caja',supplier:'Propio'}]);
 });
 test('solo COMPRAS lee Farmacia; un superadministrador no es un agente de compras',async()=>{
  expect(canUsePharmacy('COMPRAS')).toBe(true);
  for(const role of ['SUPERADMIN','COORDINADOR','OPERATIVO','','COMPRAS']){
   const url=new URL('https://local.test/api/pharmacy/inbox');
   const r=await handlePharmacy(new Request(url),url,{sql:null,s:{role},permissions:[],hasPermission:()=>false,json:(b:any,s=200)=>Response.json(b,{status:s})});
   expect(r.status).toBe(403);
  }
 });
});

test('admite los perfiles logísticos previstos y no expone configuración a roles ajenos',()=>{
 expect(canUsePharmacy('FARMACIA')).toBe(true);
 expect(canUsePharmacy('CENTRAL_ESTERILIZACION')).toBe(true);
 expect(canUsePharmacy('PROGRAMACION')).toBe(false);
});
