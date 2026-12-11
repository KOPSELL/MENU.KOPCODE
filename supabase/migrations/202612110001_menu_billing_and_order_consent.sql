begin;

create table public.menu_events(event text primary key,state text default 'pending',created_at timestamptz default now());
alter table public.menu_events enable row level security;
revoke all on public.menu_events from anon,authenticated;
grant all on public.menu_events to service_role;
alter table public.orders add column menu_opt_in boolean not null default false;
create function public.menu_submit(p_restaurant_id uuid,p_customer_name text,p_customer_phone text,p_delivery_type text,p_address text,p_notes text,p_items jsonb,p_device_token text,p_opt_in boolean)
returns uuid language plpgsql security definer set search_path='' as $$
declare oid_value uuid;
begin
 oid_value:=public.submit_restaurant_order_for_customer(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items,p_device_token);
 update public.orders set menu_opt_in=coalesce(p_opt_in,false) where id=oid_value and restaurant_id=p_restaurant_id;
 return oid_value;
end $$;
grant execute on function public.menu_submit(uuid,text,text,text,text,text,jsonb,text,boolean) to anon,authenticated;
alter table public.restaurants add column menu_until timestamptz default (now()+interval '14 days') not null;
-- Preserve existing restaurants until their owner explicitly subscribes.
alter table public.restaurants add column menu_legacy boolean not null default true;
alter table public.restaurants alter column menu_legacy set default false;
alter table public.restaurants add column menu_alerts boolean not null default false;
create table public.menu_payments(
 id uuid primary key default gen_random_uuid(),
 restaurant_id uuid not null references public.restaurants(id) on delete restrict,
 plan text not null check(plan in ('basic','pro','complete')),
 cents int not null check(cents>0), payment_id text unique,
 created_at timestamptz default now(), paid_at timestamptz
);
alter table public.menu_payments enable row level security;
revoke all on public.menu_payments from anon,authenticated;
grant all on public.menu_payments to service_role;
create function public.menu_guard() returns trigger language plpgsql set search_path='' as $$
begin
 if current_user in ('anon','authenticated') then
  if tg_op='INSERT' then
   new.plan:='complete'; new.menu_legacy:=false; new.menu_until:=now()+interval '14 days';
  elsif (new.plan,new.menu_until,new.menu_legacy,new.owner_id) is distinct from
        (old.plan,old.menu_until,old.menu_legacy,old.owner_id) then
   raise exception 'Use o painel de planos';
  end if;
 end if;

 return new;
end $$;
create trigger menu_guard before insert or update on public.restaurants for each row execute function public.menu_guard();
create function public.menu_credit(invoice uuid,provider text,amount int) returns void language plpgsql security definer set search_path='' as $$
declare bill public.menu_payments%rowtype;
begin
 select * into strict bill from public.menu_payments where id=invoice for update;
 if bill.paid_at is not null then return; end if;
 if amount is distinct from bill.cents or provider is null then raise exception 'Invalid payment';end if;
 update public.menu_payments set payment_id=provider,paid_at=now() where id=invoice;
 update public.restaurants set plan=bill.plan, menu_legacy=false,
 menu_until=(case when not menu_legacy and plan=bill.plan then greatest(now(),menu_until) else now() end)+interval '30 days'
 where id=bill.restaurant_id;
end $$;
revoke all on function public.menu_credit(uuid,text,int) from public,anon,authenticated;
grant execute on function public.menu_credit(uuid,text,int) to service_role;

create function public.menu_order_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.restaurants where id=new.restaurant_id and (menu_legacy or menu_until>now())) then raise exception 'Restaurante indisponível';end if;
 return new;
end $$;
create trigger menu_order_guard before insert on public.orders for each row execute function public.menu_order_guard();
commit;