import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {Bell,Check} from 'lucide-react'
const oneApp='60a6b2ba-47ca-4b23-9467-14a339493a08'
const deviceKey='menu.onesignal.device'
let sdkPromise:Promise<any>|undefined
function oneSDK(){
 if(!sdkPromise)sdkPromise=new Promise<any>((resolve,reject)=>{
  const w=window as any
  const timer=setTimeout(()=>reject(Error('OneSignal indisponível. Recarregue a página.')),20000)
  w.OneSignalDeferred=w.OneSignalDeferred||[]
  w.OneSignalDeferred.push(async(os:any)=>{
   try{
    await os.init({appId:oneApp,serviceWorkerPath:'OneSignalSDKWorker.js',serviceWorkerParam:{scope:'/'},notifyButton:{enable:false},promptOptions:{slidedown:{prompts:[{type:'push',autoPrompt:false}]}}})
    resolve(os)
   }catch(e){reject(e)}finally{clearTimeout(timer)}
  })
  const script=document.createElement('script')
  script.src='https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.page.js'
  script.onerror=()=>reject(Error('Não foi possível carregar o OneSignal.'))
  document.head.appendChild(script)
 })
 return sdkPromise
}
const oneEndpoint=()=>localStorage.getItem(deviceKey)
const available=()=>typeof Notification!=='undefined'&&'serviceWorker'in navigator&&'PushManager'in window&&window.isSecureContext
async function call(db:SupabaseClient,restaurantId:string,action:string,extra:Record<string,unknown>={}){
 const {data,error}=await db.functions.invoke('menu-order-push',{body:{restaurantId,action,...extra}})
 if(error||data?.error)throw Error(data?.error||'Não foi possível conectar ao serviço de notificações. Tente novamente.')
 return data
}
let syncing:Promise<void>|undefined
export async function syncOrderPush(db:SupabaseClient,restaurantId:string,activate=false){
 if(!available())return
 if(syncing){await syncing;if(!activate)return}
 syncing=(async()=>{
  const previous=oneEndpoint()
  if(!activate){
   if(!previous||Notification.permission!=='granted')return
   if(!(await call(db,restaurantId,'status',{endpoint:previous})).enabled)return
  }
  const {data}=await db.auth.getSession()
  const uid=data.session?.user.id
  if(!uid|| (await call(db,restaurantId,'provider')).appId!==oneApp)throw Error('Confira a sessão e a configuração do OneSignal.')
  const old=await subscription()
  if(old){
   if(!activate)return
   await call(db,restaurantId,'disable',{endpoint:old.endpoint})
   await old.unsubscribe()
  }
  const os=await oneSDK()
  await os.login(uid)
  await os.User.addTag('restaurant_id',restaurantId)
  const device=os.User.PushSubscription
  if(!device.optedIn)await device.optIn()
  for(let i=0;i<60&&(!device.id||!device.optedIn||os.User.externalId!==uid);i++)await new Promise(r=>setTimeout(r,200))
  const reg=await navigator.serviceWorker.getRegistration('/')
  if(!device.id||!device.optedIn||os.User.externalId!==uid||!reg?.active?.scriptURL.includes('/OneSignalSDKWorker.js')||!await reg.pushManager.getSubscription())throw Error('OneSignal pendente. Reabra o painel e tente novamente.')
  if(!activate&&previous!==oneEndpoint())return
  await call(db,restaurantId,'one_enable',{id:device.id,appId:oneApp})
  const endpoint='onesignal:'+device.id
  localStorage.setItem(deviceKey,endpoint)
  if(previous&&previous!==endpoint)await call(db,restaurantId,'disable',{endpoint:previous})
 })()
 try{await syncing}finally{syncing=undefined}
}
const workerUrl=()=>new URL('/menu-push-sw.js',location.origin).href
const ownWorker=(r:ServiceWorkerRegistration)=>r.scope===location.origin+'/'&&[r.active,r.waiting,r.installing].some(w=>w?.scriptURL===workerUrl())
async function subscription(){if(!available())return null;const r=await navigator.serviceWorker.getRegistration('/');return r&&ownWorker(r)?r.pushManager.getSubscription():null}
export async function disableOrderNotifications(db:SupabaseClient,restaurantId:string){
 await syncing?.catch(()=>{})
 const endpoint=oneEndpoint()
 if(endpoint){
  try{await call(db,restaurantId,'disable',{endpoint})}
  finally{localStorage.removeItem(deviceKey);const os=await oneSDK();await os.User.PushSubscription.optOut();await os.logout()}
 }
 const sub=await subscription();if(!sub)return
 try{await call(db,restaurantId,'disable',{endpoint:sub.endpoint})}finally{await sub.unsubscribe()}
}
export function OrderNotifications({db,restaurantId}:{db:SupabaseClient;restaurantId:string}){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[permission,setPermission]=useState(()=>available()?Notification.permission:'unsupported')
 useEffect(()=>{let active=true
 async function refresh(){
  if(!available())return
  setPermission(Notification.permission)
  try{const endpoint=oneEndpoint()||(await subscription())?.endpoint;if(!endpoint){if(active)setEnabled(false);return}
   const data=await call(db,restaurantId,'status',{endpoint})
   let live=!!data.enabled&&Notification.permission==='granted'
   if(live&&endpoint.startsWith('onesignal:')){
    const reg=await navigator.serviceWorker.getRegistration('/')
    live=!!(reg?.active?.scriptURL.includes('/OneSignalSDKWorker.js')&&await reg.pushManager.getSubscription())
    if(active&&!live)setMessage('Inscrição ausente no navegador. Ative o OneSignal novamente.')
   }
   if(active)setEnabled(live)
  }catch{if(active){setEnabled(false);setMessage('Não foi possível verificar as notificações. Você pode tentar ativá-las novamente.')}}
 }
 const visible=()=>{if(document.visibilityState==='visible')void refresh()}
 void refresh();document.addEventListener('visibilitychange',visible)
 return()=>{active=false;document.removeEventListener('visibilitychange',visible)}
 },[db,restaurantId])
 async function enable(){if(!available()||busy)return;setBusy(true);setMessage('');try{
  const p=await Notification.requestPermission();setPermission(p);if(p!=='granted')throw Error('Permita notificações nas configurações do navegador e tente novamente.')
  await syncOrderPush(db,restaurantId,true)
  setEnabled(true);setMessage('OneSignal ativado. Teste com o painel fechado.')
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível ativar.')}finally{setBusy(false)}}
 async function disable(){setBusy(true);setMessage('');try{await disableOrderNotifications(db,restaurantId);setEnabled(false);setMessage('Notificações desativadas neste aparelho.')}catch{setMessage('Não foi possível confirmar a desativação no servidor. Tente novamente.')}finally{setBusy(false)}}
 async function test(delayed=false){setBusy(true);setMessage('');try{const endpoint=oneEndpoint()||(await subscription())?.endpoint;if(!endpoint)throw Error('Ative as notificações novamente.');await call(db,restaurantId,delayed?'test_background':'test',{endpoint});setMessage(delayed?'Teste agendado para daqui a 20 segundos. Feche a aba sem sair da conta e bloqueie a tela agora.':'Teste aceito pelo serviço push. Confira se o aviso apareceu no aparelho.')}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível enviar o teste.')}finally{setBusy(false)}}
 return <div className="receive-guide" style={{margin:'12px 0',display:'grid',gap:8}}>
  <h4><Bell size={18} style={{verticalAlign:'middle'}}/> Notificações de novos pedidos</h4>
  <p>Receba avisos mesmo com o painel fechado. Toque no aviso para abrir a comanda. No iPhone, toque em <b>Bluetooth Print</b> e escolha o app para imprimir. Configure e teste antes na área de impressão.</p>
  <p role="status" className="receive-status"><b>{enabled?<><Check size={16} style={{verticalAlign:'middle'}}/> Ativadas neste aparelho · {oneEndpoint()?"OneSignal":"Direto pelo navegador"}</>:permission==='denied'?'Permissão bloqueada nas configurações':permission==='unsupported'?'Navegador sem suporte':'Desativadas neste aparelho'}</b></p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{enabled?<><button type="button" className="btn outline" disabled={busy} onClick={()=>void disable()}>Desativar notificações</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test()}>Testar agora</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test(true)}>Testar com painel fechado</button></>:<button type="button" className="btn primary" disabled={busy||permission==='unsupported'} onClick={()=>void enable()}><Bell size={16}/> {busy?'Aguarde…':'Ativar notificações'}</button>}</div>
  {enabled&&!oneEndpoint()&&<button type="button" className="btn primary" disabled={busy} onClick={()=>void enable()}>Usar OneSignal</button>}
  {message&&<p role="status">{message}</p>}
  <small>No Android, use o Chrome → menu ⋮ → Instalar app (ou Adicionar à tela inicial). Permita notificações do Chrome e do site, inclusive na tela bloqueada. Nas configurações de bateria do Android, permita atividade em segundo plano do navegador. Não use Forçar parada. No iPhone, abra pelo Safari, adicione à tela de início e ative por lá. Se não aparecer, confirme as permissões e o modo Não Perturbe. Alguns aparelhos ocultam os botões: toque no aviso para abrir a comanda. A impressão continua dependendo da conexão Bluetooth/RAW e de um toque no botão da comanda.</small>
 </div>
}
