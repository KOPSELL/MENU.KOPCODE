import {key,type Item} from './matchDescriptions'
export type Product=Item & {image_url:string|null}
export type Row={file:File;url:string;id:string;selected:boolean;note:string;saved?:boolean}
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
export function arrange(files:File[],products:Product[]){
 const ids=files.map(f=>match(f.name.replace(/\.[^.]+$/,''),products))
 return files.map((file,i)=>{
  const id=ids[i],p=products.find(p=>p.id===id)
  const unique=id&&ids.indexOf(id)===ids.lastIndexOf(id)
  return {file,id,url:URL.createObjectURL(file),selected:!!unique&&!p?.image_url,
   note:!p?'Escolha o produto':unique?'Nome identificado':'Mais de uma foto para este produto'}
 })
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
  const name=p&&(r.selected||r.saved)?p.name.replace(/[^\p{L}\p{N} ._-]/gu,' ').slice(0,100)+'--'+p.id+'.'+r.file.name.split('.').pop():'Revisar/'+i+'-'+r.file.name.replace(/[\\/]/g,'_')
  data[name]=new Uint8Array(await r.file.arrayBuffer())
 }
 const link=document.createElement('a')
 link.href=URL.createObjectURL(new Blob([new Uint8Array(zipSync(data,{level:0}))],{type:'application/zip'}))
 link.download='Menu-Kopcode-Fotos.zip';link.click()
 setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
