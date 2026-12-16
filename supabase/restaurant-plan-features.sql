-- Applied once to Menu Kopcode.
begin;
alter table public.restaurants add column menu_style jsonb not null default '{}' check (jsonb_typeof(menu_style)='object' and octet_length(menu_style::text)<=1400);
CREATE OR REPLACE FUNCTION public.menu_guard()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   new.menu_style:='{}'; new.platform_suspended:=false; new.plan:='complete'; new.menu_legacy:=false; new.menu_until:=now()+interval '14 days';
  elsif (new.plan,new.menu_until,new.menu_legacy,new.owner_id,new.platform_suspended) is distinct from
        (old.plan,old.menu_until,old.menu_legacy,old.owner_id,old.platform_suspended) then
   raise exception 'Use o painel de planos';
  end if;
  if tg_op='UPDATE' and new.menu_style is distinct from old.menu_style and (new.plan<>'complete' or new.platform_suspended or not(new.menu_legacy or new.menu_until>now())) then raise exception 'Personalização exclusiva da Gestão Completa';end if;
 end if;

 return new;
end $function$
;
CREATE OR REPLACE FUNCTION public.customer_portal_register(p_restaurant_id uuid, p_customer_name text, p_customer_phone text, p_device_token text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'extensions'
AS $function$
declare
  v_customer public.restaurant_customers%rowtype;
  v_hash text;
begin
  if length(trim(coalesce(p_customer_name,''))) < 2 then
    raise exception 'Informe seu nome completo.';
  end if;
  if length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) < 10 then
    raise exception 'Informe um celular válido com DDD.';
  end if;
  if length(coalesce(p_device_token,'')) < 30 then
    raise exception 'Não foi possível identificar este dispositivo. Atualize a página.';
  end if;
  if not exists (
    select 1 from public.restaurants
    where id=p_restaurant_id and plan in ('basic','pro','complete')
  ) then
    raise exception 'Estabelecimento indisponível.';
  end if;

  v_hash := encode(digest(convert_to(p_device_token,'UTF8'),'sha256'),'hex');
  insert into public.restaurant_customers
    (restaurant_id,customer_name,customer_phone,device_token_hash)
  values
    (p_restaurant_id,trim(p_customer_name),trim(p_customer_phone),v_hash)
  on conflict (restaurant_id,device_token_hash)
  do update set
    customer_name=excluded.customer_name,
    customer_phone=excluded.customer_phone,
    updated_at=now()
  returning * into v_customer;

  return jsonb_build_object(
    'id',v_customer.id,
    'name',v_customer.customer_name,
    'phone',v_customer.customer_phone
  );
end;
$function$
;
CREATE OR REPLACE FUNCTION public.menu_ai_claim(p_restaurant_id uuid, p_message_id text)
 RETURNS boolean
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
 if p_message_id is null or length(p_message_id) not between 1 and 200 then return false;end if;
 perform pg_advisory_xact_lock(hashtextextended('menu-ai:'||p_restaurant_id::text,0));
 if not exists(select 1 from public.menu_ai_connections c join public.restaurants r on r.id=c.restaurant_id where r.id=p_restaurant_id and c.enabled and r.plan in ('pro','complete') and not r.platform_suspended and (r.menu_legacy or r.menu_until>now())) then return false;end if;
 delete from public.menu_ai_event_claims where restaurant_id=p_restaurant_id and received_at<now()-interval '7 days';
 if (select count(*) from public.menu_ai_event_claims where restaurant_id=p_restaurant_id and received_at >= date_trunc('day',now() at time zone 'America/Sao_Paulo') at time zone 'America/Sao_Paulo')>=150 then return false;end if;
 insert into public.menu_ai_event_claims(restaurant_id,message_id) values(p_restaurant_id,p_message_id) on conflict do nothing;
 return found;
