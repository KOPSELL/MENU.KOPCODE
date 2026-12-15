import {useRef,useState} from 'react'
import workerPath from 'tesseract.js/dist/worker.min.js?url'
import corePath from 'tesseract.js-core/tesseract-core-lstm.wasm.js?url'
import {Camera,ImagePlus,X} from 'lucide-react'
import {readPriceColumn} from './readPriceColumn'
import {categoryKey,extractMenu,type Entry} from './extractMenu'
import type {SupabaseClient} from '@supabase/supabase-js'


// Extract horizontal light label bands from photographed menus with busy backgrounds.
// Preserve the original lettering; normalize only the background outside the label.
function labelSheet(input:HTMLCanvasElement):HTMLCanvasElement|null{
 const w=input.width,h=input.height,ctx=input.getContext('2d')!
 const {data}=ctx.getImageData(0,0,w,h)
 const stride=Math.max(2,Math.floor(w/420)),dy=Math.max(2,Math.floor(h/1200))
 const bands:{top:number;bottom:number;left:number;right:number}[]=[]
 let current:{top:number;bottom:number;left:number;right:number}|null=null
 for(let y=0;y<h;y+=dy){
  let count=0,left=w,right=0
  for(let x=0;x<w;x+=stride){
   const k=(y*w+x)*4,r=data[k],g=data[k+1],b=data[k+2]
   if((r+g+b)/3>=190&&Math.max(r,g,b)-Math.min(r,g,b)<=88&&Math.min(r,g,b)>=140){count++;left=Math.min(left,x);right=Math.max(right,x)}
  }
  const found=count*stride>=w*.19&&right-left>=w*.25
  if(found){
   if(current&&y-current.bottom<=dy*4){current.bottom=y;current.left=Math.min(current.left,left);current.right=Math.max(current.right,right)}
   else{if(current)bands.push(current);current={top:y,bottom:y,left,right}}
  }else if(current&&y-current.bottom>dy*4){bands.push(current);current=null}
 }
 if(current)bands.push(current)
 const usable=bands.filter(b=>b.bottom-b.top>=Math.max(8,h*.003)&&b.bottom-b.top<h*.095&&b.right-b.left>w*.25)
 if(usable.length<3||usable.length>48)return null
 const pieces=usable.map(b=>{const pad=Math.max(3,Math.round((b.bottom-b.top)*.06));return {x:Math.max(0,b.left-pad),y:Math.max(0,b.top-pad),w:Math.min(w,b.right+pad)-Math.max(0,b.left-pad),h:Math.min(h,b.bottom+pad+dy)-Math.max(0,b.top-pad)}})
 const sheet=document.createElement('canvas'),gap=24
 sheet.width=Math.min(2200,Math.max(...pieces.map(p=>p.w))+gap*2)
 const ratio=Math.min(1,(sheet.width-gap*2)/Math.max(...pieces.map(p=>p.w)))
 sheet.height=Math.ceil(pieces.reduce((n,p)=>n+Math.ceil(p.h*ratio)+gap, gap))
 if(sheet.height>6000)return null
 const out=sheet.getContext('2d')!;out.fillStyle='white';out.fillRect(0,0,sheet.width,sheet.height)
 out.filter='grayscale(1) contrast(1.22)'
 let y=gap
 for(const p of pieces){out.drawImage(input,p.x,p.y,p.w,p.h,gap,y,p.w*ratio,p.h*ratio);y+=Math.ceil(p.h*ratio)+gap}
 return sheet
}
const entryKey=(entry:Entry)=>categoryKey(entry.name).replace(/\bde\b/g,'').replace(/[^\p{L}\p{N}]/gu,'')
function uniqueEntries(items:Entry[]){
 const result=new Map<string,Entry>()
 for(const item of items){
  const key=entryKey(item)
  if(!key)continue
  const old=result.get(key)
  if(!old||(!old.selected&&item.selected)||(!old.description&&item.description&&item.price===old.price))result.set(key,item)
 }
 return [...result.values()]
}

