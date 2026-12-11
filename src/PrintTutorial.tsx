import {useEffect,useState} from 'react'
import {ArrowLeft,ArrowRight,Check,ChevronDown,Download,Monitor,Printer,ShieldCheck,Usb} from 'lucide-react'

const steps=[
 {title:'Instale a impressora no Windows',short:'Instalar impressora',time:'2 a 5 min',icon:Printer,items:[
  'Ligue a impressora, coloque o papel e conecte pelo cabo USB ou à mesma rede Wi-Fi / cabo de rede do computador.',
  'No Windows 11, abra Configurações > Bluetooth e dispositivos > Impressoras e scanners. No Windows 10, abra Configurações > Dispositivos > Impressoras e scanners.',
  'Clique em Adicionar dispositivo (ou Adicionar uma impressora ou scanner). Se não aparecer, instale o driver do modelo pelo site oficial do fabricante.',
  'Abra a impressora instalada, entre em Preferências de impressão e selecione a bobina correta (58 mm, 80 mm ou a largura do seu modelo). Imprima uma página de teste do Windows.'
 ],tip:'O conector v2 lista somente impressoras físicas com uma porta válida. PDF, XPS e impressoras que pedem um arquivo são bloqueadas.'},
 {title:'Baixe e abra o conector',short:'Baixar conector',time:'1 min',icon:Download,items:[
  'Clique no botão de download abaixo. O arquivo se chama MenuKopcodePrinterV2.exe.',
  'Salve em uma pasta permanente deste computador, por exemplo Documentos > Menu Kopcode. Assim o caminho não muda quando reiniciar o Windows.',
  'Abra o arquivo baixado do site oficial do Menu Kopcode. O programa é próprio e ainda não tem assinatura digital; se uma proteção do Windows bloquear a execução, procure o suporte antes de prosseguir.'
 ],tip:'Se ainda usa a versão antiga do conector, feche-a antes de abrir a v2. O código salvo é mantido. O conector deve rodar no mesmo computador Windows em que o painel será aberto. Abra o painel no Chrome ou Edge.'},
 {title:'Escolha a impressora e copie o código',short:'Vincular impressora',time:'1 min',icon:Usb,items:[
  'No Conector de impressão, escolha na lista o nome exato da impressora física que passou no teste do Windows.',
  'Clique em Iniciar / salvar. Aguarde o status “Conectado”.',
  'Clique em Copiar código. O código é exclusivo deste computador.',
  'Se quiser que o conector abra ao ligar o computador, marque Iniciar automaticamente com o Windows.'
 ],tip:'Se não encontrar a impressora na lista, feche o conector, instale o driver e abra-o de novo.'},
 {title:'Conecte o painel',short:'Parear no painel',time:'1 min',icon:ShieldCheck,items:[
  'Volte ao Menu Kopcode no mesmo computador. Abra Pedidos e localize Impressão automática.',
  'Cole o código no campo Código de pareamento e clique em Conectar impressora.',
  'Se o Chrome ou Edge solicitar acesso à rede local para menu.kopcode.com.br, permita esse acesso para comunicar com o conector neste computador.',
  'Confira que o status no painel está Conectada. A configuração permanece salva no navegador.'
 ],tip:'Se aparecer código incorreto, copie de novo no conector. Se aparecer aguardando conector, confirme que o programa está aberto e iniciado.'},
 {title:'Faça o teste e comece a receber pedidos',short:'Testar impressão',time:'30 s',icon:Check,items:[
  'Clique em Enviar teste de impressão. A impressora deve imprimir uma comanda fictícia com um produto de exemplo.',
  'Confira se o texto saiu legível, sem cortar as laterais. Caso necessário, ajuste o papel nas preferências do driver.',
  'Deixe o conector e o painel Pedidos abertos durante o atendimento. Pode minimizar o conector; não feche o programa.',
  'Quando entrar um novo pedido, ele será encaminhado diretamente ao spooler do Windows, sem confirmação individual. O papel impresso é a confirmação física do teste.'
 ],tip:'Configure apenas um computador por loja para impressão automática. Para comandas recebidas antes da configuração, use o botão de impressão manual.'}
]
const problems=[
 ['A impressora não está na lista','Verifique energia e cabo/rede, instale o driver oficial, imprima uma página de teste do Windows e reabra o conector.'],
 ['O painel ficou “Não conectada” ou “Aguardando conector”','Inicie o programa, copie o código correto e conecte novamente. No Chrome/Edge procure a permissão de rede local nas configurações do site Menu Kopcode. Se estiver usando outro computador, faça a configuração nele.'],
 ['O painel diz que enviou, mas não saiu papel','Confira papel, tampa, luz de erro e a fila da impressora em Impressoras e scanners. Verifique se selecionou uma impressora física e se ela está online. Não reenvie repetidamente antes de conferir a fila.'],
 ['A impressão corta ou fica em branco','Confira a largura e orientação do papel nas preferências do driver (bobina 58/80 mm conforme o equipamento). Em impressoras térmicas, confira o lado térmico do papel.'],
 ['Reiniciei o computador','Abra o conector (se não estiver na inicialização) e o painel. Se a configuração estiver salva, o sistema tenta reconectar. Mantenha o computador ligado e conectado à internet.'],
 ['Saiu uma segunda comanda do mesmo pedido','Mantenha a impressão automática ativa em apenas um equipamento. Confira a fila e se a equipe também clicou em impressão manual.']
]
function Illustration({step,connected}:{step:number;connected:boolean}){
 return <div className="printer-visual" aria-hidden="true">
 <span className="printer-example-label">ILUSTRAÇÃO DA ETAPA</span>
 {step===0?<div className="printer-window"><div className="printer-window-title"><Monitor size={16}/> Configurações do Windows</div><div className="printer-window-body"><small>Bluetooth e dispositivos</small><b>Impressoras e scanners</b><div className="printer-visual-row"><Printer size={25}/><div><b>Impressora térmica</b><small>Exemplo · pronta</small></div><span className="printer-vtag">Online</span></div><div className="printer-focus">+ Adicionar dispositivo</div><div className="printer-visual-row"><span>Preferências de impressão</span><b>80 mm</b></div><div className="printer-focus">Imprimir página de teste</div></div></div>
 :step===1?<div className="printer-window"><div className="printer-window-title"><Download size={16}/> Downloads</div><div className="printer-window-body"><div className="printer-visual-row"><div className="printer-file-icon"><Printer size={26}/></div><div><b>MenuKopcodePrinterV2.exe</b><small>Aplicativo do conector</small></div></div><div className="printer-focus">Abrir arquivo</div><small>Download somente pelo site do Menu Kopcode</small></div></div>
 :step===2?<div className="printer-window"><div className="printer-window-title"><Printer size={16}/> Menu Kopcode | Conector de impressão</div><div className="printer-window-body"><b>Impressão automática do Menu Kopcode</b><small>1. Escolha a impressora instalada no Windows.</small><div className="printer-focus printer-visual-row"><Printer size={17}/> Impressora térmica (exemplo) <ChevronDown size={14}/></div><small>2. Inicie o conector. Copie o código e cole no painel Pedidos.</small><div className="printer-token-dummy">••••••••••••••••••••••••••••••••</div><div className="printer-visual-row printer-visual-actions"><span className="printer-focus">Iniciar / salvar</span><span className="printer-focus">Copiar código</span><span>Parar</span></div><small>☑ Iniciar automaticamente com o Windows</small><span className="printer-vtag">Conectado: impressora térmica</span></div></div>
 :step===3?<div className="printer-window"><div className="printer-window-title"><ShieldCheck size={16}/> Menu Kopcode • Pedidos</div><div className="printer-window-body"><b>Impressão automática</b><small>Código de pareamento</small><div className="printer-token-dummy">••••••••••••••••••••••••••••••••</div><div className="printer-focus">Conectar impressora</div><div className="printer-permission"><b>Permitir acesso à rede local?</b><small>menu.kopcode.com.br</small><span className="printer-focus">Permitir</span></div><span className="printer-vtag">Conectada</span></div></div>
 :<div className="printer-final-visual"><div className="printer-window"><div className="printer-window-title"><Printer size={16}/> Impressão automática</div><div className="printer-window-body"><span className="printer-vtag">{connected?'Conectada':'Exemplo · Conectada'}</span><div className="printer-focus">Enviar teste de impressão</div><small>Comanda enviada à impressora.</small></div></div><div className="printer-paper"><b>COMANDA DE TESTE</b><div className="printer-dash"/><small>Teste de impressão</small><span>1x Produto de exemplo</span><div className="printer-dash"/><b>Total: R$ 10,00</b><small>Conector funcionando!</small></div></div>}
 </div>
}
export function PrintTutorial({connected,onPair,onTest}:{connected:boolean;onPair:()=>void;onTest:()=>void}){
 const [open,expand]=useState(false),[step,select]=useState(0),[confirmed,setConfirmed]=useState(false)
 const current=steps[step],Icon=current.icon
 useEffect(()=>{if(!connected)setConfirmed(false)},[connected])
 return <div className="printer-tutorial">
 <div className="printer-tutorial-header"><div className="printer-tutorial-icon"><Printer size={24}/></div><div><b>Primeira configuração da impressora</b><p>Passo a passo guiado para Windows. Faça uma vez por computador.</p></div><button type="button" className="btn outline" onClick={()=>expand(v=>!v)} aria-expanded={open}>{open?'Fechar tutorial':'Abrir tutorial'} <ChevronDown size={16} style={{transform:open?'rotate(180deg)':'none'}}/></button></div>
 {open&&<div className="printer-tutorial-body">
 <nav className="printer-step-nav" aria-label="Etapas da configuração">{steps.map((s,i)=><button type="button" key={s.title} className={step===i?'current':''} aria-label={(i+1)+". "+s.short} aria-current={step===i?'step':undefined} onClick={()=>select(i)}><span>{i+1}</span><small>{s.short}</small></button>)}</nav>
 <div className="printer-step-content" key={step}><div className="printer-instructions"><div className="printer-step-meta"><Icon size={18}/> ETAPA {step+1} DE 5 · {current.time}</div><h3>{current.title}</h3><ol>{current.items.map(item=><li key={item}>{item}</li>)}</ol><p className="printer-tip"><b>Dica importante</b> {current.tip}</p>
 {step===0&&<a href="https://support.microsoft.com/pt-br/windows/hardware/printer/download-and-install-the-latest-printer-drivers" target="_blank" rel="noopener noreferrer">Ajuda oficial do Windows sobre drivers ↗</a>}
 {step===1&&<a href="/impressora/MenuKopcodePrinterV2.exe" download className="btn primary"><Download size={17}/> Baixar conector para Windows</a>}
 {step===3&&<button type="button" className="btn primary" onClick={onPair}>Ir para o pareamento <ArrowRight size={16}/></button>}
 {step===4&&<><button type="button" className="btn primary" disabled={!connected} onClick={onTest}><Printer size={17}/> Enviar teste de impressão</button>{!connected&&<p>Conecte a impressora na etapa anterior para liberar o teste.</p>}<label className="printer-check"><input type="checkbox" disabled={!connected} checked={confirmed} onChange={e=>setConfirmed(e.target.checked)}/> A comanda de teste saiu corretamente no papel.</label>{confirmed&&<div className="printer-vtag"><Check size={16}/> Tudo pronto para atender</div>}</>}
 </div><Illustration step={step} connected={connected}/></div>
 <div className="printer-next"><button type="button" className="btn outline" disabled={step===0} onClick={()=>select(n=>n-1)}><ArrowLeft size={16}/> Anterior</button><span>{step+1} / 5</span><button type="button" className="btn primary" onClick={()=>step===4?expand(false):select(n=>n+1)}>{step===4?'Fechar tutorial':'Próxima etapa'} {step<4&&<ArrowRight size={16}/>}</button></div>
 </div>}
 <details className="printer-troubleshoot"><summary>Precisa de ajuda? Problemas comuns</summary>{problems.map(([question,answer])=><details key={question}><summary>{question}</summary><p>{answer}</p></details>)}</details>
 </div>
}
