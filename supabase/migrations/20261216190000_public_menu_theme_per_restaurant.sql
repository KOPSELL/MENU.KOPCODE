alter table public.restaurants add column menu_theme text not null default 'light' check (menu_theme in ('light','dark'));

CREATE OR REPLACE FUNCTION public.menu_public_shop(p_slug text)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
 select jsonb_build_object(
 'menu_theme',r.menu_theme,'menu_style',case when r.plan='complete' then r.menu_style else '{}'::jsonb end,'id',r.id,'name',r.name,'slug',r.slug,'phone',r.phone,'description',r.description,'logo_url',r.logo_url,'cover_url',r.cover_url,
 'address',r.address,'street',r.street,'number',r.number,'complement',r.complement,'neighborhood',r.neighborhood,'city',r.city,'state',r.state,'postal_code',r.postal_code,'maps_url',r.maps_url,
 'plan',r.plan,'menu_alerts',r.menu_alerts,'business_type',r.business_type,'accent_color',r.accent_color,'delivery_fee',r.delivery_fee,'service_modes',r.service_modes,'order_channel',r.order_channel,
 'is_open',r.is_open and not r.platform_suspended and (r.menu_legacy or r.menu_until>now()),
 'manual_status',case when r.platform_suspended or (not r.menu_legacy and r.menu_until<=now()) then 'closed' else r.manual_status end,'opening_hours',r.opening_hours
 ) from public.restaurants r where r.slug=p_slug or exists(select 1 from public.menu_slug_aliases a where a.slug=p_slug and a.restaurant_id=r.id)
 limit 1
$function$
;
