-- 旧カテゴリーの記事6本を公開中のカテゴリーへ移す。
-- 変えるのは category_id だけ。URL・本文・article_goal は変えない。
-- 20261228000009_article_updated_at.sql の後に適用すること。

do $$
declare
  v_moved integer;
begin
  with mapping(article_slug, old_slug, new_slug) as (
    values
      ('hr-mt23iqyf', 'hr', 'management'),
      ('hr-mt24k088', 'hr', 'management'),
      ('hr-mt6du8f5', 'hr', 'management'),
      ('asbestos-mtj8suci', 'asbestos', 'waste'),
      ('cost-mteyfqpn', 'cost', 'estimate'),
      ('machinery-msxt6n5l', 'machinery', 'field')
  )
  update public.articles a
  set category_id = new_cat.id
  from mapping m
  join public.categories old_cat on old_cat.slug = m.old_slug
  join public.categories new_cat on new_cat.slug = m.new_slug and new_cat.is_active
  where a.slug = m.article_slug
    and a.category_id = old_cat.id;

  get diagnostics v_moved = row_count;
  if v_moved <> 6 then
    raise exception 'expected to move 6 articles, moved %', v_moved;
  end if;
end;
$$;

-- 今後、公開中のカテゴリー以外を記事に設定できないようにする。
create or replace function public.check_article_public_category()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.category_id is null or not exists (
    select 1
    from public.categories c
    where c.id = new.category_id
      and c.is_active
  ) then
    raise exception 'article category must be an active category';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_articles_public_category on public.articles;
create trigger trg_articles_public_category
  before insert or update of category_id on public.articles
  for each row execute function public.check_article_public_category();
