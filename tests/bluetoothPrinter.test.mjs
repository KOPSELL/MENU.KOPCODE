import assert from 'node:assert/strict'
import {test} from 'node:test'
import {escPosBytes,rawBtIntent,selectPrinter,sendDirect,setMobileMode,mobileMode,savedPrinter,disconnectPrinter,connectedPrinter} from '../src/bluetoothPrinter.ts'

const values=new Map()
globalThis.localStorage={
 getItem:key=>values.get(key)??null,
 setItem:(key,value)=>values.set(key,String(value)),
 removeItem:key=>values.delete(key)
}
const win=new EventTarget()
win.isSecureContext=true
globalThis.window=win
let chosen,requestOptions
const bluetooth={
 requestDevice:async options=>{requestOptions=options;return chosen},
 getDevices:async()=>[chosen]
}
Object.defineProperty(globalThis,'navigator',{configurable:true,value:{userAgent:'Android Chrome',bluetooth}})

function printer(id='device-1',fail=false,profile='18f0'){
 const dev=new EventTarget()
 dev.id=id;dev.name='Mobile Printer'
 const writes=[]
 const characteristic={
  properties:{write:true,writeWithoutResponse:false},
  async writeValueWithResponse(bytes){
   if(fail&&writes.length)throw Error('lost')
   writes.push(Buffer.from(bytes))
  }
 }
 const gatt={
  connected:false,
  async connect(){this.connected=true;return this},
  disconnect(){this.connected=false;dev.dispatchEvent(new Event('gattserverdisconnected'))},
  async getPrimaryService(uuid){
   if(!uuid.startsWith('0000'+profile))throw Error('not available')
   return {async getCharacteristic(uuid){assert.match(uuid,/2af1|ffe1/);return characteristic}}
  }
 }
 dev.gatt=gatt
 return {dev,writes}
}
test('ESC/POS: wraps 58 mm, strips control bytes, initializes and feeds without cutting',()=>{
 const bytes=escPosBytes('Ação\r\n'+('1234567890'.repeat(4))+'\n\x1d\x56\x00')
 assert.deepEqual([...bytes.slice(0,2)],[27,64])
 const body=Buffer.from(bytes.slice(2)).toString()
 assert.match(body,/Acao\n/)
 assert.ok(body.split('\n').every(line=>line.length<=32))
 assert.equal(body.includes('\x1d'),false)
 assert.ok(body.endsWith('\n\n\n\n'))
 const intent=rawBtIntent('Teste')
 assert.equal(Buffer.from(intent.split(',')[1].split('#')[0],'base64').toString(),'\x1b@Teste\n\n\n\n')
})
test('connect, test, activate, chunk writes and reconnect only to saved device',async()=>{
 const {dev,writes}=printer()
 chosen=dev
 const info=await selectPrinter('shop-1')
 assert.equal(info.id,dev.id)
 assert.equal(requestOptions.acceptAllDevices,true)
 assert.ok(requestOptions.optionalServices.some(x=>x.includes('18f0')))
 assert.equal(mobileMode('shop-1'),'off')
 await sendDirect('shop-1','teste',true)
 setMobileMode('shop-1','direct')
 assert.equal(mobileMode('shop-1'),'direct')
 assert.equal(mobileMode('shop-2'),'off')
 assert.equal(savedPrinter('shop-1').id,dev.id)
 writes.length=0
 await sendDirect('shop-1','1234567890'.repeat(7))
 assert.ok(writes.length>1&&writes.every(w=>w.length<=20))
 assert.deepEqual(Buffer.concat(writes),Buffer.from(escPosBytes('1234567890'.repeat(7))))
 disconnectPrinter('shop-1')
 assert.equal(connectedPrinter('shop-1'),null)
 await sendDirect('shop-1','reconectado')
 assert.equal(connectedPrinter('shop-1')?.id,dev.id)
 chosen=printer('different').dev
 await assert.rejects(selectPrinter('shop-1',true),/já foi testada/)
 setMobileMode('shop-1','off')
 assert.equal(mobileMode('shop-1'),'off')
})
test('write interruption fails visibly; does not retry or mark as printed',async()=>{
 const {dev,writes}=printer('fail',true,'ffe0')
 chosen=dev
 await selectPrinter('shop-fail')
 await assert.rejects(sendDirect('shop-fail','1234567890'.repeat(7),true),/interrompido/)
 assert.equal(writes.length,1)
 assert.equal(connectedPrinter('shop-fail'),null)
})
test('missing BLE profile, legacy RawBT settings and isolation',async()=>{
 chosen=printer('unsupported',false,'ffff').dev
 await assert.rejects(selectPrinter('shop-unknown'),/RawBT/)
 assert.equal(connectedPrinter('shop-unknown'),null)
 localStorage.setItem('menu-kopcode:rawbt:legacy','1')
 assert.equal(mobileMode('legacy'),'rawbt')
 setMobileMode('legacy','off')
 assert.equal(mobileMode('legacy'),'off')
 assert.equal(localStorage.getItem('menu-kopcode:rawbt:legacy'),null)
})

