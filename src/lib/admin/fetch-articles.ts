import "server-only";
import { restSelect } from "@/lib/supabase/rest";
import {
  filterActiveFailedChecks,
  type AdminArticle,
  type AdminStatus,
} from "@/lib/admin-data";
import type { ArticleType } from "@/lib/types";
import { parseArticleGoal, type ArticleGoal } from "@/lib/article-goal";
import { toTokyoDateIso } from "@/lib/format";

interface DbArticle {
  id: string;
  slug: string;
  title: string;
  status: string;
  article_type: ArticleType;
  article_goal?: ArticleGoal | null;
  body?: string | null;
  excerpt: string | null;
  seo_title: string | null;
  meta_description: string | null;
  char_count: number | null;
  view_count: number | null;
  revision_count: number | null;
  quality_layers_passed: number | null;
  quality_layers_total: number | null;
  failed_check_items: string[] | null;
  created_at: string;
  published_at: string | null;
  category: { slug: string; name: string } | null;
}

interface DbDailyView {
  article_id: string;
  view_count: number | null;
}

/** JST の「昨日」を YYYY-MM-DD で返す */
function tokyoYesterdayIso(): string {
  const fmt = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const todayTokyo = fmt.format(new Date()); // YYYY-MM-DD
  const [y, m, d] = todayTokyo.split("-").map(Number);
  const utc = Date.UTC(y, m - 1, d - 1);
  return fmt.format(new Date(utc));
}

async function fetchYesterdayViewCounts(
  articleIds: string[],
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (articleIds.length === 0) return map;
  const yesterday = tokyoYesterdayIso();
  const inList = articleIds.map(encodeURIComponent).join(",");
  const rows = await restSelect<DbDailyView>(
    `article_daily_views?select=article_id,view_count&view_date=eq.${yesterday}&article_id=in.(${inList})&order=article_id.asc`,
    0,
  );
  if (!rows) return map;
  for (const r of rows) {
    map.set(r.article_id, r.view_count ?? 0);
  }
  return map;
}

const STATUSES: AdminStatus[] = ["published", "draft", "unpublished", "failed"];

/** 一覧用（本文なし。一覧で body を取ると遷移が遅くなる） */
const LIST_SELECT_BASE =
  "id,slug,title,status,article_type,excerpt,seo_title,meta_description," +
  "char_count,view_count,revision_count,quality_layers_passed,quality_layers_total," +
  "failed_check_items,created_at,published_at,category:categories(slug,name)";
const LIST_SELECT = `${LIST_SELECT_BASE},article_goal`;

/** 編集画面用（本文あり） */
const DETAIL_SELECT = `${LIST_SELECT},body`;
const DETAIL_SELECT_BASE = `${LIST_SELECT_BASE},body`;

let articleGoalColumn: boolean | null = null;

async function selectAdminArticles(
  queryWithSelect: (select: string) => string,
): Promise<DbArticle[] | null> {
  if (articleGoalColumn !== false) {
    const withGoal = await restSelect<DbArticle>(queryWithSelect(LIST_SELECT), 0);
    if (withGoal) {
      articleGoalColumn = true;
      return withGoal;
    }
  }
  const base = await restSelect<DbArticle>(queryWithSelect(LIST_SELECT_BASE), 0);
  if (base) articleGoalColumn = false;
  return base;
}

function toAdmin(r: DbArticle, viewCountYesterday = 0): AdminArticle {
  const failedChecks = filterActiveFailedChecks(r.failed_check_items ?? []);
  const allPass = failedChecks.length === 0;
  const status = (STATUSES.includes(r.status as AdminStatus)
    ? r.status
    : "draft") as AdminStatus;
  return {
    id: r.id,
    slug: r.slug,
    title: r.title,
    categorySlug: r.category?.slug ?? "news",
    categoryName: r.category?.name ?? "未分類",
    articleType: r.article_type ?? "A",
    articleGoal: parseArticleGoal(r.article_goal),
    status,
    charCount: r.char_count ?? 0,
    viewCount: r.view_count ?? 0,
    viewCountYesterday,
    revisionCount: r.revision_count ?? 0,
    // 3層UIは廃止。互換のため同値で埋める
    quality: { layer1: allPass, layer2: allPass, layer3: allPass },
    failedChecks,
    excerpt: r.excerpt ?? "",
    body: r.body ?? "",
    firstDraftBody: r.body ?? "",
    seoTitle: r.seo_title ?? "",
    metaDescription: r.meta_description ?? "",
    tags: [],
    createdAt: r.created_at ?? "",
    publishedAt: r.published_at ? toTokyoDateIso(r.published_at) : null,
  };
}

export type FetchAdminArticlesOpts = {
  /** PostgREST の status フィルタ（例: "eq.published" / "neq.published"） */
  status?: string;
};

// 記事一覧をDBから取得。接続不可は null（呼び出し側でダミーへ）。
export async function fetchAdminArticles(
  opts: FetchAdminArticlesOpts = {},
): Promise<AdminArticle[] | null> {
  const statusFilter = opts.status
    ? `&status=${opts.status}`
    : "";
  const rows = await selectAdminArticles(
    (select) =>
      `articles?select=${select}${statusFilter}&order=created_at.desc,id.asc`,
  );
  if (!rows) return null;
  const yesterdayMap = await fetchYesterdayViewCounts(rows.map((r) => r.id));
  return rows.map((r) => toAdmin(r, yesterdayMap.get(r.id) ?? 0));
}

// 単一記事をIDで取得（編集画面用）。
export async function fetchAdminArticle(id: string): Promise<AdminArticle | null> {
  let rows: DbArticle[] | null = null;
  if (articleGoalColumn !== false) {
    rows = await restSelect<DbArticle>(
      `articles?select=${DETAIL_SELECT}&id=eq.${encodeURIComponent(id)}&limit=1`,
      0,
    );
    if (rows) articleGoalColumn = true;
  }
  if (!rows) {
    rows = await restSelect<DbArticle>(
      `articles?select=${DETAIL_SELECT_BASE}&id=eq.${encodeURIComponent(id)}&limit=1`,
      0,
    );
    if (rows) articleGoalColumn = false;
  }
  if (!rows || rows.length === 0) return null;
  const yesterdayMap = await fetchYesterdayViewCounts([rows[0].id]);
  return toAdmin(rows[0], yesterdayMap.get(rows[0].id) ?? 0);
}

export async function countPendingDrafts(): Promise<number> {
  const rows = await restSelect<{ id: string }>(
    "articles?select=id&status=eq.draft&order=id.asc",
    0,
  );
  return rows?.length ?? 0;
}
