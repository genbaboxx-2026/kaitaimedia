/** get_pv_reader_stats の戻り値 */
export type DbReaderStats = {
  period_uu: number;
  daily_uu: Record<string, number>;
  article_uu: Record<string, number>;
  reads: { article_id: string; view_date: string; n: number }[];
};

export type DbVisitorRow = {
  article_id: string;
  view_date: string;
  visitor_key: string;
};

export type ReaderStats = {
  periodUu: number;
  dailyUu: Record<string, number>;
  articleUu: Record<string, number>;
  /** 記事ID → 日付 → 読まれた数。計測用SQLの適用前は null */
  reads: Record<string, Record<string, number>> | null;
};

export function fromDbStats(db: DbReaderStats): ReaderStats {
  const reads: Record<string, Record<string, number>> = {};
  for (const r of db.reads) {
    (reads[r.article_id] ??= {})[r.view_date.slice(0, 10)] = r.n;
  }
  return {
    periodUu: db.period_uu,
    dailyUu: db.daily_uu,
    articleUu: db.article_uu,
    reads,
  };
}

/** 集計用SQLの適用前に、訪問行から重複なしのUUを数える。 */
export function countUniqueVisitors(
  rows: DbVisitorRow[],
  publishedIds: ReadonlySet<string>,
): ReaderStats {
  const period = new Set<string>();
  const byDate = new Map<string, Set<string>>();
  const byArticle = new Map<string, Set<string>>();
  const add = (map: Map<string, Set<string>>, key: string, visitor: string) => {
    const set = map.get(key) ?? new Set<string>();
    set.add(visitor);
    map.set(key, set);
  };
  for (const r of rows) {
    if (!publishedIds.has(r.article_id)) continue;
    period.add(r.visitor_key);
    add(byDate, r.view_date.slice(0, 10), r.visitor_key);
    add(byArticle, r.article_id, r.visitor_key);
  }
  const sizes = (map: Map<string, Set<string>>) =>
    Object.fromEntries([...map].map(([k, set]) => [k, set.size]));
  return {
    periodUu: period.size,
    dailyUu: sizes(byDate),
    articleUu: sizes(byArticle),
    reads: null,
  };
}
