import { callJson, callText } from "@/lib/ai/client";
import { getActivePrompt, interpolate } from "@/lib/ai/prompts";
import { loadSettings, getBool, getModel, getNumber, getString } from "@/lib/ai/settings";
import { embed, toVectorLiteral } from "@/lib/ai/embeddings";
import { loadMasterLabels, loadMasterPairs } from "@/lib/quality/masters";
import { persistQualityChecks, runQualityChecks } from "@/lib/quality";
import type { CheckResult } from "@/lib/quality/types";
import { restInsert, restRpc, restSelect, restUpdate, restUpsert } from "@/lib/supabase/rest";
import {
  generateEyecatchPng,
  generateAiEyecatchPng,
  generateYoutubeEyecatchPng,
  uploadEyecatch,
} from "@/lib/image/eyecatch";
import {
  extractSectionExcerpt,
  pickFigureComposition,
  pickFigureStyle,
} from "@/lib/image/figure-prompt";
import { notifySlack } from "@/lib/notify/slack";
import { shouldAutoPublish } from "@/lib/generation/publish-policy";
import { SITE_URL } from "@/lib/site-url";
import { USD_JPY_RATE } from "@/lib/ai/pricing";
import { excerptFrom } from "@/lib/excerpt";
import type { ArticleType } from "@/lib/types";
import {
  articleTypeForGoal,
  goalInstructionKey,
  parseArticleGoal,
  type ArticleGoal,
} from "@/lib/article-goal";
import { isBlockedTheme } from "@/lib/generation/theme-policy";
import {
  INVALID_CATEGORY_MESSAGE,
  loadPublicCategories,
} from "@/lib/supabase/categories";
import { stripBrandFromTitle } from "@/lib/seo";
import {
  judgeSubjectDuplicate,
  judgeSubjectDuplicates,
} from "@/lib/generation/ai-duplicate";
import { loadExistingArticleRefs } from "@/lib/generation/existing-articles";
import {
  formatIndustryMaterialBlock,
  pickIndustryMaterial,
  type IndustryMaterial,
} from "@/lib/generation/industry-materials";
import { generateIndustryTitle } from "@/lib/generation/industry-title";
import {
  appendIndustrySource,
  formatIndustrySourceLine,
} from "@/lib/generation/industry-page";
import {
  blockedThemeReason,
  duplicateThemeReason,
  industrySkipToNextGoal,
  queuedThemesForGoal,
  shouldAdvanceGoalCursor,
} from "@/lib/generation/queue-select";
import {
  advanceGoalCursor,
  loadGoalCursor,
} from "@/lib/generation/goal-sequence";

interface ThemeRow {
  /** テーマ在庫は廃止。その場生成なので id は持たない（null） */
  id: string | null;
  title: string;
  category_id: string | null;
  target_keyword: string | null;
  article_type: ArticleType;
  article_goal: ArticleGoal | null;
  category: { name: string; slug: string } | null;
  industryMaterial?: IndustryMaterial;
}

interface StructureData {
  headings: { level: number; text: string }[];
}

interface SeoData {
  seo_title: string;
  meta_description: string;
}

export interface PipelineResult {
  status: "skipped" | "published" | "draft" | "failed";
  message: string;
  articleId?: string;
  slug?: string;
  /** 業界材料なしなど、生成せず次の目的へ進めてよいとき */
  skipToNextGoal?: boolean;
  /** 品質チェックに合格したときだけ true */
  qualityPassed?: boolean;
}

/** 管理画面からの手動指定テーマ */
export interface ManualThemeInput {
  /**
   * queue_top: 生成条件の待ち行列の一番上
   * theme_id: 待ち行列から特定テーマを指定（themeId 必須）
   * custom: タイトル等を手入力
   */
  mode?: "queue_top" | "theme_id" | "custom";
  /** mode=theme_id のとき */
  themeId?: string;
  title?: string;
  categorySlug?: string;
  targetKeyword?: string;
  articleType?: ArticleType;
  articleGoal?: ArticleGoal;
  /** custom でタイトル空のときの追加指示 */
  note?: string;
}

function slugify(categorySlug: string): string {
  return `${categorySlug}-${Date.now().toString(36)}`;
}

type QueuedThemeRow = {
  id: string;
  title: string;
  category_id: string | null;
  target_keyword: string | null;
  article_type: ArticleType;
  article_goal?: ArticleGoal | null;
  category: { name: string; slug: string } | null;
};

function toThemeRow(t: QueuedThemeRow): ThemeRow {
  return {
    id: t.id,
    title: t.title,
    category_id: t.category_id,
    target_keyword: t.target_keyword,
    article_type: t.article_type ?? "A",
    article_goal: parseArticleGoal(t.article_goal),
    category: t.category,
  };
}

type CostUsage = {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
};

type CostTrack = (r: CostUsage) => void;

function jstYearMonth(d = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Tokyo",
    year: "numeric",
    month: "2-digit",
  }).formatToParts(d);
  const year = parts.find((p) => p.type === "year")?.value ?? "";
  const month = parts.find((p) => p.type === "month")?.value ?? "";
  return `${year}-${month}`;
}

function existingWithoutTitles(
  existing: { title: string; keyword: string }[],
  titles: string[],
): { title: string; keyword: string }[] {
  const skip = new Set(titles.map((t) => t.trim()).filter(Boolean));
  return existing.filter((row) => !skip.has(row.title.trim()));
}

