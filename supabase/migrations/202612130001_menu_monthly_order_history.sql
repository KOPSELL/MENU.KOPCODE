create index if not exists menu_orders_history_idx on public.orders(restaurant_id,created_at desc,id);
create or replace function public.menu_monthly_history(p_restaurant_id uuid)
returns table(month text,orders_count bigint,completed_count bigint,cancelled_count bigint,registered_total numeric,completed_total numeric,cancelled_total numeric)
language sql stable security invoker set search_path='' as $$
 select to_char(date_trunc('month',o.created_at at time zone 'America/Sao_Paulo'),'YYYY-MM'),count(*),count(*) filter(where o.status='completed'),count(*) filter(where o.status='cancelled'),coalesce(sum(o.total) filter(where o.status<>'cancelled'),0),coalesce(sum(o.total) filter(where o.status='completed'),0),coalesce(sum(o.total) filter(where o.status='cancelled'),0)
 from public.orders o join public.restaurants r on r.id=o.restaurant_id
 where r.id=p_restaurant_id and r.owner_id=(select auth.uid()) and r.plan in ('pro','complete')
 group by 1 order by 1 desc
$$;
revoke all on function public.menu_monthly_history(uuid) from public,anon;
grant execute on function public.menu_monthly_history(uuid) to authenticated;