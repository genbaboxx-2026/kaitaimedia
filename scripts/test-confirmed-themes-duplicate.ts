/**
 * 8テーマが登録済みと仮定した重複判定。本番DBへは書き込まない。
 * 型ごとに judgeSubjectDuplicates、続けて1件ずつ judgeSubjectDuplicate。
 *   npx tsx scripts/test-confirmed-themes-duplicate.ts
 */
import { readFileSync } from "node:fs";
import { loadEnvLocal } from "./load-env-local";
import {
  judgeSubjectDuplicate,
  judgeSubjectDuplicates,
} from "../src/lib/generation/ai-duplicate";
import { CONFIRMED_THEMES } from "../src/lib/generation/confirmed-themes";
import type { ArticleGoal } from "../src/lib/article-goal";

loadEnvLocal();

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

function loadPrompts(path: string): string[] {
  const sql = readFileSync(path, "utf8");
  return [...sql.matchAll(/\$prompt\$([\s\S]*?)\$prompt\$/g)].map((m) =>
    m[1].trim(),
  );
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

function withoutTitles(existing: Ref[], titles: string[]): Ref[] {
  const skip = new Set(titles.map((t) => t.trim()).filter(Boolean));
  return existing.filter((row) => !skip.has(row.title.trim()));
}

async function loadProductionModel(): Promise<string> {
  const rows = await restGet<{ value: string | null }>(
    "settings?select=value&key=eq.ai_model&limit=1",
  );
  const model = rows[0]?.value?.trim() ?? "";
  if (!model) throw new Error("本番の ai_model を取得できませんでした");
  return model;
}

async function main(): Promise<void> {
  const singlePrompts = loadPrompts(
    "supabase/migrations/20261228000005_article_goal_round1_fix.sql",
  );
  const costPrompts = loadPrompts(
    "supabase/migrations/20261228000007_article_goal_round1_cost.sql",
  );
  const singlePrompt = singlePrompts[0] ?? "";
  const batchPrompt = costPrompts[costPrompts.length - 1] ?? "";
  if (!singlePrompt.includes("{{title}}") || !batchPrompt.includes("{{candidates}}")) {
    throw new Error("重複判定プロンプトをSQLから読めませんでした");
  }
  const articles = await restGet<ArticleRow>(
    "articles?select=title,tags&order=id.asc",
  );
  const themes = await restGet<ThemeRow>(
    "themes?select=title,target_keyword&order=id.asc",
  );
  const registered: Ref[] = CONFIRMED_THEMES.map((theme) => ({
    title: theme.title,
    keyword: theme.targetKeyword,
  }));
  const existingAll: Ref[] = [
    ...articles.map((row) => ({
      title: row.title,
      keyword: keywordOf(row),
    })),
    ...themes.map((row) => ({
      title: row.title,
      keyword: row.target_keyword?.trim() ?? "",
    })),
    ...registered,
  ].filter((row) => row.title.trim());

  const model = await loadProductionModel();
  console.log(`model: ${model}`);
  console.log(`existing: ${existingAll.length}（8テーマ登録済みと仮定）`);

  const goals: ArticleGoal[] = ["deal", "field", "people"];
  let failed = 0;

  console.log("\n## 型ごとにまとめて判定");
  for (const goal of goals) {
    const batch = CONFIRMED_THEMES.filter((theme) => theme.articleGoal === goal);
    const existing = withoutTitles(
      existingAll,
      batch.map((theme) => theme.title),
    );
    const judged = await judgeSubjectDuplicates({
      candidates: batch.map((theme) => ({
        title: theme.title,
        keyword: theme.targetKeyword,
      })),
      existing,
      prompt: batch.length > 1 ? batchPrompt : singlePrompt,
      model,
    });
    for (let i = 0; i < batch.length; i += 1) {
      const theme = batch[i];
      const result = judged.results[i];
      const bad = Boolean(result?.duplicate);
      if (bad) failed += 1;
      console.log(
        `${bad ? "誤判定" : "非重複"} [${goal}] ${theme.title} | 一致: ${result?.matchedTitle || "-"} | ${result?.reason ?? ""}`,
      );
    }
  }

  console.log("\n## 1件ずつ判定（ほかの7テーマを既存一覧に含める）");
  for (const theme of CONFIRMED_THEMES) {
    const existing = withoutTitles(existingAll, [theme.title]);
    const judged = await judgeSubjectDuplicate({
      title: theme.title,
      keyword: theme.targetKeyword,
      existing,
      prompt: singlePrompt,
      model,
    });
    const bad = judged.duplicate;
    if (bad) failed += 1;
    console.log(
      `${bad ? "誤判定" : "非重複"} ${theme.title} | 一致: ${judged.matchedTitle || "-"} | ${judged.reason}`,
    );
  }

  console.log("\n## 集計");
  console.log(`誤判定: ${failed}`);
  const pass = failed === 0;
  console.log(pass ? "PASS" : "FAIL");
  if (!pass) process.exit(1);
}

main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