async function selectQueuedThemeRows(): Promise<QueuedThemeRow[]> {
  const withGoal = await restSelect<QueuedThemeRow>(
    "themes?select=id,title,category_id,target_keyword,article_type,article_goal,category:categories(name,slug)&status=eq.pending&order=sort_order.asc,created_at.asc&limit=40",
    0,
  );
  if (withGoal) return withGoal;
  const fallback = await restSelect<QueuedThemeRow>(
    "themes?select=id,title,category_id,target_keyword,article_type,category:categories(name,slug)&status=eq.pending&order=sort_order.asc,created_at.asc&limit=40",
    0,
  );
  if (!fallback) {
    throw new Error("待ち行列を取得できませんでした");
  }
  return fallback;
}

async function excludeQueuedTheme(id: string, reason: string): Promise<void> {
  console.warn(`[pipeline] テーマを除外: ${reason}`);
  await restUpdate(`themes?id=eq.${encodeURIComponent(id)}`, {
    status: "excluded",
    note: reason,
  });
}

async function judgeThemeDuplicate(
  title: string,
  keyword: string,
  excludeThemeId?: string | null,
): Promise<{
  duplicate: boolean;
  matchedTitle: string;
  reason: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const existing = await loadExistingArticleRefs(excludeThemeId);
  return judgeSubjectDuplicate({ title, keyword, existing });
}

// その回の型と一致する登録テーマだけを見る。対象外・重複は除外して次を試す。
async function selectQueuedTheme(
  preferredGoal?: ArticleGoal | null,
  track?: CostTrack,
): Promise<ThemeRow | null> {
  const rows = await selectQueuedThemeRows();
  const ordered = preferredGoal ? queuedThemesForGoal(rows, preferredGoal) : rows;
  if (ordered.length === 0) return null;
  const publicIds = new Set((await loadPublicCategories()).map((c) => c.id));
  const usable: QueuedThemeRow[] = [];
  for (const t of ordered) {
    const slug = t.category?.slug ?? null;
    const blocked = blockedThemeReason(t.title, slug);
    if (blocked) {
      await excludeQueuedTheme(t.id, blocked);
      continue;
    }
    if (!t.category_id || !publicIds.has(t.category_id)) {
      await excludeQueuedTheme(t.id, "公開中のカテゴリーではないため除外");
      continue;
    }
    usable.push(t);
  }

  for (let i = 0; i < usable.length; i += 5) {
    const batch = usable.slice(i, i + 5);
    const existing = existingWithoutTitles(
      await loadExistingArticleRefs(),
      batch.map((t) => t.title),
    );
    const judged = await judgeSubjectDuplicates({
      candidates: batch.map((t) => ({
        title: t.title,
        keyword: t.target_keyword ?? "",
      })),
      existing,
    });
    track?.(judged);
    for (let j = 0; j < batch.length; j += 1) {
      const t = batch[j];
      const result = judged.results[j];
      if (result?.duplicate) {
        await excludeQueuedTheme(
          t.id,
          duplicateThemeReason(result.matchedTitle || result.reason || "既存記事"),
        );
        continue;
      }
      return toThemeRow(t);
    }
  }
  return null;
}

async function selectThemeById(id: string): Promise<ThemeRow | null> {
  const withGoal = await restSelect<QueuedThemeRow>(
    `themes?select=id,title,category_id,target_keyword,article_type,article_goal,category:categories(name,slug)&id=eq.${encodeURIComponent(id)}&status=eq.pending&limit=1`,
    0,
  );
  const rows =
    withGoal ??
    (await restSelect<QueuedThemeRow>(
      `themes?select=id,title,category_id,target_keyword,article_type,category:categories(name,slug)&id=eq.${encodeURIComponent(id)}&status=eq.pending&limit=1`,
      0,
    ));
  const t = rows?.[0];
  if (!t) return null;
  const blocked = blockedThemeReason(t.title, t.category?.slug ?? null);
  if (blocked) {
    await excludeQueuedTheme(t.id, blocked);
    return null;
  }
  return toThemeRow(t);
}

async function generateTopic(
  instruction: string,
  titleSim: number,
  goal: ArticleGoal,
  track?: CostTrack,
): Promise<ThemeRow | null> {
  const { suggestThemes } = await import("@/lib/generation/theme-suggest");
  const cats = await loadPublicCategories();
  const bySlug = new Map(cats.map((c) => [c.slug, c]));
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const suggested = await suggestThemes(5, instruction, goal);
    track?.(suggested);
    const candidates = suggested.themes.filter(
      (s) =>
        s?.title &&
        bySlug.has(s.categorySlug) &&
        !isBlockedTheme(s.title, s.categorySlug),
    );
    if (candidates.length === 0) continue;
    const existing = await loadExistingArticleRefs();
    const judged = await judgeSubjectDuplicates({
      candidates: candidates.map((s) => ({
        title: s.title,
        keyword: s.targetKeyword ?? "",
      })),
      existing,
    });
    track?.(judged);
    for (let i = 0; i < candidates.length; i += 1) {
      const s = candidates[i];
      if (judged.results[i]?.duplicate) continue;
      if (await isDuplicateTheme(s.title, titleSim)) continue;
      const cat = bySlug.get(s.categorySlug);
      if (!cat) continue;
      return {
        id: null,
        title: s.title,
        category_id: cat?.id ?? null,
        target_keyword: s.targetKeyword ?? "",
        article_type: articleTypeForGoal(goal),
        article_goal: goal,
        category: cat ? { name: cat.name, slug: cat.slug } : null,
      };
    }
  }
  return null;
}

