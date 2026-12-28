/** 統合前のカテゴリーと、移し先の公開カテゴリー */
export const LEGACY_CATEGORY_REDIRECTS: Readonly<Record<string, string>> = {
  hr: "management",
  asbestos: "waste",
  cost: "estimate",
  machinery: "field",
};

export function legacyCategoryTarget(slug: string | null | undefined): string | null {
  const key = (slug ?? "").trim();
  return Object.prototype.hasOwnProperty.call(LEGACY_CATEGORY_REDIRECTS, key)
    ? LEGACY_CATEGORY_REDIRECTS[key]
    : null;
}
