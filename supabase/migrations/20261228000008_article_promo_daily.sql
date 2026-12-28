-- 記事別・トップの「バナーを押した数」と「サービスサイトへ進んだ数」。
-- 個人を特定できる情報は持たない。本番適用前に確認すること。

create table if not exists public.article_promo_daily (
  event_date date not null,
  article_slug text not null,
  product text not null check (product in ('bakusoq', 'ninkuboxx')),
  placement text not null check (placement in ('sidebar', 'body', 'footer')),
  event_type text not null check (event_type in ('banner', 'outbound')),
  event_count integer not null default 0,
  primary key (event_date, article_slug, product, placement, event_type)
);

create index if not exists idx_article_promo_daily_date
  on public.article_promo_daily (event_date desc);

alter table public.article_promo_daily enable row level security;

revoke all on table public.article_promo_daily from public, anon, authenticated;
grant all on table public.article_promo_daily to service_role;

create or replace function public.increment_article_promo(
  p_slug text,
  p_product text,
  p_placement text,
  p_event_type text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_date date := (timezone('Asia/Tokyo', now()))::date;
  v_slug text := trim(p_slug);
  v_product text := lower(trim(p_product));
  v_placement text := lower(trim(p_placement));
  v_event text := lower(trim(p_event_type));
  v_ok boolean := false;
begin
  if v_product not in ('bakusoq', 'ninkuboxx') then
    raise exception 'invalid product';
  end if;
  if v_placement not in ('sidebar', 'body', 'footer') then
    raise exception 'invalid placement';
  end if;
  if v_event not in ('banner', 'outbound') then
    raise exception 'invalid event_type';
  end if;

  if v_slug = 'top' then
    v_ok := true;
  else
    select exists (
      select 1
      from public.articles
      where slug = v_slug
        and status = 'published'
    ) into v_ok;
  end if;

  if not v_ok then
    raise exception 'invalid slug';
  end if;

  insert into public.article_promo_daily (
    event_date, article_slug, product, placement, event_type, event_count
  )
  values (v_date, v_slug, v_product, v_placement, v_event, 1)
  on conflict (event_date, article_slug, product, placement, event_type)
  do update set event_count = public.article_promo_daily.event_count + 1;
end;
$$;

revoke all on function public.increment_article_promo(text, text, text, text)
  from public, anon, authenticated;
grant execute on function public.increment_article_promo(text, text, text, text)
  to service_role;

-- 既存の加算関数も、ブラウザから直接呼べないようにする。
-- サーバーは service_role で呼ぶ。
revoke all on function public.increment_article_view(text, text)
  from public, anon, authenticated;
grant execute on function public.increment_article_view(text, text)
  to service_role;

revoke all on function public.increment_promo_click(text, text)
  from public, anon, authenticated;
grant execute on function public.increment_promo_click(text, text)
  to service_role;