// テーマ重複チェック（タイトル類似度）。重複ならテーマを除外して true を返す。
async function isDuplicateTheme(title: string, threshold: number): Promise<boolean> {
  const vec = await embed(title);
  if (!vec) return false; // 埋め込み未設定ならスキップ
  const rows = await restRpc<{ article_id: string; similarity: number }[]>(
    "match_articles_by_title",
    {
      query_embedding: toVectorLiteral(vec),
      match_threshold: threshold,
      exclude_article_id: null,
    },
  );
  return Boolean(rows && rows.length > 0);
}

async function resolveManualTheme(
  input: ManualThemeInput,
  settingsInstruction: string,
  titleSim: number,
  track?: CostTrack,
): Promise<ThemeRow | null> {
  const mode = input.mode ?? "queue_top";

  if (mode === "queue_top") {
    return selectQueuedTheme(input.articleGoal ?? null, track);
  }

  if (mode === "theme_id") {
    if (!input.themeId) return null;
    return selectThemeById(input.themeId);
  }

  // custom: 手入力（タイトル必須）。空なら方針＋条件でAI考案
  const cats = await loadPublicCategories();
  const bySlug = new Map(cats.map((c) => [c.slug, c]));
  const cat = input.categorySlug
    ? bySlug.get(input.categorySlug)
    : undefined;
  if (!cat && (input.categorySlug || input.title?.trim())) {
    throw new Error(INVALID_CATEGORY_MESSAGE);
  }
  const articleType = (
    ["A", "B", "C"].includes(input.articleType ?? "")
      ? input.articleType
      : "A"
  ) as ArticleType;
  const title = input.title?.trim() ?? "";

  if (title) {
    return {
      id: null,
      title,
      category_id: cat?.id ?? null,
      target_keyword: input.targetKeyword?.trim() ?? "",
      article_type: articleType,
      article_goal: input.articleGoal ?? null,
      category: cat ? { name: cat.name, slug: cat.slug } : null,
    };
  }

  const parts = [
    settingsInstruction,
    cat ? `カテゴリーは「${cat.name}」（slug: ${cat.slug}）で。` : "",
    `記事型は ${articleType} で。`,
    input.targetKeyword?.trim()
      ? `狙うキーワードは「${input.targetKeyword.trim()}」。`
      : "",
    input.note?.trim() ? `追加の指示: ${input.note.trim()}` : "",
  ].filter(Boolean);
  const theme = await generateTopic(
    parts.join(" "),
    titleSim,
    input.articleGoal ?? "field",
    track,
  );
  if (!theme) return null;
  if (cat) {
    theme.category_id = cat.id;
    theme.category = { name: cat.name, slug: cat.slug };
  }
  theme.article_type = articleType;
  if (input.targetKeyword?.trim()) {
    theme.target_keyword = input.targetKeyword.trim();
  }
  return theme;
}

