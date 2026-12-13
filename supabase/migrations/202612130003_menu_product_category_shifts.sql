alter table public.categories add column if not exists available_shifts text[] not null default array['morning','afternoon','evening']::text[] check(cardinality(available_shifts) between 1 and 3 and available_shifts <@ array['morning','afternoon','evening']::text[] and array_position(available_shifts,null) is null);
alter table public.products add column if not exists available_shifts text[] not null default array['morning','afternoon','evening']::text[] check(cardinality(available_shifts) between 1 and 3 and available_shifts <@ array['morning','afternoon','evening']::text[] and array_position(available_shifts,null) is null);
create or replace function public.menu_active_shifts(p_hours jsonb,p_now timestamptz) returns text[] language plpgsql stable security invoker set search_path='' as $$
declare local_now timestamp:=p_now at time zone 'America/Sao_Paulo'; day_keys text[]:=array['sun','mon','tue','wed','thu','fri','sat']; d jsonb; h jsonb; k text; a text; b text; t text:=to_char(local_now,'HH24:MI'); offset_day integer; result text[]:=array[]::text[];
begin
 for offset_day in 0..1 loop
 d:=p_hours->day_keys[extract(dow from local_now - offset_day * interval '1 day')::integer+1];
 if jsonb_typeof(d->'enabled')='boolean' then
 h:=d; a:=h->>'open'; k:=case when a<'11:00' then 'morning' when a<'17:00' then 'afternoon' else 'evening' end;
 d:=jsonb_build_object(k,h);
 end if;
 foreach k in array array['morning','afternoon','evening'] loop
 h:=d->k; a:=h->>'open'; b:=h->>'close';
 if h->>'enabled'='true' and a~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and b~'^([01][0-9]|2[0-3]):[0-5][0-9]$' and a<>b and ((offset_day=0 and ((b>a and t>=a and t<b) or (b<a and t>=a))) or (offset_day=1 and b<a and t<b)) then
 if not k=any(result) then result:=array_append(result,k);end if;
 end if;
 end loop;
 end loop;
 return result;
end $$;
revoke all on function public.menu_active_shifts(jsonb,timestamptz) from public;
grant execute on function public.menu_active_shifts(jsonb,timestamptz) to authenticated;
CREATE OR REPLACE FUNCTION public.submit_restaurant_order(p_restaurant_id uuid, p_customer_name text, p_customer_phone text, p_delivery_type text, p_address text, p_notes text, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public'
AS $function$
declare
  v_order_id uuid;
  v_shifts text[];
  v_category_shifts text[];
  v_total numeric(12,2) := 0;
  v_delivery_fee numeric(12,2) := 0;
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
  if p_delivery_type is null or not exists(select 1 from public.restaurants where id=p_restaurant_id and p_delivery_type=any(service_modes)) then raise exception 'Modalidade de atendimento indisponível.'; end if;
  if p_delivery_type='delivery' and length(trim(coalesce(p_address,''))) < 4 then raise exception 'Informe o endereço de entrega.'; end if;
  if coalesce(jsonb_typeof(p_items),'') <> 'array' or jsonb_array_length(p_items)=0 or jsonb_array_length(p_items)>50 then raise exception 'A sacola está vazia.'; end if;
  if not exists(select 1 from public.restaurants where id=p_restaurant_id and is_open=true ) then raise exception 'Restaurante indisponível para pedidos online.'; end if;

  select public.menu_active_shifts(opening_hours,now()) into v_shifts from public.restaurants where id=p_restaurant_id and manual_status is distinct from 'closed';
  if coalesce(cardinality(v_shifts),0)=0 then raise exception 'Restaurante fora do horário de atendimento.'; end if;
  for v_item in select * from jsonb_to_recordset(p_items) as x(product_id uuid, quantity integer, addons jsonb) loop
    v_qty := v_item.quantity;
    if v_qty is null or v_qty < 1 or v_qty > 50 then raise exception 'Quantidade inválida.'; end if;
    select * into v_product from public.products where id=v_item.product_id and restaurant_id=p_restaurant_id and available=true;
    if not found then raise exception 'Um dos produtos não está mais disponível.'; end if;
    select available_shifts into v_category_shifts from public.categories where id=v_product.category_id and restaurant_id=p_restaurant_id;
    if not exists(select 1 from unnest(v_shifts) as x(shift) where x.shift=any(v_product.available_shifts) and x.shift=any(coalesce(v_category_shifts,array['morning','afternoon','evening']::text[]))) then raise exception 'Produto indisponível neste turno: %',v_product.name; end if;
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

  select case when p_delivery_type='delivery' then delivery_fee else 0 end into v_delivery_fee from public.restaurants where id=p_restaurant_id;
  v_total := v_total + coalesce(v_delivery_fee,0);
  insert into public.orders(restaurant_id,customer_name,customer_phone,delivery_type,address,notes,total,status,delivery_fee)
  values(p_restaurant_id,trim(p_customer_name),trim(p_customer_phone),p_delivery_type,
    case when p_delivery_type='delivery' then trim(p_address) else null end,
    nullif(trim(coalesce(p_notes,'')),''),v_total,'new',coalesce(v_delivery_fee,0)) returning id into v_order_id;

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