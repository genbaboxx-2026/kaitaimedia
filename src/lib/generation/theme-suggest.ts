import { legacyCategoryTarget } from "@/lib/legacy-categories";
import {
  ARTICLE_GOAL_LABEL,
  articleTypeForGoal,
  type ArticleGoal,
} from "@/lib/article-goal";
import { isBlockedTheme } from "@/lib/generation/theme-policy";
import type { ArticleType } from "@/lib/types";

export interface ThemeSuggestion {
  title: string;
  categorySlug: string;
  targetKeyword: string;
  articleType: ArticleType;
  articleGoal?: ArticleGoal;
  priority: "high" | "medium" | "low";
}

function currentYear(): number {
  return new Date().getFullYear();
}

/** 過去年の「◯年版」などを現行年に直す（AIの古い知識対策） */
function sanitizeThemeYear(title: string, year: number): string {
  let t = title;
  t = t.replace(
    /\b(202[0-9]|203[0-9])\s*年版\b/g,
    (m, y: string) => {
      const n = Number(y);
      return n < year ? `${year}年版` : m;
    },
  );
  t = t.replace(/\b(20[0-2]\d)年(?!版)/g, (m, y: string) => {
    const n = Number(y);
    return n < year && n >= 2020 ? `${year}年` : m;
  });
  return t;
}

/** 公開中のカテゴリーに揃える。旧カテゴリーは移し先へ、それ以外は null */
export function toPublicCategorySlug(
  slug: string | null | undefined,
  publicSlugs: ReadonlySet<string>,
): string | null {
  const key = String(slug ?? "").trim();
  if (publicSlugs.has(key)) return key;
  const target = legacyCategoryTarget(key);
  return target && publicSlugs.has(target) ? target : null;
}

function sanitizeThemes(
  themes: ThemeSuggestion[],
  year: number,
  publicSlugs: ReadonlySet<string>,
  goal?: ArticleGoal,
): ThemeSuggestion[] {
  return themes
    .map((th) => ({
      ...th,
      title: sanitizeThemeYear(th.title, year),
      articleGoal: goal ?? th.articleGoal,
      articleType: goal
        ? articleTypeForGoal(goal)
        : (["A", "B", "C"].includes(th.articleType)
            ? th.articleType
            : "A") as ArticleType,
    }))
    .filter((th) => !isBlockedTheme(th.title, th.categorySlug))
    .flatMap((th) => {
      const categorySlug = toPublicCategorySlug(th.categorySlug, publicSlugs);
      if (!categorySlug || isBlockedTheme(th.title, categorySlug)) return [];
      return [{ ...th, categorySlug }];
    });
}

const CALC_HINT_RE =
  /計算テンプレ|計算式|単価×|原価の計算|実行予算の計算|人工数の計算/;

async function recentCalcTemplateUsed(): Promise<boolean> {
  try {
    const { restSelect } = await import("@/lib/supabase/rest");
    const since = new Date();
    since.setDate(since.getDate() - 30);
    const iso = since.toISOString();
    const [articles, themes] = await Promise.all([
      restSelect<{ title: string }>(
        `articles?select=title&created_at=gte.${encodeURIComponent(iso)}&order=id.asc`,
        0,
      ),
      restSelect<{ title: string }>(
        `themes?select=title&created_at=gte.${encodeURIComponent(iso)}&order=id.asc`,
        0,
      ),
    ]);
    const titles = [
      ...(articles ?? []).map((r) => r.title),
      ...(themes ?? []).map((r) => r.title),
    ];
    return titles.some((t) => CALC_HINT_RE.test(t));
  } catch {
    return false;
  }
}

function goalHint(goal: ArticleGoal | undefined): string {
  if (!goal) return "";
  const label = ARTICLE_GOAL_LABEL[goal];
  if (goal === "deal") {
    return (
      `今回の目的は「${label}」。読者は解体会社の経営者と見積担当者。` +
      `見積・原価・受注の社内実務を主題にする。施主向けの業者の選び方は出さない。`
    );
  }
  if (goal === "field") {
    return `今回の目的は「${label}」。現場の手順・確認項目・段取りを主題にする。`;
  }
  if (goal === "people") {
    return `今回の目的は「${label}」。採用・育成・評価・体制づくりを主題にする。`;
  }
  return `今回の目的は「${label}」。国土交通省の発表を解説する業界記事にする。`;
}

