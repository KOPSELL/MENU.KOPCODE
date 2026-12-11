import {useRef,useState} from 'react'
import {Camera,ImagePlus,X} from 'lucide-react'
import {extractMenu,type Entry} from './extractMenu'
import type {SupabaseClient} from '@supabase/supabase-js'

export function PhotoMenu({db,id,names,onDone}:{db:SupabaseClient;id:string;names:string[];onDone:(n:number)=>void}){
 const [open,show]=useState(false),[rows,set]=useState<Entry[]>([]),[busy,work]=useState(''),[error,warn]=useState(''),[raw,read]=useState('')
 const [part,setPart]=useState<'all'|'left'|'right'>('all'),[angle,setAngle]=useState(0),[fileName,setFileName]=useState('')
 const source=useRef<File|null>(null)
 const camera=useRef<HTMLInputElement>(null),album=useRef<HTMLInputElement>(null)
 async function scan(file?:File,region=part,rotation=angle){
  if(!file||busy)return
  source.current=file;setFileName(file.name);work('Preparando foto…');warn('');set([]);read('')
  let worker:import('tesseract.js').Worker|undefined
  let dispose=()=>{}
  let phase='image'
  try{
   let picture:ImageBitmap|HTMLImageElement
   try{
    picture=await createImageBitmap(file,{imageOrientation:'from-image'});const bitmap=picture;dispose=()=>bitmap.close()
   }catch{
    const url=URL.createObjectURL(file);dispose=()=>URL.revokeObjectURL(url)
    const img=new Image()
    img.src=url;await img.decode();picture=img
   }
   const width=picture instanceof HTMLImageElement?picture.naturalWidth:picture.width
   const height=picture instanceof HTMLImageElement?picture.naturalHeight:picture.height
   if(!width||!height)throw Error('invalid image')
   const turned=rotation%180!==0,fullWidth=turned?height:width,fullHeight=turned?width:height
   const scale=Math.min(3,3000/Math.max(fullWidth,fullHeight))
   const canvas=document.createElement('canvas')
   canvas.width=Math.max(1,Math.round(fullWidth*scale));canvas.height=Math.max(1,Math.round(fullHeight*scale))
   const ctx=canvas.getContext('2d')!
   ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height)
   ctx.translate(canvas.width/2,canvas.height/2);ctx.rotate(rotation*Math.PI/180)
   ctx.drawImage(picture,-width*scale/2,-height*scale/2,width*scale,height*scale)
   const crop=document.createElement('canvas')
   const offset=region==='right'?Math.floor(canvas.width/2):0
   crop.width=region==='all'?canvas.width:region==='left'?Math.ceil(canvas.width/2):canvas.width-offset
   crop.height=canvas.height
   crop.getContext('2d')!.drawImage(canvas,offset,0,crop.width,crop.height,0,0,crop.width,crop.height)
   phase='ocr';work('Carregando leitor de português…')
   const {createWorker,PSM}=await import('tesseract.js')
   let attempt=1
   worker=await createWorker('por',1,{logger:m=>{if(m.status==='recognizing text')work('Lendo foto · '+attempt+'/3 · '+Math.round(m.progress*100)+'%')}})
   // Try different page layouts and a contrast-enhanced version if needed.
   const enhanced=document.createElement('canvas');enhanced.width=crop.width;enhanced.height=crop.height
   const ectx=enhanced.getContext('2d')!
   ectx.filter='grayscale(1) contrast(1.28)';ectx.drawImage(crop,0,0)
   let best={text:'',items:[] as Entry[],score:-1}
   for(const [mode,input] of [[region==='all'?PSM.AUTO:PSM.SINGLE_BLOCK,crop],[PSM.SPARSE_TEXT,enhanced],[PSM.SINGLE_BLOCK,enhanced]] as const){
    await worker.setParameters({tessedit_pageseg_mode:mode})
    const {data}=await worker.recognize(input)
    const parsed=extractMenu(data.text)
    const score=parsed.length*100+data.confidence
    if(score>best.score)best={text:data.text,items:parsed,score}
    attempt++
    if(parsed.length>=3&&data.confidence>=87&&mode!==PSM.SPARSE_TEXT)break
   }
   read(best.text);set(best.items)
   if(!best.items.length)warn(best.text.trim()?'Encontrei texto, mas não identifiquei produtos com preços. Selecione uma metade ou gire a foto e tente novamente.':'Não consegui identificar texto nesta foto. Tente girar ou usar uma imagem mais nítida.')
  }catch{warn(phase==='image'?'Não consegui abrir este arquivo. Confira se ele é uma imagem JPEG, JPG, PNG ou WebP válida.':'Não consegui iniciar ou concluir o reconhecimento. Verifique a conexão e use Ler novamente.')}
  finally{dispose();work('');void worker?.terminate().catch(()=>{})}
 }
 const amount=(p:string)=>Number(p.replace(',','.'))
 const used=new Set(names.map(x=>x.trim().toLowerCase()))
 const duplicate=rows.map(r=>{const key=r.name.trim().toLowerCase();if(used.has(key))return true;if(r.selected)used.add(key);return false})
 const chosen=rows.filter((r,i)=>r.selected&&!duplicate[i])
 function edit(i:number,patch:Partial<Entry>){set(old=>old.map((r,j)=>i===j?{...r,...patch}:r))}
 async function save(){
  if(chosen.length>200||chosen.some(r=>!r.name.trim()||!/^\d{1,5}([.,]\d{1,2})?$/.test(r.price)||!(amount(r.price)>0))){warn('Revise os itens marcados. Use preços como 12,90 e até 200 produtos por vez.');return}
  work('Cadastrando…');warn('')
  try{
   const {data,error}=await db.rpc('menu_import_photo',{shop_id:id,rows_json:chosen.map(r=>({...r,price:amount(r.price)}))})
   if(error)throw error
   set([]);read('');show(false);onDone(Number(data))
  }catch{warn('Não foi possível cadastrar. Confira os campos e sua conexão.')}finally{work('')}
 }
 return <><button className="btn outline small" onClick={()=>show(true)}><Camera size={17}/>Importar por foto</button>
 {open&&<div className="modal-backdrop"><section className="checkout-modal scan-box" role="dialog" aria-label="Importar cardápio">
 <div className="modal-head"><h2>Cardápio por foto</h2><button className="icon-btn" aria-label="Fechar" disabled={!!busy} onClick={()=>show(false)}><X/></button></div>
 <p>Use JPEG, JPG, PNG ou WebP. A foto fica neste aparelho. Para cardápios com várias colunas, escolha uma metade e revise os valores.</p>
 <input hidden style={{display:'none'}} ref={camera} type="file" accept="image/*,.jpg,.jpeg,.png,.webp" capture="environment" onChange={e=>{setPart('all');setAngle(0);void scan(e.target.files?.[0],'all',0);e.target.value=''}}/>
 <input hidden style={{display:'none'}} ref={album} type="file" accept="image/*,.jpg,.jpeg,.png,.webp" onChange={e=>{setPart('all');setAngle(0);void scan(e.target.files?.[0],'all',0);e.target.value=''}}/>
 <div className="scan-actions"><button className="btn primary" disabled={!!busy} onClick={()=>camera.current?.click()}><Camera size={18}/>Tirar foto</button><button className="btn outline" disabled={!!busy} onClick={()=>album.current?.click()}><ImagePlus size={18}/>Galeria</button></div>
 {fileName&&<div className="scan-actions"><small style={{width:'100%',overflowWrap:'anywhere'}}>Imagem: {fileName}</small><label style={{flex:'1'}}>Área de leitura<select aria-label="Área de leitura" disabled={!!busy} value={part} onChange={e=>setPart(e.target.value as typeof part)}><option value="all">Página inteira</option><option value="left">Metade esquerda</option><option value="right">Metade direita</option></select></label><label style={{flex:'1'}}>Rotação<select aria-label="Rotação" disabled={!!busy} value={angle} onChange={e=>setAngle(Number(e.target.value))}>{[0,90,180,270].map(n=><option key={n} value={n}>{n}°</option>)}</select></label><button className="btn outline full" disabled={!!busy} onClick={()=>void scan(source.current||undefined)}>Ler novamente</button></div>}
 {busy&&<p role="status">{busy}</p>}
 {raw&&<details><summary>Texto reconhecido</summary><pre style={{whiteSpace:'pre-wrap'}}>{raw}</pre></details>}
 {!!rows.length&&<><p>Confira preços e categorias antes de publicar. Nomes repetidos serão ignorados.</p>
 {rows.map((r,i)=><div className="scan-row" key={i}>
 <label><input type="checkbox" checked={r.selected} onChange={e=>edit(i,{selected:e.target.checked})}/>{duplicate[i]?' Já existe':' Incluir'}</label>
 <input aria-label="Produto" value={r.name} maxLength={150} onChange={e=>edit(i,{name:e.target.value})}/>
 <input aria-label="Preço" inputMode="decimal" value={r.price} onChange={e=>edit(i,{price:e.target.value})}/>
 <input aria-label="Categoria" value={r.category} maxLength={80} onChange={e=>edit(i,{category:e.target.value})}/>
 <input aria-label="Descrição" placeholder="Descrição opcional" value={r.description} onChange={e=>edit(i,{description:e.target.value})}/></div>)}</>}
 {error&&<p role="alert">{error}</p>}{!!rows.length&&<button className="btn primary full" style={{position:'sticky',bottom:0}} disabled={!!busy||!chosen.length} onClick={save}>Cadastrar {chosen.length} itens</button>}
 </section></div>}</>
}