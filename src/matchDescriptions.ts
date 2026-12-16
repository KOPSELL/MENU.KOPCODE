export type Item={id:string;name:string;description:string|null;restaurant_id:string;category_id:string|null;price:number}
export const key=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/[’‘]/g,"'").replace(/(\d)\s+(ml|kg|g|l)\b/g,'$1$2').replace(/\s+/g,' ').trim()
export function matchDescriptions(text:string,products:Item[]){
 const lines=text.trim().replace(/\r\n?/g,'\n').split('\n')
 const pairs=key(lines[0])==='produto;descricao'?lines.slice(1).filter(l=>l.trim()).map(l=>{const i=l.indexOf(';');return i>0?[l.slice(0,i),l.slice(i+1)]:[]}):lines.join('\n').split(/\n\s*\n/).map(s=>s.split('\n'))
 if(!pairs.length||pairs.length>200)throw Error('Escolha uma lista de 1 a 200 produtos.')
 return pairs.map((pair,i)=>{
  const [name,description]=pair.map(v=>v.trim())
  if(pair.length!==2||!name||!description||name.length>150||description.length>1000)throw Error('Confira o item '+(i+1)+'. Use o cabeçalho Produto;Descrição e uma linha por produto.')
  const matches=products.filter(p=>key(p.name)===key(name))
  const repeated=pairs.filter(x=>key(x[0]||'')===key(name)).length>1
  const target=matches.length===1?matches[0]:null
  return {name,description,id:target?.id||'',selected:!!target&&!target.description?.trim()&&!repeated,reason:repeated?'Repetido no arquivo':!matches.length?'Não encontrado':matches.length>1?'Mais de um produto com este nome':''}
 })
}
