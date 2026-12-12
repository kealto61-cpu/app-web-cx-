/** Expose only public, pinned parser assets. No user documents are served here. */
const assets = new Set([
  "xlsx.full.min.js", "jspdf.plugin.autotable.min.js", "pdf.min.mjs", "pdf.worker.min.mjs",
  "tesseract.min.js", "ocr.worker.min.js", "tesseract-core-lstm.js", "tesseract-core-lstm.wasm", "spa.traineddata.gz",
  "license-sheetjs.txt", "license-pdfjs.txt", "license-tesseract.txt", "license-tesseract-core.txt", "license-autotable.txt",
]);
export function vendorAssetName(pathname:string) {
  if(!pathname.startsWith("/vendor/"))return null;
  const name=pathname.slice("/vendor/".length);
  if(assets.has(name))return name;
  return /^(?:cmaps\/[A-Za-z0-9_-]+\.bcmap|standard_fonts\/[A-Za-z0-9_-]+\.(?:pfb|ttf)|wasm\/[A-Za-z0-9_-]+\.(?:wasm|js)|iccs\/[A-Za-z0-9_-]+\.icc|image_decoders\/[A-Za-z0-9_-]+\.mjs)$/.test(name)?name:null;
}
export async function serveReaderAsset(pathname:string, headers:(header:Record<string,string>)=>HeadersInit) {
  const name=vendorAssetName(pathname);
  if(!name)return new Response("No encontrado",{status:404,headers:headers({"content-type":"text/plain; charset=utf-8"})});
  const asset=Bun.file("./public/vendor/"+name);
  if(!await asset.exists())return new Response("Dependencia no disponible",{status:503,headers:headers({"content-type":"text/plain; charset=utf-8","cache-control":"no-store"})});
  const type=/\.m?js$/.test(name)?"application/javascript; charset=utf-8":name.endsWith(".wasm")?"application/wasm":name.endsWith(".txt")?"text/plain; charset=utf-8":"application/octet-stream";
  return new Response(asset,{headers:headers({"content-type":type,"cache-control":"no-cache"})});
}