// AIで記事テーマ案を生成する。失敗時はダミーを返さない。
export async function suggestThemes(
  count: number,
  instruction = "",
  goal?: ArticleGoal,
): Promise<{
  themes: ThemeSuggestion[];
  source: "ai";
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const c = Math.min(Math.max(count, 1), 30);
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY が未設定のためテーマを提案できません");
  }
  const { callJson } = await import("@/lib/ai/client");
  const { restSelect } = await import("@/lib/supabase/rest");
  const suggestModel = "claude-haiku-4-5";
  const year = currentYear();
  const { loadPublicCategories } = await import("@/lib/supabase/categories");
  const categories = await loadPublicCategories();
  const publicSlugs = new Set(categories.map((cat) => cat.slug));
  const slugs = categories.map((cat) => `${cat.slug}(${cat.name})`).join("、");
  const calcUsed = await recentCalcTemplateUsed();

  const [articleRows, themeRows] = await Promise.all([
    restSelect<{ title: string }>("articles?select=title&order=id.asc", 0),
    restSelect<{ title: string }>("themes?select=title&order=id.asc", 0),
  ]);
  if (articleRows === null || themeRows === null) {
    throw new Error("既存記事の一覧を取得できませんでした");
  }
  const existing = [
    ...articleRows.map((r) => r.title),
    ...themeRows.map((r) => r.title),
  ].filter(Boolean);
  const existingBlock =
    existing.length > 0
      ? `既に存在する記事・テーマ（これらと内容が重複・類似するものは絶対に出さない）：\n- ${existing.join("\n- ")}\n`
      : "";

  const prompt =
    `あなたは解体業界の専門メディアの編集者です。SEOを意識した記事テーマ案を${c}件、JSON配列だけで出力してください。\n` +
    `各要素は {"title","categorySlug","targetKeyword","articleType","priority"}。\n` +
    `priority は high/medium/low。categorySlug は次から選ぶ：${slugs}。\n` +
    `金額・単価・割合などの数値を主題にしないこと。\n` +
    `\n【絶対禁止】法令・法律・条文・許認可手続き・コンプライアンス解説・アスベストを主題にしない。` +
    `「〜法の解説」「建設業許可の要件」「届出の書き方」「アスベスト調査」など法律・石綿記事は出さない。` +
    `law（法規）カテゴリは使わない。\n` +
    (goalHint(goal) ? `\n【目的】${goalHint(goal)}\n` : "") +
    (calcUsed
      ? `【計算テンプレ】直近1ヶ月に計算テンプレ調の題材があるため、今回は計算式メインのテーマを出さない。\n`
      : `【計算テンプレ】計算式メインのテーマは多くて月1本。数値は埋め込まない。\n`) +
    `\n【時点】いまは${year}年です。タイトルに過去の西暦を付けないこと。` +
    `年を入れるなら${year}年か、「最新」「現行」などぼかした表現にする。\n` +
    `\n【カテゴリーの目安】\n` +
    `- estimate：見積もり精度/内訳の揃え方/追加費用防止\n` +
    `- schedule：工程管理/人員計画\n` +
    `- field：安全管理/近隣対応/現場運営\n` +
    `- waste：分別・運用の実務手順（法律解説はしない）\n` +
    `- management：採用/等級/評価/広報/育成/経営\n` +
    `- industry：国土交通省の発表の解説\n` +
    `- law / subsidy / asbestos：使わない\n` +
    existingBlock +
    (instruction ? `追加の方針：${instruction}\n` : "") +
    `出力はJSON配列のみ。`;

  const suggested = await callJson<ThemeSuggestion[]>({
    prompt,
    model: suggestModel,
    maxTokens: 2500,
  });
  const data = suggested.data;
  if (!Array.isArray(data) || data.length === 0) {
    throw new Error("テーマ提案のAI応答が空でした");
  }
  const themes = sanitizeThemes(data.slice(0, c), year, publicSlugs, goal);
  if (themes.length === 0) {
    throw new Error("方針に合うテーマを提案できませんでした");
  }
  return {
    themes,
    source: "ai",
    inputTokens: suggested.inputTokens,
    outputTokens: suggested.outputTokens,
    costUsd: suggested.costUsd,
  };
}
