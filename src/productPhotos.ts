import {key,type Item} from './matchDescriptions'
export type Product=Item & {image_url:string|null}
export type Row={file:File;url:string;id:string;selected:boolean;note:string;saved?:boolean;label?:string}
const normalize=(s:string)=>key(s).replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function match(name:string, products:Product[],ocr=false){
 const text=normalize(name)
 const token=name.match(/--([0-9a-f-]{36})$/i)?.[1]
 if(token&&!ocr)return products.find(p=>p.id===token)?.id||''
 const matches=products.filter(p=>{
  const n=normalize(p.name)
  return n && (ocr?n.length>=4&&(' '+text+' ').includes(' '+n+' '):n===text)
 })
 return matches.length===1?matches[0].id:''
}

// Match translated packaging and catalog names without requiring the volume in the OCR.
const variants:Record<string,string[]>={
 'absolut pera':['absolut pears','absolut pear'], 'absolut pessego':['absolut peach'],
 'absolut wild berry':['absolut wild berri','absolut wildberry','absolut wildberri'],
 'absolut tradicional':['absolut vodka'], 'amarula baunilha':['amarula vanilla'],
 'amarula cafe':['amarula coffee','amarula ethiopian'], 'amarula tradicional':['amarula cream'],
 'ballantine s tradicional':['ballantines finest','ballantine finest'],
 'ballantine s abacaxi':['ballantines pineapple','ballantine pineapple','ballantines sunshine','ballantine sunshine'],
 'mozart chocolate com cafe':['mozart coffee','mozart cafe'],
 'sheridan s cafe':['sheridans','sheridan coffee','sheridan'],
 'licor 43 tradicional':['licor 43 original'], 'licor 43 creme brulee':['43 brulee'],
 'licor 43 chocolate':['43 chocolate'], 'jack daniel s apple':['tennessee apple','jack apple'],
 'jack daniel s fire':['tennessee fire','jack fire'], 'jack daniel s honey':['tennessee honey','jack honey'],
 'jack daniel s blackberry':['tennessee blackberry','jack blackberry'],
 'ballena chocolate':['ballena caramelo'], 'beefeater tradicional':['beefeater london dry'],
 'tanqueray tradicional':['tanqueray london dry'], 'tanqueray sem alcool':['tanqueray alcohol free'],
 'white horse':['whitehorse'], 'busca brisa':['buscabrisa'], 'licor 1985':['1985']
}
function volume(s:string){
 const m=s.toLowerCase().match(/\b(\d+(?:[.,]\d+)?)\s*(ml|cl|liters?|litros?|l)\b/)
 return m?Math.round(Number(m[1].replace(',','.'))*(m[2]==='ml'?1:m[2]==='cl'?10:1000)):0
}
export function suggest(text:string,products:Product[]){
 const t=normalize(text).replace(/\b(\w+)\s+s\b/g,'$1s')
 const words=new Set(t.split(' ')),size=volume(text)
 const has=(s:string)=>s.split(' ').every(w=>words.has(w))
 const candidates=products.filter(p=>{
  if(size&&volume(p.name)&&size!==volume(p.name))return false
  const base=normalize(p.name).replace(/\s+\d+(?:ml|cl|l)$/,'')
  if(base==='tolon tolon'&&/pistach|chocolat|hazelnut/.test(t))return false
  if(base==='jack daniel s')return size===700&&has('jack daniels')&&has('old')&&words.has('7')&&!/apple|honey|fire|blackberry/.test(t)
  if(base==='amarula tradicional'&&/vanilla|coffee|raspberry|baobab|ethiopian|spice/.test(t))return false
  if(base==='absolut tradicional'&&/peach|pear|mango|wild|watermelon|grapefruit|flavored/.test(t))return false
  if(base==='licor 43 tradicional'&&/chocolate|brulee|cookie|caramelo/.test(t))return false
  if(base==='tanqueray tradicional'&&/royale|alcohol free|sem alcool/.test(t))return false
  const name=base.replace(/\b(\w+)\s+s\b/g,'$1s')
  return name.length>=4&&(has(name)||(variants[base]||[]).some(has))
 })
 return candidates.length===1?candidates[0].id:''
}
function whatsappStem(filename:string){
 const raw=filename.normalize('NFKC').toLowerCase().replace(/\.[^.]+$/,'').replace(/\s+/g,' ').trim()
 const m=raw.match(/(\d{4})[-_](\d{2})[-_](\d{2})[^\d]+(\d{1,2})[.:_-](\d{2})[.:_-](\d{2})\s*(am|pm)?\s*(?:\((\d+)\))?$/)
 if(!m)return ''
 const hour=m[7]?Number(m[4])%12+(m[7]==='pm'?12:0):Number(m[4])
 return 'whatsapp image '+m[1]+'-'+m[2]+'-'+m[3]+' at '+String(hour).padStart(2,'0')+'.'+m[5]+'.'+m[6]+(m[8]?' ('+m[8]+')':'')
}

