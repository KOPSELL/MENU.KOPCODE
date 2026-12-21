import {useEffect,useRef,useState} from 'react'
import {createPortal} from 'react-dom'
import {QrCode,Share2,Download,X} from 'lucide-react'
import {QRCodeCanvas} from 'qrcode.react'

async function makeFile(qr:HTMLCanvasElement,name:string,url:string){
 const {PDFDocument}=await import('pdf-lib')
 const paper=document.createElement('canvas')
 paper.width=1480;paper.height=2100
 const c=paper.getContext('2d')!
 c.fillStyle='#fff';c.fillRect(0,0,1480,2100)
 const ink='#153c34'
 c.textAlign='center';c.textBaseline='middle'
 function line(label:string,y:number,size:number,color=ink,bold=true){
  c.fillStyle=color;c.font=(bold?'bold ':'')+size+'px Arial, sans-serif'
  c.fillText(label,740,y,1330)
 }
 c.fillStyle=ink;c.fillRect(0,0,1480,364)
 line(name,130,94,'#ffffff')
 line('CARDÁPIO DIGITAL',265,46,'#b8ebcc')
 line('Aponte a câmera do celular',493,74)
 c.imageSmoothingEnabled=false
 c.drawImage(qr,140,575,1200,1200)
 line('Toque no link para abrir o cardápio',1830,57)
 line(new URL(url).host,1980,42,'#486a61',false)
 const pdf=await PDFDocument.create()
 pdf.setTitle('Cardápio • '+name)
 const image=await pdf.embedPng(paper.toDataURL('image/png'))
 const page=pdf.addPage([420,596])
 page.drawImage(image,{x:0,y:0,width:420,height:596})
 const bytes=await pdf.save()
 return new File([new Uint8Array(bytes).buffer],'cardapio-'+encodeURIComponent(new URL(url).pathname.split('/').pop()||'menu').slice(0,90)+'.pdf',{type:'application/pdf'})
}
export function MenuQR({name,url,light=false}:{name:string;url:string;light?:boolean}){
 const dialog=useRef<HTMLDialogElement>(null),qr=useRef<HTMLCanvasElement>(null)
 const [open,setOpen]=useState(false),[file,setFile]=useState<File|null>(null),[msg,setMsg]=useState('')
 useEffect(()=>{
  if(!open)return
  let active=true
  setFile(null);setMsg('')
  makeFile(qr.current!,name,url).then(f=>{if(active)setFile(f)}).catch(()=>{if(active)setMsg('Falha ao criar o PDF. Feche e tente novamente.')})
  return ()=>{active=false}
 },[open,url,name])
 function download(){
  if(!file)return
  const href=URL.createObjectURL(file),a=document.createElement('a')
  a.href=href;a.download=file.name;document.body.append(a);a.click();a.remove()
  setTimeout(()=>URL.revokeObjectURL(href),60000)
 }
 function fallback(){download();setMsg('Anexe o PDF baixado como documento na conversa do WhatsApp.')}
 async function share(){
  if(!file)return
  setMsg('')
  try{
   if(!navigator.share||!navigator.canShare?.({files:[file]}))return fallback()
   await navigator.share({files:[file]})
  }catch(e){if(!(e instanceof Error&&e.name==='AbortError'))fallback()}
 }
 return <>
  <button type="button" className={light?'btn white small':'btn outline'} onClick={()=>{setOpen(true);dialog.current?.showModal()}}><QrCode size={18}/> QR Code do cardápio</button>
  {createPortal(<dialog ref={dialog} aria-label="QR Code do cardápio" onClose={()=>{setOpen(false);setFile(null)}} style={{padding:22,border:0,borderRadius:20,width:'min(400px,92vw)',maxHeight:'90dvh',margin:'auto',background:'white',color:'#153c34',textAlign:'center',boxSizing:'border-box'}}>
   <div style={{display:'flex',alignItems:'center',justifyContent:'space-between',gap:10}}>
    <strong style={{overflowWrap:'anywhere',fontSize:20}}>{name}</strong>
    <button type="button" aria-label="Fechar" style={{background:'#edf4f0',color:'inherit',padding:10,borderRadius:24,border:0,cursor:'pointer'}} onClick={()=>dialog.current?.close()}><X size={20}/></button>
   </div>
   {open&&<QRCodeCanvas ref={qr} value={url} level="M" size={1200} marginSize={4} style={{display:'block',width:'min(100%,300px)',height:'auto',margin:'10px auto'}}/>}
   <a href={url} target="_blank" rel="noopener noreferrer" style={{color:'#116752',textDecoration:'underline'}}>Abrir cardápio para conferir</a>
   <div style={{display:'grid',gap:10,marginTop:18}}>
    <button type="button" className="btn primary" onClick={share} disabled={!file}><Share2 size={17}/> Encaminhar QR Code em PDF</button>
    <button type="button" className="btn outline" style={{color:'#153c34',borderColor:'#c6d6ce'}} onClick={download} disabled={!file}><Download size={17}/> Baixar PDF para imprimir</button>
   </div>
   <p role="status" style={{fontSize:14,lineHeight:1.5,color:'#486a61',marginTop:12}}>{msg||(file?'Escolha o WhatsApp ou outro aplicativo na tela de compartilhamento.':'Preparando PDF…')}</p>
  </dialog>,document.body)}
 </>
}
