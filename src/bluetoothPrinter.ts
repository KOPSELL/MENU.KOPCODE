// Local-to-browser ESC/POS transport. Web Bluetooth speaks BLE GATT, not Classic SPP.
type Characteristic = {
 properties: {write: boolean; writeWithoutResponse: boolean}
 writeValueWithResponse?: (value: Uint8Array<ArrayBuffer>) => Promise<void>
 writeValueWithoutResponse?: (value: Uint8Array<ArrayBuffer>) => Promise<void>
 writeValue?: (value: Uint8Array<ArrayBuffer>) => Promise<void>
}
type Service = {getCharacteristic: (uuid: string) => Promise<Characteristic>}
type Gatt = {
 connected: boolean
 connect: () => Promise<Gatt>
 disconnect: () => void
 getPrimaryService: (uuid: string) => Promise<Service>
}
type Device = EventTarget & {id: string; name?: string; gatt?: Gatt}
type BluetoothApi = {
 requestDevice: (options: {acceptAllDevices: boolean; optionalServices: string[]}) => Promise<Device>
 getDevices?: () => Promise<Device[]>
}
export type MobileMode = 'direct' | 'rawbt' | 'off'
type PrinterInfo = {id: string; name: string}
type Session = {device: Device; characteristic: Characteristic}
const uuid = (short: string) => '0000'+short+'-0000-1000-8000-00805f9b34fb'
// Known serial-like BLE profiles used on ESC/POS printers. Never write to an arbitrary characteristic.
const profiles = [
 [uuid('18f0'), uuid('2af1')],
 [uuid('ffe0'), uuid('ffe1')],
 [uuid('ff00'), uuid('ff02')],
 ['e7810a71-73ae-499d-8c15-faa9aef0c3f2', 'bef8d6c9-9c21-4c9e-b632-bd58c1009f9f'],
]
const sessions = new Map<string, Session>()
const busy = new Set<string>()
const key = (id: string) => 'menu-kopcode:mobile-printer:'+id
const legacyKey = (id: string) => 'menu-kopcode:rawbt:'+id
const infoKey = (id: string) => 'menu-kopcode:ble-printer:'+id
export const autoKey = (id: string) => 'menu-kopcode:ble-auto:'+id
export const RAWBT_STORE = 'https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter'
export const isAndroid = () => /Android/i.test(navigator.userAgent)
export const isAppleMobile = () => /iPhone|iPad|iPod/i.test(navigator.userAgent) || (navigator.platform==='MacIntel' && navigator.maxTouchPoints>1)
const api = () => (navigator as Navigator & {bluetooth?: BluetoothApi}).bluetooth
export const directSupported = () => isAndroid() && window.isSecureContext && !!api()?.requestDevice
function changed(){window.dispatchEvent(new Event('kopcode-printer'))}
export function subscribePrinter(listener: () => void){
 window.addEventListener('kopcode-printer',listener)
 window.addEventListener('storage',listener)
 return () => {window.removeEventListener('kopcode-printer',listener);window.removeEventListener('storage',listener)}
}
export function mobileMode(id?: string): MobileMode {
 if (!id || !isAndroid()) return 'off'
 try {
  const mode = localStorage.getItem(key(id))
  if (mode==='direct' || mode==='rawbt' || mode==='off') return mode
  return localStorage.getItem(legacyKey(id))==='1'?'rawbt':'off'
 } catch {return 'off'}
}
export function savedPrinter(id: string): PrinterInfo | null {
 try {
  const info = JSON.parse(localStorage.getItem(infoKey(id)) || 'null')
  return info && typeof info.id==='string' && typeof info.name==='string'?info:null
 } catch {return null}
}
export function connectedPrinter(id: string): PrinterInfo | null {
 const device=sessions.get(id)?.device
 return device?.gatt?.connected?{id:device.id,name:device.name||'Impressora Bluetooth'}:null
}
export function connectionState(id: string): string {
 return connectedPrinter(id)?.name || ''
}
export function disconnectPrinter(id: string){
 const session = sessions.get(id)
 sessions.delete(id)
 session?.device.gatt?.disconnect()
 changed()
}
export function setMobileMode(id: string, mode: MobileMode){
 if(mode==='direct'){
  const info=connectedPrinter(id)
  if(!info)throw Error('Conecte a impressora primeiro.')
  localStorage.setItem(infoKey(id),JSON.stringify(info))
 }
 localStorage.setItem(key(id),mode)
 localStorage.removeItem(legacyKey(id))
 if(mode!=='direct'){localStorage.removeItem(autoKey(id));disconnectPrinter(id)}
 changed()
}
async function attach(id: string, device: Device): Promise<PrinterInfo> {
 const previous=sessions.get(id)
 if(previous?.device!==device)disconnectPrinter(id)
 try {
  if(!device.gatt)throw Error('Este dispositivo não oferece uma conexão BLE compatível.')
  const gatt=device.gatt.connected?device.gatt:await device.gatt.connect()
  for(const [serviceUuid,charUuid] of profiles){
   let characteristic: Characteristic
   try {characteristic=await (await gatt.getPrimaryService(serviceUuid)).getCharacteristic(charUuid)}
   catch {continue}
   if(!(characteristic.properties.write && (characteristic.writeValueWithResponse||characteristic.writeValue)) &&
      !(characteristic.properties.writeWithoutResponse && (characteristic.writeValueWithoutResponse||characteristic.writeValue)))continue
   sessions.set(id,{device,characteristic})
   device.addEventListener('gattserverdisconnected',()=>{
    if(sessions.get(id)?.device===device){sessions.delete(id);changed()}
   },{once:true})
   changed()
   return {id:device.id,name:device.name||'Impressora Bluetooth'}
  }
  throw Error('A impressora não apresentou um canal BLE ESC/POS reconhecido. Use o RawBT no Android.')
 } catch (e) {
  device.gatt?.disconnect()
  sessions.delete(id);changed()
  throw e
 }
}
export async function selectPrinter(id: string, sameDevice=false): Promise<PrinterInfo>{
 const bluetooth=api()
 if(!directSupported()||!bluetooth)throw Error('Abra o painel no Chrome do Android. Bluetooth direto requer uma impressora BLE.')
 const saved=sameDevice?savedPrinter(id):null
 const device=await bluetooth.requestDevice({acceptAllDevices:true,optionalServices:profiles.map(p=>p[0])})
 if(saved&&device.id!==saved.id)throw Error('Selecione a impressora que já foi testada ou desative a configuração para trocar.')
 return attach(id,device)
}
async function restorePrinter(id: string){
 const saved=savedPrinter(id)
 if(!saved)throw Error('Configure e teste a impressora na Central de pedidos.')
 const bluetooth=api()
 if(!directSupported()||!bluetooth?.getDevices)throw Error('Abra a configuração Bluetooth e toque em Reconectar.')
 const device=(await bluetooth.getDevices()).find(d=>d.id===saved.id)
 if(!device)throw Error('Permissão Bluetooth não encontrada. Abra a configuração e toque em Reconectar.')
 await attach(id,device)
}
// 58 mm, 384 dots / 32 columns. Do not include incoming printer control characters or cutter commands.
export function escPosBytes(ticket: string): Uint8Array<ArrayBuffer> {
 const clean=ticket.replace(/\r\n?/g,'\n').normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n]/g,' ')
 const lines: string[]=[]
 for(let line of clean.split('\n')){
  while(line.length>32){
   const space=line.lastIndexOf(' ',32)
   const cut=space>8?space:32
   lines.push(line.slice(0,cut).trimEnd())
   line=line.slice(cut).trimStart()
  }
  lines.push(line.trimEnd())
 }
 return new TextEncoder().encode('\x1b@'+lines.join('\n')+'\n\n\n\n')
}
export function rawBtIntent(ticket: string){
 const bytes=escPosBytes(ticket)
 if(bytes.length>45000)throw Error('Comanda muito longa. Use a impressão do navegador.')
 let binary=''
 for(const byte of bytes)binary+=String.fromCharCode(byte)
 return 'intent:base64,'+btoa(binary)+'#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;S.browser_fallback_url='+encodeURIComponent(RAWBT_STORE)+';end'
}
export function sendRawBt(ticket: string){
 if(!isAndroid())throw Error('Use o Chrome em um celular Android.')
 window.location.assign(rawBtIntent(ticket))
}
export async function sendDirect(id: string, ticket: string, test=false, beforeWrite?:()=>void){
 if(busy.has(id))throw Error('Já existe uma comanda sendo enviada. Aguarde.')
 busy.add(id)
 try{
  if(!directSupported())throw Error('Bluetooth direto indisponível neste navegador.')
  if(!test){
   const saved=savedPrinter(id)
   if(!saved || mobileMode(id)!=='direct')throw Error('Ative a impressão direta na Central de pedidos.')
   if(connectedPrinter(id)?.id!==saved.id)await restorePrinter(id)
  }
  const session=sessions.get(id)
  if(!session?.device.gatt?.connected)throw Error('Impressora desconectada. Ligue-a e reconecte na Central de pedidos.')
  const bytes=escPosBytes(ticket)
  if(bytes.length>16000)throw Error('Comanda muito longa para BLE. Use o RawBT ou a impressão do navegador.')
  const c=session.characteristic
  // Prefer acknowledged writes. 20 bytes fits the default BLE ATT MTU.
  const write=c.properties.write&&c.writeValueWithResponse?c.writeValueWithResponse.bind(c):
   c.properties.writeWithoutResponse&&c.writeValueWithoutResponse?c.writeValueWithoutResponse.bind(c):
   c.writeValue?.bind(c)
  if(!write)throw Error('A impressora não aceita envio de dados neste canal.')
  beforeWrite?.()
  try{
   for(let offset=0;offset<bytes.length;offset+=20){
    if(sessions.get(id)!==session||!session.device.gatt?.connected)throw Error('Desconectada')
    await write(bytes.slice(offset,offset+20))
    await new Promise(resolve=>setTimeout(resolve,20))
   }
  }catch{
   disconnectPrinter(id)
   throw Error('O envio Bluetooth foi interrompido. Confira se a comanda saiu inteira antes de reconectar e tentar novamente.')
  }
 }finally{busy.delete(id)}
}
export async function sendMobileTicket(id: string, ticket: string){
 const mode=mobileMode(id)
 if(mode==='direct')await sendDirect(id,ticket)
 else if(mode==='rawbt')sendRawBt(ticket)
 else throw Error('Configure a impressora na Central de pedidos.')
}
