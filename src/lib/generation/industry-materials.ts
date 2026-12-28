import { restSelect } from "@/lib/supabase/rest";
import { isPublishableMlitNews } from "@/lib/news/publish";
import { toTokyoDateIso } from "@/lib/format";
import { isBlockedTheme } from "@/lib/generation/theme-policy";
import {
  fetchAnnouncementBody,
  isAllowedMlitUrl,
} from "@/lib/generation/industry-page";

export interface IndustryMaterial {
  id: string;
  title: string;
  sourceName: string;
  publishedAt: string;
  url: string;
  summary: string;
  body: string;
}

interface NewsRow {
  id: string;
  title: string;
  url: string;
  source_id: string;
  source_name: string;
  published_at: string | null;
  summary: string | null;
}

function usable(row: NewsRow): Omit<IndustryMaterial, "body"> | null {
  if (
    !isPublishableMlitNews({ sourceId: row.source_id, title: row.title })
  ) {
    return null;
  }
  if (isBlockedTheme(row.title, "industry")) return null;
  const url = row.url?.trim() ?? "";
  const sourceName = row.source_name?.trim() ?? "";
  const publishedAt = row.published_at
    ? toTokyoDateIso(row.published_at)
    : "";
  if (!url || !sourceName || !publishedAt) return null;
  if (!isAllowedMlitUrl(url)) return null;
  return {
    id: row.id,
    title: row.title,
    sourceName,
    publishedAt,
    url,
    summary: row.summary?.trim() ?? "",
  };
}

async function usedSourceUrls(): Promise<Set<string>> {
  const rows = await restSelect<{ source_urls: string[] | null }>(
    "articles?select=source_urls&order=created_at.desc,id.asc",
    0,
  );
  if (!rows) {
    throw new Error("使用済みの業界記事URLを取得できませんでした");
  }
  const used = new Set<string>();
  for (const r of rows) {
    for (const u of r.source_urls ?? []) {
      if (u) used.add(u);
    }
  }
  return used;
}

/** 未使用の国土交通省発表。本文が取れたものだけ使う */
export async function pickIndustryMaterial(
  skipUrls: Set<string> = new Set(),
): Promise<IndustryMaterial | null> {
  const rows = await restSelect<NewsRow>(
    "news_items?select=id,title,url,source_id,source_name,published_at,summary&is_visible=eq.true&source_id=eq.mlit&order=published_at.desc.nullslast,fetched_at.desc&limit=40",
    0,
  );
  if (!rows) {
    throw new Error("業界記事の発表一覧を取得できませんでした");
  }
  const used = await usedSourceUrls();
  for (const row of rows) {
    const item = usable(row);
    if (!item) continue;
    if (used.has(item.url) || skipUrls.has(item.url)) continue;
    const body = await fetchAnnouncementBody(item.url);
    if (!body) {
      console.warn(`[industry] 発表本文を取得できないため使わない: ${item.url}`);
      continue;
    }
    return { ...item, body };
  }
  return null;
}

export function formatIndustryMaterialBlock(item: IndustryMaterial): string {
  return [
    `出典名：${item.sourceName}`,
    `発表日：${item.publishedAt}`,
    `元ページのURL：${item.url}`,
    `発表タイトル：${item.title}`,
    `発表本文：\n${item.body}`,
    "題名は発表の見出しをそのまま使わず、内容に合わせて作る。",
    "発表にない背景や効果は足さない。",
    "出典行は書かない。出典は編集部が末尾に付ける。",
  ]
    .filter(Boolean)
    .join("\n");
}
