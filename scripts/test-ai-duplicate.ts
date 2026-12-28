/**
 * 重複判定のAIテスト。本番DBへは書き込まない（記事・設定の読み取りのみ）。
 * 本番と同じく、自分自身を除いた既存一覧と比べ、本番のモデルを使う。
 *   npx tsx scripts/test-ai-duplicate.ts
 */
import { readFileSync } from "node:fs";
import { loadEnvLocal } from "./load-env-local";
import { judgeSubjectDuplicate } from "../src/lib/generation/ai-duplicate";
import { CONFIRMED_THEMES } from "../src/lib/generation/confirmed-themes";

loadEnvLocal();

const DUPLICATE_PAIRS: [number, number][] = [
  [23, 28],
  [23, 37],
  [43, 47],
  [43, 64],
  [43, 68],
  [42, 36],
  [56, 57],
  [56, 58],
  [56, 60],
  [44, 38],
  [45, 40],
  [48, 52],
  [59, 65],
  [51, 41],
  [55, 53],
  [62, 67],
];

const NON_DUPLICATE_PAIRS: [number, number][] = [
  [5, 54],
  [20, 21],
  [48, 59],
  [7, 32],
];

const EXTRA_DUPLICATES: { title: string; keyword: string }[] = [
  { title: "解体会社の面接で現場に合う人を見抜く質問集", keyword: "解体 面接 質問" },
  { title: "重機オペレーターを一人前に育てる段階と教え方", keyword: "解体 重機オペレーター 育成" },
  { title: "解体工事の騒音と振動を抑えて苦情を減らす手順", keyword: "解体 騒音 振動 苦情" },
  { title: "若手が辞めない解体会社の職場づくり", keyword: "解体 若手 定着" },
  { title: "日報の記録から解体工事の原価を管理する方法", keyword: "解体 日報 原価" },
  { title: "多能工を育てて人手不足の現場を回す体制", keyword: "解体 多能工 人手不足" },
];

const ASSUMED_PUBLISHED_DUPLICATES: { title: string; keyword: string }[] = [
  { title: "見積もり作成が遅くなる理由と早くする手順", keyword: "解体 見積もり 時間" },
  { title: "単価表の作り方と見直しのルール", keyword: "解体 単価表" },
];

const EXTRA_NON_DUPLICATES: { title: string; keyword: string }[] = [
  { title: "見積提出後の失注理由を記録して次に生かす方法", keyword: "解体 失注理由 記録" },
  { title: "重機の回送費を見積もりに入れる考え方", keyword: "解体 回送費 見積もり" },
  { title: "解体現場の熱中症対策の段取り", keyword: "解体 熱中症 対策" },
  { title: "工事写真の撮り方と整理のルール", keyword: "解体 工事写真 整理" },
];

interface ArticleRow {
  title: string;
  tags: string[] | null;
}

interface ThemeRow {
  title: string;
  target_keyword: string | null;
}

interface Ref {
  title: string;
  keyword: string;
}

function loadPromptFromSql(): string {
  const sql = readFileSync(
    "supabase/migrations/20261228000005_article_goal_round1_fix.sql",
    "utf8",
  );
  const m = /\$prompt\$([\s\S]*?)\$prompt\$/.exec(sql);
  if (!m) throw new Error("SQLから重複判定プロンプトを読めませんでした");
  return m[1].trim();
}

function creds(): { url: string; key: string } {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase の読み取り設定がありません");
  return { url: url.replace(/\/$/, ""), key };
}

async function restGet<T>(path: string): Promise<T[]> {
  const { url, key } = creds();
  const res = await fetch(`${url}/rest/v1/${path}`, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
    },
  });
  if (!res.ok) throw new Error(`取得に失敗: ${path} ${res.status}`);
  return (await res.json()) as T[];
}

function keywordOf(row: ArticleRow): string {
  return (row.tags ?? []).filter(Boolean).join(" ");
}

function withoutSelf(existing: Ref[], title: string): Ref[] {
  const self = title.trim();
  return existing.filter((row) => row.title.trim() !== self);
}

async function loadProductionModel(): Promise<string> {
  const rows = await restGet<{ value: string | null }>(
    "settings?select=value&key=eq.ai_model&limit=1",
  );
  const model = rows[0]?.value?.trim() ?? "";
  if (!model) throw new Error("本番の ai_model を取得できませんでした");
  return model;
}

async function judgeOrError(input: {
  title: string;
  keyword: string;
  existing: Ref[];
  prompt: string;
  model: string;
}): Promise<{ duplicate: boolean; matchedTitle: string; reason: string }> {
  try {
    return await judgeSubjectDuplicate(input);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { duplicate: false, matchedTitle: "", reason: `判定失敗: ${msg}` };
  }
}

