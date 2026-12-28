-- =============================================================
-- 20261228000007_article_goal_round1_cost.sql
-- 重複判定の指示文、複数テーマ判定、月間AI上限。本番へは確認後に適用する。
-- 前提: 20261228000005 と 20261228000006 を先に適用すること。
-- monthly_ai_budget_limit は今が 0 のときだけ 2000 にする。
-- =============================================================

-- 月間上限。未登録なら 2000 円で入れる
insert into public.settings (key, value, value_type, description)
values (
  'monthly_ai_budget_limit',
  '2000',
  'number',
  '月間AI利用料の上限（円）。0=未設定（上限なし）'
)
on conflict (key) do nothing;

-- 今が 0 のときだけ 2000 円にする
update public.settings
set
  value = '2000',
  description = '月間AI利用料の上限（円）。0=未設定（上限なし）',
  updated_at = now()
where key = 'monthly_ai_budget_limit'
  and (value is null or btrim(value) = '' or btrim(value) = '0');

insert into public.settings (key, value, value_type, description)
values (
  'monthly_ai_budget_notified_month',
  '',
  'string',
  '月間AI上限のSlack通知を出した年月（JST YYYY-MM）'
)
on conflict (key) do nothing;

-- 重複判定プロンプト。個別例が残っている旧文だけ差し替える
update public.prompts
set
  content = $prompt$あなたは解体業界メディアの編集者です。新しいテーマが既存記事と重複するかを判定し、JSONだけを返してください。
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
  note = '読者の知りたいこととできることが同じかの重複判定'
where step = 'duplicate_check'
  and is_active = true
  and content like '%墜落災害の防止と足場組立て計画%';

-- 5件まとめて判定するプロンプト。既にあれば本文は触らない
insert into public.prompts (step, version, content, variables, is_active, note, created_by)
select
  'duplicate_check_batch',
  1,
  $prompt$あなたは解体業界メディアの編集者です。新しいテーマが既存記事と重複するかを判定し、JSONだけを返してください。
重複とは、読者が知りたいことと、記事を読んでできるようになることが、既存記事とほぼ同じ場合です。
- 言い換え、語順の違い、似た言葉への置き換えだけなら重複
- 対象が同じでも、扱う作業または解決したい困りごとが違えば重複ではない
- 分野が近いだけでは重複にしない

新しいテーマ：
{{candidates}}

既存記事：
{{existing}}

出力形式：
[{"title": "判定した題名", "duplicate": true または false, "matched_title": "重複した既存題名。なければ空文字", "reason": "対象・作業・目的のどれが同じか、または違うか"}]
$prompt$,
  array['candidates', 'existing'],
  true,
  '複数テーマをまとめて重複判定',
  'system'
where not exists (
  select 1 from public.prompts where step = 'duplicate_check_batch' and is_active = true
);
