import { restSelect } from "@/lib/supabase/rest";
import { isPublishableMlitNews } from "@/lib/news/publish";
import { toTokyoDateIso } from "@/lib/format";

export interface IndustryMaterial {
  id: string;
  title: string;
  sourceName: string;
  publishedAt: string;
  url: string;
  summary: string;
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

function usable(row: NewsRow): IndustryMaterial | null {
  if (
    !isPublishableMlitNews({ sourceId: row.source_id, title: row.title })
  ) {
    return null;
  }
  const url = row.url?.trim() ?? "";
  const sourceName = row.source_name?.trim() ?? "";
  const publishedAt = row.published_at
    ? toTokyoDateIso(row.published_at)
    : "";
  if (!url || !sourceName || !publishedAt) return null;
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
  const used = new Set<string>();
  for (const r of rows ?? []) {
    for (const u of r.source_urls ?? []) {
      if (u) used.add(u);
    }
  }
  return used;
}

/** 未使用の国土交通省発表。出典名・発表日・URLが揃ったものだけ */
export async function pickIndustryMaterial(): Promise<IndustryMaterial | null> {
  const rows = await restSelect<NewsRow>(
    "news_items?select=id,title,url,source_id,source_name,published_at,summary&is_visible=eq.true&source_id=eq.mlit&order=published_at.desc.nullslast,fetched_at.desc&limit=40",
    0,
  );
  if (!rows) return null;
  const used = await usedSourceUrls();
  for (const row of rows) {
    const item = usable(row);
    if (!item) continue;
    if (used.has(item.url)) continue;
    return item;
  }
  return null;
}

export function formatIndustryMaterialBlock(item: IndustryMaterial): string {
  return [
    `出典名：${item.sourceName}`,
    `発表日：${item.publishedAt}`,
    `元ページのURL：${item.url}`,
    `発表タイトル：${item.title}`,
    item.summary ? `発表の要約：${item.summary}` : "",
  ]
    .filter(Boolean)
    .join("\n");
}
