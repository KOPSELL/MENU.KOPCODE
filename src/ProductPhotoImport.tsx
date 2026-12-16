import {useEffect,useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import {preparePhotos,exportPhotos,match,unpack,type Product,type Row} from './productPhotos'

type Props={db:SupabaseClient;shop:string;products:Product[];categories:{id:string;name:string}[];done:(n:number)=>void}
export function ProductPhotoImport({db,shop,products,categories,done}:Props){
 const [open,show]=useState(false),[busy,work]=useState(false),[notice,say]=useState('')
 const [list,take]=useState<Product[]>([]),[rows,set]=useState<Row[]>([])
 const urls=useRef<string[]>([]),stop=useRef(false)
 const release=()=>{urls.current.forEach(url=>URL.revokeObjectURL(url));urls.current=[]}
 useEffect(()=>()=>{stop.current=true;release()},[])
 const find=(id:string)=>list.find(p=>p.id===id)
 const selected=rows.filter(r=>r.selected&&!r.saved&&find(r.id))
 const targets=rows.filter(r=>r.saved||r.selected).map(r=>r.id)
 const conflict=new Set(targets).size!==targets.length
 const change=(i:number,v:Partial<Row>)=>set(old=>old.map((r,j)=>i===j?{...r,...v}:r))
 async function read(files:File[]){
  if(!files.length)return
  work(true);say('Abrindo fotos…');stop.current=false
  try{
   const items=products.filter(p=>p.restaurant_id===shop)
   const photos=await unpack(files)
   if(stop.current)return
   release()
   const result=await preparePhotos(photos,items,shop)
   if(stop.current){result.forEach(r=>URL.revokeObjectURL(r.url));return}
   urls.current=result.map(r=>r.url)
   take(items);set(result);say('')
  }catch(e){say(e instanceof Error?e.message:'Não foi possível abrir o arquivo.')}finally{work(false)}
 }
 async function analyze(){
  stop.current=false;work(true);say('Preparando leitura…')
  let reader:import('tesseract.js').Worker|undefined
  try{
   const {createWorker,PSM}=await import('tesseract.js')
   reader=await createWorker('por',1,{workerPath,corePath,workerBlobURL:false})
   await reader.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT})
   for(const [i,r] of rows.entries()){
    if(stop.current)break
    if(r.id||r.label)continue
    say('Lendo texto da foto '+(i+1)+' de '+rows.length+'…')
    try{
     const img=await createImageBitmap(r.file)
     const canvas=document.createElement('canvas'),scale=Math.min(1,1400/Math.max(img.width,img.height))
     canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
     canvas.getContext('2d')!.drawImage(img,0,0,canvas.width,canvas.height);img.close()
     const {data}=await reader.recognize(canvas)
     const id=match(data.text,list,true)
     change(i,{id,note:id?'Sugestão pelo texto · marque para confirmar':'Sem nome claro · escolha abaixo'})
    }catch{change(i,{note:'Não foi possível ler o texto'})}
   }
   say('Confira as sugestões e marque as fotos desejadas.')
  }catch{say('Leitura indisponível. Escolha os produtos nas listas.')}
  finally{work(false);await reader?.terminate()}
 }
 async function save(){
  if(busy||conflict||!selected.length)return
  stop.current=false;work(true)
  const bucket=db.storage.from('restaurant-media')
  let saved=0,attempts=0
  for(const [i,r] of rows.entries()){
   if(stop.current)break
   if(!selected.includes(r))continue
   const p=find(r.id)!
   say('Enviando '+(++attempts)+' de '+selected.length+'…')
   try{
    const img=new Image();img.src=r.url;await img.decode()
    const ext=r.file.name.split('.').pop()!.toLowerCase()
    const path=shop+'/products/'+crypto.randomUUID()+'.'+ext
    const upload=await bucket.upload(path,r.file,{contentType:'image/'+(ext==='jpg'?'jpeg':ext)})
    if(upload.error)throw upload.error
    const image_url=bucket.getPublicUrl(path).data.publicUrl
    const q=db.from('products').update({image_url}).eq('restaurant_id',shop).eq('id',p.id).eq('name',p.name)
    const result=await (p.image_url==null?q.is('image_url',null):q.eq('image_url',p.image_url)).select('id').maybeSingle()
    if(result.error)throw result.error
    if(!result.data){await bucket.remove([path]);change(i,{note:'Cadastro mudou. Reabra a importação.'});continue}
    saved++;change(i,{saved:true,selected:false,note:'Foto salva'})
   }catch{change(i,{note:'Falha ao salvar. Confira a imagem e tente novamente.'})}
  }
  work(false);say(saved+' de '+selected.length+' fotos salvas.')
  if(saved)done(saved)
 }
 async function download(){
  work(true)
  try{await exportPhotos(rows,list);say('ZIP gerado. Fotos sem confirmação ficam na pasta Revisar.')}
  catch{say('Não foi possível gerar o ZIP. Tente um lote menor.')}finally{work(false)}
 }
 return <><button type="button" className="btn outline small" onClick={()=>{show(true);say('')}}>Importar fotos</button>
 {open&&<div className="modal-backdrop"><section className="checkout-modal scan-box" role="dialog" aria-modal="true" aria-label="Importar fotos">
 <div className="modal-head"><h2>Importar fotos</h2><button type="button" className="icon-btn" disabled={busy} aria-label="Fechar" onClick={()=>{release();set([]);show(false)}}>×</button></div>
 <p>Escolha um ZIP ou fotos JPG, PNG e WebP. Use o nome do produto no arquivo. Só as fotos marcadas serão salvas.</p>
 {!rows.length?<input type="file" multiple disabled={busy} accept=".zip,.jpeg,.jpg,.png,.webp" onChange={e=>{void read(Array.from(e.target.files||[]));e.target.value=''}}/>:<>
 <p>{rows.length} fotos · {rows.filter(r=>!r.id).length} sem produto · {rows.filter(r=>r.saved).length} salvas</p>
 {rows.some(r=>!r.id&&!r.label)&&<><p>Para arquivos do WhatsApp, procure nomes escritos nas fotos. Se não houver texto, escolha o produto pela prévia.</p>
 <button type="button" className="btn outline small" disabled={busy} onClick={analyze}>Ler texto das fotos sem produto</button></>}
 <button type="button" className="btn outline small" disabled={busy||conflict} onClick={download}>Baixar ZIP organizado</button>
 {rows.map((r,i)=>{
 const p=find(r.id)
 return <article key={r.url} style={{display:'grid',gap:8,padding:'16px 0',borderTop:'1px solid var(--line)',overflowWrap:'anywhere',gridTemplateColumns:'minmax(0,1fr)'}}>
 <div style={{display:'flex',gap:12,alignItems:'center'}}>
 <a href={r.url} target="_blank" rel="noreferrer"><img loading="lazy" src={r.url} alt={'Foto '+(i+1)} style={{width:100,height:100,borderRadius:12,objectFit:'contain'}}/></a>
 <div style={{minWidth:0}}><b>{r.label||r.file.name}</b>{r.label&&<><br/><small>{r.file.name}</small></>}<br/><small>{r.note}</small></div></div>
 <select disabled={busy||r.saved} aria-label={'Produto da foto '+(i+1)} style={{width:'100%',minWidth:0}} value={r.id} onChange={e=>{
 const id=e.target.value;change(i,{id,selected:!!id&&!find(id)?.image_url,note:id?'Escolha manual':'Sem produto'})}}>
 <option value="">Escolher produto ou ignorar</option>
 {list.map(x=><option key={x.id} value={x.id}>{x.name} · {categories.find(c=>c.id===x.category_id)?.name} · R$ {Number(x.price).toFixed(2)} · {x.id.slice(0,6)}</option>)}</select>
 {p&&!r.saved&&<label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} disabled={busy} checked={r.selected} onChange={()=>change(i,{selected:!r.selected})}/>{p.image_url?'Substituir foto atual':'Salvar foto'}{p.image_url&&<img src={p.image_url} loading="lazy" alt="Atual" width={44} height={44}/>}</label>}
 </article>})}</>}
 <div style={{position:'sticky',bottom:0,background:'var(--paper)',padding:10}}>
 <div role="status">{conflict?'Marque apenas uma foto por produto.':notice}</div>
 {busy&&rows.length>0?<button type="button" className="btn outline small" onClick={()=>{stop.current=true}}>Parar após esta foto</button>:!!rows.length&&<button type="button" className="btn primary full" disabled={!selected.length||busy||conflict} onClick={save}>Salvar {selected.length} fotos</button>}
 </div></section></div>}</>
}
