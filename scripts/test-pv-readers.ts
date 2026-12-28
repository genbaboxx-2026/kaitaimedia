import { createReadTracker } from "../src/lib/analytics/read-tracker";
import { countUniqueVisitors, fromDbStats } from "../src/lib/admin/pv-readers";

let failed = 0;

function assert(name: string, ok: boolean, detail = ""): void {
  if (!ok) failed += 1;
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` ${detail}` : ""}`);
}

type Step = [seconds: number, visible: boolean, y: number];

/** 1つでも「読まれた」になった秒を返す。ならなければ null */
function readAt(steps: Step[], startVisible = true): number | null {
  const update = createReadTracker(0, startVisible);
  for (const [sec, visible, y] of steps) {
    if (update(sec * 1000, visible, y)) return sec;
  }
  return null;
}

const every = (
  from: number,
  to: number,
  y: (s: number) => number,
  visible = true,
): Step[] =>
  Array.from({ length: to - from + 1 }, (_, i) => [
    from + i,
    visible,
    y(from + i),
  ]);

assert("30秒表示・スクロールなしは数えない", readAt(every(1, 30, () => 0)) === null);
assert("スクロールあり・9秒で離脱は数えない", readAt(every(1, 9, (s) => s * 100)) === null);
assert("スクロールあり・10秒で数える", readAt(every(1, 30, (s) => s * 100)) === 10);
assert(
  "15秒後にはじめてスクロールしたら、その時点で数える",
  readAt(every(1, 30, (s) => (s >= 15 ? 400 : 0))) === 15,
);
assert(
  "再読み込みの位置復元だけでは数えない",
  readAt([[0.2, true, 0], [0.5, true, 2000], ...every(1, 30, () => 2000)]) === null,
);
assert(
  "わずかな揺れ（50px未満）では数えない",
  readAt(every(1, 30, (s) => (s % 2) * 30)) === null,
);
assert(
  "別タブに隠れている時間は足さない",
  readAt([
    ...every(1, 4, (s) => s * 100),
    [5, false, 400],
    ...every(6, 60, () => 400, false),
    [61, true, 400],
    ...every(62, 65, () => 400),
  ]) === null,
);
assert(
  "隠れた時間を除いて合計10秒で数える",
  readAt([
    ...every(1, 4, (s) => s * 100),
    [5, false, 400],
    [60, true, 400],
    ...every(61, 80, () => 400),
  ]) === 65,
);
assert(
  "裏で開いただけのタブは数えない",
  readAt(every(1, 60, (s) => s * 100, false), false) === null,
);

const rows = [
  { article_id: "a", view_date: "2026-12-28", visitor_key: "v1" },
  { article_id: "b", view_date: "2026-12-28", visitor_key: "v1" },
  { article_id: "a", view_date: "2026-12-28", visitor_key: "v2" },
  { article_id: "a", view_date: "2026-12-29", visitor_key: "v1" },
  { article_id: "draft", view_date: "2026-12-29", visitor_key: "v9" },
];
const uu = countUniqueVisitors(rows, new Set(["a", "b"]));
assert("1日のUUは記事をまたいで重複なし", uu.dailyUu["2026-12-28"] === 2);
assert("期間のUUは日をまたいで重複なし", uu.periodUu === 2);
assert("記事の期間UUも重複なし", uu.articleUu.a === 2 && uu.articleUu.b === 1);
assert("非公開の記事は入れない", uu.dailyUu["2026-12-29"] === 1);
assert("SQL適用前の読まれた数は0ではなく未集計", uu.reads === null);

const db = fromDbStats({
  period_uu: 2,
  daily_uu: { "2026-12-29": 2 },
  article_uu: { a: 2 },
  reads: [{ article_id: "a", view_date: "2026-12-29", n: 1 }],
});
assert("DB集計の読まれた数を記事・日で引ける", db.reads?.a["2026-12-29"] === 1);

if (failed > 0) {
  console.error(`FAILED ${failed}`);
  process.exit(1);
}
console.log("ALL PASS");
