import type { ArticleGoal } from "@/lib/article-goal";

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

export interface ArticlePromoPlan {
  product: PromoProduct | null;
  showBody: boolean;
  showFooter: boolean;
}

/**
 * 型が保存済みなら型で決める。
 * 未保存は従来どおりカテゴリー基準。
 */
export function promoPlanForArticle(input: {
  articleGoal?: ArticleGoal | null;
  categorySlug: string;
}): ArticlePromoPlan {
  const goal = input.articleGoal ?? null;
  if (!goal) {
    return {
      product: promoProductForCategory(input.categorySlug),
      showBody: true,
      showFooter: true,
    };
  }
  if (goal === "deal") {
    return { product: "bakusoq", showBody: true, showFooter: true };
  }
  if (goal === "people") {
    return { product: "ninkuboxx", showBody: true, showFooter: true };
  }
  if (goal === "field") {
    return { product: "bakusoq", showBody: false, showFooter: true };
  }
  return { product: null, showBody: false, showFooter: false };
}
