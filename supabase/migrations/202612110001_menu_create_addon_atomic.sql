create or replace function public.menu_create_addon(p_shop uuid,p_name text,p_price numeric,p_categories uuid[]) returns uuid language plpgsql security invoker set search_path='' as $$
declare new_id uuid;
begin
 if nullif(trim(p_name),'') is null or p_price is null or p_price < 0 or p_price > 999999.99 or round(p_price,2) <> p_price then raise exception 'Confira nome e preço.'; end if;
 if coalesce(cardinality(p_categories),0)=0 or exists(select 1 from unnest(p_categories) v where not exists(select 1 from public.categories c where c.id=v and c.restaurant_id=p_shop)) then raise exception 'Selecione categorias desta loja.'; end if;
 insert into public.additional_options(restaurant_id,name,price) values(p_shop,trim(p_name),p_price) returning id into new_id;
 insert into public.additional_option_categories(restaurant_id,additional_option_id,category_id) select distinct p_shop,new_id,v from unnest(p_categories) v;
 return new_id;
end $$;
revoke all on function public.menu_create_addon(uuid,text,numeric,uuid[]) from public,anon;
grant execute on function public.menu_create_addon(uuid,text,numeric,uuid[]) to authenticated;