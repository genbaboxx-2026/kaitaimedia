import { restSelect } from "@/lib/supabase/rest";

export interface PublicCategoryRow {
  id: string;
  slug: string;
  name: string;
}

export const INVALID_CATEGORY_MESSAGE =
  "公開中のカテゴリーを選んでください";

/** 記事に設定できる、公開中のカテゴリー */
export async function loadPublicCategories(): Promise<PublicCategoryRow[]> {
  const rows = await restSelect<PublicCategoryRow>(
    "categories?select=id,slug,name&is_active=eq.true&order=sort_order.asc",
    0,
  );
  if (!rows || rows.length === 0) {
    throw new Error("公開中のカテゴリー一覧を取得できませんでした");
  }
  return rows;
}

/** 公開中のカテゴリーの id。対象外ならエラーにする */
export async function requirePublicCategoryId(slug: string): Promise<string> {
  const rows = await loadPublicCategories();
  const found = rows.find((c) => c.slug === slug);
  if (!found) throw new Error(INVALID_CATEGORY_MESSAGE);
  return found.id;
}
