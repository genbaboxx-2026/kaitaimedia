-- PRクリックを位置別（サイドバー / 本文中 / 本文末）に記録する。
-- 既存行はサイドバー扱い。本番適用前に確認すること。

alter table public.promo_daily_clicks
  add column if not exists placement text not null default 'sidebar';

alter table public.promo_daily_clicks
  drop constraint if exists promo_daily_clicks_placement_check;

alter table public.promo_daily_clicks
  add constraint promo_daily_clicks_placement_check
  check (placement in ('sidebar', 'body', 'footer'));

alter table public.promo_daily_clicks
  drop constraint if exists promo_daily_clicks_pkey;

alter table public.promo_daily_clicks
  add primary key (product, click_date, placement);

drop function if exists public.increment_promo_click(text);
drop function if exists public.increment_promo_click(text, text);

create or replace function public.increment_promo_click(
  p_product text,
  p_placement text default 'sidebar'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (timezone('Asia/Tokyo', now()))::date;
  v_product text := lower(trim(p_product));
  v_placement text := lower(trim(coalesce(p_placement, 'sidebar')));
begin
  if v_product not in ('bakusoq', 'ninkuboxx') then
    return;
  end if;
  if v_placement not in ('sidebar', 'body', 'footer') then
    v_placement := 'sidebar';
  end if;

  insert into public.promo_daily_clicks (product, click_date, placement, click_count)
  values (v_product, v_date, v_placement, 1)
  on conflict (product, click_date, placement)
  do update set click_count = public.promo_daily_clicks.click_count + 1;
end;
$$;

grant execute on function public.increment_promo_click(text, text) to anon, authenticated, service_role;