end $function$
;
CREATE OR REPLACE FUNCTION public.menu_monthly_history(p_restaurant_id uuid)
 RETURNS TABLE(month text, orders_count bigint, completed_count bigint, cancelled_count bigint, registered_total numeric, completed_total numeric, cancelled_total numeric)
 LANGUAGE sql
 STABLE
 SET search_path TO ''
AS $function$
 select to_char(date_trunc('month',o.created_at at time zone 'America/Sao_Paulo'),'YYYY-MM'),count(*),count(*) filter(where o.status='completed'),count(*) filter(where o.status='cancelled'),coalesce(sum(o.total) filter(where o.status<>'cancelled'),0),coalesce(sum(o.total) filter(where o.status='completed'),0),coalesce(sum(o.total) filter(where o.status='cancelled'),0)
 from public.orders o join public.restaurants r on r.id=o.restaurant_id
 where r.id=p_restaurant_id and r.owner_id=(select auth.uid()) and r.plan in ('basic','pro','complete')
 group by 1 order by 1 desc
$function$
;
CREATE OR REPLACE FUNCTION public.menu_public_shop(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
 'menu_style',case when r.plan='complete' then r.menu_style else '{}'::jsonb end,'id',r.id,'name',r.name,'slug',r.slug,'phone',r.phone,'description',r.description,'logo_url',r.logo_url,'cover_url',r.cover_url,
 'address',r.address,'street',r.street,'number',r.number,'complement',r.complement,'neighborhood',r.neighborhood,'city',r.city,'state',r.state,'postal_code',r.postal_code,'maps_url',r.maps_url,
 'plan',r.plan,'menu_alerts',r.menu_alerts,'business_type',r.business_type,'accent_color',r.accent_color,'delivery_fee',r.delivery_fee,'service_modes',r.service_modes,'order_channel',r.order_channel,
 'is_open',r.is_open and not r.platform_suspended and (r.menu_legacy or r.menu_until>now()),
 'manual_status',case when r.platform_suspended or (not r.menu_legacy and r.menu_until<=now()) then 'closed' else r.manual_status end,'opening_hours',r.opening_hours
 ) from public.restaurants r where r.slug=p_slug or exists(select 1 from public.menu_slug_aliases a where a.slug=p_slug and a.restaurant_id=r.id)
 limit 1
