create table if not exists public.menu_push_config (id integer primary key check(id=1), public_key text not null, private_key text not null);
create table if not exists public.menu_push_devices (endpoint text primary key, subscription jsonb not null, owner_id uuid not null references auth.users(id) on delete cascade, restaurant_id uuid not null references public.restaurants(id) on delete cascade, updated_at timestamptz not null default now());
create index if not exists menu_push_devices_restaurant_idx on public.menu_push_devices(restaurant_id,owner_id);
create table if not exists public.menu_push_events(id uuid primary key default gen_random_uuid(),order_id uuid not null references public.orders(id) on delete cascade,restaurant_id uuid not null references public.restaurants(id) on delete cascade,state text not null default 'pending' check(state in ('pending','sending','sent','partial','failed','skipped')),created_at timestamptz not null default now());
alter table public.menu_push_config enable row level security;
alter table public.menu_push_devices enable row level security;
alter table public.menu_push_events enable row level security;
revoke all on public.menu_push_config, public.menu_push_devices, public.menu_push_events from public, anon, authenticated;
grant select,insert,update,delete on public.menu_push_config, public.menu_push_devices, public.menu_push_events to service_role;
create schema if not exists menu_internal;
create or replace function menu_internal.queue_push_order() returns trigger language plpgsql security definer set search_path='' as $$
declare event_id uuid;
begin
 if new.status <> 'new' or not exists(select 1 from public.menu_push_devices d join public.restaurants r on r.id=d.restaurant_id and r.owner_id=d.owner_id where d.restaurant_id=new.restaurant_id) then return new; end if;
 insert into public.menu_push_events(order_id,restaurant_id) values(new.id,new.restaurant_id) returning id into event_id;
 perform net.http_post(url:='https://nwznpaybbqpuqbowllzx.supabase.co/functions/v1/menu-order-push',headers:=jsonb_build_object('Content-Type','application/json','x-menu-push-event',event_id),body:='{}'::jsonb,timeout_milliseconds:=25000);
 return new;
 exception when others then raise warning 'menu push enqueue failed: %',SQLSTATE; return new;
end; $$;
revoke all on function menu_internal.queue_push_order() from public, anon, authenticated;
drop trigger if exists menu_queue_push_order on public.orders;
create trigger menu_queue_push_order after insert on public.orders for each row execute function menu_internal.queue_push_order();
