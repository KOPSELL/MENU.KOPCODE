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
    await os.init({appId:oneApp,serviceWorkerPath:'push/onesignal/OneSignalSDKWorker.js',serviceWorkerParam:{scope:'/push/onesignal/'},notifyButton:{enable:false},promptOptions:{slidedown:{prompts:[]}}})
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
const workerUrl=()=>new URL('/menu-push-sw.js',location.origin).href
const ownWorker=(r:ServiceWorkerRegistration)=>r.scope===location.origin+'/'&&[r.active,r.waiting,r.installing].some(w=>w?.scriptURL===workerUrl())
async function subscription(){if(!available())return null;const r=await navigator.serviceWorker.getRegistration('/');return r&&ownWorker(r)?r.pushManager.getSubscription():null}
async function registerWorker(){
 const r=await navigator.serviceWorker.register('/menu-push-sw.js',{scope:'/',updateViaCache:'none'})
 await r.update().catch(()=>{})
 // navigator.serviceWorker.ready can resolve to an old worker or wait indefinitely.
 const end=Date.now()+15000
 while(r.active?.scriptURL!==workerUrl()||r.active.state!=='activated'){
  if(Date.now()>end)throw Error('Não foi possível iniciar o serviço em segundo plano. Atualize a página e tente novamente.')
  await new Promise(resolve=>setTimeout(resolve,100))
 }
 return r
}
export async function disableOrderNotifications(db:SupabaseClient,restaurantId:string){
 const endpoint=oneEndpoint()
 if(endpoint){
  try{await call(db,restaurantId,'disable',{endpoint})}
  finally{await (await oneSDK()).User.PushSubscription.optOut();localStorage.removeItem(deviceKey)}
 }
 const sub=await subscription();if(!sub)return
 try{await call(db,restaurantId,'disable',{endpoint:sub.endpoint})}finally{await sub.unsubscribe()}
}
function decodeKey(s:string){const b=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))}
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
    const reg=await navigator.serviceWorker.getRegistration('/push/onesignal/')
    live=!!(reg?.scope===location.origin+'/push/onesignal/'&&reg.active&&await reg.pushManager.getSubscription())
    if(active&&!live)setMessage('Inscrição ausente no navegador. Use o recebimento direto abaixo.')
   }
   if(active)setEnabled(live)
  }catch{if(active){setEnabled(false);setMessage('Não foi possível verificar as notificações. Você pode tentar ativá-las novamente.')}}
 }
 const visible=()=>{if(document.visibilityState==='visible')void refresh()}
 void refresh();document.addEventListener('visibilitychange',visible)
 return()=>{active=false;document.removeEventListener('visibilitychange',visible)}
 },[db,restaurantId])
 async function enable(direct=false){if(!available()||busy)return;setBusy(true);setMessage('');try{
  const p=await Notification.requestPermission();setPermission(p);if(p!=='granted')throw Error('Permita notificações nas configurações do navegador e tente novamente.')
  const provider=direct?{}:await call(db,restaurantId,'provider')
  if(provider.appId===oneApp){
   const os=await oneSDK()
   const device=os.User.PushSubscription
   await device.optIn()
   for(let i=0;i<60&&(!device.id||!device.optedIn);i++)await new Promise(r=>setTimeout(r,200))
   if(!device.id||!device.optedIn)throw Error('Assinatura OneSignal pendente. Tente novamente.')
   const old=await subscription()
   if(old){await call(db,restaurantId,'disable',{endpoint:old.endpoint});await old.unsubscribe()}
   await call(db,restaurantId,'one_enable',{id:device.id,appId:oneApp})
   localStorage.setItem(deviceKey,'onesignal:'+device.id)
   setEnabled(true);setMessage('OneSignal ativado. Teste com o painel fechado.');return
  }
  const registration=await registerWorker();
  const {publicKey}=await call(db,restaurantId,'key');const key=decodeKey(publicKey);let sub=await registration.pushManager.getSubscription();
  if(sub){const old=sub.options.applicationServerKey;const current=old&&new Uint8Array(old);if(!current||current.length!==key.length||current.some((b,i)=>b!==key[i])){await sub.unsubscribe();sub=null}}
  if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  await call(db,restaurantId,'enable',{subscription:sub.toJSON()})
  const previous=oneEndpoint()
  if(previous){
   try{await call(db,restaurantId,'disable',{endpoint:previous})}
   catch{
    await call(db,restaurantId,'disable',{endpoint:sub.endpoint}).catch(()=>{})
    await sub.unsubscribe()
    throw Error('Não foi possível trocar o recebimento. Tente novamente.')
   }
   localStorage.removeItem(deviceKey)
  }
  setEnabled(true);setMessage('Recebimento direto ativado. Toque em Testar com painel fechado e bloqueie a tela por 20 segundos.')
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível ativar.')}finally{setBusy(false)}}
 async function disable(){setBusy(true);setMessage('');try{await disableOrderNotifications(db,restaurantId);setEnabled(false);setMessage('Notificações desativadas neste aparelho.')}catch{setMessage('Não foi possível confirmar a desativação no servidor. Tente novamente.')}finally{setBusy(false)}}
 async function test(delayed=false){setBusy(true);setMessage('');try{const endpoint=oneEndpoint()||(await subscription())?.endpoint;if(!endpoint)throw Error('Ative as notificações novamente.');if(!oneEndpoint())await registerWorker();await call(db,restaurantId,delayed?'test_background':'test',{endpoint});setMessage(delayed?'Teste agendado para daqui a 20 segundos. Feche a aba sem sair da conta e bloqueie a tela agora.':'Teste aceito pelo serviço push. Confira se o aviso apareceu no aparelho.')}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível enviar o teste.')}finally{setBusy(false)}}
 return <div className="receive-guide" style={{margin:'12px 0',display:'grid',gap:8}}>
  <h4><Bell size={18} style={{verticalAlign:'middle'}}/> Notificações de novos pedidos</h4>
  <p>Receba avisos mesmo com o painel fechado. Toque em <b>Imprimir</b> na notificação para abrir a comanda e enviá-la à impressora configurada.</p>
  <p role="status" className="receive-status"><b>{enabled?<><Check size={16} style={{verticalAlign:'middle'}}/> Ativadas neste aparelho · {oneEndpoint()?"OneSignal":"Direto pelo navegador"}</>:permission==='denied'?'Permissão bloqueada nas configurações':permission==='unsupported'?'Navegador sem suporte':'Desativadas neste aparelho'}</b></p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{enabled?<><button type="button" className="btn outline" disabled={busy} onClick={()=>void disable()}>Desativar notificações</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test()}>Testar agora</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test(true)}>Testar com painel fechado</button></>:<button type="button" className="btn primary" disabled={busy||permission==='unsupported'} onClick={()=>void enable()}><Bell size={16}/> {busy?'Aguarde…':'Ativar notificações'}</button>}</div>
  {available()&&permission!=='denied'&&(!enabled||oneEndpoint())&&<div style={{display:'grid',gap:8}}>
   <b>O aviso só chega com o painel aberto?</b>
   <p>Troque o OneSignal pelo recebimento direto neste aparelho. Feche a aba sem tocar em Sair da conta.</p>
   <button type="button" className="btn outline" disabled={busy} onClick={()=>void enable(true)}>Receber direto pelo navegador</button>
  </div>}
  {message&&<p role="status">{message}</p>}
  <small>No Android, use o Chrome → menu ⋮ → Instalar app (ou Adicionar à tela inicial). Permita notificações do Chrome e do site, inclusive na tela bloqueada. Nas configurações de bateria do Android, permita atividade em segundo plano do navegador. Não use Forçar parada. No iPhone, abra pelo Safari, adicione à tela de início e ative por lá. Se não aparecer, confirme as permissões e o modo Não Perturbe. Alguns aparelhos ocultam os botões: toque no aviso para abrir a comanda. A impressão continua dependendo da conexão Bluetooth/RAW e de um toque no botão da comanda.</small>
 </div>
}
