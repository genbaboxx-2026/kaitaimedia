-- =============================================================
-- 20261228000003_article_goal.sql
-- 記事の出し分け 第1回。本番へは確認後に適用する。
-- article_type（A/B/C）は変更しない。
-- 確定8テーマの登録は、このSQLには含めない。
-- =============================================================

-- 記事の目的（商談 / 現場 / 人と組織 / 業界）
do $$
begin
  if not exists (
    select 1 from pg_type t
    join pg_namespace n on n.oid = t.typnamespace
    where t.typname = 'article_goal' and n.nspname = 'public'
  ) then
    create type public.article_goal as enum ('deal', 'field', 'people', 'industry');
  end if;
end
$$;

alter table public.articles
  add column if not exists article_goal public.article_goal;

alter table public.themes
  add column if not exists article_goal public.article_goal;

comment on column public.articles.article_goal is
  '記事の目的。deal=商談 / field=現場 / people=人と組織 / industry=業界。未設定は旧カテゴリー基準のPRを使う';
comment on column public.themes.article_goal is
  '生成時に記事へ引き継ぐ目的。手動登録テーマで指定する';

create index if not exists idx_articles_article_goal
  on public.articles (article_goal);
create index if not exists idx_themes_article_goal
  on public.themes (article_goal);

-- 生成順・読者・型ごとの指示・品質チェック文言は settings から読む
insert into public.settings (key, value, value_type, description)
values
  (
    'auto_publish_enabled',
    'false',
    'boolean',
    '完全自動公開。第1回以降はOFF固定。生成記事はすべて下書き'
  ),
  (
    'generation_goal_sequence',
    '["deal","field","deal","industry","people","deal","field","people","deal","industry"]',
    'json',
    '定時生成の目的順。成功したときだけ次へ進む'
  ),
  (
    'generation_goal_index',
    '0',
    'number',
    '生成順の現在位置（0始まり）'
  ),
  (
    'deal_target_reader',
    '解体会社の経営者・見積担当者',
    'string',
    '商談記事の対象読者。固定'
  ),
  (
    'goal_instruction_deal',
    '読者は解体会社の経営者と見積担当者に固定する。業者の選び方や見積もりの頼み方など、施主向けの書き方はしない。金額・単価・割合などの数値は書かない。',
    'string',
    '商談記事の書き方'
  ),
  (
    'goal_instruction_field',
    '現場ですぐ使える手順と確認項目を書く。売り込みはしない。金額・単価・割合などの数値は書かない。',
    'string',
    '現場記事の書き方'
  ),
  (
    'goal_instruction_people',
    '小規模な解体会社でも実行できる、人と組織の進め方を書く。金額・単価・割合などの数値は書かない。',
    'string',
    '人と組織の記事の書き方'
  ),
  (
    'goal_instruction_industry',
    '国土交通省の発表だけを材料にする。出典名、発表日、元ページのURLを本文に必ず書く。発表にない事実は足さない。金額・単価・割合などの数値は書かない。',
    'string',
    '業界記事の書き方'
  ),
  (
    'ai_work_text_patterns',
    '["以下のように修正します","修正版","承知しました","修正しました","以下に修正"]',
    'json',
    '本文に残ってはいけないAIの作業文'
  ),
  (
    'check_ai_work_text_enabled',
    'true',
    'boolean',
    'AI作業文の混入チェック'
  ),
  (
    'check_duplicate_heading_enabled',
    'true',
    'boolean',
    '同じ見出しの重複チェック'
  )
on conflict (key) do update
set
  value = excluded.value,
  value_type = excluded.value_type,
  description = excluded.description,
  updated_at = now();

-- 完全自動公開は必ずOFF
update public.settings
set value = 'false', updated_at = now()
where key = 'auto_publish_enabled';

-- 確定済み71本の分類。article_type は触らない。
update public.articles set article_goal = 'industry' where slug in (
  'industry-msbphgwq',
  'law-msbq9y0z',
  'industry-msciqzfr',
  'industry-msdxexdn',
  'industry-msgnw1of',
  'industry-msp8in8e',
  'industry-mtnj449p',
  'industry-mu04xoks'
);

update public.articles set article_goal = 'deal' where slug in (
  'management-msccujim',
  'estimate-msf8zqn2',
  'estimate-msfdjjb1',
  'estimate-mtao5l57',
  'cost-mteyfqpn',
  'estimate-mtrtei7v',
  'management-mtypi9y8',
  'estimate-mud90oiz',
  'estimate-muhjc5n7',
  'estimate-muq3z9qm',
  'estimate-mv2yxpfw',
  'estimate-mv799gxo',
  'estimate-mvk4811g',
  'estimate-mxgpd437',
  'estimate-mxxun9r0'
);

update public.articles set article_goal = 'people' where slug in (
  'field-mscbxv6v',
  'field-msfc13tn',
  'management-msky8c8l',
  'hr-mt23iqyf',
  'hr-mt24k088',
  'hr-mt6du8f5',
  'management-mtvvouq9',
  'management-mtx9j4sy',
  'management-mvftwrss',
  'schedule-mvoejn5c',
  'management-my6fa9wq'
);

update public.articles set article_goal = 'field' where slug in (
  'field-msbpxh5e',
  'field-msbq4wc2',
  'field-msbqdyeu',
  'schedule-msfiu245',
  'waste-msfj5lpm',
  'field-mstiuejr',
  'machinery-msxt6n5l',
  'waste-mtezm5kk',
  'asbestos-mtj8suci',
  'schedule-mttxhvku',
  'field-mu4odjse',
  'field-mu8yoyva',
  'waste-multnv63',
  'field-muueakth',
  'schedule-muyom4pm',
  'waste-mv7abwih',
  'estimate-mvbjl5nj',
  'estimate-mvk5aej3',
  'schedule-mvsovgyz',
  'schedule-mvwz6vo8',
  'waste-mw19icmt',
  'schedule-mw5jtv52',
  'schedule-mw9u5ddu',
  'schedule-mwe4gzbk',
  'waste-mwiesfln',
  'waste-mwmp46gc',
  'waste-mwqzfhxy',
  'schedule-mwv9r55l',
  'waste-mwzk2ko2',
  'field-mx3ue9ii',
  'field-mx84pvem',
  'schedule-mxcf1n4a',
  'schedule-mxkzohqz',
  'field-mxpa07qw',
  'field-mxtkbn6c',
  'field-my24yitr',
  'field-my6nm8jx'
);
