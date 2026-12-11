create or replace function public.menu_import_photo(shop_id uuid, rows_json jsonb)
returns int language plpgsql security invoker set search_path='' as $$
declare item jsonb; category_key uuid; title text; section_name text; value_num numeric; added int:=0;
begin
 perform 1 from public.restaurants where id=shop_id and owner_id=auth.uid() for update;
 if not found then raise exception 'Sem acesso ao estabelecimento'; end if;
 if jsonb_typeof(rows_json) is distinct from 'array' or jsonb_array_length(rows_json) not between 1 and 200 then raise exception 'Selecione entre 1 e 200 itens';end if;
 for item in select * from jsonb_array_elements(rows_json) loop
  title:=trim(item->>'name');
  section_name:=coalesce(nullif(trim(item->>'category'),''),'Cardápio');
  value_num:=round((item->>'price')::numeric,2);
  if coalesce(length(title),0) not between 1 and 150 or length(section_name)>80 or value_num is null or value_num not between 0.01 and 99999.99 then raise exception 'Revise nomes, categorias e preços';end if;
  if exists(select from public.products where restaurant_id=shop_id and lower(trim(name))=lower(title)) then continue; end if;
  select id into category_key from public.categories where restaurant_id=shop_id and lower(trim(name))=lower(section_name) limit 1;
  if category_key is null then insert into public.categories(restaurant_id,name) values(shop_id,section_name) returning id into category_key; end if;
  insert into public.products(restaurant_id,category_id,name,price,description,available) values(shop_id,category_key,title,value_num,coalesce(left(item->>'description',700),''),true);
  added:=added+1;
 end loop;
 return added;
end $$;
revoke all on function public.menu_import_photo(uuid,jsonb) from public,anon;
grant execute on function public.menu_import_photo(uuid,jsonb) to authenticated;