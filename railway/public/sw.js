// Push alerts are deliberately generic; the authenticated companion page shows the full notice.
const QX_FOLLOW_URL='/?follow=1';
const QX_FOLLOW_BODY='Hay una actualización. Abre el seguimiento para consultarla.';
self.addEventListener("push",event=>{
  let data={};
  try{
    const parsed=event.data?event.data.json():{};
    if(parsed&&typeof parsed==='object'&&!Array.isArray(parsed))data=parsed;
  }catch{}
  const suffix=' · Seguimiento quirúrgico';
  const title=typeof data.title==='string'&&data.title.endsWith(suffix)&&data.title.length<=140
    ? data.title.replace(/[\u0000-\u001f\u007f]/g,' ')
    : 'QX360'+suffix;
  const tag=typeof data.tag==='string'&&/^qx-companion-[a-f0-9]{32}$/.test(data.tag)?data.tag:'qx-companion';
  event.waitUntil(self.registration.showNotification(title,{
    body:QX_FOLLOW_BODY,tag,renotify:true,requireInteraction:false,data:{url:QX_FOLLOW_URL}
  }));
});

self.addEventListener("notificationclick",event=>{
  event.notification.close();
  // Never use an arbitrary destination from an older or malformed push payload.
  const target=new URL(QX_FOLLOW_URL,self.location.origin);
  event.waitUntil((async()=>{
    const all=await clients.matchAll({type:"window",includeUncontrolled:true});
    for(const client of all){
      try{
        const u=new URL(client.url);
        // Reuse the tracking tab, not an unrelated surgical workspace, which may have unsaved changes.
        if(u.origin===target.origin&&u.pathname===target.pathname&&u.searchParams.get('follow')==='1'){
          await client.focus();
          return;
        }
      }catch{}
    }
    if(clients.openWindow)await clients.openWindow(target.href);
  })());
});
