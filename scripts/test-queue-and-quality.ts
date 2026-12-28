import { CONFIRMED_THEMES } from "../src/lib/generation/confirmed-themes";
import {
  blockedThemeReason,
  industrySkipToNextGoal,
  pickNextQueuedCandidate,
  queuedThemesForGoal,
  shouldAdvanceGoalCursor,
} from "../src/lib/generation/queue-select";
import { findAiWorkTextHits } from "../src/lib/quality/layer1";
import {
  appendIndustrySource,
  formatIndustrySourceLine,
  isAllowedMlitUrl,
  stripTrailingIndustrySource,
} from "../src/lib/generation/industry-page";
import { detectNumbers } from "../src/lib/number-detection";
import { isBlockedTheme } from "../src/lib/generation/theme-policy";

let failed = 0;
function assert(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
  if (!ok) failed += 1;
}

const queue = [
  { id: "1", title: "現場の手順", article_goal: "field" },
  { id: "2", title: "見積の属人化をなくす判断の分け方", article_goal: "deal" },
  { id: "3", title: "建設業許可の要件", article_goal: "deal" },
  { id: "4", title: "単価マスタの作り方と更新ルール", article_goal: "deal" },
];

const dealOnly = queuedThemesForGoal(queue, "deal");
assert(
  "キューはその回の型だけ",
  dealOnly.map((t) => t.id).join(",") === "2,3,4",
  dealOnly.map((t) => t.id).join(","),
);

assert(
  "品質合格なら次の型へ",
  shouldAdvanceGoalCursor({ qualityPassed: true }) === true,
);
assert(
  "品質不合格では進まない",
  shouldAdvanceGoalCursor({ qualityPassed: false }) === false,
);
assert(
  "業界材料なしなら次の型へ",
  shouldAdvanceGoalCursor({ skipToNextGoal: true }) === true,
);
assert(
  "業界の発表が3件とも重複または対象外なら次の型へ",
  industrySkipToNextGoal({ tried: 3, accepted: false }) === true &&
    shouldAdvanceGoalCursor({
      skipToNextGoal: industrySkipToNextGoal({ tried: 3, accepted: false }),
    }) === true,
);
assert(
  "業界で使える発表があれば次の型へ進める印は付けない",
  industrySkipToNextGoal({ tried: 1, accepted: true }) === false,
);
assert(
  "生成しただけでは進まない",
  shouldAdvanceGoalCursor({}) === false,
);

const excluded = new Set<string>();
const first = pickNextQueuedCandidate(queue, "deal", excluded);
assert("最初の商談候補", first?.id === "2", first?.id);

const blocked = blockedThemeReason("建設業許可の要件", "law");
assert("対象外テーマに理由が付く", Boolean(blocked), blocked ?? "");
excluded.add("3");
excluded.add("2");
const next = pickNextQueuedCandidate(queue, "deal", excluded);
assert("除外後は同じ回で次候補", next?.id === "4", next?.id);

assert(
  "業界材料の対象外語を除外",
  isBlockedTheme("アスベスト調査の結果について", "industry") === true,
);

const patterns = [
  "以下のように修正します",
  "修正しました。以下",
  "ご指摘を踏まえ",
  "承知しました。",
];
assert(
  "単語だけでは不合格にしない",
  findAiWorkTextHits("この修正版では承知しましたと修正しました。", patterns)
    .length === 0,
);
assert(
  "段落冒頭の作業文は検出",
  findAiWorkTextHits("以下のように修正します\n本文です。", patterns).includes(
    "以下のように修正します",
  ),
);
assert(
  "文中の承知しましたは対象外",
  findAiWorkTextHits("現場では承知しました。と返すことがある。", patterns)
    .length === 0,
);

const source = formatIndustrySourceLine({
  title: "建設リサイクルの推進について",
  publishedAt: "2026-12-01",
  url: "https://www.mlit.go.jp/example",
});
assert(
  "出典行の形式",
  source ===
    "出典：国土交通省ウェブサイト（建設リサイクルの推進について、2026年12月1日、https://www.mlit.go.jp/example）をもとに解体ナレッジ編集部が作成",
  source,
);
const withSource = appendIndustrySource("本文です。", source);
assert("出典は末尾に付く", withSource.trim().endsWith(source));

assert("確定8テーマがある", CONFIRMED_THEMES.length === 8);

assert(
  "国交省のwwwは本文取得を許可",
  isAllowedMlitUrl("https://www.mlit.go.jp/report/press/example.html") === true,
);
assert(
  "国交省のapexは本文取得を許可",
  isAllowedMlitUrl("https://mlit.go.jp/report/press/example.html") === true,
);
assert(
  "国交省以外は本文取得しない",
  isAllowedMlitUrl("https://example.com/mlit.go.jp") === false,
);
assert(
  "似たホストは本文取得しない",
  isAllowedMlitUrl("https://www.mlit.go.jp.example.com/x") === false,
);

const sourceBody = appendIndustrySource("本文です。作業の手順を書く。", source);
const stripped = stripTrailingIndustrySource(sourceBody);
assert("出典行を外すと本文だけ残る", stripped === "本文です。作業の手順を書く。", stripped);
assert(
  "出典行のURLは数値チェック対象外にできる",
  detectNumbers(stripped).length === 0,
);
assert(
  "出典行を残すとURLが含まれる",
  sourceBody.includes("https://www.mlit.go.jp/example"),
);

if (failed > 0) {
  console.error(`FAILED ${failed}`);
  process.exit(1);
}
console.log("PASS");
