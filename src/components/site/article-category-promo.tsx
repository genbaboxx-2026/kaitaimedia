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
  const wrapClass =
    placement === "body"
      ? "mx-auto my-8 w-full max-w-[360px] lg:hidden"
      : placement === "footer"
        ? "mx-auto my-8 w-full max-w-[360px]"
        : "my-8";
  return (
    <div className={wrapClass}>
      {product === "ninkuboxx" ? (
        <NinkuboxxSidebarBanner placement={placement} />
      ) : (
        <BakusoqSidebarBanner placement={placement} />
      )}
    </div>
  );
}
