import { BakusoqSidebarBanner } from "@/components/site/bakusoq-modal";
import { NinkuboxxSidebarBanner } from "@/components/site/ninkuboxx-modal";
import {
  promoProductForCategory,
  type PromoPlacement,
} from "@/lib/promo/placement";

/** 経営・採用は NiNKU BOXX、それ以外は BAKUSOQ。本文中・本文末用。 */
export function ArticleCategoryPromo({
  categorySlug,
  placement,
}: {
  categorySlug: string;
  placement: PromoPlacement;
}) {
  const product = promoProductForCategory(categorySlug);
  return (
    <div className="my-8">
      {product === "ninkuboxx" ? (
        <NinkuboxxSidebarBanner placement={placement} />
      ) : (
        <BakusoqSidebarBanner placement={placement} />
      )}
    </div>
  );
}
