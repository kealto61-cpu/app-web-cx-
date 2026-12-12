/** Prepare public browser distributions from pinned, lockfile-verified packages. */
import { copyFile, mkdir, readFile, readdir } from "node:fs/promises";
import { createHash } from "node:crypto";
import { join } from "node:path";

const pkg = "node_modules";
const vendor = "public/vendor";
const assets: Record<string,string> = {
  "xlsx.full.min.js":"@e965/xlsx/dist/xlsx.full.min.js",
  "jspdf.plugin.autotable.min.js":"jspdf-autotable/dist/jspdf.plugin.autotable.min.js",
  "pdf.min.mjs":"pdfjs-dist/legacy/build/pdf.min.mjs",
  "pdf.worker.min.mjs":"pdfjs-dist/legacy/build/pdf.worker.min.mjs",
  "tesseract.min.js":"tesseract.js/dist/tesseract.min.js",
  "ocr.worker.min.js":"tesseract.js/dist/worker.min.js",
  "tesseract-core-lstm.js":"tesseract.js-core/tesseract-core-lstm.js",
  "tesseract-core-lstm.wasm":"tesseract.js-core/tesseract-core-lstm.wasm",
  "spa.traineddata.gz":"@tesseract.js-data/spa/4.0.0_best_int/spa.traineddata.gz",
  "license-sheetjs.txt":"@e965/xlsx/LICENSE",
  "license-pdfjs.txt":"pdfjs-dist/LICENSE",
  "license-tesseract.txt":"tesseract.js/LICENSE.md",
  "license-tesseract-core.txt":"tesseract.js-core/LICENSE",
  "license-autotable.txt":"jspdf-autotable/LICENSE.txt",
};
const sha = createHash("sha256").update(await readFile(join(pkg, assets["xlsx.full.min.js"]))).digest("hex");
// @e965/xlsx is a registry mirror. Require the exact bytes served by SheetJS's official pinned release.
if(sha !== "cc015130aa8521e7f088f88898eba949ccdcbfb38df0bd129b44b7273c3a6f41") throw Error("SheetJS asset does not match the official 0.20.3 release hash.");
await mkdir(vendor,{recursive:true});
await Promise.all(Object.entries(assets).map(([dest,src]) => copyFile(join(pkg,src),join(vendor,dest))));
for(const [folder,valid] of [
  ["cmaps",/^(?:[A-Za-z0-9_-]+\.bcmap|LICENSE)$/],
  ["standard_fonts",/^[A-Za-z0-9_.-]+\.(?:pfb|ttf)$|^LICENSE/],
  ["wasm",/^[A-Za-z0-9_.-]+\.(?:wasm|js)$|^LICENSE/],
  ["iccs",/^[A-Za-z0-9_.-]+\.icc$|^LICENSE/],
  ["image_decoders",/^[A-Za-z0-9_.-]+\.mjs$/],
] as const) {
  const base = join(pkg,"pdfjs-dist",folder);
  await mkdir(join(vendor,folder),{recursive:true});
  await Promise.all((await readdir(base,{withFileTypes:true})).filter(x=>x.isFile()&&valid.test(x.name)).map(x=>copyFile(join(base,x.name),join(vendor,folder,x.name))));
}