$function$
;
CREATE OR REPLACE FUNCTION public.menu_rewards_public(p_restaurant_id uuid, p_device_token text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
select jsonb_build_object('enabled',true,'balance',greatest(0,coalesce((select sum(case when o.status='completed' then o.menu_points_earned else 0 end)-sum(case when o.status<>'cancelled' then o.menu_points_spent else 0 end) from public.orders o join public.restaurant_customers c on c.id=o.customer_id and c.restaurant_id=o.restaurant_id where o.restaurant_id=r.id and length(coalesce(p_device_token,''))>=30 and c.device_token_hash=encode(extensions.digest(convert_to(p_device_token,'UTF8'),'sha256'),'hex')),0)),
'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',p.id,'name',p.name,'points',i.points) order by i.points) from public.menu_rewards_items i join public.products p on p.id=i.product_id and p.restaurant_id=i.restaurant_id where i.restaurant_id=r.id and p.available),'[]'::jsonb))
from public.restaurants r join public.menu_rewards_settings s on s.restaurant_id=r.id
where r.id=p_restaurant_id and s.enabled and r.plan in ('basic','pro','complete') and (r.menu_legacy or r.menu_until>now())
$function$
;
CREATE OR REPLACE FUNCTION public.menu_submit_benefits(p_restaurant_id uuid, p_customer_name text, p_customer_phone text, p_delivery_type text, p_address text, p_notes text, p_items jsonb, p_device_token text, p_opt_in boolean, p_request_id uuid, p_coupon text, p_reward uuid, p_expected_total numeric)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; oid uuid; cid uuid; price numeric; fee numeric; subtotal numeric; discount numeric:=0; earned integer:=0; spent integer:=0; coupon jsonb; reward_price numeric; balance bigint; enabled boolean;
begin
 if p_request_id is null then raise exception 'Pedido inválido'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text||':'||p_request_id::text,0));
 select order_id into oid from public.menu_order_requests where restaurant_id=p_restaurant_id and request_id=p_request_id;
 if oid is not null then
 return (select jsonb_build_object('id',id,'total',total,'delivery_fee',delivery_fee,'discount',menu_discount) from public.orders where id=oid and restaurant_id=p_restaurant_id);
 end if;
 if not exists(select 1 from public.restaurants r where r.id=p_restaurant_id and (r.menu_legacy or r.menu_until>now())) then raise exception 'Restaurante indisponível';end if;
 if nullif(btrim(p_coupon),'') is not null and p_reward is not null then raise exception 'Use um cupom ou uma recompensa por pedido.';end if;
 select c.id into cid from public.restaurant_customers c where c.restaurant_id=p_restaurant_id and length(coalesce(p_device_token,''))>=30 and c.device_token_hash=encode(extensions.digest(convert_to(p_device_token,'UTF8'),'sha256'),'hex');
 if cid is not null then perform pg_advisory_xact_lock(hashtextextended('menu-rewards:'||cid::text,0));end if;
 select exists(select 1 from public.menu_rewards_settings s join public.restaurants r on r.id=s.restaurant_id where r.id=p_restaurant_id and s.enabled and r.plan in ('basic','pro','complete')) into enabled;
 result:=public.menu_submit_once(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items,p_device_token,p_opt_in,p_request_id);
 oid:=(result->>'id')::uuid;
 select o.total,coalesce(o.delivery_fee,0),o.customer_id into price,fee,cid from public.orders o where o.id=oid and o.restaurant_id=p_restaurant_id;
 subtotal:=greatest(0,price-fee);
 if nullif(btrim(p_coupon),'') is not null then
 coupon:=public.menu_coupon_quote(p_restaurant_id,p_coupon);
 if coupon is null then raise exception 'Cupom inválido ou vencido.';end if;
 if subtotal < coalesce((coupon->>'min_order')::numeric,0) then raise exception 'Cupom exige pedido mínimo de R$ % em produtos.',coupon->>'min_order';end if;
 if coupon->>'kind'='free_delivery' then
 if p_delivery_type<>'delivery' or fee<=0 then raise exception 'Cupom de tele grátis válido somente para entrega com taxa.';end if;
 discount:=fee;
 else discount:=least(subtotal,case when coupon->>'kind'='percent' then round(subtotal*(coupon->>'value')::numeric/100,2) else (coupon->>'value')::numeric end); end if;
 elsif p_reward is not null then
 if not enabled or cid is null then raise exception 'Identifique-se para resgatar recompensas.';end if;
 select i.points,p.price into spent,reward_price from public.menu_rewards_items i join public.products p on p.id=i.product_id and p.restaurant_id=i.restaurant_id where i.restaurant_id=p_restaurant_id and p.id=p_reward and p.available and exists(select 1 from public.order_items oi where oi.order_id=oid and oi.product_id=p.id);
 if spent is null then raise exception 'Adicione a recompensa à sacola antes de resgatar.';end if;
 select coalesce(sum(case when status='completed' then menu_points_earned else 0 end)-sum(case when status<>'cancelled' then menu_points_spent else 0 end),0) into balance from public.orders where restaurant_id=p_restaurant_id and customer_id=cid;
 if balance<spent then raise exception 'Saldo de pontos insuficiente.';end if;
 discount:=least(subtotal,reward_price);
 end if;
 price:=price-discount;
 if (p_reward is not null or coupon is not null) and (p_expected_total is null or abs(price-p_expected_total)>0.005) then raise exception 'O total mudou. Confira a sacola e tente novamente.';end if;
 if enabled and cid is not null then earned:=floor(greatest(0,price-case when coupon->>'kind'='free_delivery' then 0 else fee end))::integer;end if;
 update public.orders set total=price,menu_discount=discount,menu_points_earned=earned,menu_points_spent=spent,notes=concat_ws(E'\n',nullif(notes,''),case when coupon is not null then 'Cupom '||(coupon->>'code')||' — desconto R$ '||discount when p_reward is not null then 'Recompensa: '||spent||' pontos — desconto R$ '||discount end) where id=oid;
 return jsonb_build_object('id',oid,'total',price,'delivery_fee',fee,'discount',discount);
