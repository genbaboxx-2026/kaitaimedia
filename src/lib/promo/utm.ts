import type { PromoPlacement, PromoProduct } from "@/lib/promo/placement";

export const PROMO_TOP_SLUG = "top";

export function buildPromoOutboundUrl(
  baseUrl: string,
  input: {
    product: PromoProduct;
    placement: PromoPlacement;
    slug: string;
  },
): string {
  const url = new URL(baseUrl);
  url.searchParams.set("utm_source", "kaitai_knowledge");
  url.searchParams.set("utm_medium", input.placement);
  url.searchParams.set("utm_campaign", input.product);
  url.searchParams.set("utm_content", input.slug);
  return url.toString();
}
