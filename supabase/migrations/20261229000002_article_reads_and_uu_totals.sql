-- 「読まれた数」の記録と、重複なしUUの集計。
-- 既存の行は変更しない。記録するのは、これまでと同じランダムな visitor_key だけ。

-- その日その記事を「読んだ」（10秒以上表示し、スクロールもした）か。
alter table public.article_daily_visitors
  add column if not exists is_read boolean not null default false;

-- 閲覧の記録がある行に印を付けるだけなので、1ブラウザ・1記事・1日で最大1回。
-- 0時をまたいで読んだ場合は、記事を開いた日の分にする。
create or replace function public.record_article_read(
  p_slug text,
  p_visitor_key text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_today date := (timezone('Asia/Tokyo', now()))::date;
  v_key text := trim(p_visitor_key);
begin
  select id into v_id
  from public.articles
  where slug = p_slug and status = 'published';

  if v_id is null then
    return;
  end if;

  update public.article_daily_visitors
  set is_read = true
  where article_id = v_id
    and visitor_key = v_key
    and view_date = (
      select max(v.view_date)
      from public.article_daily_visitors v
      where v.article_id = v_id
        and v.visitor_key = v_key
        and v.view_date between v_today - 1 and v_today
    );
end;
$$;

revoke all on function public.record_article_read(text, text)
  from public, anon, authenticated;
grant execute on function public.record_article_read(text, text)
  to service_role;

-- PV表用の集計。公開中の記事だけを対象にし、visitor_key 自体は返さない。
--   period_uu  : 期間内に来たブラウザの数（重複なし）
--   daily_uu   : 日ごとのブラウザの数（重複なし）
--   article_uu : 記事ごとの、期間内のブラウザの数（重複なし）
--   reads      : 記事・日ごとの「読まれた数」
create or replace function public.get_pv_reader_stats(
  p_from date,
  p_to date
)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  with v as (
    select d.article_id, d.view_date, d.visitor_key, d.is_read
    from public.article_daily_visitors d
    join public.articles a on a.id = d.article_id
    where a.status = 'published'
      and d.view_date between p_from and p_to
  )
  select jsonb_build_object(
    'period_uu', (select count(distinct visitor_key) from v),
    'daily_uu', coalesce((
      select jsonb_object_agg(t.view_date, t.n)
      from (
        select view_date, count(distinct visitor_key) as n
        from v group by view_date
      ) t
    ), '{}'::jsonb),
    'article_uu', coalesce((
      select jsonb_object_agg(t.article_id, t.n)
      from (
        select article_id, count(distinct visitor_key) as n
        from v group by article_id
      ) t
    ), '{}'::jsonb),
    'reads', coalesce((
      select jsonb_agg(jsonb_build_object(
        'article_id', t.article_id, 'view_date', t.view_date, 'n', t.n
      ))
      from (
        select article_id, view_date, count(*) as n
        from v where is_read group by article_id, view_date
      ) t
    ), '[]'::jsonb)
  );
$$;

revoke all on function public.get_pv_reader_stats(date, date)
  from public, anon, authenticated;
grant execute on function public.get_pv_reader_stats(date, date)
  to service_role;
