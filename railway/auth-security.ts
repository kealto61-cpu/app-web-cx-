import { createCipheriv, createDecipheriv, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

export const PIN_ALGORITHM='ARGON2ID_V3';
const alphabet='ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const opts={algorithm:'argon2id',memoryCost:19456,timeCost:2} as const;
export function legacyPin(pin:string,salt:string,pepper:string){
 let value=pin+'|'+salt;
 for(let i=0;i<600;i++)value=createHmac('sha256',pepper+'|'+salt+'|'+i).update(value).digest('hex');
 return value;
}
const digest=(value:string,key:string,scope:string)=>createHmac('sha256',key).update(scope+'\0'+value).digest();
const keyPin=(pin:string,pepper:string)=>digest(pin,pepper,'QX pin v3').toString('base64');
export const hashPin=(pin:string,pepper:string)=>Bun.password.hash(keyPin(pin,pepper),opts);
export const validPinShape=(pin:unknown):pin is string=>typeof pin==='string'&&/^[!-~]{6,64}$/.test(pin);
export async function verifyPin(user:any,pin:string,pepper:string){
 if(!validPinShape(pin))return false;
 const hash=String(user['HASH PIN']||'');
 if(user['ALGORITMO PIN']===PIN_ALGORITHM&&hash.startsWith('$argon2id$'))return await Bun.password.verify(keyPin(pin,pepper),hash).catch(()=>false);
 if(user['ALGORITMO PIN']!=='RAILWAY_V2'||!user['SALT PIN']||!/^[a-f0-9]{64}$/i.test(hash))return false;
 return timingSafeEqual(Buffer.from(hash,'hex'),Buffer.from(legacyPin(pin,String(user['SALT PIN']),pepper),'hex'));
}
export function newTotpSecret(){
 let acc=0,bits=0,out='';
 for(const byte of randomBytes(20)){acc=(acc<<8)|byte;bits+=8;while(bits>=5){bits-=5;out+=alphabet[(acc>>bits)&31]}}
 return out;
}
function decodeBase32(secret:string){
 let acc=0,bits=0;const result:number[]=[];
 for(const c of secret){const i=alphabet.indexOf(c);if(i<0)throw Error('Invalid authenticator secret');acc=(acc<<5)|i;bits+=5;if(bits>=8){bits-=8;result.push((acc>>bits)&255)}}
 return Buffer.from(result);
}
export function totpAt(secret:string,step:number){
 const input=Buffer.alloc(8);input.writeBigUInt64BE(BigInt(step));
 const h=createHmac('sha1',decodeBase32(secret)).update(input).digest(),offset=h[h.length-1]&15;
 return String((h.readUInt32BE(offset)&0x7fffffff)%1000000).padStart(6,'0');
}
export function totpStep(secret:string,code:string,now=Date.now(),previous=-1){
 if(!/^\d{6}$/.test(code))return null;
 const step=Math.floor(now/30000);
 for(const delta of [0,-1,1]){const n=step+delta;if(n>previous&&n>=0&&timingSafeEqual(Buffer.from(code),Buffer.from(totpAt(secret,n))))return n;}
 return null;
}
export function sealSecret(secret:string,pepper:string,uid:string){
 const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',digest('',pepper,'QX otp encryption'),iv);
 cipher.setAAD(Buffer.from(uid));return [iv,cipher.update(secret,'utf8'),cipher.final(),cipher.getAuthTag()].map(x=>x.toString('base64url')).join('.');
}
export function openSecret(box:string,pepper:string,uid:string){
 const [iv,a,b,tag]=String(box).split('.').map(x=>Buffer.from(x,'base64url'));
 const decipher=createDecipheriv('aes-256-gcm',digest('',pepper,'QX otp encryption'),iv);decipher.setAAD(Buffer.from(uid));decipher.setAuthTag(tag);
 return Buffer.concat([decipher.update(a),decipher.update(b),decipher.final()]).toString('utf8');
}
export const newCode=()=>randomBytes(20).toString('base64url');
export function challengeHash(code:string,pepper:string,uid:string,kind:string){return digest(code,pepper,'QX '+kind+' '+uid).toString('hex')}
export function validChallenge(challenge:any,code:string,pepper:string,uid:string,kind:string,version:string,now=Date.now()){
 return Boolean(challenge&&challenge.version===version&&challenge.exp>now&&/^[A-Za-z0-9_-]{27}$/.test(code)&&/^[a-f0-9]{64}$/.test(challenge.hash||'')&&timingSafeEqual(Buffer.from(challenge.hash,'hex'),Buffer.from(challengeHash(code,pepper,uid,kind),'hex')));
}
export const validEmail=(email:string)=>email.length<=254&&/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(email);

export async function sendSecurityCode(env:Record<string,string|undefined>,email:string,purpose:'verify'|'reset',code:string){
 const key=env.QX_RESEND_API_KEY,from=env.QX_AUTH_EMAIL_FROM;
 if(!key||!from)return false;
 try{
  const response=await fetch('https://api.resend.com/emails',{method:'POST',signal:AbortSignal.timeout(4500),
   headers:{authorization:'Bearer '+key,'content-type':'application/json'},body:JSON.stringify({from,to:[email],
   subject:purpose==='verify'?'Verifica tu correo de recuperación':'Recupera tu acceso institucional',
   text:'Código de un solo uso: '+code+'\nVence en 15 minutos. Si no lo solicitaste, ignora este mensaje.'})});
  return response.ok;
 }catch{return false}
}

export function generateRecoveryCodes(pepper:string,uid:string){
 const codes=Array.from({length:8},()=>randomBytes(10).toString('hex'));
 return {codes,hashes:codes.map(c=>challengeHash(c,pepper,uid,'mfa backup'))};
}
export function consumeSecond(user:any,code:string,pepper:string,uid:string){
 if(!user['MFA SECRET'])return true;
 if(/^[a-f0-9]{20}$/.test(code)){
  const target=challengeHash(code,pepper,uid,'mfa backup');
  const hashes=Array.isArray(user['MFA BACKUP'])?user['MFA BACKUP']:[];
  const index=hashes.findIndex((h:string)=>/^[a-f0-9]{64}$/.test(h)&&timingSafeEqual(Buffer.from(h,'hex'),Buffer.from(target,'hex')));
  if(index<0)return false;
  user['MFA BACKUP']=hashes.filter((_:string,i:number)=>i!==index);
  return true;
 }
 try {
  const step=totpStep(openSecret(user['MFA SECRET'],pepper,uid),code,Date.now(),user['MFA LAST']??-1);
  if(step===null)return false;
  user['MFA LAST']=step;return true;
 }catch{return false}
}
