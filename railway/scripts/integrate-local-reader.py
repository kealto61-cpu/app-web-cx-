"""Switch current app entry points to same-origin binary assets without replacing adjacent edits."""
from pathlib import Path
import re
import sys

base = Path(sys.argv[1] if len(sys.argv)>1 else "railway")
index, server = base/"public/index.html", base/"server.ts"
html, api = index.read_text(), server.read_text()

if 'src="/vendor/xlsx.full.min.js"' not in html:
    def exact(old,new):
        global html
        if html.count(old)!=1: raise ValueError("Missing/ambiguous HTML anchor: "+old)
        html=html.replace(old,new,1)
    exact('<script src="https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js"></script>', '<script src="/vendor/xlsx.full.min.js"></script>')
    exact('<script src="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js"></script>', '')
    exact('<script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.4/jspdf.plugin.autotable.min.js"></script>', '<script src="/vendor/jspdf.plugin.autotable.min.js"></script>')
    html, count = re.subn(r'<script data-library="tesseract">.*?</script>', '<script src="/vendor/tesseract.min.js"></script>', html,flags=re.S)
    if count!=1: raise ValueError("Missing/ambiguous Tesseract script.")
    start,end = html.index("async function ensureOcrWorker(){"), html.index("async function recognizePatientImage")
    html = html[:start]+'''async function ensureOcrWorker(){
  if(!ocrWorkerPromise){
    ocrWorkerPromise=(async()=>{
      if(!window.Tesseract?.createWorker)throw new Error("No se pudo cargar el motor de reconocimiento de texto.");
      const vendor=location.origin+"/vendor/";
      let worker;
      try{
        worker=await window.Tesseract.createWorker("spa",1,{
          workerPath:vendor+"ocr.worker.min.js",corePath:vendor+"tesseract-core-lstm.js",
          langPath:vendor.slice(0,-1),gzip:true,workerBlobURL:false,
          logger:message=>{if(ocrProgress)ocrProgress(message)}
        });
        await worker.setParameters({tessedit_pageseg_mode:"3",preserve_interword_spaces:"1",user_defined_dpi:"300"});
        return worker;
      }catch(error){if(worker)await worker.terminate().catch(()=>{});throw Error("No se pudo iniciar el lector de imágenes: "+(error?.message||"motor no disponible"));}
    })().catch(error=>{ocrWorkerPromise=null;throw error;});
  }
  return ocrWorkerPromise;
}
''' + html[end:]
    start,end=html.index("async function ensurePdfReader(){"),html.index("function pdfPageText(content){")
    html=html[:start]+'''async function ensurePdfReader(){
  if(!pdfReaderPromise){
    pdfReaderPromise=import("/vendor/pdf.min.mjs").then(reader=>{
      reader.GlobalWorkerOptions.workerSrc=location.origin+"/vendor/pdf.worker.min.mjs";
      return reader;
    }).catch(()=>{pdfReaderPromise=null;throw Error("No se pudo cargar el lector PDF del aplicativo.");});
  }
  return pdfReaderPromise;
}
''' + html[end:]
    start=html.index('  reader.GlobalWorkerOptions.workerSrc=',html.index('async function pdfTextContent('))
    end=html.index('    if(pdf.numPages>maxPages)',start)
    html=html[:start]+'''  let pdf,loading;
  try{
    const bytes=new Uint8Array(await file.arrayBuffer()),vendor=location.origin+"/vendor/";
    loading=reader.getDocument({data:bytes,isEvalSupported:false,cMapUrl:vendor+"cmaps/",cMapPacked:true,
      standardFontDataUrl:vendor+"standard_fonts/",wasmUrl:vendor+"wasm/",iccUrl:vendor+"iccs/"});
    pdf=await loading.promise;
''' + html[end:]
    exact('}finally{if(pdf)await pdf.destroy()}','}finally{if(pdf)await pdf.destroy();else if(loading)await loading.destroy().catch(()=>{});}')
    index.write_text(html)

if 'import {serveReaderAsset}' not in api:
    if ' if(url.pathname==="/sw.js")' not in api: raise ValueError("Missing static route anchor.")
    api='import {serveReaderAsset} from "./reader-assets.ts";\n'+api.replace(' if(url.pathname==="/sw.js")',' if(url.pathname.startsWith("/vendor/")&&(req.method==="GET"||req.method==="HEAD"))return await serveReaderAsset(url.pathname,withSecurity);\n if(url.pathname==="/sw.js")',1)
    api=api.replace("script-src 'self' 'unsafe-inline' https://cdnjs.cloudflare.com","script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'").replace("worker-src 'self' blob: https://cdnjs.cloudflare.com","worker-src 'self' blob:")
    if "'wasm-unsafe-eval'" not in api: raise ValueError("Missing expected CSP configuration.")
    server.write_text(api)
