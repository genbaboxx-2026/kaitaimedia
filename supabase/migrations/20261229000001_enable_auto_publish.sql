-- 品質チェックに合格した記事の自動公開を再開する。
-- 公開するのは、定時生成で合格し、型が industry 以外の記事だけ（判定は src/lib/generation/publish-policy.ts）。
-- 対応するコードを本番へデプロイしてから適用する。記事の行は変更しない。
insert into public.settings (key, value, value_type, description)
values (
  'auto_publish_enabled',
  'true',
  'boolean',
  '合格記事の自動公開。ON=定時生成で合格した業界以外の記事を公開 / OFF=すべて下書き'
)
on conflict (key) do update
set
  value = excluded.value,
  value_type = excluded.value_type,
  description = excluded.description,
  updated_at = now();
