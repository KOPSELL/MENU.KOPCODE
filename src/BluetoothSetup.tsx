import {useState,useSyncExternalStore} from 'react'
import {Bluetooth,Printer} from 'lucide-react'

const storeUrl='https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter'
const android=()=>/Android/i.test(navigator.userAgent)
const key=(id:string)=>'menu-kopcode:rawbt:'+id
export function mobilePrinting(id?:string){
 try{return !!id&&android()&&localStorage.getItem(key(id))==='1'}catch{return false}
}
function subscribe(listener:()=>void){
 window.addEventListener('kopcode-printer',listener)
 window.addEventListener('storage',listener)
 return ()=>{window.removeEventListener('kopcode-printer',listener);window.removeEventListener('storage',listener)}
}
export function useMobilePrinting(id?:string){
 return useSyncExternalStore(subscribe,()=>mobilePrinting(id))
}

// 384 dots, 12 dots per character in ESC/POS font A. Strip embedded controls before adding ESC @.
export function rawBtIntent(ticket:string){
 const clean=ticket.normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n]/g,' ')
 const lines:string[]=[]
 for(let line of clean.split('\n')){
  while(line.length>32){
   const space=line.lastIndexOf(' ',32)
   const cut=space>8?space:32
   lines.push(line.slice(0,cut).trimEnd())
   line=line.slice(cut).trimStart()
  }
  lines.push(line.trimEnd())
 }
 const payload=btoa('\x1b@'+lines.join('\n')+'\n\n\n\n')
 if(payload.length>60000)throw Error('Comanda muito longa. Desative o Bluetooth no painel e use a impressão do navegador.')
 return 'intent:base64,'+payload+'#Intent;scheme=rawbt;package=ru.a402d.rawbtprinter;S.browser_fallback_url='+encodeURIComponent(storeUrl)+';end'
}
export function sendRawBt(ticket:string){
 if(!android())throw Error('Use o Chrome em um celular Android.')
 const uri=rawBtIntent(ticket)
 window.location.assign(uri)
}
export function BluetoothSetup({id}:{id:string}){
 const enabled=useMobilePrinting(id)
 const [notice,say]=useState('')
 const supported=android()
 function toggle(){
  try{
   if(enabled)localStorage.removeItem(key(id))
   else localStorage.setItem(key(id),'1')
   window.dispatchEvent(new Event('kopcode-printer'))
   say(enabled?'A impressão voltou a usar o navegador.':'Os botões de impressão dos pedidos agora abrem o RawBT neste celular.')
  }catch{say('Permita o armazenamento do site para salvar esta preferência.')}
 }
 function test(){
  try{
   sendRawBt(['MENU KOPCODE','TESTE DE IMPRESSAO - 58 mm','--------------------------------','12345678901234567890123456789012','1x Produto de teste','  + 1x Adicional','TOTAL: R$ 0,00','SEM VALOR COMERCIAL'].join('\n'))
   say('Confira se saiu o papel com a linha de 32 números. Se a loja de apps abriu, instale o RawBT e repita o teste.')
  }catch(e){say(e instanceof Error?e.message:'Não foi possível abrir o RawBT.')}
 }
 return <details className="receive-details" style={{marginTop:14}} open={enabled||undefined}>
  <summary style={{cursor:'pointer',paddingBlock:12}}><Bluetooth size={18} style={{verticalAlign:'middle'}}/> Impressora Bluetooth pelo celular <small> · Android · 58 mm{enabled?' · Ativada':''}</small></summary>
  <div style={{display:'grid',gap:12,padding:'4px 0 12px',fontSize:14,lineHeight:1.55}}>
   <div>Envie a comanda com um toque no ícone de impressora do pedido. O envio pelo RawBT é manual e funciona com qualquer modalidade acima.</div>
   <ol style={{margin:0,paddingLeft:22}}>
    <li>Ligue a impressora e pareie pelo Bluetooth do Android.</li>
    <li><a style={{textDecoration:'underline',fontWeight:700}} href={storeUrl} target="_blank" rel="noopener noreferrer">Instale o RawBT no Google Play</a>. No aplicativo, escolha a impressora Bluetooth e configure o papel de 58 mm.</li>
    <li>Volte ao painel no Chrome, imprima o teste e ative a opção se o papel sair corretamente.</li>
   </ol>
   {supported?<div style={{display:'flex',flexWrap:'wrap',gap:8}}>
    <button type="button" onClick={test} className="btn outline small"><Printer size={16}/> Imprimir teste</button>
    <button type="button" className="btn primary small" aria-pressed={enabled} onClick={toggle}>{enabled?'Desativar neste celular':'Ativar neste celular'}</button>
   </div>:<b>Abra esta seção no Chrome do Android para testar e ativar.</b>}
   <small>A escolha vale para esta loja neste navegador. Ao imprimir, os dados da comanda serão enviados ao RawBT. Se o computador já imprime automaticamente, use este botão apenas para uma segunda via.</small>
   {notice&&<div role="status">{notice}</div>}
  </div>
 </details>
}