export function PhotoMenu({db,id,names,categoryNames,onDone}:{db:SupabaseClient;id:string;names:string[];categoryNames:string[];onDone:(n:number)=>void}){
 const [open,show]=useState(false),[rows,set]=useState<Entry[]>([]),[busy,work]=useState(''),[error,warn]=useState(''),[raw,read]=useState('')
 const [part,setPart]=useState<'all'|'left'|'right'>('all'),[angle,setAngle]=useState(0),[fileName,setFileName]=useState(''),[preview,setPreview]=useState('')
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
   const thumb=document.createElement('canvas');thumb.width=Math.min(850,crop.width);thumb.height=Math.max(1,Math.round(crop.height*thumb.width/crop.width));thumb.getContext('2d')!.drawImage(crop,0,0,thumb.width,thumb.height);setPreview(thumb.toDataURL('image/jpeg',0.85))
   phase='ocr';work('Carregando leitor de português…')
   const {createWorker,PSM}=await import('tesseract.js')
   let attempt=1
   const startReader=(langPath?:string)=>createWorker('por',1,{workerPath,corePath,workerBlobURL:false,langPath,logger:m=>{if(m.status==='recognizing text')work('Lendo foto · etapa '+attempt+' · '+Math.round(m.progress*100)+'%')}})
   try{worker=await startReader()}catch{worker=await startReader('https://tessdata.projectnaptha.com/4.0.0')}
   phase='recognize'
   // Try different page layouts and a contrast-enhanced version if needed.
   const enhanced=document.createElement('canvas');enhanced.width=crop.width;enhanced.height=crop.height
   const ectx=enhanced.getContext('2d')!
   const sample=document.createElement('canvas');sample.width=32;sample.height=32
   const small=sample.getContext('2d')!;small.drawImage(crop,0,0,32,32)
   const px=small.getImageData(0,0,32,32).data
   let dark=0
   for(let k=0;k<px.length;k+=4)if((px[k]+px[k+1]+px[k+2])/3<112)dark++
   const invert=dark>32*32*.58
   ectx.filter='grayscale(1) '+(invert?'invert(1) ':'')+'contrast(1.28)';ectx.drawImage(crop,0,0)
   // Colored panels may use light titles and dark ingredients on the same background.
   const palette=new Map<number,number>()
   for(let k=0;k<px.length;k+=4){
    const [r,g,b]=[px[k],px[k+1],px[k+2]]
    if(Math.max(r,g,b)-Math.min(r,g,b)<65)continue
    const key=((r>>5)<<6)|((g>>5)<<3)|(b>>5)
    palette.set(key,(palette.get(key)||0)+1)
   }
   const dominant=[...palette].sort((a,b)=>b[1]-a[1])[0]
   let panel:{top:number;bottom:number;left:number;right:number}|undefined
   if(dominant&&dominant[1]>130){
    const key=dominant[0],r=((key>>6)*32)+16,g=(((key>>3)&7)*32)+16,b=((key&7)*32)+16
    const pixels=crop.getContext('2d')!.getImageData(0,0,crop.width,crop.height)
    const bands:{y:number;left:number;right:number}[]=[]
    for(let y=0;y<crop.height;y+=6){
     let count=0,left=crop.width,right=0
     for(let x=0;x<crop.width;x+=6){
      const k=4*(y*crop.width+x)
      if(Math.max(Math.abs(pixels.data[k]-r),Math.abs(pixels.data[k+1]-g),Math.abs(pixels.data[k+2]-b))<42){
       count++;left=Math.min(left,x);right=x
      }
     }
     if(count*6>crop.width*.58)bands.push({y,left,right})
    }
    if(bands.length*6>crop.height*.28){
     const median=(values:number[])=>values.sort((a,b)=>a-b)[Math.floor(values.length/2)]
     panel={top:bands[0].y,bottom:Math.min(crop.height,bands[bands.length-1].y+6),left:median(bands.map(v=>v.left)),right:median(bands.map(v=>v.right))}
    }
    for(let k=0;k<pixels.data.length;k+=4){
     const distance=Math.max(Math.abs(pixels.data[k]-r),Math.abs(pixels.data[k+1]-g),Math.abs(pixels.data[k+2]-b))
     const gray=255-Math.min(255,Math.max(0,distance-25)*3)
     pixels.data[k]=pixels.data[k+1]=pixels.data[k+2]=gray
    }
    ectx.putImageData(pixels,0,0)
   }
   const candidates:{text:string;items:Entry[];score:number;quality:number;positioned:boolean}[]=[]
   const run=async(input:HTMLCanvasElement,mode:typeof PSM[keyof typeof PSM])=>{
    await worker!.setParameters({tessedit_pageseg_mode:mode,preserve_interword_spaces:'1'})
    const {data}=await worker!.recognize(input,{}, {blocks:true})
    attempt++
    const lines=(data.blocks||[]).flatMap(block=>(block.paragraphs||[]).flatMap(p=>p.lines||[]))
    // Never discard an entire product just because one word has low confidence.
    const rawText=data.text||lines.map(l=>l.text).join('\n')
    const clean=lines.map(l=>l.text.trim()).filter(Boolean).join('\n')
    const positioned=readPriceColumn(lines,input.width,categoryNames)
    const parsed=uniqueEntries(extractMenu(clean||rawText,categoryNames))
    const full=uniqueEntries(extractMenu(rawText,categoryNames))
    const quality=lines.length?lines.reduce((sum,l)=>sum+l.confidence,0)/lines.length:0
    const scoreItems=(items:Entry[])=>items.filter(i=>i.selected).length*18+items.length*5+quality*.15
    const choices=[{items:parsed,positioned:false},{items:full,positioned:false},{items:uniqueEntries(positioned),positioned:true}].filter(c=>c.items.length)
    choices.sort((a,b)=>scoreItems(b.items)-scoreItems(a.items))
    const winner=choices[0]||{items:[],positioned:false}
    const result={...winner,text:rawText,score:scoreItems(winner.items),quality}
    candidates.push(result)
    return result
   }
   const layout=region==='all'?PSM.AUTO:PSM.SINGLE_BLOCK
   let best=await run(crop,layout)
   const alternate=await run(enhanced,PSM.SPARSE_TEXT).catch(()=>null)
   if(alternate&&alternate.score>best.score)best=alternate
   const labels=labelSheet(crop)
   if(labels){
    work('Lendo etiquetas e preços separadamente…')
    const candidate=await run(labels,PSM.SINGLE_BLOCK).catch(()=>null)
    if(candidate&&candidate.score>best.score)best=candidate
   }
   if(panel&&region==='all'){
    // Read the two columns independently, retaining their original coordinates.
    const {top,bottom,left,right}=panel
    const w=right-left,mid=Math.round(left+w*.68),inset=Math.round(w*.024)
    try{
     const lines:import('tesseract.js').Line[]=[]
     await worker.setParameters({tessedit_pageseg_mode:PSM.SPARSE_TEXT})
     for(const [start,end] of [[left+inset,mid],[mid,right-inset]]){
      const strip=document.createElement('canvas')
      strip.width=end-start;strip.height=bottom-top
      strip.getContext('2d')!.drawImage(enhanced,start,top,strip.width,strip.height,0,0,strip.width,strip.height)
      const {data}=await worker.recognize(strip,{}, {blocks:true})
      for(const block of data.blocks||[])for(const p of block.paragraphs||[])for(const line of p.lines||[]){
       lines.push({...line,words:line.words.map(word=>({...word,bbox:{x0:word.bbox.x0+start,x1:word.bbox.x1+start,y0:word.bbox.y0+top,y1:word.bbox.y1+top}}))})
      }
     }
     const items=readPriceColumn(lines,enhanced.width,categoryNames)
     if(items.length>=Math.max(2,best.items.length)&&items.every(i=>i.description&&i.name)&&items.filter(i=>i.selected).length>=items.length*.8){
      best={items,text:lines.map(l=>l.text).join('\n'),score:items.filter(i=>i.selected).length*18+items.length*5+13.5,quality:90,positioned:true}
     }
    }catch{/* Keep the full-page reading if a column cannot be read. */}
   }
   const multiple=(best.text.split(/\r?\n/).filter(l=>(l.match(/\d+[,.]\s*\d{2}(?!\d)/g)||[]).length>1).length>=2)
   if(!best.positioned&&region==='all'&&crop.width>crop.height*.8&&(multiple||crop.width>crop.height*1.35)){
    const halves=[]
    for(let side=0;side<2;side++){
     const half=document.createElement('canvas'),middle=Math.floor(enhanced.width/2)
     half.width=side?enhanced.width-middle:middle;half.height=enhanced.height
     half.getContext('2d')!.drawImage(enhanced,side*middle,0,half.width,half.height,0,0,half.width,half.height)
     try{halves.push(await run(half,PSM.SINGLE_BLOCK))}catch{break}
    }
    const combined=halves.flatMap(h=>h.items)
    if(halves.length===2&&halves.every(h=>h.items.length>=2)&&halves.reduce((sum,h)=>sum+h.quality,0)/2>=best.quality-4&&combined.length>=best.items.length) best={positioned:false,text:halves.map(h=>h.text).join('\n'),items:combined,score:Math.min(...halves.map(h=>h.score)),quality:Math.min(...halves.map(h=>h.quality))}
   }
   if(!best.positioned||best.items.length<3||best.quality<85){
    for(const [mode,input] of [[PSM.SPARSE_TEXT,crop],[PSM.SINGLE_BLOCK,crop]] as const){
     const candidate=await run(input,mode).catch(()=>null)
     if(candidate&&candidate.score>best.score)best=candidate
    }
   }
   // Preserve additional independently recovered items for manual review,
   // rather than silently losing a row when another reading is chosen.
   const recovered=uniqueEntries(best.items)
   const keys=new Set(recovered.map(entryKey))
   const extra=new Map<string,{entry:Entry;hits:number}>()
   for(const pass of candidates){
    for(const item of uniqueEntries(pass.items)){
     const key=entryKey(item)
     if(keys.has(key)||!item.selected)continue
     const old=extra.get(key)
     extra.set(key,{entry:item,hits:(old?.hits||0)+1})
    }
   }
   for(const {entry} of extra.values()){
    if(recovered.length>=200)break
    // Single-pass additions are visible but not automatically selected.
    recovered.push({...entry,selected:false,description:entry.description})
   }
   best={...best,items:recovered}
   read(best.text);set(best.items.map(item=>({...item,category:categoryNames.find(name=>categoryKey(name)===categoryKey(item.category))||item.category})).sort((a,b)=>a.category.localeCompare(b.category,'pt-BR')))
   if(!best.items.length)warn(best.text.trim()?'Encontrei texto, mas não identifiquei produtos com preços. Selecione uma metade ou gire a foto e tente novamente.':'Não consegui identificar texto nesta foto. Tente girar ou usar uma imagem mais nítida.')
  }catch(cause){const detail=cause instanceof Error?cause.message:String(cause);warn(phase==='image'?'Não consegui abrir este arquivo. Confira se ele é uma imagem JPEG, JPG, PNG ou WebP válida.':phase==='ocr'?'Falha ao carregar o leitor de português. '+detail:'O leitor falhou ao processar a foto. '+detail)}
  finally{dispose();work('');void worker?.terminate().catch(()=>{})}
 }
 const amount=(p:string)=>Number(p.replace(',','.'))
 const used=new Set(names.map(x=>x.trim().toLowerCase()))
 const duplicate=rows.map(r=>{const key=r.name.trim().toLowerCase();if(used.has(key))return true;if(r.selected)used.add(key);return false})
 const chosen=rows.filter((r,i)=>r.selected&&!duplicate[i])
 const categoryLabel=(value:string)=>categoryNames.find(c=>categoryKey(c)===categoryKey(value))||value.trim()||'Cardápio'
 const groups=Array.from(new Set(rows.map(r=>categoryLabel(r.category)))).map(name=>({name,count:chosen.filter(r=>categoryLabel(r.category)===name).length,existing:categoryNames.some(c=>categoryKey(c)===categoryKey(name))}))
 const options=Array.from(new Set([...categoryNames,...groups.map(g=>g.name)]))
 function edit(i:number,patch:Partial<Entry>){set(old=>old.map((r,j)=>i===j?{...r,...patch}:r))}
 async function save(){
  if(chosen.length>200||chosen.some(r=>!r.name.trim()||!/^\d{1,5}([.,]\d{1,2})?$/.test(r.price)||!(amount(r.price)>0))){warn('Revise os itens marcados. Use preços como 12,90 e até 200 produtos por vez.');return}
  work('Cadastrando…');warn('')
  try{
   const {data,error}=await db.rpc('menu_import_photo',{shop_id:id,rows_json:chosen.map(r=>({...r,category:categoryLabel(r.category),price:amount(r.price)}))})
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
 {preview&&<details open={!rows.length}><summary>Conferir imagem selecionada</summary><img src={preview} alt="Prévia da área de leitura" style={{width:'100%',maxHeight:460,objectFit:'contain',marginTop:8,borderRadius:12}}/></details>}
 {busy&&<p role="status">{busy}</p>}
 {raw&&<details><summary>Texto reconhecido</summary><pre style={{whiteSpace:'pre-wrap'}}>{raw}</pre></details>}
 {!!rows.length&&<><h3 style={{margin:'16px 0 6px'}}>{rows.length} itens encontrados · {chosen.length} selecionados</h3><div className="scan-actions"><button type="button" className="btn outline small" disabled={!!busy} onClick={()=>set(old=>old.map(r=>({...r,selected:true})))}>Selecionar todos</button><button type="button" className="btn outline small" disabled={!!busy} onClick={()=>set(old=>old.map(r=>({...r,selected:false})))}>Desmarcar todos</button></div><p>Confira os nomes, preços e categorias. Itens incertos ou encontrados apenas em leituras alternativas começam desmarcados. Confira também esses itens. As novas categorias serão criadas automaticamente, e cada produto será cadastrado na categoria indicada. Nomes de produtos repetidos serão ignorados.</p>
 <div style={{display:'flex',flexWrap:'wrap',gap:8,margin:'14px 0'}} aria-label="Categorias identificadas">{groups.map(g=><span key={g.name} style={{border:'1px solid #bfa98f80',padding:'8px 12px',borderRadius:12}}><b>{g.name}</b> · {g.count} {g.count===1?'item':'itens'}<small style={{display:'block'}}>{g.existing?'Categoria existente':g.name==='Cardápio'?'Sem seção identificada · revise':'Nova categoria'}</small></span>)}</div>
 <datalist id={'ocr-categories-'+id}>{options.map(c=><option key={c} value={c}/>)}</datalist>
 {rows.map((r,i)=><div className="scan-row" key={i}>
 <div style={{gridColumn:'1/-1'}}><strong>{r.name}</strong> · R$ {r.price}<div>{r.description||'Descrição não identificada'}</div></div>
 <label><input type="checkbox" checked={r.selected} onChange={e=>edit(i,{selected:e.target.checked})}/>{duplicate[i]?' Já existe':' Incluir'}</label>
 <input aria-label="Produto" value={r.name} maxLength={150} onChange={e=>edit(i,{name:e.target.value})}/>
 <input aria-label="Preço" inputMode="decimal" value={r.price} onChange={e=>edit(i,{price:e.target.value})}/>
 <label style={{gridColumn:"1/-1"}}>Categoria do produto<input aria-label="Categoria" list={"ocr-categories-"+id} value={r.category} maxLength={80} onChange={e=>edit(i,{category:e.target.value})}/></label>
 <input aria-label="Descrição" placeholder="Descrição opcional" value={r.description} onChange={e=>edit(i,{description:e.target.value})}/></div>)}</>}
 <button type="button" className="btn outline full" disabled={!!busy} onClick={()=>set(old=>[...old,{name:'',price:'',category:old[old.length-1]?.category||'Cardápio',description:'',selected:true}])}>+ Adicionar produto que faltou</button>
 {error&&<p role="alert">{error}</p>}{!!rows.length&&<button className="btn primary full" style={{position:'sticky',bottom:0}} disabled={!!busy||!chosen.length} onClick={save}>Cadastrar {chosen.length} itens em {groups.filter(g=>g.count>0).length} {groups.filter(g=>g.count>0).length===1?'categoria':'categorias'}</button>}
 </section></div>}</>
}