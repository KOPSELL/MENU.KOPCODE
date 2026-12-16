import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0';
const evolution='https://kopcode-evolution-api.hfgdld.easypanel.host';
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const accepted=()=>new Response('{"accepted":true}',{status:202,headers:{'Content-Type':'application/json','Cache-Control':'no-store'}});
function phone(v:unknown){const n=String(v??'').replace(/\D/g,'');return n.length===10||n.length===11?'55'+n:n}
function canonical(n:string){return n.replace(/^(55[1-9][0-9])9([6-9][0-9]{7})$/,'$1$2')}
Deno.serve(async req=>{
 if(req.method!=='POST')return new Response(null,{status:405});
 // The random event ID is a single-use capability stored only in the private outbox.
 const token=req.headers.get('x-menu-order-event')||'';
 if(!uuid.test(token))return new Response(null,{status:401});
 const url=Deno.env.get('SUPABASE_URL'), service=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY'), key=Deno.env.get('EVOLUTION_API_KEY');
 if(!url||!service||!key)return new Response(null,{status:503});
 const db=createClient(url,service,{auth:{persistSession:false,autoRefreshToken:false}});
 let sentAttempt=false,claimed=false;
 const finish=async(state:string,reason:string)=>{const {error}=await db.from('menu_order_alerts').update({state,reason,finished_at:new Date().toISOString()}).eq('id',token).eq('state','sending');if(error)console.error('menu-order-alert finish failed',error.code);};
 try{
  const {data,error}=await db.rpc('menu_order_alert_claim',{p_event_id:token});
  if(error){console.error('menu-order-alert claim failed',error.code);return new Response(null,{status:503})}
  const event=data?.[0];if(!event)return accepted();
  claimed=true;
  const [o,s,c]=await Promise.all([
   db.from('orders').select('id,restaurant_id,customer_phone,menu_opt_in,delivery_type,total').eq('id',event.order_id).eq('restaurant_id',event.restaurant_id).maybeSingle(),
   db.from('restaurants').select('id,address,street,number,complement,neighborhood,city,state,order_channel,menu_alerts,platform_suspended,menu_legacy,menu_until').eq('id',event.restaurant_id).maybeSingle(),
   db.from('menu_ai_connections').select('instance_name,enabled,test_phone').eq('restaurant_id',event.restaurant_id).maybeSingle()
  ]);
  if(o.error||s.error||c.error)throw Error('database read');
  const order=o.data, shop=s.data, connection=c.data;
  if(!order||!shop||!connection||!order.menu_opt_in||!shop.menu_alerts||shop.platform_suspended||(!shop.menu_legacy&&!(Date.parse(shop.menu_until)>Date.now()))||!connection.enabled){await finish('skipped','disabled_or_unavailable');return accepted()}
  const number=phone(order.customer_phone),test=phone(connection.test_phone);
  if(!/^55[1-9][0-9]\d{8,9}$/.test(number)||!/^55[1-9][0-9]\d{8,9}$/.test(test)||canonical(number)!==canonical(test)||!/^mk-[a-f0-9]{32}$/.test(connection.instance_name)){await finish('skipped','test_number_mismatch');return accepted()}
  const id=order.id.slice(0,8).toUpperCase(),total=Number(order.total).toLocaleString('pt-BR',{style:'currency',currency:'BRL'});
  const intro='*Pedido #'+id+'*\n';
  const pickupAddress=shop.street?.trim()
   ? [shop.street,shop.number,shop.complement,shop.neighborhood,shop.city,shop.state]
      .map(value=>String(value??'').trim()).filter(Boolean).join(', ')
   : String(shop.address??'').trim();
  const texts:Record<string,string>={
   new: '✅ Recebemos seu pedido! '+(shop.order_channel==='whatsapp'||shop.order_channel==='legacy'||!shop.order_channel?'Aguardando a confirmação da equipe.':'Já vamos iniciar o preparo.')+'\nTotal: '+total+'\nVamos avisar você por aqui conforme o andamento.',
   preparing:'👨‍🍳 Seu pedido já está sendo preparado! Avisaremos assim que estiver pronto.',
   ready:order.delivery_type==='pickup'?'🎉 Seu pedido está pronto para retirada!'+(pickupAddress?'\n\n📍 *Endereço para retirada*\n'+pickupAddress:''):order.delivery_type==='delivery'?'🎉 Seu pedido está pronto e aguardando a saída para entrega.':'🎉 Seu pedido está pronto!',
   completed:order.delivery_type==='delivery'?'✅ Seu pedido foi concluído! Obrigado pela preferência.':'✅ Pedido concluído! Obrigado pela preferência.',
   cancelled:'Seu pedido foi cancelado. Se tiver dúvidas, fale com a equipe por aqui.'
  };
  if(!texts[event.order_status]){await finish('skipped','unknown_status');return accepted()}
  sentAttempt=true;
  const response=await fetch(evolution+'/message/sendText/'+encodeURIComponent(connection.instance_name),{method:'POST',headers:{apikey:key,'Content-Type':'application/json'},body:JSON.stringify({number:test,text:intro+texts[event.order_status]}),signal:AbortSignal.timeout(15000)});
  if(!response.ok){await finish(response.status>=500?'uncertain':'failed','evolution_http_'+response.status);return accepted()}
  await finish('sent','accepted_by_evolution');
  return accepted();
 }catch{if(claimed)await finish(sentAttempt?'uncertain':'failed',sentAttempt?'send_outcome_unknown':'processing_error');return accepted()}
});