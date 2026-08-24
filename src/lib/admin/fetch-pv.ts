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
};

export type PromoProduct = "bakusoq" | "ninkuboxx";

export type PromoClickRow = {
  product: PromoProduct;
  label: string;
  daily: Record<string, number>;
};

export type PvTableData = {
  /** 新しい日付が右（今日まで） */
  dates: string[];
  rows: PvArticleRow[];
  /** サイドバーPRバナークリック（テーブル未作成時は空） */
  promoClicks: PromoClickRow[];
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
}

interface DbPromoClick {
  product: string;
  click_date: string;
  click_count: number | null;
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

function buildDateRange(days: number, today = tokyoTodayIso()): string[] {
  const n = Math.max(1, Math.min(90, Math.floor(days)));
  const out: string[] = [];
  for (let i = n - 1; i >= 0; i -= 1) {
    out.push(addCalendarDays(today, -i));
  }
  return out;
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
    `promo_daily_clicks?select=product,click_date,click_count&click_date=gte.${from}&order=click_date.asc`,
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
 * 公開記事の日次PV表データ。
 * @param days 何日分さかのぼるか（既定 30、最大 90）
 */
export async function fetchPvTable(days = 30): Promise<PvTableData | null> {
  const dates = buildDateRange(days);
  const from = dates[0];

  const articles = await restSelect<DbArticle>(
    "articles?select=id,slug,title,view_count,category:categories(name)" +
      "&status=eq.published&order=view_count.desc.nullslast,published_at.desc.nullslast",
    0,
  );
  if (!articles) return null;

  const [dailyRows, promoClicks] = await Promise.all([
    restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count&view_date=gte.${from}&order=view_date.asc`,
      0,
    ),
    fetchPromoClickRows(from),
  ]);

  const byArticle = new Map<string, Record<string, number>>();
  for (const r of dailyRows ?? []) {
    const date = String(r.view_date).slice(0, 10);
    const map = byArticle.get(r.article_id) ?? {};
    map[date] = r.view_count ?? 0;
    byArticle.set(r.article_id, map);
  }

  const rows: PvArticleRow[] = articles.map((a) => ({
    id: a.id,
    slug: a.slug,
    title: a.title,
    categoryName: a.category?.name ?? "未分類",
    viewCount: a.view_count ?? 0,
    daily: byArticle.get(a.id) ?? {},
  }));

  rows.sort((a, b) => {
    const pa = dates.reduce((s, d) => s + (a.daily[d] ?? 0), 0);
    const pb = dates.reduce((s, d) => s + (b.daily[d] ?? 0), 0);
    if (pb !== pa) return pb - pa;
    return b.viewCount - a.viewCount;
  });

  return { dates, rows, promoClicks };
}
