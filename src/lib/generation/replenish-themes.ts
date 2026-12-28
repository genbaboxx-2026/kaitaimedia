import { restInsert, restSelect } from "@/lib/supabase/rest";
import { loadPublicCategories } from "@/lib/supabase/categories";
import { suggestThemes } from "@/lib/generation/theme-suggest";
import type { ArticleGoal } from "@/lib/article-goal";

// 未生成テーマの在庫を target 件まで自動補充する。
// 定期生成では使わない。AI失敗時はダミーを入れない。
export async function replenishThemes(
  target = 20,
  goal?: ArticleGoal,
): Promise<number> {
  const pending = await restSelect<{ id: string }>(
    "themes?select=id&status=eq.pending",
    0,
  );
  if (pending === null) return 0;
  const have = pending.length;
  if (have >= target) return 0;

  const need = target - have;
  const { themes } = await suggestThemes(need, "", goal);

  const cats = await loadPublicCategories();
  const bySlug = new Map(cats.map((c) => [c.slug, c.id]));

  const rows = themes.filter((t) => bySlug.has(t.categorySlug)).map((t) => ({
    title: t.title,
    category_id: bySlug.get(t.categorySlug),
    target_keyword: t.targetKeyword,
    article_type: t.articleType,
    article_goal: t.articleGoal ?? goal ?? null,
    priority: t.priority,
    status: "pending",
  }));
  if (rows.length === 0) return 0;

  await restInsert("themes", rows);
  return rows.length;
}
