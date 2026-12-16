-- Applied to the Menu Kopcode database on 2026-12-16. One-time installation, not a recurring migration.
-- Uses pg_net and pg_cron. No customer numbers or API credentials belong in this file.
create extension if not exists pg_net;
create extension if not exists pg_cron;
begin;
create schema if not exists menu_internal;
revoke all on schema menu_internal from public, anon, authenticated;
create table public.menu_order_alerts (
 id uuid primary key default gen_random_uuid(),
 seq bigint generated always as identity unique,
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 order_id uuid not null references public.orders(id) on delete cascade,
 order_status text not null check(order_status in ('new','preparing','ready','completed','cancelled')),
 state text not null default 'pending' check(state in ('pending','sending','sent','skipped','failed','uncertain')),
 created_at timestamptz not null default clock_timestamp(),
 last_dispatch_at timestamptz, claimed_at timestamptz, finished_at timestamptz, reason text,
 unique(order_id,order_status)
);
alter table public.menu_order_alerts enable row level security;
revoke all on public.menu_order_alerts from public,anon,authenticated;
grant select,update on public.menu_order_alerts to service_role;
create index menu_order_alerts_pending_idx on public.menu_order_alerts(seq) where state in ('pending','sending');
create index menu_order_alerts_restaurant_time_idx on public.menu_order_alerts(restaurant_id,created_at);
create function menu_internal.phone(p text) returns text language sql immutable set search_path='' as $$
 select regexp_replace(case when length(n) in (10,11) then '55'||n else n end, '^(55[1-9][0-9])9([6-9][0-9]{7})$', '\1\2') from (select regexp_replace(coalesce(p,''),'[^0-9]','','g') n) s
$$;
revoke all on function menu_internal.phone(text) from public,anon,authenticated;
create function menu_internal.dispatch_order_alert(p_id uuid) returns void language plpgsql set search_path='' as $$
begin
 update public.menu_order_alerts set last_dispatch_at=clock_timestamp() where id=p_id and state='pending';
 if found then
  perform net.http_post(url:='https://nwznpaybbqpuqbowllzx.supabase.co/functions/v1/menu-order-alerts',headers:=jsonb_build_object('Content-Type','application/json','x-menu-order-event',p_id::text),body:='{}'::jsonb,timeout_milliseconds:=25000);
 end if;
exception when others then
 raise warning 'Menu order notification dispatch unavailable';
end $$;
revoke all on function menu_internal.dispatch_order_alert(uuid) from public,anon,authenticated;
create function menu_internal.queue_order_alert() returns trigger language plpgsql security definer set search_path='' as $$
declare event_id uuid;
begin
 if new.menu_opt_in is distinct from true or new.status not in ('new','preparing','ready','completed','cancelled') then return new; end if;
 if tg_op='UPDATE' then
  if old.status is not distinct from new.status and old.menu_opt_in is not distinct from new.menu_opt_in then return new; end if;
  if old.status is distinct from new.status and new.status='new' then return new; end if;
 end if;
 if not exists(select 1 from public.restaurants r join public.menu_ai_connections c on c.restaurant_id=r.id where r.id=new.restaurant_id and r.menu_alerts and not r.platform_suspended and (r.menu_legacy or r.menu_until>now()) and c.enabled and c.test_phone is not null and menu_internal.phone(c.test_phone) ~ '^55[1-9][0-9][0-9]{8,9}$' and menu_internal.phone(c.test_phone)=menu_internal.phone(new.customer_phone)) then return new;end if;
 -- Limit test messages and serialize the limit check for each restaurant.
 perform pg_advisory_xact_lock(hashtextextended('menu-order-alert:'||new.restaurant_id::text,0));
 if (select count(*) from public.menu_order_alerts where restaurant_id=new.restaurant_id and created_at>now()-interval '1 hour')>=40 then return new; end if;
 insert into public.menu_order_alerts(restaurant_id,order_id,order_status) values(new.restaurant_id,new.id,new.status) on conflict(order_id,order_status) do nothing returning id into event_id;
 if event_id is not null then perform menu_internal.dispatch_order_alert(event_id); end if;
 return new;
exception when others then
 raise warning 'Menu order notification not queued';
 return new;
end $$;
revoke all on function menu_internal.queue_order_alert() from public,anon,authenticated;
create trigger menu_queue_order_alert after insert or update of status,menu_opt_in on public.orders for each row execute function menu_internal.queue_order_alert();
create function public.menu_order_alert_claim(p_event_id uuid) returns setof public.menu_order_alerts language sql security invoker set search_path='' as $$
 update public.menu_order_alerts e set state='sending',claimed_at=clock_timestamp()
 where e.id=p_event_id and e.state='pending' and e.created_at>now()-interval '15 minutes'
 and not exists(select 1 from public.menu_order_alerts prev where prev.order_id=e.order_id and prev.seq<e.seq and prev.state in ('pending','sending'))
 returning e.*;
$$;
revoke all on function public.menu_order_alert_claim(uuid) from public,anon,authenticated;
grant execute on function public.menu_order_alert_claim(uuid) to service_role;
create function menu_internal.retry_order_alerts() returns void language plpgsql set search_path='' as $$
declare event_id uuid;
begin
 update public.menu_order_alerts set state='uncertain',reason='worker_timeout',finished_at=now() where state='sending' and claimed_at<now()-interval '2 minutes';
 update public.menu_order_alerts set state='failed',reason='expired',finished_at=now() where state='pending' and created_at<now()-interval '15 minutes';
 for event_id in select e.id from public.menu_order_alerts e where e.state='pending' and (e.last_dispatch_at is null or e.last_dispatch_at<now()-interval '30 seconds') and not exists(select 1 from public.menu_order_alerts prev where prev.order_id=e.order_id and prev.seq<e.seq and prev.state in ('pending','sending')) order by e.seq limit 40 loop
  perform menu_internal.dispatch_order_alert(event_id);
 end loop;
end $$;
revoke all on function menu_internal.retry_order_alerts() from public,anon,authenticated;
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
  if plan_code='basic' then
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
select cron.schedule('menu-order-alerts-recovery','* * * * *','select menu_internal.retry_order_alerts()');
commit;