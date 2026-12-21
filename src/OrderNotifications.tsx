import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {Bell,Check} from 'lucide-react'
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
  try{const sub=await subscription();if(!sub){if(active)setEnabled(false);return}
   const data=await call(db,restaurantId,'status',{endpoint:sub.endpoint})
   if(active)setEnabled(!!data.enabled&&Notification.permission==='granted')
  }catch{if(active){setEnabled(false);setMessage('Não foi possível verificar as notificações. Você pode tentar ativá-las novamente.')}}
 }
 const visible=()=>{if(document.visibilityState==='visible')void refresh()}
 void refresh();document.addEventListener('visibilitychange',visible)
 return()=>{active=false;document.removeEventListener('visibilitychange',visible)}
 },[db,restaurantId])
 async function enable(){if(!available()||busy)return;setBusy(true);setMessage('');try{
  const p=await Notification.requestPermission();setPermission(p);if(p!=='granted')throw Error('Permita notificações nas configurações do navegador e tente novamente.')
  const registration=await registerWorker();
  const {publicKey}=await call(db,restaurantId,'key');const key=decodeKey(publicKey);let sub=await registration.pushManager.getSubscription();
  if(sub){const old=sub.options.applicationServerKey;const current=old&&new Uint8Array(old);if(!current||current.length!==key.length||current.some((b,i)=>b!==key[i])){await sub.unsubscribe();sub=null}}
  if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:key});
  await call(db,restaurantId,'enable',{subscription:sub.toJSON()});setEnabled(true);setMessage('Notificações ativadas neste aparelho. Use o teste com painel fechado para conferir.')
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível ativar.')}finally{setBusy(false)}}
 async function disable(){setBusy(true);setMessage('');try{await disableOrderNotifications(db,restaurantId);setEnabled(false);setMessage('Notificações desativadas neste aparelho.')}catch{setMessage('Não foi possível confirmar a desativação no servidor. Tente novamente.')}finally{setBusy(false)}}
 async function test(delayed=false){setBusy(true);setMessage('');try{const sub=await subscription();if(!sub)throw Error('Ative as notificações novamente.');await registerWorker();await call(db,restaurantId,delayed?'test_background':'test',{endpoint:sub.endpoint});setMessage(delayed?'Teste agendado para daqui a 20 segundos. Feche o painel normalmente e bloqueie a tela agora.':'Teste aceito pelo serviço push. Confira se o aviso apareceu no aparelho.')}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível enviar o teste.')}finally{setBusy(false)}}
 return <div className="receive-guide" style={{margin:'12px 0',display:'grid',gap:8}}>
  <h4><Bell size={18} style={{verticalAlign:'middle'}}/> Notificações de novos pedidos</h4>
  <p>Receba avisos mesmo com o painel fechado. Toque em <b>Imprimir</b> na notificação para abrir a comanda e enviá-la à impressora configurada.</p>
  <p role="status" className="receive-status"><b>{enabled?<><Check size={16} style={{verticalAlign:'middle'}}/> Ativadas neste aparelho</>:permission==='denied'?'Permissão bloqueada nas configurações':permission==='unsupported'?'Navegador sem suporte':'Desativadas neste aparelho'}</b></p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{enabled?<><button type="button" className="btn outline" disabled={busy} onClick={()=>void disable()}>Desativar notificações</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test()}>Testar agora</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test(true)}>Testar com painel fechado</button></>:<button type="button" className="btn primary" disabled={busy||permission==='unsupported'} onClick={()=>void enable()}><Bell size={16}/> {busy?'Aguarde…':'Ativar notificações'}</button>}</div>
  {message&&<p role="status">{message}</p>}
  <small>No Android, use o Chrome → menu ⋮ → Instalar app (ou Adicionar à tela inicial). Permita notificações do Chrome e do site, inclusive na tela bloqueada. Nas configurações de bateria do Android, permita atividade em segundo plano do navegador. Não use Forçar parada. No iPhone, abra pelo Safari, adicione à tela de início e ative por lá. Se não aparecer, confirme as permissões e o modo Não Perturbe. Alguns aparelhos ocultam os botões: toque no aviso para abrir a comanda. A impressão continua dependendo da conexão Bluetooth/RAW e de um toque no botão da comanda.</small>
 </div>
}
