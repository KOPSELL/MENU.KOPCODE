import {useRef,useState} from 'react'
import type {SupabaseClient} from '@supabase/supabase-js'
import {matchDescriptions,type Item} from './matchDescriptions'

export function DescriptionImport({db,shop,products,categories,done}:{db:SupabaseClient;shop:string;products:Item[];categories:{id:string;name:string}[];done:(n:number)=>void}){
 const file=useRef<HTMLInputElement>(null)
 const [open,show]=useState(false),[busy,work]=useState(false),[notice,say]=useState(''),[rows,set]=useState<ReturnType<typeof matchDescriptions>>([])
 const [snapshot,take]=useState<Item[]>([])
 const find=(id:string)=>snapshot.find(p=>p.id===id)
 const chosen=rows.filter(r=>r.selected&&r.id&&find(r.id)?.description!==r.description)
 const conflict=new Set(chosen.map(r=>r.id)).size!==chosen.length
 async function read(f?:File){
  if(!f)return
  work(true);set([]);say('')
  try{
   if(f.size>1000000)throw Error('Arquivo acima de 1 MB.')
   const list=products.filter(p=>p.restaurant_id===shop)
   take(list);set(matchDescriptions(await f.text(),list))
  }catch(e){say(e instanceof Error?e.message:'Não foi possível ler o arquivo.')}finally{work(false)}
 }
 async function save(){
  if(!chosen.length||conflict||busy)return
  work(true)
  const saved=new Set<string>()
  for(let i=0;i<chosen.length;i++){
   const row=chosen[i],p=find(row.id)!
   say('Salvando '+(i+1)+' de '+chosen.length+'…')
   try{
    const q=db.from('products').update({description:row.description}).eq('restaurant_id',shop).eq('id',p.id).eq('name',p.name)
    const result=await (p.description==null?q.is('description',null):q.eq('description',p.description)).select('id').single()
    if(!result.error&&result.data?.id===p.id)saved.add(p.id)
   }catch{/* Keep failed rows available for review. */}
  }
  work(false);if(saved.size)done(saved.size)
  set(old=>old.filter(r=>!saved.has(r.id)||!r.selected))
  if(saved.size===chosen.length){show(false);say('')}
  else say(saved.size+' salvas. Algumas falharam ou mudaram desde a leitura. Atualize a lista e revise antes de tentar novamente.')
 }
 return <><button type="button" className="btn outline small" onClick={()=>{show(true);set([]);say('')}}>Importar descrições</button>
 {open&&<div className="modal-backdrop"><section className="checkout-modal scan-box" role="dialog" aria-modal="true" aria-label="Importar descrições">
 <div className="modal-head"><h2>Importar descrições</h2><button type="button" className="icon-btn" disabled={busy} aria-label="Fechar" onClick={()=>show(false)}>×</button></div>
 <p>Escolha um TXT com o cabeçalho <b>Produto;Descrição</b>. Só a descrição dos produtos marcados será alterada.</p>
 <input hidden type="file" accept=".txt,text/plain" ref={file} onChange={e=>{void read(e.target.files?.[0]);e.target.value=''}}/>
 <button className="btn outline small" disabled={busy} onClick={()=>file.current?.click()}>Escolher TXT</button>
 {!!rows.length&&<><p>{rows.length} itens · {rows.filter(r=>!r.reason).length} correspondências únicas · {chosen.length} selecionados</p><p>Descrições já preenchidas ficam desmarcadas. Marque apenas as que deseja substituir.</p>
 {rows.map((r,i)=>{
 const p=find(r.id),same=p?.description===r.description
 return <article key={i} style={{padding:'16px 0',borderTop:'1px solid var(--line)',display:'grid',gap:8,overflowWrap:'anywhere'}}>
 <label style={{display:'flex',gap:8,alignItems:'center'}}><input type="checkbox" style={{width:'auto'}} disabled={busy||!p||same} checked={r.selected&&!same} onChange={()=>set(old=>old.map((x,j)=>j===i?{...x,selected:!x.selected}:x))}/><b>{r.name}</b></label>
 {r.reason&&<><small>{r.reason} · Escolha o produto para confirmar</small><select style={{width:'100%',minWidth:0}} aria-label={'Vincular '+r.name} disabled={busy} value={r.id} onChange={e=>{const id=e.target.value;set(old=>old.map((x,j)=>i===j?{...x,id,selected:false}:x))}}><option value="">Ignorar</option>{snapshot.map(x=><option key={x.id} value={x.id}>{x.name} · {categories.find(c=>c.id===x.category_id)?.name} · R$ {Number(x.price).toFixed(2)} · {x.id.slice(0,6)}</option>)}</select></>}
 {p?.description&&<small>{same?'Já está igual':'Atual · '+p.description}</small>}<span>{r.description}</span></article>})}</>}
 <div style={{position:'sticky',bottom:0,background:'var(--paper)',padding:10}}><div role="status">{conflict?'Selecione apenas uma descrição por produto.':notice}</div>
 {!!rows.length&&<button className="btn primary full" disabled={!chosen.length||busy||conflict} onClick={save}>Salvar {chosen.length} descrições</button>}</div></section></div>}</>
}