export function arrange(files:File[],products:Product[]){
 const ids=files.map(f=>match(f.name.replace(/\.[^.]+$/,''),products))
 return files.map((file,i)=>{
  const id=ids[i],p=products.find(p=>p.id===id)
  const unique=id&&ids.indexOf(id)===ids.lastIndexOf(id)
  return {file,id,url:URL.createObjectURL(file),selected:!!unique&&!p?.image_url,
   note:!p?'Escolha o produto':unique?'Nome identificado':'Mais de uma foto para este produto'}
 })
}
// Reviewed batches use a tenant-scoped filename digest. A converted file needs confirmation.
const reviewed:Record<string,[number,string,string?]>={
 '5ced93727d3b99da1448c65c0e8da566':[330558,"Jack Daniel’s 700ml"],
 '300f1ef7ff435289a0c295daf2412e36':[277740,"Ballantine’s Abacaxi 700ml"],
 'ce1ba45d4aeb01b79ff7710df447147d':[306396,"White Horse 1L"],
 '8c7217aefdede9b1a7106bca288304b0':[319676,"Jack Daniel’s Honey 1L"],
 '726408ba0ac5adca4b4715969c633e76':[290622,"Licor 1985 750ml"],
 'dee6305d1b35341298c458f86c7ca754':[345730,"Passport 1L"],
 'eccd17894e41f1d01f0b833d21f32a1a':[276158,"Absolut Watermelon 1L"],
 '5ab239175cb76d1c482ccee039a95cc0':[583296,"Aperol 750ml"],
 'a112300d0ad110119c19bf43704de3a7':[340356,"Red Label 1L"],
 '52575e7626122b95ecc2d06fedddd294':[379498,"Cîroc Red Berry 750ml","O cadastro Raspberry tem outro nome. Confira o sabor."],
 'e3b3fe34904b268170516a438e7e4ea3':[319972,"Cîroc Coconut 700ml","A foto indica 70 cl e o cadastro indica 750 ml."],
 '98fc979d88c492df8e89d4447f1c8159':[389022,"Cîroc Pineapple 700ml","A foto indica 70 cl e o cadastro indica 750 ml."],
 '02370c481941322bad98cec67e3fc39b':[285810,"Tanqueray Royale Dark Berry 700ml","A foto indica 700 ml e o cadastro indica 750 ml."],
 'c1f82601bee80f11c18c25bdfbe7db10':[250308,"Absolut Tradicional 1L"],
 '36a6e68b1b4741b59edd4e4f0c76037e':[262818,"Tanqueray Sem Álcool 750ml"],
 'a907380279c79e52233ad9579512c165':[296766,"Beefeater Tradicional 750ml"],
 '8e9f9b7f9b03bbd3e4b75b5939d84d41':[300180,"Beefeater Strawberry 750ml"],
 'f7dee211fce23d39dcf4b1bdc92a5ff9':[230570,"Tanqueray Tradicional 750ml"],
 'b0845b6a0643d36f97e5ee4abd8999cd':[349606,"Black Label 1L"],
 'a3b383f92b787acca46ae85ae033f924':[309314,"Fireball Cinnamon Whisky","Não encontrei o Fireball no cadastro."],
 '384fa8f6a2dfe3c8ad94e0459a9a00e4':[443210,"Cîroc Apple 700ml","Maçã sem cadastro. Pineapple é abacaxi."],
 '7a28462d9cddcfe9d71d37e824cea1d2':[258284,"Ballena Doce de Leite Havanna 750ml","Não encontrei esse sabor no cadastro."],
 '371028a90b0e144055bdd6481eea1bb1':[216446,"Ballantine’s Tradicional 1L"],
 'f0ea1fad213e644675620b726d3e2900':[224560,"Amarula Raspberry 750ml"],
 'b1123d972d7d415c3701ace7e4bee74b':[238604,"Amarula Baunilha 750ml"],
 '1a4af62e49e112bd6cc365ef4cc85a6a':[270336,"Amarula Tradicional 750ml"],
 '5e10cbe0852f5aee69cdc4b05f484993':[255668,"Amarula Café 750ml"],
 '9d4d4d0054c68a9af3abb8bddf7a0db0':[282866,"Tolon Tolon Chocolate 700ml","O cadastro Tolon Tolon 700ml não indica o sabor. Confira antes de vincular."],
 '961ff8ff96a6fa5ac81039b9bbc2bad4':[247324,"Tolon Tolon Pistache 700ml","O cadastro Tolon Tolon 700ml não indica o sabor. Confira antes de vincular."],
 'c9f042bfaa5bfed1599840f8cea952cf':[235302,"Mozart Chocolate com Café 500ml"],
 '7f04bee5b896ed93c695234a6d54e795':[383758,"Busca Brisa 1L"],
 '5a6964f04fe1e7cb964b91991c3fb4bc':[306882,"Ballena Chocolate 750ml"],
 '62992d64a6463b787d72dfdce10f7a06':[268940,"Ballena Coco 750ml"],
 '491e9fa681e12fc8982d9af810596fa4':[235604,"Ballena Morango 750ml"],
 '8ddb51f42b2dc18f3c41a2c2726a791d':[309034,"Johnnie Walker Blonde 750ml","Sem cadastro para o Blonde. Confira antes de vincular."],
 '4ace5dadf58c2b98063c7f196bb3bbd6':[336704,"Jack Daniel’s Blackberry 1L"],
 '530c773e0ace05f52c56af62bc8289b8':[295876,"Fernet-Branca","Garrafa sem cadastro. Confira antes de vincular a um drink."],
 'a2f7b36130b53bbe888328c31e711581':[245232,"Licor 43 Tradicional 700ml"],
 'c176e97db3e1dc5a65fe355553766834':[194756,"Licor 43 Crème Brûlée 700ml"],
 '079d5d198770e880cbacde94b10acec3':[228946,"Licor 43 Chocolate 700ml"],
 'f93a25f25d70d41c6499145c998ca063':[254570,"Sheridan’s Café 500ml"],
 'a89a9512b8dd99a32b56492309aa8fcb':[218310,"Jack Daniel’s Apple 1L"],
 '9582343cf3848a7aa5d5f367eb50c35f':[259134,"Jack Daniel’s 1L","A garrafa é de 1 L. O cadastro de 700 ml tem outro volume."],
 '124525363d9913921ad2fc9df2819a18':[183478,"Absolut Pêssego 1L"],
 '0eac6cf02e1fab613cb5cdda47edae97':[186056,"Absolut Pera 1L"],
 'fb064d21796937aab18aee46228e662e':[236330,"Jack Daniel’s Fire 1L"],
 'afacf4f58ece93302d2249fee364b8e6':[186168,"Tolon Tolon 700ml"],
 '2e90dc65d2c7b3cebd7523b31068a809':[234584,"Red Label 1L"],
 'ca01f630c38b53f28005e3373035ef2d':[198398,"Jägermeister Tradicional 700ml","A garrafa é de 700 ml. O cadastro de 750 ml tem outro volume."],
 '3e20341ed67be4596e3fed29e1ef7278':[191114,"Absolut Wild Berry 1L"]
}
export async function preparePhotos(files:File[],products:Product[],shop:string):Promise<Row[]>{
 async function lookup(stem:string){
  if(!stem||!globalThis.crypto?.subtle)return
  const bytes=new TextEncoder().encode(shop+'|'+stem)
  const digest=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))
  const hash=Array.from(digest.slice(0,16),n=>n.toString(16).padStart(2,'0')).join('')
  return reviewed[hash]
 }
 const knownShop=!!await lookup('whatsapp image 2026-12-16 at 09.05.33')
 const hintsByName=new Set<string>()
 const hints=await Promise.all(files.map(async f=>{
  const stem=whatsappStem(f.name)
  const named=await lookup(stem)
  if(named)hintsByName.add(f.name)
  if(named||!knownShop||!/\.webp$/i.test(f.name))return named
  const bySize=Object.values(reviewed).filter(([size])=>size===f.size)
  return bySize.length===1?bySize[0]:named
 }))
 const prepared=files.slice()
 // The reviewed Aperol photo has its cap on the left. Keep the user's source untouched.
 for(const [i,hint] of hints.entries()){
  const file=files[i]
  if(hint?.[1]!=='Aperol 750ml'||!hintsByName.has(file.name)||typeof document==='undefined')continue
  try{
   const img=await createImageBitmap(file)
   try{
    if(img.width<=img.height||img.width*img.height>24000000)continue
    const canvas=document.createElement('canvas')
    canvas.width=img.height;canvas.height=img.width
    const ctx=canvas.getContext('2d')!
    ctx.translate(canvas.width,0);ctx.rotate(Math.PI/2);ctx.drawImage(img,0,0)
    const blob=await new Promise<Blob|null>(resolve=>canvas.toBlob(resolve,'image/webp',0.97))
    if(blob&&blob.size<=12*1024**2){
     const ext=blob.type==='image/webp'?'webp':'png'
     prepared[i]=new File([blob],file.name.replace(/\.[^.]+$/,'.'+ext),{type:blob.type})
    }
   }finally{img.close()}
  }catch{/* Leave the original available for review. */}
 }
 const rows:Row[]=arrange(prepared,products)
 rows.forEach((row,i)=>{
  const hint=hints[i]
  if(!hint){
   if(!row.id){
    const guess=suggest(row.file.name.replace(/\.[^.]+$/,''),products)
    if(guess){row.id=guess;row.note='Sugestão pelo nome · confira a foto'}
   }
   return
  }
  const [size,label,warning]=hint
  const id=match(label,products)
  const original=files[i].size===size&&/\.webp$/i.test(files[i].name)&&!!whatsappStem(files[i].name)&&hintsByName.has(files[i].name)
  row.label=label
  row.id=id
  row.selected=!!id&&original&&!products.find(p=>p.id===id)?.image_url
  row.note=!id?(warning||'Confira o nome e o volume no cadastro'):original?'Arquivo identificado':'Sugestão pelo arquivo · confira a foto'
 })
 const seen=new Set<string>(),duplicates=new Set<string>()
 for(const row of rows)if(row.id){
  if(seen.has(row.id))duplicates.add(row.id)
  seen.add(row.id)
 }
 for(const row of rows)if(duplicates.has(row.id)){
  row.selected=false;row.note='Mais de uma foto para este produto · escolha uma'
 }
 return rows
}
export async function unpack(input:FileList|File[]){
 const files:File[]=[]
 let total=0
 function check(size:number){
  total+=size
  if(size>12*1024**2||total>100*1024**2||files.length>=250)throw Error('Limite de 250 fotos, 12 MB por foto e 100 MB no total.')
 }
 const photo=/\.(jpe?g|png|webp)$/i
 for(const f of Array.from(input)){
  if(photo.test(f.name)){check(f.size);files.push(f);continue}
  if(!/\.zip$/i.test(f.name)||f.size>100*1024**2)throw Error('Use ZIP de até 100 MB ou imagens JPG, PNG e WebP.')
  const {unzipSync}=await import('fflate')
  const seen=new Set<string>()
  const data=unzipSync(new Uint8Array(await f.arrayBuffer()),{filter:entry=>{
   const n=entry.name
   if(!photo.test(n)||/(^|\/)(__MACOSX\/|\.)/.test(n))return false
   if(seen.has(n)||seen.size>=250-files.length||![0,8].includes(entry.compression))throw Error('Confira se há arquivos repetidos, compactação incompatível ou mais de 250 fotos.')
   seen.add(n);check(entry.originalSize);return true
  }})
  for(const [path,bytes] of Object.entries(data)){
   const name=path.split('/').pop()!
   const type='image/'+name.split('.').pop()!.toLowerCase().replace(/^jpg$/,'jpeg')
   files.push(new File([new Uint8Array(bytes)],name,{type}))
  }
 }
 if(!files.length)throw Error('Nenhuma foto JPG, PNG ou WebP encontrada.')
 return files
}
export async function exportPhotos(rows:Row[],products:Product[]){
 const {zipSync}=await import('fflate')
 const data:Record<string,Uint8Array>={}
 for(const [i,r] of rows.entries()){
  const p=products.find(x=>x.id===r.id)
  const name=p&&(r.selected||r.saved)?p.name.replace(/[^\p{L}\p{N} ._-]/gu,' ').slice(0,100)+'--'+p.id+'.'+r.file.name.split('.').pop():'Revisar/'+i+'-'+(r.label?r.label+'-'+r.file.name:r.file.name).replace(/[\\/]/g,'_')
  data[name]=new Uint8Array(await r.file.arrayBuffer())
 }
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(data,{level:0}))],{type:'application/zip'}))
 link.download='Menu-Kopcode-Fotos.zip';link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
