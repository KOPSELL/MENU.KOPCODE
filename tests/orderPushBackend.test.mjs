import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import vm from 'node:vm'
import ts from 'typescript'
const source=readFileSync(new URL('../supabase/functions/menu-order-push/index.ts',import.meta.url),'utf8').replace(/^import .*;$/gm,'')
const js=ts.transpileModule(source,{compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.None}}).outputText
const owner='cb03ec39-1420-49dd-ab7b-926c817d2633',restaurant='02b63211-6b4c-4e0a-a2df-6f9e76addc31',order='86318395-f578-4f68-b4dc-f9a10f54b700',event='0b27b4eb-5708-488d-bec9-90a7d7a3ba9e'
const sub={endpoint:'https://fcm.googleapis.com/fcm/send/test',keys:{p256dh:'A'.repeat(87),auth:'B'.repeat(22)}}
function runtime(){
 const tables={restaurants:[{id:restaurant,owner_id:owner,platform_suspended:false}],menu_push_devices:[{endpoint:sub.endpoint,subscription:sub,owner_id:owner,restaurant_id:restaurant}],menu_push_config:[{id:1,public_key:'public',private_key:'private'}],menu_push_events:[{id:event,order_id:order,restaurant_id:restaurant,state:'pending',created_at:new Date().toISOString()}],orders:[{id:order,restaurant_id:restaurant,status:'new'}]}
 const sent=[],tasks=[],timers=[]
 let handler
 function from(name){let filters=[],update=null;const q={select(){return q},eq(k,v){filters.push(r=>r[k]===v);return q},gt(k,v){filters.push(r=>r[k]>v);return q},update(v){update=v;return q},maybeSingle:async()=>{const r=await run();return {data:r.data[0]||null,error:null}},then(resolve,reject){return run().then(resolve,reject)}};async function run(){const rows=tables[name].filter(r=>filters.every(f=>f(r)));if(update)rows.forEach(r=>Object.assign(r,update));return {data:rows.map(r=>({...r})),error:null}}return q}
 const db={from,auth:{getUser:async token=>({data:{user:token==='owner'?{id:owner}:null},error:null})}}
 vm.runInNewContext(js,{URL,Request,Response,Date,Promise,console,createClient:()=>db,webpush:{sendNotification:async(s,p)=>sent.push(JSON.parse(p))},Deno:{env:{get:()=> 'configured'},serve:fn=>handler=fn},EdgeRuntime:{waitUntil:p=>tasks.push(p)},setTimeout:(resolve,delay)=>timers.push({resolve,delay})})
 return {tables,sent,tasks,timers,call:(body,headers={authorization:'Bearer owner'})=>handler(new Request('https://example.invalid',{method:'POST',headers,body:JSON.stringify(body)}))}
}
test('backend queues delayed test without depending on browser, then sends after 20 seconds',async()=>{const r=runtime();const response=await r.call({action:'test_background',restaurantId:restaurant,endpoint:sub.endpoint});assert.equal(response.status,202);assert.equal((await response.json()).delaySeconds,20);assert.equal(r.sent.length,0);assert.equal(r.timers[0].delay,20000);r.timers[0].resolve();await Promise.all(r.tasks);assert.deepEqual(r.sent,[{test:true,delayed:true}])})
test('background test cannot target another restaurant or anonymous devices',async()=>{const r=runtime();assert.equal((await r.call({action:'test_background',restaurantId:event,endpoint:sub.endpoint})).status,403);assert.equal((await r.call({action:'test_background',restaurantId:restaurant,endpoint:sub.endpoint},{})).status,401);assert.equal(r.tasks.length,0)})
test('device removed before delayed test receives nothing',async()=>{const r=runtime();await r.call({action:'test_background',restaurantId:restaurant,endpoint:sub.endpoint});r.tables.menu_push_devices.length=0;r.timers[0].resolve();await Promise.all(r.tasks);assert.equal(r.sent.length,0)})
test('order webhook claims an event once, only sends to owning restaurant',async()=>{const r=runtime();r.tables.menu_push_devices.push({...r.tables.menu_push_devices[0],restaurant_id:event});await r.call({}, {'x-menu-push-event':event});await r.call({}, {'x-menu-push-event':event});assert.deepEqual(r.sent,[{orderId:order}]);assert.equal(r.tables.menu_push_events[0].state,'sent')})
