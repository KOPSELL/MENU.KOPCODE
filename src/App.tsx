import {QrCode} from 'lucide-react'
import {MenuQR} from './MenuQR'
import {syncOrderPush,OrderNotifications,disableOrderNotifications} from './OrderNotifications'
import {CategoryDragList,CategoryDragRow} from './CategoryDrag'
import {appleFormat,shareTicket,BluetoothSetup,mobilePrinting,sendMobileTicket,useMobilePrinting,isAppleMobile,disconnectPrinter} from './BluetoothSetup'
import {autoBluetoothStart,resetBluetoothAutoStart,printBleOrder,BleUncertainError,BlePermanentError,bleOrderState} from './bluetoothOrders'
import {mobileMode,subscribePrinter} from './bluetoothPrinter'
import './styles.css'
import './menuTheme.css'
import {ProductPhotoImport} from './ProductPhotoImport'
import {DescriptionImport} from './DescriptionImport'
import {PhotoMenu} from './PhotoMenu'
import {PrintTutorial} from './PrintTutorial'
import { useEffect, useRef, useState, useSyncExternalStore, type FormEvent, type ReactNode, type ChangeEvent } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { Pause, Play, Sun, Moon, ArrowLeft, ArrowRight, Bell, Check, ChefHat, Clock3, ImagePlus, LayoutDashboard, LogOut, Menu as MenuIcon, MessageCircle, MapPin, Package, Plus, Printer, Search, Settings, ShoppingBag, Store, Trash2, TrendingUp, Upload, Utensils, X, ShieldCheck, RefreshCw, Users, CalendarDays, CalendarClock, Power } from 'lucide-react'

const url = (import.meta.env.VITE_SUPABASE_URL || 'https://nwznpaybbqpuqbowllzx.supabase.co') as string | undefined
// Publishable keys are designed for browser use; keep database access protected by RLS.
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY || import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY || 'sb_publishable__qSMcLgA8qPw77hzT9zCqw_9mEySW3m') as string | undefined
const recoveryCallback=new URLSearchParams(window.location.hash.slice(1)).get('type')==='recovery'
const expiredCallback=new URLSearchParams(window.location.hash.slice(1)).get('error_code')==='otp_expired'
if(recoveryCallback||expiredCallback) window.history.replaceState(null,'','/nova-senha'+window.location.hash)
const supabase: SupabaseClient | null = url && key ? createClient(url, key,recoveryCallback?{auth:{persistSession:false,storageKey:'menu-password-reset',autoRefreshToken:false}}:undefined) : null

function PasswordRecovery({reset}:{reset:boolean}){
 const [email,setEmail]=useState('')
 const [pass,setPass]=useState('')
 const [confirm,setConfirm]=useState('')
 const [error,setError]=useState('')
 const [busy,setBusy]=useState(false)
 const [done,setDone]=useState(false)
 const [valid,setValid]=useState<boolean|null>(null)
 useEffect(()=>{
  if(!reset)return
  if(!supabase||!recoveryCallback){setValid(false);return}
  let active=true
  supabase.auth.getSession().then(({data,error})=>{if(active)setValid(!!data.session&&!error)}).catch(()=>{if(active)setValid(false)})
  return ()=>{active=false}
 },[reset])
 async function submit(e:FormEvent){
  e.preventDefault()
  if(!supabase||busy||done||(reset&&!valid))return
  if(reset&&pass!==confirm){setError('As senhas precisam ser iguais.');return}
  setBusy(true);setError('')
  try{
   const {error}=reset?await supabase.auth.updateUser({password:pass}):await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+'/nova-senha'})
   if(error){
    if(error.status===429)setError('Muitas tentativas. Aguarde alguns minutos e tente novamente.')
    else if(reset&&(error.status===401||error.status===403))setValid(false)
    else setError(reset?'Não foi possível salvar. Escolha uma senha diferente e mais forte ou solicite outro link.':'Não foi possível enviar o link. Tente novamente em alguns minutos.')
    return
   }
   setDone(true);setPass('');setConfirm('')
   if(reset)await supabase.auth.signOut({scope:'local'}).catch(()=>{})
  }catch{setError('Verifique a conexão e tente novamente.')}finally{setBusy(false)}
 }
 return <div className="auth-main" style={{minHeight:'100dvh'}}><form className="auth-form" onSubmit={submit}>
 <span className="eyebrow">MENU KOPCODE</span>
 <h2>{reset?'Criar nova senha':'Recuperar senha'}</h2>
 {done?<p role="status">{reset?'Senha atualizada. Entre com sua nova senha.':'Se o e-mail estiver cadastrado, você receberá um link para criar uma nova senha. Confira também a pasta de spam.'}</p>:reset&&!valid?<p role="alert">{valid===null?'Verificando link…':'Link inválido ou expirado.'}</p>:<>
 {reset?<><label>Nova senha<input type="password" autoComplete="new-password" required minLength={8} placeholder="Mínimo de 8 caracteres" value={pass} onChange={e=>setPass(e.target.value)}/></label>
 <label>Confirmar nova senha<input type="password" autoComplete="new-password" required minLength={8} value={confirm} onChange={e=>setConfirm(e.target.value)}/></label></>:<><p>Informe o e-mail usado para entrar no painel.</p><label>E-mail cadastrado<input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)}/></label></>}
 {error&&<div className="error" role="alert">{error}</div>}
 <button disabled={busy} className="btn primary full big">{busy?'Aguarde…':reset?'Salvar nova senha':'Enviar link de recuperação'}</button></>}
 {(reset&&!done||!reset&&done)&&<div className="auth-switch"><a href="/recuperar-senha">Solicitar outro link</a></div>}
 <div className="auth-switch"><a href="/entrar">Voltar ao login</a></div>
 </form></div>
}
const serviceOptions=[{id:'delivery',label:'Entrega'},{id:'pickup',label:'Retirada no balcão'},{id:'dine_in',label:'Consumo no local'}];
const serviceLabel=(mode:string)=>serviceOptions.find(x=>x.id===mode)?.label||mode;
const serviceModes=(shop:{service_modes?:string[]}|null)=>shop?.service_modes||['delivery','pickup'];
const etaFields = {
 delivery: {field:'delivery_minutes', minutes:40, label:'Entrega'},
 pickup: {field:'pickup_minutes', minutes:30, label:'Retirada'},
 dine_in: {field:'dine_in_minutes', minutes:30, label:'Consumo no local'}
} as const
function serviceTime(shop:Restaurant,mode:string){
 const config=etaFields[mode as keyof typeof etaFields]
 if(!config)return ''
 return (shop[config.field]??config.minutes)+' min'
}
function orderTime(shop:Restaurant,mode:string){
 return 'Tempo estimado · '+serviceLabel(mode)+': '+serviceTime(shop,mode)
}
function MenuTimes({shop}:{shop:Restaurant}){
 return <section aria-label="Tempos estimados" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:10,flexWrap:'wrap',margin:'12px 0 18px'}}>
 {serviceOptions.filter(m=>serviceModes(shop).includes(m.id)).map(m=>
 <div key={m.id} style={{display:'flex',alignItems:'center',justifyContent:'center',flexWrap:'wrap',gap:6,padding:'10px 14px',borderRadius:16,background:'var(--accent)',color:'var(--accent-ink)',fontSize:15,fontWeight:650}}>
 <Clock3 size={17} aria-hidden="true"/>{etaFields[m.id as keyof typeof etaFields].label} <b>≈ {serviceTime(shop,m.id)}</b></div>)}
 </section>
}
type Restaurant = { delivery_minutes?:number; pickup_minutes?:number; dine_in_minutes?:number; menu_theme?:'light'|'dark'; menu_style?:Record<string,any>; platform_suspended?:boolean; order_channel?:string; service_modes?:string[]; maps_url?:string; delivery_fee?:number; business_type?:string; menu_until?:string; menu_legacy?:boolean; menu_alerts?:boolean; id:string; name:string; slug:string; phone:string; description:string; logo_url:string; cover_url:string; address:string; street:string; number:string; complement:string; neighborhood:string; city:string; state:string; postal_code:string; plan:'basic'|'pro'|'complete'; accent_color:string; is_open:boolean; opening_hours?:Record<string,DayHours>; manual_status?:'auto'|'open'|'closed' }
type Product = { available_shifts?:string[]; id:string; restaurant_id:string; category_id:string|null; name:string; description:string; price:number; image_url:string; available:boolean; featured:boolean; track_stock?:boolean; stock_quantity?:number; low_stock_threshold?:number }
type Category = { product_order?:string[]|null; available_shifts?:string[]; id:string; name:string; sort_order:number }
type Addon = { id:string; restaurant_id:string; name:string; price:number; active:boolean; category_ids:string[] }
type Order = { delivery_fee?:number; id:string; customer_name:string; customer_phone:string; delivery_type:string; address:string|null; notes:string|null; total:number; status:string; created_at:string; items?:any[]; order_items?:any[] }; type RestaurantCustomer={id:string;customer_name:string;customer_phone:string;created_at:string;orders_count:number;last_order_at:string|null}; type CustomerAddress={id:string;label:string;address:string}; type CustomerPortalOrder={id:string;total:number;status:string;created_at:string;delivery_type:string;address:string|null;notes:string|null;items:{name:string;quantity:number;total:number}[]}
const businessTypes=[{id:'snack',label:'Lancheria',emoji:["🍔","🍟","🥤","🥪","🌭","🍗"],color:'#b55730',cover:'#74402b'},{id:'pizza',label:'Pizzaria',emoji:["🍕","🍕","🧀","🍅","🍄","🥤"],color:'#b43e2f',cover:'#6b2924'},{id:'acai',label:'Açaiteria',emoji:["🥣","🍨","🍓","🫐","🍌","🥄","🍇"],color:'#7444a2',cover:'#48295d'},{id:'coffee',label:'Cafeteria',emoji:["☕","☕","🥐","🍪","🍰","🧋"],color:'#916140',cover:'#50362a'},{id:'bakery',label:'Padaria',emoji:["🥖","🍞","🥐","🥨","🍩","☕"],color:'#ad7337',cover:'#78502c'},{id:'restaurant',label:'Restaurante',emoji:["🍽️","🍛","🥩","🥗","🍝","🍲"],color:'#448052',cover:'#31563b'},{id:'sweets',label:'Confeitaria',emoji:["🍰","🧁","🍫","🍩","🍪","🎂"],color:'#b75179',cover:'#72334d'},{id:'icecream',label:'Sorveteria',emoji:["🍦","🍨","🍧","🍓","🍫","🍦"],color:'#4a91aa',cover:'#345a70'},{id:'drinks',label:'Drinks e coquetelaria',emoji:["🍹","🍸","🥂","🍷","🍺","🧊","🍋"],color:'#a855a0',cover:'#45253e'},{id:'convenience',label:'Conveniência',emoji:["🛒","🥤","🍫","🍿","🧃","🍪","🧊"],color:'#168477',cover:'#164c47'},{id:'other',label:'Outro',emoji:["🍴","🍽️","🛍️","✨"],color:'#d97736',cover:'#343b3a'}]
const businessTheme=(type?:string)=>businessTypes.find(t=>t.id===type)||businessTypes[businessTypes.length-1]
function BusinessSelect({value,onChange,name,required=false}:{value?:string;onChange?:(value:string)=>void;name?:string;required?:boolean}){return <select name={name} required={required} {...(onChange?{value:value||'',onChange:(e:ChangeEvent<HTMLSelectElement>)=>onChange(e.target.value)}:{defaultValue:value||'other'})}><option disabled value="">Selecione seu tipo de negócio</option>{businessTypes.map(t=><option key={t.id} value={t.id}>{t.label}</option>)}</select>}

const money = (n:number) => n.toLocaleString('pt-BR',{style:'currency',currency:'BRL'})
type Shift={enabled:boolean;open:string;close:string}
type DayHours=Shift|Record<string,Shift>
const shiftKeys=['morning','afternoon','evening'] as const
const shiftLabels={morning:'Manhã',afternoon:'Meio-dia / tarde',evening:'Noite'}
const emptyShifts=()=>({morning:{enabled:false,open:'07:00',close:'11:00'},afternoon:{enabled:false,open:'11:00',close:'15:00'},evening:{enabled:false,open:'18:00',close:'23:00'}})
const defaultHours:Record<string,DayHours>={}
function normalizeDay(day?:DayHours):Record<string,Shift>{const result:Record<string,Shift>=emptyShifts();if(!day)return result;if(typeof day.enabled==='boolean'){const old=day as Shift;const key=old.open<'11:00'?'morning':old.open<'17:00'?'afternoon':'evening';result[key]={...old};return result}for(const key of shiftKeys){const value=(day as Record<string,Shift>)[key];if(value)result[key]={...value}}return result}
function minutes(v?:string){if(!/^([01][0-9]|2[0-3]):[0-5][0-9]$/.test(v||''))return NaN;const [h,m]=v!.split(':').map(Number);return h*60+m}
function validShifts(day?:DayHours){return Object.values(normalizeDay(day)).filter(h=>h.enabled&&Number.isFinite(minutes(h.open))&&Number.isFinite(minutes(h.close))&&h.open!==h.close)}

const weekdayKeys=['sun','mon','tue','wed','thu','fri','sat']
function nextRestaurantOpening(shop:Partial<Restaurant>){if(shop.manual_status==='closed'||shop.is_open===false)return 'Pedidos pausados por enquanto';const now=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Sao_Paulo'}));const current=now.getHours()*60+now.getMinutes();const labels=['domingo','segunda-feira','terça-feira','quarta-feira','quinta-feira','sexta-feira','sábado'];for(let offset=0;offset<=7;offset++){const day=(now.getDay()+offset)%7;const shifts=validShifts(shop.opening_hours?.[weekdayKeys[day]]).sort((a,b)=>minutes(a.open)-minutes(b.open));const h=shifts.find(h=>offset>0||minutes(h.open)>current);if(h)return 'Abre '+(offset===0?'hoje ':offset===1?'amanhã ':labels[day]+' ')+'às '+h.open.slice(0,5)}return 'Próximo horário ainda não informado'}
function restaurantAcceptsOrders(shop:Partial<Restaurant>|null){if(!shop||shop.platform_suspended||(!shop.menu_legacy&&shop.menu_until&&Date.parse(shop.menu_until)<=Date.now())||shop.manual_status==='closed'||shop.is_open===false)return false;if(shop.manual_status==='open')return true;const now=new Date(new Date().toLocaleString('en-US',{timeZone:'America/Sao_Paulo'}));const t=now.getHours()*60+now.getMinutes();const today=validShifts(shop.opening_hours?.[weekdayKeys[now.getDay()]]),prev=validShifts(shop.opening_hours?.[weekdayKeys[(now.getDay()+6)%7]]);return today.some(h=>{const a=minutes(h.open),b=minutes(h.close);return b>a?t>=a&&t<b:t>=a})||prev.some(h=>minutes(h.close)<minutes(h.open)&&t<minutes(h.close))}

const dayLabels=[['mon','Segunda-feira'],['tue','Terça-feira'],['wed','Quarta-feira'],['thu','Quinta-feira'],['fri','Sexta-feira'],['sat','Sábado'],['sun','Domingo']]
function validMapsUrl(value:string){return value.length<=2048&&/^https:\/\/(maps[.]app[.]goo[.]gl\/|goo[.]gl\/maps\/|(www[.])?google[.]com([.]br)?\/maps([/?]|$)|maps[.]google[.]com([.]br)?([/?]|$))/.test(value)}
const formatRestaurantAddress = (shop:Partial<Restaurant>) => [shop.street,shop.number,shop.complement,shop.neighborhood,shop.city,shop.state,shop.postal_code].filter(Boolean).join(', ') || shop.address || ''
const plans = [
 {id:'basic',name:'Inicial',tag:'Pedidos organizados',desc:'Para parar de montar pedidos no meio de uma conversa. O cliente escolhe, confere o total e envia tudo pronto.',features:['Cardápio com link próprio, logo, capa e cores','Fotos, categorias, adicionais e cadastro por foto','Horários por turno e disponibilidade dos produtos','Entrega, retirada e mesas, com taxa e troco','Pedidos em tempo real, impressão e avisos de status pelo WhatsApp','Estoque, clientes, histórico mensal e vendas','Cupons e fidelidade por pontos','Atendimento da equipe, sem IA'],price:'R$ 39,90'},
 {id:'pro',name:'Premium',tag:'Atendimento com IA',desc:'No horário de pico, deixe a IA responder dúvidas pelo WhatsApp e ajudar o cliente a escolher o que pedir.',features:['Tudo do Inicial','IA para consultar preços, produtos e horários','Orientação para finalizar a compra no cardápio','Até 150 mensagens recebidas pela IA por dia','Repescagem por tempo sem pedir','Mensagens com cupons e promoções para clientes interessados','Você revisa e envia pelo WhatsApp'],price:'R$ 59,90'},
 {id:'complete',name:'Gestão Completa',tag:'Decisões e identidade',desc:'Descubra o que mais vende, quando reforçar a equipe e quais clientes voltam a comprar.',features:['Tudo do Premium, incluindo a IA','Relatórios de 7, 30 e 90 dias','Ticket médio, cancelamentos e clientes recorrentes','Horário de pico e vendas por modalidade','Ranking dos produtos mais vendidos','Suporte exclusivo com chamados no painel','Layouts, estilo dos títulos, faixa de destaque e animações'],price:'R$ 89,90'}
]
function SetupNotice(){return <div className="setup"><div className="setup-mark"><ChefHat/></div><h2>Conecte seu banco de dados</h2><p>O projeto já está preparado para Supabase. Configure as variáveis de ambiente para ativar cadastro, login, cardápios e pedidos com persistência.</p><code>VITE_SUPABASE_URL</code><code>VITE_SUPABASE_ANON_KEY</code><p className="muted">Depois, execute o arquivo <b>supabase/schema.sql</b> no SQL Editor do seu projeto.</p><a href="https://supabase.com/dashboard" target="_blank" rel="noreferrer" className="btn primary">Abrir Supabase <ArrowRight size={16}/></a></div>}
function Brand({light=false}:{light?:boolean}){return <Link to="/" className={'brand '+(light?'brand-light':'')}><span className="brand-icon"><Utensils size={19}/></span><span>MENU<span className="brand-dot">.</span>KOPCODE</span></Link>}
const demoPhoto=(id:string)=>'https://images.unsplash.com/photo-'+id+'?auto=format&fit=crop&w=800&q=82'
const demoShops=[
 {label:'Açaí',name:'Açaí da Vila',next:'Açaí Tropical',items:[
 {name:'Açaí clássico',price:18.9,info:'Banana e granola · 400 ml',image:'https://www.sambazon.jp/cdn/shop/articles/b16_f7e71f7d-4bad-4505-a4f8-09446da4a29c.jpg?v=1659545135&width=900'},
 {name:'Morango extra',price:4,info:'Porção de frutas frescas',image:demoPhoto('1464965911861-746a04b4bca6')}]},
 {label:'Drinks',name:'Jardim Bar',next:'Bar da Praça',items:[
 {name:'Cítrico da casa',price:24,info:'Limão, hortelã e gelo',image:demoPhoto('1551538827-9c037cb4f32a')},
 {name:'Brisa tropical',price:22,info:'Frutas frescas e água com gás',image:demoPhoto('1544145945-f90425340c7e')}]},
 {label:'Cafeteria',name:'Grão da Vila',next:'Café Aurora',items:[
 {name:'Cappuccino',price:12,info:'Espresso, leite e canela',image:demoPhoto('1509042239860-f550ce710b93')},
 {name:'Croissant',price:9.5,info:'Massa folhada com manteiga',image:demoPhoto('1555507036-ab1f4038808a')}]},
 {label:'Conveniência',name:'Ponto Express',next:'Mercado Central',items:[
 {name:'Refrigerante',price:6,info:'Lata gelada · 350 ml',image:demoPhoto('1622483767028-3f66f32aef97')},
 {name:'Batata chips',price:8.5,info:'Sabor original · 80 g',image:demoPhoto('1566478989037-eec170784d0b')}]}
,{label:'Pizzaria',name:'Forno da Praça',next:'Vila Gourmet',items:[
 {name:'Pizza da casa',price:52,info:'Massa artesanal · 8 fatias',image:demoPhoto('1513104890138-7c749659a591')},
 {name:'Burger artesanal',price:29.9,info:'Carne, queijo e salada',image:demoPhoto('1568901346375-23c9450c58cd')}]},
 {label:'Confeitaria',name:'Doce Jardim',next:'Ateliê do Cacau',items:[
 {name:'Bolo de chocolate',price:16,info:'Fatia com ganache',image:demoPhoto('1578985545062-69928b1d9587')},
 {name:'Cookies',price:10,info:'Dupla com gotas de chocolate',image:demoPhoto('1499636136210-6f4ee915583e')}]}
]
type DemoShop=typeof demoShops[number]
function TrialLink(){return <Link className="kp-action" to="/cadastro">Testar grátis por 14 dias <ArrowRight size={18}/></Link>}
function DemoOrder({shop}:{shop:DemoShop}){
 const exampleDishes=shop.items
 const [qty,setQty]=useState([0,0]),[stage,setStage]=useState(0)
 const sum=qty.reduce((n,q,i)=>n+q*exampleDishes[i].price,0)
 function adjust(i:number,n:number){if(n<0&&qty[0]+qty[1]===1)setStage(0);setQty(qty.map((v,j)=>i===j?Math.max(0,v+n):v))}
 return <div className="kp-stage"><div className="kp-phone">
 <div className="kp-cover"><img src={exampleDishes[0].image} alt={exampleDishes[0].name}/><span>{shop.name}</span></div>
 <div className="kp-screen" key={stage}>
 <div className="kp-between"><strong>{['Mais pedidos','Sua sacola','Pedido recebido'][stage]}</strong><small>{stage===2?'#1048':'Aberto agora'}</small></div>
 {stage===2?<div className="kp-done"><Check size={34}/><b>Pedido confirmado!</b><span>Esta é uma simulação. Nenhum pedido foi enviado.</span></div>:exampleDishes.map((p,i)=>stage===1&&!qty[i]?null:<div className="kp-dish" key={i}><img src={p.image} alt=""/><div><b>{p.name}</b><small>{stage===1?qty[i]+' unidade(s)':p.info}</small><strong>{money(p.price*(stage===1?qty[i]:1))}</strong></div>
 <div className="kp-count">{qty[i]>0&&<><button aria-label={'Remover '+p.name} onClick={()=>adjust(i,-1)}>−</button><b>{qty[i]}</b></>}<button aria-label={'Adicionar '+p.name} onClick={()=>adjust(i,1)}><Plus size={15}/></button></div></div>)}
 {stage===1&&<div className="kp-between"><span>Retirada no balcão</span><button onClick={()=>setStage(0)}>Editar</button></div>}
 <button className="kp-bag" onClick={()=>{if(stage===2){setQty([0,0]);setStage(0)}else if(!sum){setStage(0);adjust(0,1)}else setStage(stage+1)}}><ShoppingBag size={17}/>{stage===2?'Simular outro pedido':sum?(stage?'Confirmar simulação':'Ver sacola'):'Adicionar ao pedido'}<b aria-live="polite">{stage!==2&&money(sum||exampleDishes[0].price)}</b></button>
 </div></div>
 <div className="kp-float" key={stage===2?'done':'try'}><span>{stage===2?<Bell/>:<ShoppingBag/>}</span><div><b>{stage===2?'Novo pedido #1048':'Experimente o cardápio'}</b><small>{stage===2?'Retirada · '+money(sum):'Toque em + para simular'}</small></div></div></div>
}
function LiveEditor({shop}:{shop:DemoShop}){
 const exampleDishes=shop.items
 const [step,select]=useState(0),[playing,play]=useState(false),[name,rename]=useState(shop.name),[photo,change]=useState(0),[added,add]=useState(false),[available,toggle]=useState(true)
 function show(i:number){select(i);rename(i<1?shop.name:shop.next);change(i<1?0:1);add(i>=2);toggle(i!==3)}
 useEffect(()=>{if(!window.matchMedia('(prefers-reduced-motion: reduce)').matches)play(true)},[])
 useEffect(()=>{if(!playing)return;const timer=window.setTimeout(()=>show((step+1)%4),3600);return()=>clearTimeout(timer)},[step,playing])
 return <section id="painel-demo" className="kp-wrap kp-section"><div className="kp-heading"><span className="kp-kicker">Por dentro do painel</span><h2>Seu negócio na palma da mão.</h2><p>No celular ou no computador, você mesmo faz a mudança. Veja como ela aparece para o cliente.</p></div>
 <div className="kp-controls">{['Minha loja','Foto e nome','Novo produto','Disponibilidade'].map((title,i)=><button key={title} aria-pressed={i===step} onClick={()=>{play(false);show(i)}}>{title}</button>)}<button onClick={()=>play(!playing)}>{playing?'Pausar':'Reproduzir'}</button></div>
 <div className="kp-workspace"><div className="kp-editor" onFocus={()=>play(false)} onClickCapture={()=>play(false)}>
 <div className="kp-bar"><Store size={17}/> Painel da loja</div>
 <div className="kp-fields"><div className="kp-profile"><img key={photo} src={exampleDishes[photo].image} alt="Perfil da loja"/><button onClick={()=>{change(1-photo);select(1)}}><ImagePlus size={16}/> Trocar foto</button></div>
 <label>Nome da loja<input maxLength={30} value={name} onChange={e=>{rename(e.target.value);select(1)}}/></label>
 <div className="kp-between"><b>Produtos</b><button onClick={()=>{add(!added);select(2)}}>{added?'Remover item':'+ Adicionar produto'}</button></div>
 <div className="kp-between"><span>{shop.items[0].name}</span><button role="switch" aria-checked={available} aria-label={'Disponibilidade de '+shop.items[0].name} onClick={()=>{toggle(!available);select(3)}}><i/>{available?'Disponível':'Indisponível'}</button></div>
 {added&&<div className="kp-between kp-enter"><span>{shop.items[1].name}</span><b>{money(shop.items[1].price)}</b></div>}</div></div>
 <div className="kp-live"><div className="kp-bar"><Utensils size={17}/> Cardápio do cliente</div><div className="kp-fields">
 <div className="kp-profile"><img key={photo} src={exampleDishes[photo].image} alt=""/><strong>{name.trim()||'Minha loja'}</strong></div>
 {exampleDishes.slice(0,added?2:1).map((p,i)=><div className="kp-dish kp-enter" key={p.name}><img src={p.image} alt="" style={{opacity:i||available?1:.4}}/><div><b>{p.name}</b><small>{p.info}</small><strong>{i||available?money(p.price):'Indisponível'}</strong></div></div>)}</div></div></div></section>
}
function BusinessCarousel({index,pick}:{index:number;pick:(i:number)=>void}){
 const [playing,play]=useState(true)
 const [lastAction,interact]=useState(0)
 const touch=useRef([0,0])
 const count=demoShops.length
 useEffect(()=>{
  if(!playing)return
  const delay=Math.max(2500,lastAction+8000-Date.now())
  const timer=window.setTimeout(()=>pick((index+1)%count),delay)
  return ()=>window.clearTimeout(timer)
 },[index,playing,lastAction,count,pick])
 function move(i:number){pick((i+count)%count)}
 return <div className="kp-carousel" id="pedido" role="region" aria-label="Exemplos de cardápios" aria-roledescription="carrossel">
 <div className="kp-viewport" onClickCapture={e=>{if((e.target as Element).closest("button"))interact(Date.now())}} onFocusCapture={e=>{if(e.target.matches(":focus-visible"))play(false)}}
 onTouchStart={e=>{touch.current=[e.touches[0].clientX,e.touches[0].clientY]}}
 onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-touch.current[0],dy=e.changedTouches[0].clientY-touch.current[1];if(Math.abs(dx)>48&&Math.abs(dx)>Math.abs(dy)*1.4)move(index+(dx<0?1:-1))}}>
 {demoShops.map((s,i)=>{const pos=(i-index+count)%count;return <div key={s.label} className={'kp-slide kp-scene-'+i} data-pos={pos===count-1?-1:Math.min(pos,2)} aria-hidden={pos!==0} ref={node=>{if(node)node.toggleAttribute('inert',pos!==0)}}><DemoOrder shop={s}/></div>})}</div>
 <button className="kp-motion" aria-label={playing?'Pausar exemplos':'Reproduzir exemplos'} onClick={()=>{interact(0);play(!playing)}}>{playing?<Pause size={15}/>:<Play size={15}/>}</button></div>
}
function Landing(){const [index,pick]=useState(0);return <div className="kp-home"><header className="kp-wrap kp-nav"><Brand/><nav><a href="#painel-demo">Ver o painel</a><a href="#recursos">Recursos</a><a href="#planos">Planos</a></nav><Link to="/entrar">Entrar</Link><Link to="/cadastro" className="kp-action">Criar cardápio <ArrowRight size={16}/></Link></header>
 <main><section className="kp-wrap kp-hero"><div><span className="kp-kicker">Cardápio digital e gestão de pedidos</span><h1>Para todos os negócios, <em>para você!</em></h1><p>Um só link para o cardápio de restaurantes, lancherias, cafeterias, coquetelarias, açaiterias, confeitarias e lojas de conveniência. Seu cliente escolhe pelo celular e você recebe o pedido completo, com adicionais, observações e forma de pagamento.</p><div className="kp-links"><TrialLink/><a href="#painel-demo">Ver como funciona ↓</a></div><small>Sem cartão de crédito · A partir de R$ 39,90/mês</small></div><BusinessCarousel index={index} pick={pick}/></section>
 <LiveEditor shop={demoShops[2]}/>
 <section id="recursos" className="kp-band"><div className="kp-wrap kp-section"><h2>Da escolha ao pedido pronto.</h2><div className="kp-grid">
 {[[<ShoppingBag/>,'O cliente escolhe','Fotos, adicionais, observações e total na sacola. Na hora de fechar, ele escolhe como receber e como pagar.'],[<Printer/>,'Sua equipe recebe','Acompanhe os pedidos no painel ou imprima a comanda com o conector configurado. Cada item chega com as escolhas do cliente.'],[<MessageCircle/>,'Você atualiza o status','Com o WhatsApp conectado e ativo, o cliente recebe os avisos. Quando a retirada fica pronta, o endereço cadastrado vai junto.']].map(([icon,title,copy])=><article key={String(title)}>{icon}<h3>{title}</h3><p>{copy}</p></article>)}</div></div></section>
 <section className="kp-wrap kp-section" id="planos"><div className="kp-heading"><span className="kp-kicker">Planos mensais</span><h2>Comece com o que sua loja precisa.</h2><p>Todos incluem cardápio, pedidos, estoque, clientes e fidelidade. O teste de 14 dias começa com a Gestão Completa.</p></div>
 <div className="kp-grid">{plans.map((p,i)=><article className={'kp-plan '+(i===1?'kp-premium':'')} key={p.id}><small>{p.tag}</small><h3>{p.name}</h3><p>{p.desc}</p><div><strong>{p.price}</strong> / mês</div><ul>{p.features.map(f=><li key={f}><Check size={16}/>{f}</li>)}</ul><TrialLink/></article>)}</div></section>
 <section className="kp-wrap kp-help"><h2>Quer conversar antes de começar?</h2><a className="kp-action" href="https://wa.me/5554997000038?text=Quero%20conhecer%20o%20Menu%20Kopcode" target="_blank" rel="noreferrer"><MessageCircle size={18}/> Falar com a equipe</a></section></main><footer className="kp-wrap kp-nav"><Brand/><span>© {new Date().getFullYear()}</span><Link to="/entrar">Entrar no painel</Link></footer></div>}

