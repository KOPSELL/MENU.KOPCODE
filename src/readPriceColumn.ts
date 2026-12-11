import {categoryKey,itemSection,menuSection,weightLine,type Entry} from './extractMenu'

type Word={text:string;confidence:number;bbox:{x0:number;y0:number;x1:number;y1:number}}
type Fragment={text:string;x:number;y:number;height:number;confidence:number}
const money=/^(?:R\s*[$S§]\s*|\$\s*)?(\d{1,4})[,.]\s*(\d{2})$/i
const variant=/^(mini|pequeno|médio|grande)\s*[:(]?\s*(?:R\$\s*)?\d+[,.]\d{2}\)?$/i

export function readPriceColumn(lines:{words:Word[]}[],width:number,known:string[]):Entry[]{
 const parts:Fragment[]=[]
 for(const line of lines){
  let group:Word[]=[]
  const flush=()=>{
   if(!group.length)return
   const top=Math.min(...group.map(w=>w.bbox.y0)),bottom=Math.max(...group.map(w=>w.bbox.y1))
   parts.push({text:group.map(w=>w.text).join(' ').trim(),x:group[0].bbox.x0,y:(top+bottom)/2,height:bottom-top,confidence:group.reduce((sum,w)=>sum+w.confidence,0)/group.length})
   group=[]
  }
  for(const word of [...(line.words||[])].sort((a,b)=>a.bbox.x0-b.bbox.x0)){
   if(!word.text.trim())continue
   if(group.length&&word.bbox.x0-group[group.length-1].bbox.x1>width*.065)flush()
   group.push(word)
  }
  flush()
 }
 parts.sort((a,b)=>a.y-b.y||a.x-b.x)
 const prices=parts.filter(p=>p.x>width*.48&&money.test(p.text))
 if(prices.length<2||prices.some(p=>Math.abs(p.x-prices[0].x)>width*.14))return []
 const titles:Fragment[]=[]
 for(const [index,price] of prices.entries()){
  // Some cards put the price near the bottom, well below the size and weight.
  const previousPrice=prices[index-1]
  const portionTitles=parts.filter(p=>itemSection(p.text)==='Porções'&&!menuSection(p.text,known)&&p.x<price.x&&p.y<=price.y+price.height&&(!previousPrice||p.y>previousPrice.y+previousPrice.height))
  if(portionTitles.length===1){titles.push(portionTitles[0]);continue}
  const candidates=parts.filter(p=>p.x<price.x-width*.22&&Math.abs(p.y-price.y)<Math.max(price.height,p.height)*2.4&&/\p{L}{2}/u.test(p.text)&&!/[;,]/.test(p.text)&&p.text.length<=65&&!titles.includes(p))
  candidates.sort((a,b)=>(Math.abs(a.y-price.y)-a.height*.9)-(Math.abs(b.y-price.y)-b.height*.9))
  if(!candidates.length)return []
  titles.push(candidates[0])
 }
 const result:Entry[]=[]
 for(const [i,title] of titles.entries()){
  const price=prices[i],end=titles[i+1]?.y??Infinity
  const body=parts.filter(p=>p.y>title.y+title.height*.45&&p.y<end-(titles[i+1]?.height??0)*.55&&p.confidence>=40&&((p.x<title.x+width*.18&&p.height<title.height*1.45)||variant.test(p.text))).sort((a,b)=>Number(variant.test(a.text))-Number(variant.test(b.text))||a.y-b.y).map(p=>variant.test(p.text)?'· '+p.text:p.text)
  const weights=parts.filter(p=>p.y>title.y&&p.y<end&&p.x>=title.x-width*.04&&p.x<price.x&&weightLine.test(p.text)).map(p=>p.text.match(weightLine)![1])
  const match=price.text.match(money)!
  const heading=parts.filter(p=>p.y<title.y&&p.x<price.x&&menuSection(p.text,known)).pop()
  const category=(heading&&menuSection(heading.text,known))||itemSection(title.text)
  result.push({name:title.text,description:itemSection(title.text)==='Porções'&&weights.length?weights.join(' '):body.join(' '),category:known.find(k=>categoryKey(k)===categoryKey(category))||(categoryKey(category)==='xis'?'Xis':category),price:match[1]+','+match[2],selected:title.confidence>=60&&price.confidence>=60})
 }
 return result
}