end $function$
;
CREATE OR REPLACE FUNCTION public.menu_submit_once(p_restaurant_id uuid, p_customer_name text, p_customer_phone text, p_delivery_type text, p_address text, p_notes text, p_items jsonb, p_device_token text, p_opt_in boolean, p_request_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare existing_order uuid; plan_code text; new_order uuid; price numeric; fee numeric;
begin
 if p_request_id is null then raise exception 'Identificação do pedido inválida';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text||':'||p_request_id::text,0));
 select r.order_id into existing_order from public.menu_order_requests r where r.restaurant_id=p_restaurant_id and r.request_id=p_request_id;
 if existing_order is null then
  select plan into plan_code from public.restaurants where id=p_restaurant_id;
  if plan_code='basic' and nullif(p_device_token,'') is null then
   new_order:=public.submit_restaurant_order(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items);
   update public.orders set menu_opt_in=coalesce(p_opt_in,false) where id=new_order and restaurant_id=p_restaurant_id;
  else
   new_order:=public.menu_submit(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items,p_device_token,p_opt_in);
  end if;
  insert into public.menu_order_requests values(p_restaurant_id,p_request_id,new_order);
 else new_order:=existing_order;end if;
 select total,delivery_fee into price,fee from public.orders where id=new_order and restaurant_id=p_restaurant_id;
 return jsonb_build_object('id',new_order,'total',price,'delivery_fee',fee);
end $function$
;
CREATE OR REPLACE FUNCTION public.restaurant_admin_customer_list(p_restaurant_id uuid)
 RETURNS TABLE(id uuid, customer_name text, customer_phone text, created_at timestamp with time zone, orders_count bigint, last_order_at timestamp with time zone)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM public.restaurants r
    WHERE r.id = p_restaurant_id
      AND r.owner_id = auth.uid()
      AND r.plan in ('basic','pro','complete')
  ) THEN
    RAISE EXCEPTION 'Acesso não autorizado à lista de clientes.';
  END IF;

  RETURN QUERY
  SELECT
    c.id,
    c.customer_name,
    c.customer_phone,
    c.created_at,
    COUNT(o.id)::bigint,
    MAX(o.created_at)
  FROM public.restaurant_customers c
  LEFT JOIN public.orders o
    ON o.customer_id = c.id
    AND o.restaurant_id = p_restaurant_id
  WHERE c.restaurant_id = p_restaurant_id
  GROUP BY
    c.id,
    c.customer_name,
    c.customer_phone,
    c.created_at
  ORDER BY c.created_at DESC;
END;
$function$
;
create table public.menu_support (
 id uuid primary key default gen_random_uuid(),restaurant_id uuid not null references public.restaurants on delete cascade,
 subject text not null check(length(trim(subject)) between 3 and 100),body text not null check(length(trim(body)) between 5 and 1800),
 reply text check(length(trim(reply)) between 1 and 1800),created_at timestamptz not null default now());
