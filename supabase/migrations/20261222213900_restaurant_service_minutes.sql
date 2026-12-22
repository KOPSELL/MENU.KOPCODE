-- Estimativas em minutos, independentes por restaurante e modalidade.
alter table public.restaurants
  add column delivery_minutes smallint not null default 40 check (delivery_minutes between 1 and 1440),
  add column pickup_minutes smallint not null default 30 check (pickup_minutes between 1 and 1440),
  add column dine_in_minutes smallint not null default 30 check (dine_in_minutes between 1 and 1440);

-- Preserve existing public fields, slug aliases and suspension checks.
do $migration$
declare
  old_def text := pg_get_functiondef('public.menu_public_shop(text)'::regprocedure);
  new_def text;
begin
  new_def := replace(old_def,'''service_modes'',r.service_modes,',
    '''service_modes'',r.service_modes,''delivery_minutes'',r.delivery_minutes,''pickup_minutes'',r.pickup_minutes,''dine_in_minutes'',r.dine_in_minutes,');
  if new_def = old_def then raise exception 'Unexpected menu_public_shop definition'; end if;
  execute new_def;
end
$migration$;
