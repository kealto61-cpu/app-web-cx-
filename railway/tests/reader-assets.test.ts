import {expect,test} from "bun:test";
import {vendorAssetName} from "../reader-assets";
test("the vendor route accepts public browser distributions but not arbitrary files",()=>{
  for(const name of ["xlsx.full.min.js","pdf.worker.min.mjs","spa.traineddata.gz","cmaps/Adobe-Japan1-6.bcmap","wasm/openjpeg.wasm","iccs/sRGB-v4.icc"])expect(vendorAssetName("/vendor/"+name)).toBe(name);
  for(const path of ["/vendor/.env","/vendor/../server.ts","/vendor/%2e%2e/server.ts","/vendor/../public/index.html","/vendor/attachments/patient.pdf","/vendor/cmps/Adobe-Japan1-6.bcmap","/vendor/cm ap/Adobe.bcmap","/not-vendor/pdf.min.mjs"])expect(vendorAssetName(path)).toBe(null);
});
