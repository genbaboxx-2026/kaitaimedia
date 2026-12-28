import { isBlockedTheme } from "@/lib/generation/theme-policy";
import { parseArticleGoal, type ArticleGoal } from "@/lib/article-goal";

export interface QueueCandidate {
  id: string;
  title: string;
  article_goal?: string | null;
  categorySlug?: string | null;
}

export function queuedThemesForGoal<T extends QueueCandidate>(
  rows: T[],
  goal: ArticleGoal,
): T[] {
  return rows.filter((row) => parseArticleGoal(row.article_goal) === goal);
}

export function blockedThemeReason(
  title: string,
  categorySlug?: string | null,
): string | null {
  if (!isBlockedTheme(title, categorySlug)) return null;
  return "法令・アスベストなど対象外のため除外";
}

export function duplicateThemeReason(matchedTitle: string): string {
  return `対象・作業・目的が既存記事と重なるため除外（${matchedTitle}）`;
}

/** 品質チェック合格、または業界の材料がないときだけ次の型へ進む */
export function shouldAdvanceGoalCursor(input: {
  qualityPassed?: boolean;
  skipToNextGoal?: boolean;
}): boolean {
  return Boolean(input.qualityPassed || input.skipToNextGoal);
}

/**
 * 業界の回で使える発表がなかったとき、次の型へ進めるか。
 * 材料なし、または最大3件が重複・対象外なら進める。
 */
export function industrySkipToNextGoal(input: {
  tried: number;
  accepted: boolean;
}): boolean {
  if (input.accepted) return false;
  return true;
}

export function pickNextQueuedCandidate<T extends QueueCandidate>(
  rows: T[],
  goal: ArticleGoal,
  excludedIds: Set<string>,
): T | null {
  for (const row of queuedThemesForGoal(rows, goal)) {
    if (excludedIds.has(row.id)) continue;
    return row;
  }
  return null;
}
