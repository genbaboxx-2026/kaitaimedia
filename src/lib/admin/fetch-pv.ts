import "server-only";
import { restRpc, restSelect } from "@/lib/supabase/rest";
import {
  countUniqueVisitors,
  fromDbStats,
  type DbReaderStats,
  type DbVisitorRow,
  type ReaderStats,
} from "@/lib/admin/pv-readers";

export type PvPeriod = 7 | 14 | 30 | 90 | "all";

export type PvArticleRow = {
  id: string;
  slug: string;
  title: string;
  categoryName: string;
  /** 累計PV */
  viewCount: number;
  /** YYYY-MM-DD → その日のPV */
  daily: Record<string, number>;
  /** YYYY-MM-DD → その日のUU（計測開始前は0） */
  dailyUu: Record<string, number>;
  /** 期間内にこの記事へ来たブラウザの数（重複なし） */
  periodUu: number;
  /** YYYY-MM-DD → その日の読まれた数 */
  dailyReads: Record<string, number>;
};

export type PromoProduct = "bakusoq" | "ninkuboxx";
export type PromoPlacement = "sidebar" | "body" | "footer";

export type PromoClickRow = {
  product: PromoProduct;
  placement: PromoPlacement | "all";
  label: string;
  daily: Record<string, number>;
};

export type PvTableData = {
  dates: string[];
  rows: PvArticleRow[];
  /** YYYY-MM-DD → その日に来たブラウザの数（記事をまたいで重複なし） */
  dailyUuTotal: Record<string, number>;
  /** 期間内に来たブラウザの数（重複なし） */
  periodUuTotal: number;
  /** 読まれた数を集計できるか（計測用SQLの適用後に true） */
  readsAvailable: boolean;
  promoClicks: PromoClickRow[];
  earliestDate: string;
  period: PvPeriod;
};

interface DbArticle {
  id: string;
  slug: string;
  title: string;
  view_count: number | null;
  category: { name: string } | null;
}

interface DbDailyView {
  article_id: string;
  view_date: string;
  view_count: number | null;
  unique_count: number | null;
}

interface DbPromoClick {
  product: string;
  click_date: string;
  click_count: number | null;
  placement?: string | null;
}

interface DbDateOnly {
  view_date?: string;
  click_date?: string;
}

const PROMO_LABELS: Record<PromoProduct, string> = {
  bakusoq: "BAKUSOQ",
  ninkuboxx: "NiNKU BOXX",
};

const PLACEMENT_LABELS: Record<PromoPlacement, string> = {
  sidebar: "サイドバー",
  body: "本文中",
  footer: "本文末",
};

export function parsePvPeriod(raw: string | undefined): PvPeriod {
  if (raw === "all") return "all";
  const n = Number(raw);
  if (n === 7 || n === 14 || n === 30 || n === 90) return n;
  return 14;
}

function tokyoTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function addCalendarDays(iso: string, delta: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + delta));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

function buildDateRangeInclusive(from: string, to: string): string[] {
  if (from > to) return [to];
  const out: string[] = [];
  let cur = from;
  for (let i = 0; i < 1100 && cur <= to; i += 1) {
    out.push(cur);
    cur = addCalendarDays(cur, 1);
  }
  return out;
}

async function fetchEarliestDate(today: string): Promise<string | null> {
  const [viewMin, promoMin] = await Promise.all([
    restSelect<DbDateOnly>(
      "article_daily_views?select=view_date&order=view_date.asc,article_id.asc&limit=1",
      0,
    ),
    restSelect<DbDateOnly>(
      "promo_daily_clicks?select=click_date&order=click_date.asc,product.asc&limit=1",
      0,
    ),
  ]);
  if (!viewMin || !promoMin) return null;
  const candidates = [
    viewMin[0]?.view_date?.slice(0, 10),
    promoMin[0]?.click_date?.slice(0, 10),
  ].filter((d): d is string => Boolean(d));
  if (candidates.length === 0) {
    return addCalendarDays(today, -29);
  }
  return candidates.reduce((a, b) => (a < b ? a : b));
}

function emptyPromoRows(withPlacement: boolean): PromoClickRow[] {
  const products = Object.keys(PROMO_LABELS) as PromoProduct[];
  if (!withPlacement) {
    return products.map((product) => ({
      product,
      placement: "all" as const,
      label: `${PROMO_LABELS[product]} バナー`,
      daily: {},
    }));
  }
  const placements: PromoPlacement[] = ["sidebar", "body", "footer"];
  const rows: PromoClickRow[] = [];
  for (const product of products) {
    for (const placement of placements) {
      rows.push({
        product,
        placement,
        label: `${PROMO_LABELS[product]}（${PLACEMENT_LABELS[placement]}）`,
        daily: {},
      });
    }
  }
  return rows;
}

