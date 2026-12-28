export type PromoProduct = "bakusoq" | "ninkuboxx";
export type PromoPlacement = "sidebar" | "body" | "footer";

export const PROMO_PLACEMENTS: PromoPlacement[] = [
  "sidebar",
  "body",
  "footer",
];

export const PROMO_PLACEMENT_LABELS: Record<PromoPlacement, string> = {
  sidebar: "サイドバー",
  body: "本文中",
  footer: "本文末",
};

export function parsePromoPlacement(raw: unknown): PromoPlacement {
  const v = String(raw ?? "")
    .trim()
    .toLowerCase();
  if (v === "body" || v === "footer" || v === "sidebar") return v;
  return "sidebar";
}

/** 経営・採用カテゴリは NiNKU BOXX、それ以外は BAKUSOQ */
export function promoProductForCategory(
  categorySlug: string,
): PromoProduct {
  return categorySlug === "management" ? "ninkuboxx" : "bakusoq";
}
