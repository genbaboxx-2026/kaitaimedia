import "server-only";
import { restSelect } from "@/lib/supabase/rest";
import {
  ARTICLE_GOAL_LABEL,
  parseArticleGoal,
  type ArticleGoal,
} from "@/lib/article-goal";
import { PROMO_TOP_SLUG } from "@/lib/promo/utm";

export type OutcomeMonth = string;

export type OutcomeArticleRow = {
  id: string;
  slug: string;
  title: string;
  goal: ArticleGoal | null;
  goalLabel: string;
  pv: number | null;
  banner: number | null;
  outbound: number | null;
};

export type OutcomeGoalRow = {
  key: string;
  label: string;
  pv: number | null;
  banner: number | null;
  outbound: number | null;
};

export type OutcomeTableData = {
  month: OutcomeMonth;
  months: OutcomeMonth[];
  pvStartDate: string | null;
  promoStartDate: string | null;
  promoTableReady: boolean;
  articles: OutcomeArticleRow[];
  goals: OutcomeGoalRow[];
  top: OutcomeGoalRow;
};

interface DbArticle {
  id: string;
  slug: string;
  title: string;
  article_goal?: string | null;
}

interface DbDailyView {
  article_id: string;
  view_date: string;
  view_count: number | null;
}

interface DbPromoDaily {
  event_date: string;
  article_slug: string;
  event_type: string;
  event_count: number | null;
}

interface DbDateOnly {
  view_date?: string;
  event_date?: string;
}

const GOAL_ORDER: { key: ArticleGoal | "unset"; label: string }[] = [
  { key: "deal", label: ARTICLE_GOAL_LABEL.deal },
  { key: "field", label: ARTICLE_GOAL_LABEL.field },
  { key: "people", label: ARTICLE_GOAL_LABEL.people },
  { key: "industry", label: ARTICLE_GOAL_LABEL.industry },
  { key: "unset", label: "未設定" },
];

function tokyoTodayIso(now = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

export function parseOutcomeMonth(raw: string | undefined): OutcomeMonth {
  if (raw && /^\d{4}-\d{2}$/.test(raw)) return raw;
  return tokyoTodayIso().slice(0, 7);
}

function monthStart(month: OutcomeMonth): string {
  return `${month}-01`;
}

function monthEnd(month: OutcomeMonth): string {
  const [y, m] = month.split("-").map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return `${month}-${String(last).padStart(2, "0")}`;
}

function addMonths(month: OutcomeMonth, delta: number): OutcomeMonth {
  const [y, m] = month.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1 + delta, 1));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  return `${yy}-${mm}`;
}

function monthList(fromMonth: OutcomeMonth, toMonth: OutcomeMonth): OutcomeMonth[] {
  const out: OutcomeMonth[] = [];
  let cur = fromMonth;
  for (let i = 0; i < 120 && cur <= toMonth; i += 1) {
    out.push(cur);
    cur = addMonths(cur, 1);
  }
  return out;
}

function metricForMonth(
  month: OutcomeMonth,
  startDate: string | null,
  value: number,
): number | null {
  if (!startDate) return null;
  if (monthEnd(month) < startDate) return null;
  return value;
}

async function fetchMinDate(
  path: string,
  field: "view_date" | "event_date",
): Promise<string | null | undefined> {
  const rows = await restSelect<DbDateOnly>(path, 0);
  if (!rows) return undefined;
  const raw = rows[0]?.[field];
  return raw ? String(raw).slice(0, 10) : null;
}

