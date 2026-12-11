import {useRef,useState} from 'react'
import {Camera,ImagePlus,X} from 'lucide-react'
import {extractMenu,type Entry} from './extractMenu'
import type {SupabaseClient} from '@supabase/supabase-js'

export function PhotoMenu({db,id,names,onDone}:{db:SupabaseClient;id:string;names:string[];onDone:(n:number)=>void}){
 const [open,show]=useState(false),[rows,set]=useState<Entry[]>([]),[busy,work]=useState(''),[error,warn]=useState(''),[raw,read]=useState('')
 const camera=useRef<HTMLInputElement>(null),album=useRef<HTMLInputElement>(null)
 async function scan(file?:File){
  if(!file||busy)return
  work('Preparando foto…');warn('');set([]);read('')
  let worker:import('tesseract.js').Worker|undefined
  try{
   const bitmap=await createImageBitmap(file)
   const canvas=document.createElement('canvas'),scale=Math.min(2,2100/Math.max(bitmap.width,bitmap.height))
   canvas.width=bitmap.width*scale;canvas.height=bitmap.height*scale
   const ctx=canvas.getContext('2d')!
   ctx.filter='grayscale(1) contrast(1.22)';ctx.drawImage(bitmap,0,0,canvas.width,canvas.height);bitmap.close()
   work('Carregando leitor de português…')
   const {createWorker,PSM}=await import('tesseract.js')
   worker=await createWorker('por',1,{logger:m=>{if(m.status==='recognizing text')work('Lendo foto · '+Math.round(m.progress*100)+'%')}})
   await worker.setParameters({tessedit_pageseg_mode:PSM.SINGLE_BLOCK})
   const {data}=await worker.recognize(canvas)
   read(data.text);const parsed=extractMenu(data.text);set(parsed)
   if(!parsed.length)warn('Não localizei preços. Fotografe uma coluna por vez, de frente e com boa luz.')
  }catch{warn('Não consegui ler a imagem. Confira a conexão e tente uma foto em JPG ou PNG.')}
  finally{work('');void worker?.terminate()}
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
 <p>Fotografe uma coluna por vez, com nome e preço na mesma linha. A foto fica neste aparelho.</p>
 <input hidden style={{display:'none'}} ref={camera} type="file" accept="image/*" capture="environment" onChange={e=>{void scan(e.target.files?.[0]);e.target.value=''}}/>
 <input hidden style={{display:'none'}} ref={album} type="file" accept="image/*" onChange={e=>{void scan(e.target.files?.[0]);e.target.value=''}}/>
 <div className="scan-actions"><button className="btn primary" disabled={!!busy} onClick={()=>camera.current?.click()}><Camera size={18}/>Tirar foto</button><button className="btn outline" disabled={!!busy} onClick={()=>album.current?.click()}><ImagePlus size={18}/>Galeria</button></div>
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