import type { ArticleType } from "@/lib/types";

export type ArticleGoal = "deal" | "field" | "people" | "industry";

export const ARTICLE_GOALS: ArticleGoal[] = [
  "deal",
  "field",
  "people",
  "industry",
];

export const ARTICLE_GOAL_LABEL: Record<ArticleGoal, string> = {
  deal: "商談",
  field: "現場",
  people: "人と組織",
  industry: "業界",
};

/** SQL未適用時の既定。適用後は settings.generation_goal_sequence を使う */
export const DEFAULT_GOAL_SEQUENCE: ArticleGoal[] = [
  "deal",
  "field",
  "deal",
  "industry",
  "people",
  "deal",
  "field",
  "people",
  "deal",
  "industry",
];

export function isArticleGoal(value: unknown): value is ArticleGoal {
  return (
    value === "deal" ||
    value === "field" ||
    value === "people" ||
    value === "industry"
  );
}

export function parseArticleGoal(value: unknown): ArticleGoal | null {
  return isArticleGoal(value) ? value : null;
}

export function parseGoalSequence(raw: string | undefined): ArticleGoal[] {
  if (!raw) return [...DEFAULT_GOAL_SEQUENCE];
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return [...DEFAULT_GOAL_SEQUENCE];
    }
    const seq = parsed.filter(isArticleGoal);
    return seq.length > 0 ? seq : [...DEFAULT_GOAL_SEQUENCE];
  } catch {
    return [...DEFAULT_GOAL_SEQUENCE];
  }
}

/** 既存の article_type（A/B/C）は残し、新規生成時だけ目的から対応させる */
export function articleTypeForGoal(goal: ArticleGoal): ArticleType {
  if (goal === "people") return "B";
  if (goal === "industry") return "C";
  return "A";
}

export function goalInstructionKey(goal: ArticleGoal): string {
  return `goal_instruction_${goal}`;
}
