import { BakusoqSidebarBanner } from "@/components/site/bakusoq-modal";
import { NinkuboxxSidebarBanner } from "@/components/site/ninkuboxx-modal";
import type { PromoPlacement } from "@/lib/promo/placement";

export { BakusoqSidebarBanner, NinkuboxxSidebarBanner };

/** BAKUSOQ / NiNKU を並べる */
export function SidebarPromoStack({
  className = "",
  placement = "sidebar",
}: {
  className?: string;
  placement?: PromoPlacement;
}) {
  return (
    <div className={`space-y-4 ${className}`}>
      <BakusoqSidebarBanner placement={placement} />
      <NinkuboxxSidebarBanner placement={placement} />
    </div>
  );
}
