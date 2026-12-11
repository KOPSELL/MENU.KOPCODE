import {createClient} from "https://esm.sh/@supabase/supabase-js@2.49.4"
const base=Deno.env.get('SUPABASE_URL')!
const db=createClient(base,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const site='https://menu.kopcode.com.br'
const headers={'Access-Control-Allow-Origin':site,'Access-Control-Allow-Headers':'authorization,apikey,x-client-info,content-type','Cache-Control':'no-store'}
const reply=(body:unknown,status=200)=>Response.json(body,{headers,status})
const prices={basic:3990,pro:5990,complete:8990}
Deno.serve(async req=>{
 if(req.method==='OPTIONS')return new Response('ok',{headers})
 if(req.method!=='POST')return reply({},405)
 try{
 const url=new URL(req.url)
 const body=await req.json()
 const token=Deno.env.get('MERCADO_PAGO_ACCESS_TOKEN')
 const mp={Authorization:'Bearer '+token,'Content-Type':'application/json'}
 if(url.searchParams.has('invoice')){
  if(!token)return reply({},503)
  if(body.type!=='payment')return reply({})
  const id=String(body.data?.id)
  if(!/^\d+$/.test(id))return reply({},400)
  const {data:bill}=await db.from('menu_payments').select('*').eq('id',url.searchParams.get('invoice')).single()
  if(!bill)return reply({},404)
  const res=await fetch('https://api.mercadopago.com/v1/payments/'+id,{headers:mp})
  if(!res.ok)return reply({},502)
  const p=await res.json()
  if(p.status!=='approved')return reply({})
  if(String(p.id)!==id||p.external_reference!==bill.id||p.currency_id!=='BRL'||Math.round(p.transaction_amount*100)!==bill.cents||p.live_mode!==true)return reply({},403)
  const {error}=await db.rpc('menu_credit',{invoice:bill.id,provider:id,amount:bill.cents})
  return reply({},error?500:200)
 }
 const jwt=req.headers.get('Authorization')?.replace(/^Bearer /i,'')
 if(!jwt)return reply({},401)
 const {data:{user}}=await db.auth.getUser(jwt)
 if(!user)return reply({},401)
 const {data:shop}=await db.from('restaurants').select('id').eq('owner_id',user.id).eq('id',body.restaurant).single()
 if(!shop)return reply({},403)
 if(!token)return reply({error:'Mercado Pago ainda não configurado.'},503)
 if(!Object.hasOwn(prices,body.plan))return reply({},400)
 const cents=prices[body.plan as keyof typeof prices]
 const {data:bill}=await db.from('menu_payments').insert({restaurant_id:shop.id,plan:body.plan,cents}).select('id').single()
 if(!bill)return reply({},500)
 const back=site+'/painel?billing=1'
 const res=await fetch('https://api.mercadopago.com/checkout/preferences',{method:'POST',headers:mp,body:JSON.stringify({
  items:[{id:body.plan,title:'Menu Kopcode • '+body.plan+' • 30 dias',quantity:1,currency_id:'BRL',unit_price:cents/100}],
  external_reference:bill.id,notification_url:base+'/functions/v1/menu-billing?invoice='+bill.id,
  back_urls:{success:back,pending:back,failure:back},auto_return:'approved',expires:true,expiration_date_to:new Date(Date.now()+86400000).toISOString()
 })})
 const pref=await res.json()
 return res.ok&&pref.init_point?reply({url:pref.init_point}):reply({},502)
 }catch{return reply({},500)}
})