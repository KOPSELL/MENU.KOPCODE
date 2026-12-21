/* Order Web Push: independent of the page, no customer information or caching. */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));

async function show(title,options){
 // Some mobile platforms do not support notification actions. Always show a basic
 // notification if the browser rejects the enhanced version.
 try{await self.registration.showNotification(title,options)}
 catch(error){
  if(!options.actions)throw error;
  const {actions,requireInteraction,...basic}=options;
  await self.registration.showNotification(title,basic);
 }
}
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{}}catch{return}
 if(data.test===true){
  event.waitUntil(show('Menu Kopcode • Teste',{body:data.delayed===true?'Teste em segundo plano: notificações funcionando!':'Notificações de pedidos funcionando!',tag:'menu-push-test',data:{test:true}}));return;
 }
 if(!uuid.test(data.orderId||''))return;
 event.waitUntil(show('Novo pedido • Menu Kopcode',{
  body:'Toque para abrir a comanda e imprimir.',tag:'menu-order-'+data.orderId,
  icon:'/menu-icon-192.png',badge:'/menu-badge.png',renotify:false,
  data:{orderId:data.orderId},actions:[{action:'print',title:'Imprimir'},{action:'view',title:'Ver pedido'}]
 }));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const id=event.notification.data?.orderId;
 const target=new URL('/painel',self.location.origin);target.searchParams.set('tab','orders');if(uuid.test(id||'')){target.searchParams.set('order',id);if(event.action==='print')target.searchParams.set('print','1')}
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=windows.find(w=>new URL(w.url).origin===target.origin&&new URL(w.url).pathname==='/painel');if(existing){try{const opened=await existing.navigate(target.href);if(opened)return opened.focus()}catch{}}return self.clients.openWindow(target.href)})());
});
