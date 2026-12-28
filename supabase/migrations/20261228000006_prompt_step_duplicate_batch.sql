-- prompt_step に複数テーマの重複判定を追加する。
-- 新しい enum 値は同じトランザクションでは使えないため、このファイルだけ先に適用する。
alter type public.prompt_step add value if not exists 'duplicate_check_batch';
