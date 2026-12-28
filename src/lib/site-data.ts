import type {
  Article,
  ArticleType,
  Category,
  NewsItem,
  SnsTrendPost,
  SnsTrendStatus,
} from "@/lib/types";
import { parseArticleGoal, type ArticleGoal } from "@/lib/article-goal";
import {
  ALL_ARTICLES_NEWEST,
  ARTICLES,
  CATEGORIES,
  getArticleBySlug as dummyGetArticleBySlug,
  getArticlesByCategory as dummyGetArticlesByCategory,
  getRelatedArticles as dummyGetRelatedArticles,
  sortByNewest,
} from "@/lib/dummy-data";
import { restSelect } from "@/lib/supabase/rest";
import { markdownToSections } from "@/lib/markdown-to-sections";
import { dedupeNewsByStory } from "@/lib/news/title-key";
import { excerptFrom } from "@/lib/excerpt";
import { toTokyoDateIso } from "@/lib/format";
import {
  isPublishableMlitNews,
  isSelfMadeNewsImageUrl,
} from "@/lib/news/publish";

// 公開サイトのデータ層。
// Supabase（service_role, REST）から公開記事を取得する。
// DB接続があるときは、該当なしをダミー記事で埋めない。取得失敗は投げて ISR の前回正常ページを残す。

export const REVALIDATE = 300; // ISR: 5分

function hasDb(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY,
  );
}

function failOrDummy<T>(rows: T[] | null, dummy: T[], label: string): T[] {
  if (rows) return rows;
  if (hasDb()) throw new Error(`${label}の取得に失敗しました`);
  return dummy;
}

interface CategoryRow {
  slug: string;
  name: string;
  description: string | null;
}

// ---- カテゴリー（DB → フォールバック） ----
export async function getCategories(): Promise<Category[]> {
  const rows = await restSelect<CategoryRow>(
    "categories?select=slug,name,description&is_active=eq.true&order=sort_order.asc",
    REVALIDATE,
  );
  if (rows && rows.length > 0) {
    return rows.map((r) => ({
      slug: r.slug,
      name: r.name,
      description: r.description ?? "",
    }));
  }
  if (rows) return [];
  if (hasDb()) throw new Error("カテゴリーの取得に失敗しました");
  return CATEGORIES;
}

export async function getCategoryBySlug(
  slug: string,
): Promise<Category | undefined> {
  const cats = await getCategories();
  return cats.find((c) => c.slug === slug);
}

// ---- 記事（DB → フォールバック） ----
interface ArticleRow {
  slug: string;
  title: string;
  article_type: ArticleType | null;
  article_goal?: ArticleGoal | null;
  excerpt: string | null;
  body: string | null;
  seo_title: string | null;
  meta_description: string | null;
  eyecatch_url: string | null;
  published_at: string | null;
  updated_at: string | null;
  source_urls: string[] | null;
  tags: string[] | null;
  related_article_ids: string[] | null;
  category: { slug: string } | null;
}

const ARTICLE_SELECT_BASE =
  "slug,title,article_type,excerpt,body,seo_title,meta_description,eyecatch_url,published_at,updated_at,source_urls,tags,related_article_ids,category:categories(slug)";
const ARTICLE_SELECT = `${ARTICLE_SELECT_BASE},article_goal`;

let articleGoalColumn: boolean | null = null;

async function selectArticleRows(
  queryWithSelect: (select: string) => string,
  revalidate: number,
): Promise<ArticleRow[] | null> {
  if (articleGoalColumn !== false) {
    const withGoal = await restSelect<ArticleRow>(
      queryWithSelect(ARTICLE_SELECT),
      revalidate,
    );
    if (withGoal) {
      articleGoalColumn = true;
      return withGoal;
    }
  }
  const base = await restSelect<ArticleRow>(
    queryWithSelect(ARTICLE_SELECT_BASE),
    revalidate,
  );
  if (base) articleGoalColumn = false;
  return base;
}

function estimateReadingMinutes(body: string): number {
  const chars = body.replace(/\s/g, "").length;
  return Math.max(1, Math.round(chars / 600));
}

/** DBの日時をマイクロ秒単位の数値にする（Dateはミリ秒まで） */
function toEpochMicros(iso: string): number {
  const fraction = /\.(\d+)/.exec(iso)?.[1] ?? "";
  const micros = Number(fraction.padEnd(6, "0").slice(3, 6));
  return Date.parse(iso) * 1000 + micros;
}

