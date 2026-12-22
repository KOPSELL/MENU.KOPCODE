CREATE OR REPLACE FUNCTION public.admin_list_restaurants(p_search text DEFAULT ''::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth'
AS $function$
declare
  v_result jsonb;
begin
  if not public.is_platform_admin() then
    raise exception 'Acesso restrito ao administrador da plataforma.';
  end if;

  select coalesce(jsonb_agg(to_jsonb(x) order by x.created_at desc), '[]'::jsonb)
  into v_result
  from (
    select
      r.id, r.name, r.slug, r.phone, r.plan, r.is_open, r.created_at, r.menu_until, r.menu_legacy, r.platform_suspended, r.manual_status, r.opening_hours, r.delivery_minutes, r.pickup_minutes, r.dine_in_minutes, r.business_type, r.city, r.state, r.description, r.delivery_fee, r.accent_color, r.order_channel,
      u.email as owner_email,
      (select count(*) from public.orders o where o.restaurant_id = r.id) as orders_count,
      coalesce((select sum(o.total) from public.orders o where o.restaurant_id = r.id and o.status <> 'cancelled'), 0) as revenue_total
    from public.restaurants r
    left join auth.users u on u.id = r.owner_id
    where coalesce(p_search, '') = ''
      or r.name ilike '%' || p_search || '%'
      or r.slug ilike '%' || p_search || '%'
      or coalesce(u.email, '') ilike '%' || p_search || '%'
      or coalesce(r.phone, '') ilike '%' || p_search || '%'
  ) x;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.admin_master_change(p_restaurant_id uuid, p_action text, p_details jsonb DEFAULT '{}'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r public.restaurants%rowtype; days integer; pl text; old_plan text;
begin
 if auth.uid() is null or not public.is_platform_admin() then raise exception 'Acesso restrito.';end if;
 select * into r from public.restaurants where id=p_restaurant_id for update;
 if not found then raise exception 'Estabelecimento não encontrado.';end if;
 old_plan:=r.plan;
 if p_action='configure' then
  pl:=coalesce(p_details->>'plan',r.plan);
  if pl not in ('basic','pro','complete') or length(trim(coalesce(p_details->>'name',r.name))) not between 2 and 160 then raise exception 'Nome ou plano inválido.';end if;
  update public.restaurants set name=trim(coalesce(p_details->>'name',r.name)),phone=coalesce(p_details->>'phone',r.phone),plan=pl,
  description=coalesce(p_details->>'description',r.description),business_type=coalesce(p_details->>'business_type',r.business_type),
  city=coalesce(p_details->>'city',r.city),state=coalesce(p_details->>'state',r.state),
  delivery_fee=coalesce((p_details->>'delivery_fee')::numeric,r.delivery_fee),accent_color=coalesce(p_details->>'accent_color',r.accent_color),order_channel=coalesce(p_details->>'order_channel',r.order_channel)
  where id=r.id returning * into r;
 elsif p_action='hours' then
  if (p_details->'previous') is distinct from jsonb_build_object(
    'opening_hours',r.opening_hours,'manual_status',r.manual_status,'is_open',r.is_open,
    'delivery_minutes',r.delivery_minutes,'pickup_minutes',r.pickup_minutes,'dine_in_minutes',r.dine_in_minutes)
  then raise exception 'Os horários mudaram. Atualize a página e reabra o restaurante.'; end if;
  if coalesce(p_details->>'manual_status','') not in ('auto','open','closed')
     or jsonb_typeof(p_details->'opening_hours') is distinct from 'object'
     or exists (select from unnest(array['delivery_minutes','pickup_minutes','dine_in_minutes']) t(k)
       where coalesce(p_details->>k,'') !~ '^[0-9]{1,4}$')
  then raise exception 'Confira o modo e os tempos de atendimento.'; end if;
  if exists (
    select from unnest(array['mon','tue','wed','thu','fri','sat','sun']) d(day_key)
    cross join unnest(array['morning','afternoon','evening']) s(shift_key)
    cross join lateral (select p_details->'opening_hours'->day_key->shift_key as h) v
    where jsonb_typeof(h->'enabled') is distinct from 'boolean'
       or coalesce(h->>'open','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or coalesce(h->>'close','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
       or (h->>'enabled'='true' and h->>'open'=h->>'close')
  ) then raise exception 'Confira os horários de abertura e fechamento.'; end if;
  update public.restaurants set opening_hours=p_details->'opening_hours',
    manual_status=p_details->>'manual_status',is_open=(p_details->>'manual_status')<>'closed',
    delivery_minutes=(p_details->>'delivery_minutes')::smallint,
    pickup_minutes=(p_details->>'pickup_minutes')::smallint,
    dine_in_minutes=(p_details->>'dine_in_minutes')::smallint
  where id=r.id returning * into r;
 elsif p_action='renew' then
  days:=(p_details->>'days')::int;pl:=coalesce(p_details->>'plan',r.plan);
  if days is null or days not between 1 and 366 or pl not in ('basic','pro','complete') then raise exception 'Prazo ou plano inválido.';end if;
  update public.restaurants set plan=pl,menu_legacy=false,menu_until=greatest(now(),case when menu_legacy then now() else menu_until end)+make_interval(days=>days),platform_suspended=false where id=r.id returning * into r;
 elsif p_action='cancel' then
  update public.restaurants set platform_suspended=true,menu_legacy=false,menu_until=now() where id=r.id returning * into r;
 elsif p_action='suspend' then
  update public.restaurants set platform_suspended=true where id=r.id returning * into r;
 elsif p_action='restore' then
  update public.restaurants set platform_suspended=false where id=r.id returning * into r;
 else raise exception 'Ação inválida.';end if;
 insert into public.menu_admin_audit(actor_id,restaurant_id,restaurant_name,action,details) values(auth.uid(),r.id,r.name,p_action,jsonb_build_object('plan_before',old_plan,'plan_after',r.plan,'valid_until',r.menu_until,'suspended',r.platform_suspended,'days',p_details->>'days'));
 return jsonb_build_object('id',r.id,'plan',r.plan,'menu_until',r.menu_until,'platform_suspended',r.platform_suspended);
end $function$;