import { restUpsert } from "@/lib/supabase/rest";
import { passesNewsFilter } from "@/lib/news/filter";
import {
  generateMissingEditorials,
  type GenerateEditorialResult,
} from "@/lib/news/generate-editorial";
import { fetchFeedXml, parseFeedXml } from "@/lib/news/parse-rss";
import { getEnabledNewsSources, type NewsSource } from "@/lib/news/sources";

export interface NewsItemRow {
  title: string;
  url: string;
  source_id: string;
  source_name: string;
  published_at: string | null;
  fetched_at: string;
  is_visible: boolean;
  image_url: string | null;
  summary: string | null;
}

export interface FetchNewsResult {
  sourceId: string;
  fetched: number;
  accepted: number;
  withImage: number;
  upserted: number;
  error?: string;
}

export interface CollectNewsResult {
  sourceId: string;
  fetched: number;
  accepted: number;
  rows: NewsItemRow[];
}

function normalizeUrl(url: string): string {
  try {
    const u = new URL(url);
    u.hash = "";
    return u.toString();
  } catch {
    return url.trim();
  }
}

function toRows(
  draft: Array<{
    title: string;
    url: string;
    source_id: string;
    source_name: string;
    published_at: string | null;
    fetched_at: string;
    is_visible: boolean;
    summary: string | null;
  }>,
): NewsItemRow[] {
  return draft.map((r) => ({
    title: r.title,
    url: r.url,
    source_id: r.source_id,
    source_name: r.source_name,
    published_at: r.published_at,
    fetched_at: r.fetched_at,
    is_visible: r.is_visible,
    image_url: null,
    summary: r.summary ?? null,
  }));
}

/**
 * PostgREST は同一リクエスト内のオブジェクトキー集合が一致しないと
 * PGRST102 ("All object keys must match") で拒否する。
 * summary を任意送信するため、キー集合ごとにバッチ分割する。
 */
function groupByObjectKeys(
  rows: Record<string, unknown>[],
): Record<string, unknown>[][] {
  const groups = new Map<string, Record<string, unknown>[]>();
  for (const row of rows) {
    const signature = Object.keys(row).sort().join("\0");
    const list = groups.get(signature);
    if (list) list.push(row);
    else groups.set(signature, [row]);
  }
  return [...groups.values()];
}

/**
 * upsert 用ペイロード。
 * is_visible は送らない（既存の非公開を上書きしない。新規はDB default true）。
 * image_url も送らない（外部画像を保存しない。既存の自社画像も消さない）。
 */
export function buildNewsUpsertPayload(
  rows: NewsItemRow[],
): Record<string, unknown>[] {
  return rows.map((r) => {
    const base: Record<string, unknown> = {
      title: r.title,
      url: r.url,
      source_id: r.source_id,
      source_name: r.source_name,
      published_at: r.published_at,
      fetched_at: r.fetched_at,
    };
    if (r.summary) base.summary = r.summary;
    return base;
  });
}

export async function collectFromSource(source: NewsSource): Promise<{
  rows: NewsItemRow[];
  fetched: number;
}> {
  console.log(`[${source.id}] RSS取得中...`);
  const xml = await fetchFeedXml(source.feedUrl, source.encoding ?? "utf-8");
  const items = parseFeedXml(xml);
  const now = new Date().toISOString();
  const draft: Array<{
    title: string;
    url: string;
    source_id: string;
    source_name: string;
    published_at: string | null;
    fetched_at: string;
    is_visible: boolean;
    summary: string | null;
  }> = [];

  for (const item of items) {
    const title = item.title.replace(/\s+/g, " ").trim();
    const url = normalizeUrl(item.url);
    if (!title || !url) continue;

    if (
      !passesNewsFilter(title, {
        requireIncludeKeyword: source.requireIncludeKeyword,
      })
    ) {
      continue;
    }

    const sourceName = item.sourceHint
      ? `${source.name} / ${item.sourceHint}`
      : source.name;

    draft.push({
      title,
      url,
      source_id: source.id,
      source_name: sourceName,
      published_at: item.publishedAt ? item.publishedAt.toISOString() : null,
      fetched_at: now,
      is_visible: true,
      summary: item.summary ?? null,
    });
  }

  console.log(`[${source.id}] フィルタ後 ${draft.length}件`);
  return { rows: toRows(draft), fetched: items.length };
}

/** 本番DBへ書かずに、有効ソースの取得とフィルタだけ行う */
export async function collectNewsDryRun(): Promise<CollectNewsResult[]> {
  const sources = getEnabledNewsSources();
  const results: CollectNewsResult[] = [];
  for (const source of sources) {
    const collected = await collectFromSource(source);
    results.push({
      sourceId: source.id,
      fetched: collected.fetched,
      accepted: collected.rows.length,
      rows: collected.rows,
    });
  }
  return results;
}

export interface FetchAndStoreNewsResult {
  sources: FetchNewsResult[];
  editorial: GenerateEditorialResult;
}

/** 有効ソースを取得して news_items に upsert する。自社解説は生成しない */
export async function fetchAndStoreNews(): Promise<FetchAndStoreNewsResult> {
  const sources = getEnabledNewsSources();
  console.log(`取得ソース: ${sources.map((s) => s.id).join(", ")}`);

  const results: FetchNewsResult[] = [];

  for (const source of sources) {
    let fetched = 0;
    let accepted = 0;
    try {
      const collected = await collectFromSource(source);
      fetched = collected.fetched;
      accepted = collected.rows.length;
      let upserted = 0;
      if (collected.rows.length > 0) {
        console.log(`[${source.id}] DB保存中...`);
        const payload = buildNewsUpsertPayload(collected.rows);
        for (const batch of groupByObjectKeys(payload)) {
          const saved = await restUpsert<NewsItemRow>(
            "news_items",
            batch,
            "url",
          );
          upserted += saved.length;
        }
      }
      results.push({
        sourceId: source.id,
        fetched,
        accepted,
        withImage: 0,
        upserted,
      });
      console.log(
        `[${source.id}] 完了 fetched=${fetched} accepted=${accepted} withImage=0 upserted=${upserted}`,
      );
    } catch (e) {
      const message = e instanceof Error ? e.message : String(e);
      console.error(`[${source.id}] ${message}`);
      results.push({
        sourceId: source.id,
        fetched,
        accepted,
        withImage: 0,
        upserted: 0,
        error: message,
      });
    }
  }

  const editorial = await generateMissingEditorials();
  return { sources: results, editorial };
}
