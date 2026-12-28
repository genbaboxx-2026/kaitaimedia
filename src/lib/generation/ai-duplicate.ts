import { callJson } from "@/lib/ai/client";
import { getActivePrompt, interpolate } from "@/lib/ai/prompts";
import { getModel, loadSettings } from "@/lib/ai/settings";

export interface DuplicateArticleRef {
  title: string;
  keyword: string;
}

export interface DuplicateJudgement {
  duplicate: boolean;
  matchedTitle: string;
  reason: string;
}

export interface DuplicateCallResult extends DuplicateJudgement {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface DuplicateBatchItem extends DuplicateJudgement {
  title: string;
}

export interface DuplicateBatchResult {
  results: DuplicateBatchItem[];
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

interface DuplicateJson {
  duplicate?: unknown;
  matched_title?: unknown;
  reason?: unknown;
  title?: unknown;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (value === "true") return true;
  if (value === "false") return false;
  return null;
}

function formatExisting(articles: DuplicateArticleRef[]): string {
  if (articles.length === 0) return "（既存記事なし）";
  return articles
    .map(
      (a, i) =>
        `${i + 1}. 題名: ${a.title}\n   キーワード: ${a.keyword || "なし"}`,
    )
    .join("\n");
}

function formatCandidates(
  candidates: { title: string; keyword: string }[],
): string {
  return candidates
    .map(
      (c, i) =>
        `${i + 1}. 題名: ${c.title}\n   キーワード: ${c.keyword.trim() || "なし"}`,
    )
    .join("\n");
}

function parseJudgement(data: DuplicateJson | undefined): DuplicateJudgement {
  const duplicate = asBoolean(data?.duplicate);
  if (duplicate === null) {
    throw new Error("重複判定のJSONに duplicate がありません");
  }
  const matchedTitle =
    typeof data?.matched_title === "string" ? data.matched_title.trim() : "";
  const reason = typeof data?.reason === "string" ? data.reason.trim() : "";
  return { duplicate, matchedTitle, reason };
}

async function resolveModel(model?: string): Promise<string> {
  if (model) return model;
  const settings = await loadSettings();
  return getModel(settings);
}

export async function judgeSubjectDuplicate(input: {
  title: string;
  keyword: string;
  existing: DuplicateArticleRef[];
  prompt?: string;
  model?: string;
}): Promise<DuplicateCallResult> {
  const title = input.title.trim();
  if (!title) {
    throw new Error("重複判定する題名が空です");
  }
  if (input.existing.length === 0) {
    return {
      duplicate: false,
      matchedTitle: "",
      reason: "既存記事なし",
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
  }

  const template = input.prompt ?? (await getActivePrompt("duplicate_check"));
  const model = await resolveModel(input.model);
  const prompt = interpolate(template, {
    title,
    keyword: input.keyword.trim() || "なし",
    existing: formatExisting(input.existing),
  });

  const res = await callJson<DuplicateJson>({
    prompt,
    model,
    maxTokens: 2000,
  });
  return {
    ...parseJudgement(res.data),
    inputTokens: res.inputTokens,
    outputTokens: res.outputTokens,
    costUsd: res.costUsd,
  };
}

export async function judgeSubjectDuplicates(input: {
  candidates: { title: string; keyword: string }[];
  existing: DuplicateArticleRef[];
  prompt?: string;
  model?: string;
}): Promise<DuplicateBatchResult> {
  const candidates = input.candidates
    .map((c) => ({ title: c.title.trim(), keyword: c.keyword }))
    .filter((c) => c.title);
  if (candidates.length === 0) {
    return { results: [], inputTokens: 0, outputTokens: 0, costUsd: 0 };
  }
  if (candidates.length === 1) {
    const one = await judgeSubjectDuplicate({
      title: candidates[0].title,
      keyword: candidates[0].keyword,
      existing: input.existing,
      prompt: input.prompt,
      model: input.model,
    });
    return {
      results: [{ title: candidates[0].title, ...one }],
      inputTokens: one.inputTokens,
      outputTokens: one.outputTokens,
      costUsd: one.costUsd,
    };
  }
  if (input.existing.length === 0) {
    return {
      results: candidates.map((c) => ({
        title: c.title,
        duplicate: false,
        matchedTitle: "",
        reason: "既存記事なし",
      })),
      inputTokens: 0,
      outputTokens: 0,
      costUsd: 0,
    };
  }

  const template =
    input.prompt ?? (await getActivePrompt("duplicate_check_batch"));
  const model = await resolveModel(input.model);
  const prompt = interpolate(template, {
    candidates: formatCandidates(candidates),
    existing: formatExisting(input.existing),
  });
  const res = await callJson<DuplicateJson[]>({
    prompt,
    model,
    maxTokens: 4000,
  });
  if (!Array.isArray(res.data)) {
    throw new Error("重複判定のJSONが配列ではありません");
  }
  const byTitle = new Map<string, DuplicateJson>();
  for (const row of res.data) {
    const title = typeof row?.title === "string" ? row.title.trim() : "";
    if (title) byTitle.set(title, row);
  }
  const results: DuplicateBatchItem[] = candidates.map((c, i) => {
    const row = byTitle.get(c.title) ?? res.data[i];
    return { title: c.title, ...parseJudgement(row) };
  });
  return {
    results,
    inputTokens: res.inputTokens,
    outputTokens: res.outputTokens,
    costUsd: res.costUsd,
  };
}
