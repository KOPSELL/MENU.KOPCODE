import {extractMenu,type Entry} from './extractMenu.ts'

export function parseList(text:string,known:string[]):Entry[]{
 const out:Entry[]=[]
 let free:string[]=[]
 let table=false
 const flush=()=>{if(free.length)out.push(...extractMenu(free.join('\n'),known));free=[]}
 for(const line of text.split(/\r?\n/)){
  if(/^\s*categoria[\s;]+(?:produto|nome)[\s;]+pre[cç]o\s*$/i.test(line)){flush();table=true;continue}
  const fields=line.split(line.includes(';')?';':'\t').map(s=>s.trim())
  if(fields.length===3&&(table||line.includes(';'))){
   const [category,name,value]=fields
   const price=value.replace(/^R\s*\$\s*/i,'').replace('.',',')
   if(category&&name&&/^\d{1,5}(?:,\d{2})?$/.test(price)&&Number(price.replace(',','.'))>0){
    flush()
    out.push({category,name,price,selected:true,description:''})
    continue
   }
  }
  free.push(line.replace(/\t/g,' '))
 }
 flush()
 return out
}
