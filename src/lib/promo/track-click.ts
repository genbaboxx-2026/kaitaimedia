import type { PromoPlacement, PromoProduct } from "@/lib/promo/placement";

export type PromoEventType = "banner" | "outbound";

function postPromoEvent(body: {
  product: PromoProduct;
  placement: PromoPlacement;
  slug: string;
  eventType: PromoEventType;
}): void {
  try {
    void fetch("/api/promo/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      keepalive: true,
    });
  } catch {
    // 記録失敗でもモーダルとリンクは止めない
  }
}

/** PRバナーを押した回数を記録（失敗してもUIは止めない） */
export function trackPromoClick(
  product: PromoProduct,
  placement: PromoPlacement = "sidebar",
  slug = "top",
): void {
  postPromoEvent({ product, placement, slug, eventType: "banner" });
}

/** サービスサイトへ進んだ回数を記録（失敗してもリンクは止めない） */
export function trackPromoOutbound(
  product: PromoProduct,
  placement: PromoPlacement,
  slug: string,
): void {
  postPromoEvent({ product, placement, slug, eventType: "outbound" });
}
