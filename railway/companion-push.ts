import {createHmac} from 'node:crypto';

export const COMPANION_PUSH_URL='/?follow=1';
export const COMPANION_PUSH_BODY='Hay una actualización. Abre el seguimiento para consultarla.';

export function companionPushTitle(name:unknown){
  const cleaned=typeof name==='string'?name.replace(/[\u0000-\u001f\u007f]/g,' ').trim().replace(/\s+/g,' ').slice(0,100):'';
  return (cleaned||'QX360')+' · Seguimiento quirúrgico';
}

// The lock screen and push service must not see patient identifiers, clinical states or configured messages.
export function companionPushNotice(name:unknown,caseId:unknown,pepper:string){
  const tag='qx-companion-'+createHmac('sha256',pepper).update('companion-push-tag-v1:'+String(caseId||'')).digest('hex').slice(0,32);
  return {title:companionPushTitle(name),body:COMPANION_PUSH_BODY,tag,data:{url:COMPANION_PUSH_URL}};
}
