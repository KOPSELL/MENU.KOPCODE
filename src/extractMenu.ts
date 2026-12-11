export type Entry={name:string;price:string;category:string;description:string;selected:boolean}
export function extractMenu(text:string){
 const items:Entry[]=[]
 let category='Cardápio', pending=''
 for(const raw of text.split(/\r?\n/)){
  const line=raw.trim().replace(/\s+/g,' ')
  if(!line||/^(cardápio|menu|telefone|whats|pix|contato|www\.|@|tel:)/i.test(line))continue
  const price=line.match(/(?:R\s*\$\s*|\$\s*|\s+|[.…:–-]{2,}|^)(\d{1,5})(?:[,.]\s*(\d{2}))?\s*$/i)
  if(price){
   const name=(line.slice(0,price.index).replace(/[\s.$…:–—“”‘’"-]+$/,'').replace(/^[•*–-]\s*/,'')||pending).trim()
   if(!/[a-zÀ-ÿ]/i.test(name))continue
   items.push({name,category,price:price[1]+','+(price[2]||'00'),description:'',selected:true})
   pending=''
  }else if(/^(a[çc]a[ií]s?|porções|pizzas|doces|sucos|bebidas|salgados|cafés|lanches|combos|sobremesas|sorvetes|hambúrgueres|adicionais|bolos|pratos|vitaminas|tapiocas|pastéis|marmitas)\s*:?$/i.test(line)||line.endsWith(':')){
   category=line.replace(/:$/,'');pending=''
  }else if(items.length&&(/[,;]/.test(line)||line.length>42)){
   items[items.length-1].description+=(items[items.length-1].description?' ':'')+line
  }else pending=line
 }
 return items
}