export type Entry={name:string;price:string;category:string;description:string;selected:boolean}
export const categoryKey=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')
const headings:Record<string,string>={
 xis:'Xis',pizza:'Pizzas',pizzas:'Pizzas','pizza menu':'Pizzas','pizza flavors':'Pizzas','sabores de pizza':'Pizzas','sabores tradicionais':'Pizzas tradicionais','traditional pizzas':'Pizzas tradicionais','classic pizzas':'Pizzas tradicionais','special pizzas':'Pizzas especiais','specialty pizzas':'Pizzas especiais','sweet pizzas':'Pizzas doces','savory pizzas':'Pizzas salgadas',
 drinks:'Bebidas',beverages:'Bebidas','soft drinks':'Refrigerantes',sodas:'Refrigerantes',bebidas:'Bebidas',refrigerantes:'Refrigerantes',sucos:'Sucos',juices:'Sucos',cocktails:'Drinks',cafes:'Cafés',coffee:'Cafés',coffees:'Cafés',
 burgers:'Hambúrgueres',hamburgers:'Hambúrgueres',hamburgueres:'Hambúrgueres',lanches:'Lanches',sandwiches:'Sanduíches',sanduiches:'Sanduíches',snacks:'Lanches',combos:'Combos',
 acai:'Açaí',acais:'Açaí','acai bowls':'Açaí',bowls:'Bowls',sorvetes:'Sorvetes','ice cream':'Sorvetes',gelatos:'Gelatos',milkshakes:'Milkshakes',vitaminas:'Vitaminas',smoothies:'Smoothies',
 desserts:'Sobremesas',sobremesas:'Sobremesas',doces:'Doces',sweets:'Doces',cakes:'Bolos',bolos:'Bolos',salgados:'Salgados',padaria:'Padaria',breads:'Pães',paes:'Pães',
 'side dishes':'Acompanhamentos',sides:'Acompanhamentos',acompanhamentos:'Acompanhamentos',porcoes:'Porções',appetizers:'Entradas',entradas:'Entradas',starters:'Entradas',saladas:'Saladas',salads:'Saladas',pratos:'Pratos',marmitas:'Marmitas','main courses':'Pratos principais','main dishes':'Pratos principais',tapiocas:'Tapiocas',pasteis:'Pastéis',adicionais:'Adicionais',extras:'Adicionais',toppings:'Adicionais',complementos:'Complementos',molhos:'Molhos',sauces:'Molhos'
}
Object.assign(headings,{'pratos feitos':'Pratos feitos','pratos executivos':'Pratos executivos','pratos principais':'Pratos principais','prato do dia':'Prato do dia','pratos do dia':'Pratos do dia',massas:'Massas',carnes:'Carnes',aves:'Aves',peixes:'Peixes',grelhados:'Grelhados',guarnicoes:'Guarnições',omeletes:'Omeletes',risotos:'Risotos',sopas:'Sopas',caldos:'Caldos','menu infantil':'Menu infantil'})
export function menuSection(text:string,known:string[]){
 const key=categoryKey(text.replace(/^[\s•*-]+|[\s:•*-]+$/g,''))
 return known.find(k=>categoryKey(k)===key)||headings[key]||''
}
export function itemSection(name:string){
 const key=categoryKey(name)
 return /^porc(?:ao|oes)\b/.test(key)?'Porções':/^xis\b/.test(key)?'Xis':'Cardápio'
}
export const weightLine=/^[^\p{L}\d]*(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l))\s*$/iu
function plausibleName(name:string){
 const words=name.match(/\p{L}+/gu)||[]
 return words.some(w=>w.length>=3&&/[aeiouáéíóúãõâêôà]/i.test(w))&&words.filter(w=>w.length===1).length<=2&& !/[|{}<>_=]/.test(name)&&name.length<=150
}
export function extractMenu(text:string,known:string[]=[]){
 const items:Entry[]=[]
 const sections=new Map([...Object.entries(headings),...known.map(n=>[categoryKey(n),n] as const)])
 let category='Cardápio',pending='',weight=''
 const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
 for(const [i,raw] of lines.entries()){
  const line=raw.replace(/\bR\s*[S§]\s*(?=\d)/gi,'R$ ').trim()
  if(/^(?:telefone|whats|pix|contato|www\.|@|tel:|cep\b)/i.test(line)){pending='';continue}
  const price=line.match(/(?:R\s*\$\s*|\$\s*|[\s.…:–-]+|^)(\d{1,4})(?:[,.]\s*(\d{2}))?\s*$/i)
  const portionWeight=line.match(weightLine)
  if(portionWeight&&pending){weight=portionWeight[1];continue}
  if(price){
   const name=(line.slice(0,price.index).replace(/^[•*\s–-]+|[\s.…:–—-]+$/g,'')||pending).trim()
   const description=name===pending?weight:''
   pending='';weight=''
   if(!plausibleName(name)||/\d+[,.]\s*\d{2}/.test(name)||Number(price[1]+'.'+(price[2]||'0'))<=0)continue
   if(!price[2]&&!price[0].includes('$')&&/\b(?:rua|avenida|mesa|serve|codigo|pagina|cep)\b/i.test(name))continue
   items.push({name,price:price[1]+','+(price[2]||'00'),category:category==='Cardápio'?itemSection(name):category,description,selected:!!price[2]||price[0].includes('$')})
   continue
  }
  const section=sections.get(categoryKey(line.replace(/^[\s•*-]+|[\s:•*-]+$/g,'')))
  if(section&&!/^(?:R\s*\$|\$)?\s*\d+(?:[,.]\d{2})?$/.test(lines[i+1]||'')){category=section;pending='';continue}
  weight=''
  pending=plausibleName(line)?line:''
  if(items.length&&pending&&/[,;]/.test(line)&&!/\d/.test(line))items[items.length-1].description=line
 }
 return items
}
