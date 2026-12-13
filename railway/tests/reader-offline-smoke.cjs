/* Run against the disposable PGlite preview only: node tests/reader-offline-smoke.cjs */
const assert = require("node:assert/strict");
const {chromium} = require(process.env.CX_PLAYWRIGHT_MODULE || "playwright");
const base = new URL(process.env.CX_SIM_URL || "http://127.0.0.1:8766");
if (!["localhost","127.0.0.1"].includes(base.hostname)) throw Error("Use solo la instancia local de simulación.");
(async () => {
  const health = await (await fetch(new URL("/health",base))).json();
  assert.equal(health.dataMode,"SIMULATED","El destino no es una simulación.");
  assert.equal(health.schema,"qx_simulation","El destino no utiliza el esquema desechable.");
  const browser = await chromium.launch({headless:true,
    ...(process.env.CX_CHROMIUM_BIN?{executablePath:process.env.CX_CHROMIUM_BIN,args:["--no-sandbox","--disable-dev-shm-usage"]}:{})});
  try {
    const page = await browser.newPage({viewport:{width:1440,height:900}});
    const external = [], jsErrors = [], changes = [], assets = [];
    await page.route("**/*",route=>{
      const url = new URL(route.request().url());
      if(url.origin!==base.origin){external.push(url.host);return route.abort();}
      if(url.pathname.startsWith("/vendor/"))assets.push(url.pathname);
      if(route.request().method()!=="GET")changes.push(url.pathname);
      return route.continue();
    });
    page.on("pageerror",error=>jsErrors.push(error.message));
    await page.goto(base.href,{waitUntil:"domcontentloaded"});
    assert.equal(await page.evaluate(()=>XLSX.version),"0.20.3");
    const fixtures = await page.evaluate(()=>{
      const canvas=document.createElement("canvas");canvas.width=1240;canvas.height=1754;
      const ctx=canvas.getContext("2d");ctx.fillStyle="#fff";ctx.fillRect(0,0,canvas.width,canvas.height);ctx.fillStyle="#111";
      ctx.font="bold 50px sans-serif";ctx.fillText("ORDEN QUIRÚRGICA · SIMULACIÓN",93,145);
      ctx.font="37px sans-serif";
      const lines=["PACIENTE: PERSONA EJEMPLO","DOCUMENTO: 91827364","PROCEDIMIENTO: PRUEBA DE LECTURA","CUPS: 123456","ESPECIALIDAD: CIRUGÍA GENERAL","MÉDICO SOLICITANTE: ANA PRUEBA","FECHA DE ORDEN: 12/12/2026"];
      lines.forEach((text,index)=>ctx.fillText(text,93,285+index*90));
      const {jsPDF}=window.jspdf,pdf=new jsPDF();
      pdf.addImage(canvas.toDataURL("image/jpeg",.93),"JPEG",0,0,210,297); // raster only; no text drawn into PDF
      const workbook=XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(workbook,XLSX.utils.aoa_to_sheet([
        ["FECHA","HORA","DOCUMENTO","PACIENTE","PROCEDIMIENTO","CUPS"],
        ["2026-12-21","08:00","91827364","PERSONA EJEMPLO","PRUEBA DE LECTURA","123456"]
      ]),"Prueba");
      return {pdf:Array.from(new Uint8Array(pdf.output("arraybuffer"))),xlsx:Array.from(new Uint8Array(XLSX.write(workbook,{bookType:"xlsx",type:"array"})))};
    });
    await page.fill("#lu","demo");
    await page.fill("#lp",process.env.DEMO_ADMIN_PIN||"PruebaQx26");
    await page.click("#lb");
    await page.waitForSelector("#login",{state:"hidden"});
    await page.goto(new URL('/?view=programacion&registro=1',page.url()).toString(),{waitUntil:'domcontentloaded'});
    await page.locator("#programRegistryPage #newPatient").click();
    const date=await page.locator("#fFecha").inputValue();
    await page.setInputFiles("#patientFiles",{name:"orden-ficticia.pdf",mimeType:"application/pdf",buffer:Buffer.from(fixtures.pdf)});
    await page.getByRole("button",{name:"Leer orden",exact:true}).click();
    const apply=page.getByRole("button",{name:"Aplicar campos seleccionados"});
    await apply.waitFor({timeout:45000}).catch(async error=>{throw Error(await page.locator("#patientFilesStatus").textContent()+" | "+error.message);});
    assert.equal(await page.locator("#fPaciente").inputValue(),"");
    assert.equal(await page.locator("#fDoc").inputValue(),"");
    const review=await page.locator("[data-order-review]").innerText();
    assert.match(review,/PERSONA EJEMPLO/);assert.match(review,/91827364/);assert.doesNotMatch(review,/ANA PRUEBA/);
    await apply.click();
    assert.equal(await page.locator("#fDoc").inputValue(),"91827364");
    assert.equal(await page.locator("#fCups").inputValue(),"123456");
    assert.equal(await page.locator("#fPaciente").inputValue(),"PERSONA EJEMPLO");
    assert.equal(await page.locator("#fFecha").inputValue(),date,"la fecha de orden no cambió la programación");
    // The current UI has no mass-import control; exercise the existing parser without restoring that workflow.
    const rows=await page.evaluate(async bytes=>parseAnyBulkFile(new File([Uint8Array.from(bytes)],"programa-ficticio.xlsx",{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"})),fixtures.xlsx);
    assert.equal(rows.length,1);
    assert.equal(rows[0].paciente,"PERSONA EJEMPLO");
    assert.equal(rows[0].documento,"91827364");
    assert.equal(rows[0].cups,"123456");
    assert.equal(changes.some(path=>path.includes("attach")||path.endsWith("/patient")||path.endsWith("/import")),false);
    for(const name of ["pdf.min.mjs","pdf.worker.min.mjs","ocr.worker.min.js","tesseract-core-lstm.wasm","spa.traineddata.gz","xlsx.full.min.js"])assert(assets.includes("/vendor/"+name),name);
    assert.deepEqual(external,[]);assert.deepEqual(jsErrors,[]);
    console.log("PASÓ: OCR de PDF escaneado, parser XLSX, revisión sin guardar y cero peticiones externas.");
  } finally {
    await browser.close();
  }
})().catch(error=>{console.error(error);process.exitCode=1;});
