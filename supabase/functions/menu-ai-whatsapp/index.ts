import {createClient} from 'https://esm.sh/@supabase/supabase-js@2.57.0';
const origin='https://menu.kopcode.com.br';
const webhook='https://kopcode-n8n.hfgdld.easypanel.host/webhook/menu-kopcode-atendimento-v1';
const evolution='https://kopcode-evolution-api.hfgdld.easypanel.host';
const cors={'Access-Control-Allow-Origin':origin,'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'};
const json=(body:unknown,status=200)=>new Response(JSON.stringify(body),{status,headers:{...cors,'Content-Type':'application/json'}});
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
function numberOf(d:any){const jid=String(d?.key?.remoteJid||'');const alt=String(d?.key?.remoteJidAlt||d?.key?.senderPn||'');return (jid.match(/^(\d{10,15})@(?:s\.whatsapp\.net|c\.us)$/)||(jid.endsWith('@lid')?alt.match(/^(\d{10,15})@(?:s\.whatsapp\.net|c\.us)$/):null))?.[1]||''}
function phoneOf(v:unknown){const n=String(v||'').replace(/\D/g,'');return n.length===10||n.length===11?'55'+n:n}
function canonicalBrazilPhone(n:string):string{
 // WhatsApp pode representar celulares brasileiros com ou sem o nono dígito.
 // Só equiparar números móveis brasileiros que coincidam integralmente.
 return n.replace(/^(55[1-9][0-9])9([6-9][0-9]{7})$/, '$1$2');
}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers:cors});
 if(req.method!=='POST')return json({error:'Método inválido'},405);
 const url=Deno.env.get('SUPABASE_URL')||'',secret=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'',key=Deno.env.get('EVOLUTION_API_KEY')||'',forwardKey=Deno.env.get('MENU_AI_WEBHOOK_KEY')||'';
 if(!url||!secret)return json({error:'Servidor não configurado'},503);
 const admin=createClient(url,secret,{auth:{persistSession:false,autoRefreshToken:false}});
 try{
 const q=new URL(req.url).searchParams, eventToken=q.get('token');
 if(eventToken!==null){
  if(!uuid.test(eventToken)||!forwardKey)return json({error:'Não autorizado'},401);
  const ignore=(reason:string,details:Record<string,unknown>={})=>{console.info('menu-ai-event',JSON.stringify({reason,...details}));return json({ignored:true,reason})};
  const {data:c,error}=await admin.from('menu_ai_connections').select('restaurant_id,instance_name,enabled,test_phone').eq('webhook_token',eventToken).maybeSingle();
  if(error||!c)return json({error:'Não autorizado'},401);
  if(!c.enabled)return ignore('disabled');
  const ev=await req.json();const d=ev?.data;
  if(String(ev?.event||'').toLowerCase().replace(/_/g,'.')!=='messages.upsert')return ignore('event_type');
  if(ev.instance!==c.instance_name)return ignore('instance_mismatch',{instance_present:typeof ev.instance==='string'});
  if(!d||Array.isArray(d)||!d.key)return ignore('payload_shape');
  if(d.key.fromMe!==false)return ignore('not_incoming',{from_me:d.key.fromMe===true});
  const number=numberOf(d);if(!number)return ignore('sender_unresolved',{jid_type:String(d.key.remoteJid||'').split('@')[1]||'none',has_alt:!!d.key.remoteJidAlt,has_sender_pn:!!d.key.senderPn});
  if(c.test_phone&&canonicalBrazilPhone(number)!==canonicalBrazilPhone(c.test_phone))return ignore('test_phone_mismatch',{received_digits:number.length,received_final:number.slice(-4),expected_digits:c.test_phone.length,expected_final:c.test_phone.slice(-4)});
  const id=String(d.key.id||'');if(!id||id.length>200)return ignore('invalid_message_id');
  const {data:shop}=await admin.from('restaurants').select('id,slug,platform_suspended,menu_legacy,menu_until').eq('id',c.restaurant_id).maybeSingle();
  if(!shop||shop.platform_suspended||(!shop.menu_legacy&&!(Date.parse(shop.menu_until)>Date.now())))return ignore('shop_unavailable');
  const {data:claimed,error:claimError}=await admin.rpc('menu_ai_claim',{p_restaurant_id:shop.id,p_message_id:id});
  if(claimError){console.error('menu-ai-claim-error',claimError.code,claimError.message);return ignore('claim_error')}
  if(!claimed)return ignore('duplicate_or_limit');
  const text=String(d.message?.conversation??d.message?.extendedTextMessage?.text??'').trim().slice(0,1500);
  const forwarded={event:'messages.upsert',instance:c.instance_name,menu:{restaurant_id:shop.id,slug:shop.slug},data:{key:{id,fromMe:false,remoteJid:number+'@s.whatsapp.net'},message:{conversation:text}}};
  try{const resp=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json','x-menu-webhook-key':forwardKey},body:JSON.stringify(forwarded),signal:AbortSignal.timeout(15000)});if(!resp.ok){console.error('menu-ai-forward-status',resp.status);throw Error('forward failed')}console.info('menu-ai-event forwarded');return json({accepted:true})}catch{console.error('menu-ai-forward-failed');return json({error:'Não foi possível encaminhar ao n8n'},502)}
 }
 const jwt=(req.headers.get('authorization')||'').replace(/^Bearer\s+/i,'');
 if(!jwt)return json({error:'Faça login'},401);
 const {data:auth,error:authErr}=await admin.auth.getUser(jwt);
 if(authErr||!auth.user)return json({error:'Sessão inválida'},401);
 const body=await req.json();const id=String(body.restaurant_id||'');const action=String(body.action||'status');
 if(!uuid.test(id)||!['status','qr','enable','disable','disconnect'].includes(action))return json({error:'Solicitação inválida'},400);
 const {data:shop,error:se}=await admin.from('restaurants').select('id,owner_id,plan,menu_until,menu_legacy,platform_suspended').eq('id',id).maybeSingle();
 if(se||!shop||shop.owner_id!==auth.user.id)return json({error:'Acesso restrito'},403);
 let {data:c,error:ce}=await admin.from('menu_ai_connections').select('*').eq('restaurant_id',id).maybeSingle();
 if(ce)throw ce;
 if(action==='disable'){if(c){const {error}=await admin.from('menu_ai_connections').update({enabled:false,updated_at:new Date().toISOString()}).eq('restaurant_id',id);if(error)throw error;}return json({enabled:false,message:'Atendimento e avisos desativados.'})}
 if(!c&&action==='status')return json({connected:false,enabled:false,configured:!!key&&!!forwardKey});
 if(!key||!forwardKey)return json({error:'Configure EVOLUTION_API_KEY e MENU_AI_WEBHOOK_KEY nos Secrets do Supabase.'},503);
 if(action!=='disconnect'&&(shop.platform_suspended||(!shop.menu_legacy&&!(Date.parse(shop.menu_until)>Date.now()))))return json({error:'Assinatura indisponível.'},403);
 const evo=async(path:string,method='GET',payload?:unknown)=>{const r=await fetch(evolution+path,{method,headers:{apikey:key,'Content-Type':'application/json'},...(payload===undefined?{}:{body:JSON.stringify(payload)}),signal:AbortSignal.timeout(12000)});return {ok:r.ok,status:r.status,data:await r.json().catch(()=>({}))}};
 if(!c){if(action!=='qr')return json({error:'Conecte primeiro o WhatsApp.'},400);const result=await admin.from('menu_ai_connections').upsert({restaurant_id:id},{onConflict:'restaurant_id',ignoreDuplicates:true});if(result.error)throw result.error;const read=await admin.from('menu_ai_connections').select('*').eq('restaurant_id',id).single();if(read.error)throw read.error;c=read.data}
 const name=encodeURIComponent(c.instance_name);
 if(action==='disconnect'){const result=await admin.from('menu_ai_connections').update({enabled:false,updated_at:new Date().toISOString()}).eq('restaurant_id',id);if(result.error)throw result.error;const out=await evo('/instance/logout/'+name,'DELETE');if(!out.ok)return json({error:'Atendimento desativado, mas não foi possível desconectar o WhatsApp.'},502);return json({enabled:false,connected:false,message:'WhatsApp desconectado.'})}
 let state=await evo('/instance/connectionState/'+name);
 let created:any=null;
 if(!state.ok&&action==='qr'&&state.status===404){created=await evo('/instance/create','POST',{instanceName:c.instance_name,integration:'WHATSAPP-BAILEYS',qrcode:true});if(!created.ok)return json({error:'Não foi possível criar a instância.'},502);state=await evo('/instance/connectionState/'+name)}
 if(!state.ok&&action!=='qr')return json({error:'Não foi possível verificar a conexão.'},502);
 const connected=state.ok&&(state.data?.instance?.state??state.data?.state)==='open';
 if(action==='status'){
  let message=connected?'Sessão aberta na Evolution.':'WhatsApp não conectado.';
  if(connected&&c.enabled&&shop.plan!=='basic'){
   try{
    const response=await fetch(webhook,{method:'POST',headers:{'Content-Type':'application/json','x-menu-webhook-key':forwardKey},body:JSON.stringify({event:'menu.healthcheck'}),signal:AbortSignal.timeout(10000)});
    console.info('menu-ai-healthcheck',response.status);
    message=response.ok?'WhatsApp conectado. Webhook do n8n aceitou o teste ('+response.status+'). Atendimento ativo para mensagens privadas.':'WhatsApp conectado, mas o webhook do n8n retornou HTTP '+response.status+'.';
   }catch{console.error('menu-ai-healthcheck network_error');message='WhatsApp conectado, mas não foi possível alcançar o webhook do n8n.'}
  }
  return json({connected,enabled:c.enabled,test_phone:c.test_phone,configured:true,message});
 }
 if(action==='enable'){
  if(!connected)return json({error:'Conecte o WhatsApp antes de ativar.'},409);
  if(body.production!==true)return json({error:'Atualize o painel para ativar o atendimento para todos.'},400);
  const hook=await evo('/webhook/set/'+name,'POST',{webhook:{enabled:true,url:url+'/functions/v1/menu-ai-whatsapp?token='+c.webhook_token,webhookByEvents:false,webhookBase64:false,events:['MESSAGES_UPSERT']}});
  if(!hook.ok)return json({error:'Não foi possível configurar o webhook.'},502);
  const {error}=await admin.from('menu_ai_connections').update({enabled:true,test_phone:null,updated_at:new Date().toISOString()}).eq('restaurant_id',id);if(error)throw error;
  return json({connected:true,enabled:true,test_phone:null,message:shop.plan==='basic'?'Avisos automáticos de pedidos ativados.':'Atendimento ativado para todos os clientes.'})
 }
 if(connected)return json({connected:true,enabled:c.enabled,test_phone:c.test_phone,message:'Sessão aberta na Evolution.'});
 const response=await evo('/instance/connect/'+name);const p=response.data;const cr=created?.data;
 const raw=p?.qrcode?.base64||p?.base64||cr?.qrcode?.base64||cr?.base64;
 const qr=typeof raw==='string'&&raw.length<1000000?(raw.startsWith('data:image/png;base64,')?raw:/^[A-Za-z0-9+/=]+$/.test(raw)?'data:image/png;base64,'+raw:null):null;
 if(!qr)return json({error:'QR Code ainda indisponível. Tente novamente.'},502);
 return json({connected:false,enabled:false,qrcode:qr,message:'Leia o QR Code no WhatsApp.'})
 }catch{return json({error:'Falha na integração. Confira a configuração e tente novamente.'},500)}
});