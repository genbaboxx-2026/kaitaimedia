import type { PromoPlacement, PromoProduct } from "@/lib/promo/placement";

/** PRバナークリックを記録（失敗してもUIは止めない） */
export function trackPromoClick(
  product: PromoProduct,
  placement: PromoPlacement = "sidebar",
): void {
  try {
    void fetch("/api/promo/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product, placement }),
      keepalive: true,
    });
  } catch {
    // ignore
  }
}
