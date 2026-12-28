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

interface DuplicateJson {
  duplicate?: unknown;
  matched_title?: unknown;
  reason?: unknown;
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

export async function judgeSubjectDuplicate(input: {
  title: string;
  keyword: string;
  existing: DuplicateArticleRef[];
  prompt?: string;
  model?: string;
}): Promise<DuplicateJudgement> {
  const title = input.title.trim();
  if (!title) {
    throw new Error("重複判定する題名が空です");
  }
  if (input.existing.length === 0) {
    return { duplicate: false, matchedTitle: "", reason: "既存記事なし" };
  }

  const template = input.prompt ?? (await getActivePrompt("duplicate_check"));
  const settings = input.model ? null : await loadSettings();
  const model = input.model ?? getModel(settings ?? {});
  const prompt = interpolate(template, {
    title,
    keyword: input.keyword.trim() || "なし",
    existing: formatExisting(input.existing),
  });

  const res = await callJson<DuplicateJson>({
    prompt,
    model,
    maxTokens: 800,
  });
  const duplicate = asBoolean(res.data?.duplicate);
  if (duplicate === null) {
    throw new Error("重複判定のJSONに duplicate がありません");
  }
  const matchedTitle =
    typeof res.data.matched_title === "string" ? res.data.matched_title.trim() : "";
  const reason =
    typeof res.data.reason === "string" ? res.data.reason.trim() : "";
  return { duplicate, matchedTitle, reason };
}
