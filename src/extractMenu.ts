export type Entry={name:string;price:string;category:string;description:string;selected:boolean}
export const categoryKey=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').trim().toLowerCase().replace(/\s+/g,' ')
const headings:Record<string,string>={
 xis:'Xis',pizza:'Pizzas',pizzas:'Pizzas','pizza menu':'Pizzas','pizza flavors':'Pizzas','sabores de pizza':'Pizzas','sabores tradicionais':'Pizzas tradicionais','traditional pizzas':'Pizzas tradicionais','classic pizzas':'Pizzas tradicionais','special pizzas':'Pizzas especiais','specialty pizzas':'Pizzas especiais','sweet pizzas':'Pizzas doces','savory pizzas':'Pizzas salgadas',
 drinks:'Bebidas',beverages:'Bebidas','soft drinks':'Refrigerantes',sodas:'Refrigerantes',bebidas:'Bebidas',refrigerantes:'Refrigerantes',sucos:'Sucos',juices:'Sucos',cocktails:'Drinks',cafes:'Cafés',coffee:'Cafés',coffees:'Cafés',
 burgers:'Hambúrgueres',hamburgers:'Hambúrgueres',hamburgueres:'Hambúrgueres',lanches:'Lanches',sandwiches:'Sanduíches',sanduiches:'Sanduíches',snacks:'Lanches',combos:'Combos',
 acai:'Açaí',acais:'Açaí','acai bowls':'Açaí',bowls:'Bowls',sorvetes:'Sorvetes','ice cream':'Sorvetes',gelatos:'Gelatos',milkshakes:'Milkshakes',vitaminas:'Vitaminas',smoothies:'Smoothies',
 desserts:'Sobremesas',sobremesas:'Sobremesas',doces:'Doces',sweets:'Doces',cakes:'Bolos',bolos:'Bolos',salgados:'Salgados',padaria:'Padaria',breads:'Pães',paes:'Pães',
 'side dishes':'Acompanhamentos',sides:'Acompanhamentos',acompanhamentos:'Acompanhamentos',porcoes:'Porções',appetizers:'Entradas',entradas:'Entradas',starters:'Entradas',saladas:'Saladas',salads:'Saladas',pratos:'Pratos',marmitas:'Marmitas','main courses':'Pratos principais','main dishes':'Pratos principais',tapiocas:'Tapiocas',pasteis:'Pastéis','pastel doce':'Pastéis doces','pasteis doces':'Pastéis doces','pasteis salgados':'Pastéis','xis familia':'Xis família','x familia':'Xis família',adicionais:'Adicionais',extras:'Adicionais',toppings:'Adicionais',complementos:'Complementos',molhos:'Molhos',sauces:'Molhos'
}
Object.assign(headings,{'pratos feitos':'Pratos feitos','pratos executivos':'Pratos executivos','pratos principais':'Pratos principais','prato do dia':'Prato do dia','pratos do dia':'Pratos do dia',massas:'Massas',carnes:'Carnes',aves:'Aves',peixes:'Peixes',grelhados:'Grelhados',guarnicoes:'Guarnições',omeletes:'Omeletes',risotos:'Risotos',sopas:'Sopas',caldos:'Caldos','menu infantil':'Menu infantil'})
export function menuSection(text:string,known:string[]){
 const key=categoryKey(text.replace(/^[\s•*-]+|[\s:•*-]+$/g,''))
 return known.find(k=>categoryKey(k)===key)||headings[key]||''
}
export function itemSection(name:string){
 const key=categoryKey(name)
 if(/^porc(?:ao|oes)\b/.test(key))return 'Porções'
 if(/^(?:xis|x)(?:\s|-)/.test(key))return /\bfamilia\b/.test(key)?'Xis família':'Xis'
 if(/^past(?:el|eis)\b/.test(key))return 'Pastéis'
 if(/^pizza\b/.test(key))return 'Pizzas'
 if(/\b(?:coca[ -]?cola|refrigerante|guarana|suco|cerveja|chopp|chope|agua mineral|energetico|fanta|sprite|pepsi|drink|coquetel)\b/.test(key))return 'Bebidas'
 if(/^hamburguer\b/.test(key))return 'Hambúrgueres'
 if(/^combo\b/.test(key))return 'Combos'
 return 'Cardápio'
}
export const weightLine=/^[^\p{L}\d]*(\d+(?:[.,]\d+)?\s*(?:g|kg|ml|l))\s*$/iu
function noise(value:string){
 const key=categoryKey(value)
 return /^(?:telefone|whats(?:app)?|pix|contato|www\.|@|tel\b|cep\b|faca seu pedido|peca agora|pedidos? pelo|delivery\b|endereco\b|horario\b|instagram\b|taxa de entrega|frete\b|aceitamos|formas de pagamento|siga|disque|ligue|aberto\b|fechado\b|pagina\b|cardapio\b|menu\b)/i.test(key)||/^\(?\d{2}\)?[\s-]*9?\d{4}[\s-]?\d{4}$/.test(value)
}
function plausibleName(name:string){
 const words=name.match(/\p{L}+/gu)||[]
 return words.some(w=>w.length>=2&&/[aeiouáéíóúãõâêôà]/i.test(w))&&words.filter(w=>w.length===1).length<=3&&!/[|{}<>_=]/.test(name)&&name.length<=150&&!noise(name)
}
const tidy=(name:string)=>name.replace(/^[•*·,;|!\s–—-]+|[\s.…:–—-]+$/g,'').replace(/\s+/g,' ').trim()
function itemName(name:string,category:string){
 const key=categoryKey(name),section=categoryKey(category)
 if(/^x(?:\s|-)/i.test(name))name=name.replace(/^x(?:\s|-)+/i,'Xis ')
 if(section==='pasteis doces'&&!/^pastel\b/.test(key))return 'Pastel de '+name
 if(section==='pasteis'&&!/^pastel\b/.test(key))return 'Pastel de '+name
 if(section==='xis familia'&&!/^(xis|x)\b/.test(key))return 'Xis família '+name
 return name
}
export function extractMenu(text:string,known:string[]=[]){
 const items:Entry[]=[]
 let category='Cardápio',pending='',weight=''
 const lines=text.split(/\r?\n/).map(l=>l.trim()).filter(Boolean)
 for(const [i,raw] of lines.entries()){
  const line=raw.replace(/\bR\s*[S§]\s*(?=\d)/gi,'R$ ').replace(/\bR\s*\$\s*/gi,'R$ ').trim()
  if(noise(line)){pending='';weight='';continue}
  const portionWeight=line.match(weightLine)
  if(portionWeight&&pending){weight=portionWeight[1];continue}
  // Explicit currency can appear several times on one OCR line.
  const explicit=[...line.matchAll(/(?:R\s*\$|\$)\s*(\d{1,4})(?:[,.]\s*(\d{2}))?(?!\d)/gi)]
  const last=line.match(/(?:[\s.…:–—-]+|^)(\d{1,4})[,.]\s*(\d{2})\s*$/)
  const integer=line.match(/(?:[\s.…:–—-]+|^)(\d{1,4})\s*$/)
  const prices=explicit.length?explicit:last?[last]:integer?[integer]:[]
  if(prices.length){
   let offset=0
   for(const price of prices){
    const name=tidy(line.slice(offset,price.index)||pending)
    const description=name===pending?weight:''
    offset=(price.index||0)+price[0].length
    if(!plausibleName(name)||/\d+[,.]\s*\d{2}/.test(name)||Number(price[1]+'.'+(price[2]||'00'))<=0)continue
    if(!price[2]&&!explicit.length&&/\b(?:rua|avenida|mesa|serve|codigo|pagina|cep|ml|kg|g)\b/i.test(name))continue
    const inferred=itemSection(name)
    const section=category==='Cardápio'?inferred:category
    items.push({name:itemName(name,section),price:price[1]+','+(price[2]||'00'),category:section,description,selected:!!price[2]||explicit.length>0})
   }
   pending='';weight='';continue
  }
  const section=menuSection(line,known)
  if(section&&!/^(?:R\s*\$|\$)?\s*\d+(?:[,.]\d{2})?$/.test(lines[i+1]||'')){category=section;pending='';weight='';continue}
  weight=''
  pending=plausibleName(line)?tidy(line):''
  if(items.length&&pending&&/[,;]/.test(line)&&!/\d/.test(line))items[items.length-1].description=line
 }
 return items
}
