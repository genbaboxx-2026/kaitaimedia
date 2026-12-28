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

重複の定義：対象・作業・目的の3点が実質的に同じであること。
- 対象：何の実務か（見積、廃材分別、廃材買取、機械保全、天候と工程、協力業者評価 など）
- 作業：何をする記事か（手順、チェック、計画、交渉、比較 など）
- 目的：何のためか（品質維持、ミス防止、工期短縮、追加費用防止、原価改善 など）

言い換え、語順違い、「保つ／落とさない」「ミスを防ぐ／品質を保つ」「選別／分別」「予防保全／メンテナンス」は同じとみなす。
見積もりの基本手順、見積比較、見積依頼から契約までの流れは、見積業務を進める同じ主題として重複とみなす。見積もりの基本手順と見積比較も重複とみなす。
構造体の隠れた分別を見積・下見で読み取る記事同士は重複とみなす。
対象が同じでも、作業または目的が違えば重複ではない。対象が「見積」や「人材育成」でも、作業が違えば重複ではない。
例：墜落災害の防止と足場組立て計画は重複ではない。人材育成の仕組みと等級制度は重複ではない。廃材買取交渉と廃材搬出計画は重複ではない。集客のデジタル化と営業戦略は重複ではない。
次は既存記事と重複ではない：見積もりに時間がかかる原因と短縮する順番（見積チェックリストとは作業が違う）、概算見積もりと本見積もりの使い分けと精度の揃え方、見積もりの属人化をなくす判断の分け方、単価マスタの作り方と更新ルール、残置物の範囲でもめないための事前確認、強風・乾燥時の粉じん対策と散水の段取り、解体後の整地と引き渡しで確認する項目、見積担当者の育て方と新人に任せる順番（人材育成の一般設計とは作業が違う）。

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
  '対象・作業・目的の重複判定',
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
