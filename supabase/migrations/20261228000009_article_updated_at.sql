-- 記事の updated_at は、内容が実際に変わったときだけ更新する。
-- 閲覧数の加算、型・カテゴリー・公開状態の変更では変えない。
-- 本番適用前に確認すること。

-- 既存記事の更新日を直す間は、トリガーを外しておく。
drop trigger if exists trg_articles_updated_at on public.articles;

-- 既存記事の更新日を公開日に戻す。
-- 公開日がない記事（下書きなど）はそのままにする。
update public.articles
set updated_at = published_at
where published_at is not null
  and updated_at is distinct from published_at
  and slug not in (
    'hr-mt23iqyf',
    'management-msky8c8l',
    'hr-mt24k088',
    'hr-mt6du8f5',
    'estimate-mvk4811g'
  );

-- 2026-12-28 に題名・本文・SEO情報を直した記事は、その日のままにする。
-- 記録: docs/seo-changes.md、docs/article-47-body-before.md
-- 適用までに閲覧数の加算で日付が進んでいた場合も、この日に戻す。
update public.articles
set updated_at = timestamptz '2026-12-28 14:45:41.639115+09'
where slug in (
    'hr-mt23iqyf',
    'management-msky8c8l',
    'hr-mt24k088',
    'hr-mt6du8f5',
    'estimate-mvk4811g'
  )
  and (updated_at at time zone 'Asia/Tokyo')::date <> date '2026-12-28';

create or replace function public.set_article_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if (
    new.title,
    new.excerpt,
    new.body,
    new.seo_title,
    new.meta_description,
    new.eyecatch_url,
    new.source_urls
  ) is distinct from (
    old.title,
    old.excerpt,
    old.body,
    old.seo_title,
    old.meta_description,
    old.eyecatch_url,
    old.source_urls
  ) then
    new.updated_at := now();
  else
    new.updated_at := old.updated_at;
  end if;
  return new;
end;
$$;

create trigger trg_articles_updated_at
  before update on public.articles
  for each row execute function public.set_article_updated_at();
