import { NEWS_EXCLUDE_KEYWORDS } from "@/lib/news/sources";

export const MLIT_SOURCE_ID = "mlit";

const SELF_MADE_NEWS_IMAGE_MARK = "/storage/v1/object/public/eyecatch/news/";

export function isMlitNewsSource(sourceId: string): boolean {
  return sourceId === MLIT_SOURCE_ID;
}

export function containsNewsExcludeKeyword(title: string): boolean {
  const t = title.trim();
  if (!t) return true;
  return NEWS_EXCLUDE_KEYWORDS.some((word) => t.includes(word));
}

/** 公開してよい国土交通省ニュースか */
export function isPublishableMlitNews(input: {
  sourceId: string;
  title: string;
}): boolean {
  return (
    isMlitNewsSource(input.sourceId) &&
    !containsNewsExcludeKeyword(input.title)
  );
}

/** 自社生成サムネ（Supabase Storage）だけを表示対象にする */
export function isSelfMadeNewsImageUrl(
  url: string | null | undefined,
): boolean {
  return Boolean(url && url.includes(SELF_MADE_NEWS_IMAGE_MARK));
}