async function fetchPromoClickRows(
  from: string,
): Promise<PromoClickRow[] | null> {
  const placed = await restSelect<DbPromoClick>(
    `promo_daily_clicks?select=product,click_date,click_count,placement&click_date=gte.${from}&order=click_date.asc,product.asc,placement.asc`,
    0,
  );
  if (placed) {
    const byKey = new Map<string, Record<string, number>>();
    for (const r of placed) {
      const product = r.product as PromoProduct;
      if (!(product in PROMO_LABELS)) continue;
      const placement = (
        r.placement === "body" || r.placement === "footer"
          ? r.placement
          : "sidebar"
      ) as PromoPlacement;
      const key = `${product}:${placement}`;
      const date = String(r.click_date).slice(0, 10);
      const map = byKey.get(key) ?? {};
      map[date] = (map[date] ?? 0) + (r.click_count ?? 0);
      byKey.set(key, map);
    }
    return emptyPromoRows(true).map((row) => ({
      ...row,
      daily: byKey.get(`${row.product}:${row.placement}`) ?? {},
    }));
  }

  const rows = await restSelect<DbPromoClick>(
    `promo_daily_clicks?select=product,click_date,click_count&click_date=gte.${from}&order=click_date.asc,product.asc`,
    0,
  );
  const empty = emptyPromoRows(false);
  if (!rows) return null;

  const byProduct = new Map<PromoProduct, Record<string, number>>();
  for (const r of rows) {
    const product = r.product as PromoProduct;
    if (!(product in PROMO_LABELS)) continue;
    const date = String(r.click_date).slice(0, 10);
    const map = byProduct.get(product) ?? {};
    map[date] = (map[date] ?? 0) + (r.click_count ?? 0);
    byProduct.set(product, map);
  }

  return empty.map((row) => ({
    ...row,
    daily: byProduct.get(row.product) ?? {},
  }));
}

async function fetchReaderStats(
  from: string,
  to: string,
  publishedIds: ReadonlySet<string>,
): Promise<ReaderStats | null> {
  const stats = await restRpc<DbReaderStats>("get_pv_reader_stats", {
    p_from: from,
    p_to: to,
  });
  if (stats) return fromDbStats(stats);

  const visitors = await restSelect<DbVisitorRow>(
    `article_daily_visitors?select=article_id,view_date,visitor_key&view_date=gte.${from}&view_date=lte.${to}&order=view_date.asc,article_id.asc,visitor_key.asc`,
    0,
  );
  return visitors ? countUniqueVisitors(visitors, publishedIds) : null;
}

/**
 * 公開記事の日次PV/UU表。
 * 7/14/30/90 は DB 側で期間を絞る。all は計測開始日〜今日。
 */
export async function fetchPvTable(
  period: PvPeriod = 14,
): Promise<PvTableData | null> {
  const today = tokyoTodayIso();
  const earliestDate = await fetchEarliestDate(today);
  if (!earliestDate) return null;
  const from =
    period === "all" ? earliestDate : addCalendarDays(today, -(period - 1));
  const rangeFrom = from < earliestDate ? earliestDate : from;
  const dates = buildDateRangeInclusive(rangeFrom, today);

  const articles = await restSelect<DbArticle>(
    "articles?select=id,slug,title,view_count,category:categories(name)" +
      "&status=eq.published&order=view_count.desc.nullslast,published_at.desc.nullslast,id.asc",
    0,
  );
  if (!articles) return null;

  const [dailyRowsRaw, promoClicks, readers] = await Promise.all([
    restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count,unique_count&view_date=gte.${rangeFrom}&view_date=lte.${today}&order=view_date.asc,article_id.asc`,
      0,
    ),
    fetchPromoClickRows(rangeFrom),
    fetchReaderStats(rangeFrom, today, new Set(articles.map((a) => a.id))),
  ]);
  if (!promoClicks || !readers) return null;

  const dailyRows =
    dailyRowsRaw ??
    (await restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count&view_date=gte.${rangeFrom}&view_date=lte.${today}&order=view_date.asc,article_id.asc`,
      0,
    ));
  if (!dailyRows) return null;

  const byArticlePv = new Map<string, Record<string, number>>();
  const byArticleUu = new Map<string, Record<string, number>>();
  for (const r of dailyRows) {
    const date = String(r.view_date).slice(0, 10);
    const pvMap = byArticlePv.get(r.article_id) ?? {};
    pvMap[date] = r.view_count ?? 0;
    byArticlePv.set(r.article_id, pvMap);
    const uuMap = byArticleUu.get(r.article_id) ?? {};
    uuMap[date] = r.unique_count ?? 0;
    byArticleUu.set(r.article_id, uuMap);
  }

  const rows: PvArticleRow[] = articles.map((a) => ({
    id: a.id,
    slug: a.slug,
    title: a.title,
    categoryName: a.category?.name ?? "未分類",
    viewCount: a.view_count ?? 0,
    daily: byArticlePv.get(a.id) ?? {},
    dailyUu: byArticleUu.get(a.id) ?? {},
    periodUu: readers.articleUu[a.id] ?? 0,
    dailyReads: readers.reads?.[a.id] ?? {},
  }));

  rows.sort((a, b) => {
    const pa = dates.reduce((s, d) => s + (a.daily[d] ?? 0), 0);
    const pb = dates.reduce((s, d) => s + (b.daily[d] ?? 0), 0);
    if (pb !== pa) return pb - pa;
    return b.viewCount - a.viewCount;
  });

  return {
    dates,
    rows,
    dailyUuTotal: readers.dailyUu,
    periodUuTotal: readers.periodUu,
    readsAvailable: readers.reads !== null,
    promoClicks,
    earliestDate,
    period,
  };
}