function Auth({mode}:{mode:'login'|'signup'}){const nav=useNavigate();const [name,setName]=useState('');const [email,setEmail]=useState('');const [password,setPassword]=useState('');const [phone,setPhone]=useState('');const [businessType,setBusinessType]=useState(()=>{const type=new URLSearchParams(window.location.search).get('tipo')||'';return businessTypes.some(t=>t.id===type)?type:''});const [error,setError]=useState('');const [busy,setBusy]=useState(false)
 async function submit(e:FormEvent){e.preventDefault();if(!supabase){setError('Configure o Supabase para habilitar o cadastro e o login.');return}setBusy(true);setError('');try{if(mode==='signup'){const {data,error}=await supabase.auth.signUp({email,password,options:{data:{full_name:name,phone}}});if(error)throw error;if(data.user){const {error:profileError}=await supabase.from('profiles').upsert({id:data.user.id,full_name:name,phone});if(profileError)throw profileError;const slug=name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'')+'-'+Math.random().toString(36).slice(2,6);const {error:shopError}=await supabase.from('restaurants').insert({owner_id:data.user.id,name,slug,phone,business_type:businessType,accent_color:businessTheme(businessType).color,plan:'basic'});if(shopError)throw shopError;nav('/painel')}}else{const {error}=await supabase.auth.signInWithPassword({email,password});if(error)throw error;nav('/painel'+(new URLSearchParams(location.search).get('tab')==='orders'?location.search:''))}}catch(err:any){setError(err.message||'Não foi possível concluir.')}finally{setBusy(false)}}
 return <div className="auth-page"><div className="auth-side"><Brand light/><div className="auth-promo"><span className="eyebrow">MENU.KOPCODE</span><h1>Uma nova forma de servir seus clientes.</h1><p>Seu cardápio digital, seus pedidos e sua gestão em um só lugar.</p><div className="auth-promo-bottom"><Check size={17}/> Teste por 14 dias, sem cartão.</div></div><span className="auth-copyright">© {new Date().getFullYear()} KOPCODE</span></div><div className="auth-main"><Link to="/" className="back-link"><ArrowLeft size={16}/> Voltar ao início</Link><form className="auth-form" onSubmit={submit}><span className="eyebrow">{mode==='signup'?'COMECE AGORA':'BEM-VINDO DE VOLTA'}</span><h2>{mode==='signup'?'Crie sua conta':'Acesse seu painel'}</h2><p>{mode==='signup'?'Cadastre seu negócio e publique seu primeiro cardápio.':'Entre para gerenciar seu negócio e seus pedidos.'}</p>{mode==='signup'&&<><label>Nome do negócio<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Açaí da Praça"/></label><label>Tipo de estabelecimento<BusinessSelect value={businessType} onChange={setBusinessType} required/></label><label>WhatsApp do negócio<input required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="(00) 00000-0000"/></label></>}<label>E-mail<input type="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="voce@exemplo.com"/></label><label>Senha<input type="password" minLength={6} required value={password} onChange={e=>setPassword(e.target.value)} placeholder="Mínimo de 6 caracteres"/></label>{mode==='login'&&<Link style={{textDecoration:'underline',fontWeight:600}} to="/recuperar-senha">Esqueci minha senha</Link>}{error&&<div className="error">{error}</div>}<button className="btn primary full big" disabled={busy}>{busy?'Aguarde...':mode==='signup'?'Criar conta grátis':'Entrar'} <ArrowRight size={17}/></button><div className="auth-switch">{mode==='signup'?'Já tem uma conta?':'Ainda não tem conta?'} <Link to={mode==='signup'?'/entrar':'/cadastro'}>{mode==='signup'?'Fazer login':'Criar conta grátis'}</Link></div><small className="terms">Ao continuar, você concorda com os termos de uso e política de privacidade.</small></form></div></div>}
function useShop(){const [shop,setShop]=useState<Restaurant|null>(null);const [addons,setAddons]=useState<Addon[]>([]);const [products,setProducts]=useState<Product[]>([]);const [categories,setCategories]=useState<Category[]>([]);const [orders,setOrders]=useState<Order[]>([]);const [stockMovements,setStockMovements]=useState<any[]>([]);const [loading,setLoading]=useState(true);const [user,setUser]=useState<any>(null)
 useEffect(()=>{if(!supabase){setLoading(false);return}let active=true;supabase.auth.getSession().then(async({data})=>{if(!active)return;setUser(data.session?.user||null);if(data.session?.user){const {data:shops}=await supabase.from('restaurants').select('*').eq('owner_id',data.session.user.id).limit(1);if(shops?.[0]){setShop(shops[0]);await load(shops[0].id)}}setLoading(false)});const {data:sub}=supabase.auth.onAuthStateChange((_e,s)=>setUser(s?.user||null));return()=>{active=false;sub.subscription.unsubscribe()}},[])
 async function load(id:string){if(!supabase)return;const [p,c,o,a,m,sm]=await Promise.all([supabase.from('products').select('*').eq('restaurant_id',id).order('created_at',{ascending:false}),supabase.from('categories').select('*').eq('restaurant_id',id).order('sort_order').order('name').order('id'),supabase.from('orders').select('*, order_items(*)').eq('restaurant_id',id).order('created_at',{ascending:false}).limit(100),supabase.from('additional_options').select('*').eq('restaurant_id',id).order('created_at'),supabase.from('additional_option_categories').select('additional_option_id,category_id'),supabase.from('stock_movements').select('*, products(name)').eq('restaurant_id',id).order('created_at',{ascending:false}).limit(200)]);setProducts(p.data||[]);setStockMovements(sm.data||[]);setCategories(c.data||[]);setOrders(o.data||[]);setAddons((a.data||[]).map((x:any)=>({...x,category_ids:(m.data||[]).filter((z:any)=>z.additional_option_id===x.id).map((z:any)=>z.category_id)})))}
 return {shop,setShop,products,setProducts,categories,setCategories,addons,orders,setOrders,stockMovements,loading,user,load}}
function CategoryOrder({shopId,categories,onSaved,onDelete}:{shopId:string;categories:Category[];onSaved:(next:Category[])=>void;onDelete:(id:string)=>Promise<void>}){
 const [draft,setDraft]=useState(()=>categories.map(c=>c.id))
 const [busy,setBusy]=useState(false),[error,setError]=useState('')
 const dirty=draft.some((id,i)=>id!==categories[i]?.id)
 const move=(index:number,step:number)=>setDraft(old=>{const next=[...old],target=index+step;if(target<0||target>=next.length)return old;[next[index],next[target]]=[next[target],next[index]];return next})
 async function save(){
  if(!supabase||busy||!dirty)return
  setBusy(true);setError('')
  try{
   const {error}=await supabase.rpc('menu_reorder_categories',{p_restaurant_id:shopId,p_category_ids:draft})
   if(error)throw error
   onSaved(draft.map((id,i)=>({...categories.find(c=>c.id===id)!,sort_order:i})))
  }catch(e:any){setError(e?.message||'Não foi possível salvar a ordem. Tente novamente.')}finally{setBusy(false)}
 }
 async function remove(id:string){
  if(busy||dirty)return
  setBusy(true);setError('')
  try{await onDelete(id)}catch(e:any){setError(e?.message||'Não foi possível excluir a categoria.')}finally{setBusy(false)}
 }
 return <div style={{display:'grid',gap:12}}>
  <div style={{padding:14,border:'1px solid var(--line)',borderRadius:12}}><b>Ordem de exibição no cardápio</b><p style={{margin:'6px 0 0'}}>Arraste pelo ícone de seis pontos ou use as setas para reordenar as categorias. Salve para aplicar a nova ordem no cardápio do cliente.</p></div>
  <CategoryDragList ids={draft} change={setDraft}>
  {draft.map((id,i)=>{const c=categories.find(x=>x.id===id);return c&&<CategoryDragRow key={id} id={id} name={c.name} disabled={busy||draft.length<2}>
   <span style={{flex:'1 1 150px',minWidth:0,display:'flex',gap:10,alignItems:'center',overflowWrap:'anywhere'}}><b style={{minWidth:30,textAlign:'center',padding:'6px 4px',borderRadius:8,background:'#8882'}}>{i+1}º</b>{c.name}{i===0&&<small className="availability yes">Primeira</small>}</span>
   <div style={{display:'flex',gap:6,marginLeft:'auto'}}><button type="button" className="btn outline small" style={{minWidth:44,minHeight:44}} aria-label={'Subir '+c.name} title="Subir categoria" disabled={busy||i===0} onClick={()=>move(i,-1)}>↑</button><button type="button" className="btn outline small" style={{minWidth:44,minHeight:44}} aria-label={'Descer '+c.name} title="Descer categoria" disabled={busy||i===draft.length-1} onClick={()=>move(i,1)}>↓</button><button type="button" className="icon-btn danger" style={{minWidth:44,minHeight:44}} title={dirty?'Salve ou descarte a ordem antes de excluir':'Excluir categoria'} aria-label={'Excluir '+c.name} disabled={busy||dirty} onClick={()=>void remove(id)}><Trash2 size={16}/></button></div>
  </CategoryDragRow>})}
  </CategoryDragList>
  {error&&<p role="alert" className="error">{error}</p>}
  {categories.length>0&&<div style={{display:'flex',gap:8,flexWrap:'wrap',alignItems:'center'}}><button type="button" className="btn primary" disabled={busy||!dirty} onClick={()=>void save()}>{busy?'Salvando…':'Salvar ordem das categorias'} <Check size={16}/></button>{dirty&&<button type="button" className="btn outline" disabled={busy} onClick={()=>{setDraft(categories.map(c=>c.id));setError('')}}>Desfazer alterações</button>}<small role="status">{dirty?'Alterações não salvas':'Ordem atual salva'}</small></div>}
 </div>
}

