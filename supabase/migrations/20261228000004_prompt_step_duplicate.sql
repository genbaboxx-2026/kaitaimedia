-- prompt_step に重複判定と業界題名を追加する。
-- 新しい enum 値は、追加したトランザクションの中では使えないため、このファイルを先に適用する。
alter type public.prompt_step add value if not exists 'duplicate_check';
alter type public.prompt_step add value if not exists 'industry_title';
