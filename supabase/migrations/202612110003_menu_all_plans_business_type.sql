begin;
alter table public.restaurants add column if not exists business_type text not null default 'other' check(business_type in ('snack','pizza','acai','coffee','bakery','restaurant','sweets','icecream','other'));
CREATE OR REPLACE FUNCTION public.submit_restaurant_order(p_restaurant_id uuid, p_customer_name text, p_customer_phone text, p_delivery_type text, p_address text, p_notes text, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_order_id uuid;
  v_total numeric(12,2) := 0;
  v_item record;
  v_product public.products%rowtype;
  v_addon record;
  v_qty integer;
  v_addons jsonb;
  v_item_total numeric(12,2);
  v_addon_name text;
  v_addon_price numeric(12,2);
begin
  if length(trim(coalesce(p_customer_name,''))) < 2 then raise exception 'Informe seu nome.'; end if;
  if length(regexp_replace(coalesce(p_customer_phone,''),'[^0-9]','','g')) < 8 then raise exception 'Informe um WhatsApp válido.'; end if;
  if p_delivery_type not in ('delivery','pickup') then raise exception 'Tipo de entrega inválido.'; end if;
  if p_delivery_type='delivery' and length(trim(coalesce(p_address,''))) < 4 then raise exception 'Informe o endereço de entrega.'; end if;
  if coalesce(jsonb_typeof(p_items),'') <> 'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'A sacola está vazia.'; end if;
  if not exists(select 1 from public.restaurants where id=p_restaurant_id and is_open=true ) then raise exception 'Restaurante indisponível para pedidos online.'; end if;

  for v_item in select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer, addons jsonb) loop
    v_qty := v_item.quantity;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'Quantidade inválida.'; end if;
    select * into v_product from public.products where id=v_item.product_id and restaurant_id=p_restaurant_id and available=true;
    if not found then raise exception 'Um dos produtos não está mais disponível.'; end if;
    v_total := v_total + (v_product.price * v_qty);
    if jsonb_typeof(coalesce(v_item.addons,'[]'::jsonb)) <> 'array' then raise exception 'Adicionais inválidos.'; end if;
    for v_addon in select * from jsonb_to_recordset(coalesce(v_item.addons,'[]'::jsonb)) as a(addon_id uuid, quantity integer) loop
      if coalesce(v_addon.quantity,1) < 1 or coalesce(v_addon.quantity,1) > 20 then raise exception 'Quantidade de adicional inválida.'; end if;
      if not exists (
        select 1 from public.additional_options ao
        join public.additional_option_categories aoc on aoc.additional_option_id=ao.id
        where ao.id=v_addon.addon_id and ao.restaurant_id=p_restaurant_id and ao.active=true
          and aoc.category_id=v_product.category_id
      ) then raise exception 'Um adicional selecionado não pertence à categoria deste produto.'; end if;
      select ao.price into v_addon_price from public.additional_options ao where ao.id=v_addon.addon_id and ao.restaurant_id=p_restaurant_id and ao.active=true;
      v_total := v_total + (v_addon_price * coalesce(v_item.quantity,1) * coalesce(v_addon.quantity,1));
    end loop;
  end loop;

  insert into public.orders(restaurant_id,customer_name,customer_phone,delivery_type,address,notes,total,status)
  values(p_restaurant_id,trim(p_customer_name),trim(p_customer_phone),p_delivery_type,
    case when p_delivery_type='delivery' then trim(p_address) else null end,
    nullif(trim(coalesce(p_notes,'')),''),v_total,'new') returning id into v_order_id;

  for v_item in select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer, addons jsonb) loop
    select * into v_product from public.products where id=v_item.product_id and restaurant_id=p_restaurant_id and available=true;
    v_addons := '[]'::jsonb;
    v_item_total := v_product.price;
    for v_addon in select * from jsonb_to_recordset(coalesce(v_item.addons,'[]'::jsonb)) as a(addon_id uuid, quantity integer) loop
      select ao.name,ao.price into v_addon_name,v_addon_price from public.additional_options ao
      join public.additional_option_categories aoc on aoc.additional_option_id=ao.id
      where ao.id=v_addon.addon_id and ao.restaurant_id=p_restaurant_id and ao.active=true and aoc.category_id=v_product.category_id;
      v_addons := v_addons || jsonb_build_array(jsonb_build_object('name',v_addon_name,'price',v_addon_price,'quantity',coalesce(v_addon.quantity,1)));
      v_item_total := v_item_total + (v_addon_price * coalesce(v_addon.quantity,1));
    end loop;
    insert into public.order_items(order_id,product_id,product_name,unit_price,quantity,total,addons)
    values(v_order_id,v_product.id,v_product.name,v_item_total,v_item.quantity,v_item_total*v_item.quantity,v_addons);
  end loop;
  return v_order_id;
end;
$function$;
create table public.menu_order_requests(
 restaurant_id uuid not null references public.restaurants(id) on delete cascade,
 request_id uuid not null,
 order_id uuid not null references public.orders(id) on delete cascade,
 primary key(restaurant_id,request_id)
);
alter table public.menu_order_requests enable row level security;
revoke all on public.menu_order_requests from anon,authenticated;
create or replace function public.menu_submit_once(p_restaurant_id uuid,p_customer_name text,p_customer_phone text,p_delivery_type text,p_address text,p_notes text,p_items jsonb,p_device_token text,p_opt_in boolean,p_request_id uuid)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing_order uuid; plan_code text; new_order uuid; price numeric;
begin
 if p_request_id is null then raise exception 'Identificação do pedido inválida';end if;
 perform pg_advisory_xact_lock(hashtextextended(p_restaurant_id::text||':'||p_request_id::text,0));
 select r.order_id into existing_order from public.menu_order_requests r where r.restaurant_id=p_restaurant_id and r.request_id=p_request_id;
 if existing_order is null then
  select plan into plan_code from public.restaurants where id=p_restaurant_id;
  if plan_code='basic' then
   new_order:=public.submit_restaurant_order(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items);
  else
   new_order:=public.menu_submit(p_restaurant_id,p_customer_name,p_customer_phone,p_delivery_type,p_address,p_notes,p_items,p_device_token,p_opt_in);
  end if;
  insert into public.menu_order_requests values(p_restaurant_id,p_request_id,new_order);
 else new_order:=existing_order;end if;
 select total into price from public.orders where id=new_order and restaurant_id=p_restaurant_id;
 return jsonb_build_object('id',new_order,'total',price);
end $$;
revoke all on function public.menu_submit_once(uuid,text,text,text,text,text,jsonb,text,boolean,uuid) from public;
grant execute on function public.menu_submit_once(uuid,text,text,text,text,text,jsonb,text,boolean,uuid) to anon,authenticated;
commit;