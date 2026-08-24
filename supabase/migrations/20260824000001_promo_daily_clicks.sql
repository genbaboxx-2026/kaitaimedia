-- サイドバーPRバナー（BAKUSOQ / NiNKU BOXX）の日次クリック数。
-- タイムゾーンは Asia/Tokyo。

create table if not exists public.promo_daily_clicks (
  product text not null check (product in ('bakusoq', 'ninkuboxx')),
  click_date date not null,
  click_count integer not null default 0,
  primary key (product, click_date)
);

create index if not exists idx_promo_daily_clicks_date
  on public.promo_daily_clicks (click_date desc);

alter table public.promo_daily_clicks enable row level security;
revoke all on public.promo_daily_clicks from anon;
grant all on public.promo_daily_clicks to service_role;
grant select on public.promo_daily_clicks to authenticated;

drop policy if exists promo_daily_clicks_authenticated_select on public.promo_daily_clicks;
create policy promo_daily_clicks_authenticated_select
  on public.promo_daily_clicks
  for select
  to authenticated
  using (true);

create or replace function public.increment_promo_click(p_product text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (timezone('Asia/Tokyo', now()))::date;
  v_product text := lower(trim(p_product));
begin
  if v_product not in ('bakusoq', 'ninkuboxx') then
    return;
  end if;

  insert into public.promo_daily_clicks (product, click_date, click_count)
  values (v_product, v_date, 1)
  on conflict (product, click_date)
  do update set click_count = public.promo_daily_clicks.click_count + 1;
end;
$$;

grant execute on function public.increment_promo_click(text) to anon, authenticated, service_role;
