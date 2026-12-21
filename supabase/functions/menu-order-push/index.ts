import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0';
import webpush from 'npm:web-push@3.6.7';
const appId='60a6b2ba-47ca-4b23-9467-14a339493a08'
const apiKey=Deno.env.get('ONESIGNAL_REST_API_KEY')?.trim()
async function oneSend(id:string,payload:any){
 if(!apiKey||!uuid.test(id))return false
 const url='https://menu.kopcode.com.br/painel?tab=orders'+(payload.test?'':'&order='+encodeURIComponent(payload.orderId))
 try{
  const result=await fetch('https://api.onesignal.com/notifications?c=push',{method:'POST',redirect:'error',signal:AbortSignal.timeout(10000),headers:{Authorization:'Key '+apiKey,'Content-Type':'application/json'},body:JSON.stringify({
   app_id:appId,include_subscription_ids:[id],target_channel:'push',ttl:900,priority:10,url,
   headings:{en:payload.test?'Teste do Menu Kopcode':'Novo pedido'},
   contents:{en:payload.test?'As notificações estão funcionando.':'Toque para abrir a comanda.'},
   ...(payload.test?{}:{web_buttons:[{id:'print',text:'Imprimir',url:url+'&print=1'},{id:'view',text:'Ver pedido',url}]})
  })})
  return result.ok&&!!(await result.json()).id
 }catch{return false}
}
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'authorization, apikey, content-type, x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS','Cache-Control':'no-store'};
declare const EdgeRuntime: {waitUntil(task:Promise<unknown>):void};
function respond(data:unknown,status=200){return new Response(JSON.stringify(data),{status,headers:{...cors,'Content-Type':'application/json'}})}
function validSubscription(s:any){try{const u=new URL(s.endpoint);return typeof s.endpoint==='string'&&s.endpoint.length<2048&&u.protocol==='https:'&&!u.port&&!u.username&&!u.password&&(u.hostname==='fcm.googleapis.com'||u.hostname==='updates.push.services.mozilla.com'||u.hostname==='web.push.apple.com'||u.hostname.endsWith('.push.apple.com')||u.hostname==='wns.windows.com'||u.hostname.endsWith('.notify.windows.com'))&&/^[A-Za-z0-9_-]{87}$/.test(s.keys?.p256dh)&&/^[A-Za-z0-9_-]{22}$/.test(s.keys?.auth)}catch{return false}}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
 if(req.method!=='POST')return respond({error:'Método inválido'},405);
 const url=Deno.env.get('SUPABASE_URL'),service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
 if(!url||!service)return respond({error:'Serviço indisponível'},503);
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 async function keys(){const read=await db.from('menu_push_config').select('public_key,private_key').eq('id',1).maybeSingle();if(read.error)throw Error('config');if(read.data)return read.data;const pair=webpush.generateVAPIDKeys();const write=await db.from('menu_push_config').upsert({id:1,public_key:pair.publicKey,private_key:pair.privateKey},{onConflict:'id',ignoreDuplicates:true});if(write.error)throw Error('keys');const final=await db.from('menu_push_config').select('public_key,private_key').eq('id',1).single();if(final.error)throw Error('keys read');return final.data}
 async function send(row:any,payload:any,k:any){if(row.subscription?.provider==='onesignal')return oneSend(row.subscription.id,payload);if(!validSubscription(row.subscription))return false;try{await webpush.sendNotification(row.subscription,JSON.stringify(payload),{TTL:900,urgency:'high',timeout:10000,vapidDetails:{subject:'mailto:suporte@kopcode.com.br',publicKey:k.public_key,privateKey:k.private_key}});return true}catch(e:any){console.warn('menu-order-push provider rejected',Number(e?.statusCode)||'network');if(e.statusCode===404||e.statusCode===410)await db.from('menu_push_devices').delete().eq('endpoint',row.endpoint).eq('owner_id',row.owner_id);return false}}
 try{
  const token=req.headers.get('x-menu-push-event');
  if(token){if(!uuid.test(token))return respond({error:'Unauthorized'},401);const claim=await db.from('menu_push_events').update({state:'sending'}).eq('id',token).eq('state','pending').gt('created_at',new Date(Date.now()-3600000).toISOString()).select('order_id,restaurant_id').maybeSingle();if(claim.error)throw Error('claim');if(!claim.data)return respond({accepted:true},202);const ev=claim.data;
   let state='failed';try{const [o,s]=await Promise.all([db.from('orders').select('id,status').eq('id',ev.order_id).eq('restaurant_id',ev.restaurant_id).maybeSingle(),db.from('restaurants').select('owner_id,platform_suspended').eq('id',ev.restaurant_id).maybeSingle()]);if(o.error||s.error)throw Error('lookup');if(!o.data||!s.data||o.data.status!=='new'||s.data.platform_suspended){state='skipped'}else{const devices=await db.from('menu_push_devices').select('endpoint,subscription,owner_id').eq('restaurant_id',ev.restaurant_id).eq('owner_id',s.data.owner_id);if(devices.error)throw Error('devices');if(!devices.data.length)state='skipped';else{const k=await keys();const result=await Promise.all(devices.data.map(d=>send(d,{orderId:ev.order_id},k)));state=result.every(Boolean)?'sent':result.some(Boolean)?'partial':'failed'}}}finally{await db.from('menu_push_events').update({state}).eq('id',token)}return respond({accepted:true},202);
  }
  const bearer=req.headers.get('authorization')?.match(/^Bearer (.+)$/i)?.[1];if(!bearer)return respond({error:'Entre no painel novamente.'},401);const {data:auth,error:authError}=await db.auth.getUser(bearer);if(authError||!auth.user)return respond({error:'Sessão inválida.'},401);
  const body=await req.json();if(!uuid.test(body.restaurantId||''))return respond({error:'Loja inválida.'},400);const shop=await db.from('restaurants').select('id').eq('id',body.restaurantId).eq('owner_id',auth.user.id).maybeSingle();if(shop.error||!shop.data)return respond({error:'Sem acesso à loja.'},403);
  const owner=auth.user.id,restaurant=body.restaurantId;
  if(body.action==='provider')return respond({appId:apiKey?appId:null})
  if(body.action==='one_enable'){
   if(!apiKey||!uuid.test(body.id)||body.appId!==appId)return respond({error:'Confira a configuração OneSignal.'},400)
   const endpoint='onesignal:'+body.id
   const result=await db.from('menu_push_devices').upsert({endpoint,subscription:{provider:'onesignal',id:body.id},owner_id:owner,restaurant_id:restaurant,updated_at:new Date().toISOString()})
   if(result.error)throw Error('one enable')
   return respond({enabled:true})
  }
  if(body.action==='key')return respond({publicKey:(await keys()).public_key});
  if(body.action==='enable'){if(!validSubscription(body.subscription))return respond({error:'Assinatura de notificação inválida.'},400);const endpoint=body.subscription.endpoint;const row=await db.from('menu_push_devices').upsert({endpoint,subscription:body.subscription,owner_id:owner,restaurant_id:restaurant,updated_at:new Date().toISOString()});if(row.error)throw Error('enable');return respond({enabled:true});}
  if(!body.endpoint||typeof body.endpoint!=='string')return respond({error:'Dispositivo inválido.'},400);
  if(body.action==='disable'){const result=await db.from('menu_push_devices').delete().eq('endpoint',body.endpoint).eq('owner_id',owner).eq('restaurant_id',restaurant);if(result.error)throw Error('disable');return respond({enabled:false});}
  const device=await db.from('menu_push_devices').select('endpoint,subscription,owner_id').eq('endpoint',body.endpoint).eq('owner_id',owner).eq('restaurant_id',restaurant).maybeSingle();if(device.error)throw Error('device');
  if(body.action==='status')return respond({enabled:!!device.data});
  if(body.action==='test_background'){
   if(!device.data)return respond({error:'Ative as notificações primeiro.'},400);
   // The HTTP response is returned first. The test is sent by the server even
   // if the requesting page is closed. Recheck ownership and opt-in at send time.
   EdgeRuntime.waitUntil((async()=>{
    try{
     await new Promise(resolve=>setTimeout(resolve,20000));
     const [current,shopNow]=await Promise.all([
      db.from('menu_push_devices').select('endpoint,subscription,owner_id').eq('endpoint',body.endpoint).eq('owner_id',owner).eq('restaurant_id',restaurant).maybeSingle(),
      db.from('restaurants').select('id').eq('id',restaurant).eq('owner_id',owner).eq('platform_suspended',false).maybeSingle()
     ]);
     if(current.error||shopNow.error||!current.data||!shopNow.data)return;
     const accepted=await send(current.data,{test:true,delayed:true},await keys());
     console.info('menu-order-push background test',accepted?'provider accepted':'provider rejected');
    }catch{console.error('menu-order-push background test failed')}
   })());
   return respond({scheduled:true,delaySeconds:20},202);
  }
  if(body.action==='test'){if(!device.data)return respond({error:'Ative as notificações primeiro.'},400);return await send(device.data,{test:true},await keys())?respond({sent:true}):respond({error:'Não foi possível enviar o teste. Desative e ative novamente.'},502);}
  return respond({error:'Ação inválida.'},400);
 }catch(e){console.error('menu-order-push failed',e instanceof Error?e.message:'unknown');return respond({error:'Não foi possível concluir. Tente novamente.'},500)}
});
