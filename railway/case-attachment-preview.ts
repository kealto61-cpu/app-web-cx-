export const casePreviewMimes=new Set(['application/pdf','image/png','image/jpeg']);
const pnSig=Buffer.from([137,80,78,71,13,10,26,10]);
export function casePreviewMime(mime:any,data:Buffer){
 const value=String(mime||'').trim().toLowerCase();
 if(value==='application/pdf'&&data.length>8&&data.subarray(0,5).toString('ascii')==='%PDF-')return value;
 if(value==='image/png'&&data.length>24&&data.subarray(0,8).equals(pnSig)&&data.subarray(12,16).toString('ascii')==='IHDR')return value;
 if(value==='image/jpeg'&&data.length>4&&data[0]===0xff&&data[1]===0xd8&&data[2]===0xff&&data.at(-2)===0xff&&data.at(-1)===0xd9)return value;
 return '';
}