/** 公開より後に内容が更新されたときだけ更新日を返す */
export function articleUpdatedAt(
  updatedAt: string | null,
  publishedAt: string | null,
): string | undefined {
  if (!updatedAt) return undefined;
  if (publishedAt && toEpochMicros(updatedAt) <= toEpochMicros(publishedAt)) {
    return undefined;
  }
  return toTokyoDateIso(updatedAt);
}

function mapArticle(r: ArticleRow): Article {
  const body = r.body ?? "";
  return {
    slug: r.slug,
    title: r.title,
    categorySlug: r.category?.slug ?? "news",
    articleType: r.article_type ?? "A",
    articleGoal: parseArticleGoal(r.article_goal),
    // DBの旧excerpt（途中切れ・Markdown残存）を避け、本文から都度生成
    excerpt: body ? excerptFrom(body) : (r.excerpt ?? ""),
    seoTitle: r.seo_title?.trim() || undefined,
    metaDescription: r.meta_description?.trim() || undefined,
    imageUrl: r.eyecatch_url ?? undefined,
    publishedAt: r.published_at ? toTokyoDateIso(r.published_at) : "",
    updatedAt: articleUpdatedAt(r.updated_at, r.published_at),
    readingMinutes: estimateReadingMinutes(body),
    sections: markdownToSections(body),
    sourceUrls: r.source_urls ?? undefined,
    tags: r.tags && r.tags.length > 0 ? r.tags : undefined,
    relatedSlugs: [],
  };
}

// 公開記事の共通取得（status=published のみ）
async function fetchPublished(
  extraQuery: string,
): Promise<Article[] | null> {
  const rows = await selectArticleRows(
    (select) =>
      `articles?select=${select}&status=eq.published&${extraQuery}`,
    REVALIDATE,
  );
  if (!rows) return null;
  return rows.map(mapArticle);
}

// 新着（公開日の新しい順）
export async function getLatestArticles(limit?: number): Promise<Article[]> {
  const rows = await fetchPublished(
    `order=published_at.desc.nullslast,created_at.desc,id.asc${limit ? `&limit=${limit}` : ""}`,
  );
  if (rows) return rows;
  if (hasDb()) throw new Error("新着記事の取得に失敗しました");
  const list = ALL_ARTICLES_NEWEST;
  return limit ? list.slice(0, limit) : list;
}

export async function getAllArticles(): Promise<Article[]> {
  const rows = await fetchPublished(
    "order=published_at.desc.nullslast,created_at.desc,id.asc",
  );
  return failOrDummy(rows, ALL_ARTICLES_NEWEST, "記事一覧");
}

// PICK UP（制度・法改正＝記事型C を新着順で）
export async function getPickupArticles(limit = 4): Promise<Article[]> {
  const rows = await fetchPublished(
    `article_type=eq.C&order=published_at.desc.nullslast&limit=${limit}`,
  );
  if (rows) return rows;
  if (hasDb()) throw new Error("ピックアップ記事の取得に失敗しました");
  return ALL_ARTICLES_NEWEST.filter((a) => a.articleType === "C").slice(0, limit);
}

// RANKING（閲覧数の多い順。view_count 列が未追加の環境では新着順にフォールバック）
export async function getRankingArticles(limit = 5): Promise<Article[]> {
  const rows = await fetchPublished(
    `order=view_count.desc.nullslast,published_at.desc.nullslast&limit=${limit}`,
  );
  if (rows && rows.length > 0) return rows;
  if (rows) return [];
  if (hasDb()) throw new Error("ランキング記事の取得に失敗しました");
  // view_count 列が無い/未接続 → 新着で代替
  return getLatestArticles(limit);
}

export async function getArticleBySlug(
  slug: string,
): Promise<Article | undefined> {
  const rows = await fetchPublished(`slug=eq.${slug}&limit=1`);
  if (rows && rows.length > 0) return rows[0];
  if (rows) return undefined;
  if (hasDb()) throw new Error("記事の取得に失敗しました");
  return dummyGetArticleBySlug(slug);
}

export async function getArticlesByCategory(slug: string): Promise<Article[]> {
  // PostgREST の category.slug=eq.* は埋め込みフィルタとして期待どおり動かず
  // 全件が返ることがあるため、必ず category_id で絞る
  const cats = await restSelect<{ id: string }>(
    `categories?select=id&slug=eq.${encodeURIComponent(slug)}&limit=1`,
    REVALIDATE,
  );
  const categoryId = cats?.[0]?.id;
  if (categoryId) {
    const rows = await selectArticleRows(
      (select) =>
        `articles?select=${select}&status=eq.published&category_id=eq.${encodeURIComponent(categoryId)}&order=published_at.desc.nullslast`,
      REVALIDATE,
    );
    if (rows) {
      return rows
        .map(mapArticle)
        .filter((a) => a.categorySlug === slug);
    }
    if (hasDb()) throw new Error("カテゴリー記事の取得に失敗しました");
  }

  // DB未接続時のみダミー。空カテゴリは空配列のまま（他カテゴリ記事を混ぜない）
  if (cats === null && !hasDb()) return dummyGetArticlesByCategory(slug);
  if (cats === null && hasDb()) throw new Error("カテゴリーの取得に失敗しました");
  return [];
}