export async function runGenerationPipeline(opts?: {
  /** true なら generation_enabled=false でも実行（管理画面の手動生成用） */
  force?: boolean;
  /** 定時生成のときだけ true。省略時（手動生成）は必ず下書きにする */
  scheduled?: boolean;
  /** 指定があればキュー／自動考案より優先 */
  manualTheme?: ManualThemeInput;
}): Promise<PipelineResult> {
  const settings = await loadSettings();

  // 1. 自動生成の有効/無効（手動 force 時はスキップしない）
  if (!opts?.force && !getBool(settings, "generation_enabled", true)) {
    return { status: "skipped", message: "自動生成が無効です（generation_enabled=false）" };
  }

  const model = getModel(settings);
  const maxRevisions = getNumber(settings, "max_auto_revisions", 2);
  const titleSim = getNumber(settings, "title_similarity_threshold", 0.9);

  // プレミアム生成モード（拡張思考＋Web検索＋長文＋本文中画像）
  const premium = getBool(settings, "premium_enabled", false);
  const webSearchMaxUses = premium
    ? getNumber(settings, "premium_web_search_max", 5)
    : 0;
  const inBodyImageCount = premium
    ? getNumber(settings, "premium_inbody_image_count", 2)
    : 0;
  const imageQuality = getString(settings, "premium_image_quality", "medium") as
    | "low"
    | "medium"
    | "high";
  // 品質チェック不合格でも下書きとして保存する（生成コストを無駄にしない）。既定ON。
  const keepFailed = getBool(settings, "keep_failed_as_draft", true);
  const bodyMaxTokens = premium ? 32000 : 12000;
  // 文字数は管理画面と同じ設定を使う（プレミアムも共通化）
  let bodyMinChars = getNumber(settings, "min_char_count", 3500);
  let bodyMaxChars = getNumber(settings, "max_char_count", 5000);

  // 1記事あたりのコスト上限（USD）。0 は無効。超過でその記事を中断。
  const perArticleCostLimit = getNumber(settings, "per_article_cost_limit_usd", 3);

  // 月間コスト上限チェック（超過で自動停止）。0 は無効。
  // UI は円、generation_logs.estimated_cost は USD 概算 → 概算レートで円換算して比較する。
  const budgetLimitJpy = getNumber(settings, "monthly_ai_budget_limit", 0);
  if (budgetLimitJpy > 0) {
    const now = new Date();
    const firstOfMonth = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1),
    ).toISOString();
    const logs = await restSelect<{ estimated_cost: number | null }>(
      `generation_logs?select=estimated_cost&started_at=gte.${firstOfMonth}`,
      0,
    );
    if (logs === null) {
      await notifySlack(
        "記事生成：今月の利用額を取得できなかったため生成を中止しました。",
      );
      return {
        status: "skipped",
        message: "今月の利用額を取得できなかったため生成を中止しました",
      };
    }
    const spentUsd = logs.reduce((s, l) => s + (l.estimated_cost ?? 0), 0);
    const spentJpy = spentUsd * USD_JPY_RATE;
    if (spentJpy >= budgetLimitJpy) {
      const monthKey = jstYearMonth();
      const notified = getString(settings, "monthly_ai_budget_notified_month", "");
      if (notified !== monthKey) {
        await notifySlack(
          `記事生成：月間コスト上限（約¥${Math.round(spentJpy)} / 上限¥${budgetLimitJpy}）に達したため自動停止しました。`,
        );
        await restUpsert(
          "settings",
          {
            key: "monthly_ai_budget_notified_month",
            value: monthKey,
            value_type: "string",
            description: "月間AI上限のSlack通知を出した年月（JST YYYY-MM）",
          },
          "key",
        );
      }
      return { status: "skipped", message: "月間コスト上限に達したため停止しました" };
    }
  }

  // トークン/コスト集計。テーマ決定前から記録する
  let inputTokens = 0;
  let outputTokens = 0;
  let cost = 0;
  const assertCostUnderLimit = () => {
    if (perArticleCostLimit > 0 && cost > perArticleCostLimit) {
      throw new Error(
        `1記事あたりのコスト上限（$${perArticleCostLimit}）を超えたため中断しました（概算 $${cost.toFixed(4)}）`,
      );
    }
  };
  const track = (r: { inputTokens: number; outputTokens: number; costUsd: number }) => {
    inputTokens += r.inputTokens;
    outputTokens += r.outputTokens;
    cost += r.costUsd;
    assertCostUnderLimit();
  };

  const logRows = await restInsert<{ id: string }>("generation_logs", {
    ai_model: model,
    status: "draft",
  });
  const logId = logRows[0].id;

  const abortRun = async (
    message: string,
    extra?: { skipToNextGoal?: boolean; notify?: string },
  ): Promise<PipelineResult> => {
    await restUpdate(`generation_logs?id=eq.${logId}`, {
      status: "failed",
      error_message: message,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost: cost,
      finished_at: new Date().toISOString(),
    });
    if (extra?.notify) await notifySlack(extra.notify);
    return {
      status: "skipped",
      message,
      skipToNextGoal: extra?.skipToNextGoal,
    };
  };

  // 2. トピック決定：画面指定 → 手動登録テーマ → 目的に沿ったAI考案
  const instruction = getString(settings, "generation_instruction", "");
  const cursor = await loadGoalCursor();
  const currentGoal = cursor.current;
  let theme: ThemeRow | null;
  try {
    if (opts?.manualTheme) {
      theme = await resolveManualTheme(
        opts.manualTheme,
        instruction,
        titleSim,
        track,
      );
      if (!theme) {
        const mode = opts.manualTheme.mode ?? "queue_top";
        if (mode === "queue_top") {
          return abortRun(
            "待ち行列にテーマがありません。生成条件でテーマを追加するか、手入力で生成してください。",
          );
        }
        if (mode === "theme_id") {
          return abortRun(
            "指定のテーマが見つかりません（削除済み／生成済みの可能性）。",
          );
        }
        return abortRun("重複しない新しいトピックを生成できませんでした");
      }
    } else {
      theme = await selectQueuedTheme(currentGoal, track);
      if (!theme && currentGoal === "industry") {
        const triedUrls = new Set<string>();
        let industryTried = 0;
        const cat = (await loadPublicCategories()).find(
          (c) => c.slug === "industry",
        );
        if (!cat) {
          throw new Error("業界カテゴリーを取得できませんでした");
        }
        while (!theme && industryTried < 3) {
          const material = await pickIndustryMaterial(triedUrls);
          if (!material) {
            if (industryTried === 0) {
              return abortRun(
                "業界記事に使える国土交通省の発表がありません。次の型へ進みます。",
                {
                  skipToNextGoal: industrySkipToNextGoal({
                    tried: 0,
                    accepted: false,
                  }),
                },
              );
            }
            break;
          }
          industryTried += 1;
          triedUrls.add(material.url);
          const titled = await generateIndustryTitle({
            announcementTitle: material.title,
            body: material.body,
          });
          track(titled);
          if (isBlockedTheme(titled.title, "industry")) {
            continue;
          }
          const judged = await judgeThemeDuplicate(titled.title, "");
          track(judged);
          if (judged.duplicate) {
            continue;
          }
          theme = {
            id: null,
            title: titled.title,
            category_id: cat?.id ?? null,
            target_keyword: "",
            article_type: "C",
            article_goal: "industry",
            category: cat
              ? { name: cat.name, slug: cat.slug }
              : { name: "業界動向", slug: "industry" },
            industryMaterial: material,
          };
        }
        if (!theme) {
          return abortRun(
            "業界記事の発表を最大3件試しましたが、重複または対象外のため生成しませんでした。次の型へ進みます。",
            {
              skipToNextGoal: industrySkipToNextGoal({
                tried: industryTried,
                accepted: false,
              }),
            },
          );
        }
      }
      if (!theme) {
        try {
          theme = await generateTopic(instruction, titleSim, currentGoal, track);
        } catch (e) {
          const msg = e instanceof Error ? e.message : String(e);
          if (msg.includes("重複判定") || msg.includes("JSON") || msg.includes("既存記事")) {
            throw e;
          }
          return abortRun(`テーマ提案に失敗したため生成を中断しました（${msg}）`, {
            notify: `記事生成：テーマ提案に失敗したため中断しました。${msg}`,
          });
        }
      }
      if (!theme) {
        return abortRun("重複しない新しいトピックを生成できませんでした", {
          notify:
            "記事生成：重複しないトピックを生成できませんでした（既存記事が多い可能性）。",
        });
      }
      if (!theme.article_goal) theme.article_goal = currentGoal;
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (msg === INVALID_CATEGORY_MESSAGE) return abortRun(msg);
    return abortRun(
      `テーマ決定または重複判定に失敗したため生成を中断しました（${msg}）`,
      {
        notify: `記事生成：テーマ決定または重複判定に失敗したため中断しました。${msg}`,
      },
    );
  }

  if (theme && isBlockedTheme(theme.title, theme.category?.slug ?? null)) {
    return abortRun("法令・アスベスト関連のため自動生成しません");
  }
  // 生成コストをかける前に、保存できるカテゴリーかを確かめる
  try {
    const publicCategories = await loadPublicCategories();
    const category = publicCategories.find((c) => c.id === theme?.category_id);
    if (!category) {
      return abortRun(INVALID_CATEGORY_MESSAGE);
    }
    theme.category = { name: category.name, slug: category.slug };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return abortRun(msg, { notify: `記事生成：${msg}` });
  }
  if (!theme.industryMaterial) {
    try {
      const judged = await judgeThemeDuplicate(
        theme.title,
        theme.target_keyword ?? "",
        theme.id,
      );
      track(judged);
      if (judged.duplicate) {
        if (theme.id) {
          await excludeQueuedTheme(
            theme.id,
            duplicateThemeReason(judged.matchedTitle || judged.reason || "既存記事"),
          );
        }
        return abortRun(
          `既存記事と重なるため生成しません（${judged.matchedTitle || judged.reason}）`,
        );
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      return abortRun(`重複判定に失敗したため生成を中断しました（${msg}）`, {
        notify: `記事生成：重複判定に失敗したため中断しました。${msg}`,
      });
    }
  }

  if (theme.article_goal === "industry" || currentGoal === "industry") {
    bodyMinChars = getNumber(settings, "industry_min_char_count", 800);
    bodyMaxChars = getNumber(settings, "industry_max_char_count", 1500);
  }

  const categoryName = theme.category?.name ?? "";
  const categorySlug = theme.category?.slug ?? "";

  const [ngList, recommendedList, templates] = await Promise.all([
    loadMasterLabels("ng_expression"),
    loadMasterLabels("recommended_expression"),
    loadMasterPairs("article_template"),
  ]);
  const ngStr = ngList.join("、");

  // 記事型の構成方針のみ渡す（用語集 glossary は偏りが出るため使わない）
  const templateBlock =
    templates.find((t) => t.label === theme.article_type)?.value ?? "";
  const mastersStr = templateBlock
    ? `【記事型${theme.article_type}の構成方針】\n${templateBlock}`
    : "";

  // 専門用語のレベル（設定値→AIへの指示文に変換）
  const EXPERTISE_LABEL: Record<string, string> = {
    beginner: "初級（専門用語はできるだけ噛み砕いて説明する）",
    intermediate: "中級（一般的な専門用語は説明を省いて使ってよい）",
    advanced: "上級（専門用語・条文名は前提知識として使ってよい）",
  };
  const expertiseLevel =
    EXPERTISE_LABEL[getString(settings, "expertise_level", "intermediate")] ??
    EXPERTISE_LABEL.intermediate;

  await restUpdate(`generation_logs?id=eq.${logId}`, {
    theme_id: theme.id,
  });

  try {
    const promptVars: Record<string, string> = {
      theme: theme.title,
      category: categoryName,
      article_type: theme.article_type,
      target_keyword: theme.target_keyword ?? "",
      heading_count: String(getNumber(settings, "heading_count", 5)),
      writing_style: getString(settings, "writing_style", "desu_masu"),
      expertise_level: expertiseLevel,
      min_char_count: String(bodyMinChars),
      max_char_count: String(bodyMaxChars),
      ng_expressions: ngStr,
      recommended_expressions: recommendedList.join("、"),
      faq_section: getBool(settings, "faq_enabled", true)
        ? "記事末尾に「よくある質問」セクションを設ける（3問程度、Q&A形式、数値は書かない）。"
        : "FAQセクションは設けない。",
      masters: mastersStr,
      article_goal: theme.article_goal ?? "",
      target_reader:
        theme.article_goal === "deal"
          ? getString(
              settings,
              "deal_target_reader",
              "解体会社の経営者・見積担当者",
            )
          : getString(settings, "target_reader", ""),
    };
    const goalInstruction = theme.article_goal
      ? getString(settings, goalInstructionKey(theme.article_goal), "")
      : "";
    const industryBlock = theme.industryMaterial
      ? formatIndustryMaterialBlock(theme.industryMaterial)
      : "";

    // 4. 構成生成（プレミアムは拡張思考で構成を練る。JSON安定のため検索は使わない）
    const structurePrompt = [
      interpolate(await getActivePrompt("structure"), promptVars),
      goalInstruction ? `\n【記事の目的】\n${goalInstruction}` : "",
      promptVars.target_reader
        ? `\n【対象読者】${promptVars.target_reader}`
        : "",
      industryBlock ? `\n【使う発表】\n${industryBlock}` : "",
    ].join("");
    const structureRes = await callJson<StructureData>({
      prompt: structurePrompt,
      model,
      thinking: premium,
    });
    track(structureRes);
    const promptStructure = structurePrompt;

    // 5. 本文生成（プレミアムは拡張思考＋Web検索＋長文）
    const bodyPrompt = [
      interpolate(await getActivePrompt("body"), {
        ...promptVars,
        structure: JSON.stringify(structureRes.data),
      }),
      goalInstruction ? `\n【記事の目的】\n${goalInstruction}` : "",
      promptVars.target_reader
        ? `\n【対象読者】${promptVars.target_reader}`
        : "",
      industryBlock ? `\n【使う発表】\n${industryBlock}` : "",
    ].join("");
    const bodyRes = await callText({
      prompt: bodyPrompt,
      model,
      maxTokens: bodyMaxTokens,
      thinking: premium,
      webSearchMaxUses,
    });
    track(bodyRes);
    let body = bodyRes.text;
    if (theme.industryMaterial) {
      body = appendIndustrySource(
        body,
        formatIndustrySourceLine({
          title: theme.industryMaterial.title,
          publishedAt: theme.industryMaterial.publishedAt,
          url: theme.industryMaterial.url,
        }),
      );
    }
    const firstDraft = body;

    // 6. SEO生成
    const seoPrompt = interpolate(await getActivePrompt("seo"), {
      ...promptVars,
      title: theme.title,
      body_excerpt: body.slice(0, 300),
    });
    const seoRes = await callJson<SeoData>({ prompt: seoPrompt, model, maxTokens: 800 });
    track(seoRes);
    const seoTitle = stripBrandFromTitle(
      seoRes.data.seo_title ?? theme.title,
    ) || theme.title;
    const metaDescription = seoRes.data.meta_description ?? excerptFrom(body);

    // アイキャッチ（表紙1枚目）：Nano Banana 図解サムネ。
    // 本文図版（2枚目以降）は従来どおり gpt-image-1 図解イラスト。
    // AIが使えないときは satori グラデにフォールバック。
    const slug = slugify(categorySlug);
    let png: Buffer | null = null;
    const cover = await generateYoutubeEyecatchPng(theme.title, categoryName, {
      quality: imageQuality,
      categorySlug,
    });
    if (cover) {
      png = cover.png;
      inputTokens += cover.inputTokens;
      outputTokens += cover.outputTokens;
      cost += cover.costUsd;
      assertCostUnderLimit();
    } else {
      png = await generateEyecatchPng(theme.title, categorySlug, categoryName);
    }
    const eyecatchUrl = png ? await uploadEyecatch(png, slug) : null;

    // 既定CTA（hasCta 判定用）
    const ctaRows = await restSelect<{ id: string }>(
      "ctas?select=id&is_active=is.true&order=sort_order.asc&limit=1",
      0,
    );
    const ctaId = ctaRows && ctaRows.length > 0 ? ctaRows[0].id : null;

    // 7〜9. 品質チェック → 修正ループ（最大 maxRevisions 回）
    let revision = 0;
    let report = await runQualityChecks(
      {
        title: theme.title,
        body,
        seoTitle,
        metaDescription,
        articleType: theme.article_type,
        articleGoal: theme.article_goal,
        hasCta: ctaId !== null,
        hasImage: eyecatchUrl !== null,
        sourceUrls: theme.industryMaterial
          ? [theme.industryMaterial.url]
          : [],
        sourceName: theme.industryMaterial?.sourceName,
        sourceDate: theme.industryMaterial?.publishedAt,
      },
      settings,
    );
    let lastResults: CheckResult[] = report.results;
    let promptFix = "";

    while (!report.passed && revision < maxRevisions) {
      // 次の修正呼び出しで上限を確実に超える見込みでも、呼び出し前に打ち切る
      if (perArticleCostLimit > 0 && cost >= perArticleCostLimit) {
        throw new Error(
          `1記事あたりのコスト上限（$${perArticleCostLimit}）に達したため修正を中断しました（概算 $${cost.toFixed(4)}）`,
        );
      }
      revision += 1;
      promptFix = interpolate(await getActivePrompt("fix"), {
        body,
        failed_items: report.failedItems.join("、"),
        ng_expressions: ngStr,
      });
      // 文字数の過不足は fix プロンプト（既定は“最小限修正”）だけでは直らないため明示指示を足す
      const curChars = body.replace(/\s/g, "").length;
      const needsMore =
        report.failedItems.some((f) => f.includes("文字数")) && curChars < bodyMinChars;
      const needsTrim =
        report.failedItems.some((f) => f.includes("文字数")) && curChars > bodyMaxChars;
      if (needsMore) {
        promptFix +=
          `\n\n【重要】本文が短すぎます（現在約${curChars}字）。各セクションに具体的な手順・確認項目・注意点・背景説明を加筆し、` +
          `全体で${bodyMinChars}〜${bodyMaxChars}字にしてください。既存の主張・見出しは保ち、数値は新たに創作しないこと。`;
      } else if (needsTrim) {
        promptFix +=
          `\n\n【重要】本文が長すぎます（現在約${curChars}字）。冗長な繰り返し・重複説明を削り、` +
          `${bodyMinChars}〜${bodyMaxChars}字に収めてください。見出し構成と要点は保ち、数値は新たに創作しないこと。`;
      }
      const fixRes = await callText({
        prompt: promptFix,
        model,
        maxTokens: bodyMaxTokens,
        thinking: premium && (needsMore || needsTrim),
      });
      track(fixRes);
      body = fixRes.text;
      if (theme.industryMaterial) {
        body = appendIndustrySource(
          body,
          formatIndustrySourceLine({
            title: theme.industryMaterial.title,
            publishedAt: theme.industryMaterial.publishedAt,
            url: theme.industryMaterial.url,
          }),
        );
      }
      report = await runQualityChecks(
        {
          title: theme.title,
          body,
          seoTitle,
          metaDescription,
          articleType: theme.article_type,
          articleGoal: theme.article_goal,
          hasCta: ctaId !== null,
          hasImage: eyecatchUrl !== null,
          sourceUrls: theme.industryMaterial
            ? [theme.industryMaterial.url]
            : [],
          sourceName: theme.industryMaterial?.sourceName,
          sourceDate: theme.industryMaterial?.publishedAt,
        },
        settings,
      );
      lastResults = report.results;
    }

    // 10. 不合格の扱い
    // keepFailed=false のときだけ「完全に破棄」（記事を保存せずログのみ）。
    if (!report.passed && !keepFailed) {
      await restUpdate(`generation_logs?id=eq.${logId}`, {
        prompt_structure: promptStructure,
        prompt_body: bodyPrompt,
        prompt_seo: seoPrompt,
        prompt_fix: promptFix || null,
        draft_first: firstDraft,
        draft_final: body,
        revision_count: revision,
        status: "failed",
        error_message: `品質チェック不合格のため破棄：${report.failedItems.join("、")}`,
        input_tokens: inputTokens,
        output_tokens: outputTokens,
        estimated_cost: cost,
        finished_at: new Date().toISOString(),
      });
      if (theme.id) {
        await restUpdate(`themes?id=eq.${theme.id}`, {
          status: "generated",
          generated_at: new Date().toISOString(),
        });
      }
      await notifySlack(
        `記事生成：品質チェック不合格のため破棄「${theme.title}」 不合格項目：${report.failedItems.join("、")}`,
      );
      return {
        status: "failed",
        message: `「${theme.title}」は品質チェック不合格のため破棄しました（${report.failedItems.join("、")}）`,
      };
    }

    // 合格 or「不合格でも下書き保存」。不合格は必ず下書き（自動公開しない）＋不合格バッジ付き。
    // プレミアム：本文中の図版を生成して挿入（合格時のみ。不合格の下書きには画像コストをかけない）。
    // 見出しだけでなく、直後の本文抜粋を渡して節の内容に沿った図にする。
    if (inBodyImageCount > 0 && report.passed) {
      const headingRe = /^##\s+(.+)$/gm;
      const headings: { text: string; index: number; lineStart: number }[] = [];
      let hm: RegExpExecArray | null;
      while ((hm = headingRe.exec(body)) !== null) {
        headings.push({
          text: hm[1].trim(),
          index: hm.index + hm[0].length,
          lineStart: hm.index,
        });
      }
      // 先頭と末尾（まとめ/FAQ）を避け、均等に最大 inBodyImageCount 箇所へ
      const candidates = headings.slice(1, Math.max(1, headings.length - 1));
      const picks: {
        text: string;
        index: number;
        lineStart: number;
        headingPos: number;
      }[] = [];
      if (candidates.length > 0) {
        const step = Math.max(1, Math.floor(candidates.length / inBodyImageCount));
        for (let i = 0; i < candidates.length && picks.length < inBodyImageCount; i += step) {
          const c = candidates[i];
          const headingPos = headings.findIndex((h) => h.lineStart === c.lineStart);
          picks.push({ ...c, headingPos });
        }
      }
      const styleSeed = Date.now() % 97;
      // 後ろから挿入して index のズレを防ぐ
      for (let k = picks.length - 1; k >= 0; k--) {
        if (perArticleCostLimit > 0 && cost >= perArticleCostLimit) break;
        const p = picks[k];
        const nextHeading = headings[p.headingPos + 1];
        const sectionEnd = nextHeading?.lineStart ?? body.length;
        const sectionExcerpt = extractSectionExcerpt(body, p.index, sectionEnd);
        const composition = pickFigureComposition(k, styleSeed);
        const style = pickFigureStyle(k, styleSeed);
        console.log(
          `[figure] #${k + 1} heading="${p.text.slice(0, 40)}" excerpt=${sectionExcerpt.slice(0, 80)}…`,
        );
        const img = await generateAiEyecatchPng(p.text, categoryName, {
          quality: imageQuality,
          role: "figure",
          articleTitle: theme.title,
          sectionExcerpt,
          figureIndex: k,
          figureCount: picks.length,
          style,
          variantHint: composition,
        });
        if (!img) continue;
        const url = await uploadEyecatch(
          img.png,
          `${slug}-fig${k + 1}-${styleSeed.toString(36)}`,
        );
        inputTokens += img.inputTokens;
        outputTokens += img.outputTokens;
        cost += img.costUsd;
        if (url) {
          const md = `\n\n![${p.text}](${url})\n`;
          body = body.slice(0, p.index) + md + body.slice(p.index);
        }
      }
    }

    // いったん必ず下書きで保存し、記録がすべて終わってから公開へ切り替える（途中で失敗した記事を公開しない）。
    // 記事を保存できた時点で「失敗」ではないので、履歴のステータスは記事状態に合わせる（要確認は error_message で示す）。
    let articleStatus: "published" | "draft" = "draft";

    // 狙うキーワードがあれば tags に載せ、公開ページの meta / 関連の手掛かりにする
    const keywordTag = theme.target_keyword?.trim();
    const articleTags = keywordTag ? [keywordTag.slice(0, 80)] : [];

    // 記事を保存
    const articlePayload: Record<string, unknown> = {
      theme_id: theme.id,
      category_id: theme.category_id,
      cta_id: ctaId,
      title: theme.title,
      slug,
      body,
      excerpt: excerptFrom(body),
      article_type: theme.article_type,
      status: articleStatus,
      tags: articleTags,
      seo_title: seoTitle.slice(0, 200),
      meta_description: metaDescription.slice(0, 400),
      eyecatch_url: eyecatchUrl,
      char_count: body.replace(/\s/g, "").length,
      revision_count: revision,
      quality_score: report.results.find((r) => r.layer === 3)?.score ?? null,
      quality_layers_passed: report.passedLayers,
      quality_layers_total: report.checkedLayers,
      failed_check_items: report.failedItems,
      published_at: null,
      source_urls: theme.industryMaterial
        ? [theme.industryMaterial.url]
        : [],
    };
    if (theme.article_goal) articlePayload.article_goal = theme.article_goal;
    let articleRows: { id: string }[];
    try {
      articleRows = await restInsert<{ id: string }>("articles", articlePayload);
    } catch (e) {
      if (!theme.article_goal) throw e;
      delete articlePayload.article_goal;
      articleRows = await restInsert<{ id: string }>("articles", articlePayload);
    }
    const articleId = articleRows[0].id;

    // 版管理（初稿・最終稿）
    const versions: unknown[] = [
      {
        article_id: articleId,
        generation_log_id: logId,
        version_number: 0,
        title: theme.title,
        body: firstDraft,
        is_first_draft: true,
        is_final: revision === 0,
        editor: "ai",
      },
    ];
    if (revision > 0) {
      versions.push({
        article_id: articleId,
        generation_log_id: logId,
        version_number: revision,
        title: theme.title,
        body,
        is_first_draft: false,
        is_final: true,
        editor: "ai",
      });
    }
    await restInsert("article_versions", versions);

    // 品質チェック結果を保存
    await persistQualityChecks(logId, articleId, revision, lastResults);

    // 埋め込みベクトル（重複判定用）
    const [titleVec, bodyVec] = await Promise.all([embed(theme.title), embed(body)]);
    if (titleVec || bodyVec) {
      await restInsert("article_embeddings", {
        article_id: articleId,
        model: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
        title_embedding: titleVec ? toVectorLiteral(titleVec) : null,
        body_embedding: bodyVec ? toVectorLiteral(bodyVec) : null,
      });
    }

    // generation_log を更新
    await restUpdate(`generation_logs?id=eq.${logId}`, {
      article_id: articleId,
      prompt_structure: promptStructure,
      prompt_body: bodyPrompt,
      prompt_seo: seoPrompt,
      prompt_fix: promptFix || null,
      draft_first: firstDraft,
      draft_final: body,
      revision_count: revision,
      status: articleStatus,
      error_message: report.passed
        ? null
        : `品質チェック不合格（下書き保存）：${report.failedItems.join("、")}`,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost: cost,
      finished_at: new Date().toISOString(),
      published_at: null,
    });

    // テーマ在庫を使う運用時のみ生成済みに更新（その場生成では id=null でスキップ）
    if (theme.id) {
      await restUpdate(`themes?id=eq.${theme.id}`, {
        status: "generated",
        generated_at: new Date().toISOString(),
      });
    }

    // 自動公開。生成中にOFFへ変えた場合も効くよう、設定は公開の直前に読み直す
    let publishError = "";
    if (
      shouldAutoPublish({
        scheduled: opts?.scheduled === true && !opts.manualTheme,
        autoPublishEnabled: getBool(
          await loadSettings(),
          "auto_publish_enabled",
          false,
        ),
        qualityPassed: report.passed,
        articleGoal: theme.article_goal,
      })
    ) {
      const publishedAt = new Date().toISOString();
      try {
        // この回に作った下書きだけを公開する
        const rows = await restUpdate<{ id: string }>(
          `articles?id=eq.${articleId}&status=eq.draft`,
          { status: "published", published_at: publishedAt },
        );
        if (rows.length !== 1) throw new Error("公開する下書きが見つかりません");
        articleStatus = "published";
      } catch (e) {
        publishError = e instanceof Error ? e.message : String(e);
        console.error("[pipeline] 自動公開に失敗", e);
      }
      if (articleStatus === "published") {
        try {
          await restUpdate(`generation_logs?id=eq.${logId}`, {
            status: "published",
            published_at: publishedAt,
          });
        } catch (e) {
          console.error("[pipeline] 公開後の履歴更新に失敗", e);
        }
      }
    }

    // 通知
    if (articleStatus === "published") {
      await notifySlack(
        `記事を公開しました「${theme.title}」\n${SITE_URL}/articles/${slug}`,
      );
    } else {
      const label = report.passed ? "下書き" : "下書き（要確認）";
      await notifySlack(
        `記事生成：${label}「${theme.title}」（修正${revision}回）${
          report.passed ? "" : `／不合格項目：${report.failedItems.join("、")}`
        }${publishError ? `／自動公開に失敗：${publishError}` : ""}`,
      );
    }
    if (
      !opts?.manualTheme &&
      shouldAdvanceGoalCursor({ qualityPassed: report.passed })
    ) {
      try {
        await advanceGoalCursor();
      } catch (e) {
        console.error("[pipeline] 生成順の更新に失敗", e);
      }
    }
    return {
      status: report.passed ? articleStatus : "failed",
      message: `「${theme.title}」を${
        !report.passed ? "下書き保存（品質チェック不合格・要確認）" : articleStatus === "published" ? "公開" : "下書き保存"
      }しました`,
      articleId,
      slug,
      qualityPassed: report.passed,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    await restUpdate(`generation_logs?id=eq.${logId}`, {
      status: "failed",
      error_message: msg,
      input_tokens: inputTokens,
      output_tokens: outputTokens,
      estimated_cost: cost,
      finished_at: new Date().toISOString(),
    });
    await notifySlack(`記事生成：エラーで失敗「${theme.title}」 ${msg}`);
    return { status: "failed", message: `生成エラー：${msg}` };
  }
}
