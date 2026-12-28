/** ISO日時を Asia/Tokyo の暦日 YYYY-MM-DD にする。日付のみならそのまま。 */
export function toTokyoDateIso(iso: string): string {
  const dateOnly = /^(\d{4}-\d{2}-\d{2})/.exec(iso.trim());
  if (dateOnly && iso.trim().length === 10) return dateOnly[1];
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return dateOnly?.[1] ?? iso.slice(0, 10);
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(d);
}

// 日付文字列 (YYYY-MM-DD) を「YYYY年M月D日」に整形する。
// Date を介さず文字列処理するため、タイムゾーンやロケールに依存しない。
export function formatJaDate(iso: string): string {
  const normalized = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? iso : toTokyoDateIso(iso);
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(normalized);
  if (!m) return iso;
  const [, y, mo, d] = m;
  return `${y}年${Number(mo)}月${Number(d)}日`;
}

/** ISO日時を「YYYY年M月D日 HH:MM」（Asia/Tokyo）に整形する。日付のみなら formatJaDate にフォールバック。 */
export function formatJaDateTime(iso: string): string {
  if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return formatJaDate(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(d);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour").padStart(2, "0");
  const minute = get("minute").padStart(2, "0");
  return `${get("year")}年${get("month")}月${get("day")}日 ${hour}:${minute}`;
}

const WEEKDAYS = ["日", "月", "火", "水", "木", "金", "土"] as const;

/** フィード見出し用「M月D日(曜)」（Asia/Tokyo） */
export function formatFeedDate(date: Date = new Date()): string {
  const parts = new Intl.DateTimeFormat("ja-JP", {
    timeZone: "Asia/Tokyo",
    month: "numeric",
    day: "numeric",
    weekday: "short",
  }).formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const wd = get("weekday").replace("曜日", "");
  return `${get("month")}月${get("day")}日(${wd || WEEKDAYS[date.getDay()]})`;
}

/**
 * 公開日からの経過表示（NewsPicks風）。
 * 入力は YYYY-MM-DD または ISO日時。当日は「今日」、それ以外は「N日前」。
 */
export function formatRelativeJa(iso: string, now: Date = new Date()): string {
  const pubIso = toTokyoDateIso(iso);
  const todayIso = toTokyoDateIso(now.toISOString());
  const [py, pm, pd] = pubIso.split("-").map(Number);
  const [ty, tm, td] = todayIso.split("-").map(Number);
  if (!py || !pm || !pd || !ty || !tm || !td) return iso;
  const pubDay = Date.UTC(py, pm - 1, pd);
  const today = Date.UTC(ty, tm - 1, td);
  const diffDays = Math.round((today - pubDay) / (24 * 60 * 60 * 1000));
  if (diffDays <= 0) return "今日";
  if (diffDays === 1) return "1日前";
  if (diffDays < 30) return `${diffDays}日前`;
  return formatJaDate(pubIso);
}
