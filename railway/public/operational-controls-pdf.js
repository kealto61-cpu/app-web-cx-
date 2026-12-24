/* QX360 · matrices y listas del control operativo, revisión documental 03. */
(() => {
  'use strict';
  const FORM = Object.freeze({
    '009': 'Factores ambientales por área',
    '010': 'Aseos de áreas',
    '011': 'Aseos del carro de paro',
    '012': 'Verificación diaria del carro de paro',
    '014': 'Inventario del carro de paro',
    '015': 'Factores ambientales del carro de paro',
    '016': 'Inventario diario del servicio quirúrgico'
  });
  const txt = (value) => String(value ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/[→]/g, ' a ').trim();
  const key = (p) => txt(typeof p === 'object' ? p?.key ?? p?.id ?? p?.name : p);
  const placeName = (p) => txt(typeof p === 'object' ? p?.name ?? p?.label ?? p?.key : p);
  const actor = (v) => txt(typeof v === 'object' ? v?.displayName ?? v?.name ?? v?.nombre ?? v?.username : v);
  const blanks = (v) => v == null || v === '' ? '' : txt(v);
  const isoDate = (v) => /^\d{4}-\d{2}-\d{2}/.test(v ?? '') ? txt(v).slice(0, 10) : '';
  const pretty = (v) => isoDate(v).split('-').reverse().join('/');
  const kindCode = (v) => ({
    ENV_AREA:'009', CLEAN_AREA:'010', CLEAN_CART:'011', CART_CHECK:'012', CART_COUNT:'014', ENV_CART:'015', SERVICE_COUNT:'016',
    environment:'009', 'area-environment':'009', 'cart-environment':'015', 'area-cleaning':'010',
    'cart-cleaning':'011', 'cart-check':'012', 'cart-inventory':'014', 'service-inventory':'016'
  }[String(v)] || String(v ?? '').match(/(?:FR-CE-)?(0(?:09|10|11|12|14|15|16))$/i)?.[1] || '');
  const jpgOrPng = (v) => typeof v === 'string' && /^data:image\/(?:png|jpeg);base64,[A-Za-z0-9+/]+={0,2}$/.test(v) && v.length < 4_100_000;
  const D = (r) => r?.data || {};
  const signed = (r) => typeof r?.signature === 'string' ? r.signature : r?.signature?.image ?? r?.signature?.dataUrl;
  const photo = (r) => r?.photo || pick(D(r),'photo','photoDataUrl','evidence');
  const hasPhoto = (r) => photo(r) || r?.hasPhoto || D(r)?.hasPhoto || D(r)?.photoName;
  const sealText = (d) => [d?.seal ?? d?.sealNumber, d?.sealIntact === false && txt(d.seal).toUpperCase()!=='NC' ? 'NC' : ''].filter(Boolean).join(' / ');
  const periodDays = (month) => {
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw Error('Selecciona un mes válido.');
    const [y,m] = month.split('-').map(Number);
    const date = new Date(0); date.setUTCFullYear(y,m,0);
    return date.getUTCDate();
  };
  const list = (value) => Array.isArray(value) ? value : [];
  const pick = (obj, ...keys) => keys.map(k => obj?.[k]).find(v => v !== undefined && v !== null && v !== '');
  const split = (arr, n) => arr.length ? Array.from({length:Math.ceil(arr.length/n)},(_,i)=>arr.slice(i*n,(i+1)*n)) : [[]];
  const groups = (arr, fn) => {
    const out = new Map();
    for (const row of arr) { const k = fn(row); if (!out.has(k)) out.set(k, []); out.get(k).push(row); }
    return [...out.entries()];
  };
  const monthRow = (r) => txt(r?.day).slice(0,7);
  const dayNo = (r) => Number(txt(r?.day).slice(8,10));

  const shift = (row) => ['C','M','T','N'].includes(D(row).shift) ? D(row).shift : '';
  const cellNo = (row) => (dayNo(row)-1)*2+(shift(row)==='N'?1:0);
  const refNo = (row) => String(dayNo(row)).padStart(2,'0')+shift(row);
  const newSeries=r=>D(r).shiftScheme==='MTN'||['M','T'].includes(shift(r));
  const mtn=['M','T','N'];
  const shiftedCodes = ['009','012','015','016'];
  function chartSeries(rows, total, field, shifted=false) {
    return Array.from({length:total},(_,i)=>{
      const row = rows.find(item=>(shifted?shift(item)&&cellNo(item)===i:dayNo(item)===i+1));
      const raw = field==='temp' ? pick(D(row),'temp','temperature') : pick(D(row),'humidity','rh');
      return raw!==undefined && Number.isFinite(Number(raw)) ? Number(raw) : null;
    });
  }

  function build(options) {
    const {jsPDF} = globalThis.jspdf || {};
    if (!jsPDF) throw Error('La herramienta de PDF no está disponible.');
    const code = kindCode(options.code || options.kind);
    if (!FORM[code]) throw Error('Ese formato no está disponible.');
    const records = list(options.records ?? (options.record ? [options.record] : [])).filter(r=>r && /^\d{4}-\d{2}-\d{2}$/.test(r.day))
      .sort((a,b)=>(a.day+' '+a.time).localeCompare(b.day+' '+b.time));
    const month = txt(options.month || records[0]?.day.slice(0,7));
    if (shiftedCodes.includes(code)) periodDays(month);
    const paper=shiftedCodes.includes(code)?'a3':'legal';
    const version=shiftedCodes.includes(code)?'V03':'V02';
    const period = month ? month.slice(5)+'/'+month.slice(0,4) : [pretty(options.from),pretty(options.to)].filter(Boolean).join(' - ');
    const doc = new jsPDF({orientation:'landscape',format:paper,unit:'mm',compress:true,putOnlyUsedFonts:true});
    doc.setProperties({title:'FR-CE-'+code+' · '+FORM[code],creator:'QX360'});
    const pdfIdentity=globalThis.QxPdfIdentity;
    const brand=pdfIdentity?.identity(options.brand) || {
      name:'Servicio de Cirugía',font:'helvetica',accent:[12,105,116],ink:[31,51,65],line:[199,215,221],background:[239,246,248]
    };
    const W=doc.internal.pageSize.getWidth(), H=doc.internal.pageSize.getHeight(), M=12, B=W-M*2;
    const soft=[243,248,250], neutral=[83,104,117], fail=[161,43,39], blue=[27,94,133];
    let pages=0;
    const border=(color=brand.line)=>{doc.setDrawColor(...color);doc.setLineWidth(.22)};
    function label(value,x,y,{size=9,width=100,color=brand.ink,bold=false,align='left',angle=0}={}) {
      const s=txt(value);
      if(!s)return;
      doc.setTextColor(...color);doc.setFont(brand.font,bold?'bold':'normal');doc.setFontSize(size);
      const maxWidth=Math.max(1,width);
      const measured=doc.getTextWidth(s);
      if(measured>maxWidth) doc.setFontSize(Math.max(4.5, size*maxWidth/measured));
      const fitted = doc.getTextWidth(s)>maxWidth ? doc.splitTextToSize(s,maxWidth)[0] : s;
      doc.text(fitted,x,y,{align,angle});
    }
    function para(value,x,y,width,{size=8,lines=3}={}) {
      doc.setTextColor(...brand.ink);doc.setFont(brand.font,'normal');doc.setFontSize(size);
      const all=doc.splitTextToSize(txt(value),width), clipped=all.slice(0,lines);
      if(all.length>lines)clipped[lines-1]=clipped[lines-1].slice(0,-2)+'…';
      for(let i=0;i<clipped.length;i++)doc.text(clipped[i],x,y+i*size*.43);
    }
    function picture(v,x,y,w,h) {
      if(!jpgOrPng(v))return false;
      try {
        const info=doc.getImageProperties(v);
        if(!(info.width>0&&info.height>0) || info.width*info.height>24e6)return false;
        const scale=Math.min(w/info.width,h/info.height);
        const dw=info.width*scale, dh=info.height*scale;
        doc.addImage(v,v.startsWith('data:image/png')?'PNG':'JPEG',x+(w-dw)/2,y+(h-dh)/2,dw,dh,undefined,'FAST');
        return true;
      }catch{return false}
    }
    function sheet(subtitle, hint) {
      if(pages++)doc.addPage(paper,'landscape');
      const logo=pdfIdentity?.drawLogo(doc,brand,M,6,23,10) || 0;
      const left=M+(logo?logo+3:0),metaWidth=102;
      label(brand.name,left,9,{size:9,width:W-M-left-metaWidth-5,bold:true});
      label(FORM[code],left,15,{size:13,width:W-M-left-metaWidth-5,bold:true});
      label('FR-CE-'+code+' · '+version+' (propuesta)',W-M,9,{size:9,bold:true,align:'right',width:metaWidth});
      label('Uso interno · Aprobación institucional pendiente',W-M,15,{size:8,align:'right',width:metaWidth,color:neutral});
      doc.setDrawColor(...brand.accent);doc.setLineWidth(.45);doc.line(M,18,W-M,18);
      label(['Servicio de cirugía',options.siteName,subtitle,period].map(txt).filter(Boolean).join('  |  '),M,23,{size:9,width:B,bold:true});
      label(hint,M,28,{size:8,width:B,color:neutral});
    }
    function noData(y=46) { label('Sin registros en este período.',M,y,{size:11,width:B,color:neutral}); }

    function table(x,y,columns,rows,{headH=9,rowH=10}={}) {
      const width=columns.reduce((a,c)=>a+c[1],0);
      doc.setFillColor(...brand.accent);doc.rect(x,y,width,headH,'F');
      let cx=x;for(const [heading,w] of columns){label(heading,cx+2,y+headH*.66,{size:8,width:w-4,bold:true,color:[255,255,255]});cx+=w;}
      for(let i=0;i<rows.length;i++){
        const top=y+headH+i*rowH;
        if(i%2===0){doc.setFillColor(...soft);doc.rect(x,top,width,rowH,'F');}
        border();doc.line(x,top+rowH,x+width,top+rowH);
        let col=x;
        rows[i].forEach((value,j)=>{
          const cw=columns[j][1];
          if(value && typeof value==='object' && value.sign===true){
            const ok=picture(value.src,col+1,top+1,cw-2,rowH-6);
            label(value.label || (ok?'Firma capturada':'Sin firma'),col+2,top+rowH-2,{size:6.8,width:cw-4});
          }else if(rowH>=13)para(value,col+2,top+4,cw-4,{size:8,lines:Math.max(1,Math.floor((rowH-3)/3.45))});
          else label(value,col+2,top+6,{size:8,width:cw-4});
          col+=cw;
        });
      }
    }
    function matrix(y,total,stubs,heights,rows,shifted=false,required=null) {
      const first=required?72:49, cw=(B-first)/total, yHead=shifted?13:8;
      doc.setFillColor(...brand.accent);doc.rect(M,y,B,yHead,'F');
      label(stubs[0],M+3,y+5.2,{size:8,color:[255,255,255],bold:true,width:first-5});
      if(required)label('Cantidad requerida',M+43,y+5.2,{size:6.8,bold:true,color:[255,255,255],width:28});
      if(shifted){
        const tags=typeof shifted==='object'?mtn:['C','N'],firstDay=typeof shifted==='object'?shifted.from:1;
        for(let i=0;i<total;i+=tags.length)label(String(i/tags.length+firstDay).padStart(2,'0'),M+first+cw*(i+tags.length/2),y+4.7,{size:8,color:[255,255,255],align:'center',width:tags.length*cw-1});
        for(let i=0;i<total;i++)label(tags[i%tags.length],M+first+cw*(i+.5),y+10,{size:7,color:[255,255,255],align:'center',width:cw-1});
      }else for(let i=0;i<total;i++)label(String(i+1).padStart(2,'0'),M+first+cw*(i+.5),y+5.2,{size:8,color:[255,255,255],align:'center',width:cw-1});
      let cy=y+yHead;
      for(let j=0;j<heights.length;j++){
        const h=heights[j];
        if(j%2===0){doc.setFillColor(...soft);doc.rect(M,cy,B,h,'F')}
        border();doc.rect(M,cy,B,h);label(stubs[j+1],M+2,cy+h/2+1,{size:8,width:required?40:first-4,bold:true});
        if(required){doc.line(M+42,cy,M+42,cy+h);label(blanks(required[j]),M+57,cy+h/2+1,{size:7,width:28,align:'center'});}
        for(let i=0;i<total;i++){
          const x=M+first+i*cw;doc.line(x,cy,x,cy+h);
          const v=rows[j]?.[i];
          if(v==null||v==='')continue;
          if(v.image && picture(v.image,x+.5,cy+1,cw-1,h-2))continue;
          const s=v.value??v;
          if(v.vertical) label(s,x+cw*.62,cy+h-1.4,{size:6.1,width:h-2,angle:90,color:v.fail?fail:brand.ink});
          else label(s,x+cw*.5,cy+h/2+1,{size:8,width:cw-1,align:'center',color:v.fail?fail:brand.ink});
        }
        cy+=h;
      }
      return {end:cy,start:M+first,step:cw};
    }
    function chart({title,y,height,series,piso=[],techo=[],start,step,color,bad=[]}) {
      label(title,M+1,y+4,{size:9,width:start-M-3,bold:true,color});
      const mappedRefs=[...new Set([...piso,...techo].filter(Number.isFinite))], ys=series.filter(Number.isFinite);
      border();doc.line(start,y+height,start+step*series.length,y+height);
      if(!ys.length){label('Sin datos registrados',start+6,y+height*.55,{size:8,width:155,color:neutral});if(!mappedRefs.length)return;}
      const all=[...mappedRefs,...ys], lo=Math.min(...all), hi=Math.max(...all);
      const pad=Math.max((hi-lo)*.12, .25), min=lo-pad, max=hi+pad;
      const py=(value)=>y+height-2-(value-min)/(max-min)*(height-4), px=(i)=>start+step*(i+.5);
      for(let i=0;i<3;i++){
        const ref=lo+(hi-lo)*i/2;if(i && hi===lo)break;
        const yy=py(ref);border();doc.line(start,yy,start+step*series.length,yy);
        label(Number(ref.toFixed(1)),start-3,yy+1,{size:7,width:23,align:'right',color:neutral});
      }
      for(const [caption,bounds,ink] of [['Piso',piso,neutral],['Techo',techo,fail]]){
        if(!bounds.some(Number.isFinite))continue;
        label(caption,M+2,y+(caption==='Piso'?10:15),{size:7,width:start-M-3,color:ink});
        doc.setDrawColor(...ink);doc.setLineDashPattern([1,1],0);
        for(let i=0;i<bounds.length;i++)if(Number.isFinite(bounds[i])){
          const xx=start+i*step, yy=py(bounds[i]);doc.line(xx,yy,xx+step,yy);
          if(i===0||bounds[i]!==bounds[i-1])
            label(bounds[i],Math.min(xx+1,W-M-8),yy-1,{size:6,width:12,color:ink});
        }
        doc.setLineDashPattern([],0);
      }
      for (let i=0;i<series.length;i++){
        if(series[i]==null)continue;
        if(i && series[i-1]!=null){doc.setDrawColor(...color);doc.setLineWidth(.5);doc.line(px(i-1),py(series[i-1]),px(i),py(series[i]));}
        doc.setFillColor(...(bad[i]?fail:color));doc.circle(px(i),py(series[i]),.8,'F');
      }
    }
    function signatureCell(r, review=false) {
      const v=review?r?.review:r;
      const sign=signed(v);
      if(review && v?.status==='RETURNED') return ['Devuelto',actor(v?.actor),txt(v.note)].filter(Boolean).join(' · ');
      const name=actor(v?.actor) || actor(v?.name);
      const when=review&&v?.day ? [pretty(v.day),v.time].filter(Boolean).join(' '):'';
      return {sign:true,src:sign,label:[name,when].filter(Boolean).join(' · ') || (review?'Pendiente de validar':'')};
    }
    function evidence(rows,location) {
      const relevant = rows.filter(r=>jpgOrPng(photo(r)));
      for(const row of relevant){
        sheet(location,'Soporte incluido en el propio chequeo diario · '+pretty(row.day)+' '+txt(row.time));
        label('Evidencia '+refNo(row)+' · Registro '+txt(row.id),M,38,{size:11,bold:true,width:B});
        if(!picture(photo(row),M,43,B,140))label('La imagen no pudo incorporarse al PDF.',M,50,{size:10,width:B});
        label('Responsable: '+actor(row.actor),M,192,{size:8,width:B});
      }
    }
    function monthly(rows,place,labelSlot,shifted=true) {
      const range=typeof shifted==='object'?shifted:null;
      const total=range?(range.to-range.from+1)*3:periodDays(month)*(shifted?2:1);
      const r=Array.from({length:total},(_,i)=>rows.find(one=>range?dayNo(one)===range.from+Math.floor(i/3)&&shift(one)===mtn[i%3]:shifted?shift(one)&&cellNo(one)===i:dayNo(one)===i+1));
      const loc=placeName(place)||'Ubicación seleccionada', badge=[loc,labelSlot].filter(Boolean).join(' · ');
      if(code==='012') {
        const criteria=new Map();
        const itemMap=(d)=>Array.isArray(d?.items)?d.items.map(i=>[txt(i.key??i.name??i.label),i]):Object.entries(d?.items||{});
        rows.forEach(row=>itemMap(D(row)).forEach(([k,i])=>{if(k)criteria.set(k,txt(i?.label||i?.name||criteria.get(k)||k))}));
        const cs=[...criteria];for(const chunk of split(cs,25)){
          sheet(badge,'Turnos: C = corrido/mañana · N = noche. Criterios: C = cumple · NC = no cumple.');
          const checkRows=chunk.map(([k])=>r.map(one=>{
            const raw=itemMap(D(one)).find(([b])=>b===k)?.[1];const value=txt(raw?.status ?? raw?.value ?? raw);
            return value==='C'||value==='NC'?{value,fail:value==='NC'}:null;
          }));
          const ms=matrix(33,total,['Día del mes','Hora',...chunk.map(([,name])=>name),'Candado íntegro','Número de sello','Evidencia','Reporte','Firma'],[11,...chunk.map(()=>Math.min(7,Math.floor(140/Math.max(1,chunk.length)))),7,19,8,8,16],[
            r.map(v=>v?.time?{value:v.time,vertical:true}:null),...checkRows,
            r.map(v=>v?{value:txt(D(v).sealStatus||(D(v).sealIntact===false||D(v).seal==='NC'?'NC':'')),fail:D(v).sealStatus==='NC'||D(v).seal==='NC'}:null),
            r.map(v=>v?{value:D(v).sealStatus?D(v).seal:sealText(D(v)),vertical:true}:null),
            r.map(v=>hasPhoto(v)? 'E'+refNo(v):''),
            r.map(v=>pick(D(v),'note','report')?'R'+refNo(v):''),
            r.map(v=>v?{image:signed(v),vertical:true,value:actor(v.actor)}:null)
          ],shifted);
          if(!rows.length)noData(ms.end+9);
          else label('E + día y turno: evidencia del registro. Consulta el detalle en el registro autorizado o en el anexo de este PDF.',M,ms.end+7,{size:7,width:B,color:neutral});
        }
        const details=rows.filter(v=>hasPhoto(v)||pick(D(v),'note','report'));
        for(const detail of split(details,9)){
          if(!detail.length) continue;
          sheet(badge,'Trazabilidad de soportes y observaciones del chequeo');
          table(M,35,[['Referencia',27],['Fecha y hora',33],['ID del registro',58],['Observación',B-172],['Responsable',54]],
            detail.map(v=>[[hasPhoto(v)?'E'+refNo(v):'',pick(D(v),'note','report')?'R'+refNo(v):''].filter(Boolean).join(' / '),pretty(v.day)+' '+txt(v.time),v.id,pick(D(v),'note','report'),actor(v.actor)]),{rowH:15});
        }
        evidence(rows,badge);
      } else {
        sheet(badge,'Lecturas por ubicación, día y turno · Temperatura (°C) y humedad relativa (%)');
        const deviation=r.map(v=>v?(D(v).outside===true||D(v).status==='OUTSIDE'||D(v).status==='FUERA_DE_RANGO'):false);
        const readings=field=>r.map(v=>{const raw=pick(D(v),...(field==='temp'?['temp','temperature']:['humidity','rh']));return raw!==undefined&&Number.isFinite(Number(raw))?Number(raw):null;});
        const ts=readings('temp'),hs=readings('humidity');
        const pointsOutside=(series,minKey,maxKey)=>series.map((v,i)=>{
          const lim=D(r[i]).limits;
          return v!=null&&Boolean(lim&&((lim[minKey]!=null&&v<Number(lim[minKey]))||(lim[maxKey]!=null&&v>Number(lim[maxKey]))));
        });
        const tempBad=pointsOutside(ts,'tempMin','tempMax'), humidBad=pointsOutside(hs,'humidityMin','humidityMax');
        const ms=matrix(33,total,['Día del mes','Hora real','Temperatura (°C)','Humedad relativa (%)','Reporte de desviación','Firma'],[8,8,8,20,16],[
          r.map(v=>v?.time ? {value:v.time,vertical:true}:null), ts.map((v,i)=>v==null?null:{value:v,fail:tempBad[i]}),
          hs.map((v,i)=>v==null?null:{value:v,fail:humidBad[i]}),
          r.map((v,i)=>v&&pick(D(v),'note','report')?{value:'R'+refNo(v),fail:deviation[i]}:null),
          r.map(v=>v?{image:signed(v),vertical:true,value:actor(v.actor)}:null)
        ],shifted);
        const limits=(name)=>r.map(v=>{
          // A stored null means the location had no limits when this reading was signed.
          const set=v?D(v).limits:place?.limits;
          return set?.[name]!=null&&Number.isFinite(Number(set[name]))?Number(set[name]):null;
        });
        chart({title:'Temperatura (°C)',y:ms.end+7,height:28,series:ts,start:ms.start,step:ms.step,piso:limits('tempMin'),techo:limits('tempMax'),color:blue,bad:tempBad});
        chart({title:'Humedad relativa (%)',y:ms.end+42,height:28,series:hs,start:ms.start,step:ms.step,piso:limits('humidityMin'),techo:limits('humidityMax'),color:brand.accent,bad:humidBad});
        label(rows.length?'Los espacios vacíos no representan una lectura. Si no se configuraron límites, la medición no se evalúa.':'Sin registros en este período.',M,ms.end+77,{size:8,width:B,color:neutral});
        const notes=rows.filter(v=>pick(D(v),'note','report'));
        if(notes.length)for(const chunk of split(notes,9)){
          sheet(badge,'Reportes de desviación vinculados a la matriz de lecturas');
          table(M,35,[['Ref.',21],['Fecha y hora',36],['Reporte',B-113],['Responsable',56]],
            chunk.map(v=>['R'+refNo(v),pretty(v.day)+' '+txt(v.time),pick(D(v),'note','report'),actor(v.actor)]),{rowH:14});
        }
      }
    }
    function cleaning(rows) {
      const cart=code==='011';
      for(const chunk of split(rows,9)){
        sheet('',cart?'Listado de ejecución · Una firma de enfermería profesional':'Listado de ejecución · Firma del auxiliar y validación del jefe');
        if(!chunk.length){noData(); continue}
        const cols=cart?
          [['Carro / ubicación',91],['Fecha y hora',41],['Tipo',54],['Jefe que realiza / firma',B-186]]:
          [['Área',55],['Fecha y hora',34],['Tipo',34],['Servicios Generales',59],['Auxiliar que registra / firma',71],['Validación del jefe',B-253]];
        table(M,34,cols,chunk.map(v=>{
          const d=D(v), when=pretty(v.day)+' '+txt(v.time), which=placeName(v.placeName ?? v.place ?? v.location);
          const freq=pick(d,'frequencyLabel','frequency','cleaningType','type');
          const category=({RUTINARIO:'Rutinario',CIERRE:'Cierre',TERMINAL:'Terminal',SEMANAL:'Profundo semanal',DIARIO:'Terminal diario',weekly:'Profundo semanal',deep:'Profundo semanal',daily:'Terminal diario',terminal:'Terminal diario'})[freq] || freq || '';
          return cart?[which,when,category,signatureCell(v)]:[which,when,category,pick(d,'worker','servicesGeneral','performedBy'),signatureCell(v),signatureCell(v,true)];
        }),{rowH:15});
      }
    }

    function inventory(rows) {
      const cart=code==='014';
      if(!rows.length){sheet('', 'Conteo físico por referencia'); noData();return;}
      for(const row of rows){
        const d=D(row), items=list(d.items), pg=split(items,12);
        const seen=new Set();
        pg.forEach((chunk,part)=>{
          sheet(placeName(row.placeName ?? row.place ?? row.location), 'Conteo: '+pretty(row.day)+' '+txt(row.time)+(pg.length>1?' · Hoja '+(part+1)+'/'+pg.length:''));
          label('Próximo conteo: '+(pretty(pick(d,'nextDate','nextCount','nextCountDate'))||'No programado'),M,36,{size:9,width:105,bold:true});
          if(cart)label('Sello retirado: '+txt(pick(d,'oldSeal','removedSeal') ?? d.seals?.old)+'    Nuevo: '+txt(pick(d,'newSeal','appliedSeal') ?? d.seals?.new),M+112,36,{size:9,width:B-112,bold:true});
          const textRows = [
            ['Insumo / presentación', i=>[pick(i,'label','name','supply','item'),i.unit].map(txt).filter(Boolean).join(' / ')],
            ['Cantidad requerida', i=>{
              const target=pick(i,'required','expected','target');
              const id=txt(pick(i,'reference','itemId','sku','label','name','supply','item')).normalize('NFKC').toLowerCase()+'|'+txt(i.unit).normalize('NFKC').toLowerCase();
              if(target==null||seen.has(id))return '';
              seen.add(id);return target;
            }],
            ['Cantidad física', i=>pick(i,'actual','count','counted','quantity')],
            ...(cart?[['Lote',i=>pick(i,'lot','batch')],['Vencimiento',i=>pretty(pick(i,'expiry','expires','expiration'))]]:[]),
            ['Observación', i=>pick(i,'note','observation','observations')]
          ];
          if(!chunk.length)noData();
          const first=52,cw=(B-first)/Math.max(chunk.length,1), y=41;
          let yy=y;
          textRows.forEach(([heading,get],index)=>{
            const height=index===0?36:index===textRows.length-1?20:9;
            doc.setFillColor(...(index===0?brand.accent:index%2?soft:[255,255,255]));doc.rect(M,yy,B,height,'F');
            border();doc.rect(M,yy,B,height);
            label(heading,M+2,yy+height*.56,{size:8,width:first-4,bold:true,color:index===0?[255,255,255]:brand.ink});
            chunk.forEach((i,n)=>{
              const x=M+first+cw*n,v=get(i);doc.line(x,yy,x,yy+height);
              if(!index)label(v,x+cw*.55,yy+height-1.5,{size:8,width:height-3,angle:90,color:[255,255,255]});
              else if(index===textRows.length-1)para(v,x+1.4,yy+4,cw-2.8,{size:7.6,lines:4});
              else label(blanks(v),x+cw*.5,yy+height*.62,{size:8,width:cw-3,align:'center'});
            });
            yy+=height;
          });
          label('Observaciones del conteo',M,yy+6,{size:8,width:B,bold:true});
          para(pick(d,'note','observation','observations'),M,yy+11,B,{size:8,lines:2});
          const co=d.coSignature, coName=actor(pick(d,'coActor','coSigner','counter2','coName')||co?.actor);
          [[signed(row),actor(row.actor)],[typeof co==='string'?co:signed(co),coName]].forEach(([signature,name],i)=>{
            if(!name&&!signature)return;
            const x=M+i*116, base=yy+30;
            picture(signature,x+2,base-12,64,11);
            border();doc.line(x,base,x+101,base);label(name,x,base+5,{size:8,width:101,bold:true});
          });
        });
      }
    }
    function serviceMatrix(rows,location,range=null){
      const total=range?(range.to-range.from+1)*3:periodDays(month)*2;
      const index=range?r=>(dayNo(r)-range.from)*3+mtn.indexOf(shift(r)):cellNo;
      const groupsBySlot=groups(rows,index);
      const batches=Math.max(1,...groupsBySlot.map(([,rr])=>rr.length));
      const itemKey=i=>[i.name,i.unit].map(v=>txt(v).normalize('NFKC').toLowerCase()).join('|');
      const subtitle=placeName(location)||'Ubicación seleccionada';
      for(let i=0;i<batches;i++){
        const active=groupsBySlot.map(([,rr])=>rr[i]).filter(Boolean);
        const lookup=Array.from({length:total},(_,j)=>active.find(r=>index(r)===j));
        const items=new Map();
        for(const row of active)for(const item of list(D(row).items)){
          const k=itemKey(item);
          if(!items.has(k))items.set(k,{name:[item.name,item.unit].filter(Boolean).join(' / '),targets:new Set()});
          if(item.required!=null)items.get(k).targets.add(item.required);
        }
        const detail=active.filter(r=>D(r).note||list(D(r).items).some(i=>i.note)||signed(r));
        for(const page of split([...items],19)){
          sheet(subtitle,(range?'Días '+range.from+' a '+range.to+' · M: mañana · T: tarde · N: noche':'Conteo físico mensual histórico · C: corrido/mañana · N: noche')+(batches>1?' · Serie '+(i+1):''));
          const headings=['Insumo / presentación',...page.map(([,o])=>o.name),'Hora real','Observaciones','Firma'];
          const cells=page.map(([id])=>lookup.map(r=>{
            const counts=list(D(r).items).filter(o=>itemKey(o)===id&&Number.isFinite(o.count));
            return counts.length?{value:counts.reduce((acc,o)=>acc+o.count,0)}:null;
          }));
          const matrixEnd=matrix(33,total,headings,[...page.map(()=>8),12,8,18],[
            ...cells,lookup.map(r=>r?.time?{value:r.time,vertical:true}:null),lookup.map(r=>D(r).note||list(D(r).items).some(i=>i.note)?'R'+refNo(r):''),
            lookup.map(r=>r?{image:signed(r),vertical:true,value:actor(r.actor)}:null)
          ],range||true,[...page.map(([,o])=>o.targets.size===1?[...o.targets][0]:o.targets.size?'Variable':'')]);
          if(!active.length)noData(matrixEnd.end+9);
        }
        // Keep item observations, per-record quantities, batch names and both signatures traceable.
        if(detail.length||active.some(r=>list(D(r).items).some(i=>i.required!=null))) inventory(active);
      }
    }
    if(shiftedCodes.includes(code)){
      let targets=groups(records.filter(r=>monthRow(r)===month),r=>key(r.place ?? r.location));
      if(!targets.length){
        const match=list(options.places).filter(p=>!options.place||key(p)===key(options.place));
        const compatible=match.filter(p=>!p.type||p.type===(['009','016'].includes(code)?'AREA':'CART'));
        targets=compatible.length?compatible.map(p=>[key(p),[]]):[[key(options.place),[]]];
      }
      for(const [composite,rows] of targets){
        const p=composite;
        const location=list(options.places).find(item=>key(item)===p)??rows[0]?.placeName??rows[0]?.place??rows[0]?.location??options.place??p;
        const threeKinds=code!=='012',current=threeKinds?rows.filter(newSeries):[];
        const prior=threeKinds?rows.filter(r=>!newSeries(r)):rows;
        const active=prior.filter(shift),legacy=prior.filter(r=>!shift(r));
        if(threeKinds&&(current.length||!rows.length)){
          for(const [from,to] of [[1,15],[16,periodDays(month)]]){
            const range={from,to},part=current.filter(r=>dayNo(r)>=from&&dayNo(r)<=to);
            if(code==='016')serviceMatrix(part,location,range);
            else monthly(part,location,'Días '+from+' a '+to+' · M / T / N',range);
          }
        }
        if(code==='016'){
          if(active.length)serviceMatrix(active,location);
          if(legacy.length)inventory(legacy);
        }else{
          const byShift=groups(active,cellNo);
          const repeat=Math.max(code==='012'?1:0,...byShift.map(([,rr])=>rr.length));
          for(let i=0;i<repeat;i++)monthly(byShift.map(([,rr])=>rr[i]).filter(Boolean),location,(threeKinds?'Histórico C / N':(repeat>1?'Serie '+(i+1):'')));
          const byDay=groups(legacy,dayNo);
          const legacyCount=Math.max(0,...byDay.map(([,rr])=>rr.length));
          for(let i=0;i<legacyCount;i++)monthly(byDay.map(([,rr])=>rr[i]).filter(Boolean),location,'Histórico · turno no consignado',false);
        }
      }
    } else if(code==='010'||code==='011')cleaning(records);
    else inventory(records);

    const amendments=records.flatMap(r=>list(r.amendments).map(a=>({...a,record:r.id})));
    for(const chunk of split(amendments,7))if(chunk.length){
      sheet('Rectificaciones','Anexo de rectificaciones · El registro original se conserva.');
      table(M,35,[['Registro',46],['Fecha y hora',42],['Motivo / aclaración',B-156],['Responsable y firma',68]],
        chunk.map(v=>[v.record,pretty(v.day)+' '+txt(v.time),v.note,signatureCell(v)]),{rowH:19});
    }
    const stamp=new Intl.DateTimeFormat('es-CO',{timeZone:'America/Bogota',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(options.generatedAt?new Date(options.generatedAt):new Date());
    for(let i=1;i<=pages;i++){
      doc.setPage(i);border();doc.line(M,H-13,W-M,H-13);
      label(['QX360','Generado '+stamp,actor(options.viewer)].filter(Boolean).join(' · '),M,H-8,{size:7.5,width:B-48,color:neutral});
      label('FR-CE-'+code+' '+version+' · '+i+'/'+pages,W-M,H-8,{size:7.5,width:47,color:neutral,align:'right'});
    }
    return doc;
  }
  function download(options) {
    const code=kindCode(options.code||options.kind),doc=build(options);
    doc.save('QX360_FR-CE-'+code+'_'+String(options.month||'consolidado').replace(/[^0-9a-z-]/gi,'')+'.pdf');
  }
  globalThis.QxOperationalControlsPdf=Object.freeze({build,download,periodDays,chartSeries,kindCode});
})();
