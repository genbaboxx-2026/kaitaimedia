/**
 * 重複判定のAIテスト。本番DBへは書き込まない（記事の読み取りのみ）。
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

interface ArticleRow {
  title: string;
  tags: string[] | null;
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

async function loadPublishedArticles(): Promise<ArticleRow[]> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Supabase の読み取り設定がありません");
  const res = await fetch(
    `${url.replace(/\/$/, "")}/rest/v1/articles?select=title,tags&status=eq.published&order=published_at.asc.nullslast,created_at.asc`,
    {
      headers: {
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
    },
  );
  if (!res.ok) throw new Error(`記事一覧の取得に失敗: ${res.status}`);
  return (await res.json()) as ArticleRow[];
}

function keywordOf(row: ArticleRow): string {
  return (row.tags ?? []).filter(Boolean).join(" ");
}

async function main(): Promise<void> {
  const prompt = loadPromptFromSql();
  const articles = await loadPublishedArticles();
  if (articles.length < 71) {
    throw new Error(`公開記事が71本未満です（${articles.length}）`);
  }
  const model = process.env.DUPLICATE_TEST_MODEL || "claude-haiku-4-5";
  console.log(`model: ${model}`);
  console.log(`articles: ${articles.length}`);

  let detected = 0;
  console.log("\n## 重複と判定すべき組");
  for (const [a, b] of DUPLICATE_PAIRS) {
    const left = articles[a - 1];
    const right = articles[b - 1];
    const judged = await judgeSubjectDuplicate({
      title: left.title,
      keyword: keywordOf(left),
      existing: [{ title: right.title, keyword: keywordOf(right) }],
      prompt,
      model,
    });
    const ok = judged.duplicate;
    if (ok) detected += 1;
    console.log(
      `${ok ? "検出" : "漏れ"} ${a}-${b} | ${left.title} ⇔ ${right.title} | ${judged.reason}`,
    );
  }

  let falsePos = 0;
  console.log("\n## 重複にしない組");
  for (const [a, b] of NON_DUPLICATE_PAIRS) {
    const left = articles[a - 1];
    const right = articles[b - 1];
    const judged = await judgeSubjectDuplicate({
      title: left.title,
      keyword: keywordOf(left),
      existing: [{ title: right.title, keyword: keywordOf(right) }],
      prompt,
      model,
    });
    const bad = judged.duplicate;
    if (bad) falsePos += 1;
    console.log(
      `${bad ? "誤判定" : "非重複"} ${a}-${b} | ${left.title} ⇔ ${right.title} | ${judged.reason}`,
    );
  }

  const existing = articles.map((row) => ({
    title: row.title,
    keyword: keywordOf(row),
  }));
  console.log("\n## 登録予定の8テーマ");
  for (const theme of CONFIRMED_THEMES) {
    const judged = await judgeSubjectDuplicate({
      title: theme.title,
      keyword: theme.targetKeyword,
      existing,
      prompt,
      model,
    });
    const bad = judged.duplicate;
    if (bad) falsePos += 1;
    console.log(
      `${bad ? "誤判定" : "非重複"} ${theme.title} | ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  console.log("\n## 集計");
  console.log(`重複検出: ${detected}/16`);
  console.log(`誤判定: ${falsePos}`);
  const pass = detected >= 14 && falsePos === 0;
  console.log(pass ? "PASS" : "FAIL");
  if (!pass) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
