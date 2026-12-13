export const logisticsSignatureSchema=`
create table if not exists qx_logistics_signature(user_id text primary key,signatory jsonb not null,updated_at timestamptz not null default now());
create table if not exists qx_logistics_signature_snapshot(id text primary key,user_id text not null,signatory jsonb not null,created_at timestamptz not null default now());
`;
export type SignatureSnapshot={name:string,document:string,documentType?:string,job:string,png:string};
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim().length<=max&&!/[\u0000-\u001f\u007f]/.test(v.trim())?v.trim():'';
export function normalizeLogisticsSignature(x:any):SignatureSnapshot|null{
 const name=clean(x?.name,160),document=clean(x?.document,40),documentType=clean(x?.documentType,10),job=clean(x?.job,120),png=x?.png;
 if(!name||!document||!job||typeof png!=='string'||png.length>350000||png.length%4||!/^iVBORw0KGgo[A-Za-z0-9+/]*={0,2}$/.test(png))return null;
 const b=Buffer.from(png,'base64');
 if(b.toString('base64')!==png||b.length<57||b.readUInt32BE(8)!==13||b.toString('ascii',12,16)!=='IHDR')return null;
 const w=b.readUInt32BE(16),h=b.readUInt32BE(20);
 if(!w||w>600||!h||h>240)return null;
 let p=8,data=false;
 while(p+12<=b.length){
  const n=b.readUInt32BE(p),tag=b.toString('ascii',p+4,p+8);
  if(n>b.length-p-12||!['IHDR','IDAT','IEND','sRGB','pHYs','PLTE','tRNS','gAMA','cHRM','sBIT'].includes(tag)||(tag==='IHDR'&&p!==8))return null;
  p+=n+12;if(tag==='IDAT'&&n)data=true;
  if(tag==='IEND')return n===0&&p===b.length&&data?{name,document,...(documentType?{documentType}:{}),job,png}:null;
 }
 return null;
}
export async function requireLogisticsSignature(tx:any,uid:unknown,table='qx_logistics_signature'):Promise<SignatureSnapshot|null>{
 if(typeof uid!=='string'||!uid)return null;
 const [row]=await tx.unsafe('select signatory from '+table+' where user_id=$1',[uid]);
 return normalizeLogisticsSignature(row?.signatory);
}
export async function handleLogisticsSignature(req:Request,url:URL,{sql,s,permissions,hasPermission,json,body,audit}:any){
 const uid=s.uid,role=String(s.role||'').toUpperCase();
 const allowed=hasPermission(permissions,'PROGRAMACION_EDITAR')||(['FARMACIA','COMPRAS'].includes(role)&&hasPermission(permissions,'FARMACIA_GESTIONAR'))||(role==='CENTRAL_ESTERILIZACION'&&hasPermission(permissions,'CENTRAL_GESTIONAR'));
 if(typeof uid!=='string'||!uid||!allowed)return json({error:'No tiene permiso para registrar una firma logística.'},403);
 if(req.method==='GET')return json({signature:await requireLogisticsSignature(sql,uid)});
 if(req.method!=='POST')return json({error:'Método no permitido.'},405);
 const origin=req.headers.get('origin');
 if(origin){let allowed=false;try{const x=new URL(origin);allowed=['http:','https:'].includes(x.protocol)&&url.host===x.host}catch{}if(!allowed)return json({error:'Origen no autorizado.'},403)}
 if(Number(req.headers.get('content-length'))>375000)return json({error:'La imagen de firma excede el límite.'},413);
 const signatory=normalizeLogisticsSignature(await body(req));
 if(!signatory)return json({error:'Complete nombre, documento y cargo, y adjunte o dibuje una firma válida.'},400);
 await sql.unsafe('insert into qx_logistics_signature(user_id,signatory) values($1,$2::jsonb) on conflict(user_id) do update set signatory=excluded.signatory,updated_at=now()',[uid,JSON.stringify(signatory)]);
 await audit(s,'CONFIGURAR FIRMA','LOGÍSTICA','','Actualización de firma personal');
 return json({ok:true});
}
