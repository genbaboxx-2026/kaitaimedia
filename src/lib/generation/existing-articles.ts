import { restSelect } from "@/lib/supabase/rest";
import type { DuplicateArticleRef } from "@/lib/generation/ai-duplicate";

export async function loadExistingArticleRefs(
  excludeThemeId?: string | null,
): Promise<DuplicateArticleRef[]> {
  const [articles, themes] = await Promise.all([
    restSelect<{ title: string; tags: string[] | null }>(
      "articles?select=title,tags&order=id.asc",
      0,
    ),
    restSelect<{ id: string; title: string; target_keyword: string | null }>(
      "themes?select=id,title,target_keyword&order=id.asc",
      0,
    ),
  ]);
  if (articles === null || themes === null) {
    throw new Error("既存記事の一覧を取得できませんでした");
  }
  const refs: DuplicateArticleRef[] = [
    ...articles.map((r) => ({
      title: r.title,
      keyword: (r.tags ?? []).filter(Boolean).join(" "),
    })),
    ...themes
      .filter((r) => !excludeThemeId || r.id !== excludeThemeId)
      .map((r) => ({
        title: r.title,
        keyword: r.target_keyword?.trim() ?? "",
      })),
  ];
  return refs.filter((r) => r.title.trim());
}
