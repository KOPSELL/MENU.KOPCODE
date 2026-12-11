export type Entry={name:string;price:string;category:string;description:string;selected:boolean}
export const categoryKey=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')
const headings:Record<string,string>={
 pizza:'Pizzas',pizzas:'Pizzas','pizza menu':'Pizzas','pizza flavors':'Pizzas','sabores de pizza':'Pizzas','sabores tradicionais':'Pizzas tradicionais','traditional pizzas':'Pizzas tradicionais','classic pizzas':'Pizzas tradicionais','special pizzas':'Pizzas especiais','specialty pizzas':'Pizzas especiais','sweet pizzas':'Pizzas doces','savory pizzas':'Pizzas salgadas',
 drinks:'Bebidas',beverages:'Bebidas','soft drinks':'Refrigerantes',sodas:'Refrigerantes',bebidas:'Bebidas',refrigerantes:'Refrigerantes',sucos:'Sucos',juices:'Sucos',cocktails:'Drinks',cafes:'Cafés',coffee:'Cafés',coffees:'Cafés',
 burgers:'Hambúrgueres',hamburgers:'Hambúrgueres',hamburgueres:'Hambúrgueres',lanches:'Lanches',sandwiches:'Sanduíches',sanduiches:'Sanduíches',snacks:'Lanches',combos:'Combos',
 acai:'Açaí',acais:'Açaí','acai bowls':'Açaí',bowls:'Bowls',sorvetes:'Sorvetes','ice cream':'Sorvetes',gelatos:'Gelatos',milkshakes:'Milkshakes',vitaminas:'Vitaminas',smoothies:'Smoothies',
 desserts:'Sobremesas',sobremesas:'Sobremesas',doces:'Doces',sweets:'Doces',cakes:'Bolos',bolos:'Bolos',salgados:'Salgados',padaria:'Padaria',breads:'Pães',paes:'Pães',
 'side dishes':'Acompanhamentos',sides:'Acompanhamentos',acompanhamentos:'Acompanhamentos',porcoes:'Porções',appetizers:'Entradas',entradas:'Entradas',starters:'Entradas',saladas:'Saladas',salads:'Saladas',pratos:'Pratos',marmitas:'Marmitas','main courses':'Pratos principais','main dishes':'Pratos principais',tapiocas:'Tapiocas',pasteis:'Pastéis',adicionais:'Adicionais',extras:'Adicionais',toppings:'Adicionais',complementos:'Complementos',molhos:'Molhos',sauces:'Molhos'
}
const readable=(s:string)=>s===s.toUpperCase()?s.charAt(0).toLocaleUpperCase('pt-BR')+s.slice(1).toLocaleLowerCase('pt-BR'):s
function heading(line:string,next:string){
 const clean=line.replace(/^[\s*•\-–—:|]+|[\s*•\-–—:|]+$/g,'').trim()
 const key=categoryKey(clean)
 if(headings[key])return headings[key]
 if(!clean||clean.length>80||/\d|[,$!?]|^r\s*\$/i.test(clean))return ''
 // Descriptive section headings, including Portuguese and English.
 if(/^(?:pizzas?|bebidas|refrigerantes|sucos|lanches|hamburgueres|sanduiches|acai|acais|porcoes|sobremesas|doces|sorvetes|cafes|bolos|salgados|combos|marmitas|pratos|adicionais|pizzas? |burgers?|drinks|desserts|beverages|salads|sandwiches|coffees)\s+\p{L}[\p{L}\s-]*$/iu.test(key)&& !/^\s*(?:R\s*\$|\$)?\s*\d+[,.]\d{2}\s*$/.test(next))return readable(clean)
 // Avoid treating a product name followed by its price as a category.
 if(/:\s*$/.test(line)|| (clean.length>=3&&clean.split(/\s+/).length<=5&&clean===clean.toUpperCase()&&/\p{L}/u.test(clean)&& /\p{L}.*\d+[,.]\s*\d{2}/u.test(next)))return readable(clean)
 return ''
}
function inferred(name:string,context:string){
 const n=categoryKey(name)
 if(/\b(?:soda|lemonade|iced\s*tea|water|sparkling water|refrigerante|coca[\s-]?cola|pepsi|sprite|fanta|guarana|agua|suco|juice|cerveja|beer|cha gelado|energetico)\b/.test(n))return 'Bebidas'
 if(/\b(?:cappuccino|capuccino|espresso|cafe|coffee|latte)\b/.test(n))return 'Cafés'
 if(/\b(?:pizza|margherita|marguerita|pepperoni|hawaiian|four cheese|meat lover|capricciosa|bbq chicken|quatro queijos|calabresa|portuguesa|frango com catupiry)\b/.test(n)&&(/\bpizz/.test(context)||/\bpizza\b/.test(n)))return 'Pizzas'
 if(/\b(?:pizza|pizzaria)\b/.test(context)&&/^(?:veggie|vegetarian|vegetariana|cheese|cheese pizza|napolitana)\b/.test(n))return 'Pizzas'
 if(/\b(?:hamburguer|burger|cheeseburger|smash|xis|x-salada|x-bacon)\b/.test(n))return 'Lanches'
 if(/\b(?:acai|acais)\b/.test(n))return 'Açaí'
 if(/\b(?:brownie|brigadeiro|pudim|mousse|bolo|cake|cheesecake|torta doce)\b/.test(n))return 'Doces'
 if(/\b(?:batata frita|french fries|fries|onion rings)\b/.test(n))return 'Porções'
 if(/\b(?:sorvete|ice cream|gelato)\b/.test(n))return 'Sorvetes'
 return 'Cardápio'
}
export function extractMenu(text:string){
 const context=categoryKey(text)
 const items:Entry[]=[]
 let category='Cardápio', pending=''
 // Some menus put products from two columns on the same OCR line.
// Split only after an explicit money value with cents when another value follows.
 const lines=text.split(/\r?\n/).flatMap(raw=>{
  const prices=[...raw.matchAll(/(?:\bR\s*\$\s*|\$\s*|\s+)(\d{1,5})[,.]\s*\d{2}(?!\d)/gi)]
  if(prices.length<2)return [raw]
  const parts:string[]=[]
  let start=0
  for(const p of prices){
   const end=p.index!+p[0].length
   parts.push(raw.slice(start,end));start=end
  }
  if(raw.slice(start).trim())parts.push(raw.slice(start))
  return parts
 })
 for(let index=0;index<lines.length;index++){
  const raw=lines[index]
  const next=lines.slice(index+1).find(x=>x.trim())?.trim()||''
  const line=raw.trim().replace(/\s+/g,' ').replace(/\bR\s*[S§]\s*(?=\d)/gi,'R$ ').replace(/(\d)[,·]\s*(\d{2})\s*$/,'$1,$2')
  if(!line||/^(?:cardápio|menu)\s*:?$|^(?:telefone|whats|pix|contato|www\.|@|tel:)/i.test(line))continue
  const price=line.match(/(?:\bR\s*\$\s*|\$\s*|\s+|[.…:–-]{2,}|^)(\d{1,5})(?:[,.]\s*(\d{2}))?\s*$/i)
  if(price){
   const name=(line.slice(0,price.index).replace(/[\s.$…:–—“”‘’"-]+$/,'').replace(/^[•*–-]\s*/,'')||pending).trim()
   if(!/[a-zÀ-ÿ]/i.test(name))continue
   const guess=inferred(name,context)
   items.push({name,category:category==='Cardápio'||(categoryKey(category).startsWith('pizza')&&guess==='Bebidas')?guess:category,price:price[1]+','+(price[2]||'00'),description:'',selected:true})
   pending=''
  }else if(heading(line,next)){
   category=heading(line,next);pending=''
  }else if(items.length&&(/[,;]/.test(line)||line.length>42)){
   items[items.length-1].description+=(items[items.length-1].description?' ':'')+line
  }else pending=line
 }
 return items
}