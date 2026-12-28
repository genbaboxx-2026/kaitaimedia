import "server-only";
import { restSelect } from "@/lib/supabase/rest";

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
};

export type PromoProduct = "bakusoq" | "ninkuboxx";

export type PromoClickRow = {
  product: PromoProduct;
  label: string;
  daily: Record<string, number>;
};

export type PvTableData = {
  /** 新しい日付が右（今日まで）。計測開始〜今日の全日 */
  dates: string[];
  rows: PvArticleRow[];
  /** サイドバーPRバナークリック（テーブル未作成時は空） */
  promoClicks: PromoClickRow[];
  /** 日次データの最古日（表示用） */
  earliestDate: string;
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
}

interface DbDateOnly {
  view_date?: string;
  click_date?: string;
}

const PROMO_LABELS: Record<PromoProduct, string> = {
  bakusoq: "BAKUSOQ バナー",
  ninkuboxx: "NiNKU BOXX バナー",
};

function tokyoTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** 暦日 YYYY-MM-DD に日数を足す（タイムゾーンに依存しない） */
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
  // 安全上限: 約3年分
  for (let i = 0; i < 1100 && cur <= to; i += 1) {
    out.push(cur);
    cur = addCalendarDays(cur, 1);
  }
  return out;
}

async function fetchEarliestDate(today: string): Promise<string> {
  const [viewMin, promoMin] = await Promise.all([
    restSelect<DbDateOnly>(
      "article_daily_views?select=view_date&order=view_date.asc&limit=1",
      0,
    ),
    restSelect<DbDateOnly>(
      "promo_daily_clicks?select=click_date&order=click_date.asc&limit=1",
      0,
    ),
  ]);
  const candidates = [
    viewMin?.[0]?.view_date?.slice(0, 10),
    promoMin?.[0]?.click_date?.slice(0, 10),
  ].filter((d): d is string => Boolean(d));
  if (candidates.length === 0) {
    return addCalendarDays(today, -29);
  }
  return candidates.reduce((a, b) => (a < b ? a : b));
}

async function fetchPromoClickRows(from: string): Promise<PromoClickRow[]> {
  const empty: PromoClickRow[] = (
    Object.keys(PROMO_LABELS) as PromoProduct[]
  ).map((product) => ({
    product,
    label: PROMO_LABELS[product],
    daily: {},
  }));

  const rows = await restSelect<DbPromoClick>(
    `promo_daily_clicks?select=product,click_date,click_count&click_date=gte.${from}&order=click_date.asc&limit=20000`,
    0,
  );
  if (!rows) return empty;

  const byProduct = new Map<PromoProduct, Record<string, number>>();
  for (const r of rows) {
    const product = r.product as PromoProduct;
    if (!(product in PROMO_LABELS)) continue;
    const date = String(r.click_date).slice(0, 10);
    const map = byProduct.get(product) ?? {};
    map[date] = r.click_count ?? 0;
    byProduct.set(product, map);
  }

  return (Object.keys(PROMO_LABELS) as PromoProduct[]).map((product) => ({
    product,
    label: PROMO_LABELS[product],
    daily: byProduct.get(product) ?? {},
  }));
}

/**
 * 公開記事の日次PV/UU表データ（計測開始日〜今日の全期間を返す）。
 * UI側で 7/14/30/90/全て に切り出す。
 */
export async function fetchPvTable(): Promise<PvTableData | null> {
  const today = tokyoTodayIso();
  const earliestDate = await fetchEarliestDate(today);
  const dates = buildDateRangeInclusive(earliestDate, today);
  const from = dates[0] ?? today;

  const articles = await restSelect<DbArticle>(
    "articles?select=id,slug,title,view_count,category:categories(name)" +
      "&status=eq.published&order=view_count.desc.nullslast,published_at.desc.nullslast&limit=500",
    0,
  );
  if (!articles) return null;

  const [dailyRowsRaw, promoClicks] = await Promise.all([
    restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count,unique_count&view_date=gte.${from}&order=view_date.asc&limit=50000`,
      0,
    ),
    fetchPromoClickRows(from),
  ]);

  // unique_count 未マイグレーション時は PV のみでフォールバック
  const dailyRows =
    dailyRowsRaw ??
    (await restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count&view_date=gte.${from}&order=view_date.asc&limit=50000`,
      0,
    ));

  const byArticlePv = new Map<string, Record<string, number>>();
  const byArticleUu = new Map<string, Record<string, number>>();
  for (const r of dailyRows ?? []) {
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
  }));

  // 直近30日PVが多い順（同点は累計）
  const recent = dates.slice(-30);
  rows.sort((a, b) => {
    const pa = recent.reduce((s, d) => s + (a.daily[d] ?? 0), 0);
    const pb = recent.reduce((s, d) => s + (b.daily[d] ?? 0), 0);
    if (pb !== pa) return pb - pa;
    return b.viewCount - a.viewCount;
  });

  return { dates, rows, promoClicks, earliestDate: from };
}
