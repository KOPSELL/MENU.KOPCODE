import { createClient } from 'npm:@supabase/supabase-js@2.57.4'

const headers = {
  'Access-Control-Allow-Origin': 'https://menu.kopcode.com.br',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'OPTIONS, POST',
  'Cache-Control': 'no-store'
}
const reply = (status:number, code:string) => Response.json({code},{status,headers})
const target = 'ebe867df-cda9-4d01-a1f2-a052d9dc28f9'
Deno.serve(async req => {
  if(req.method==='OPTIONS') return new Response(null,{headers})
  if(req.method!=='POST') return reply(405,'method')
  const bearer=req.headers.get('Authorization')||''
  if(!bearer.startsWith('Bearer ')) return reply(401,'login')
  try {
    const client=createClient(Deno.env.get('SUPABASE_URL')!,Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      {auth:{autoRefreshToken:false,persistSession:false}})
    const {data:{user},error}=await client.auth.getUser(bearer.slice(7))
    if(error||!user) return reply(401,'login')
    const admin=await client.from('platform_admins').select('user_id').eq('user_id',user.id).single()
    if(admin.error||!admin.data) return reply(403,'denied')
    const body=await req.json()
    if(body.restaurant!==target) return reply(403,'denied')
    const password=body.password
    if(typeof password!=='string'||password.trim().length<10||new TextEncoder().encode(password).length>72) return reply(400,'invalid')
    const {data:shop,error:lookup}=await client.from('restaurants').select('id,owner_id,name').eq('id',target).eq('slug','mercadinho-do-centro-338t').single()
    if(lookup||!shop?.owner_id||user.id===shop.owner_id) return reply(403,'denied')
    const [roles,stores,owner]=await Promise.all([
      client.from('platform_admins').select('user_id').eq('user_id',shop.owner_id),
      client.from('restaurants').select('id').eq('owner_id',shop.owner_id).limit(2),
      client.auth.admin.getUserById(shop.owner_id)
    ])
    if(roles.error||roles.data?.length!==0||stores.error||stores.data?.length!==1||stores.data[0].id!==target||
       owner.error||!owner.data.user?.email_confirmed_at||body.email!==owner.data.user.email) return reply(403,'denied')
    const record={actor_id:user.id,restaurant_id:shop.id,restaurant_name:shop.name,details:{}}
    const audit=await client.from('menu_admin_audit').insert({...record,action:'password_change_requested'})
    if(audit.error) return reply(503,'unavailable')
    const result=await client.auth.admin.updateUserById(shop.owner_id,{password})
    if(result.error) return reply(400,'rejected')
    await client.from('menu_admin_audit').insert({...record,action:'password_changed'})
    return reply(200,'updated')
  }catch{return reply(500,'unavailable')}
})
