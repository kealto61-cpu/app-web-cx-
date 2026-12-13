(()=>{'use strict';
const T=()=>globalThis.QxPaspPdfTemplate, identity=()=>globalThis.QxPdfIdentity.identity();
const join=(...x)=>x.flat().filter(v=>v!==null&&v!==undefined&&String(v).trim()!=='').join(' · ');
const flag=x=>x===true?'Sí':x===false?'No':x||'';
const stamp=(d,t)=>join(d,t);
const instant=x=>{if(!x)return '';const d=new Date(x);return Number.isNaN(+d)?String(x):new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',year:'2-digit',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(d)};
const keys=(src,m)=>Object.entries(m).filter(([k])=>String(src?.[k]??'').trim()).map(([k,l])=>l+': '+src[k]).join('\n');
function paint(doc,t,brand){
 const blend=(arr,r)=>arr.map(n=>Math.round(n*r+255*(1-r)));
 const map=c=>{const k=c.join(',');return ({'21,55,80':brand.accent,'33,97,125':brand.accent,'25,55,72':brand.ink,'80,109,127':blend(brand.ink,.78),'188,208,220':blend(brand.accent,.31),'237,244,246':blend(brand.accent,.08),'218,235,239':blend(brand.accent,.16)})[k]||c};
 const fc=c=>map(c).map(n=>(n/255).toFixed(5)).join(' ');
 for(const [f,s,w,d] of t.paths)doc.internal.write('q '+fc(f)+' rg '+fc(s)+' RG '+w+' w '+d+' Q');
 for(const [x,y,fs,b,c,s] of t.labels){if((brand.logo&&['LOGO','INSTITUCIONAL'].includes(s))||/FR-CE-00[78] V01.*Página/.test(s))continue;doc.setFont(brand.font,b?'bold':'normal');doc.setFontSize(fs);doc.setTextColor(...map(c));let q=s;if(s==='UROMÉDICOS IPS'){q=brand.name;doc.setFontSize(Math.min(fs,brand.headings));const w=doc.getTextWidth(q),max=t.w-x-194;if(w>max)doc.setFontSize(Math.max(6,doc.getFontSize()*max/w));}doc.text(q,x,y);}
 if(brand.logo)globalThis.QxPdfIdentity.drawLogo(doc,brand,25,12,Math.min(40,brand.logoWidth*.33),27);
}
function start(template){const J=globalThis.jspdf?.jsPDF;if(!J||!template||!globalThis.QxPdfIdentity)throw Error('No se pudo cargar la impresión PASP. Actualice la página.');return new J({unit:'pt',format:[template.w,template.h],orientation:template.w>template.h?'landscape':'portrait',compress:true});}
function page(doc,t,brand,values,continuations,context,first=false){if(!first)doc.addPage([t.w,t.h],t.w>t.h?'landscape':'portrait');paint(doc,t,brand);doc.setTextColor(...brand.ink);doc.setFont(brand.font,'normal');const preferred=Math.max(7,Math.min(10,brand.body*.67));
 for(const [key,[x,y,w,h,multi]] of Object.entries(t.fields)){
  const val=String(values[key]??'').trim();if(!val)continue;
  const labelKey=key.match(/^caso_(\d+)_(\d+)$/);
  const width=w-5,lineHeightFactor=1.15,minimum=labelKey?6.5:7;
  let fs=preferred,lines=[],capacity=1;
  for(;;){
   doc.setFontSize(fs);lines=doc.splitTextToSize(val,width);
   capacity=multi?Math.max(1,Math.floor((h-3)/(fs*lineHeightFactor))):1;
   if(lines.length<=capacity||fs<=minimum)break;
   fs=Math.max(minimum,fs-.5);
  }
  if(lines.length>capacity){
   const cols=['Código PASP','Cirugía / especialidad','1.ª llamada','2.ª llamada','Próximo contacto','Cita POP','Hallazgo / escalamiento','Responsable / pendiente','Estado'];
   const caption=labelKey?'Caso '+labelKey[1]+' · '+(cols[Number(labelKey[2])-1]||''):key.replaceAll('_',' ');
   const ref=continuations.push([context+' · '+caption,val]);lines=[...lines.slice(0,capacity-1),'Sigue '+ref];
  }
  doc.text(lines,x+2,y+fs+1,{lineHeightFactor});
 }
}
function finish(doc,brand,extras,code,w,h){
 let y=h;const begin=()=>{doc.addPage([w,h],w>h?'landscape':'portrait');doc.setFont(brand.font,'bold');doc.setTextColor(...brand.accent);doc.setFontSize(12);const x=brand.logo?72:26;if(brand.logo)globalThis.QxPdfIdentity.drawLogo(doc,brand,26,12,40,24);doc.text(brand.name,x,28,{maxWidth:w-x-60});doc.setFontSize(10);doc.text('Continuación · '+code,x,43);y=65;};
 extras.forEach(([caption,text],i)=>{if(y>h-75)begin();doc.setFont(brand.font,'bold');doc.setFontSize(8);doc.setTextColor(...brand.accent);doc.text((i+1)+'. '+caption,26,y);y+=13;doc.setFont(brand.font,'normal');doc.setTextColor(...brand.ink);for(const line of doc.splitTextToSize(text,w-52)){if(y>h-46){begin();doc.setFont(brand.font,'normal');doc.setFontSize(8);doc.setTextColor(...brand.ink);}doc.text(line,26,y);y+=11;}y+=12;});
 const n=doc.getNumberOfPages();for(let i=1;i<=n;i++){doc.setPage(i);doc.setFont(brand.font,'normal');doc.setFontSize(6.5);doc.setTextColor(...brand.ink);doc.text(code+' V01 | Página '+i+' de '+n,w-26,h-15,{align:'right'});}
 return doc;
}
function consolidated(data){const t=T()?.consolidated?.[0],doc=start(t),brand=identity(),extra=[],rows=data.rows||[];const pages=Math.max(1,Math.ceil(rows.length/9));for(let i=0;i<pages;i++){const v={sede:data.site,periodo:join(data.from,data.to),corte:instant(data.cut),responsable:data.author,episodios:data.totals.episodes,pendientes:data.totals.pending,vencidas:data.totals.late,escalamientos:data.totals.escalations,cerrados:data.totals.closed};rows.slice(i*9,i*9+9).forEach((r,j)=>r.forEach((x,k)=>v['caso_'+(j+1)+'_'+(k+1)]=x));page(doc,t,brand,v,extra,'Consolidado '+(i+1),i===0);}return finish(doc,brand,extra,'FR-CE-007',t.w,t.h);}
function episode(data){const t=T()?.episode,doc=start(t?.[0]),brand=identity(),extra=[],e=data.episode,calls=e.calls||[],ap=e.appointment||{},coord=e.coordination||{},person=join(e.patientName,e.documentNumber),closed=String(e.caseStatus||'').startsWith('Cerrado'),next=closed?'':e.followup?.nextNumber?join(e.followup.nextNumber+'ª llamada',stamp(e.followup.nextScheduledDate,e.followup.nextScheduledTime)):'';
 const v={codigo:e.paspCode,fecha_registro:e.registeredAt,sede:data.site,paciente:e.patientName,documento:e.documentNumber,telefono:e.phone,cirugia:e.surgeryDate,esp:e.specialty,cirujano:e.specialist,procedimiento:e.procedure,condicion:e.patientStatus,cita:stamp(ap.date,ap.time),cita_estado:ap.status,mismo:flag(ap.sameSpecialist),cita_gestion:join(ap.notes,ap.reason),siguiente_llamada:next,situacion:e.caseStatus};
 calls.slice(0,6).forEach((c,i)=>[c.number,stamp(c.scheduledDate,c.scheduledTime),stamp(c.realDate,c.time),c.professional,join(c.contactResult,c.classification),c.conduct].forEach((x,j)=>v['res_'+(i+1)+'_'+(j+1)]=x));
 page(doc,t[0],brand,v,extra,'Apertura',true);
 for(const c of calls){const z=c.clinical||{},a=c.extra||{};page(doc,t[1],brand,{codigo_llamada:e.paspCode,id_llamada:join(c.id,c.number?'Llamada '+c.number:''),paciente_llamada:person,plan_llamada:stamp(c.scheduledDate,c.scheduledTime),real_llamada:stamp(c.realDate,c.time),autor_llamada:join(c.professional,c.recordedBy),resultado:c.contactResult,medio:a.contactMedium,interlocutor:a.respondent,identidad:flag(a.identityVerified),autoriza:flag(a.authorizationConfirmed),registro_tardio:join(instant(c.recordedAt),c.realDateReason),estado_general:keys(z,{feelsWell:'Bienestar',painControlled:'Control del dolor',painScore:'EVA',fever:'Fiebre',dyspnea:'Disnea',chestPain:'Dolor torácico',consciousnessChange:'Conciencia',severeUncontrolledPain:'Dolor no controlado',unilateralLegSwelling:'Edema unilateral',clinicalDeterioration:'Deterioro',neurovascularChange:'Cambios neurovasculares',progressiveLimbDeficit:'Déficit progresivo',alteredConsciousness:'Conciencia alterada'}),herida:keys(z,{bleeding:'Sangrado',discharge:'Secreción',rednessSwelling:'Enrojecimiento o inflamación',badOdor:'Olor',uncontrolledBleeding:'Sangrado no controlado',woundDeepOpening:'Apertura profunda'}),tolerancia:keys(z,{oralTolerance:'Tolerancia oral',liquidTolerance:'Tolerancia de líquidos',urinaryElimination:'Eliminación urinaria',bowelElimination:'Eliminación intestinal',unableToUrinate:'Incapacidad para orinar',urinaryRetention:'Retención urinaria',catheterDrainageFailure:'Falla del catéter',persistentVomiting:'Vómito persistente',abdominalDistension:'Distensión abdominal'}),medicacion:join(keys(z,{medicationsTaken:'Medicamentos',dischargeUnderstood:'Comprensión del egreso'}),a.medicationAccess),pop_controles:join(c.appointmentAttendance,c.stitchesRemoved,c.woundReviewed),observacion:join(c.observations,z.questions,a.communicationBarrier),hallazgo:c.classification,conducta:join(c.conduct,a.educationProvided,a.teachBack),derivacion:join(c.escalationResponsible,c.escalationDate),proximo:join(c.citationDate,c.number===calls.at(-1)?.number?next:'')},extra,'Intento '+c.number);}
 const esc=e.escalations||[],ad=e.addenda||[];for(let i=0;i<Math.max(1,esc.length,ad.length);i++){const x=esc[i]||{},a=ad[i]||{};page(doc,t[2],brand,{gest_codigo:e.paspCode,gest_paciente:person,gest_cirugia:e.surgeryDate,esc_ref:join(x.id,x.callId),esc_area:join(x.area,x.recipient),esc_fecha:join(instant(x.sentAt),x.channel),esc_motivo:join(x.assessment,x.reason,x.situation),esc_respuesta:join(x.status,x.resolution,x.response,x.conduct,x.verification,x.recommendation),esc_not:i===0?join(coord.spNotified,coord.notificationEvidence):'',cierre_analisis:i===0?join(coord.analysis1,coord.analysis2):'',cierre_estado:i===0?join(coord.status,instant(coord.closedAt)):'' ,cierre_motivo:i===0?coord.closeReason:'',cierre_resp:i===0?join(coord.reviewer,coord.closedBy):'',adenda_referencia:a.callId,adenda_fecha:instant(a.recordedAt),adenda_autor:join(a.author,a.authorRole),adenda_motivo:a.reason,adenda_contenido:join(a.content,a.classification,a.conduct,a.clinical?Object.entries(a.clinical).map(([k,v])=>k+': '+v):[])},extra,'Gestión '+(i+1));}
 return finish(doc,brand,extra,'FR-CE-008',t[0].w,t[0].h);
}
globalThis.QxPaspPdf={consolidated,episode};
})();
