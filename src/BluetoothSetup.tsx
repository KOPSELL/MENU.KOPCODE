import {useState,useSyncExternalStore} from 'react'
import {Bluetooth,Printer,Smartphone,CheckCircle2} from 'lucide-react'
import {connectedPrinter,connectionState,directSupported,disconnectPrinter,isAndroid,isAppleMobile,mobileMode,RAWBT_STORE,savedPrinter,selectPrinter,sendDirect,sendRawBt,setMobileMode,subscribePrinter} from './bluetoothPrinter'
import {autoBluetoothStart,setBluetoothAuto} from './bluetoothOrders'
export {sendMobileTicket,disconnectPrinter,isAppleMobile} from './bluetoothPrinter'

export function mobilePrinting(id?:string){return mobileMode(id)!=='off'}
export function useMobilePrinting(id?:string){return useSyncExternalStore(subscribePrinter,()=>mobilePrinting(id))}

const sample=['MENU KOPCODE','TESTE DE IMPRESSAO - 58 mm','--------------------------------','12345678901234567890123456789012','1x Produto de teste','  + 1x Adicional','TOTAL: R$ 0,00','SEM VALOR COMERCIAL'].join('\n')

export function appleFormat(id?:string){return localStorage.getItem('menu.apple.print.'+id)||'image'}
export async function shareTicket(text:string,format:string){
 if(!navigator.share)throw Error('Compartilhamento indisponível. Use Copiar comanda.')
 try{
  if(format==='text'){await navigator.share({text});return true}
  const lines=text.replace(/\r/g,'').split('\n').flatMap(line=>line.match(/.{1,32}/gu)||[''])
  if(lines.length>360)throw Error('Comanda longa. Selecione Texto em Configurar impressão.')
  const canvas=document.createElement('canvas')
  canvas.width=576;canvas.height=48+lines.length*34
  const ctx=canvas.getContext('2d')
  if(!ctx)throw Error('Não foi possível criar a imagem.')
  ctx.fillStyle='white';ctx.fillRect(0,0,canvas.width,canvas.height)
  ctx.fillStyle='black';ctx.font='bold 26px monospace'
  lines.forEach((line,i)=>ctx.fillText(line,16,40+i*34,544))
  const encoded=canvas.toDataURL('image/png').split(',')[1]
  if(!encoded)throw Error('Use o formato Texto.')
  const files=[new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],'comanda.png',{type:'image/png'})]
  if(!navigator.canShare?.({files}))throw Error('Escolha Texto em Configurar impressão.')
  await navigator.share({files});return true
 }catch(e){if(!(e instanceof Error&&e.name==='AbortError'))throw e;return false}
}
function ApplePrinter({id,guideOnly=false}:{id:string;guideOnly?:boolean}){
 const [format,setFormat]=useState(()=>appleFormat(id))
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [sent,setSent]=useState(false)
 const key='menu.apple.tested.'+id
 const [verified,setVerified]=useState(()=>localStorage.getItem(key)||'')
 const installed=!guideOnly&&!!(navigator as Navigator & {standalone?:boolean}).standalone||!guideOnly&&window.matchMedia('(display-mode: standalone)').matches
 return <section className="receive-guide" style={{display:'grid',gap:12,minWidth:0}}>
  <h4><Bluetooth size={18}/> Bluetooth Print · iPhone</h4>
  <div style={{padding:14,border:'1px solid var(--line)',borderRadius:16}}>
   <b>1 · Conecte pelo Bluetooth Print</b>
   <p>Ligue a impressora, coloque papel e ative o Bluetooth do iPhone. Abra o Bluetooth Print e permita o acesso ao Bluetooth.</p>
   <p>Na lista de impressoras do app, procure o modelo, toque nele e imprima uma página de teste. Volte aqui quando sair no papel.</p>
   <details><summary>Minha impressora não aparece</summary><p>Desconecte outros celulares. Confira em Ajustes → Privacidade e Segurança → Bluetooth se o app tem permissão. Verifique se a impressora e o aplicativo são compatíveis com iOS. O pareamento é feito no aplicativo.</p></details>
  </div>
  <b>2 · Teste a comanda</b>
  {guideOnly?<p>No iPhone, abra o MenuKopcode → Configurar impressão. Escolha Imagem 58 mm ou Texto e toque em <b>Testar Bluetooth Print</b>. Escolha o aplicativo e confirme se a comanda saiu no papel.</p>:<>
  <div style={{display:'flex',gap:8,flexWrap:'wrap'}}>{[['image','Imagem 58 mm'],['text','Texto'],['system','AirPrint']].map(([value,label])=><button type="button" disabled={busy} key={value} aria-pressed={value===format} className={'btn '+(format===value?'primary':'outline')} onClick={()=>{localStorage.setItem('menu.apple.print.'+id,value);setFormat(value);setError('');setSent(false)}}>{label}</button>)}</div>
  {format==='system'?<p>Para impressoras AirPrint, abra um pedido e toque em Imprimir comanda. Selecione a impressora na janela do iPhone.</p>:<>
   <p>Toque abaixo, escolha Bluetooth Print e confirme no app. Se ele não aparecer em Mais, alterne entre Imagem e Texto. Também é possível copiar a comanda no pedido.</p>
   <button className="btn primary" type="button" disabled={busy} onClick={async()=>{setError('');setSent(false);setBusy(true);try{setSent(await shareTicket(sample,format))}catch{setError('Não foi possível compartilhar. Teste o outro formato ou copie o texto do pedido.')}finally{setBusy(false)}}}><Printer size={17}/> Testar Bluetooth Print</button>
   {sent&&<button className="btn outline" type="button" onClick={()=>{localStorage.setItem(key,format);setVerified(format);setSent(false)}}>Sim, a comanda saiu no papel</button>}
   {verified===format&&<small role="status">Teste confirmado por você neste iPhone. A conexão é controlada pelo Bluetooth Print.</small>}
  </>}
  {error&&<p role="alert">{error}</p>}
  </>}
  <b>3 · Receba pedidos com a tela bloqueada</b>
  {!installed&&<p>No iOS 16.4 ou mais recente, abra o painel no Safari. Toque em Compartilhar (ou … → Compartilhar) → Adicionar à Tela de Início. Abra pelo novo ícone e entre na sua conta. Selecione o formato de impressão ali também.</p>}
  <p>Em Notificações, ative os avisos, permita o acesso e faça o teste com a tela bloqueada.</p>
  <p><b>Novo pedido</b> → toque no aviso → {format==='system'?'Imprimir comanda → selecione a impressora.':'Bluetooth Print → escolha o app e confirme. O aviso sozinho não imprime.'}</p>
 </section>
}
export function BluetoothSetup({id,channel,paused,onPause,onCancelQueue,status}:{id:string;channel:string;paused:boolean;onPause:()=>void;onCancelQueue:()=>void;status:string}){
 const auto=useSyncExternalStore(subscribePrinter,()=>!!autoBluetoothStart(id))
 const allowed=channel==='print'||channel==='legacy'
 const enabled=useSyncExternalStore(subscribePrinter,()=>mobileMode(id))
 const connected=useSyncExternalStore(subscribePrinter,()=>connectionState(id))
 const [choice,choose]=useState<'direct'|'rawbt'>(()=>enabled==='rawbt'?'rawbt':'direct')
 const [notice,say]=useState('')
 const [busy,setBusy]=useState(false)
 const [tested,setTested]=useState(false)
 const supported=isAndroid(),ble=directSupported(),apple=isAppleMobile()
 const saved=savedPrinter(id)
 async function connect(){
  setBusy(true);setTested(false);say('')
  try{
   const result=await selectPrinter(id,enabled==='direct')
   say(result.name+' conectada. Envie o teste para verificar o papel.')
  }catch(e){say(e instanceof Error?e.message:'Não foi possível conectar. Ligue o Bluetooth, aproxime a impressora ou use o RawBT.')}
  finally{setBusy(false)}
 }
 async function test(){
  setBusy(true);setTested(false);say('')
  try{
   if(choice==='direct')await sendDirect(id,sample,true)
   else sendRawBt(sample)
   setTested(true)
   say(choice==='direct'?'Dados do teste enviados. Confira se o papel saiu completo antes de ativar.':'Teste encaminhado ao RawBT. Se abriu o Google Play, instale o app e repita. Confirme apenas se o papel saiu.')
  }catch(e){say(e instanceof Error?e.message:'Não foi possível enviar o teste.')}
  finally{setBusy(false)}
 }
 function activate(){
  try{setMobileMode(id,choice);say('Impressão pelo celular ativada para esta loja. Use o ícone de impressora de cada pedido.');setTested(false)}
  catch(e){say(e instanceof Error?e.message:'Não foi possível salvar a configuração.')}
 }
 function toggleAuto(){
  try{
   if(!auto&&!window.confirm('Use apenas um aparelho para impressão automática nesta loja. Desative a impressão automática nos outros aparelhos antes de continuar. Ativar somente para novos pedidos?'))return
   setBluetoothAuto(id,!auto)
   say(auto?'Impressão automática desativada. A impressão manual continua ativa.':'Impressão automática ativada. Mantenha este painel aberto e a impressora ligada.')
  }catch(e){say(e instanceof Error?e.message:'Não foi possível salvar a modalidade.')}
 }
 function disable(){
  try{setMobileMode(id,'off');setTested(false);say('Impressão pelo celular desativada. Os pedidos continuam disponíveis no painel.')}
  catch{say('Não foi possível desativar. Verifique as permissões de armazenamento do navegador.')}
 }
 if(apple)return <ApplePrinter key={id} id={id}/>
 return <><details className="receive-details" style={{marginTop:14}}><summary style={{cursor:"pointer",paddingBlock:14}}><Smartphone size={18} style={{verticalAlign:"middle"}}/> iPhone · Bluetooth Print <small> · Ver tutorial</small></summary><ApplePrinter key={id} id={id} guideOnly/></details>
 <details className="receive-details" style={{marginTop:14}} open={enabled!=='off'||undefined}>
  <summary style={{cursor:'pointer',paddingBlock:12}}><Bluetooth size={18} style={{verticalAlign:'middle'}}/> Android · Impressora Bluetooth <small> · 58 mm {enabled!=='off'?' · Ativada':''}</small></summary>
  <div style={{display:'grid',gap:12,padding:'4px 0 12px',fontSize:14,lineHeight:1.55}}>
   <div className="receive-status"><b>{enabled==='direct'?(connected?'Conectada · '+connected:'Ativada · '+(saved?.name||'Impressora')+' · Reconectar'):enabled==='rawbt'?'Ativada via RawBT':'Não configurada'}</b><p style={{margin:'4px 0 0'}}>Mini impressora térmica portátil de 58 mm. Configure uma vez neste celular e imprima os pedidos pelo painel.</p></div>
   {supported?<><div className="receive-options" style={{gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,200px),1fr))'}}>
    <button type="button" disabled={busy} aria-pressed={choice==='direct'} className={'receive-option '+(choice==='direct'?'active':'')} onClick={()=>{choose('direct');setTested(false);say('')}}><Bluetooth size={22}/><b>Bluetooth direto</b><small>Sem instalar app. Requer impressora BLE ESC/POS e Chrome no Android.</small></button>
    <button type="button" disabled={busy} aria-pressed={choice==='rawbt'} className={'receive-option '+(choice==='rawbt'?'active':'')} onClick={()=>{choose('rawbt');setTested(false);say('')}}><Smartphone size={22}/><b>Bluetooth via RawBT</b><small>Alternativa para impressoras Bluetooth clássico e outros modelos compatíveis.</small></button>
   </div>
   {choice==='direct'?<>
    <ol style={{margin:0,paddingLeft:22}}><li>Ligue a impressora, coloque o papel térmico e ative o Bluetooth do celular.</li><li>Toque em buscar e selecione somente a sua impressora (pode aparecer como Mobile Printer, POS ou Printer).</li><li>Envie o teste. Se sair legível e completo, confirme a ativação.</li></ol>
    {!ble?<p className="receive-status">Bluetooth direto indisponível neste navegador. Abra o Chrome no Android ou escolha RawBT.</p>:<div style={{display:'flex',flexWrap:'wrap',gap:8}}>
     <button type="button" className="btn primary" disabled={busy} onClick={()=>void connect()}><Bluetooth size={18}/> {busy?'Aguarde…':enabled==='direct'?'Reconectar impressora':'Buscar impressora Bluetooth'}</button>
     <button type="button" className="btn outline" disabled={busy||!connected} onClick={()=>void test()}><Printer size={17}/> Imprimir teste</button>
     {connected&&<button type="button" className="btn outline" disabled={busy} onClick={()=>{if(auto){say('Pause ou desative a impressão automática antes de desconectar.');return}disconnectPrinter(id);setTested(false);say('Desconectada.')}}>Desconectar</button>}
    </div>}
    <small>Se a impressora não aparecer ou o teste falhar, feche outros apps de impressão e tente novamente. Bluetooth clássico não aparece no seletor BLE; nesse caso use o RawBT.</small>
   </>:<>
    <ol style={{margin:0,paddingLeft:22}}><li>Ligue a impressora e pareie pelo Bluetooth do Android.</li><li><a style={{textDecoration:'underline',fontWeight:700}} href={RAWBT_STORE} target="_blank" rel="noopener noreferrer">Instale o RawBT no Google Play</a>. Selecione sua impressora Bluetooth no aplicativo e escolha papel de 58 mm.</li><li>Volte ao painel e envie um teste. Ative somente depois de conferir o papel.</li></ol>
    <button type="button" disabled={busy} onClick={()=>void test()} className="btn outline"><Printer size={17}/> Imprimir teste via RawBT</button>
   </>}
   {tested&&<button type="button" className="btn primary" disabled={busy||(choice==='direct'&&!connected)} onClick={activate}><CheckCircle2 size={17}/> O teste saiu corretamente — ativar</button>}
   {enabled!=='off'&&<button type="button" className="btn outline" disabled={busy} onClick={disable}>Desativar impressão neste celular</button>}
   {enabled==='direct'&&<div className="receive-guide" style={{margin:0}}>
    <h4>Impressão automática de novos pedidos</h4>
    <p className="receive-status" role="status"><b>{auto?(allowed?(paused?'Pausada':connected?'Ativada · '+connected:'Ativada · aguardando reconexão'):'Suspensa pela modalidade de recebimento'):'Desativada — manual'}</b>{auto&&allowed&&!paused&&status==='Revisar comanda'?' · confira o último envio':''}</p>
    {!allowed&&<p>Selecione “Impressão em tempo real” acima para receber comandas automáticas.</p>}
    <button type="button" className={'btn '+(auto?'outline':'primary')} disabled={busy||(!auto&&(!allowed||!connected||!navigator.locks))} onClick={toggleAuto}>{auto?'Voltar à impressão manual':'Ativar impressão automática'}</button>
    {auto&&<div style={{display:'flex',flexWrap:'wrap',gap:8,marginTop:8}}><button type="button" className="btn outline" onClick={onPause}>{paused?'Retomar impressão':'Pausar impressão'}</button><button type="button" className="btn outline" onClick={onCancelQueue}>Cancelar pendentes</button></div>}
    <p>Mantenha o painel aberto, o celular desbloqueado e a internet e o Bluetooth ligados. Se desconectar, pedidos sem envio iniciado ficam pendentes; se parte da comanda puder ter saído, confira o papel e reimprima manualmente. Use somente um dispositivo automático por loja.</p>
    {!navigator.locks&&<small>Proteção entre abas indisponível neste navegador. Use o Chrome atualizado.</small>}
   </div>}
   {enabled==='rawbt'&&<small>RawBT funciona com um toque por pedido. O Chrome não permite iniciar o aplicativo automaticamente de forma confiável sem uma ação do usuário.</small>}
   <small>Impressão manual sempre disponível no ícone do pedido. A preferência fica salva neste navegador. O painel não consegue confirmar se o papel realmente saiu.</small></>:<p>Abra esta seção no Chrome de um celular Android para configurar a impressora portátil. No computador, utilize a configuração de impressora de rede/USB já disponível abaixo.</p>}
   {notice&&<div className="receive-status" role="status">{notice}</div>}
  </div>
 </details></>
}
