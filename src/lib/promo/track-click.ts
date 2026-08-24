/** サイドバーPRバナークリックを記録（失敗してもUIは止めない） */
export function trackPromoClick(product: "bakusoq" | "ninkuboxx"): void {
  try {
    void fetch("/api/promo/click", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ product }),
      keepalive: true,
    });
  } catch {
    // ignore
  }
}
