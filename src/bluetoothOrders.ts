// Automatic BLE printing uses the same origin's Web Locks and durable per-order states.
// No backend/device-wide coordination: enable automatic printing on ONE terminal per shop.
import {autoKey,connectedPrinter,directSupported,mobileMode,savedPrinter,sendDirect} from './bluetoothPrinter.ts'

export function autoBluetoothStart(id?:string):string|null{
 if(!id||mobileMode(id)!=='direct'||!directSupported()||!navigator.locks)return null
 try{
  const value=localStorage.getItem(autoKey(id))
  return value&&Number.isFinite(Date.parse(value))?value:null
 }catch{return null}
}
export function setBluetoothAuto(id:string,enabled:boolean){
 if(enabled){
  if(!directSupported()||!navigator.locks||mobileMode(id)!=='direct'||
     !savedPrinter(id)||connectedPrinter(id)?.id!==savedPrinter(id)?.id)
   throw Error('Conecte e teste uma impressora BLE no Chrome do Android antes de ativar.')
  if(!autoBluetoothStart(id))localStorage.setItem(autoKey(id),new Date().toISOString())
 }else localStorage.removeItem(autoKey(id))
 window.dispatchEvent(new Event('kopcode-printer'))
}
export function resetBluetoothAutoStart(id:string){
 if(autoBluetoothStart(id))localStorage.setItem(autoKey(id),new Date().toISOString())
}
type State='sending'|'sent'|null
const jobKey=(shop:string,order:string)=>'menu-print:ble:'+shop+':'+order
const recentKey=(shop:string)=>'menu-print:'+shop
export function bleOrderState(shop:string,order:string):State{
 const stored=localStorage.getItem(jobKey(shop,order))
 if(stored==='sending'||stored==='sent')return stored
 try{
  const recent=JSON.parse(localStorage.getItem(recentKey(shop))||'[]')
  return Array.isArray(recent)&&recent.includes(order)?'sent':null
 }catch{return null}
}
export type BleResult='sent'|'already-sent'|'uncertain'|'cancelled'
export class BleUncertainError extends Error{}
export class BlePermanentError extends Error{}
// The marker is persisted immediately before the first BLE write. A crash or interrupted
// write must never cause a second automatic send. Only an explicit manual retry is allowed.
export async function printBleOrder(shop:string,order:string,ticket:string,automatic:boolean,eligible:()=>boolean=()=>true):Promise<BleResult>{
 if(automatic&&!navigator.locks)throw Error('Este navegador não oferece proteção contra impressão duplicada.')
 const run=async():Promise<BleResult>=>{
  if(!eligible())return 'cancelled'
  const previous=bleOrderState(shop,order)
  if(previous){
   if(automatic)return previous==='sent'?'already-sent':'uncertain'
   if(!window.confirm(previous==='sent'?'Esta comanda já foi enviada. Imprimir uma segunda via?':'O envio anterior pode ter impresso parte ou toda a comanda. Confira o papel. Imprimir novamente?'))return 'cancelled'
  }
  let started=false
  let cancelled=false
  try{
   await sendDirect(shop,ticket,false,()=>{
    if(!eligible()){cancelled=true;throw Error('Impressão cancelada')}
    localStorage.setItem(jobKey(shop,order),'sending')
    started=true
    window.dispatchEvent(new Event('kopcode-printer'))
   })
   localStorage.setItem(jobKey(shop,order),'sent')
   window.dispatchEvent(new Event('kopcode-printer'))
   return 'sent'
  }catch(e){
   if(cancelled)return 'cancelled'
   if(started){window.dispatchEvent(new Event('kopcode-printer'));throw new BleUncertainError('Envio Bluetooth incompleto ou não confirmado. Confira o papel e reimprima manualmente se necessário.')}
   if(e instanceof Error&&e.message.includes('Comanda muito longa'))throw new BlePermanentError(e.message)
   throw e
  }
 }
 return navigator.locks?navigator.locks.request(recentKey(shop),run):run()
}