// 関連記事：手動指定 → 同カテゴリ → 新着で最大6件まで埋める（内部リンク強化）
export async function getRelatedArticles(
  article: Article,
  limit = 6,
): Promise<Article[]> {
  const seen = new Set<string>([article.slug]);
  const out: Article[] = [];

  const push = (a: Article | undefined) => {
    if (!a || seen.has(a.slug)) return;
    seen.add(a.slug);
    out.push(a);
  };

  // 手動指定（related_article_ids → slug 解決）
  const idRows = await restSelect<{ id: string; related_article_ids: string[] | null }>(
    `articles?select=id,related_article_ids&slug=eq.${encodeURIComponent(article.slug)}&status=eq.published&limit=1`,
    REVALIDATE,
  );
  const relatedIds = idRows?.[0]?.related_article_ids ?? [];
  if (relatedIds.length > 0) {
    const idFilter = relatedIds
      .slice(0, limit)
      .map((id) => encodeURIComponent(id))
      .join(",");
    const manual = await selectArticleRows(
      (select) =>
        `articles?select=${select}&status=eq.published&id=in.(${idFilter})`,
      REVALIDATE,
    );
    for (const r of manual ?? []) push(mapArticle(r));
  }

  if (out.length < limit) {
    const sameCat = await getArticlesByCategory(article.categorySlug);
    for (const a of sameCat) {
      if (out.length >= limit) break;
      push(a);
    }
  }

  if (out.length < limit) {
    const latest = await getLatestArticles(limit * 2);
    for (const a of latest) {
      if (out.length >= limit) break;
      push(a);
    }
  }

  if (out.length > 0) return out.slice(0, limit);
  if (hasDb()) return [];
  return dummyGetRelatedArticles(article).slice(0, limit);
}

/** sitemap 用：公開ニュースの id と最終更新相当日時 */
export async function getNewsSitemapEntries(
  limit = 200,
): Promise<{ id: string; lastModified: string }[]> {
  const rows = await restSelect<{
    id: string;
    title: string;
    source_id: string;
    published_at: string | null;
    fetched_at: string;
  }>(
    `news_items?select=id,title,source_id,published_at,fetched_at&is_visible=eq.true&source_id=eq.mlit&order=published_at.desc.nullslast,fetched_at.desc&limit=${limit}`,
    REVALIDATE,
  );
  if (!rows) {
    throw new Error("ニュースサイトマップの取得に失敗しました");
  }
  return rows
    .filter((r) =>
      isPublishableMlitNews({ sourceId: r.source_id, title: r.title }),
    )
    .map((r) => ({
      id: r.id,
      lastModified: r.published_at ?? r.fetched_at,
    }));
}

export async function getAllArticleSlugs(): Promise<string[]> {
  const rows = await restSelect<{ slug: string }>(
    "articles?select=slug&status=eq.published&order=slug.asc",
    REVALIDATE,
  );
  if (rows) return rows.map((r) => r.slug);
  if (hasDb()) throw new Error("記事スラッグの取得に失敗しました");
  return ARTICLES.map((a) => a.slug);
}

// ---- 検索（現状はデータ層上で照合） ----
function searchableText(a: Article): string {
  const body = a.sections
    .map(
      (s) =>
        s.heading +
        s.blocks
          .map((b) =>
            "text" in b ? b.text : "items" in b ? b.items.join(" ") : "",
          )
          .join(" "),
    )
    .join(" ");
  return `${a.title} ${a.excerpt} ${body}`.toLowerCase();
}

export async function searchArticles(query: string): Promise<Article[]> {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const all = await getAllArticles();
  return sortByNewest(all.filter((a) => searchableText(a).includes(q)));
}

// ---- ニュース（外部RSS集約） ----
interface NewsRow {
  id: string;
  title: string;
  url: string;
  source_id: string;
  source_name: string;
  published_at: string | null;
  fetched_at: string;
  image_url: string | null;
  summary: string | null;
  editorial_body: string | null;
}