async function main(): Promise<void> {
  const prompt = loadPromptFromSql();
  const published = await restGet<ArticleRow>(
    "articles?select=title,tags&status=eq.published&order=published_at.asc.nullslast,created_at.asc",
  );
  if (published.length < 71) {
    throw new Error(`公開記事が71本未満です（${published.length}）`);
  }
  const allArticles = await restGet<ArticleRow>(
    "articles?select=title,tags&order=id.asc",
  );
  const themes = await restGet<ThemeRow>(
    "themes?select=title,target_keyword&order=id.asc",
  );
  const existingAll: Ref[] = [
    ...allArticles.map((row) => ({
      title: row.title,
      keyword: keywordOf(row),
    })),
    ...themes.map((row) => ({
      title: row.title,
      keyword: row.target_keyword?.trim() ?? "",
    })),
  ].filter((row) => row.title.trim());

  const model = await loadProductionModel();
  console.log(`model: ${model}`);
  console.log(`published: ${published.length}`);
  console.log(`existing: ${existingAll.length}`);
  console.log("compare: 自分自身を除いた既存一覧");

  let detected = 0;
  let judgeErrors = 0;
  const duplicateTotal = 24;
  const noteError = (reason: string) => {
    if (reason.startsWith("判定失敗:")) judgeErrors += 1;
  };

  console.log("\n## 重複と判定すべき組（既存一覧と比較）");
  for (const [a, b] of DUPLICATE_PAIRS) {
    const left = published[a - 1];
    const right = published[b - 1];
    const judged = await judgeOrError({
      title: left.title,
      keyword: keywordOf(left),
      existing: withoutSelf(existingAll, left.title),
      prompt,
      model,
    });
    const ok = judged.duplicate;
    if (ok) detected += 1;
    noteError(judged.reason);
    console.log(
      `${ok ? "検出" : "漏れ"} ${a}-${b} | ${left.title} ⇔ ${right.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  console.log("\n## 追加の重複テーマ");
  for (const item of EXTRA_DUPLICATES) {
    const judged = await judgeOrError({
      title: item.title,
      keyword: item.keyword,
      existing: existingAll,
      prompt,
      model,
    });
    const ok = judged.duplicate;
    if (ok) detected += 1;
    noteError(judged.reason);
    console.log(
      `${ok ? "検出" : "漏れ"} ${item.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  const assumedExisting: Ref[] = [
    ...existingAll,
    ...CONFIRMED_THEMES.map((theme) => ({
      title: theme.title,
      keyword: theme.targetKeyword,
    })),
  ];
  console.log("\n## 8テーマを公開済みと仮定した重複");
  for (const item of ASSUMED_PUBLISHED_DUPLICATES) {
    const judged = await judgeOrError({
      title: item.title,
      keyword: item.keyword,
      existing: assumedExisting,
      prompt,
      model,
    });
    const ok = judged.duplicate;
    if (ok) detected += 1;
    noteError(judged.reason);
    console.log(
      `${ok ? "検出" : "漏れ"} ${item.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  let otherFalsePos = 0;
  console.log("\n## 重複にしない組（既存一覧と比較）");
  for (const [a, b] of NON_DUPLICATE_PAIRS) {
    const left = published[a - 1];
    const right = published[b - 1];
    const judged = await judgeOrError({
      title: left.title,
      keyword: keywordOf(left),
      existing: withoutSelf(existingAll, left.title),
      prompt,
      model,
    });
    const failed = judged.reason.startsWith("判定失敗:");
    const bad = judged.duplicate;
    if (bad) otherFalsePos += 1;
    noteError(judged.reason);
    console.log(
      `${failed ? "判定失敗" : bad ? "誤判定" : "非重複"} ${a}-${b} | ${left.title} ⇔ ${right.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  console.log("\n## 追加の非重複テーマ");
  for (const item of EXTRA_NON_DUPLICATES) {
    const judged = await judgeOrError({
      title: item.title,
      keyword: item.keyword,
      existing: existingAll,
      prompt,
      model,
    });
    const failed = judged.reason.startsWith("判定失敗:");
    const bad = judged.duplicate;
    if (bad) otherFalsePos += 1;
    noteError(judged.reason);
    console.log(
      `${failed ? "判定失敗" : bad ? "誤判定" : "非重複"} ${item.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  let themeFalsePos = 0;
  console.log("\n## 登録予定の8テーマ");
  for (const theme of CONFIRMED_THEMES) {
    const judged = await judgeOrError({
      title: theme.title,
      keyword: theme.targetKeyword,
      existing: existingAll,
      prompt,
      model,
    });
    const failed = judged.reason.startsWith("判定失敗:");
    const bad = judged.duplicate;
    if (bad) themeFalsePos += 1;
    noteError(judged.reason);
    console.log(
      `${failed ? "判定失敗" : bad ? "誤判定" : "非重複"} ${theme.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  console.log("\n## 集計");
  console.log(`重複検出: ${detected}/${duplicateTotal}`);
  console.log(`8テーマの誤判定: ${themeFalsePos}`);
  console.log(`そのほかの非重複の誤判定: ${otherFalsePos}`);
  console.log(`判定失敗: ${judgeErrors}`);
  const pass =
    detected >= 20 &&
    themeFalsePos === 0 &&
    otherFalsePos <= 1 &&
    judgeErrors === 0;
  console.log(pass ? "PASS" : "FAIL");
  if (!pass) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
