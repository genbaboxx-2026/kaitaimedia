-- 記事の日次UU（訪問者キー単位・JST日付）。
-- 過去の unique_count は遡及できない（計測開始以降のみ）。

alter table public.article_daily_views
  add column if not exists unique_count integer not null default 0;

create table if not exists public.article_daily_visitors (
  article_id uuid not null references public.articles (id) on delete cascade,
  view_date date not null,
  visitor_key text not null,
  primary key (article_id, view_date, visitor_key)
);

create index if not exists idx_article_daily_visitors_date
  on public.article_daily_visitors (view_date desc);

alter table public.article_daily_visitors enable row level security;
revoke all on public.article_daily_visitors from anon, authenticated;
grant all on public.article_daily_visitors to service_role;

-- 旧1引数版を落として、visitor_key 付きに置き換え（省略時は PV のみ）
drop function if exists public.increment_article_view(text);
drop function if exists public.increment_article_view(text, text);

create or replace function public.increment_article_view(
  p_slug text,
  p_visitor_key text default null
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_date date := (timezone('Asia/Tokyo', now()))::date;
  v_key text := nullif(trim(p_visitor_key), '');
  v_rows integer := 0;
begin
  update public.articles
  set view_count = view_count + 1
  where slug = p_slug and status = 'published'
  returning id into v_id;

  if v_id is null then
    return;
  end if;

  insert into public.article_daily_views (article_id, view_date, view_count, unique_count)
  values (v_id, v_date, 1, 0)
  on conflict (article_id, view_date)
  do update set view_count = public.article_daily_views.view_count + 1;

  if v_key is null or char_length(v_key) < 8 or char_length(v_key) > 80 then
    return;
  end if;

  insert into public.article_daily_visitors (article_id, view_date, visitor_key)
  values (v_id, v_date, v_key)
  on conflict do nothing;

  get diagnostics v_rows = row_count;
  if v_rows > 0 then
    update public.article_daily_views
    set unique_count = unique_count + 1
    where article_id = v_id and view_date = v_date;
  end if;
end;
$$;

grant execute on function public.increment_article_view(text, text) to anon, authenticated, service_role;
