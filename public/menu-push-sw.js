/* Service worker for order notifications only. No caching and no customer information. */
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
self.addEventListener('install',()=>self.skipWaiting());
self.addEventListener('activate',event=>event.waitUntil(self.clients.claim()));
self.addEventListener('push',event=>{
 let data={};try{data=event.data?.json()||{}}catch{return}
 if(data.test===true){event.waitUntil(self.registration.showNotification('Menu Kopcode • Teste',{body:'Notificações de pedidos funcionando!',tag:'menu-push-test',data:{test:true}}));return}
 if(!uuid.test(data.orderId||''))return;
 event.waitUntil(self.registration.showNotification('Novo pedido • Menu Kopcode',{body:'Toque em Imprimir para abrir a comanda.',tag:'menu-order-'+data.orderId,requireInteraction:true,data:{orderId:data.orderId},actions:[{action:'print',title:'Imprimir'},{action:'view',title:'Ver pedido'}]}));
});
self.addEventListener('notificationclick',event=>{
 event.notification.close();const id=event.notification.data?.orderId;
 const target=new URL('/painel',self.location.origin);target.searchParams.set('tab','orders');if(uuid.test(id||'')){target.searchParams.set('order',id);if(event.action==='print')target.searchParams.set('print','1')}
 event.waitUntil((async()=>{const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});const existing=windows.find(w=>new URL(w.url).origin===target.origin&&new URL(w.url).pathname==='/painel');if(existing){try{const opened=await existing.navigate(target.href);if(opened)return opened.focus()}catch{}}return self.clients.openWindow(target.href)})());
});
