import { test, expect } from "bun:test";
import { readFileSync } from "node:fs";
import { createContext, runInContext } from "node:vm";

const read = (filename:string) => readFileSync(new URL("../public/"+filename, import.meta.url), "utf8");
const sandbox = createContext({Intl,Date,console,atob,btoa,URL,Blob,TextEncoder,TextDecoder});
sandbox.self=sandbox;
runInContext(read("index.html").match(/<script data-library="jspdf">([\s\S]*?)<\/script>/)![1],sandbox);
runInContext(read("pdf-identity.js"),sandbox);
runInContext(read("operational-controls-pdf.js"),sandbox);
const pdf=sandbox.QxOperationalControlsPdf;
const source={key:"cart:1",type:"CART",name:"Carro ficticio"};
const ink="data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4z8DwHwAFAAH/q842iQAAAABJRU5ErkJggg==";
const fixture=(kind:string,day:string,data:object,extra:object={})=>({
  id:"Control simulado "+day,kind,day,place:source.key,placeName:source.name,time:"13:40",
  actor:"Enfermero simulado",signature:ink,data,...extra
});

test("matrices usan los días reales sin rellenar ausencias ni perder ceros",()=>{
  expect(["2025-02","2024-02","2026-11","2026-12"].map(pdf.periodDays)).toEqual([28,29,30,31]);
  expect(()=>pdf.periodDays("2026-00")).toThrow();
  const a=fixture("ENV_CART","2026-12-01",{temp:20,humidity:42}),
    b=fixture("ENV_CART","2026-12-03",{temp:21,humidity:0});
  expect(Array.from(pdf.chartSeries([a,b],4,"humidity"))).toEqual([42,null,0,null]);
});

test("los siete diseños producen PDF horizontal A3 u oficio según el formato y el control retirado no se ofrece",()=>{
  for(const kind of ["ENV_AREA","ENV_CART","CLEAN_AREA","CLEAN_CART","CART_CHECK","CART_COUNT","SERVICE_COUNT"]){
    const type=kind.endsWith("AREA")||kind==="SERVICE_COUNT"?"AREA":"CART";
    const place={key:source.key,type,name:source.name};
    const data=kind==="CART_CHECK"?{seal:"SIM-01",items:[{name:"Verificación simulada",status:"NC"}],note:"Reporte de prueba"}:
      kind.startsWith("ENV")?{temp:21,humidity:42}:
      kind.startsWith("CLEAN")?{frequency:"SEMANAL",worker:"Servicios generales simulado"}:
      {items:[{name:"Material simulado",unit:"unidades",lot:"LOTE-SIM",count:0,required:2}],oldSeal:"SIM-01",newSeal:"SIM-02",nextDate:"2026-12-16"};
    const options={kind,place,places:[place],month:"2026-12",siteName:"Sede ficticia",records:[fixture(kind,"2026-12-03",{...data,shift:"C"},kind==="CART_CHECK"?{photo:ink}:{})]};
    const doc=pdf.build(options);
    const a3=["ENV_AREA","ENV_CART","CART_CHECK","SERVICE_COUNT"].includes(kind);
    expect(doc.internal.pageSize.getWidth()).toBeCloseTo(a3?420:355.6,1);
    expect(doc.internal.pageSize.getHeight()).toBeCloseTo(a3?297:215.9,1);
    expect(doc.output().startsWith("%PDF-")).toBe(true);
    expect(doc.getNumberOfPages()).toBe(kind==="CART_CHECK"?3:kind==="SERVICE_COUNT"?2:1);
  }
  expect(()=>pdf.build({code:"013"})).toThrow();
  const empty=pdf.build({kind:"ENV_CART",month:"2026-12",place:source,places:[source,{key:"cart:2",type:"CART",name:"Segundo carro"}],records:[]});
  expect(empty.getNumberOfPages()).toBe(2);
});

test("C/N distingue dos lecturas y no asigna turno a los históricos",()=>{
  const points=[
    fixture("ENV_AREA","2024-02-01",{shift:"N",temp:21,humidity:49}),
    fixture("ENV_AREA","2024-02-02",{temp:23,humidity:50}),
    fixture("ENV_AREA","2024-02-03",{shift:"C",temp:0,humidity:52}),
  ];
  expect(Array.from(pdf.chartSeries(points,6,"temp",true))).toEqual([null,21,null,null,0,null]);
  const form=pdf.build({kind:"ENV_AREA",month:"2024-02",records:points});
  expect(form.getNumberOfPages()).toBe(2);
});

test('M/T/N ambiental mantiene páginas A3 legibles y conserva registro C histórico',()=>{
 const base={kind:'ENV_AREA',month:'2026-12',place:{...source,type:'AREA'},places:[{...source,type:'AREA'}]};
 const old=fixture('ENV_AREA','2026-12-02',{temp:20,humidity:49,shift:'C'});
 const days=['M','T','N'].map(shift=>fixture('ENV_AREA','2026-12-03',{temp:22,humidity:50,shift,shiftScheme:'MTN'}));
 expect(pdf.build({...base,records:[old,...days]}).getNumberOfPages()).toBe(3);
});