alter table public.menu_support enable row level security;
revoke all on public.menu_support from public,anon,authenticated;
grant select,insert(restaurant_id,subject,body),update(reply) on public.menu_support to authenticated;
create index menu_support_shop on public.menu_support(restaurant_id,created_at desc);
create policy ticket_read on public.menu_support for select to authenticated using(public.is_platform_admin() or exists(select from public.restaurants r where r.id=restaurant_id and r.owner_id=auth.uid() and r.plan='complete'));
create policy ticket_create on public.menu_support for insert to authenticated with check(exists(select from public.restaurants r where r.id=restaurant_id and r.owner_id=auth.uid() and r.plan='complete' and not r.platform_suspended and (r.menu_legacy or r.menu_until>now())));
create policy ticket_answer on public.menu_support for update to authenticated using(public.is_platform_admin()) with check(public.is_platform_admin());
create function public.menu_management_report(p_shop uuid,p_days integer) returns jsonb language sql stable security invoker set search_path='' as $$
with sales as (select o.*,extract(hour from o.created_at at time zone 'America/Sao_Paulo')::int as hr from public.orders o join public.restaurants r on o.restaurant_id=r.id where r.id=p_shop and r.owner_id=auth.uid() and r.plan='complete' and not r.platform_suspended and (r.menu_legacy or r.menu_until>now()) and p_days in (7,30,90) and o.created_at>=now()-make_interval(days=>p_days)),
done as (select * from sales where status='completed')
select jsonb_build_object('orders',count(*),'cancelled',count(*) filter(where status='cancelled'),'completed',(select count(*) from done),'total',(select coalesce(sum(total),0) from done),'average',(select coalesce(avg(total),0) from done),'repeat',(select count(*) from (select customer_phone from done where customer_phone<>'' group by customer_phone having count(*)>1) x),
'peak',(select hr from done group by hr order by count(*) desc,hr limit 1),
'modes',(select jsonb_agg(x) from (select delivery_type,count(*) qty,sum(total) amount from done group by delivery_type order by sum(total) desc) x),
'items',(select jsonb_agg(x) from (select i.product_name,sum(i.quantity) qty,sum(i.total) amount from public.order_items i join done o on o.id=i.order_id group by i.product_name order by sum(i.quantity) desc,i.product_name limit 10)x)) from sales
$$;
revoke all on function public.menu_management_report(uuid,integer) from public,anon;
grant execute on function public.menu_management_report(uuid,integer) to authenticated;
alter table public.orders add column promotion_consent boolean not null default false;
create function public.menu_offer_choice(p_order uuid,p_token text,p_choice boolean) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if length(coalesce(p_token,''))<30 then return false;end if;
 update public.orders o set promotion_consent=coalesce(p_choice,false) from public.restaurant_customers c, public.restaurants r where o.id=p_order and o.customer_id=c.id and o.restaurant_id=c.restaurant_id and r.id=o.restaurant_id and r.plan in ('pro','complete') and o.created_at>now()-interval '10 minutes' and c.device_token_hash=encode(extensions.digest(convert_to(p_token,'UTF8'),'sha256'),'hex');
 return found;
end $$;
revoke all on function public.menu_offer_choice(uuid,text,boolean) from public;
grant execute on function public.menu_offer_choice(uuid,text,boolean) to anon,authenticated;
create function public.menu_campaign_contacts(p_shop uuid) returns table(phone text,customer text,last_order timestamptz) language sql stable security invoker set search_path='' as $$
with contacts as (select regexp_replace(o.customer_phone,'[^0-9]','','g') n,o.customer_name,o.created_at,o.promotion_consent from public.orders o join public.restaurants r on r.id=o.restaurant_id where r.id=p_shop and r.owner_id=auth.uid() and r.plan in ('pro','complete') and not r.platform_suspended and (r.menu_legacy or r.menu_until>now())),
normalized as (select case when length(n) in (10,11) then '55'||n else n end as number, * from contacts),
latest as (select distinct on (number) * from normalized order by number,created_at desc)
select number,customer_name,created_at from latest where promotion_consent and number ~ '^55[1-9][0-9][0-9]{8,9}$' order by created_at asc
$$;
revoke all on function public.menu_campaign_contacts(uuid) from public,anon;
grant execute on function public.menu_campaign_contacts(uuid) to authenticated;
commit;