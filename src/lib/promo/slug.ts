import { restSelect } from "@/lib/supabase/rest";
import { PROMO_TOP_SLUG } from "@/lib/promo/utm";

const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function isPromoSlugFormat(slug: string): boolean {
  return slug === PROMO_TOP_SLUG || SLUG_RE.test(slug);
}

export async function isPublishedArticleSlug(slug: string): Promise<boolean> {
  if (!SLUG_RE.test(slug) || slug === PROMO_TOP_SLUG) return false;
  const rows = await restSelect<{ slug: string }>(
    `articles?select=slug&slug=eq.${encodeURIComponent(slug)}&status=eq.published&limit=1`,
    0,
  );
  return Boolean(rows && rows.length > 0);
}

/** バナー計測の slug。公開中の記事か top だけ。 */
export async function isAllowedPromoSlug(slug: string): Promise<boolean> {
  if (slug === PROMO_TOP_SLUG) return true;
  return isPublishedArticleSlug(slug);
}