function CatalogCreate({kind,shopId,categories,onSaved}:{kind:'category'|'addon';shopId:string;categories:Category[];onSaved:()=>Promise<void>}){
 const [open,setOpen]=useState(false),[name,setName]=useState(''),[price,setPrice]=useState('0,00'),[ids,setIds]=useState<string[]>([]),[error,setError]=useState(''),[busy,setBusy]=useState(false)
 const addon=kind==='addon',label=addon?'Novo adicional':'Nova categoria'
 async function submit(e:FormEvent){
  e.preventDefault()
  if(!supabase||busy)return
  if(!name.trim()){setError('Informe o nome.');return}
  if(addon&&(!ids.length||!/^\d{1,6}([.,]\d{1,2})?$/.test(price.trim()))){setError('Informe um preço válido e marque ao menos uma categoria.');return}
  setBusy(true);setError('')
  try{
   const result=addon?await supabase.rpc('menu_create_addon',{p_shop:shopId,p_name:name.trim(),p_price:Number(price.replace(',','.')),p_categories:ids}):await supabase.from('categories').insert({restaurant_id:shopId,name:name.trim(),sort_order:categories.reduce((max,c)=>Math.max(max,c.sort_order),-1)+1})
   if(result.error){setError(result.error.message);return}
   setName('');setPrice('0,00');setIds([]);setOpen(false);await onSaved()
  }catch{setError('Não foi possível concluir. Confira a conexão.')}finally{setBusy(false)}
 }
 return <><button className="btn primary small" onClick={()=>{setError('');setOpen(true)}}><Plus size={16}/>{label}</button>{open&&<div className="modal-backdrop"><form role="dialog" aria-modal="true" aria-label={label} className="checkout-modal" onSubmit={submit}>
 <h3>{label}</h3><label>Nome<input autoFocus required value={name} onChange={e=>setName(e.target.value)} placeholder={addon?'Ex.: Bacon extra':'Ex.: Porções'}/></label>
 {addon&&<><label>Preço (R$)<input inputMode="decimal" required value={price} onChange={e=>setPrice(e.target.value)}/></label><fieldset><legend>Categorias do adicional</legend>{categories.length?categories.map(c=><label key={c.id}><input type="checkbox" style={{width:'auto'}} checked={ids.includes(c.id)} onChange={e=>setIds(e.target.checked?[...ids,c.id]:ids.filter(id=>id!==c.id))}/> {c.name}</label>):<p>Crie uma categoria na aba Categorias para vincular este adicional.</p>}</fieldset></>}
 {error&&<p role="alert">{error}</p>}<div className="scan-actions"><button type="button" disabled={busy} className="btn outline" onClick={()=>setOpen(false)}>Cancelar</button><button type="submit" disabled={busy||(addon&&!categories.length)} className="btn primary">{busy?'Salvando…':'Salvar'}</button></div></form></div>}</>
}
type MonthlyHistoryRow={month:string;orders_count:number;completed_count:number;cancelled_count:number;registered_total:number;completed_total:number;cancelled_total:number}
function historyMonthLabel(value:string){return new Date(value+'-15T12:00:00Z').toLocaleDateString('pt-BR',{month:'long',year:'numeric',timeZone:'America/Sao_Paulo'})}
function MonthlyOrderHistory({shop}:{shop:Restaurant}){
 const [months,setMonths]=useState<MonthlyHistoryRow[]>([]);const [month,setMonth]=useState('');const [rows,setRows]=useState<Order[]>([]);const [page,setPage]=useState(0);const [totalRows,setTotalRows]=useState(0);const [filter,setFilter]=useState('');const [search,setSearch]=useState('');const [refresh,setRefresh]=useState(0);const [summaryBusy,setSummaryBusy]=useState(true);const [busy,setBusy]=useState(false);const [summaryError,setSummaryError]=useState('');const [error,setError]=useState('');const [detail,setDetail]=useState<Order|null>(null);const pageSize=25;
 useEffect(()=>{if(!supabase)return;let live=true;setSummaryBusy(true);setSummaryError('');supabase.rpc('menu_monthly_history',{p_restaurant_id:shop.id}).then(({data,error})=>{if(!live)return;if(error){setSummaryError('Não foi possível carregar os totais: '+error.message);setMonths([])}else{const next=(data||[]) as MonthlyHistoryRow[];setMonths(next);setMonth(old=>old&&next.some(x=>x.month===old)?old:next[0]?.month||'')}setSummaryBusy(false)});return()=>{live=false}},[shop.id,refresh]);
 useEffect(()=>{if(!supabase||!month){setRows([]);setTotalRows(0);setBusy(false);return}let live=true;setBusy(true);setError('');setRows([]);setDetail(null);const [year,m]=month.split('-').map(Number);const next=new Date(Date.UTC(year,m,1));const end=next.toISOString().slice(0,7)+'-01T00:00:00-03:00';let q=supabase.from('orders').select('*, order_items(*)',{count:'exact'}).eq('restaurant_id',shop.id).gte('created_at',month+'-01T00:00:00-03:00').lt('created_at',end);if(filter)q=q.eq('status',filter);const needle=search.trim().replace(/[%_\\(),."]/g,' ');if(needle)q=q.or('customer_name.ilike.%'+needle+'%,customer_phone.ilike.%'+needle+'%');q.order('created_at',{ascending:false}).order('id',{ascending:false}).range(page*pageSize,(page+1)*pageSize-1).then(({data,error,count})=>{if(!live)return;if(error){setError('Não foi possível carregar os pedidos: '+error.message);setTotalRows(0)}else{setRows((data||[]) as Order[]);setTotalRows(count||0)}setBusy(false)});return()=>{live=false}},[shop.id,month,page,filter,search,refresh]);
 const current=months.find(x=>x.month===month);const sum=(key:keyof MonthlyHistoryRow)=>months.reduce((n,x)=>n+Number(x[key]||0),0);const labels:Record<string,string>={new:'Novo',preparing:'Em preparo',ready:'Pronto',completed:'Concluído',cancelled:'Cancelado'};
 return <div className="panel-card mh-panel"><div className="panel-head"><div><h3>Histórico completo de pedidos</h3><p>Todos os pedidos registrados no sistema, organizados por mês, com acesso aos detalhes originais.</p></div><button className="btn outline small" onClick={()=>setRefresh(n=>n+1)}><RefreshCw size={16}/> Atualizar</button></div>{summaryError&&<p className="error">{summaryError}</p>}{summaryBusy?<p>Carregando histórico…</p>:!summaryError&&<><div className="stat-grid"><Stat label="Pedidos em todos os meses" value={String(sum('orders_count'))} icon={<ShoppingBag/>}/><Stat label="Vendas registradas (sem cancelados)" value={money(sum('registered_total'))} icon={<TrendingUp/>}/><Stat label="Total de pedidos concluídos" value={money(sum('completed_total'))} icon={<Check/>}/><Stat label="Pedidos cancelados" value={String(sum('cancelled_count'))} icon={<X/>}/></div><h4>Resumo mês a mês</h4><div className="mh-months">{months.map(x=><button type="button" key={x.month} className={'mh-month '+(x.month===month?'active':'')} onClick={()=>{setMonth(x.month);setPage(0);setFilter('');setSearch('')}}><span>{historyMonthLabel(x.month)}</span><b>{money(Number(x.registered_total))}</b><small>{x.orders_count} pedidos · {x.completed_count} concluídos</small></button>)}</div>{!months.length&&<Empty text="Ainda não há pedidos registrados."/>}</>}{current&&<><div className="mh-detailhead"><div><h3>{historyMonthLabel(month)}</h3><p>Valores do mês inteiro, independentemente dos filtros abaixo.</p></div><b>{money(Number(current.registered_total))}</b></div><div className="mh-kpis"><span>Pedidos: <b>{current.orders_count}</b></span><span>Concluídos: <b>{money(Number(current.completed_total))}</b></span><span>Cancelados: <b>{current.cancelled_count} · {money(Number(current.cancelled_total))}</b></span></div><div className="menu-filters"><input type="search" placeholder="Buscar nome ou telefone" value={search} onChange={e=>{setSearch(e.target.value);setPage(0)}}/><select aria-label="Status do histórico" value={filter} onChange={e=>{setFilter(e.target.value);setPage(0)}}><option value="">Todos os status</option>{Object.entries(labels).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></div>{busy?<p>Carregando pedidos…</p>:error?<p className="error">{error}</p>:<><div className="mh-orders">{rows.map(o=><button type="button" key={o.id} className="mh-order" onClick={()=>setDetail(o)}><span><b>{o.customer_name}</b><small>#{o.id.slice(0,8)} · {new Date(o.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})} · {serviceLabel(o.delivery_type)}</small></span><span><b>{money(Number(o.total))}</b><small>{labels[o.status]||o.status}</small></span><ArrowRight size={16}/></button>)}</div>{!rows.length&&<Empty text="Nenhum pedido encontrado neste filtro."/>}<div className="mh-pagination"><button className="btn outline small" disabled={page===0} onClick={()=>setPage(p=>p-1)}>Anterior</button><small>{totalRows? page*pageSize+1:0}–{Math.min((page+1)*pageSize,totalRows)} de {totalRows}</small><button className="btn outline small" disabled={(page+1)*pageSize>=totalRows} onClick={()=>setPage(p=>p+1)}>Próxima</button></div></>}</>}<p className="muted">Os totais representam pedidos registrados, não pagamentos conciliados ou lucro líquido. Pedidos cancelados ficam no histórico, mas não entram nas vendas registradas.</p>{detail&&<OrderDetails order={detail} shop={shop} onClose={()=>setDetail(null)}/>}</div>
}
const itemShifts=(item?:{available_shifts?:string[]}|null):string[]=>item?.available_shifts||[...shiftKeys];
function activeMenuShifts(shop:Partial<Restaurant>|null,now=new Date()){if(!shop)return [];const local=new Date(now.toLocaleString('en-US',{timeZone:'America/Sao_Paulo'}));const t=local.getHours()*60+local.getMinutes();if(shop.manual_status==='closed')return [];const active=shiftKeys.filter(k=>[0,1].some(offset=>{const h=normalizeDay(shop.opening_hours?.[weekdayKeys[(local.getDay()+7-offset)%7]])[k];const a=minutes(h.open),b=minutes(h.close);return h.enabled&&Number.isFinite(a)&&Number.isFinite(b)&&a!==b&&(offset===0?(b>a?t>=a&&t<b:t>=a):b<a&&t<b)}));return shop.manual_status==='open'&&!active.length?[t<660?'morning':t<1020?'afternoon':'evening']:active}
function productShiftAllowed(p:Product,categories:Category[],active:string[]){return active.some(k=>itemShifts(p).includes(k)&&itemShifts(categories.find(c=>c.id===p.category_id)).includes(k))}
function shiftDescription(p:Product,categories:Category[]){const allowed=itemShifts(p).filter(k=>itemShifts(categories.find(c=>c.id===p.category_id)).includes(k));return allowed.length?allowed.map(k=>shiftLabels[k as keyof typeof shiftLabels]).join(' / '):'Nenhum turno em comum'}
function ShiftAvailability({shop,products,categories,onSaved,onNotify}:{shop:Restaurant;products:Product[];categories:Category[];onSaved:()=>Promise<void>;onNotify:(s:string)=>void}){
 const [kind,setKind]=useState<'categories'|'products'>('categories');const [search,setSearch]=useState('');const [draft,setDraft]=useState<Record<string,string[]>>({});const [saving,setSaving]=useState(false);
 const items=kind==='categories'?categories:products;
 async function save(){if(!supabase||saving)return;const changes=Object.entries(draft);if(!changes.length)return;if(changes.some(([,v])=>!v.length)){onNotify('Selecione ao menos um turno para cada item.');return}setSaving(true);try{for(const [id,available_shifts] of changes){const {error}=await supabase.from(kind).update({available_shifts}).eq('id',id).eq('restaurant_id',shop.id).select('id').single();if(error)throw error}setDraft({});onNotify('Disponibilidade por turno salva.')}catch(e:any){onNotify('Não foi possível salvar todas as alterações: '+e.message)}finally{await onSaved();setSaving(false)}}
 return <details className="shift-setup"><summary><Clock3 size={20}/> Disponibilidade de categorias e produtos por turno</summary><p>Escolha quando cada categoria ou produto pode ser pedido. Os horários de cada turno são os cadastrados na aba Horários. Uma categoria restrita limita todos os seus produtos, mesmo que o produto esteja marcado para todos os turnos.</p><div className="delivery-choice"><button type="button" className={kind==='categories'?'chosen':''} disabled={saving||Object.keys(draft).length>0} onClick={()=>{setKind('categories');setSearch('')}}>Categorias</button><button type="button" className={kind==='products'?'chosen':''} disabled={saving||Object.keys(draft).length>0} onClick={()=>{setKind('products');setSearch('')}}>Produtos</button></div><input className="shift-search" placeholder="Buscar pelo nome" value={search} onChange={e=>setSearch(e.target.value)}/><div className="shift-list">{items.filter(x=>x.name.toLowerCase().includes(search.toLowerCase())).map(x=>{const chosen=draft[x.id]||itemShifts(x);return <div className="shift-row" key={x.id}><div><b>{x.name}</b><small>{kind==='products'?categories.find(c=>c.id===(x as Product).category_id)?.name||'Sem categoria':'Aplica-se a todos os produtos da categoria'}</small></div><div className="shift-buttons">{shiftKeys.map(k=><button key={k} type="button" disabled={saving} aria-pressed={chosen.includes(k)} className={chosen.includes(k)?'active':''} onClick={()=>setDraft(old=>({...old,[x.id]:chosen.includes(k)?chosen.filter(v=>v!==k):[...chosen,k]}))}>{shiftLabels[k]}</button>)}<button type="button" disabled={saving} onClick={()=>setDraft(old=>({...old,[x.id]:[...shiftKeys]}))}>Todos</button></div></div>})}</div><div className="shift-actions"><button className="btn outline" disabled={saving||!Object.keys(draft).length} onClick={()=>setDraft({})}>Descartar alterações</button><button className="btn primary" disabled={saving||!Object.keys(draft).length} onClick={()=>void save()}>{saving?'Salvando…':'Salvar disponibilidade'}</button></div></details>
}
function OrderReception({section,shop,onSave,printer,onNotify}:{section:string;shop:Restaurant;onSave:(mode:string)=>Promise<void>;printer:any;onNotify:(s:string)=>void}){
 const [testResult,setTestResult]=useState('');const [platform,setPlatform]=useState('pc');const [saving,setSaving]=useState(false);const [step,setStep]=useState(0);const [playing,setPlaying]=useState(false);
 const mode=shop.order_channel||'legacy';
 const guides=platform==='pc'?[['Abra o painel no Chrome','menu.kopcode.com.br/painel','Entre na sua conta e abra Pedidos.'],['Permita as notificações','Configurações do site → Notificações','Clique no ícone ao lado do endereço, abra as permissões do site e permita notificações.'],['Receba o aviso','Novo pedido recebido!','Toque no aviso para abrir e imprimir a comanda.']]:[['Abra o Chrome no Android','menu.kopcode.com.br/painel','Entre na sua conta e abra Pedidos.'],['Permita os avisos','Configurações → Apps → Chrome → Notificações','Permita avisos do Chrome e do site quando disponíveis.'],['Acompanhe os pedidos','Novo pedido recebido!','Ative as notificações acima e faça o teste com o painel fechado.']];
 useEffect(()=>{if(!playing)return;const t=window.setInterval(()=>setStep(i=>{if(i===2){setPlaying(false);return i}return i+1}),3500);return()=>clearInterval(t)},[playing,platform]);
 async function choose(value:string){if(saving)return;if(value==='whatsapp'&&(shop.phone||'').replace(/\D/g,'').length<10){onNotify('Cadastre o WhatsApp da loja em Minha loja antes de ativar.');return}setSaving(true);try{await onSave(value)}finally{setSaving(false)}}
 return <section className="receive-setup"><details className="receive-details"><summary>Como receber pedidos · {mode==='print'?'Impressão':mode==='notification'?'Notificações':mode==='whatsapp'?'WhatsApp':'Escolher modalidade'}</summary><div className="panel-head"><div><h3>Como deseja receber pedidos?</h3><p>Todos os pedidos ficam no painel e abrem o WhatsApp da loja para o cliente tocar em Enviar. A escolha abaixo é salva automaticamente.</p></div></div><div className="receive-options">{[{id:'print',Icon:Printer,title:'Impressão em tempo real',desc:'Comandas automáticas no computador conectado.'},{id:'notification',Icon:Bell,title:'Notificações em tempo real',desc:'Receba notificações no PC ou celular e imprima quando precisar.'},{id:'whatsapp',Icon:MessageCircle,title:'Direto pelo WhatsApp',desc:'Cliente encaminha o pedido pelo WhatsApp para confirmação. Sem impressão automática. As notificações são opcionais.'}].map(({id,Icon,title,desc})=><button key={id} type="button" disabled={saving} aria-pressed={mode===id} className={'receive-option '+(mode===id?'active':'')} onClick={()=>void choose(id)}><Icon size={25}/><b>{title}</b><small>{desc}</small><span>{mode===id?'✓ Modalidade ativa':saving?'Salvando…':'Ativar modalidade'}</span></button>)}</div>{mode==='whatsapp'&&<div className="receive-guide"><h4>Finalização pelo WhatsApp</h4><p>O cliente monta o pedido, informa endereço e pagamento, e o sistema registra o pedido antes de abrir o WhatsApp da loja. O cliente precisa tocar em Enviar. Confirme a preparação e marque o status no painel quando finalizar.</p><b>WhatsApp cadastrado: {shop.phone}</b><div className="receive-preview"><b>Mensagem exibida ao cliente</b><p>Encaminhe este pedido para o WhatsApp do restaurante para confirmação. Aguarde a resposta da loja antes de considerar o pedido confirmado.</p></div></div>}</details>
 {section==='printing'?<><BluetoothSetup key={shop.id} id={shop.id} channel={mode} paused={printer.paused} onPause={printer.togglePause} onCancelQueue={printer.cancelQueue} status={printer.connection}/>{mode==='legacy'&&<p className="muted">Modo anterior mantido. Escolha uma opção para personalizar o recebimento.</p>}{(mode==='print'||mode==='legacy')&&<details className="receive-details" open={mode==='print'}><summary>Configurar impressora (opcional)</summary>{printer.controls}</details>}</>:<>{supabase&&<OrderNotifications key={shop.id} db={supabase} restaurantId={shop.id}/>}<details className="receive-details"><summary>Como ativar as notificações</summary><div className="receive-guide"><h4>Tutorial de notificações</h4><div className="delivery-choice"><button type="button" className={platform==='pc'?'chosen':''} onClick={()=>{setPlatform('pc');setStep(0);setPlaying(false)}}>PC · Chrome</button><button type="button" className={platform==='android'?'chosen':''} onClick={()=>{setPlatform('android');setStep(0);setPlaying(false)}}>Android · Chrome</button></div><div className={'receive-screen '+platform}><small>{platform==='pc'?'Google Chrome • computador':'Chrome • Android'} · SIMULAÇÃO</small><b>{guides[step][0]}</b><div><Bell size={25}/>{guides[step][1]}</div><p>{guides[step][2]}</p></div><div className="receive-nav"><button type="button" className="btn outline small" disabled={step===0} onClick={()=>{setPlaying(false);setStep(i=>i-1)}}>Anterior</button><span>{step+1} / 3</span><button type="button" className="btn outline small" onClick={()=>{if(playing)setPlaying(false);else{setStep(0);setPlaying(true)}}}>{playing?'Pausar':'Reproduzir tutorial'}</button><button type="button" className="btn outline small" disabled={step===2} onClick={()=>{setPlaying(false);setStep(i=>i+1)}}>Próximo</button></div></div></details></>}
 </section>
}
type MenuCoupon={code:string;kind:'percent'|'fixed'|'free_delivery';value:number;min_order:number;expires_at:string;active:boolean}
type MenuReward={product_id:string;name:string;points:number}
type MenuRewards={enabled:boolean;balance:number;items:MenuReward[]}
function BenefitsAdmin({shop,products,mode}:{shop:Restaurant;products:Product[];mode:string}){
 const [coupons,setCoupons]=useState<MenuCoupon[]>([]),[enabled,setEnabled]=useState(false),[items,setItems]=useState<Record<string,number>>({}),[message,setMessage]=useState(''),[busy,setBusy]=useState(false)
 const [code,setCode]=useState(''),[kind,setKind]=useState('percent'),[value,setValue]=useState('10'),[minOrder,setMinOrder]=useState('30'),[expiry,setExpiry]=useState(''),[product,setProduct]=useState(''),[points,setPoints]=useState('100')
 async function refresh(){const [c,a,b]=await Promise.all([supabase!.from('menu_coupons').select('*').eq('restaurant_id',shop.id),supabase!.from('menu_rewards_settings').select('enabled').eq('restaurant_id',shop.id).maybeSingle(),supabase!.from('menu_rewards_items').select('product_id,points').eq('restaurant_id',shop.id)]);if(c.error||a.error||b.error){setMessage('Não foi possível carregar as configurações.');return}setCoupons(c.data||[]);setEnabled(!!a.data?.enabled);setItems(Object.fromEntries((b.data||[]).map(x=>[x.product_id,x.points])))}
 useEffect(()=>{void refresh()},[shop.id])
 async function action(fn:()=>PromiseLike<any>){setBusy(true);setMessage('');try{const result=await fn();if(result.error)throw result.error;await refresh();setMessage('Configuração salva.')}catch(e:any){setMessage(e.message||'Não foi possível salvar.')}finally{setBusy(false)}}
 async function toggleRewards(next:boolean){await action(async()=>{if(next&&!Object.keys(items).length){const preferred=products.filter(p=>p.available&&/fritas|batata|porção|porcao|refrigerante|coca|suco/i.test(p.name));const seed=(preferred.length?preferred:products.filter(p=>p.available)).slice(0,3);if(seed.length){const res=await supabase!.from('menu_rewards_items').upsert(seed.map(p=>({restaurant_id:shop.id,product_id:p.id,points:Math.max(10,Math.ceil(Number(p.price)*10))})));if(res.error)return res}}return supabase!.from('menu_rewards_settings').upsert({restaurant_id:shop.id,enabled:next})})}
 return <section className="panel-card"><div className="panel-head"><div><h3>{mode==='coupons'?'Cupons de desconto':'Recompensas de clientes'}</h3><p>{mode==='coupons'?'Crie códigos com validade para incentivar compras.':'Ative o programa e escolha os produtos que podem ser trocados por pontos.'}</p></div></div>{message&&<p role="status">{message}</p>}{mode==='coupons'?<><form className="settings-form" onSubmit={e=>{e.preventDefault();void action(()=>supabase!.from('menu_coupons').upsert({restaurant_id:shop.id,code:code.trim().toUpperCase(),kind,value:kind==='free_delivery'?0:Number(value),min_order:kind==='fixed'?Number(minOrder):0,expires_at:new Date(expiry+'T23:59:59-03:00').toISOString(),active:true}))}}><label>Código<input required pattern="[A-Za-z0-9_-]{2,30}" value={code} onChange={e=>setCode(e.target.value.toUpperCase())} placeholder="EX: VOLTE10"/></label><label>Tipo<select value={kind} onChange={e=>setKind(e.target.value)}><option value="percent">Porcentagem (%)</option><option value="fixed">Valor fixo (R$)</option><option value="free_delivery">Tele grátis (entrega grátis)</option></select></label>{kind==='free_delivery'?<p>O cupom desconta 100% da taxa de entrega, sem alterar o preço dos produtos.</p>:<label>Desconto<input required type="number" min="0.01" max={kind==='percent'?100:99999} step="0.01" value={value} onChange={e=>setValue(e.target.value)}/></label>}{kind==='fixed'&&<label>Pedido mínimo (R$)<input required type="number" min={Math.max(0.01,Number(value)||0)} step="0.01" value={minOrder} onChange={e=>setMinOrder(e.target.value)}/><small>Valor mínimo em produtos, antes do desconto e sem taxa de entrega.</small></label>}<label>Válido até<input required type="date" value={expiry} onChange={e=>setExpiry(e.target.value)}/></label><button className="btn primary" disabled={busy}>Salvar cupom</button></form><div className="product-admin-list">{coupons.map(c=><div className="product-admin" key={c.code}><div className="product-admin-info"><b>{c.code}</b><span>{c.kind==='free_delivery'?'Tele grátis':c.kind==='percent'?c.value+'%':money(c.value)} {c.kind==='fixed'?' · Mínimo: '+money(Number(c.min_order)):''} · até {new Date(c.expires_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})}</span></div><button className={'availability '+(c.active?'yes':'no')} disabled={busy} onClick={()=>void action(()=>supabase!.from('menu_coupons').update({active:!c.active}).eq('restaurant_id',shop.id).eq('code',c.code))}>{Date.parse(c.expires_at)<=Date.now()?'Vencido':c.active?'Ativo':'Desativado'}</button><button className="btn outline small" disabled={busy} onClick={()=>{setCode(c.code);setKind(c.kind);setValue(String(c.value));setMinOrder(String(c.min_order||30));setExpiry(new Date(c.expires_at).toLocaleDateString('en-CA',{timeZone:'America/Sao_Paulo'}))}}>Editar</button></div>)}</div></>:<>{<><label className="check-label"><input type="checkbox" checked={enabled} disabled={busy} onChange={e=>void toggleRewards(e.target.checked)}/> Ativar recompensas de clientes</label><p><b>1 ponto por R$ 1 gasto</b> em produtos, após concluir o pedido. Frete não gera pontos.</p><form className="settings-form" onSubmit={e=>{e.preventDefault();void action(()=>supabase!.from('menu_rewards_items').upsert({restaurant_id:shop.id,product_id:product,points:Number(points)}))}}><label>Produto para recompensa<select required value={product} onChange={e=>{setProduct(e.target.value);setPoints(String(items[e.target.value]||100))}}><option value="">Escolha um produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label><label>Pontos necessários<input required type="number" min="1" max="1000000" step="1" value={points} onChange={e=>setPoints(e.target.value)}/></label><button className="btn primary" disabled={busy}>Salvar recompensa</button></form><div className="product-admin-list">{Object.entries(items).map(([id,pts])=><div className="product-admin" key={id}><div className="product-admin-info"><b>{products.find(p=>p.id===id)?.name||'Produto'}</b><span>{pts} pontos</span></div><button className="btn outline small" onClick={()=>{setProduct(id);setPoints(String(pts))}}>Editar</button><button className="btn outline small" disabled={busy} onClick={()=>void action(()=>supabase!.from('menu_rewards_items').delete().eq('restaurant_id',shop.id).eq('product_id',id))}>Remover</button></div>)}</div></>}</>}</section>
}
function BusinessReport({shop}:{shop:Restaurant}){
 const [days,setDays]=useState(30),[data,setData]=useState<any>(null),[error,setError]=useState(false)
 useEffect(()=>{let current=true;setData(null);setError(false);supabase!.rpc('menu_management_report',{p_shop:shop.id,p_days:days}).then(r=>{if(current){setData(r.data);setError(!!r.error)}});return()=>{current=false}},[shop.id,days])
 return <section className="panel-card mk-tools"><div className="panel-head"><h3>Desempenho do restaurante</h3><select aria-label="Período" value={days} onChange={e=>setDays(+e.target.value)}>{[7,30,90].map(n=><option key={n} value={n}>Últimos {n} dias</option>)}</select></div>
 {error?<p>Não foi possível carregar o relatório.</p>:!data?<p>Carregando…</p>:!data.orders?<p>Nenhum pedido neste período.</p>:<><div className="mk-cards">{[['Vendas concluídas',money(data.total)],['Ticket médio',money(data.average)],['Pedidos concluídos',data.completed+' de '+data.orders],['Cancelamentos',data.cancelled],['Clientes com mais de uma compra',data.repeat],['Hora com mais pedidos',data.peak==null?'—':data.peak+'h às '+data.peak+'h59']].map(([label,value])=><div className="stat-card" key={label}><small>{label}</small><b>{value}</b></div>)}</div>
 <p>Os valores incluem taxas e descontos dos pedidos concluídos. Os horários seguem o horário de Brasília.</p>
 <h3>Vendas por modalidade</h3>{data.modes?.map((m:any)=><div className="mk-line" key={m.delivery_type}><span>{serviceLabel(m.delivery_type)} · {m.qty} pedido(s)</span><strong>{money(m.amount)}</strong></div>)}
 <h3>Produtos mais vendidos</h3><small>Valores dos itens antes de descontos do pedido e taxas de entrega.</small>{data.items?.map((m:any)=><div className="mk-line" key={m.product_name}><span>{m.qty} × {m.product_name}</span><strong>{money(m.amount)}</strong></div>)}{!data.completed&&<p>Ainda não há vendas concluídas.</p>}</>}</section>
}
function MenuDesign({shop,saved}:{shop:Restaurant;saved:(style:any)=>void}){
 const [style,change]=useState<any>({layout:'normal',font:'default',banner:'',color:'#325340',motion:true,...shop.menu_style})
 const [msg,setMsg]=useState('')
 async function save(){setMsg('Salvando…');const r=await supabase!.from('restaurants').update({menu_style:style}).eq('id',shop.id).select('id').single();if(!r.error)saved(style);setMsg(r.error?'Não foi possível salvar.':'Cardápio atualizado.')}
 return <section className="panel-card mk-tools"><h3>Personalizar cardápio</h3><div className="mk-cards"><label>Produtos<select value={style.layout} onChange={e=>change({...style,layout:e.target.value})}><option value="normal">Padrão</option><option value="list">Lista em uma coluna</option><option value="square">Fotos quadradas</option></select></label><label>Estilo dos títulos<select value={style.font} onChange={e=>change({...style,font:e.target.value})}><option value="default">Padrão</option><option value="classic">Clássico</option><option value="bold">Letras maiúsculas</option></select></label></div>
 <label>Faixa de destaque<input maxLength={120} placeholder="Ex.: Retire no balcão até as 23h" value={style.banner} onChange={e=>change({...style,banner:e.target.value})}/></label><label>Cor da faixa<input type="color" value={style.color} onChange={e=>change({...style,color:e.target.value})}/></label>
 <label><input type="checkbox" checked={style.motion} onChange={e=>change({...style,motion:e.target.checked})}/> Mostrar emojis animados</label>
 <MenuRibbon design={style}/><div className="mk-line"><button type="button" className="btn primary" onClick={save}>Salvar personalização</button><a target="_blank" rel="noreferrer" href={'/m/'+shop.slug}>Ver cardápio ↗</a></div><small role="status">{msg}</small></section>
}
function MenuRibbon({design}:{design:any}){
 if(typeof design?.banner!=='string'||!design.banner.trim())return null
 const color=/^#[a-f0-9]{6}$/i.test(design.color)?design.color:'#325340'
 const [r,g,b]=[1,3,5].map(i=>parseInt(color.slice(i,i+2),16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4)
 return <div className="mk-ribbon" style={{backgroundColor:color,color:r*.2126+g*.7152+b*.0722>.179?'#000':'#fff'}}>{design.banner.slice(0,120)}</div>
}
function HelpDesk({shop}:{shop?:Restaurant}){
 const [rows,setRows]=useState<any[]>([]),[msg,setMsg]=useState(''),[busy,setBusy]=useState(false)
 async function loadTickets(){let q=supabase!.from('menu_support').select('*').order('created_at',{ascending:false});if(shop)q=q.eq('restaurant_id',shop.id);const r=await q;if(r.error)setMsg('Não foi possível consultar os chamados.');else setRows(r.data||[])}
 useEffect(()=>{void loadTickets()},[shop?.id])
 async function send(e:FormEvent<HTMLFormElement>,id?:string){e.preventDefault();if(busy)return;const form=e.currentTarget,values=new FormData(form);setBusy(true);const q=shop?supabase!.from('menu_support').insert({restaurant_id:shop.id,subject:values.get('subject'),body:values.get('body')}):supabase!.from('menu_support').update({reply:values.get('reply')}).eq('id',id);const r=await q.select('id').single();setBusy(false);if(r.error){setMsg('Confira os dados e tente novamente.');return}form.reset();setMsg(shop?'Chamado enviado. A resposta aparecerá aqui.':'Resposta publicada.');await loadTickets()}
 return <section className="panel-card mk-tools"><div className="mk-line"><h3>Suporte exclusivo · Gestão Completa</h3><button className="btn outline small" onClick={loadTickets}>Atualizar</button></div>
 {shop&&<form onSubmit={e=>send(e)}><label>Assunto<input name="subject" required minLength={3} maxLength={100}/></label><label>Como podemos ajudar?<textarea name="body" required minLength={5} maxLength={1800} placeholder="Descreva o que aconteceu. Não envie senhas ou dados de pagamento."/></label><button disabled={busy} className="btn primary">Abrir chamado</button></form>}<small role="status">{msg}</small>
 {rows.map(t=><article className="stat-card" key={t.id}><small>{new Date(t.created_at).toLocaleString('pt-BR')} · {t.reply?'Respondido':'Aguardando resposta'}{!shop&&' · Loja '+t.restaurant_id}</small><strong>{t.subject}</strong><p>{t.body}</p>{t.reply?<p><b>Equipe Kopcode</b> · {t.reply}</p>:!shop&&<form onSubmit={e=>send(e,t.id)}><textarea name="reply" required maxLength={1800} aria-label="Resposta"/><button disabled={busy} className="btn primary">Responder</button></form>}</article>)}</section>
}
function Campaigns({shop}:{shop:Restaurant}){
 const [people,setPeople]=useState<any[]>([]),[coupons,setCoupons]=useState<any[]>([]),[days,setDays]=useState(30),[code,setCode]=useState(''),[note,setNote]=useState('Que tal pedir seu favorito hoje?'),[error,setError]=useState('')
 useEffect(()=>{Promise.all([supabase!.rpc('menu_campaign_contacts',{p_shop:shop.id}),supabase!.from('menu_coupons').select('*').eq('restaurant_id',shop.id).eq('active',true).gt('expires_at',new Date().toISOString())]).then(([p,c])=>{if(p.error||c.error)setError('Não foi possível carregar a campanha.');setPeople(p.data||[]);setCoupons(c.data||[])})},[shop.id])
 const coupon=coupons.find(c=>c.code===code&&Date.parse(c.expires_at)>Date.now())
 const filtered=people.filter(p=>Date.parse(p.last_order)<=Date.now()-days*86400000)
 const copy=[note.trim(),coupon&&('Cupom '+coupon.code+' · '+(coupon.kind==='free_delivery'?'Entrega grátis':coupon.kind==='percent'?coupon.value+'% de desconto':money(+coupon.value)+' de desconto')+(+coupon.min_order?' em pedidos a partir de '+money(+coupon.min_order):'')+' até '+new Date(coupon.expires_at).toLocaleDateString('pt-BR',{timeZone:'America/Sao_Paulo'})),location.origin+'/m/'+shop.slug].filter(Boolean).join('\n')
 return <section className="panel-card mk-tools"><h3>Repescagem e promoções</h3><p>Selecione quem está há algum tempo sem pedir. Só aparecem clientes que aceitaram ofertas no último pedido. Revise e confirme cada envio no WhatsApp da loja.</p><div className="mk-cards"><label>Último pedido<select value={days} onChange={e=>setDays(+e.target.value)}>{[0,7,15,30,60,90].map(n=><option key={n} value={n}>{n?'Há '+n+' dias ou mais':'Todos os interessados'}</option>)}</select></label><label>Cupom<select value={code} onChange={e=>setCode(e.target.value)}><option value="">Sem cupom</option>{coupons.map(c=><option key={c.code}>{c.code}</option>)}</select></label></div><label>Mensagem<textarea value={note} maxLength={400} onChange={e=>setNote(e.target.value)}/></label><p style={{whiteSpace:'pre-line'}}>{copy}</p><small>{error||filtered.length+' cliente(s) neste filtro'}</small>{filtered.map(p=><div className="mk-line" key={p.phone}><span>{p.customer} · {new Date(p.last_order).toLocaleDateString('pt-BR')}</span><a className="btn outline small" target="_blank" rel="noreferrer" href={'https://wa.me/'+p.phone+'?text='+encodeURIComponent('Olá, '+p.customer.split(' ')[0]+'! Aqui é da '+shop.name+'.\n'+copy)}>Abrir WhatsApp</a></div>)}</section>
}

function MenuAiSettings({shop}:{shop:Restaurant}){
 const [status,setStatus]=useState<{connected?:boolean;enabled?:boolean;configured?:boolean;qrcode?:string;test_phone?:string|null}>({});
 const [busy,setBusy]=useState(''),[message,setMessage]=useState('');
 async function action(type:string){
  if(!supabase||busy)return;setBusy(type);setMessage('');
  try{const {data,error}=await supabase.functions.invoke('menu-ai-whatsapp',{body:{restaurant_id:shop.id,action:type,production:type==='enable'}});if(error){let detail='';try{detail=(await error.context.json()).error}catch{}throw Error(detail||error.message)}if(data?.error)throw Error(data.error);setStatus(prev=>({...prev,...data,qrcode:data.connected||type==='disconnect'?undefined:data.qrcode||prev.qrcode}));setMessage(data.message||(data.configured===false?'Integração ainda não configurada pelo administrador.':data.connected?'Sessão aberta na Evolution.':'WhatsApp ainda não conectado.'))}catch(e:any){setMessage(e?.message||'Falha na conexão.')}finally{setBusy('')}
 }
 useEffect(()=>{void action('status')},[shop.id]);
 return <div className="panel-card"><div className="panel-head"><div><h3><MessageCircle size={20}/> WhatsApp da loja</h3><p>{shop.plan==='basic'?'Avisos automáticos de pedidos. A IA está disponível a partir do Premium.':'Atendimento com IA e avisos de pedidos.'}</p></div><span className={'availability '+(status.enabled?'yes':'no')}>{status.enabled?'Ativo':'Desativado'}</span></div>
 <div style={{display:'grid',gap:14,maxWidth:640}}><div className="restaurant-location-settings"><b>1. Conecte o WhatsApp</b><p>Abra o WhatsApp no celular, vá em Configurações ou menu ⋮ → Aparelhos conectados → Conectar um aparelho e leia o QR Code.</p><div><span className={'availability '+(status.connected?'yes':'no')}>{status.connected?'Sessão aberta':'Não conectado'}</span></div><button type="button" className="btn primary" disabled={!!busy} onClick={()=>void action('qr')}>{busy==='qr'?'Gerando...':'Gerar QR Code'}</button>{status.qrcode&&<img src={status.qrcode} alt="QR Code para vincular o WhatsApp" style={{width:240,maxWidth:'100%',background:'#fff',padding:10,borderRadius:12,justifySelf:'center'}}/>}<button type="button" className="btn outline" disabled={!!busy} onClick={()=>void action('status')}>Verificar conexão</button></div>
 <div className="restaurant-location-settings"><b>2. Ativar atendimento</b><p>{shop.plan!=='basic'&&'A IA responde às mensagens privadas dos clientes.'} Os avisos de pedidos são enviados automaticamente ao WhatsApp informado pelo cliente.</p><button type="button" className="btn primary" disabled={!!busy||!status.connected||!!status.enabled} onClick={()=>void action('enable')}>{shop.plan==='basic'?'Ativar avisos de pedidos':'Ativar IA e avisos'}</button><button type="button" className="btn outline" disabled={!!busy} onClick={()=>void action('disable')}>Desativar atendimento</button><button type="button" className="btn outline" disabled={!!busy||!status.connected} onClick={()=>{if(confirm('Desconectar o WhatsApp deste restaurante?'))void action('disconnect')}}>Desconectar WhatsApp</button></div>{message&&<p role="status">{message}</p>}</div></div>
}
function usePanelTheme(shopId?:string){
 const key='menu-kopcode:panel-theme:'+shopId
 const [choice,setChoice]=useState({key:'',dark:false})
 let dark=choice.dark
 if(choice.key!==key){
  try{dark=!!shopId&&localStorage.getItem(key)==='dark'}catch{dark=false}
 }
 function choose(next:boolean){
  setChoice({key,dark:next})
  try{localStorage.setItem(key,next?'dark':'light')}catch{/* Use the in-session preference. */}
 }
 return {dark,choose}
}
const adminAlphabet = new Intl.Collator('pt-BR',{sensitivity:'base',numeric:true})
function orderedProducts(items:Product[],order?:string[]|null){
 const rank=new Map((order||[]).map((id,i)=>[id,i] as const))
 return items.slice().sort((a,b)=>(rank.get(a.id)??Number.MAX_SAFE_INTEGER)-(rank.get(b.id)??Number.MAX_SAFE_INTEGER)||adminAlphabet.compare(a.name.trim(),b.name.trim())||a.id.localeCompare(b.id))
}
type SaveOrder=(categoryId:string,order:string[]|null)=>void
function ProductOrder({category,items,saved,children}:{category:Category;items:Product[];saved:SaveOrder;children:ReactNode}){
 const [draft,setDraft]=useState<string[]|null>(null)
 const [reset,setReset]=useState(false)
 const [busy,setBusy]=useState(false)
 const [note,setNote]=useState('')
 const custom=!!category.product_order?.length
 const byId=new Map(items.map(p=>[p.id,p] as const))
 function reorder(next:string[]){if(!busy){setDraft(next);setReset(false)}}
 function move(i:number,by:number){
  if(!draft||i+by<0||i+by>=draft.length)return
  const next=draft.slice()
  next.splice(i+by,0,...next.splice(i,1))
  reorder(next)
 }
 async function save(){
  if(!supabase||!draft||busy)return
  setBusy(true);setNote('')
  try{
   const order=reset?null:draft
   const {error}=await supabase.from('categories').update({product_order:order}).eq('id',category.id).eq('restaurant_id',items[0].restaurant_id).select('id').single()
   if(error)throw error
   saved(category.id,order);setDraft(null);setNote('Ordem salva no cardápio.')
  }catch{setNote('Não foi possível salvar. Atualize a página e tente novamente.')}
  finally{setBusy(false)}
 }
 const row={display:'flex',alignItems:'center',gap:8,flexWrap:'wrap' as const,margin:'10px 0'}
 return <>
  {!draft?<><div style={row}>
   <small style={{marginRight:'auto'}}>{custom?'Ordem personalizada':'Ordem alfabética (A–Z)'}</small>
   <button type="button" className="btn outline small" onClick={()=>{setNote('');setReset(false);setDraft(items.map(p=>p.id))}}>Ordenar produtos</button>
  </div>{note&&<small role="status">{note}</small>}{children}</>:<div style={{padding:12,border:'1px solid var(--line)',borderRadius:12,marginTop:8}}>
   <p>{reset?'A ordem alfabética será aplicada ao salvar.':'Arraste pelos seis pontos ou use as setas. Novos produtos entram no fim da ordem personalizada.'}</p>
   <CategoryDragList ids={draft} change={reorder}>
    {draft.map((id,i)=>{
     const product=byId.get(id)
     return product&&<CategoryDragRow key={id} id={id} name={product.name} disabled={busy||draft.length<2}>
      <span style={{flex:'1 1 100px',minWidth:0,overflowWrap:'anywhere'}}>{i+1}. {product.name}</span>
      <div style={{display:'flex',gap:4}}>
       <button type="button" className="btn outline small" style={{minHeight:44,minWidth:44}} aria-label={'Subir '+product.name} disabled={busy||i===0} onClick={()=>move(i,-1)}>↑</button>
       <button type="button" className="btn outline small" style={{minHeight:44,minWidth:44}} aria-label={'Descer '+product.name} disabled={busy||i===draft.length-1} onClick={()=>move(i,1)}>↓</button>
      </div>
     </CategoryDragRow>
    })}
   </CategoryDragList>
   <div style={row}>
    <button type="button" className="btn outline small" disabled={busy||reset} onClick={()=>{setDraft(orderedProducts(items).map(p=>p.id));setReset(true)}}>Voltar para A–Z</button>
    <button type="button" className="btn outline small" disabled={busy} onClick={()=>{setDraft(null);setNote('')}}>Cancelar</button>
    <button type="button" className="btn primary small" disabled={busy} onClick={()=>void save()}>{busy?'Salvando…':'Salvar ordem'}</button>
   </div>
   {note&&<p role="alert">{note}</p>}
  </div>}
 </>
}
function groupAdminProducts(products:Product[],categories:Category[],query:string){
 const fold=(s:string)=>s.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim()
 const search=fold(query)
 const names=new Map(categories.map(c=>[c.id,c.name.trim()]))
 const groups=new Map<string,{id:string;name:string;items:Product[]}>()
 for(const product of products){
  const id=product.category_id&&names.get(product.category_id)?product.category_id:''
  const name=names.get(id)||'Sem categoria'
  if(search&&!fold(name).includes(search)&&!fold(product.name).includes(search))continue
  let group=groups.get(id)
  if(!group){group={id,name,items:[]};groups.set(id,group)}
  group.items.push(product)
 }
 const compare=(a:{name:string},b:{name:string})=>adminAlphabet.compare(a.name.trim(),b.name.trim())
 const result=Array.from(groups.values()).sort((a,b)=>Number(!a.id)-Number(!b.id)||compare(a,b))
 for(const group of result)group.items=orderedProducts(group.items,categories.find(c=>c.id===group.id)?.product_order)
 return result
}
function AdminProductList({products,categories,children,saved}:{saved:SaveOrder;products:Product[];categories:Category[];children:(product:Product)=>ReactNode}){
 const [query,setQuery]=useState('')
 const [closed,setClosed]=useState(new Set<string>())
 const groups=groupAdminProducts(products,categories,query)
 const expanded=groups.some(g=>!closed.has(g.id))
 if(!products.length)return <Empty text="Você ainda não cadastrou produtos."/>
 return <>
  <div style={{display:'flex',alignItems:'center',gap:10,flexWrap:'wrap',marginBottom:14}}>
   <label style={{display:'flex',alignItems:'center',gap:8,flex:'1 1 210px',minWidth:0,border:'1px solid var(--line)',borderRadius:10,padding:'0 12px'}}>
    <Search size={16} aria-hidden="true"/>
    <input type="search" aria-label="Buscar produto ou categoria" placeholder="Buscar produto ou categoria" style={{flex:1,minWidth:0,border:0,background:'transparent',color:'inherit',padding:'12px 0'}} value={query} onChange={e=>{setQuery(e.target.value);setClosed(new Set<string>())}}/>
   </label>
   {groups.length>1&&<button type="button" className="btn outline small" onClick={()=>setClosed(new Set(expanded?groups.map(g=>g.id):[]))}>{expanded?'Recolher categorias':'Abrir categorias'}</button>}
  </div>
  {!groups.length&&<Empty text="Nenhum produto ou categoria encontrado."/>}
  {groups.map(g=><section key={g.id} style={{minWidth:0,marginBottom:12}}>
   <h4 style={{margin:0}}>
    <button type="button" aria-expanded={!closed.has(g.id)} style={{display:'flex',alignItems:'center',gap:10,width:'100%',textAlign:'left',padding:'12px 14px',background:'color-mix(in srgb, var(--ink) 6%, transparent)',color:'var(--ink)',border:'1px solid var(--line)',borderRadius:10,fontWeight:700,fontSize:15}} onClick={()=>setClosed(prev=>{const next=new Set(prev);if(next.has(g.id))next.delete(g.id);else next.add(g.id);return next})}>
     <span style={{flex:1,overflowWrap:'anywhere'}}>{g.name}</span>
     <span style={{fontSize:12,fontWeight:500}}>{g.items.length} {g.items.length===1?'produto':'produtos'}</span>
     <span aria-hidden="true" style={{fontSize:18}}>{closed.has(g.id)?'+':'−'}</span>
    </button>
   </h4>
   {!closed.has(g.id)&&(g.id&&!query.trim()?<ProductOrder key={g.items.map(p=>p.id).slice().sort().join(',')} category={categories.find(c=>c.id===g.id)!} items={g.items} saved={saved}>{g.items.map(children)}</ProductOrder>:<>{g.id&&query.trim()&&<button type="button" className="btn outline small" onClick={()=>setQuery('')}>Limpar busca para ordenar</button>}{g.items.map(children)}</>)}
  </section>)}
 </>
}
function Dashboard(){const nav=useNavigate();const [tab,setTab]=useState(new URLSearchParams(location.search).get('tab')==='orders'?'orders':location.search.includes('billing=1')?'plans':'overview');const [notificationOrder,setNotificationOrder]=useState<Order|null>(null);const [paying,setPaying]=useState('');const [feeSaving,setFeeSaving]=useState(false);const [stage,setStage]=useState('');const [term,setTerm]=useState('');const [message,setMessage]=useState('');const [productOpen,setProductOpen]=useState(false);const [editing,setEditing]=useState<Product|null>(null);const [customers,setCustomers]=useState<RestaurantCustomer[]>([]);const [customersLoading,setCustomersLoading]=useState(false);const [customerSearch,setCustomerSearch]=useState('');const {shop,setShop,products,setProducts,categories,setCategories,addons,orders,setOrders,stockMovements,loading,user,load}=useShop()
 const [hoursDraft,setHoursDraft]=useState<Record<string,DayHours>>({...defaultHours})
 const [manualDraft,setManualDraft]=useState<'auto'|'open'|'closed'>('auto')
 useEffect(()=>{if(shop){setHoursDraft(Object.fromEntries(weekdayKeys.map(key=>[key,normalizeDay(shop.opening_hours?.[key])])));setManualDraft(shop.manual_status==='closed'?'closed':shop.manual_status==='open'?'open':'auto')}},[shop?.id])
 useEffect(()=>{if(!loading&&!user&&supabase)nav('/entrar'+(new URLSearchParams(location.search).get('tab')==='orders'?location.search:''))},[loading,user])
 useEffect(()=>{const id=new URLSearchParams(location.search).get('order');if(!shop?.id||!user||!supabase||!id||!/^[0-9a-f-]{36}$/i.test(id))return;let active=true;setTab('orders');supabase.from('orders').select('*,order_items(*)').eq('restaurant_id',shop.id).eq('id',id).maybeSingle().then(({data,error})=>{if(!active)return;if(error||!data){setMessage('Pedido não encontrado nesta loja.');return}setNotificationOrder(data as Order)});return()=>{active=false}},[shop?.id,user?.id])
 const theme=usePanelTheme(shop?.id)
 const printer=usePrintQueue(shop,setMessage)
 const mobileEnabled=useMobilePrinting(shop?.id)
 useEffect(()=>{const id=shop?.id;return()=>{if(id)disconnectPrinter(id)}},[shop?.id])
 async function saveOrderChannel(mode:string){if(!shop||!supabase)return;const {data,error}=await supabase.from("restaurants").update({order_channel:mode}).eq("id",shop.id).select("order_channel").single();if(error){setMessage(error.message);return}setShop({...shop,order_channel:data.order_channel});setMessage("Modo de recebimento atualizado.")}
 useEffect(()=>{
 if(!shop||!supabase)return
 const db=supabase,id=shop.id
 let live=true
 const seen=new Set<string>()
 async function receive(orderId:string){
 if(!live)return
 const isNew=!seen.has(orderId)
 if(!isNew)return
 if(seen.size>1000)seen.delete([...seen][0]);seen.add(orderId)
 const {data}=await db.from('orders').select('*,order_items(*)').eq('restaurant_id',id).eq('id',orderId).maybeSingle()
 if(!live)return
 if(!data?.order_items?.length){seen.delete(orderId);setMessage('Pedido pendente de leitura. Confira a central de pedidos.');return}
 const order=data as Order
 setOrders(v=>[order,...v.filter(x=>x.id!==order.id)].slice(0,100))
 printer.enqueue(order)
 if(shop?.order_channel!=='whatsapp')setMessage('Novo pedido recebido!')
 // System notifications are sent by the server; avoid duplicate realtime notifications.
 }
 const ch=db.channel('orders-'+id).on('postgres_changes',{event:'INSERT',schema:'public',table:'orders',filter:'restaurant_id=eq.'+id},payload=>{void receive(payload.new.id)}).on('postgres_changes',{event:'UPDATE',schema:'public',table:'orders',filter:'restaurant_id=eq.'+id},payload=>{if(payload.new.status!=='new')printer.discard(payload.new.id);setOrders(v=>v.map(o=>o.id===payload.new.id?{...o,status:payload.new.status}:o))}).subscribe()
 let cursor=new Date().toISOString()
 async function catchup(){
 const start=printer.configuredAt();if(!start)return
 const {data}=await db.from('orders').select('*,order_items(*)').eq('restaurant_id',id).eq('status','new').gte('created_at',start).order('created_at').limit(500)
 if(live)for(const row of data||[])if(row.order_items?.length)printer.enqueue(row as Order)
 }
 void catchup()
 const timer=window.setInterval(async()=>{
 const end=new Date().toISOString()
 const {data,error}=await db.from('orders').select('id').eq('restaurant_id',id).eq('status','new').gte('created_at',cursor).order('created_at')
 if(error||!live)return
 for(const row of data||[])await receive(row.id)
 cursor=new Date(Date.parse(end)-30000).toISOString()
 void catchup()
 },15000)
 return()=>{live=false;clearInterval(timer);void db.removeChannel(ch)}
 },[shop?.id,shop?.plan,shop?.order_channel])
 useEffect(()=>{
  if(shop?.id&&supabase)void syncOrderPush(supabase,shop.id).catch(()=>setMessage('Confira a ativação na aba Notificações.'))
 },[shop?.id])
 if(!supabase)return <SetupNotice/>;if(loading)return <div className="loading">Carregando painel...</div>;if(!user)return null;if(!shop)return <div className="setup"><h2>Configure seu negócio</h2><p>Não encontramos um negócio vinculado a esta conta.</p><button className="btn primary" onClick={()=>nav('/cadastro')}>Criar conta novamente</button></div>
 async function loadCustomers(){
  if(!supabase||!shop)return;
  setCustomersLoading(true);
  const {data,error}=await supabase.rpc('restaurant_admin_customer_list',{p_restaurant_id:shop.id});
  if(error)setMessage(error.message);else setCustomers((data||[]) as RestaurantCustomer[]);
  setCustomersLoading(false);
 }

 const count=orders.length;const revenue=orders.filter(o=>o.status!=='cancelled').reduce((s,o)=>s+Number(o.total),0)
 async function saveProduct(p:Partial<Product>){if(!supabase){setMessage('Configure o Supabase antes de salvar produtos.');return}const payload={...p,restaurant_id:shop!.id};const result=p.id?await supabase!.from('products').update(payload).eq('id',p.id):await supabase!.from('products').insert(payload);if(result.error){setMessage(result.error.message);return}await load(shop!.id);setProductOpen(false);setEditing(null);setMessage('Produto salvo com sucesso.')}
 async function saveShop(e:FormEvent<HTMLFormElement>){e.preventDefault();const fd=new FormData(e.currentTarget);const modes=fd.getAll('service_modes').map(String);if(!modes.length){setMessage('Selecione pelo menos uma modalidade de atendimento.');return}fd.delete('service_modes');
 const times:Partial<Pick<Restaurant,'delivery_minutes'|'pickup_minutes'|'dine_in_minutes'>>={}
 for(const {field} of Object.values(etaFields)){
   const minutes=Number(fd.get(field))
   if(!Number.isInteger(minutes)||minutes<1||minutes>1440){setMessage('Informe um tempo de 1 a 1440 minutos para cada modalidade.');return}
   times[field]=minutes
   fd.delete(field)
 }
 const changes=Object.fromEntries(fd.entries()) as Record<string,string>;let slugInput=(changes.slug||shop!.slug).trim();if(/^https?:\/\//i.test(slugInput)){try{const parsed=new URL(slugInput);if(parsed.hostname!=='menu.kopcode.com.br'||!parsed.pathname.startsWith('/m/'))throw Error();slugInput=decodeURIComponent(parsed.pathname.split('/')[2]||'')}catch{setMessage('Use somente o endereço do seu cardápio Menu Kopcode.');return}}const normalizedSlug=slugInput.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'');if(normalizedSlug.length<3||normalizedSlug.length>100){setMessage('O link deve ter entre 3 e 100 caracteres.');return}changes.slug=normalizedSlug;const deliveryFee=Number(String(changes.delivery_fee||'0').replace(',','.'));if(!Number.isFinite(deliveryFee)||deliveryFee<0||deliveryFee>9999.99){setMessage('Informe uma taxa de entrega válida.');return}const location={street:changes.street||'',number:changes.number||'',complement:changes.complement||'',neighborhood:changes.neighborhood||'',city:changes.city||'',state:changes.state||'',postal_code:changes.postal_code||''};const address=[location.street,location.number,location.complement,location.neighborhood,location.city,location.state,location.postal_code].filter(Boolean).join(', ')||shop!.address||'';const mapsUrl=(changes.maps_url||'').trim();if(mapsUrl&&!validMapsUrl(mapsUrl)){setMessage('Cole um link de compartilhamento válido do Google Maps.');return}const payload={...changes,...times,...location,address,maps_url:mapsUrl,service_modes:modes,delivery_fee:Math.round(deliveryFee*100)/100};const {error}=await supabase!.from('restaurants').update(payload).eq('id',shop!.id);if(error){setMessage(error.code==='23505'?'Este endereço já está em uso. Escolha outro.':error.message);return}setShop({...shop!,...payload} as Restaurant);setMessage('Dados do negócio atualizados. Seu link anterior continua funcionando.')}
 async function saveProductDeliveryFee(e:FormEvent<HTMLFormElement>){
 e.preventDefault()
 if(!shop||!supabase||feeSaving)return
 const input=String(new FormData(e.currentTarget).get('delivery_fee')||'').trim().replace(',','.')
 const fee=Number(input)
 if(!input||!Number.isFinite(fee)||fee<0||fee>9999.99){setMessage('Informe uma taxa de entrega válida.');return}
 const value=Math.round(fee*100)/100
 setFeeSaving(true)
 try{
 const {data,error}=await supabase.from('restaurants').update({delivery_fee:value}).eq('id',shop.id).select('delivery_fee').single()
 if(error||!data){setMessage('Não foi possível salvar a taxa. Tente novamente.');return}
 setShop(current=>current&&current.id===shop.id?{...current,delivery_fee:Number(data.delivery_fee)}:current)
 setMessage('Taxa de entrega atualizada no cardápio.')
 }catch{setMessage('Não foi possível salvar a taxa. Confira sua conexão.')}finally{setFeeSaving(false)}
 }

 async function status(o:Order,s:string){if(!shop||s===o.status)return;const {error}=await supabase!.from('orders').update({status:s}).eq('id',o.id).eq('restaurant_id',shop.id);if(error)setMessage(error.message);else {setOrders(v=>v.map(x=>x.id===o.id?{...x,status:s}:x));setMessage('Status do pedido atualizado.')}}
 async function signout(){if(shop)await disableOrderNotifications(supabase!,shop.id).catch(()=>{});await supabase!.auth.signOut();nav('/')}
 async function upload(file:File,folder:string){const ext=file.name.split('.').pop();const path=shop!.id+'/'+folder+'/'+crypto.randomUUID()+'.'+ext;const {error}=await supabase!.storage.from('restaurant-media').upload(path,file,{upsert:true});if(error){setMessage(error.message);return ''}const {data}=supabase!.storage.from('restaurant-media').getPublicUrl(path);return data.publicUrl}
 const publicUrl='https://menu.kopcode.com.br/m/'+encodeURIComponent(shop.slug)
 async function saveHours(){const currentShop=shop;if(!currentShop||!supabase)return;if(Object.values(hoursDraft).some(day=>Object.values(normalizeDay(day)).some(h=>h.enabled&&(!Number.isFinite(minutes(h.open))||!Number.isFinite(minutes(h.close))||h.open===h.close)))){setMessage('Confira os horários: abertura e fechamento devem ser válidos e diferentes.');return}const {error}=await supabase.from('restaurants').update({opening_hours:hoursDraft,manual_status:manualDraft,is_open:manualDraft!=='closed'}).eq('id',currentShop.id);if(error){setMessage(error.message);return}setShop({...currentShop,opening_hours:hoursDraft,manual_status:manualDraft,is_open:manualDraft!=='closed'});setMessage('Horários e modo de funcionamento salvos.')}
 async function quickManualStatus(value:'auto'|'open'|'closed'){const currentShop=shop;if(!currentShop||!supabase)return;const {error}=await supabase.from('restaurants').update({manual_status:value,is_open:value!=='closed'}).eq('id',currentShop.id);if(error)setMessage(error.message);else{setManualDraft(value);setShop({...currentShop,manual_status:value,is_open:value!=='closed'});setMessage(value==='open'?'Estabelecimento forçado como ABERTO.':value==='closed'?'Estabelecimento forçado como FECHADO.':'Funcionamento automático ativado.')}}
 return <div className="dashboard" data-theme={theme.dark?'dark':'light'}><aside className="sidebar"><Brand/><div className="side-shop"><div className="shop-avatar">{shop.name.slice(0,1)}</div><div><b>{shop.name}</b><small>Plano {plans.find(p=>p.id===shop.plan)?.name||'Inicial'}</small></div></div><div className="side-label">MENU PRINCIPAL</div>{[['overview','Visão geral',LayoutDashboard],['orders','Pedidos',ShoppingBag],['qr','QR Code',QrCode],['printing','Configurar impressão',Printer],['notifications','Notificações',Bell],['customers','Clientes',Users],['history','Histórico mensal',CalendarDays],...(shop.plan!=='basic'?[['campaigns','Repescagem e promoções',MessageCircle] as any]:[]),...(shop.plan==='complete'?[['report','Desempenho',TrendingUp] as any,['design','Personalizar cardápio',ImagePlus] as any,['support','Suporte exclusivo',MessageCircle] as any]:[]),['products','Produtos',Package],['coupons','Cupons de desconto',Package],['rewards','Recompensas de clientes',Users],['stock','Estoque',Package],['categories','Categorias',MenuIcon],['addons','Adicionais',Plus],['settings','Minha loja',Settings],['ai',shop.plan==='basic'?'WhatsApp':'Atendimento com IA',MessageCircle],['hours','Horários',CalendarClock],['plans','Planos',TrendingUp]].map(([id,label,Icon]:any)=><button key={id} onClick={()=>{setTab(id);if(id==='customers')loadCustomers()}} className={'side-link '+(tab===id?'active':'')}><Icon size={18}/>{label}{id==='orders'&&orders.filter(o=>o.status==='new').length>0&&<i>{orders.filter(o=>o.status==='new').length}</i>}</button>)}<div className="side-bottom"><a href={publicUrl} target="_blank" rel="noreferrer" className="side-public"><Store size={17}/> Ver meu cardápio <ArrowRight size={14}/></a><button className="side-link" onClick={signout}><LogOut size={18}/> Sair da conta</button></div></aside><main className="dash-main"><header className="dash-header"><div><span className="muted">Painel do negócio</span><h1>{({ai:'WhatsApp',report:'Desempenho',design:'Personalizar cardápio',support:'Suporte exclusivo',campaigns:'Repescagem e promoções',overview:'Visão geral',orders:'Pedidos',qr:'QR Code do cardápio',printing:'Configurar impressão',notifications:'Notificações',customers:'Cadastros de clientes',history:'Histórico mensal',products:'Produtos',stock:'Estoque',categories:'Categorias',settings:'Minha loja',hours:'Horários de atendimento',plans:'Planos',addons:'Adicionais',coupons:'Cupons de desconto',rewards:'Recompensas de clientes'} as any)[tab]}</h1></div><div className="header-actions"><div className="panel-theme" role="group" aria-label="Tema do painel">
 <button type="button" aria-label="Tema claro" title="Tema claro" aria-pressed={!theme.dark} onClick={()=>theme.choose(false)}><Sun size={16}/><span>Claro</span></button>
 <button type="button" aria-label="Tema escuro" title="Tema escuro" aria-pressed={theme.dark} onClick={()=>theme.choose(true)}><Moon size={16}/><span>Escuro</span></button>
 </div><a href={publicUrl} target="_blank" rel="noreferrer" className="btn outline small"><Store size={15}/> Ver cardápio</a><button className="icon-btn" title="Configurar notificações de pedidos" aria-label="Configurar notificações de pedidos" onClick={()=>setTab('notifications')}><Bell size={18}/></button><div className="user-dot">{shop.name.slice(0,1)}</div></div></header>{message&&<div className="toast" onClick={()=>setMessage('')}>{message}<X size={15}/></div>}{tab==='overview'&&!mobileEnabled&&printer.mode==='off'&&(shop.order_channel==='print'||!shop.order_channel||shop.order_channel==='legacy')&&<div className="printing-notice"><Printer size={22}/><div><b>Impressão automática (opcional)</b><p>Configure a impressão no computador ou celular.</p></div><button className="btn primary small" onClick={()=>setTab('printing')}>Configurar impressora</button></div>}
 {tab==='overview'&&<><div className="welcome-banner"><div><span>SUA LOJA ONLINE</span><h2>Olá! Vamos vender mais hoje?</h2><p>Compartilhe seu cardápio e acompanhe os pedidos por aqui.</p><div style={{display:"flex",gap:8,flexWrap:"wrap"}}><button type="button" className="btn white small" onClick={()=>setTab('qr')}><QrCode size={18}/> QR Code do cardápio</button><button onClick={()=>navigator.clipboard?.writeText(publicUrl)} className="btn white small">Copiar link do cardápio</button></div></div><div className="welcome-illustration">🍽️</div></div><div className="panel-card shop-open-control"><div className="panel-head"><div><h3>Funcionamento agora</h3><p>{restaurantAcceptsOrders(shop)?'Seu cardápio está recebendo pedidos.':'Seu cardápio está fechado para pedidos.'}</p></div><span className={'availability '+(restaurantAcceptsOrders(shop)?'yes':'no')}>{restaurantAcceptsOrders(shop)?'Aberto':'Fechado'}</span></div><div className="manual-status-actions"><button className={'btn '+(manualDraft==='auto'?'primary':'outline')} onClick={()=>quickManualStatus('auto')}>Automático</button><button className={'btn '+(manualDraft==='open'?'primary':'outline')} onClick={()=>quickManualStatus('open')}>Forçar aberto</button><button className={'btn '+(manualDraft==='closed'?'primary':'outline')} onClick={()=>quickManualStatus('closed')}>Forçar fechado</button></div></div><div className="stat-grid"><Stat label="Pedidos recentes" value={String(count)} icon={<ShoppingBag/>}/><Stat label="Vendas dos pedidos recentes" value={money(revenue)} icon={<TrendingUp/>}/><Stat label="Produtos ativos" value={String(products.filter(p=>p.available).length)} icon={<Package/>}/><Stat label="Novos pedidos" value={String(orders.filter(o=>o.status==='new').length)} icon={<Bell/>}/></div><div className="panel-card"><div className="panel-head"><div><h3>Pedidos recentes</h3><p>Veja o que está chegando à loja.</p></div><button className="text-btn" onClick={()=>setTab('orders')}>Ver todos <ArrowRight size={15}/></button></div><OrderList orders={orders.slice(0,5)} onStatus={status} shop={shop} onCancelPrint={printer.cancelPrint}/></div></>}
 {tab==='customers'&&<div className="panel-card"><div className="panel-head"><div><h3>Clientes cadastrados</h3><p>Todos que fizeram cadastro na Central do Cliente deste negócio.</p></div><button className="btn outline small" onClick={loadCustomers} disabled={customersLoading}><RefreshCw size={15}/> {customersLoading?'Atualizando...':'Atualizar lista'}</button></div><div className="customer-admin-toolbar"><div className="admin-search"><Search size={16}/><input value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)} placeholder="Buscar por nome ou celular"/></div><span>{customers.length} cliente(s) cadastrado(s)</span></div><div className="customer-admin-list">{customers.filter(c=>(c.customer_name+' '+c.customer_phone).toLowerCase().includes(customerSearch.toLowerCase())).map(c=><article className="customer-admin-card" key={c.id}><div className="customer-admin-avatar"><Users size={19}/></div><div className="customer-admin-info"><b>{c.customer_name}</b><a href={'https://wa.me/'+c.customer_phone.replace(/[^0-9]/g,'')} target="_blank" rel="noreferrer">{c.customer_phone}</a><small>Cadastro: {new Date(c.created_at).toLocaleDateString('pt-BR')}</small></div><div className="customer-admin-metrics"><b>{c.orders_count}</b><small>pedido(s)</small></div><div className="customer-admin-last"><small>Último pedido</small><b>{c.last_order_at?new Date(c.last_order_at).toLocaleDateString('pt-BR'):'Ainda não pediu'}</b></div></article>)}{customersLoading&&<Empty text="Carregando clientes..."/>}{!customersLoading&&customers.length===0&&<Empty text="Ainda não há clientes cadastrados neste negócio."/>}{!customersLoading&&customers.length>0&&customers.filter(c=>(c.customer_name+' '+c.customer_phone).toLowerCase().includes(customerSearch.toLowerCase())).length===0&&<Empty text="Nenhum cliente corresponde à busca."/>}</div></div>}
 {tab==='qr'&&<MenuQR key={publicUrl} name={shop.name} url={publicUrl}/>}
 {(tab==='printing'||tab==='notifications')&&<div className="panel-card"><OrderReception section={tab} key={tab} shop={shop} onSave={saveOrderChannel} printer={printer} onNotify={setMessage}/></div>}
  {tab==='report'&&shop.plan==='complete'&&<BusinessReport shop={shop}/>}{tab==='support'&&shop.plan==='complete'&&<HelpDesk shop={shop}/>}{tab==='design'&&shop.plan==='complete'&&<MenuDesign shop={shop} saved={menu_style=>setShop({...shop,menu_style})}/>}{tab==='campaigns'&&shop.plan!=='basic'&&<Campaigns shop={shop}/>}{tab==='history'&&<MonthlyOrderHistory key={shop.id} shop={shop}/>} {tab==='orders'&&<div className="panel-card"><div className="panel-head"><div><h3>Central de pedidos</h3><p>Atualize o andamento de cada pedido.</p></div><button className="btn outline small" onClick={()=>window.print()}><Printer size={15}/> Imprimir página</button></div><div className="menu-filters"><input type="search" placeholder="Nome ou telefone" value={term} onChange={e=>setTerm(e.target.value)}/><select aria-label="Filtrar pedidos" value={stage} onChange={e=>setStage(e.target.value)}><option value="">Todos os status</option><option value="new">Novos</option><option value="preparing">Em preparo</option><option value="ready">Prontos</option><option value="completed">Concluídos</option><option value="cancelled">Cancelados</option></select></div><OrderList orders={orders.filter(o=>(!stage||o.status===stage)&&(o.customer_name+' '+o.customer_phone).toLowerCase().includes(term.trim().toLowerCase()))} onStatus={status} shop={shop} onCancelPrint={printer.cancelPrint}/></div>}
 {tab==='stock'&&<div className="panel-card"><div className="panel-head"><div><h3>Controle de estoque</h3><p>Saldo atual, alertas de reposição e histórico de entradas e saídas.</p></div><button className="btn outline small" onClick={()=>load(shop.id)}><RefreshCw size={15}/> Atualizar</button></div><div className="stat-grid"><Stat label="Itens controlados" value={String(products.filter(p=>p.track_stock).length)} icon={<Package/>}/><Stat label="Abaixo do mínimo" value={String(products.filter(p=>p.track_stock&&Number(p.stock_quantity||0)<=Number(p.low_stock_threshold||0)).length)} icon={<Bell/>}/><Stat label="Sem estoque" value={String(products.filter(p=>p.track_stock&&Number(p.stock_quantity||0)<=0).length)} icon={<ShoppingBag/>}/></div><div className="product-admin-list">{products.filter(p=>p.track_stock).map(p=><div className="product-admin" key={p.id}><div className="product-admin-info"><b>{p.name}</b><span>Alerta quando chegar a {p.low_stock_threshold||0} unidade(s)</span><strong>{Number(p.stock_quantity||0)} disponível(is)</strong></div><span className={'availability '+(Number(p.stock_quantity||0)<=Number(p.low_stock_threshold||0)?'no':'yes')}>{Number(p.stock_quantity||0)<=Number(p.low_stock_threshold||0)?'Repor estoque':'Estoque ok'}</span><button className="icon-btn" title="Editar quantidade" onClick={async()=>{const raw=prompt('Nova quantidade disponível para '+p.name, String(p.stock_quantity||0));if(raw===null)return;const qty=Number(raw);if(!Number.isInteger(qty)||qty<0){setMessage('Informe uma quantidade inteira igual ou maior que zero.');return}const {error}=await supabase!.from('products').update({stock_quantity:qty}).eq('id',p.id).eq('restaurant_id',shop.id);if(error)setMessage(error.message);else{await load(shop.id);setMessage('Estoque atualizado.')}}}>✎</button></div>)}{!products.some(p=>p.track_stock)&&<Empty text="Ative o controle de estoque ao cadastrar ou editar um produto."/>}</div><div className="panel-head"><div><h3>Movimentações recentes</h3><p>Entradas, ajustes e saídas registradas automaticamente nas vendas.</p></div></div><div className="product-admin-list">{stockMovements.map((m:any)=><div className="product-admin" key={m.id}><div className="product-admin-info"><b>{m.products?.name||m.product_name||'Produto'}</b><span>{m.note||({sale:'Venda',adjustment:'Ajuste manual',restock:'Reposição'} as any)[m.movement_type]||m.movement_type}</span><small>{new Date(m.created_at).toLocaleString('pt-BR')}</small></div><strong>{m.quantity>0?'+':''}{m.quantity}</strong></div>)}{!stockMovements.length&&<Empty text="Nenhuma movimentação registrada ainda."/>}</div></div>}{tab==='products'&&<><div className="panel-card"><div className="panel-head"><div><h3><MapPin size={18}/> Taxa de entrega</h3><p>Valor fixo cobrado por pedido de entrega. A retirada no local é gratuita.</p></div><span className="availability yes">{Number(shop.delivery_fee||0)>0?money(Number(shop.delivery_fee)):'Entrega grátis'}</span></div><form onSubmit={saveProductDeliveryFee} key={shop.id+'-'+Number(shop.delivery_fee||0)} style={{display:'flex',flexWrap:'wrap',alignItems:'flex-end',gap:12}}><label style={{display:'grid',gap:6,flex:'1 1 220px'}}>Valor da entrega (R$)<input type="number" name="delivery_fee" min="0" max="9999.99" step="0.01" inputMode="decimal" defaultValue={Number(shop.delivery_fee||0).toFixed(2)} required/></label><button className="btn primary" type="submit" disabled={feeSaving}>{feeSaving?'Salvando…':'Salvar taxa de entrega'} <Check size={16}/></button></form></div><div className="panel-card"><div className="panel-head" style={{flexWrap:"wrap",gap:10}}><div><h3>Seus produtos</h3><p>Cadastre itens, sabores, tamanhos e bebidas.</p></div><DescriptionImport key={'desc-'+shop.id} db={supabase!} shop={shop.id} products={products} categories={categories} done={n=>{setMessage(n+' descrições atualizadas.');void load(shop.id)}}/><ProductPhotoImport key={'photos-'+shop.id} db={supabase!} shop={shop.id} products={products} categories={categories} done={n=>{setMessage(n+' fotos atualizadas.');void load(shop.id)}}/><PhotoMenu key={shop.id} db={supabase!} id={shop.id} names={products.map(p=>p.name)} categoryNames={categories.map(c=>c.name)} onDone={n=>{setMessage(n+' produtos cadastrados.');void load(shop.id)}}/><button className="btn primary small" onClick={()=>{setEditing(null);setProductOpen(true)}}><Plus size={16}/> Novo produto</button></div><div className="product-admin-list"><AdminProductList key={shop.id} saved={(id,order)=>setCategories(prev=>prev.map(c=>c.id===id?{...c,product_order:order}:c))} products={products} categories={categories}>{p=><div className="product-admin" key={p.id}><div className="product-thumb">{p.image_url?<img loading="lazy" decoding="async" alt={p.name} src={p.image_url}/>:<Utensils/>}</div><div className="product-admin-info"><b>{p.name}</b><span>{p.description}</span><strong>{money(Number(p.price))}</strong><small>Disponível a: {itemShifts(p).map(k=>k==='afternoon'?'Tarde':shiftLabels[k as keyof typeof shiftLabels]).join(' · ')}</small></div><button className={'availability '+(p.available?'yes':'no')} onClick={async()=>{const next=!p.available;const {error}=await supabase!.from('products').update({available:next}).eq('id',p.id).eq('restaurant_id',shop.id);if(error)setMessage(error.message);else setProducts(v=>v.map(x=>x.id===p.id?{...x,available:next}:x))}}>{p.available?'Disponível':'Indisponível'}</button><button className="icon-btn" onClick={()=>{setEditing(p);setProductOpen(true)}}>✎</button><button className="icon-btn danger" onClick={async()=>{if(confirm('Excluir este produto?')){await supabase!.from('products').delete().eq('id',p.id);setProducts(v=>v.filter(x=>x.id!==p.id))}}}><Trash2 size={16}/></button></div>}</AdminProductList></div></div></>}
 {tab==='addons'&&<div className="panel-card"><div className="panel-head"><div><h3>Adicionais por categoria</h3><p>Cadastre extras e escolha as categorias em que aparecem.</p></div><CatalogCreate kind="addon" shopId={shop.id} categories={categories} onSaved={async()=>{await load(shop.id);setMessage('Adicional cadastrado.')}}/></div><p className="muted">Exemplo: bacon extra pode ser aplicado somente em Xis. Batata e refrigerante podem ter listas diferentes.</p><div className="product-admin-list">{addons.map(a=><div className="product-admin" key={a.id}><div className="product-admin-info"><b>{a.name}</b><span>{a.category_ids.map(id=>categories.find(c=>c.id===id)?.name).filter(Boolean).join(', ')}</span><strong>{money(Number(a.price))}</strong></div><button className="icon-btn danger" onClick={async()=>{if(confirm('Excluir este adicional?')){const {error}=await supabase!.from('additional_options').delete().eq('id',a.id).eq('restaurant_id',shop.id);if(error)setMessage(error.message);else await load(shop.id)}}}><Trash2 size={16}/></button></div>)}{!addons.length&&<Empty text="Nenhum adicional cadastrado ainda."/>}</div></div>}{tab==='categories'&&<div className="panel-card"><div className="panel-head"><div><h3>Categorias do cardápio</h3><p>Organize seus produtos e escolha a sequência de exibição.</p></div><CatalogCreate kind="category" shopId={shop.id} categories={categories} onSaved={async()=>{await load(shop.id);setMessage('Categoria cadastrada.')}}/></div><CategoryOrder key={shop.id+':'+categories.map(c=>c.id).join(',')} shopId={shop.id} categories={categories} onSaved={next=>{setCategories(next);setMessage('Ordem das categorias salva com sucesso.')}} onDelete={async id=>{if(!confirm('Excluir categoria? Os produtos não serão excluídos.'))return;const {error}=await supabase!.from('categories').delete().eq('id',id).eq('restaurant_id',shop.id);if(error)throw error;await load(shop.id);setMessage('Categoria excluída.')}}/>{!categories.length&&<Empty text="Crie categorias como Lanches, Pizzas e Bebidas."/>}</div>}
 {tab==='hours'&&<div className="panel-card"><ShiftAvailability key={shop.id} shop={shop} products={products} categories={categories} onSaved={()=>load(shop.id)} onNotify={setMessage}/></div>}
 {tab==='hours'&&<div className="panel-card"><div className="panel-head"><div><h3>Horários de atendimento</h3><p>Configure os dias e horários em que o cardápio pode receber pedidos.</p></div></div><div className="hours-mode"><b>Modo de funcionamento</b><div className="manual-status-actions"><button type="button" className={'btn '+(manualDraft==='auto'?'primary':'outline')} onClick={()=>setManualDraft('auto')}>Seguir horários</button><button type="button" className={'btn '+(manualDraft==='open'?'primary':'outline')} onClick={()=>setManualDraft('open')}>Forçar aberto</button><button type="button" className={'btn '+(manualDraft==='closed'?'primary':'outline')} onClick={()=>setManualDraft('closed')}>Forçar fechado</button></div><small>No automático, os pedidos seguem os horários cadastrados. Forçar aberto permite pedidos fora do expediente, respeitando a disponibilidade dos produtos por turno. Forçar fechado bloqueia pedidos até alterar o modo.</small></div><div className="weekly-hours">{dayLabels.map(([key,label])=>{const shifts=normalizeDay(hoursDraft[key]);return <section key={key} style={{border:'1px solid var(--line)',borderRadius:12,padding:12,marginBottom:12}}><b>{label}</b>{shiftKeys.map(shift=>{const h=shifts[shift];const update=(patch:Partial<Shift>)=>setHoursDraft(v=>({...v,[key]:{...normalizeDay(v[key]),[shift]:{...normalizeDay(v[key])[shift],...patch}}}));return <div className="hours-row" key={shift}><label className="hours-day"><input type="checkbox" checked={h.enabled} onChange={e=>update({enabled:e.target.checked})}/><b>{shiftLabels[shift]}</b><span className={'availability '+(h.enabled?'yes':'no')}>{h.enabled?'Ativo':'Fechado'}</span></label><label>Abre<input type="time" value={h.open} disabled={!h.enabled} onChange={e=>update({open:e.target.value})}/></label><label>Fecha<input type="time" value={h.close} disabled={!h.enabled} onChange={e=>update({close:e.target.value})}/></label></div>})}</section>})}</div><button className="btn primary" onClick={saveHours}>Salvar horários e funcionamento <Check size={16}/></button></div>}{tab==='ai'&&<MenuAiSettings key={shop.id} shop={shop}/>}{tab==='settings'&&<div className="panel-card"><div className="panel-head"><div><h3>Identidade do negócio</h3><p>Essas informações aparecem no cardápio público.</p></div></div><form className="settings-form" onSubmit={saveShop}><label>Nome do negócio<input name="name" defaultValue={shop.name} required/></label><label>Tipo de estabelecimento<BusinessSelect name="business_type" value={shop.business_type}/><small className="muted">Os emojis animados do cardápio acompanham automaticamente o tipo de negócio selecionado.</small></label><label>WhatsApp (com DDD)<input name="phone" defaultValue={shop.phone||''} placeholder="5551999999999" required/></label><label>Descrição<textarea name="description" defaultValue={shop.description||''} placeholder="Conte um pouco sobre seu negócio"/></label><div className="restaurant-location-settings"><div className="location-settings-title"><MapPin size={18}/><div><b>Endereço e localização</b><small>Preencha os campos para mostrar o endereço correto e facilitar a retirada dos pedidos.</small></div></div><div className="location-fields"><label>CEP<input name="postal_code" defaultValue={shop.postal_code||''} placeholder="00000-000" autoComplete="postal-code"/></label><label>Estado (UF)<input name="state" defaultValue={shop.state||''} placeholder="RS" maxLength={2} autoComplete="address-level1"/></label><label className="location-field-wide">Cidade<input name="city" defaultValue={shop.city||''} placeholder="Ex.: Soledade" required autoComplete="address-level2"/></label><label className="location-field-wide">Rua / Avenida<input name="street" defaultValue={shop.street||''} placeholder="Nome da rua ou avenida" autoComplete="street-address"/></label><label>Número<input name="number" defaultValue={shop.number||''} placeholder="Ex.: 123"/></label><label>Complemento<input name="complement" defaultValue={shop.complement||''} placeholder="Sala, loja, apto. (opcional)"/></label><label className="location-field-wide">Bairro<input name="neighborhood" defaultValue={shop.neighborhood||''} placeholder="Nome do bairro"/></label></div><small className="location-settings-hint">O endereço completo será montado automaticamente e usado no botão de rota do Google Maps.</small></div><label>Localização exata no Google Maps<input name="maps_url" type="url" defaultValue={shop.maps_url||''} placeholder="https://maps.app.goo.gl/..." maxLength={2048}/><small>Abra o Google Maps, selecione o local correto, toque em Compartilhar e copie o link. Se precisar, marque a entrada do estabelecimento no mapa.</small><a className="btn outline small" href={shop.maps_url&&validMapsUrl(shop.maps_url)?shop.maps_url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(formatRestaurantAddress(shop)||shop.name)} target="_blank" rel="noreferrer">Abrir Google Maps <MapPin size={15}/></a></label><label>Cor de destaque<input name="accent_color" type="color" defaultValue={shop.accent_color||'#d97736'}/></label><fieldset className="menu-theme-choice" key={shop.id+'-'+(shop.menu_theme??'light')}>
 <legend>Tema do cardápio</legend>
 <p>Escolha como seus clientes vão ver o cardápio e a sacola. O tema do seu painel continua o mesmo.</p>
 <div>{(['light','dark'] as const).map(mode=><label key={mode}>
 <input type="radio" name="menu_theme" value={mode} defaultChecked={(shop.menu_theme==='dark'?'dark':'light')===mode}/>
 {mode==='dark'?<Moon size={18}/>:<Sun size={18}/>} {mode==='dark'?'Escuro':'Claro'}
 </label>)}</div>
 </fieldset><fieldset style={{gridColumn:'1 / -1',border:'1px solid #8885',borderRadius:12,padding:16}}><legend>Modalidades de atendimento</legend><p>Escolha uma ou mais opções disponíveis no cardápio.</p>{serviceOptions.map(mode=><label key={mode.id} style={{display:'flex',alignItems:'center',flexDirection:'row',gap:10,margin:'12px 0'}}><input style={{width:'auto'}} type="checkbox" name="service_modes" value={mode.id} defaultChecked={serviceModes(shop).includes(mode.id)}/>{mode.label}</label>)}</fieldset>
 <fieldset style={{gridColumn:'1 / -1',border:'1px solid #8885',borderRadius:12,padding:16,minWidth:0}}>
 <legend>Tempos de atendimento</legend>
 <p>Informe o tempo estimado em minutos após a confirmação. Para entrega, inclua o preparo e o trajeto. O cliente vê apenas as modalidades ativas.</p>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(min(100%,175px),1fr))',gap:14,marginTop:14}}>
 {Object.values(etaFields).map(({field,label,minutes})=><label key={field}>{label} (min)<input type="number" name={field} min={1} max={1440} step={1} inputMode="numeric" required defaultValue={shop[field]??minutes}/></label>)}
 </div></fieldset><label>Taxa de entrega (R$)<input name="delivery_fee" type="number" min="0" max="9999.99" step="0.01" defaultValue={Number(shop.delivery_fee||0).toFixed(2)} required/><small>Use 0 para entrega grátis. A retirada no local nunca terá taxa.</small></label><label>Personalizar endereço do cardápio<input name="slug" defaultValue={shop.slug} maxLength={180} required placeholder="minha-loja"/><small>Digite o nome do link ou cole o link do Menu. Ao salvar, os endereços anteriores continuam funcionando.</small></label><label>Link atual do cardápio<input value={publicUrl} readOnly/></label><button type="button" className="btn outline" onClick={()=>setTab('qr')}><QrCode size={18}/> QR Code do cardápio</button><a className="btn outline" href={publicUrl} target="_blank" rel="noreferrer">Abrir cardápio <ArrowRight size={16}/></a><button className="btn primary">Salvar alterações <Check size={16}/></button></form><div className="media-settings"><div><b>Foto do negócio / logotipo</b><p>Uma imagem quadrada para identificar sua marca.</p><label className="upload-btn"><Upload size={16}/> Enviar imagem<input type="file" accept="image/*" hidden onChange={async e=>{const f=e.target.files?.[0];if(f){const image=await upload(f,'logo');if(image){const {error}=await supabase!.from('restaurants').update({logo_url:image}).eq('id',shop.id);if(!error)setShop({...shop,logo_url:image})}}}}/></label>{shop.logo_url&&<img className="preview-logo" src={shop.logo_url}/>}</div><div><b>Foto de capa</b><p>Use a foto original na horizontal, de preferência com 2400 × 1000 px ou mais. Centralize o destaque para evitar cortes no celular.</p><label className="upload-btn"><Upload size={16}/> Enviar capa<input type="file" accept="image/*" hidden onChange={async e=>{const f=e.target.files?.[0];if(f){e.currentTarget.value='';const probe=new Image();const local=URL.createObjectURL(f);try{probe.src=local;await probe.decode()}catch{setMessage('Não foi possível abrir a capa. Use uma foto JPG, PNG ou WebP.');return}finally{URL.revokeObjectURL(local)}const image=await upload(f,'cover');if(image){const {error}=await supabase!.from('restaurants').update({cover_url:image}).eq('id',shop.id);if(error)setMessage('Não foi possível salvar a capa.');else{setShop({...shop,cover_url:image});setMessage('Capa salva em '+probe.naturalWidth+' × '+probe.naturalHeight+' px.'+(probe.naturalWidth<1600||probe.naturalHeight<600?' Uma foto maior melhora a nitidez em telas grandes.':''))}}}}}/></label>{shop.cover_url&&<img className="preview-cover" alt="Prévia da capa original" src={shop.cover_url}/>}</div></div></div>}
 {(tab==='coupons'||tab==='rewards')&&<BenefitsAdmin key={shop.id+tab} shop={shop} products={products} mode={tab}/>} {tab==='plans'&&<>
 <section className="panel-card menu-sub"><h3>{plans.find(p=>p.id===shop.plan)?.name}</h3>
 <p>{shop.menu_legacy?'Condições atuais mantidas até a primeira contratação.':shop.menu_until?(Date.parse(shop.menu_until)>Date.now()?'Acesso até ':'Acesso encerrado em ')+new Date(shop.menu_until).toLocaleDateString('pt-BR'):'Consulte a disponibilidade da contratação.'}</p>
 <p>Pagamento único por 30 dias. Renovar o mesmo plano soma 30 dias ao saldo. A troca de plano começa na confirmação e substitui o período anterior.</p>
 {location.search.includes('billing=1')&&<p role="status">O plano acima reflete os pagamentos confirmados. Se o pagamento ainda estiver em análise, aguarde e atualize antes de fazer outro.</p>}
 <button className="btn outline" onClick={()=>location.reload()}>Atualizar situação</button></section>
 <div className="plan-grid admin-plans">{plans.map(p=><div className="plan-card" key={p.id}>
 <span className="plan-tag">{p.tag}</span><h3>{p.name}</h3><p>{p.desc}</p><div className="plan-price">{p.price}<small> / 30 dias</small></div>
 <ul>{p.features.map(f=><li key={f}><Check size={16}/>{f}</li>)}</ul>
 <button disabled={!!paying} className="btn primary full" onClick={async()=>{
 if(shop.plan!==p.id&&!shop.menu_legacy&&!confirm('A troca substitui o período atual assim que o pagamento for confirmado. Continuar?'))return
 setPaying(p.id)
 try{
 const {data,error}=await supabase!.functions.invoke('menu-billing',{body:{restaurant:shop.id,plan:p.id}})
 if(error||!data?.url)throw Error()
 const checkoutUrl=new URL(data.url)
 if(checkoutUrl.protocol!=='https:'||!['www.mercadopago.com.br','www.mercadopago.com'].includes(checkoutUrl.hostname))throw Error()
 location.assign(checkoutUrl.href)
 }catch{setMessage('Checkout indisponível. Consulte o suporte antes de tentar novamente.');setPaying('')}
 }}>{paying===p.id?'Abrindo…':shop.plan===p.id&&!shop.menu_legacy?'Renovar pelo Mercado Pago':'Contratar pelo Mercado Pago'}</button>
 </div>)}</div></>}
 </main>{notificationOrder&&<OrderDetails printView={isAppleMobile()||new URLSearchParams(location.search).get('print')==='1'} order={notificationOrder} shop={shop} onClose={()=>{setNotificationOrder(null);window.history.replaceState(null,'','/painel?tab=orders')}}/>}{productOpen&&<ProductModal product={editing} categories={categories} onClose={()=>setProductOpen(false)} onSave={saveProduct} onUpload={upload}/>}</div>}
function Stat({label,value,icon}:{label:string,value:string,icon:any}){return <div className="stat-card"><span>{icon}</span><small>{label}</small><b>{value}</b></div>}
function Empty({text}:{text:string}){return <div className="empty"><Package size={25}/><p>{text}</p></div>}
function ProductModal({product,categories,onClose,onSave,onUpload}:any){const [name,setName]=useState(product?.name||'');const [description,setDescription]=useState(product?.description||'');const [price,setPrice]=useState(product?.price??'');const [category,setCategory]=useState(product?.category_id||'');const [image,setImage]=useState(product?.image_url||'');const [available,setAvailable]=useState(product?.available??true);const [availableShifts,setAvailableShifts]=useState<string[]>(()=>[...itemShifts(product)]);const [trackStock,setTrackStock]=useState(product?.track_stock??false);const [stockQuantity,setStockQuantity]=useState(String(product?.stock_quantity??0));const [lowStock,setLowStock]=useState(String(product?.low_stock_threshold??5));const [busy,setBusy]=useState(false);return <div className="modal-backdrop"><form className="product-modal" onSubmit={async e=>{e.preventDefault();if(!availableShifts.length)return;setBusy(true);await onSave({...(product?{id:product.id}:{}),name,description,price:Number(price),category_id:category||null,image_url:image,available,available_shifts:availableShifts,track_stock:trackStock,stock_quantity:trackStock?Math.max(0,Number(stockQuantity)):0,low_stock_threshold:Math.max(0,Number(lowStock))});setBusy(false)}}><div className="modal-head"><div><h2>{product?'Editar produto':'Novo produto'}</h2><p>Preencha as informações que seu cliente verá.</p></div><button type="button" className="icon-btn" onClick={onClose}><X/></button></div><label>Nome do produto<input required value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: X-burger especial"/></label><label>Descrição<textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="Ingredientes, tamanho, acompanhamentos..."/></label><div className="form-two"><label>Preço (R$)<input required type="number" min="0" step="0.01" value={price} onChange={e=>setPrice(e.target.value)}/></label><label>Categoria<select value={category} onChange={e=>setCategory(e.target.value)}><option value="">Sem categoria</option>{categories.map((c:Category)=><option key={c.id} value={c.id}>{c.name}</option>)}</select></label></div><label className="upload-area"><ImagePlus size={21}/> {image?'Imagem selecionada':'Adicionar foto do produto'}<input type="file" accept="image/*" hidden onChange={async e=>{const f=e.target.files?.[0];if(f){const u=await onUpload(f,'products');if(u)setImage(u)}}}/></label>{image&&<img className="modal-preview" src={image}/>}<label className="check-label"><input type="checkbox" checked={available} onChange={e=>setAvailable(e.target.checked)}/> Produto disponível para pedidos</label><fieldset style={{border:'1px solid var(--line)',borderRadius:12,padding:12,minWidth:0,display:'grid',gap:8}}><legend style={{fontWeight:700}}>Disponível a:</legend><div className="shift-buttons" style={{display:'flex',flexWrap:'wrap',gap:8}}>{shiftKeys.map(k=><label className="check-label" key={k}><input type="checkbox" checked={availableShifts.includes(k)} onChange={e=>setAvailableShifts(v=>e.target.checked?[...v,k]:v.filter(x=>x!==k))}/>{k==='afternoon'?'Tarde':shiftLabels[k]}</label>)}</div><small>Desmarque os turnos em que este produto não é servido. Os horários seguem a configuração do estabelecimento e da categoria.</small>{!availableShifts.length&&<small className="error">Selecione pelo menos um turno ou desative o produto acima.</small>}</fieldset><label className="check-label"><input type="checkbox" checked={trackStock} onChange={e=>setTrackStock(e.target.checked)}/> Controlar estoque deste produto</label>{trackStock&&<div className="form-two"><label>Quantidade disponível<input type="number" min="0" step="1" required value={stockQuantity} onChange={e=>setStockQuantity(e.target.value)}/></label><label>Alertar quando chegar a<input type="number" min="0" step="1" required value={lowStock} onChange={e=>setLowStock(e.target.value)}/></label></div>}<div className="modal-actions"><button type="button" className="btn outline" onClick={onClose}>Cancelar</button><button className="btn primary" disabled={busy||!availableShifts.length}>{busy?'Salvando...':'Salvar produto'} <Check size={16}/></button></div></form></div>}
function OrderDetails({order,shop,onClose,printView=false}:{printView?:boolean;order:Order;shop?:Restaurant|null;onClose:()=>void}){
 const [printing,setPrinting]=useState(false)
 const closeRef=useRef<HTMLButtonElement>(null);const [printError,setPrintError]=useState('');const [copyNotice,setCopyNotice]=useState('');const bluetooth=useMobilePrinting(shop?.id);
 useEffect(()=>{const previous=document.activeElement as HTMLElement|null;closeRef.current?.focus();const handler=(e:KeyboardEvent)=>{if(e.key==='Escape')onClose();if(e.key==='Tab'){const buttons=Array.from(document.querySelectorAll<HTMLElement>('.od-dialog button:not([disabled]),.od-dialog a[href]'));if(!buttons.length)return;const first=buttons[0],last=buttons[buttons.length-1];if(e.shiftKey&&document.activeElement===first){e.preventDefault();last.focus()}else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first.focus()}}};document.addEventListener('keydown',handler);const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.removeEventListener('keydown',handler);document.body.style.overflow=oldOverflow;previous?.focus()}},[]);
 const labels:Record<string,string>={new:'Novo',preparing:'Em preparo',ready:'Pronto',completed:'Concluído',cancelled:'Cancelado'};
 const items=order.order_items||order.items||[];const fee=order.delivery_type==='delivery'?Number(order.delivery_fee||0):0;const notes=(order.notes||'').split('\n').filter(Boolean);const payment=notes.find(n=>n.startsWith('Pagamento:'));const table=notes.find(n=>n.startsWith('Consumo no local'));
 return <div className="od-overlay" onClick={onClose}><section className="od-dialog" role="dialog" aria-modal="true" aria-label="Relatório completo do pedido" onClick={e=>e.stopPropagation()}><header className="od-header"><div><small>{printView?'IMPRIMIR COMANDA':'RELATÓRIO DO PEDIDO'}</small><h2>Pedido #{order.id.slice(0,8).toUpperCase()}</h2><span>{new Date(order.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'})}</span></div><button ref={closeRef} className="icon-btn" aria-label="Fechar relatório" onClick={onClose}><X size={22}/></button></header><div className="od-body">{printView?<>{isAppleMobile()&&appleFormat(shop?.id)!=='system'&&<p style={{fontSize:14,lineHeight:1.45}}>Toque em <b>Bluetooth Print</b>, escolha o app em Compartilhar e confirme a impressão. Se o app não aparecer, use Copiar comanda.</p>}<b>{labels[order.status]||order.status}</b><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:14}}>{ticket(order,shop)}</pre></>:<><div className="od-status"><span>{serviceLabel(order.delivery_type)}</span><b data-status={order.status}>{labels[order.status]||order.status}</b></div><section className="od-section"><h3><Users size={17}/> Cliente</h3><div className="od-field"><span>Nome</span><b>{order.customer_name||'Não informado'}</b></div><div className="od-field"><span>Telefone</span><b>{order.customer_phone||'Não informado'}</b></div>{order.customer_phone&&<a className="btn outline small" target="_blank" rel="noreferrer" href={'https://wa.me/'+brPhone(order.customer_phone)}><MessageCircle size={15}/> Conversar no WhatsApp</a>}</section><section className="od-section"><h3><MapPin size={17}/> Atendimento</h3><div className="od-field"><span>Modalidade</span><b>{serviceLabel(order.delivery_type)}</b></div>{order.delivery_type==='delivery'?<><div className="od-address">{order.address||'Endereço não registrado'}</div>{order.address&&<a className="btn outline small" target="_blank" rel="noreferrer" href={'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent([order.address,shop?.city,shop?.state].filter(Boolean).join(', '))}>Consultar endereço no Maps <ArrowRight size={15}/></a>}</>:<p>{order.delivery_type==='dine_in'?(table||'Consumo no estabelecimento'): 'Retirada no balcão do estabelecimento'}</p>}</section><section className="od-section"><h3><ShoppingBag size={17}/> Produtos do pedido</h3>{items.map((it:any,i:number)=><div className="od-item" key={it.id||i}><div><b>{it.quantity}x {it.product_name||it.name}</b>{it.unit_price!=null&&<small>Valor unitário registrado: {money(Number(it.unit_price))}</small>}{(it.addons||[]).map((a:any,j:number)=><small key={j}>+ {a.quantity||1}x {a.name}{a.price!=null?' · '+money(Number(a.price)):''}</small>)}</div><strong>{money(Number(it.total||0))}</strong></div>)}{!items.length&&<p>Itens não disponíveis neste registro.</p>}</section><section className="od-section"><h3><TrendingUp size={17}/> Pagamento e valores</h3><p className="od-payment">{payment||'Forma de pagamento não registrada'}</p><div className="od-field"><span>Subtotal</span><b>{money(Number(order.total)-fee)}</b></div>{order.delivery_type==='delivery'&&<div className="od-field"><span>Taxa de entrega</span><b>{money(fee)}</b></div>}<div className="od-total"><span>Total do pedido</span><strong>{money(Number(order.total))}</strong></div></section>{notes.filter(n=>n!==payment&&n!==table).length>0&&<section className="od-section"><h3>Observações</h3><p className="od-notes">{notes.filter(n=>n!==payment&&n!==table).join('\n')}</p></section>}</>}{printError&&<p className="error">{printError}</p>}{copyNotice&&<p role="status">{copyNotice}</p>}</div><footer className="od-actions" style={isAppleMobile()?{flexWrap:"wrap",paddingBottom:"max(12px, env(safe-area-inset-bottom))"}:undefined}><button type="button" className="btn outline" onClick={onClose}>Fechar</button>{isAppleMobile()&&<button type="button" className="btn outline" onClick={async()=>{try{await navigator.clipboard.writeText(ticket(order,shop));setCopyNotice('Comanda copiada. Cole no aplicativo da impressora.')}catch{setCopyNotice('Não foi possível copiar a comanda.')}}}>Copiar comanda</button>}<button type="button" className="btn primary" style={isAppleMobile()?{order:-1,flex:"1 0 100%",minHeight:48}:undefined} disabled={printing} onClick={()=>{setPrinting(true);setPrintError('');setCopyNotice('');void printOrder(order,shop).then(result=>{if(typeof result==='string')setCopyNotice(result);else if(bluetooth)setCopyNotice('Envio solicitado. Confira a comanda na impressora.')}).catch(e=>setPrintError(e instanceof Error?e.message:'Não foi possível abrir a impressão.')).finally(()=>setPrinting(false))}}><Printer size={17}/> {isAppleMobile()&&appleFormat(shop?.id)!=='system'?'Bluetooth Print':bluetooth?'Imprimir via Bluetooth':'Imprimir comanda'}</button></footer></section></div>
}
function IPhoneOrderPrint({order,shop}:{order:Order;shop?:Restaurant|null}){
 const [busy,setBusy]=useState(false)
 const [note,setNote]=useState('')
 const share=appleFormat(shop?.id)!=='system'
 return <div style={{marginTop:10}} onClick={e=>e.stopPropagation()}>
  <button type="button" className="btn primary" style={{minHeight:46,width:'100%',whiteSpace:'normal',padding:'10px 8px'}} disabled={busy} onClick={async()=>{
   if(busy)return
   setBusy(true);setNote('')
   try{const result=await printOrder(order,shop);if(typeof result==='string')setNote(result)}
   catch(e){setNote(e instanceof Error?e.message:'Abra os detalhes e copie a comanda.')}
   finally{setBusy(false)}
  }}><Printer size={17}/>{busy?'Abrindo…':share?'Bluetooth Print':'Imprimir com AirPrint'}</button>
  <small role="status" style={{display:'block',whiteSpace:'normal',fontSize:12,lineHeight:1.4,marginTop:5}}>{note||(share?'Escolha Bluetooth Print e confirme no aplicativo.':'Escolha sua impressora no iPhone.')}</small>
 </div>
}
function OrderList({orders,onStatus,shop,onCancelPrint}:any){const bluetooth=useMobilePrinting(shop?.id);const bleStates=useSyncExternalStore(subscribePrinter,()=>{try{return shop?.id&&bluetooth?(orders as Order[]).map(o=>bleOrderState(shop.id,o.id)||'none').join(','):''}catch{return ''}}).split(',');const [printWarning,warn]=useState('');const [printFeedback,setPrintFeedback]=useState('');const [selected,setSelected]=useState<string|null>(null);const detail=(orders as Order[]).find(o=>o.id===selected);return <div className="order-list">{printWarning&&<p role="alert" className="error">{printWarning}</p>}{printFeedback&&<p role="status">{printFeedback}</p>}{orders.map((o:Order,index:number)=><div className="order-row od-clickable" key={o.id} onClick={()=>setSelected(o.id)}><div className="order-symbol"><ShoppingBag size={17}/></div><div className="order-info"><button type="button" className="od-open" onClick={e=>{e.stopPropagation();setSelected(o.id)}}><b>{o.customer_name}</b><small>Ver detalhes <ArrowRight size={13}/></small></button><span>{new Date(o.created_at).toLocaleString('pt-BR')} · {serviceLabel(o.delivery_type)}</span><small>{o.customer_phone}</small>{bleStates[index]==='sent'&&<small style={{color:'#16803d'}}>Comanda enviada via impressão</small>}{bleStates[index]==='sending'&&<small style={{color:'#b45309'}}>Envio iniciado — confira o papel antes de reimprimir</small>}{o.order_items?.map((it:any,i:number)=><small key={i}>{it.quantity}x {it.product_name}{it.addons?.length?' · '+it.addons.map((a:any)=>a.name).join(', '):''}</small>)}{o.delivery_type==='delivery'&&<small>Entrega: {money(Number(o.delivery_fee||0))}</small>}{o.notes&&<small className="order-observations">Observações: {o.notes}</small>}{isAppleMobile()&&<IPhoneOrderPrint order={o} shop={shop}/>}</div><strong>{money(Number(o.total))}</strong><select onClick={e=>e.stopPropagation()} value={o.status} onChange={e=>onStatus(o,e.target.value)}><option value="new">Novo</option><option value="preparing">Em preparo</option><option value="ready">Pronto</option><option value="completed">Concluído</option><option value="cancelled">Cancelado</option></select>{!isAppleMobile()&&<button className="icon-btn" title={isAppleMobile()&&appleFormat(shop?.id)!=='system'?'Bluetooth Print':bluetooth?'Imprimir via Bluetooth':'Imprimir pedido'} aria-label={isAppleMobile()&&appleFormat(shop?.id)!=='system'?'Bluetooth Print':bluetooth?'Imprimir via Bluetooth':'Imprimir pedido'} onClick={e=>{e.stopPropagation();warn('');setPrintFeedback('');void printOrder(o,shop).then(()=>{if(bluetooth)setPrintFeedback('Envio solicitado. Confira a comanda na impressora.')}).catch(err=>warn(err instanceof Error?err.message:'Não foi possível imprimir.'))}}><Printer size={16}/></button>}{!isAppleMobile()&&(!bluetooth||autoBluetoothStart(shop?.id))&&o.status==='new'&&onCancelPrint&&<button type="button" className="btn outline small" onClick={e=>{e.stopPropagation();onCancelPrint(o.id)}}>Cancelar impressão</button>}</div>)}{!orders.length&&<Empty text="Nenhum pedido encontrado."/>}{detail&&<OrderDetails order={detail} shop={shop} onClose={()=>setSelected(null)}/>}</div>}
type Port={getInfo:()=>{usbVendorId?:number;usbProductId?:number};open:(options:{baudRate:number})=>Promise<void>;close:()=>Promise<void>;writable:WritableStream<Uint8Array>|null}
const serial=(navigator as Navigator & {serial?:{requestPort:()=>Promise<Port>;getPorts:()=>Promise<Port[]>}}).serial
function ticket(o:Order,shop?:Partial<Restaurant>|null){
 const line='--------------------------------';
 const items=o.order_items||[];
 const fee=o.delivery_type==='delivery'?Number(o.delivery_fee||0):0;
 return [(shop?.name||'Menu Kopcode').toUpperCase(),[shop?.city,shop?.state].filter(Boolean).join(' - '),shop?.phone?'WhatsApp: '+shop.phone:'',line,'COMANDA #'+o.id.slice(0,8).toUpperCase(),new Date(o.created_at).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo'}),'*** '+serviceLabel(o.delivery_type).toUpperCase()+' ***',line,'CLIENTE: '+o.customer_name,'Telefone: '+(o.customer_phone||'-'),...(o.delivery_type==='delivery'?['Endereco: '+(o.address||'-')]:[]),line,'ITENS DO PEDIDO',...items.flatMap(it=>[it.quantity+'x '+it.product_name,...(it.addons||[]).map((a:any)=>'  + '+(a.quantity||1)+'x '+a.name+(a.price!=null?' ('+money(Number(a.price))+')':'')),'  Valor: '+money(Number(it.total))]),line,...(o.notes?['OBSERVACOES:',o.notes,line]:[]),'Subtotal: '+money(Number(o.total)-fee),...(o.delivery_type==='delivery'?['Taxa de entrega: '+money(fee)]:[]),'TOTAL: '+money(Number(o.total)),line,'Quantidade de itens: '+items.reduce((n,it)=>n+Number(it.quantity||0),0),'Menu Kopcode'].filter(Boolean).join('\n')
}
async function printOrder(o:Order,shop?:Partial<Restaurant>|null){
 if(isAppleMobile()&&appleFormat(shop?.id)!=='system'){
  if(!o.order_items?.length)throw Error('Atualize os pedidos para carregar os itens.')
  const shared=await shareTicket(ticket(o,shop),appleFormat(shop?.id))
  return shared?'Compartilhamento concluído. Confira a impressão no aplicativo.':'Compartilhamento fechado. Toque em Bluetooth Print para tentar de novo.'
 }
 if(mobilePrinting(shop?.id)){
  if(!o.order_items?.length)throw Error('Os itens ainda não carregaram. Atualize os pedidos antes de imprimir.')
  if(mobileMode(shop?.id)==='direct'){const result=await printBleOrder(shop!.id!,o.id,ticket(o,shop),false);if(result==='cancelled')throw Error('Impressão cancelada.')}else await sendMobileTicket(shop!.id!,ticket(o,shop))
  return
 }
 const frame=document.createElement('iframe')
 frame.style.cssText='position:fixed;width:1px;height:1px;bottom:0;right:0;border:0;opacity:0'
 document.body.append(frame)
 const w=frame.contentWindow!
 const paper=w.document.createElement('pre')
 paper.style.cssText='white-space:pre-wrap;overflow-wrap:anywhere;font:bold 12px/1.45 monospace;margin:0'
 paper.textContent=ticket(o,shop)
 w.document.body.append(paper)
 const style=w.document.createElement('style');style.textContent='@page{margin:3mm}body{margin:0}';w.document.head.append(style)
 return new Promise<void>((resolve,reject)=>{
  const finish=()=>{clearTimeout(timer);frame.remove();resolve()}
  const timer=window.setTimeout(finish,120000)
  w.onafterprint=finish
  try{w.focus();w.print()}catch(e){clearTimeout(timer);frame.remove();reject(e)}
 })
}
async function sendThermal(port:Port,o:Order,shop?:Partial<Restaurant>|null){
 if(!port.writable)throw Error()
 const writer=port.writable.getWriter()
 try{
 const text=ticket(o,shop).normalize('NFD').replace(/[\u0300-\u036f]/g,'').replace(/[^\x20-\x7e\n]/g,' ')
 await writer.write(new Uint8Array([27,64,...new TextEncoder().encode(text+'\n\n\n\n'),29,86,0]))
 }finally{writer.releaseLock()}
}
function usePrintQueue(shop:Restaurant|null,notify:(s:string)=>void){
 const shopId=shop?.id;const shopRef=useRef(shop);shopRef.current=shop
 const [paused,setPaused]=useState(false),pausedRef=useRef(false)
 function isCancelled(id:string){return !!shopId&&localStorage.getItem('print-cancel:'+shopId+':'+id)==='1'}
 function cancelPrint(id:string){if(!shopId||isAppleMobile())return;localStorage.setItem('print-cancel:'+shopId+':'+id,'1');pending.current.delete(id);notify('Impressão pendente cancelada neste dispositivo. O que já foi enviado não pode ser desfeito.')}
 function togglePause(){if(!shopId)return;const next=!pausedRef.current;pausedRef.current=next;setPaused(next);localStorage.setItem('print-paused:'+shopId,next?'1':'0');notify(next?'Impressão automática pausada.':'Impressão automática retomada.')}
 function cancelQueue(){if(!shopId||!window.confirm('Cancelar impressões pendentes neste dispositivo? Os pedidos serão mantidos.'))return;for(const id of pending.current.keys())localStorage.setItem('print-cancel:'+shopId+':'+id,'1');pending.current.clear();localStorage.setItem('print-start:'+shopId,new Date().toISOString());resetBluetoothAutoStart(shopId);notify('Fila pendente cancelada. O que já foi enviado não pode ser desfeito.')}
 const [mode,setMode]=useState('off'),modeRef=useRef('off'),port=useRef<Port|null>(null),queue=useRef(Promise.resolve())
 const [token,setToken]=useState(''),tokenRef=useRef(''),[connection,setConnection]=useState('Não configurada'),[speed,setSpeed]=useState(9600),[connecting,setConnecting]=useState(false)
 const pending=useRef(new Map<string,Order>()),generation=useRef(0),pairField=useRef<HTMLInputElement>(null)
 const address='http://127.0.0.1:17863'
 function switchMode(next:string){modeRef.current=next;setMode(next)}
 function effectiveMode(){return autoBluetoothStart(shopId)?'ble':modeRef.current}
 function configuredAt(){
  if(!shopId)return null
  return autoBluetoothStart(shopId)||localStorage.getItem('print-start:'+shopId)
 }
 function saveConfig(next:string,value=''){
  if(!shopId)return
  const previous=localStorage.getItem('print-mode:'+shopId)
  if(!configuredAt()||previous==='off'||!previous)localStorage.setItem('print-start:'+shopId,new Date().toISOString())
  localStorage.setItem('print-mode:'+shopId,next)
  if(value)localStorage.setItem('print-token:'+shopId,value)
  else localStorage.removeItem('print-token:'+shopId)
  tokenRef.current=value;switchMode(next)
 }
 async function local(method:'GET'|'POST',value:string,job?:string,text?:string){
  const response=await fetch(address+(method==='GET'?'/v2/status':'/v2/print'),{method,headers:{'X-Menu-Token':value,...(job?{'X-Menu-Job':job,'Content-Type':'text/plain;charset=utf-8'}:{})},...(method==='POST'?{body:text}:{}),signal:AbortSignal.timeout(20000)})
  if(!response.ok)throw Error(response.status===409?'Impressora física indisponível':response.status===401?'Código incorreto ou conector antigo':'Impressora indisponível');if(method==='GET'&&(await response.text()).trim()!=='MENU-KOPCODE-PRINTER-V2')throw Error('Atualize o conector')
 }
 useEffect(()=>{
  const version=++generation.current
  const saved=shopId?localStorage.getItem('print-mode:'+shopId):null
  pausedRef.current=!!shopId&&localStorage.getItem('print-paused:'+shopId)==='1';setPaused(pausedRef.current)
  const value=shopId?localStorage.getItem('print-token:'+shopId)||'':''
  setToken(value);tokenRef.current=value;switchMode(saved==='local'?'local':saved==='serial'?'serial':'off')
  setConnection(saved==='local'?'Conectando…':saved==='serial'?'Conectando à térmica…':'Não configurada')
  if(saved==='local'&&value)void local('GET',value).then(()=>{if(version===generation.current)setConnection('Conectada')}).catch(()=>{if(version===generation.current)setConnection('Aguardando conector v2')})
  if(saved==='serial'&&serial)void (async()=>{try{
   const ports=await serial.getPorts()
   const savedInfo=JSON.parse(localStorage.getItem('print-port:'+shopId)||'{}')
   const matches=ports.filter(p=>{const info=p.getInfo();return info.usbVendorId===savedInfo.usbVendorId&&info.usbProductId===savedInfo.usbProductId})
   if(matches.length!==1)throw Error()
   const p=matches[0];await p.open({baudRate:Number(localStorage.getItem('print-speed:'+shopId)||9600)})
   if(version!==generation.current){await p.close();return}
   port.current=p;setConnection('Conectada')
  }catch{if(version===generation.current)setConnection('Reconecte a térmica')}})()
  const timer=window.setInterval(()=>{
   const current=modeRef.current
   if(current==='local'&&tokenRef.current)void local('GET',tokenRef.current).then(()=>{if(version===generation.current)setConnection('Conectada')}).catch(()=>{if(version===generation.current)setConnection('Aguardando conector')})
   for(const order of pending.current.values())enqueue(order)
  },12000)
  return()=>{generation.current++;clearInterval(timer);modeRef.current='off';pending.current.clear();const p=port.current;port.current=null;void queue.current.then(()=>p?.close()).catch(()=>{})}
 },[shopId])
 async function connectLocal(){
  if(!shopId||connecting)return
  const value=token.trim().toLowerCase()
  if(!/^[a-f0-9]{48}$/.test(value)){notify('Cole o código de pareamento do conector.');return}
  setConnecting(true)
  try{await local('GET',value);const p=port.current;port.current=null;if(p)await p.close();saveConfig('local',value);setConnection('Conectada');notify('Impressão automática ativada neste computador.')}
  catch(e:any){notify(e.message==='Código incorreto ou conector antigo'?'Baixe o conector atualizado (v2) e confira o código de pareamento.':e.message==='Impressora física indisponível'?'Selecione uma impressora física no conector. PDF e XPS não são permitidos.':'Abra o conector atualizado no Windows e permita acesso à rede local no navegador.');setConnection('Não conectada')}
  finally{setConnecting(false)}
 }
 async function connectSerial(){
  if(!shopId||!serial||connecting)return
  setConnecting(true)
  try{
   const p=await serial.requestPort()
   if(port.current&&port.current!==p){await port.current.close();port.current=null}
   if(port.current!==p)await p.open({baudRate:speed})
   port.current=p;localStorage.setItem('print-port:'+shopId,JSON.stringify(p.getInfo()));localStorage.setItem('print-speed:'+shopId,String(speed));saveConfig('serial');setConnection('Conectada');notify('Impressão direta ativada.')
  }catch{notify('Não foi possível conectar a térmica. Verifique porta e velocidade.')}
  finally{setConnecting(false)}
 }
 function off(){
  if(!shopId)return
  switchMode('off');localStorage.setItem('print-mode:'+shopId,'off');localStorage.removeItem('print-token:'+shopId);localStorage.removeItem('print-start:'+shopId);tokenRef.current='';pending.current.clear();setConnection('Desativada');const p=port.current;port.current=null;if(p)void queue.current.then(()=>p.close()).catch(()=>{})
 }
 const inFlight=useRef(new Set<string>()),manualReview=useRef(new Set<string>())
 function enqueue(o:Order){
  const active=effectiveMode(),id=shopId,version=generation.current
  if(!id||!['legacy','print'].includes(shopRef.current?.order_channel||'legacy')||active==='off'||o.status!=='new'||inFlight.current.has(o.id)||(active==='ble'&&manualReview.current.has(o.id))||isCancelled(o.id))return
  const since=configuredAt()
  if(since&&Date.parse(o.created_at)<Date.parse(since))return
  const key='menu-print:'+id
  pending.current.set(o.id,o);if(pausedRef.current)return;inFlight.current.add(o.id)
  async function dispatch(){
   if(!eligible())return
   function eligible(){const start=configuredAt();return version===generation.current&&['legacy','print'].includes(shopRef.current?.order_channel||'legacy')&&effectiveMode()===active&&!pausedRef.current&&!isCancelled(o.id)&&pending.current.has(o.id)&&(!start||Date.parse(o.created_at)>=Date.parse(start))}
   let recent:string[]=[]
   try{const value=JSON.parse(localStorage.getItem(key)||'[]');if(Array.isArray(value))recent=value}catch{}
   if(recent.includes(o.id)){pending.current.delete(o.id);return}
   if(active==='ble'){
    const result=await printBleOrder(id!,o.id,ticket(o,shopRef.current),true,eligible)
    if(result==='cancelled')return
    pending.current.delete(o.id)
    if(result==='uncertain'){manualReview.current.add(o.id);setConnection('Confira impressão anterior');notify('Comanda #'+o.id.slice(0,8)+' pode ter sido impressa. Confira o papel antes de reimprimir manualmente.');return}
    if(result==='sent'){setConnection('Conectada');notify('Comanda enviada via Bluetooth.')}
    return
   }
   if(bleOrderState(id!,o.id)){pending.current.delete(o.id);return}
   if(active==='local'&&tokenRef.current)await local('POST',tokenRef.current,o.id,ticket(o,shopRef.current))
   else if(active==='serial'&&port.current)await sendThermal(port.current,o,shopRef.current)
   else throw Error('Impressora não conectada')
   localStorage.setItem(key,JSON.stringify([o.id,...recent.slice(0,1999)]));pending.current.delete(o.id);setConnection('Conectada');notify('Comanda enviada para a impressora.')
  }
  queue.current=queue.current.then(async()=>{if(active==='ble')await dispatch();else if(navigator.locks)await navigator.locks.request(key,dispatch);else await dispatch()}).catch(e=>{if(version===generation.current){
    if(active==='ble'&&(e instanceof BleUncertainError||e instanceof BlePermanentError)){pending.current.delete(o.id);manualReview.current.add(o.id);setConnection('Revisar comanda');notify(e.message+' Pedido #'+o.id.slice(0,8));return}
    setConnection('Aguardando impressora');notify(active==='ble'?'Pedido recebido. Bluetooth aguardando conexão; tente reconectar no painel.':'Pedido recebido. A impressão será tentada novamente.')
   }}).finally(()=>{inFlight.current.delete(o.id)})
 }
 async function sample(){
  if(modeRef.current==='off')return
  const id=crypto.randomUUID()
  const order:Order={id,customer_name:'Teste de impressão',customer_phone:'',created_at:new Date().toISOString(),total:10,notes:'Conector funcionando!',delivery_type:'pickup',address:null,status:'new',order_items:[{product_name:'Produto de exemplo',quantity:1,total:10}]}
  try{if(modeRef.current==='local')await local('POST',tokenRef.current,id,ticket(order,shopRef.current));else if(port.current)await sendThermal(port.current,order,shopRef.current);else throw Error();notify('Teste enviado à impressora.')}
  catch{notify('Não foi possível imprimir o teste.')}
 }
 const controls=<section className="print-setup"><div className="print-heading"><div><b>Impressão automática</b><p>Pedidos novos vão direto para a impressora configurada. Mantenha este painel aberto em um único computador.</p></div><span className={'availability '+(connection==='Conectada'?'yes':'no')}>{paused?'Pausada':connection}</span></div>
 {mode!=='serial'&&<div className="print-guide"><b>Conector v2 · impressão física</b><p>PDF, XPS e opções que pedem um arquivo foram bloqueadas. Se já usava a versão anterior, feche o programa antigo e abra a nova versão. O código de pareamento é mantido.</p><a className="btn outline small" href="/impressora/MenuKopcodePrinterV2.exe" download>Baixar conector atualizado</a></div>}<PrintTutorial connected={connection==='Conectada'} onPair={()=>{if(!pairField.current){notify('A térmica serial já está configurada. Desative-a antes de vincular o conector Windows.');return}pairField.current?.scrollIntoView({behavior:'smooth',block:'center'});pairField.current?.focus({preventScroll:true})}} onTest={()=>void sample()}/>
 {mode!=='serial'&&<div className="print-pair"><label>Código de pareamento<input ref={pairField} type="password" autoComplete="off" value={token} onChange={e=>setToken(e.target.value)} placeholder="Cole o código do conector"/></label><button className="btn primary" disabled={connecting} onClick={()=>void connectLocal()}>{connecting?'Conectando…':mode==='local'?'Reconectar':'Conectar impressora'}</button></div>}
 {serial&&mode!=='local'&&<details><summary>Alternativa: térmica ESC/POS com porta serial</summary><p>Conecte a porta serial, selecione a velocidade do equipamento e permita o acesso uma vez. O navegador tenta reconectar à mesma porta ao reabrir.</p><select aria-label="Velocidade serial" value={speed} onChange={e=>setSpeed(Number(e.target.value))}>{[9600,19200,38400,57600,115200].map(n=><option key={n}>{n}</option>)}</select><button className="btn outline" disabled={connecting} onClick={()=>void connectSerial()}>Conectar térmica</button></details>}
 {mode!=='off'&&<div className="print-pair"><button className="btn outline" onClick={()=>void sample()}>Enviar teste de impressão</button><button className="btn outline" onClick={togglePause}>{paused?'Retomar impressão':'Pausar impressão'}</button><button className="btn outline" onClick={cancelQueue}>Cancelar fila de impressão</button><button className="btn outline" onClick={off}>Desativar</button></div>}
 
 </section>
 function discard(id:string){pending.current.delete(id)}
 return {controls,enqueue,mode,configuredAt,discard,cancelPrint,paused,togglePause,cancelQueue,connection}
}
function hasStoreWhatsApp(value?:string){
 return /^(55)?[1-9][0-9]{9,10}$/.test((value||'').replace(/\D/g,''))
}
function brPhone(value:string){const digits=value.replace(/\D/g,'');return digits.length<=11?'55'+digits:digits}
function isMenuDrink(p:Product,categories:Category[]){
 const normalize=(value:string)=>value.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase()
 const category=normalize(categories.find(c=>c.id===p.category_id)?.name||'')
 const name=normalize(p.name)
 return /\b(bebidas?|refrigerantes?|sucos?|cervejas?|drinks?|vinhos?|aguas?|chopes?|chopp|energeticos?|coqueteis|cafes?|milkshakes?)\b/.test(category)||/\b(refrigerante|coca[ -]?cola|pepsi|guarana|fanta|sprite|suco|cerveja|chopp|chope|agua mineral|agua com gas|agua sem gas|energetico|red bull|heineken|budweiser|skol|brahma|corona|stella artois|caipirinha|milkshake|vinho)\b/.test(name)
}
function MenuPhotoViewer({photo,onDismiss}:{photo:{name:string;url:string};onDismiss:()=>void}){
 const dialogRef=useRef<HTMLDialogElement>(null)
 const [failed,setFailed]=useState(false)
 useEffect(()=>{
  const dialog=dialogRef.current;if(!dialog)return
  const previous=document.activeElement instanceof HTMLElement?document.activeElement:null
  const overflow=document.body.style.overflow
  dialog.showModal();document.body.style.overflow='hidden'
  return()=>{if(dialog.open)dialog.close();document.body.style.overflow=overflow;if(previous?.isConnected)previous.focus({preventScroll:true})}
 },[])
 return <dialog ref={dialogRef} className="menu-photo-dialog" aria-labelledby="menu-photo-title" onCancel={e=>{e.preventDefault();onDismiss()}} onClick={e=>{if(e.target===e.currentTarget){const rect=e.currentTarget.getBoundingClientRect();if(e.clientX<rect.left||e.clientX>rect.right||e.clientY<rect.top||e.clientY>rect.bottom)onDismiss()}}}>
  <div className="menu-photo-header"><h2 id="menu-photo-title">{photo.name}</h2><button type="button" autoFocus className="menu-photo-close" aria-label="Fechar foto" onClick={onDismiss}><X size={24}/></button></div>
  {failed?<p className="menu-photo-footer" role="alert">Não foi possível carregar esta foto.</p>:<img className="menu-photo-large" src={photo.url} alt={photo.name} onError={()=>setFailed(true)}/>}
  <p className="menu-photo-footer">Toque no X ou fora da imagem para fechar.</p>
 </dialog>
}
function FloatingMenuEmojis({emojis}:{emojis:readonly string[]}){
 const [visible,setVisible]=useState(()=>!document.hidden)
 useEffect(()=>{const sync=()=>setVisible(!document.hidden);document.addEventListener('visibilitychange',sync);return()=>document.removeEventListener('visibilitychange',sync)},[])
 if(!emojis.length)return null
 return <div className={'food-float-layer'+(visible?'':' is-paused')} aria-hidden="true">{Array.from({length:10},(_,i)=><span key={i}>{emojis[i%emojis.length]}</span>)}</div>
}
function PublicMenu(){const [marketing,setMarketing]=useState(false);const [photo,setPhoto]=useState<{name:string;url:string}|null>(null);const [availableCoupons,setAvailableCoupons]=useState<Pick<MenuCoupon,'code'|'kind'|'value'|'min_order'>[]>([]);const [couponCode,setCouponCode]=useState('');const [coupon,setCoupon]=useState<Pick<MenuCoupon,'code'|'kind'|'value'|'min_order'>|null>(null);const [benefitMessage,setBenefitMessage]=useState('');const [rewards,setRewards]=useState<MenuRewards|null>(null);const [rewardId,setRewardId]=useState('');const resumeCheckout=useRef(false);const [popularIds,setPopularIds]=useState<string[]>([]);const [shiftClock,setShiftClock]=useState(()=>new Date());useEffect(()=>{const timer=window.setInterval(()=>setShiftClock(new Date()),15000);return()=>clearInterval(timer)},[]);const location=useLocation();const slug=decodeURIComponent(location.pathname.split('/')[2]||'').trim();const [shop,setShop]=useState<Restaurant|null>(null);const [products,setProducts]=useState<Product[]>([]);const [categories,setCategories]=useState<Category[]>([]);const [addons,setAddons]=useState<Addon[]>([]);const [cart,setCart]=useState<{product:Product,qty:number,addons:Addon[],observations:string[]}[]>([]);const [choosing,setChoosing]=useState<Product|null>(null);const [selectedAddons,setSelectedAddons]=useState<string[]>([]);const [customItemNote,setCustomItemNote]=useState('');const [category,setCategory]=useState('all');const [search,setSearch]=useState('');const [customer,setCustomer]=useState('');const [phone,setPhone]=useState('');const [address,setAddress]=useState('');const [addressNumber,setAddressNumber]=useState('');const [addressDistrict,setAddressDistrict]=useState('');const [addressComplement,setAddressComplement]=useState('');const [addressReference,setAddressReference]=useState('');const [savedDeliveryAddress,setSavedDeliveryAddress]=useState(false);const [notes,setNotes]=useState('');const [payment,setPayment]=useState('');const [changeNeeded,setChangeNeeded]=useState('');const [changeFor,setChangeFor]=useState('');const [delivery,setDelivery]=useState('delivery');const [tableNumber,setTableNumber]=useState('');const [checkout,setCheckout]=useState(false);const [receiptTime,setReceiptTime]=useState('');const [waReceipt,setWaReceipt]=useState('');const requestRef=useRef({key:'',id:''});const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [menuLoading,setMenuLoading]=useState(true);const [notFound,setNotFound]=useState(false);const [menuError,setMenuError]=useState(false);const [customerToken,setCustomerToken]=useState('');const [customerProfile,setCustomerProfile]=useState<{id:string;name:string;phone:string}|null>(null);const [customerAddresses,setCustomerAddresses]=useState<CustomerAddress[]>([]);const [customerOrders,setCustomerOrders]=useState<CustomerPortalOrder[]>([]);const [customerOrdersCount,setCustomerOrdersCount]=useState(0);const [customerLoginOpen,setCustomerLoginOpen]=useState(false);const [customerPortalOpen,setCustomerPortalOpen]=useState(false);const [portalBusy,setPortalBusy]=useState(false);const [portalError,setPortalError]=useState('');const [addressLabel,setAddressLabel]=useState('Casa');const [addressDraft,setAddressDraft]=useState('')
 useEffect(()=>{setMarketing(false);setPhoto(null);setMenuLoading(true);setNotFound(false);setMenuError(false);setShop(null);setProducts([]);setCategories([]);setAddons([]);setCart([]);setPayment('');setChangeNeeded('');setChangeFor('');setWaReceipt('');requestRef.current={key:'',id:''};setCheckout(false);setChoosing(null);setWaReceipt('');requestRef.current={key:'',id:''};if(!supabase){setMenuLoading(false);return}let mounted=true;(async()=>{try{const {data:s,error:shopError}=await supabase!.rpc('menu_public_shop',{p_slug:slug});if(!mounted)return;if(shopError)throw shopError;if(!s){setNotFound(true);return}setShop(s);setDelivery(serviceModes(s)[0]||'delivery');setTableNumber('');const [p,c,a,m]=await Promise.all([supabase!.from('products').select('*').eq('restaurant_id',s.id).eq('available',true).order('created_at'),supabase!.from('categories').select('*').eq('restaurant_id',s.id).order('sort_order').order('name').order('id'),supabase!.from('additional_options').select('*').eq('restaurant_id',s.id).eq('active',true),supabase!.from('additional_option_categories').select('additional_option_id,category_id')]);if(mounted){setProducts((p.data||[]).filter((x:any)=>!x.track_stock||Number(x.stock_quantity)>0));setCategories(c.data||[]);setAddons((a.data||[]).map((x:any)=>({...x,category_ids:(m.data||[]).filter((z:any)=>z.additional_option_id===x.id).map((z:any)=>z.category_id)})))}}catch{if(mounted)setMenuError(true)}finally{if(mounted)setMenuLoading(false)}})();return()=>{mounted=false}},[slug])
 useEffect(()=>{setPopularIds([]);if(!supabase||!slug)return;let active=true;void supabase.rpc('menu_popular_products',{p_slug:slug}).then(({data,error})=>{if(active&&!error&&Array.isArray(data))setPopularIds(data.map((x:{product_id:string})=>x.product_id))});return()=>{active=false}},[slug])
 useEffect(()=>{setCoupon(null);setCouponCode('');setRewardId('');setRewards(null);setBenefitMessage('')},[slug])
 useEffect(()=>{if(!shop||!supabase)return;let active=true;const refresh=()=>supabase!.rpc('menu_rewards_public',{p_restaurant_id:shop.id,p_device_token:customerToken||null}).then(({data,error})=>{if(active&&!error)setRewards(data||null)});void refresh();const timer=window.setInterval(refresh,15000);return()=>{active=false;window.clearInterval(timer)}},[shop?.id,customerToken,checkout])
 useEffect(()=>{setAvailableCoupons([]);if(!shop||!checkout||!supabase)return;let active=true;const refresh=()=>supabase!.rpc('menu_available_coupons',{p_restaurant_id:shop.id,p_delivery_type:delivery}).then(({data,error})=>{if(active)setAvailableCoupons(!error&&Array.isArray(data)?data:[])});void refresh();const timer=window.setInterval(refresh,15000);return()=>{active=false;window.clearInterval(timer)}},[shop?.id,checkout,delivery])
 useEffect(()=>{if(coupon?.kind==='free_delivery'&&(delivery!=='delivery'||Number(shop?.delivery_fee||0)<=0)){setCoupon(null);setCouponCode('');setBenefitMessage('Tele grátis disponível somente para pedidos com taxa de entrega.')}},[delivery,shop?.delivery_fee,coupon?.kind])
 async function applyCoupon(code=couponCode){if(!shop||!code.trim())return;setCouponCode(code);setBenefitMessage('');const {data,error}=await supabase!.rpc('menu_coupon_quote',{p_restaurant_id:shop.id,p_code:code.trim()});if(error||!data){setCoupon(null);setBenefitMessage('Cupom inválido ou vencido.');return}if(data.kind==='free_delivery'&&(delivery!=='delivery'||Number(shop.delivery_fee||0)<=0)){setCoupon(null);setBenefitMessage('Tele grátis disponível somente para pedidos com taxa de entrega.');return}if(subtotal+0.00001<Number(data.min_order||0)){setCoupon(null);setBenefitMessage('Faltam '+money(Number(data.min_order)-subtotal)+' em produtos para usar este cupom.');return}setCoupon(data);setRewardId('');setBenefitMessage(data.kind==='free_delivery'?'Tele grátis aplicada!':'Cupom aplicado!')}
 async function loadCustomerPortal(token:string){
  if(!shop||!supabase)return;
  const {data,error}=await supabase.rpc('customer_portal_data',{p_restaurant_id:shop.id,p_device_token:token});
  if(error)throw error;
  const payload=data as any;
  setCustomerProfile(payload.customer||null);
  setCustomerAddresses((payload.addresses||[]) as CustomerAddress[]);
  setCustomerOrders((payload.orders||[]) as CustomerPortalOrder[]);
  setCustomerOrdersCount(Number(payload.orders_count||0));
 }
 async function registerCustomer(name:string,cell:string){
  if(!shop||!supabase)throw new Error('Cardápio indisponível.');
  const token=customerToken||crypto.randomUUID()+crypto.randomUUID();
  const {data,error}=await supabase.rpc('customer_portal_register',{p_restaurant_id:shop.id,p_customer_name:name,p_customer_phone:cell,p_device_token:token});
  if(error)throw error;
  localStorage.setItem('menukopcode_customer_'+shop.id,token);
  localStorage.setItem('menukopcode_customer_name_'+shop.id,name);
  localStorage.setItem('menukopcode_customer_phone_'+shop.id,cell);
  setCustomerToken(token);setCustomerProfile(data as any);setCustomer(name);setPhone(cell);
  await loadCustomerPortal(token);
  return token;
 }
 async function openCustomerArea(){
  if(!shop)return;
  setPortalError('');
  if(customerToken){
   try{await loadCustomerPortal(customerToken);setCustomerPortalOpen(true)}
   catch{setCustomerToken('');setCustomerProfile(null);setCustomerLoginOpen(true)}
  }else{
   const savedName=localStorage.getItem('menukopcode_customer_name_'+shop.id)||'';
   const savedPhone=localStorage.getItem('menukopcode_customer_phone_'+shop.id)||'';
   if(savedName)setCustomer(savedName);if(savedPhone)setPhone(savedPhone);
   setCustomerLoginOpen(true);
  }
 }
 async function submitCustomerLogin(e:FormEvent){
  e.preventDefault();setPortalBusy(true);setPortalError('');
  try{await registerCustomer(customer.trim(),phone.trim());setCustomerLoginOpen(false);setCustomerPortalOpen(true)}
  catch(err:any){setPortalError(err.message||'Não foi possível salvar seus dados.')}
  finally{setPortalBusy(false)}
 }
 async function saveCustomerAddress(e:FormEvent){
  e.preventDefault();if(!shop||!supabase||!customerToken)return;
  setPortalBusy(true);setPortalError('');
  try{
   const {error}=await supabase.rpc('customer_portal_save_address',{p_restaurant_id:shop.id,p_device_token:customerToken,p_label:addressLabel,p_address:addressDraft});
   if(error)throw error;
   setAddressDraft('');await loadCustomerPortal(customerToken);
  }catch(err:any){setPortalError(err.message||'Não foi possível salvar o endereço.')}
  finally{setPortalBusy(false)}
 }
 useEffect(()=>{
  if(!shop)return;
  const token=localStorage.getItem('menukopcode_customer_'+shop.id);
  if(!token)return;
  setCustomerToken(token);
  setCustomer(localStorage.getItem('menukopcode_customer_name_'+shop.id)||'');
  setPhone(localStorage.getItem('menukopcode_customer_phone_'+shop.id)||'');
  loadCustomerPortal(token).catch(()=>{localStorage.removeItem('menukopcode_customer_'+shop.id);setCustomerToken('')});
 },[shop?.id]);
 useEffect(()=>{
  if(!shop||!customerToken||!customerPortalOpen)return;
  const timer=window.setInterval(()=>{loadCustomerPortal(customerToken).catch(()=>{})},5000);
  return()=>window.clearInterval(timer);
 },[shop?.id,customerToken,customerPortalOpen]);
 useEffect(()=>{if(!supabase||!slug)return;let active=true;const refresh=async()=>{const {data,error}=await supabase!.rpc('menu_public_shop',{p_slug:slug});if(active&&!error&&data)setShop(data)};const timer=window.setInterval(()=>{void refresh().catch(()=>{})},30000);return()=>{active=false;window.clearInterval(timer)}},[slug]);
 useEffect(()=>{if(!checkout&&!choosing)return;const prev=document.body.style.overflow;document.body.style.overflow='hidden';return()=>{document.body.style.overflow=prev}},[checkout,choosing])
 const subtotal=cart.reduce((s,x)=>s+(Number(x.product.price)+x.addons.reduce((n,a)=>n+Number(a.price),0))*x.qty,0);const fee=delivery==='delivery'?Number(shop?.delivery_fee||0):0;const rewardProduct=cart.find(x=>x.product.id===rewardId)?.product;const selectedReward=rewardProduct&&rewards?.items.find(x=>x.product_id===rewardId);const couponEligible=!!coupon&&subtotal+0.00001>=Number(coupon.min_order||0);const discount=couponEligible&&coupon?.kind==='free_delivery'?fee:Math.min(subtotal,Math.max(0,couponEligible&&coupon?coupon.kind==='percent'?Math.round(subtotal*Number(coupon.value))/100:Number(coupon.value):selectedReward?Number(rewardProduct?.price||0):0));const total=Math.round((subtotal+fee-discount)*100)/100;const activeShifts=activeMenuShifts(shop,shiftClock);const visible=products.filter(p=>(category==='all'||p.category_id===category)&&(!search||p.name.toLowerCase().includes(search.toLowerCase())))
 function add(p:Product){if(!productShiftAllowed(p,categories,activeMenuShifts(shop))){setError('Este produto não está disponível neste turno.');return}if(!restaurantAcceptsOrders(shop)){setError('Estamos fechados no momento. Você pode consultar o cardápio.');return}setError('');setChoosing(p);setSelectedAddons([]);setCustomItemNote('')}function addToCart(p:Product,extras:Addon[],observations:string[]){if(!productShiftAllowed(p,categories,activeMenuShifts(shop))){setChoosing(null);setError('Este produto não está disponível neste turno.');return}if(!restaurantAcceptsOrders(shop)){setChoosing(null);setError('Estamos fechados no momento. Você pode consultar o cardápio.');return}setCart(v=>[...v,{product:p,qty:1,addons:extras,observations}]);setChoosing(null);if(resumeCheckout.current){resumeCheckout.current=false;setCheckout(true)}}
 function qty(id:string,n:number){if(busy)return;if(n<0&&cart.length===1&&cart[0].qty===1)setCheckout(false);setCart(v=>v.map((x,i)=>i===Number(id)?{...x,qty:x.qty+n}:x).filter(x=>x.qty>0))}
 async function finish(e:FormEvent){
 e.preventDefault()
 if(busy||!shop||!cart.length)return
 if(!restaurantAcceptsOrders(shop)){setError('Estamos fechados no momento. Você pode consultar o cardápio.');return}
 if(shop.order_channel==='whatsapp'&&!hasStoreWhatsApp(shop.phone)){setError('O WhatsApp da loja não está disponível. Entre em contato com o estabelecimento.');return}
 if(cart.some(x=>!productShiftAllowed(x.product,categories,activeMenuShifts(shop)))){setError('Um produto da sacola não está disponível neste turno. Remova o item e tente novamente.');return}
 if(!serviceModes(shop).includes(delivery)){setError('Esta modalidade não está disponível.');return}
 if(!customer.trim()||phone.replace(/[^0-9]/g,'').length<10){setError('Informe seu nome e celular com DDD.');return}
 if(delivery==='delivery'&&(!address.trim()||(!savedDeliveryAddress&&(!addressNumber.trim()||!addressDistrict.trim())))){setError('Informe rua, número e bairro para entrega.');return}
 if(!['Cartão','Pix','Dinheiro'].includes(payment)){setError('Selecione a forma de pagamento.');return}
 const cashCents=Math.round(Number(changeFor.replace(',','.'))*100),totalCents=Math.round(total*100)
 if(payment==='Dinheiro'&&(!['yes','no'].includes(changeNeeded)||(changeNeeded==='yes'&&(!Number.isSafeInteger(cashCents)||cashCents<=totalCents)))){setError('Informe se precisa de troco e, se precisar, um valor maior que o total.');return}
 const paymentInfo='Pagamento: '+payment+(payment==='Dinheiro'?(changeNeeded==='yes'?' | Troco para '+money(cashCents/100)+' | Troco: '+money((cashCents-totalCents)/100):' | Sem troco'):'')
 const fullAddress=savedDeliveryAddress?address.trim():[address.trim()+', '+addressNumber.trim(),addressDistrict.trim(),addressComplement.trim()?'Complemento: '+addressComplement.trim():'',addressReference.trim()?'Referência: '+addressReference.trim():''].filter(Boolean).join(' - ')
 setBusy(true);setError('');setWaReceipt('')
 try{
 const basePayload={p_restaurant_id:shop.id,p_customer_name:customer,p_customer_phone:phone,p_delivery_type:delivery,p_address:delivery==='delivery'?fullAddress:null,p_notes:[paymentInfo,orderTime(shop,delivery),delivery==='dine_in'?'Consumo no local'+(tableNumber.trim()?' | Mesa: '+tableNumber.trim():''):'',notes,...cart.filter(x=>x.observations.length).map(x=>x.product.name+': '+x.observations.join(', '))].filter(Boolean).join('\n'),p_items:cart.map(x=>({product_id:x.product.id,quantity:x.qty,addons:x.addons.map(a=>({addon_id:a.id,quantity:1}))})),p_opt_in:false}
 let token=customerToken
 {
  if(!token)token=await registerCustomer(customer.trim(),phone.trim())
  else{localStorage.setItem('menukopcode_customer_name_'+shop.id,customer.trim());localStorage.setItem('menukopcode_customer_phone_'+shop.id,phone.trim())}
 }
 if(coupon&&!couponEligible)throw Error('O pedido não atinge o valor mínimo do cupom. Adicione mais produtos ou remova o cupom.');const benefits={p_coupon:coupon?.code||null,p_reward:selectedReward?rewardId:null,p_expected_total:total};const signature=JSON.stringify({...basePayload,...benefits})
 if(requestRef.current.key!==signature)requestRef.current={key:signature,id:crypto.randomUUID()}
 const {data,error:orderError}=await supabase!.rpc('menu_submit_benefits',{...basePayload,...benefits,p_device_token:token||null,p_request_id:requestRef.current.id})
 if(orderError||!data?.id)throw orderError||Error('Não foi possível registrar o pedido.')
 requestRef.current={key:'',id:''}
 setReceiptTime(orderTime(shop,delivery));setCart([]);setCoupon(null);setCouponCode('');setRewardId('');setBenefitMessage('');setPayment('');setChangeNeeded('');setChangeFor('');setCheckout(false)
 void loadCustomerPortal(token).catch(()=>{})
 if(marketing&&token&&shop.plan!=='basic')void supabase!.rpc('menu_offer_choice',{p_order:data.id,p_token:token,p_choice:true}).then(r=>{if(r.error)console.warn('Não foi possível salvar a preferência de ofertas')})
 setMarketing(false)
 {
 const lines=cart.map(x=>x.qty+'x '+x.product.name+(x.addons.length?' + '+x.addons.map(a=>a.name).join(', '):'')+(x.observations.length?' ('+x.observations.join(', ')+')':'')).join('\n')
 const message=[...(shop.order_channel==='whatsapp'?['*SOLICITAÇÃO DE PEDIDO — AGUARDANDO CONFIRMAÇÃO*','Olá, '+shop.name+'! Gostaria de confirmar este pedido com vocês.','*Pedido #'+String(data.id).slice(0,8).toUpperCase()+'*']:['*Pedido #'+String(data.id).slice(0,8).toUpperCase()+'* · Cópia do pedido já registrado no Menu Kopcode.']),'',lines,'',...(delivery==='delivery'?['Taxa de entrega: '+money(Number(data.delivery_fee||0))]:[]),...(Number(data.discount)>0?['Desconto: -'+money(Number(data.discount))]:[]),'Total: '+money(Number(data.total)),paymentInfo,orderTime(shop,delivery),'Cliente: '+customer,'Telefone: '+phone,delivery==='delivery'?'Entrega: '+fullAddress:serviceLabel(delivery)+(delivery==='dine_in'&&tableNumber.trim()?' | Mesa: '+tableNumber.trim():''),'Observações gerais: '+(notes||'Nenhuma'),...(shop.order_channel==='whatsapp'?['','Podem confirmar o pedido e informar a previsão de atendimento, por favor?']:[])].join('\n')
 if(hasStoreWhatsApp(shop.phone)){
 const link='https://wa.me/'+brPhone(shop.phone)+'?text='+encodeURIComponent(message)
 setWaReceipt(link)
 // O pedido já existe. Se a navegação falhar, o botão usa o mesmo link sem reenviar ao painel.
 try{window.location.assign(link)}catch{ /* link disponível no comprovante */ }
 }else {setWaReceipt('registered');}
 }
 }catch(err:any){setError(err?.message||'Não foi possível enviar o pedido. Tente novamente.')}finally{setBusy(false)}
 }
 if(!supabase)return <SetupNotice/>;if(menuLoading)return <div className="loading">Carregando cardápio...</div>;if(menuError)return <div className="setup"><div className="setup-mark"><Store/></div><h2>Não foi possível carregar o cardápio</h2><p>Verifique sua conexão e tente novamente.</p><button className="btn primary" onClick={()=>window.location.reload()}>Tentar novamente</button></div>;if(notFound||!shop)return <div className="setup"><div className="setup-mark"><Store/></div><h2>Cardápio não encontrado</h2><p>Confira se o link está correto ou peça à loja o endereço atualizado.</p><Link to="/" className="btn primary">Voltar ao início</Link></div>
 const availableNow=products.filter(p=>productShiftAllowed(p,categories,activeShifts));const sideSuggestions=availableNow.filter(p=>!cart.some(x=>x.product.id===p.id)&&/fritas|batata frita|peixe frito|porção|porcao|isca de peixe/i.test(p.name+' '+(categories.find(c=>c.id===p.category_id)?.name||''))).slice(0,4)
 const drinkProducts=availableNow.filter(p=>isMenuDrink(p,categories))
 const foodProducts=availableNow.filter(p=>!isMenuDrink(p,categories))
 const rankedProducts=popularIds.map(id=>foodProducts.find(p=>p.id===id)).filter((p):p is Product=>!!p).slice(0,5)
 const suggestions=(foodProducts.length?foodProducts:availableNow).slice().sort((a,b)=>Number(!!b.featured)-Number(!!a.featured)).slice(0,5)
 const featuredProducts=rankedProducts.length?rankedProducts:suggestions
 const categoryGroups=[...categories.map(c=>({id:c.id,name:c.name,items:orderedProducts(visible.filter(p=>p.category_id===c.id),c.product_order)})),{id:'uncategorized',name:'Outros produtos',items:orderedProducts(visible.filter(p=>!categories.some(c=>c.id===p.category_id)))}].filter(g=>g.items.length)
 const discoveryCard=(p:Product,rank?:number)=><article className="discovery-card" key={p.id}>{rank!==undefined&&<span className="discovery-rank">#{rank+1} mais pedido</span>}<div className="discovery-photo">{p.image_url?<button type="button" className="menu-photo-trigger" aria-label={'Ampliar foto de '+p.name} onClick={()=>setPhoto({name:p.name,url:p.image_url})}><img loading="lazy" decoding="async" alt={p.name} src={p.image_url}/></button>:<Utensils size={32}/>}</div><div className="discovery-info"><h3>{p.name}</h3><div className="discovery-bottom"><strong>{money(Number(p.price))}</strong><button type="button" className="add-product" aria-label={'Adicionar '+p.name} disabled={!restaurantAcceptsOrders(shop)} onClick={()=>add(p)}><Plus size={19}/></button></div></div></article>
 const design=shop.plan==='complete'?shop.menu_style:undefined
 const theme=businessTheme(shop.business_type)
 const accent=/^#[0-9a-f]{6}$/i.test(shop.accent_color||'')?shop.accent_color:theme.color
 const rgb=[1,3,5].map(i=>parseInt(accent.slice(i,i+2),16)/255).map(v=>v<=0.04045?v/12.92:Math.pow((v+0.055)/1.055,2.4));const accentInk=(0.2126*rgb[0]+0.7152*rgb[1]+0.0722*rgb[2])>0.179?'#111111':'#ffffff'
 return <div className="public-menu" data-menu-theme={shop.menu_theme==='dark'?'dark':'light'} data-layout={design?.layout} data-heading={design?.font} data-business={theme.id} style={{'--accent':accent,'--accent-ink':accentInk,'--business-cover':theme.cover} as any}>{design?.motion!==false&&<FloatingMenuEmojis key={theme.id} emojis={theme.emoji}/>}<header className="public-top"><a href="https://menu.kopcode.com.br/" className="public-brand brand" aria-label="Menu Kopcode — conheça nossos planos"><span className="brand-icon"><Utensils size={19}/></span><span>MENU<span className="brand-dot">.</span>KOPCODE</span></a><span>{theme.id==='other'?'Cardápio digital':theme.label}</span>{<button type="button" className="customer-account-btn" onClick={openCustomerArea}><Users size={16}/>{customerProfile?customerProfile.name.split(' ')[0]:'Minha conta'}</button>}</header><div className={'store-cover'+(shop.cover_url?' has-original-cover':'')} style={{backgroundImage:'linear-gradient(125deg,'+theme.cover+',#151411)'}}>{shop.cover_url&&<button type="button" className="store-cover-view" aria-label={'Ampliar capa de '+shop.name} onClick={()=>setPhoto({name:shop.name,url:shop.cover_url})}><img src={shop.cover_url} alt="" fetchPriority="high" loading="eager"/></button>}<div className="store-identity"><div className="store-logo-ring">{shop.logo_url?<img src={shop.logo_url} alt={shop.name}/>:<div className="store-logo">{shop.name.slice(0,1)}</div>}</div><div><h1>{shop.name}</h1>{shop.city?.trim()&&<div className="public-location" style={{fontWeight:700,marginTop:6}}><MapPin size={17}/><span>{shop.city}{shop.state?` – ${shop.state.toUpperCase()}`:""}</span></div>}<p>{shop.description||'Feito com carinho para você.'}</p><div role="status" className="store-hours-summary">{restaurantAcceptsOrders(shop)?<span className="hours-open"><span aria-hidden="true" className="store-status-dot is-open"/>ABERTO • Aceitando pedidos</span>:<div className="hours-closed"><div className="hours-clock" aria-hidden="true"><Clock3 size={19}/></div><div><strong>Fechado agora</strong><div className="hours-next">{nextRestaurantOpening(shop)}</div></div></div>}</div>{(formatRestaurantAddress(shop)||shop.maps_url)&&<div className="public-location"><MapPin size={15}/><span>{formatRestaurantAddress(shop)}</span><a href={shop.maps_url&&validMapsUrl(shop.maps_url)?shop.maps_url:'https://www.google.com/maps/search/?api=1&query='+encodeURIComponent(formatRestaurantAddress(shop))} target="_blank" rel="noreferrer">Ver localização <ArrowRight size={14}/></a></div>}</div></div></div><main className="menu-content"><MenuTimes shop={shop}/><MenuRibbon design={design}/>{category==='all'&&!search.trim()&&(featuredProducts.length>0||drinkProducts.length>0)&&<div className="menu-discovery">{featuredProducts.length>0&&<section aria-label={rankedProducts.length?'Mais pedidos':'Sugestões do cardápio'}><div className="discovery-heading"><div><h2>{rankedProducts.length?'🔥 Os mais pedidos':'✨ Experimente nossos favoritos'}</h2><p>{rankedProducts.length?'Os favoritos de quem já pediu por aqui.':'Uma seleção para facilitar sua escolha.'}</p></div></div><div className="discovery-shelf">{featuredProducts.map((p,i)=>discoveryCard(p,rankedProducts.length?i:undefined))}</div></section>}{drinkProducts.length>0&&<section aria-label="Bebidas"><div className="discovery-heading"><div><h2>🥤 Que tal uma bebida bem gelada?</h2><p>Complete seu pedido com uma bebida.</p></div></div><div className="discovery-shelf">{drinkProducts.map(p=>discoveryCard(p))}</div></section>}</div>}{rewards?.enabled&&<section className="discovery-heading" style={{padding:'14px',border:'1px solid var(--menu-accent-border)',borderRadius:14,marginBottom:16}}><div><h2>🎁 Recompensas</h2><p>{customerToken?rewards.balance+' pontos disponíveis':'Ganhe 1 ponto a cada real em produtos.'}</p>{rewards.items.map(x=><small key={x.product_id} style={{display:'block'}}>{x.name} · {x.points} pontos</small>)}</div><button type="button" className="btn outline small" onClick={()=>void openCustomerArea()}>Minha conta</button></section>}<div className="menu-heading"><div><span className="eyebrow">NOSSO CARDÁPIO</span><h2>Cardápio por categorias</h2></div><label className="search-box"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Buscar no cardápio"/></label></div><div className="category-pills"><button className={category==='all'?'selected':''} onClick={()=>setCategory('all')}>Todos</button>{categories.map(c=><button key={c.id} className={category===c.id?'selected':''} onClick={()=>setCategory(c.id)}>{c.name}</button>)}</div><div className="categorized-menu">{categoryGroups.map(group=><section className="menu-category-group" key={group.id}><h3 className="menu-category-title">{group.name}</h3><div className="public-products">{group.items.map(p=><article className="public-product" key={p.id}><div className="public-product-img">{p.image_url?<button type="button" className="menu-photo-trigger" aria-label={'Ampliar foto de '+p.name} onClick={()=>setPhoto({name:p.name,url:p.image_url})}><img loading="lazy" decoding="async" alt={p.name} src={p.image_url}/></button>:<Utensils size={30}/>}</div><div className="public-product-info"><h3>{p.name}</h3><p>{p.description}</p><strong>{money(Number(p.price))}</strong>{!productShiftAllowed(p,categories,activeShifts)&&<small className="shift-unavailable">Disponível: {shiftDescription(p,categories)}</small>}</div><button className="add-product" disabled={!restaurantAcceptsOrders(shop)||!productShiftAllowed(p,categories,activeShifts)} title={!productShiftAllowed(p,categories,activeShifts)?'Indisponível neste turno':restaurantAcceptsOrders(shop)?'Adicionar ao pedido':'Fechado agora'} onClick={()=>add(p)}><Plus size={19}/></button></article>)}</div></section>)}{!visible.length&&<Empty text="Nenhum produto encontrado."/>}</div></main>{photo&&<MenuPhotoViewer photo={photo} onDismiss={()=>setPhoto(null)}/>}{waReceipt&&<div className="wa-receipt"><div className="receive-success-copy"><b>{shop.order_channel==='whatsapp'?'Falta confirmar pelo WhatsApp':'Pedido registrado com sucesso!'}</b><div style={{fontWeight:750,marginTop:4}}>{receiptTime}</div><p>{shop.order_channel==='whatsapp'?'Envie a mensagem pelo WhatsApp para que o restaurante possa aceitar seu pedido. Se o WhatsApp não abriu, utilize o botão abaixo.':waReceipt==='registered'?'O restaurante recebeu seu pedido no painel. WhatsApp indisponível.':'O pedido já está no painel da loja. Toque em Enviar no WhatsApp. Se ele não abriu, use o botão abaixo.'}</p></div> {waReceipt!=='registered'&&<a className="btn primary small" href={waReceipt}>{shop.order_channel==='whatsapp'?'Encaminhar pedido para confirmação':'Enviar cópia pelo WhatsApp'}</a>}<button className="icon-btn" onClick={()=>setWaReceipt('')} aria-label="Fechar"><X/></button></div>}{cart.length>0&&!choosing&&!checkout&&<button type="button" className="cart-bar cart-bar-finalize" onClick={()=>setCheckout(true)}><span className="cart-bar-count"><ShoppingBag size={19}/>{cart.reduce((s,x)=>s+x.qty,0)} {cart.reduce((s,x)=>s+x.qty,0)===1?'item':'itens'}</span><b>Finalizar pedido <ArrowRight size={18}/></b><strong>{money(total)}</strong></button>}{choosing&&<div className="modal-backdrop"><div className="checkout-modal"><div className="modal-head"><div><span className="eyebrow">PERSONALIZE SEU PEDIDO</span><h2>{choosing.name}</h2><p>Escolha os adicionais e, se quiser, escreva alguma observação.</p></div><button type="button" className="icon-btn" onClick={()=>{setChoosing(null);if(resumeCheckout.current){resumeCheckout.current=false;setCheckout(true)}}}><X/></button></div>{addons.filter(a=>a.category_ids.includes(choosing.category_id||'')).map(a=><label className="check-label" key={a.id}><input type="checkbox" checked={selectedAddons.includes(a.id)} onChange={e=>setSelectedAddons(v=>e.target.checked?[...v,a.id]:v.filter(id=>id!==a.id))}/><span>{a.name}</span><b>{money(Number(a.price))}</b></label>)}<div className="item-observations"><label className="item-note-label">Observações do {choosing.name} (opcional)<textarea value={customItemNote} onChange={e=>setCustomItemNote(e.target.value)} placeholder="Ex.: sem maionese, sem milho, sem cebola..."/></label></div><div className="modal-actions"><button type="button" className="btn outline" onClick={()=>{setChoosing(null);if(resumeCheckout.current){resumeCheckout.current=false;setCheckout(true)}}}>Cancelar</button><button type="button" className="btn primary" onClick={()=>addToCart(choosing,addons.filter(a=>selectedAddons.includes(a.id)),(customItemNote.trim()?[customItemNote.trim()]:[]))}>Adicionar ao pedido</button></div></div></div>}{checkout&&<div className="modal-backdrop simple-checkout-backdrop"><form className="checkout-modal simple-checkout" onSubmit={finish}>
 <header className="simple-checkout-head"><button type="button" className="simple-back" onClick={()=>setCheckout(false)} disabled={busy} aria-label="Voltar ao cardápio"><ArrowLeft size={21}/></button><div><h2>Finalizar pedido</h2><small>{shop.name}</small></div><button type="button" className="simple-back" aria-label="Fechar pedido" disabled={busy} onClick={()=>setCheckout(false)}><X size={21}/></button></header>
 <div className="simple-checkout-body">
 <section className="simple-section"><div className="simple-section-heading"><h3>Seu pedido</h3><button type="button" className="simple-text-action" disabled={busy} onClick={()=>setCheckout(false)}>Adicionar itens</button></div><div className="checkout-items">{cart.map((x,i)=><div key={i}><span>{x.qty}x {x.product.name}{x.addons.length>0&&<small>Adicionais: {x.addons.map(a=>a.name).join(', ')}</small>}{x.observations.length>0&&<small className="item-observation-summary">Observações: {x.observations.join(', ')}</small>}</span><b>{money(x.qty*(Number(x.product.price)+x.addons.reduce((n,a)=>n+Number(a.price),0)))}</b><div><button type="button" disabled={busy} aria-label="Diminuir quantidade" onClick={()=>qty(String(i),-1)}>−</button><button type="button" disabled={busy} aria-label="Aumentar quantidade" onClick={()=>qty(String(i),1)}>+</button></div></div>)}</div>{!cart.length&&<p>Seu pedido está vazio.</p>}</section>
 <section className="simple-section"><h3>Seus dados</h3><label>Nome<input autoComplete="name" required value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Seu nome"/></label><label>WhatsApp<input type="tel" autoComplete="tel" required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="(00) 00000-0000"/></label><small>As atualizações do pedido serão enviadas para este número se a loja estiver com o WhatsApp conectado e ativo.</small>{shop.plan!=='basic'&&<label className="check-label"><input type="checkbox" checked={marketing} onChange={e=>setMarketing(e.target.checked)}/> Quero receber também cupons e promoções desta loja pelo WhatsApp</label>}</section>
 <section className="simple-section"><h3>Como quer receber?</h3><div className="delivery-choice" style={{display:'flex',flexWrap:'wrap'}}>{serviceOptions.filter(mode=>serviceModes(shop).includes(mode.id)).map(mode=><button key={mode.id} type="button" aria-pressed={delivery===mode.id} className={delivery===mode.id?'chosen':''} onClick={()=>setDelivery(mode.id)} style={{flex:'1 1 120px',display:'flex',flexDirection:'column',gap:5,alignItems:'center',justifyContent:'center',height:'auto'}}><span>{mode.label}{mode.id==='delivery'?' · '+(Number(shop.delivery_fee||0)>0?money(Number(shop.delivery_fee)):'Grátis'):''}</span><strong style={{fontSize:17}}>≈ {serviceTime(shop,mode.id)}</strong></button>)}</div>{delivery==='dine_in'&&<label>Número da mesa (opcional)<input value={tableNumber} onChange={e=>setTableNumber(e.target.value)} maxLength={30} placeholder="Ex.: 05"/></label>}{delivery==='delivery'&&<div style={{display:'grid',gap:10}}>{savedDeliveryAddress?<><label>Endereço salvo<input required value={address} onChange={e=>setAddress(e.target.value)}/></label><button type="button" className="btn outline" onClick={()=>{setSavedDeliveryAddress(false);setAddress('');setAddressNumber('');setAddressDistrict('');setAddressComplement('');setAddressReference('')}}>Informar novo endereço</button></>:<><label>Rua / Avenida<input required autoComplete="address-line1" value={address} onChange={e=>setAddress(e.target.value)} placeholder="Nome da rua"/></label><div className="simple-two-fields"><label>Número<input required value={addressNumber} onChange={e=>setAddressNumber(e.target.value)} placeholder="Ex.: 123 ou S/N"/></label><label>Bairro<input required autoComplete="address-level3" value={addressDistrict} onChange={e=>setAddressDistrict(e.target.value)} placeholder="Nome do bairro"/></label></div><details className="simple-extra"><summary>Complemento ou referência (opcional)</summary><label>Complemento<input autoComplete="address-line2" value={addressComplement} onChange={e=>setAddressComplement(e.target.value)} placeholder="Apartamento, bloco, casa dos fundos..."/></label><label>Ponto de referência (opcional)<input value={addressReference} onChange={e=>setAddressReference(e.target.value)} placeholder="Ex.: ao lado da farmácia"/></label></details></>}</div>}{delivery==='pickup'&&<div className="pickup-location-card"><div><MapPin size={19}/><div><b>Retirada na loja</b><small>{formatRestaurantAddress(shop)||'O negócio ainda não cadastrou o endereço.'}</small></div></div>{(formatRestaurantAddress(shop)||shop.maps_url)&&<a href={shop.maps_url&&validMapsUrl(shop.maps_url)?shop.maps_url:'https://www.google.com/maps/dir/?api=1&destination='+encodeURIComponent(formatRestaurantAddress(shop))} target="_blank" rel="noreferrer" className="btn primary"><MapPin size={16}/> Ver localização <ArrowRight size={15}/></a>}</div>}</section>
 <section className="simple-section"><fieldset disabled={busy} className="simple-payment"><legend className="simple-section-title">Pagamento</legend><div className="delivery-choice" style={{display:'grid',gridTemplateColumns:'repeat(3,minmax(0,1fr))',gap:6}}>{['Cartão','Pix','Dinheiro'].map(method=><button key={method} type="button" aria-pressed={payment===method} className={payment===method?'chosen':''} style={{padding:'10px 4px',minWidth:0}} onClick={()=>{setPayment(method);setChangeNeeded('');setChangeFor('')}}>{method}</button>)}</div>{payment==='Dinheiro'&&<><b>Precisa de troco?</b><div className="delivery-choice"><button type="button" aria-pressed={changeNeeded==='no'} className={changeNeeded==='no'?'chosen':''} onClick={()=>{setChangeNeeded('no');setChangeFor('')}}>Não</button><button type="button" aria-pressed={changeNeeded==='yes'} className={changeNeeded==='yes'?'chosen':''} onClick={()=>setChangeNeeded('yes')}>Sim</button></div>{changeNeeded==='yes'&&<><label>Troco para quanto? (R$)<input required inputMode="decimal" value={changeFor} onChange={e=>{if(/^\d{0,7}([,.]\d{0,2})?$/.test(e.target.value))setChangeFor(e.target.value)}} placeholder="Ex.: 100,00"/></label>{Number(changeFor.replace(',','.'))>total&&<small>Troco estimado: <b>{money(Number(changeFor.replace(',','.'))-total)}</b></small>}</>}</>}</fieldset></section>
 <section className="simple-section simple-optional">
 <details className="simple-extra"><summary>{coupon?'Cupom: '+coupon.code:availableCoupons.length?'Cupons disponíveis':'Tenho um cupom'}{discount>0?' · −'+money(discount):''}</summary><div className="simple-benefits">{availableCoupons.length>0&&<div role="status" style={{border:"1px solid #22c55e",background:"rgba(34,197,94,.12)",padding:14,borderRadius:12,display:"grid",gap:8}}><strong style={{color:"var(--coupon-ink,#166534)",fontSize:14}}>Cupons disponíveis</strong><span>Escolha um cupom para economizar.</span>{availableCoupons.map(c=><button type="button" key={c.code} className="btn outline small" disabled={busy||subtotal+0.00001<Number(c.min_order||0)} onClick={()=>void applyCoupon(c.code)}>{c.code} · {c.kind==='free_delivery'?'🛵 Tele grátis':c.kind==='percent'?c.value+'% OFF':money(Number(c.value))+' OFF'} {Number(c.min_order)>0?' · Mínimo '+money(Number(c.min_order)):''} {subtotal+0.00001<Number(c.min_order||0)?' · Faltam '+money(Number(c.min_order)-subtotal):coupon?.code===c.code?' ✓ Aplicado':' · Usar'}</button>)}</div>}<label>Tem cupom de desconto?<input value={couponCode} disabled={busy} onChange={e=>{setCouponCode(e.target.value.toUpperCase());setCoupon(null);setBenefitMessage('')}} placeholder="Digite o cupom"/></label><button type="button" className="btn outline" disabled={busy||!couponCode.trim()} onClick={()=>void applyCoupon()}>Aplicar cupom</button>{coupon&&<button type="button" className="btn outline small" onClick={()=>{setCoupon(null);setCouponCode('');setBenefitMessage('')}}>Remover cupom</button>}{coupon&&!couponEligible&&<small role="status">Faltam {money(Number(coupon.min_order)-subtotal)} em produtos para usar seu cupom.</small>}{benefitMessage&&<small role="status">{benefitMessage}</small>}{rewards?.enabled&&<div><b>🎁 Recompensas · {rewards.balance} pontos</b><p>Ganhe 1 ponto por real em produtos após a conclusão.</p>{rewards.items.filter(x=>cart.some(c=>c.product.id===x.product_id)).map(x=><button key={x.product_id} type="button" className="btn outline small" disabled={busy||rewards.balance<x.points} onClick={()=>{setCoupon(null);setCouponCode('');setRewardId(rewardId===x.product_id?'':x.product_id)}}>{rewardId===x.product_id?'Remover resgate':'Resgatar '+x.name+' · '+x.points+' pts'}</button>)}<small>Adicione um item de recompensa à sacola para trocar pontos. Um benefício por pedido.</small></div>}{discount>0&&<div><b>{coupon?.kind==='free_delivery'?'Tele grátis: −':'Desconto: −'}{money(discount)}</b></div>}</div></details>
 <details className="simple-extra"><summary>Observações{notes.trim()?' · Adicionadas':' (opcional)'}</summary><label>Observações do pedido<textarea value={notes} onChange={e=>setNotes(e.target.value)} placeholder="Alguma observação sobre o pedido?"/></label></details>
 {sideSuggestions.length>0&&<details className="simple-extra simple-suggestions"><summary>Adicionar acompanhamentos (opcional)</summary><div className="discovery-shelf">{sideSuggestions.map(p=><article className="discovery-card" key={p.id}><div className="discovery-info"><h3>{p.name}</h3><strong>{money(Number(p.price))}</strong><button type="button" className="btn outline small" disabled={busy} onClick={()=>{resumeCheckout.current=true;setCheckout(false);add(p)}}>Adicionar</button></div></article>)}</div></details>}
 </section>
 </div>
 <footer className="simple-checkout-footer"><div aria-live="polite" style={{display:'flex',alignItems:'center',justifyContent:'center',gap:7,padding:'8px 10px',background:'var(--accent)',color:'var(--accent-ink)',fontWeight:750,fontSize:15,borderRadius:12,marginBottom:6,textAlign:'center'}}><Clock3 size={18}/>{orderTime(shop,delivery)}</div><div className="simple-total-breakdown"><span>Subtotal <b>{money(subtotal)}</b></span>{delivery==='delivery'&&<span>Entrega <b>{fee>0?money(fee):'Grátis'}</b></span>}{discount>0&&<span>Desconto <b>−{money(discount)}</b></span>}</div><div className="checkout-total"><span>Total a pagar</span><b>{money(total)}</b></div>{error&&<div className="error" role="alert">{error}</div>}{coupon&&!couponEligible&&<div className="error" role="alert">O pedido não atinge o mínimo do cupom. Remova o cupom ou adicione itens.</div>}<button className="btn primary full big menu-send" disabled={busy||!cart.length||!restaurantAcceptsOrders(shop)}>{busy?'Enviando...':!restaurantAcceptsOrders(shop)?'Fechado no momento':hasStoreWhatsApp(shop.phone)?'Enviar pedido pelo WhatsApp':'Confirmar pedido'} <ArrowRight size={18}/></button><p className="simple-receive-note">{!hasStoreWhatsApp(shop.phone)?'O pedido será registrado no painel da loja.':shop.order_channel==='whatsapp'?'No WhatsApp, toque em Enviar e aguarde a confirmação da loja.':'O pedido será registrado na loja. No WhatsApp, toque em Enviar para compartilhar a cópia.'}</p></footer>
 </form></div>}{customerLoginOpen&&<div className="modal-backdrop"><form className="checkout-modal customer-modal" onSubmit={submitCustomerLogin}><div className="modal-head"><div><span className="eyebrow">CENTRAL DO CLIENTE</span><h2>Seus dados, sem senha</h2><p>Informe seu nome e celular uma única vez neste dispositivo.</p></div><button type="button" className="icon-btn" onClick={()=>setCustomerLoginOpen(false)}><X/></button></div><label>Seu nome<input required minLength={2} value={customer} onChange={e=>setCustomer(e.target.value)} placeholder="Nome e sobrenome"/></label><label>Celular com DDD<input required value={phone} onChange={e=>setPhone(e.target.value)} placeholder="(00) 00000-0000"/></label><div className="customer-privacy-note"><ShieldCheck size={18}/><span><b>Fique tranquilo! 😊</b> Seus dados serão solicitados apenas no primeiro pedido e ficarão salvos neste dispositivo para facilitar suas próximas compras neste negócio.</span></div>{portalError&&<div className="error">{portalError}</div>}<button className="btn primary full" disabled={portalBusy}>{portalBusy?'Salvando...':'Continuar'} <ArrowRight size={16}/></button></form></div>}{customerPortalOpen&&<div className="modal-backdrop"><section className="checkout-modal customer-portal-modal"><div className="modal-head"><div><span className="eyebrow">CENTRAL DO CLIENTE</span><h2>Olá, {customerProfile?.name||customer}!</h2><p>{customerOrdersCount} pedido(s) feito(s) neste negócio.</p></div><button type="button" className="icon-btn" onClick={()=>setCustomerPortalOpen(false)}><X/></button></div><div className="customer-portal-actions"><a className="btn outline" href={'https://wa.me/'+(shop.phone||'').replace(/[^0-9]/g,'')+'?text='+encodeURIComponent('Olá! Preciso de ajuda com meu pedido.')} target="_blank" rel="noreferrer"><MessageCircle size={16}/> Chamar no WhatsApp</a><button type="button" className="btn outline" onClick={()=>{setCustomerPortalOpen(false);setCustomerLoginOpen(true)}}>Editar meus dados</button></div><section className="customer-portal-section"><h3><MapPin size={17}/> Meus endereços</h3>{customerAddresses.map(a=><div className="customer-address-row" key={a.id}><b>{a.label}</b><span>{a.address}</span><button type="button" className="customer-use-address" onClick={()=>{setAddress(a.address);setSavedDeliveryAddress(true);setDelivery('delivery');setCustomerPortalOpen(false);setCheckout(true)}}>Usar este endereço</button></div>)}<form className="customer-address-form" onSubmit={saveCustomerAddress}><input aria-label="Nome do endereço" value={addressLabel} onChange={e=>setAddressLabel(e.target.value)} placeholder="Casa, trabalho..."/><input aria-label="Endereço" required value={addressDraft} onChange={e=>setAddressDraft(e.target.value)} placeholder="Rua, número, bairro e cidade"/><button className="btn primary" disabled={portalBusy}>Salvar endereço</button></form></section><section className="customer-portal-section"><h3><ShoppingBag size={17}/> Meus pedidos</h3>{customerOrders.length===0?<p className="muted">Seus pedidos aparecerão aqui depois da primeira compra.</p>:customerOrders.map(o=><article className="customer-order-card" key={o.id}><div className="customer-order-head"><b>Pedido #{o.id.slice(0,8).toUpperCase()}</b><span className={'customer-order-status status-'+o.status}>{({new:'Recebido',preparing:'Em preparo',ready:'Pronto',completed:'Concluído',cancelled:'Cancelado'} as any)[o.status]||o.status}</span></div><small>{new Date(o.created_at).toLocaleString('pt-BR')} · {serviceLabel(o.delivery_type)}</small>{o.items?.map((it,i)=><div className="customer-order-item" key={i}><span>{it.quantity}x {it.name}</span><b>{money(Number(it.total))}</b></div>)}{o.address&&<small>Endereço: {o.address}</small>}{o.notes&&<small>Observações: {o.notes}</small>}<strong>{money(Number(o.total))}</strong></article>)}</section><button type="button" className="customer-logout" onClick={()=>{if(shop){localStorage.removeItem('menukopcode_customer_'+shop.id);localStorage.removeItem('menukopcode_customer_name_'+shop.id);localStorage.removeItem('menukopcode_customer_phone_'+shop.id)}setCustomerToken('');setCustomerProfile(null);setCustomerPortalOpen(false);setCustomerOrders([]);setCustomerAddresses([])}}>Sair deste dispositivo</button>{portalError&&<div className="error">{portalError}</div>}</section></div>}</div>}

type AdminRestaurant = Pick<Restaurant,"opening_hours"|"delivery_minutes"|"pickup_minutes"|"dine_in_minutes"> & {id:string;name:string;slug:string;phone:string;plan:'basic'|'pro'|'complete';is_open:boolean;created_at:string;owner_email:string|null;orders_count:number;revenue_total:number;menu_until:string|null;menu_legacy:boolean;platform_suspended:boolean;manual_status:string;business_type:string;city:string|null;state:string|null;description:string|null;delivery_fee:number;accent_color:string;order_channel:string}
type AdminOrder = {id:string;customer_name:string;customer_phone:string;total:number;status:string;created_at:string;delivery_type:string;restaurant_name:string}
type AdminStats = {restaurants_total:number;restaurants_open:number;restaurants_closed:number;orders_total:number;orders_today:number;revenue_total:number;revenue_today:number;plan_basic:number;plan_pro:number;plan_complete:number}
type MasterAudit={restaurant_name:string;action:string;details:{plan_before?:string;plan_after?:string;valid_until?:string;days?:string};created_at:string}
type MasterMetrics={active:number;expired:number;suspended:number;expiring:number;paid_total:number;paid_month:number;pending:number;audit:MasterAudit[]}
const masterPlanLabel=(p:string)=>(({basic:'Inicial',pro:'Premium',complete:'Gestão Completa'} as Record<string,string>)[p]||p)
const masterDate=(value:string|null)=>value?new Date(value).toLocaleString('pt-BR',{timeZone:'America/Sao_Paulo',dateStyle:'short',timeStyle:'short'}):'Sem validade'
function masterStatus(r:AdminRestaurant){if(r.platform_suspended)return 'suspended';if(r.menu_legacy)return 'legacy';const t=Date.parse(r.menu_until||'');return !Number.isFinite(t)||t<=Date.now()?'expired':t<=Date.now()+7*86400000?'expiring':'active'}
const masterStatusLabel=(v:string)=>(({suspended:'Bloqueado',legacy:'Isento',expired:'Vencido',expiring:'Vence em até 7 dias',active:'Ativo'} as Record<string,string>)[v]||v)
function AdminHours({shop,busy,error,close,save}:{shop:AdminRestaurant;busy:boolean;error:string;close:()=>void;save:(details:Record<string,unknown>)=>Promise<void>}){
 const [mode,setMode]=useState(shop.is_open?shop.manual_status||'auto':'closed')
 const [week,setWeek]=useState<Record<string,Record<string,Shift>>>(()=>Object.fromEntries(dayLabels.map(([key])=>[key,normalizeDay(shop.opening_hours?.[key])])))
 const [warning,setWarning]=useState('')
 function submit(e:FormEvent<HTMLFormElement>){
  e.preventDefault()
  if(busy)return
  const data=new FormData(e.currentTarget)
  const hours:Record<string,Record<string,Shift>>={}
  for(const [key,label] of dayLabels){
   hours[key]={}
   for(const shift of shiftKeys){
    const h=week[key][shift]
    if(h.enabled&&(!Number.isFinite(minutes(h.open))||!Number.isFinite(minutes(h.close))||h.open===h.close)){
     setWarning(label+' · '+shiftLabels[shift]+': informe horários válidos e diferentes.');return
    }
    const base=emptyShifts()[shift]
    hours[key][shift]={enabled:!!h.enabled,open:Number.isFinite(minutes(h.open))?h.open:base.open,close:Number.isFinite(minutes(h.close))?h.close:base.close}
   }
  }
  if(mode==='auto'&&!Object.values(hours).some(d=>Object.values(d).some(h=>h.enabled))&&!window.confirm('Sem turnos ativos, o cardápio ficará fechado todos os dias. Salvar assim?'))return
  const {opening_hours,manual_status,is_open,delivery_minutes,pickup_minutes,dine_in_minutes}=shop
  setWarning('')
  void save({previous:{opening_hours:opening_hours??null,manual_status,is_open,delivery_minutes,pickup_minutes,dine_in_minutes},
   opening_hours:hours,manual_status:mode,...Object.fromEntries(Object.values(etaFields).map(({field})=>[field,Number(data.get(field))]))})
 }
 return <div className="admin-modal-backdrop">
 <form className="admin-edit-modal" role="dialog" aria-modal="true" aria-label={'Horários de '+shop.name} onSubmit={submit} style={{width:'min(100%,620px)',display:'block'}} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close()}}>
 <div className="admin-modal-head"><div><span>HORÁRIOS DE ATENDIMENTO</span><h2>{shop.name}</h2></div><button type="button" disabled={busy} onClick={close} aria-label="Fechar"><X/></button></div>
 <fieldset disabled={busy} style={{padding:0,border:0,margin:0,minWidth:0}}>
 <label>Modo de funcionamento<select autoFocus value={mode} onChange={e=>setMode(e.target.value)}><option value="auto">Seguir horários</option><option value="open">Forçar aberto</option><option value="closed">Forçar fechado</option></select></label>
 <p style={{fontSize:13,margin:'10px 0'}}>{mode==='auto'?'O cardápio segue os turnos ativos no horário de Brasília.':mode==='open'?'A loja aceita pedidos fora dos turnos. Para usar a agenda, escolha “Seguir horários”.':'Os pedidos ficam pausados até você mudar o modo.'}</p>
 <b>Tempos estimados em minutos</b>
 <div style={{display:'grid',gridTemplateColumns:'repeat(auto-fit,minmax(125px,1fr))',gap:10,marginBottom:16}}>
 {Object.values(etaFields).map(({field,label,minutes})=><label key={field}>{label}<input inputMode="numeric" name={field} type="number" required min={1} max={1440} defaultValue={shop[field]??minutes}/></label>)}</div>
 <b>Horários da semana</b><p style={{fontSize:12,margin:'6px 0 12px'}}>Abra um dia para editar os turnos. Se o fechamento for antes da abertura, o turno termina no dia seguinte.</p>
 {dayLabels.map(([key,label])=><details key={key} style={{borderTop:'1px solid #dce2e9',padding:'12px 0'}}>
 <summary style={{cursor:'pointer',fontSize:14,fontWeight:700}}>{label}<small style={{display:'block',marginTop:4,color:'#506176'}}>{shiftKeys.filter(k=>week[key][k].enabled).map(k=>week[key][k].open+' – '+week[key][k].close).join(' · ')||'Fechado'}</small></summary>
 {shiftKeys.map(k=>{
  const h=week[key][k]
  const update=(patch:Partial<Shift>)=>setWeek(w=>({...w,[key]:{...w[key],[k]:{...w[key][k],...patch}}}))
  return <div key={k} style={{marginTop:12,background:'#f5f7fa',borderRadius:12,padding:10}}>
   <label className="admin-check"><input type="checkbox" checked={h.enabled} onChange={e=>update({enabled:e.target.checked})}/>{shiftLabels[k]}</label>
   {h.enabled&&<div style={{display:'grid',gridTemplateColumns:'repeat(2,minmax(0,1fr))',gap:8}}>
    <label>Abre<input style={{minWidth:0}} type="time" value={h.open} onChange={e=>update({open:e.target.value})}/></label>
    <label>Fecha<input style={{minWidth:0}} type="time" value={h.close} onChange={e=>update({close:e.target.value})}/></label>
   </div>}</div>
 })}
 </details>)}
 </fieldset>
 <div style={{position:'sticky',bottom:0,background:'white',padding:'8px 0'}}>
 {(warning||error)&&<p role="alert" style={{color:'#a12222',fontSize:13}}>{warning||error}</p>}
 <div className="admin-modal-actions" style={{marginTop:6}}><button type="button" disabled={busy} onClick={close}>Cancelar</button><button className="btn primary" disabled={busy}>{busy?'Salvando…':'Salvar horários'}</button></div></div>
 </form></div>
}
function OwnerPassword({shop,close}:{shop:AdminRestaurant;close:(ok:boolean)=>void}){
 const [busy,setBusy]=useState(false)
 const [error,setError]=useState('')
 async function changePassword(event:FormEvent<HTMLFormElement>){
  event.preventDefault()
  if(!supabase||busy)return
  const form=event.currentTarget
  const fields=new FormData(form)
  const password=String(fields.get('new_password')||'')
  if(password.trim().length<10||new TextEncoder().encode(password).length>72){setError('Use ao menos 10 caracteres e no máximo 72 bytes.');return}
  if(password!==fields.get('repeat_password')){setError('As duas senhas precisam ser iguais.');return}
  setError('');setBusy(true)
  try{
   const result=await supabase.functions.invoke('menu-owner-password',{body:{restaurant:shop.id,email:shop.owner_email,password}})
   if(result.error||result.data?.code!=='updated'){
    const status=result.error?.context?.status
    setError(status===400?'A senha foi recusada. Tente outra senha forte.':status===401||status===403?'Confira seu acesso de Super Admin e atualize a página.':'Não foi possível confirmar a troca. Confira a conexão e tente novamente.')
    return
   }
   form.reset();close(true)
  }catch{setError('Não foi possível confirmar a alteração.')}finally{setBusy(false)}
 }
 return <div className="admin-modal-backdrop"><form role="dialog" aria-modal="true" aria-label="Alterar senha da loja" className="admin-edit-modal" onSubmit={changePassword} onKeyDown={e=>{if(e.key==='Escape'&&!busy)close(false)}}>
 <div className="admin-modal-head"><div><span>ALTERAR SENHA DA LOJA</span><h2>{shop.name}</h2></div><button type="button" disabled={busy} onClick={()=>close(false)} aria-label="Fechar"><X/></button></div>
 <p style={{fontSize:14,overflowWrap:'anywhere'}}>Você vai substituir a senha de acesso de <b>{shop.owner_email}</b>. A senha antiga deixará de funcionar.</p>
 <input type="hidden" autoComplete="username" value={shop.owner_email||''}/>
 <label>Nova senha da loja<input required autoFocus type="password" autoComplete="new-password" name="new_password" placeholder="Pelo menos 10 caracteres" minLength={10} maxLength={72} disabled={busy}/></label>
 <label>Repita a nova senha<input required type="password" name="repeat_password" autoComplete="new-password" minLength={10} maxLength={72} disabled={busy}/></label>
 {error&&<p role="alert" className="error">{error}</p>}
 <div className="admin-modal-actions"><button type="button" disabled={busy} onClick={()=>close(false)}>Cancelar</button><button type="submit" disabled={busy} className="btn primary">{busy?'Salvando…':'Salvar nova senha'}</button></div>
 </form></div>
}
function AdminPanel(){
 const [passwordShop,setPasswordShop]=useState<AdminRestaurant|null>(null)
 const requestedShop=useRef(new URLSearchParams(window.location.search).get('alterar-senha'))
 function closePassword(ok:boolean){
  setPasswordShop(null)
  if(ok)setMessage('Senha da loja atualizada com sucesso.')
  if(new URLSearchParams(window.location.search).has('alterar-senha'))window.history.replaceState(null,'',window.location.pathname+'#restaurantes')
 }
 const [hoursShop,setHoursShop]=useState<AdminRestaurant|null>(null)
 const [checking,setChecking]=useState(true),[allowed,setAllowed]=useState(false),[userEmail,setUserEmail]=useState('');
 const [email,setEmail]=useState(''),[password,setPassword]=useState(''),[loginBusy,setLoginBusy]=useState(false);
 const [stats,setStats]=useState<AdminStats|null>(null),[metrics,setMetrics]=useState<MasterMetrics|null>(null),[restaurants,setRestaurants]=useState<AdminRestaurant[]>([]),[recent,setRecent]=useState<AdminOrder[]>([]);
 const [search,setSearch]=useState(''),[filter,setFilter]=useState('all'),[planFilter,setPlanFilter]=useState('all'),[message,setMessage]=useState(''),[loading,setLoading]=useState(false),[saving,setSaving]=useState('');
 const [editing,setEditing]=useState<AdminRestaurant|null>(null),[draft,setDraft]=useState({name:'',phone:'',plan:'basic',business_type:'other',city:'',state:'',description:'',delivery_fee:'0',accent_color:'#d97736',order_channel:'legacy'});
 const [renewing,setRenewing]=useState<AdminRestaurant|null>(null),[days,setDays]=useState(30),[renewPlan,setRenewPlan]=useState('basic');
 async function loadData(term=search){
  if(!supabase)return;
  setLoading(true);
  try{
   const [s,r,o,m]=await Promise.all([supabase.rpc('admin_dashboard_stats'),supabase.rpc('admin_list_restaurants',{p_search:term}),supabase.rpc('admin_recent_orders',{p_limit:30}),supabase.rpc('admin_master_metrics')]);
   if(s.error||r.error||o.error||m.error)throw (s.error||r.error||o.error||m.error);
   if(requestedShop.current){
    const target=(r.data as AdminRestaurant[]).find(item=>item.slug===requestedShop.current&&item.slug==='mercadinho-do-centro-338t')
    requestedShop.current=null
    if(target)setPasswordShop(target)
    else setMessage('Loja não encontrada para a troca de senha.')
   }
   setStats(s.data as AdminStats);setRestaurants((r.data||[]) as AdminRestaurant[]);setRecent((o.data||[]) as AdminOrder[]);setMetrics(m.data as MasterMetrics);
  }catch(e:any){setMessage(e?.message||'Falha ao carregar dados administrativos.')}finally{setLoading(false)}
 }
 useEffect(()=>{
  let active=true;
  async function verify(){
   try{
    if(!supabase)return;
    const {data}=await supabase.auth.getSession();if(!active)return;
    setUserEmail(data.session?.user.email||'');if(!data.session)return;
    const {data:isAdmin,error}=await supabase.rpc('is_platform_admin');if(!active)return;
    if(error)throw error;setAllowed(!!isAdmin);if(isAdmin)await loadData('');
   }catch(e:any){if(active)setMessage(e?.message||'Falha ao verificar acesso.')}finally{if(active)setChecking(false)}
  }
  void verify();return()=>{active=false}
 },[]);
 async function login(e:FormEvent){e.preventDefault();if(!supabase||loginBusy)return;setLoginBusy(true);setMessage('');
  try{const {data,error}=await supabase.auth.signInWithPassword({email:email.trim(),password});if(error)throw error;const {data:ok,error:roleError}=await supabase.rpc('is_platform_admin');if(roleError||!ok){await supabase.auth.signOut();throw Error('Esta conta não tem acesso administrativo.')}setUserEmail(data.user.email||'');setPassword('');setAllowed(true);await loadData('')}catch{setMessage('Acesso não autorizado. Confira as credenciais e a permissão de administrador.')}finally{setLoginBusy(false)}
 }
 async function logout(){await supabase?.auth.signOut();setAllowed(false);setUserEmail('');setStats(null);setMetrics(null);setRestaurants([]);setRecent([]);setEditing(null);setHoursShop(null);setPasswordShop(null);setRenewing(null);setMessage('')}
 function startEdit(r:AdminRestaurant){setEditing(r);setDraft({name:r.name,phone:r.phone||'',plan:r.plan,business_type:r.business_type||'other',city:r.city||'',state:r.state||'',description:r.description||'',delivery_fee:String(r.delivery_fee||0),accent_color:r.accent_color||'#d97736',order_channel:r.order_channel||'legacy'})}
 async function change(r:AdminRestaurant,action:string,details:Record<string,unknown>={}){
  if(!supabase||saving)return false;setSaving(r.id);setMessage('');
  try{const {error}=await supabase.rpc('admin_master_change',{p_restaurant_id:r.id,p_action:action,p_details:details});if(error)throw error;setMessage('Alteração salva com sucesso.');await loadData();return true}catch(e:any){setMessage(e?.message||'Não foi possível salvar.');return false}finally{setSaving('')}
 }
 async function saveRestaurant(e:FormEvent){e.preventDefault();if(!editing)return;const fee=Number(draft.delivery_fee);if(!Number.isFinite(fee)||fee<0||fee>9999.99){setMessage('Taxa de entrega inválida.');return}if(await change(editing,'configure',{...draft,delivery_fee:fee}))setEditing(null)}
 async function renew(e:FormEvent){e.preventDefault();if(!renewing||!Number.isInteger(days)||days<1||days>366)return;if(await change(renewing,'renew',{days,plan:renewPlan}))setRenewing(null)}
 const shown=restaurants.filter(r=>(filter==='all'||masterStatus(r)===filter)&&(planFilter==='all'||r.plan===planFilter));
 if(checking)return <div className="admin-loading"><div className="loading-orb"/><p>Verificando acesso administrativo...</p></div>;
 if(!supabase)return <SetupNotice/>;
 if(!allowed)return <div className="admin-access"><div className="admin-brand"><ShieldCheck size={25}/><b>MENU.KOPCODE <span>SUPER ADMIN</span></b></div><div className="admin-access-card"><ShieldCheck size={38}/><h1>Acesso exclusivo</h1><p>Entre com a conta administrativa autorizada.</p>{userEmail&&<p>Conta atual: {userEmail} <button className="btn outline small" onClick={()=>void logout()}>Sair</button></p>}<form className="master-login" onSubmit={login}><label>E-mail<input required type="email" autoComplete="username" value={email} onChange={e=>setEmail(e.target.value)}/></label><label>Senha<input required type="password" autoComplete="current-password" value={password} onChange={e=>setPassword(e.target.value)}/></label>{message&&<p role="alert" className="master-error">{message}</p>}<button className="btn primary full" disabled={loginBusy}>{loginBusy?'Verificando...':'Entrar no Super Admin'} <ArrowRight size={16}/></button></form><Link to="/" className="admin-back">Voltar ao site</Link></div></div>;
 return <div className="admin-shell">
  <aside className="admin-sidebar"><Link to="/" className="admin-brand"><span className="admin-brand-icon"><ShieldCheck/></span><span>MENU.KOPCODE<small>SUPER ADMIN</small></span></Link><div className="admin-side-caption">PLATAFORMA</div><a className="admin-side-active" href="#resumo"><LayoutDashboard size={17}/> Visão geral</a><a href="#restaurantes"><Store size={17}/> Estabelecimentos</a><a href="#financeiro"><TrendingUp size={17}/> Assinaturas e pagamentos</a><a href="#pedidos"><ShoppingBag size={17}/> Pedidos recentes</a><a href="#auditoria"><ShieldCheck size={17}/> Auditoria</a><div className="admin-side-bottom"><span>{userEmail}</span><button onClick={()=>void logout()}><LogOut size={16}/> Sair</button></div></aside>
  <main className="admin-main">
   <header className="admin-header"><div><span>CONTROLE DA PLATAFORMA</span><h1>Super Admin</h1><p>Controle de estabelecimentos, assinaturas e atividade do Menu Kopcode.</p></div><button className="admin-refresh" onClick={()=>void loadData()} disabled={loading}><RefreshCw size={16}/> {loading?'Atualizando...':'Atualizar dados'}</button></header>
   {message&&<div className="admin-message" role="status">{message}<button type="button" className="icon-btn" aria-label="Dispensar aviso" onClick={()=>setMessage('')}><X size={15}/></button></div>}
   <section id="resumo" className="admin-stats">
    <article><span><Store size={18}/></span><small>Estabelecimentos</small><b>{stats?.restaurants_total??'—'}</b><em>{metrics?.active??0} com acesso ativo</em></article>
    <article><span><CalendarClock size={18}/></span><small>Vencendo em 7 dias</small><b>{metrics?.expiring??'—'}</b><em>Renove antes do vencimento</em></article>
    <article><span><Power size={18}/></span><small>Vencidos / bloqueados</small><b>{metrics?.expired??0} / {metrics?.suspended??0}</b><em>Controle de acesso</em></article>
    <article><span><ShoppingBag size={18}/></span><small>Pedidos registrados</small><b>{stats?.orders_total??'—'}</b><em>{stats?.orders_today??0} hoje</em></article>
    <article><span><TrendingUp size={18}/></span><small>Vendas dos restaurantes</small><b>{money(Number(stats?.revenue_total||0))}</b><em>Pedidos não cancelados, não é receita Kopcode</em></article>
    <article><span><Users size={18}/></span><small>Distribuição de planos</small><b>{stats?.plan_basic??0} / {stats?.plan_pro??0} / {stats?.plan_complete??0}</b><em>Inicial / Premium / Gestão Completa</em></article>
   </section>
   <HelpDesk/><section id="restaurantes" className="admin-section">
    <div className="admin-section-head"><div><span>BASE DE CLIENTES</span><h2>Estabelecimentos</h2><p>Gerencie configurações, planos, renovações e bloqueios.</p></div><div className="admin-search"><Search size={17}/><input value={search} onChange={e=>setSearch(e.target.value)} onKeyDown={e=>{if(e.key==='Enter')void loadData(search)}} placeholder="Nome, e-mail ou telefone"/><button onClick={()=>void loadData(search)}>Buscar</button></div></div>
    <div className="master-filters"><label>Assinatura<select value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">Todas</option>{['active','expiring','expired','suspended','legacy'].map(v=><option key={v} value={v}>{masterStatusLabel(v)}</option>)}</select></label><label>Plano<select value={planFilter} onChange={e=>setPlanFilter(e.target.value)}><option value="all">Todos</option>{['basic','pro','complete'].map(v=><option key={v} value={v}>{masterPlanLabel(v)}</option>)}</select></label><small>{shown.length} estabelecimento(s)</small></div>
    <div className="master-shop-grid">{shown.map(r=><article className="master-shop" key={r.id}><div className="master-shop-head"><div><h3>{r.name}</h3><small>{r.city||'Cidade não informada'} {r.state||''} · {businessTheme(r.business_type).label}</small></div><span className={'master-status '+masterStatus(r)}>{masterStatusLabel(masterStatus(r))}</span></div><p>{r.owner_email||'Sem e-mail'}<br/>{r.phone||'Sem telefone'}</p><div className="master-shop-data"><div><small>Plano</small><b>{masterPlanLabel(r.plan)}</b></div><div><small>Validade</small><b>{r.menu_legacy?'Isento':masterDate(r.menu_until)}</b></div><div><small>Pedidos</small><b>{r.orders_count}</b></div><div><small>Vendas registradas</small><b>{money(Number(r.revenue_total||0))}</b></div></div><div className="master-actions"><button disabled={!!saving} onClick={()=>startEdit(r)}>Configurar</button>{r.slug==='mercadinho-do-centro-338t'&&<button disabled={!!saving} onClick={()=>setPasswordShop(r)}>Alterar senha</button>}<button disabled={!!saving} onClick={()=>{setMessage('');setHoursShop(r)}}><CalendarClock size={15}/> Horários</button><button className="master-renew" disabled={!!saving} onClick={()=>{setRenewing(r);setRenewPlan(r.plan);setDays(30)}}>Renovar plano</button><a href={'/m/'+encodeURIComponent(r.slug)} target="_blank" rel="noreferrer">Ver cardápio ↗</a>{r.platform_suspended?<button disabled={!!saving} onClick={()=>{if(confirm('Desbloquear '+r.name+'? Se o plano estiver vencido será necessário renovar.'))void change(r,'restore')}}>Desbloquear</button>:<button disabled={!!saving} onClick={()=>{if(confirm('Bloquear pedidos de '+r.name+'? A validade será preservada.'))void change(r,'suspend')}}>Bloquear</button>}<button className="master-danger" disabled={!!saving} onClick={()=>{if(confirm('Cancelar o plano de '+r.name+' e bloquear novos pedidos agora? Os dados serão preservados.'))void change(r,'cancel')}}>Cancelar plano</button></div></article>)}{!shown.length&&<p className="admin-empty">Nenhum estabelecimento encontrado.</p>}</div>
   </section>
   <section id="financeiro" className="admin-section"><div className="admin-section-head"><div><span>FINANCEIRO KOPCODE</span><h2>Assinaturas e pagamentos</h2><p>Valores confirmados na tabela de pagamentos. Renovações manuais não registram pagamento.</p></div></div><div className="admin-stats"><article><small>Recebido no mês</small><b>{money(Number(metrics?.paid_month||0)/100)}</b></article><article><small>Recebido acumulado</small><b>{money(Number(metrics?.paid_total||0)/100)}</b></article><article><small>Cobranças sem confirmação</small><b>{metrics?.pending??0}</b></article></div></section>
   <section id="pedidos" className="admin-section"><div className="admin-section-head"><div><span>ATIVIDADE RECENTE</span><h2>Últimos pedidos</h2><p>Pedidos recebidos em todos os restaurantes da plataforma.</p></div></div><div className="admin-orders">{recent.map(o=><div className="admin-order" key={o.id}><div className="admin-order-icon"><ShoppingBag size={17}/></div><div className="admin-order-info"><b>{o.customer_name}</b><small>{o.restaurant_name}</small></div><strong>{money(Number(o.total))}</strong><span className={'admin-order-status status-'+o.status}>{({new:'Novo',preparing:'Preparando',ready:'Pronto',completed:'Concluído',cancelled:'Cancelado'} as Record<string,string>)[o.status]||o.status}</span><small>{masterDate(o.created_at)}</small></div>)}{!recent.length&&<p className="admin-empty">Nenhum pedido registrado ainda.</p>}</div></section>
   <section id="auditoria" className="admin-section"><div className="admin-section-head"><div><span>SEGURANÇA</span><h2>Histórico administrativo</h2><p>Últimas 50 alterações realizadas pelo Super Admin.</p></div></div><div className="admin-orders">{(metrics?.audit||[]).map((a,i)=><div className="admin-order" key={i}><div className="admin-order-info"><b>{a.restaurant_name}</b><small>{({configure:'Configuração',renew:'Renovação',cancel:'Cancelamento',suspend:'Bloqueio',restore:'Desbloqueio'} as Record<string,string>)[a.action]||a.action}{a.details.days?' · '+a.details.days+' dias':''}</small></div><small>{masterDate(a.created_at)}</small></div>)}{!metrics?.audit.length&&<p className="admin-empty">Nenhuma alteração registrada.</p>}</div></section>
   <footer className="admin-footer">MENU.KOPCODE · Administração segura da plataforma</footer>
  </main>
  {passwordShop&&<OwnerPassword shop={passwordShop} close={closePassword}/>}
  {hoursShop&&<AdminHours key={hoursShop.id} shop={hoursShop} busy={!!saving} error={message} close={()=>{setMessage('');setHoursShop(null)}} save={async details=>{if(await change(hoursShop,'hours',details))setHoursShop(null)}}/>}
  {editing&&<div className="admin-modal-backdrop"><form className="admin-edit-modal" onSubmit={saveRestaurant}><div className="admin-modal-head"><div><span>CONFIGURAÇÃO</span><h2>{editing.name}</h2></div><button type="button" onClick={()=>setEditing(null)} aria-label="Fechar"><X/></button></div><label>Nome<input value={draft.name} onChange={e=>setDraft({...draft,name:e.target.value})} required minLength={2} maxLength={160}/></label><label>WhatsApp<input value={draft.phone} onChange={e=>setDraft({...draft,phone:e.target.value})}/></label><label>Plano<select value={draft.plan} onChange={e=>setDraft({...draft,plan:e.target.value})}>{['basic','pro','complete'].map(v=><option key={v} value={v}>{masterPlanLabel(v)}</option>)}</select></label><label>Segmento<BusinessSelect value={draft.business_type} onChange={v=>setDraft({...draft,business_type:v})}/></label><label>Cidade<input value={draft.city} onChange={e=>setDraft({...draft,city:e.target.value})}/></label><label>UF<input maxLength={2} value={draft.state} onChange={e=>setDraft({...draft,state:e.target.value.toUpperCase()})}/></label><label>Descrição<textarea value={draft.description} onChange={e=>setDraft({...draft,description:e.target.value})}/></label><label>Taxa de entrega (R$)<input type="number" min="0" max="9999.99" step=".01" value={draft.delivery_fee} onChange={e=>setDraft({...draft,delivery_fee:e.target.value})}/></label><label>Cor<input type="color" value={draft.accent_color} onChange={e=>setDraft({...draft,accent_color:e.target.value})}/></label><div className="admin-modal-actions"><button type="button" onClick={()=>setEditing(null)}>Cancelar</button><button className="btn primary" disabled={!!saving}>{saving?'Salvando...':'Salvar alterações'}</button></div></form></div>}
  {renewing&&<div className="admin-modal-backdrop"><form className="admin-edit-modal" onSubmit={renew}><div className="admin-modal-head"><div><span>RENOVAÇÃO MANUAL</span><h2>{renewing.name}</h2></div><button type="button" onClick={()=>setRenewing(null)} aria-label="Fechar"><X/></button></div><label>Plano<select value={renewPlan} onChange={e=>setRenewPlan(e.target.value)}>{['basic','pro','complete'].map(v=><option key={v} value={v}>{masterPlanLabel(v)}</option>)}</select></label><label>Quantidade de dias<input type="number" min="1" max="366" step="1" required value={days} onChange={e=>setDays(Number(e.target.value))}/></label><div className="master-actions">{[7,14,30,90,365].map(v=><button type="button" key={v} onClick={()=>setDays(v)}>{v} dias</button>)}</div><p>A validade será ampliada a partir do vencimento atual ou de hoje, se vencido. A renovação desbloqueia o estabelecimento, mas não registra pagamento.</p><div className="admin-modal-actions"><button type="button" onClick={()=>setRenewing(null)}>Cancelar</button><button className="btn primary" disabled={!!saving}>{saving?'Renovando...':'Confirmar renovação'}</button></div></form></div>}
 </div>
}
export default function App(){const {pathname:path}=useLocation();useEffect(()=>{if(!['/painel','/entrar'].includes(path))return;const manifest=document.createElement('link');manifest.rel='manifest';manifest.href='/menu-panel.webmanifest';document.head.append(manifest);const apple=document.createElement('link');apple.rel='apple-touch-icon';apple.href='/menu-icon-192.png';document.head.append(apple);return()=>{manifest.remove();apple.remove()}},[path]);if(path.startsWith('/m/'))return <PublicMenu/>;return <><RoutesFallback/></>}
function RoutesFallback(){const location=useLocation();const path=location.pathname;if(path==='/recuperar-senha'||path==='/nova-senha')return <PasswordRecovery key={path} reset={path==='/nova-senha'}/>;if(path==='/cadastro')return <Auth mode="signup"/>;if(path==='/entrar')return <Auth mode="login"/>;if(path==='/painel')return <Dashboard/>;if(path==='/admin'||path==='/super-admin')return <AdminPanel/>;return <Landing/>}
