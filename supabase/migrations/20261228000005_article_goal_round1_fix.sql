-- =============================================================
-- 20261228000005_article_goal_round1_fix.sql
-- 記事の出し分け 第1回の修正。本番へは確認後に適用する。
-- 前提: 20261228000004_prompt_step_duplicate.sql を先に適用すること。
-- 再実行しても generation_goal_index と管理画面で変えた設定値は上書きしない。
-- auto_publish_enabled だけは必ず false にする。
-- =============================================================

-- 業界記事の文字数。未登録のときだけ入れる
insert into public.settings (key, value, value_type, description)
values
  (
    'industry_min_char_count',
    '800',
    'number',
    '業界記事の最小文字数'
  ),
  (
    'industry_max_char_count',
    '1500',
    'number',
    '業界記事の最大文字数'
  ),
  (
    'goal_instruction_industry',
    '国土交通省の発表本文だけを材料にする。発表にない背景や効果は足さない。題名は発表の見出しをそのまま使わず、内容に合わせて作る。出典行は書かない。文字数は800〜1500字。金額・単価・割合などの数値は書かない。',
    'string',
    '業界記事の書き方'
  ),
  (
    'ai_work_text_patterns',
    '["以下のように修正します","修正しました。以下","ご指摘を踏まえ","承知しました。"]',
    'json',
    '段落の冒頭にあるAIの作業文'
  )
on conflict (key) do nothing;

-- 第1回SQLで入った旧パターンだけ、今回の判定対象へ直す
update public.settings
set
  value = '["以下のように修正します","修正しました。以下","ご指摘を踏まえ","承知しました。"]',
  description = '段落の冒頭にあるAIの作業文',
  updated_at = now()
where key = 'ai_work_text_patterns'
  and value = '["以下のように修正します","修正版","承知しました","修正しました","以下に修正"]';

-- 業界の書き方も、第1回の文言のままなら今回の方針へ直す
update public.settings
set
  value = '国土交通省の発表本文だけを材料にする。発表にない背景や効果は足さない。題名は発表の見出しをそのまま使わず、内容に合わせて作る。出典行は書かない。文字数は800〜1500字。金額・単価・割合などの数値は書かない。',
  description = '業界記事の書き方',
  updated_at = now()
where key = 'goal_instruction_industry'
  and value = '国土交通省の発表だけを材料にする。出典名、発表日、元ページのURLを本文に必ず書く。発表にない事実は足さない。金額・単価・割合などの数値は書かない。';

-- 完全自動公開は必ずOFF
insert into public.settings (key, value, value_type, description)
values (
  'auto_publish_enabled',
  'false',
  'boolean',
  '完全自動公開。第1回以降はOFF固定。生成記事はすべて下書き'
)
on conflict (key) do update
set value = 'false', updated_at = now();

-- 重複判定プロンプト。既にあれば本文は触らない
insert into public.prompts (step, version, content, variables, is_active, note, created_by)
select
  'duplicate_check',
  1,
  $prompt$あなたは解体業界メディアの編集者です。新しいテーマが既存記事と重複するかを判定し、JSONだけを返してください。
重複とは、読者が知りたいことと、記事を読んでできるようになることが、既存記事とほぼ同じ場合です。
- 言い換え、語順の違い、似た言葉への置き換えだけなら重複
- 対象が同じでも、扱う作業または解決したい困りごとが違えば重複ではない
- 分野が近いだけでは重複にしない

新しいテーマ：
題名: {{title}}
キーワード: {{keyword}}

既存記事：
{{existing}}

出力形式：
{"duplicate": true または false, "matched_title": "重複した既存題名。なければ空文字", "reason": "対象・作業・目的のどれが同じか、または違うか"}
$prompt$,
  array['title', 'keyword', 'existing'],
  true,
  '読者の知りたいこととできることが同じかの重複判定',
  'system'
where not exists (
  select 1 from public.prompts where step = 'duplicate_check' and is_active = true
);

insert into public.prompts (step, version, content, variables, is_active, note, created_by)
select
  'industry_title',
  1,
  $prompt$あなたは解体業界メディアの編集者です。国土交通省の発表本文を読み、記事の題名を1つ作ってJSONだけを返してください。
発表の見出しは使わないでください。発表にない内容は入れないでください。金額・単価・割合などの数値は書かないでください。

発表の見出し: {{announcement_title}}
発表本文:
{{body}}

出力形式：
{"title": "内容に合わせた題名"}
$prompt$,
  array['announcement_title', 'body'],
  true,
  '発表内容に合わせた業界記事の題名',
  'system'
where not exists (
  select 1 from public.prompts where step = 'industry_title' and is_active = true
);
