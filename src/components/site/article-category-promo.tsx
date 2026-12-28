import { BakusoqSidebarBanner } from "@/components/site/bakusoq-modal";
import { NinkuboxxSidebarBanner } from "@/components/site/ninkuboxx-modal";
import {
  promoPlanForArticle,
  type PromoPlacement,
} from "@/lib/promo/placement";
import type { ArticleGoal } from "@/lib/article-goal";
import { PROMO_TOP_SLUG } from "@/lib/promo/utm";

/** 型があれば型でPRを決める。未保存はカテゴリー基準。 */
export function ArticleCategoryPromo({
  categorySlug,
  articleGoal,
  placement,
  slug = PROMO_TOP_SLUG,
}: {
  categorySlug: string;
  articleGoal?: ArticleGoal | null;
  placement: PromoPlacement;
  slug?: string;
}) {
  const plan = promoPlanForArticle({ articleGoal, categorySlug });
  if (placement === "body" && !plan.showBody) return null;
  if (placement === "footer" && !plan.showFooter) return null;
  if (!plan.product) return null;
  const product = plan.product;
  const wrapClass =
    placement === "body"
      ? "mx-auto my-8 w-full max-w-[360px] lg:hidden"
      : placement === "footer"
        ? "mx-auto my-8 w-full max-w-[360px]"
        : "my-8";
  return (
    <div className={wrapClass}>
      {product === "ninkuboxx" ? (
        <NinkuboxxSidebarBanner placement={placement} slug={slug} />
      ) : (
        <BakusoqSidebarBanner placement={placement} slug={slug} />
      )}
    </div>
  );
}
