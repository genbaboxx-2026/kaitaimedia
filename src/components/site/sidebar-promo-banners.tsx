import { BakusoqSidebarBanner } from "@/components/site/bakusoq-modal";
import { NinkuboxxSidebarBanner } from "@/components/site/ninkuboxx-modal";
import type { PromoPlacement } from "@/lib/promo/placement";
import { PROMO_TOP_SLUG } from "@/lib/promo/utm";

export { BakusoqSidebarBanner, NinkuboxxSidebarBanner };

/** BAKUSOQ / NiNKU を並べる */
export function SidebarPromoStack({
  className = "",
  placement = "sidebar",
  slug = PROMO_TOP_SLUG,
}: {
  className?: string;
  placement?: PromoPlacement;
  slug?: string;
}) {
  return (
    <div className={`space-y-4 ${className}`}>
      <BakusoqSidebarBanner placement={placement} slug={slug} />
      <NinkuboxxSidebarBanner placement={placement} slug={slug} />
    </div>
  );
}