function mapNews(r: NewsRow): NewsItem {
  return {
    id: r.id,
    title: r.title,
    url: r.url,
    sourceId: r.source_id,
    sourceName: r.source_name,
    publishedAt: r.published_at ?? r.fetched_at,
    imageUrl: isSelfMadeNewsImageUrl(r.image_url)
      ? (r.image_url ?? undefined)
      : undefined,
    summary: r.summary ?? undefined,
  };
}

const NEWS_SELECT =
  "id,title,url,source_id,source_name,published_at,fetched_at,image_url,summary,editorial_body";

function publishableNews(rows: NewsRow[]): NewsItem[] {
  return rows
    .filter((r) =>
      isPublishableMlitNews({ sourceId: r.source_id, title: r.title }),
    )
    .map(mapNews);
}

export async function getLatestNews(limit = 30): Promise<NewsItem[]> {
  // 同話題の別メディアが混ざるので多めに取ってから見出し類似で間引く
  const fetchLimit = Math.min(120, Math.max(limit * 4, limit));
  const rows = await restSelect<NewsRow>(
    `news_items?select=${NEWS_SELECT}&is_visible=eq.true&source_id=eq.mlit&order=published_at.desc.nullslast,fetched_at.desc&limit=${fetchLimit}`,
    REVALIDATE,
  );
  if (!rows) {
    throw new Error("ニュース一覧の取得に失敗しました");
  }
  return dedupeNewsByStory(publishableNews(rows)).slice(0, limit);
}

const NEWS_ID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function getNewsById(id: string): Promise<NewsItem | null> {
  if (!id || !NEWS_ID_RE.test(id)) return null;
  const rows = await restSelect<NewsRow>(
    `news_items?select=${NEWS_SELECT}&id=eq.${encodeURIComponent(id)}&is_visible=eq.true&limit=1`,
    REVALIDATE,
  );
  if (!rows) {
    throw new Error("ニュース詳細の取得に失敗しました");
  }
  const item = publishableNews(rows)[0];
  return item ?? null;
}

// ---- SNSトレンド（採用済みのみ公開） ----
interface SnsTrendRow {
  id: string;
  post_url: string;
  author_handle: string;
  author_name: string | null;
  text_snippet: string;
  like_count: number;
  posted_at: string | null;
  relevance_note: string | null;
  status: SnsTrendStatus;
  fetched_at: string;
}

const SNS_TREND_SELECT =
  "id,post_url,author_handle,author_name,text_snippet,like_count,posted_at,relevance_note,status,fetched_at";

function mapSnsTrend(r: SnsTrendRow): SnsTrendPost {
  return {
    id: r.id,
    postUrl: r.post_url,
    authorHandle: r.author_handle,
    authorName: r.author_name ?? undefined,
    textSnippet: r.text_snippet,
    likeCount: r.like_count,
    postedAt: r.posted_at ?? undefined,
    relevanceNote: r.relevance_note ?? undefined,
    status: r.status,
    fetchedAt: r.fetched_at,
  };
}

const SNS_RECENT_DAYS = 2;

function isWithinDays(iso: string | undefined, days: number): boolean {
  if (!iso) return false;
  const t = new Date(iso).getTime();
  if (Number.isNaN(t)) return false;
  return Date.now() - t <= days * 24 * 60 * 60 * 1000;
}

/** 公開サイト用：採用済みを「2日以内優先 → いいね順」 */
export async function getApprovedSnsTrends(limit = 8): Promise<SnsTrendPost[]> {
  // いいね上位だけ取ると新着が落ちるので多めに取ってから並べ替え
  const fetchLimit = Math.min(100, Math.max(limit * 5, 40));
  const rows = await restSelect<SnsTrendRow>(
    `sns_trend_posts?select=${SNS_TREND_SELECT}&status=eq.approved&order=like_count.desc.nullslast,fetched_at.desc&limit=${fetchLimit}`,
    REVALIDATE,
  );
  if (!rows || rows.length === 0) return [];

  const items = rows.map(mapSnsTrend);
  items.sort((a, b) => {
    const aRecent = isWithinDays(a.postedAt ?? a.fetchedAt, SNS_RECENT_DAYS)
      ? 1
      : 0;
    const bRecent = isWithinDays(b.postedAt ?? b.fetchedAt, SNS_RECENT_DAYS)
      ? 1
      : 0;
    if (aRecent !== bRecent) return bRecent - aRecent;
    if (b.likeCount !== a.likeCount) return b.likeCount - a.likeCount;
    const at = new Date(a.postedAt ?? a.fetchedAt).getTime();
    const bt = new Date(b.postedAt ?? b.fetchedAt).getTime();
    return bt - at;
  });
  return items.slice(0, limit);
}