export async function fetchOutcomeTable(
  monthRaw: string | undefined,
): Promise<OutcomeTableData | null> {
  const month = parseOutcomeMonth(monthRaw);
  const today = tokyoTodayIso();
  const from = monthStart(month);
  const to = monthEnd(month) < today ? monthEnd(month) : today;

  const articles = await restSelect<DbArticle>(
    "articles?select=id,slug,title,article_goal&status=eq.published&order=published_at.desc.nullslast,id.asc",
    0,
  );
  if (!articles) return null;

  const pvStart = await fetchMinDate(
    "article_daily_views?select=view_date&order=view_date.asc,article_id.asc&limit=1",
    "view_date",
  );
  if (pvStart === undefined) return null;

  const promoStartFetched = await fetchMinDate(
    "article_promo_daily?select=event_date&order=event_date.asc,article_slug.asc&limit=1",
    "event_date",
  );
  const promoTableReady = promoStartFetched !== undefined;
  const promoStartDate = promoTableReady ? promoStartFetched : null;

  const dailyViews =
    (await restSelect<DbDailyView>(
      `article_daily_views?select=article_id,view_date,view_count&view_date=gte.${from}&view_date=lte.${to}&order=view_date.asc,article_id.asc`,
      0,
    )) ?? [];

  const promoRows = promoTableReady
    ? ((await restSelect<DbPromoDaily>(
        `article_promo_daily?select=event_date,article_slug,event_type,event_count&event_date=gte.${from}&event_date=lte.${to}&order=event_date.asc,article_slug.asc`,
        0,
      )) ?? [])
    : [];

  const pvByArticle = new Map<string, number>();
  for (const row of dailyViews) {
    const date = String(row.view_date).slice(0, 10);
    if (pvStart && date < pvStart) continue;
    pvByArticle.set(
      row.article_id,
      (pvByArticle.get(row.article_id) ?? 0) + (row.view_count ?? 0),
    );
  }

  const bannerBySlug = new Map<string, number>();
  const outboundBySlug = new Map<string, number>();
  for (const row of promoRows) {
    const date = String(row.event_date).slice(0, 10);
    if (promoStartDate && date < promoStartDate) continue;
    const slug = row.article_slug;
    const count = row.event_count ?? 0;
    if (row.event_type === "outbound") {
      outboundBySlug.set(slug, (outboundBySlug.get(slug) ?? 0) + count);
    } else if (row.event_type === "banner") {
      bannerBySlug.set(slug, (bannerBySlug.get(slug) ?? 0) + count);
    }
  }

  const articleRows: OutcomeArticleRow[] = articles.map((article) => {
    const goal = parseArticleGoal(article.article_goal);
    return {
      id: article.id,
      slug: article.slug,
      title: article.title,
      goal,
      goalLabel: goal ? ARTICLE_GOAL_LABEL[goal] : "未設定",
      pv: metricForMonth(month, pvStart, pvByArticle.get(article.id) ?? 0),
      banner: metricForMonth(
        month,
        promoStartDate,
        bannerBySlug.get(article.slug) ?? 0,
      ),
      outbound: metricForMonth(
        month,
        promoStartDate,
        outboundBySlug.get(article.slug) ?? 0,
      ),
    };
  });

  articleRows.sort((a, b) => {
    const pa = a.pv ?? -1;
    const pb = b.pv ?? -1;
    if (pb !== pa) return pb - pa;
    return a.title.localeCompare(b.title, "ja");
  });

  const goals: OutcomeGoalRow[] = GOAL_ORDER.map((goal) => {
    const members = articleRows.filter((row) =>
      goal.key === "unset" ? row.goal == null : row.goal === goal.key,
    );
    return {
      key: goal.key,
      label: goal.label,
      pv: metricForMonth(
        month,
        pvStart,
        members.reduce((s, row) => s + (pvByArticle.get(row.id) ?? 0), 0),
      ),
      banner: metricForMonth(
        month,
        promoStartDate,
        members.reduce((s, row) => s + (bannerBySlug.get(row.slug) ?? 0), 0),
      ),
      outbound: metricForMonth(
        month,
        promoStartDate,
        members.reduce((s, row) => s + (outboundBySlug.get(row.slug) ?? 0), 0),
      ),
    };
  }).filter(
    (row) => row.key !== "unset" || articleRows.some((a) => a.goal == null),
  );

  const top: OutcomeGoalRow = {
    key: "top",
    label: "トップ",
    pv: null,
    banner: metricForMonth(
      month,
      promoStartDate,
      bannerBySlug.get(PROMO_TOP_SLUG) ?? 0,
    ),
    outbound: metricForMonth(
      month,
      promoStartDate,
      outboundBySlug.get(PROMO_TOP_SLUG) ?? 0,
    ),
  };

  const earliest = [pvStart, promoStartDate]
    .filter((d): d is string => Boolean(d))
    .sort()[0];
  const firstMonth = earliest ? earliest.slice(0, 7) : month;
  const months = monthList(firstMonth < month ? firstMonth : month, today.slice(0, 7));

  return {
    month,
    months: months.length > 0 ? months : [month],
    pvStartDate: pvStart,
    promoStartDate,
    promoTableReady,
    articles: articleRows,
    goals,
    top,
  };
}
