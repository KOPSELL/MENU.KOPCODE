import {useEffect,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {Bell,Check} from 'lucide-react'
const available=()=>typeof Notification!=='undefined'&&'serviceWorker'in navigator&&'PushManager'in window&&window.isSecureContext
async function call(db:SupabaseClient,restaurantId:string,action:string,extra:Record<string,unknown>={}){
 const {data,error}=await db.functions.invoke('menu-order-push',{body:{restaurantId,action,...extra}})
 if(error||data?.error)throw Error(data?.error||'Não foi possível conectar ao serviço de notificações. Tente novamente.')
 return data
}
async function subscription(){if(!available())return null;const r=await navigator.serviceWorker.getRegistration('/');return r?.scope===location.origin+'/'?r.pushManager.getSubscription():null}
export async function disableOrderNotifications(db:SupabaseClient,restaurantId:string){
 const sub=await subscription();if(!sub)return
 try{await call(db,restaurantId,'disable',{endpoint:sub.endpoint})}finally{await sub.unsubscribe()}
}
function decodeKey(s:string){const b=atob(s.replace(/-/g,'+').replace(/_/g,'/')+'='.repeat((4-s.length%4)%4));return Uint8Array.from(b,c=>c.charCodeAt(0))}
export function OrderNotifications({db,restaurantId}:{db:SupabaseClient;restaurantId:string}){
 const [enabled,setEnabled]=useState(false),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[permission,setPermission]=useState(()=>available()?Notification.permission:'unsupported')
 useEffect(()=>{let active=true;subscription().then(async sub=>{if(!sub)return;const data=await call(db,restaurantId,'status',{endpoint:sub.endpoint});if(active)setEnabled(!!data.enabled&&Notification.permission==='granted')}).catch(()=>{if(active)setMessage('Não foi possível verificar as notificações. Você pode tentar ativá-las novamente.')});return()=>{active=false}},[db,restaurantId])
 async function enable(){if(!available()||busy)return;setBusy(true);setMessage('');try{
  const p=await Notification.requestPermission();setPermission(p);if(p!=='granted')throw Error('Permita notificações nas configurações do navegador e tente novamente.')
  await navigator.serviceWorker.register('/menu-push-sw.js',{scope:'/'});const registration=await navigator.serviceWorker.ready;
  const {publicKey}=await call(db,restaurantId,'key');let sub=await registration.pushManager.getSubscription();if(!sub)sub=await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodeKey(publicKey)});
  await call(db,restaurantId,'enable',{subscription:sub.toJSON()});setEnabled(true);setMessage('Notificações ativadas neste aparelho. Envie um teste e confira os avisos do Android.')
 }catch(e){setMessage(e instanceof Error?e.message:'Não foi possível ativar.')}finally{setBusy(false)}}
 async function disable(){setBusy(true);setMessage('');try{await disableOrderNotifications(db,restaurantId);setEnabled(false);setMessage('Notificações desativadas neste aparelho.')}catch{setMessage('Não foi possível confirmar a desativação no servidor. Tente novamente.')}finally{setBusy(false)}}
 async function test(){setBusy(true);setMessage('');try{const sub=await subscription();if(!sub)throw Error('Ative as notificações novamente.');await call(db,restaurantId,'test',{endpoint:sub.endpoint});setMessage('Teste enviado. Confira a central de notificações do aparelho.')}catch(e){setMessage(e instanceof Error?e.message:'Não foi possível enviar o teste.')}finally{setBusy(false)}}
 return <div className="receive-guide" style={{margin:'12px 0',display:'grid',gap:8}}>
  <h4><Bell size={18} style={{verticalAlign:'middle'}}/> Notificações de novos pedidos</h4>
  <p>Receba avisos mesmo com o painel fechado. Toque em <b>Imprimir</b> na notificação para abrir a comanda e enviá-la à impressora configurada.</p>
  <p role="status" className="receive-status"><b>{enabled?<><Check size={16} style={{verticalAlign:'middle'}}/> Ativadas neste aparelho</>:permission==='denied'?'Permissão bloqueada nas configurações':permission==='unsupported'?'Navegador sem suporte':'Desativadas neste aparelho'}</b></p>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{enabled?<><button type="button" className="btn outline" disabled={busy} onClick={()=>void disable()}>Desativar notificações</button><button type="button" className="btn primary" disabled={busy} onClick={()=>void test()}>Testar notificação</button></>:<button type="button" className="btn primary" disabled={busy||permission==='unsupported'} onClick={()=>void enable()}><Bell size={16}/> {busy?'Aguarde…':'Ativar notificações'}</button>}</div>
  {message&&<p role="status">{message}</p>}
  <small>No Android, permita notificações do Chrome e não force seu encerramento. Alguns aparelhos ocultam os botões: toque no próprio aviso para abrir o pedido. No iPhone, adicione o site à tela de início antes de ativar. A impressora é acionada por um toque no botão da comanda; a conexão Bluetooth continua necessária.</small>
 </div>
}