const {autoBluetoothStart,setBluetoothAuto,printBleOrder,bleOrderState,BleUncertainError}=await import('../src/bluetoothOrders.ts')
const lockTail=new Map()
navigator.locks={request(key,callback){
 const job=(lockTail.get(key)||Promise.resolve()).then(callback)
 lockTail.set(key,job.catch(()=>{}))
 return job
}}
let confirmations=0
window.confirm=()=>{confirmations++;return false}

test('automatic opt-in, same order concurrent events and explicit manual reprint',async()=>{
 const {dev,writes}=printer('auto-device')
 chosen=dev
 await selectPrinter('auto-shop')
 setMobileMode('auto-shop','direct')
 assert.equal(autoBluetoothStart('auto-shop'),null)
 setBluetoothAuto('auto-shop',true)
 assert.ok(autoBluetoothStart('auto-shop'))
 const answers=await Promise.all([printBleOrder('auto-shop','order-a','Comanda',true),printBleOrder('auto-shop','order-a','Comanda',true)])
 assert.deepEqual(answers,['sent','already-sent'])
 assert.equal(writes.length,1)
 assert.equal(confirmations,0)
 assert.equal(bleOrderState('auto-shop','order-a'),'sent')
 assert.equal(await printBleOrder('auto-shop','order-a','Comanda',false),'cancelled')
 assert.equal(confirmations,1)
 window.confirm=()=>true
 assert.equal(await printBleOrder('auto-shop','order-a','Comanda',false),'sent')
 assert.equal(writes.length,2)
 setBluetoothAuto('auto-shop',false)
 assert.equal(autoBluetoothStart('auto-shop'),null)
 assert.equal(mobileMode('auto-shop'),'direct')
})
test('failure before first write can safely retry after connection restored',async()=>{
 const {dev,writes}=printer('reconnect-device')
 chosen=dev
 await selectPrinter('reconnect-shop');setMobileMode('reconnect-shop','direct')
 setBluetoothAuto('reconnect-shop',true)
 disconnectPrinter('reconnect-shop');chosen=printer('wrong-device').dev
 await assert.rejects(printBleOrder('reconnect-shop','order-b','Comanda',true),/Permissão/)
 assert.equal(bleOrderState('reconnect-shop','order-b'),null)
 chosen=dev
 assert.equal(await printBleOrder('reconnect-shop','order-b','Comanda',true),'sent')
 assert.equal(writes.length,1)
})
test('partial transmission stays uncertain, never automatically replays; pause before first write sends nothing',async()=>{
 const {dev,writes}=printer('partial-device',true)
 chosen=dev
 await selectPrinter('partial-shop');setMobileMode('partial-shop','direct')
 setBluetoothAuto('partial-shop',true)
 let eligibleCalls=0
 assert.equal(await printBleOrder('partial-shop','cancelled','Comanda',true,()=>++eligibleCalls===1),'cancelled')
 assert.equal(bleOrderState('partial-shop','cancelled'),null)
 assert.equal(writes.length,0)
 await assert.rejects(printBleOrder('partial-shop','order-c','Long order '.repeat(10),true),BleUncertainError)
 assert.equal(writes.length,1)
 assert.equal(bleOrderState('partial-shop','order-c'),'sending')
 assert.equal(await printBleOrder('partial-shop','order-c','Long order '.repeat(10),true),'uncertain')
 assert.equal(writes.length,1)
 setMobileMode('partial-shop','rawbt')
 assert.equal(autoBluetoothStart('partial-shop'),null)
})
