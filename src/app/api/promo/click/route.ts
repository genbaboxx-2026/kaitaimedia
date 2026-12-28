import { NextResponse } from "next/server";
import { restRpcOk } from "@/lib/supabase/rest";
import { parsePromoPlacement } from "@/lib/promo/placement";
import { countSkipReason } from "@/lib/analytics/skip-count";
import { isAllowedPromoSlug } from "@/lib/promo/slug";
import { PROMO_TOP_SLUG } from "@/lib/promo/utm";

const PRODUCTS = new Set(["bakusoq", "ninkuboxx"]);
const EVENT_TYPES = new Set(["banner", "outbound"]);

/** PRバナー押下とサービスサイト遷移を記録する。失敗してもUXは落とさない。 */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      product?: string;
      placement?: string;
      slug?: string;
      eventType?: string;
    };
    const key = String(body.product ?? "")
      .trim()
      .toLowerCase();
    if (!PRODUCTS.has(key)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const slug = String(body.slug ?? PROMO_TOP_SLUG)
      .trim()
      .toLowerCase();
    if (!(await isAllowedPromoSlug(slug))) {
      return NextResponse.json({ ok: false, error: "invalid slug" }, { status: 400 });
    }

    const eventType = String(body.eventType ?? "banner")
      .trim()
      .toLowerCase();
    if (!EVENT_TYPES.has(eventType)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }

    const placement = parsePromoPlacement(body.placement);
    const skip = await countSkipReason(req);
    if (skip) {
      return NextResponse.json({ ok: true, skipped: skip });
    }

    if (eventType === "banner") {
      const placed = await restRpcOk("increment_promo_click", {
        p_product: key,
        p_placement: placement,
      });
      if (!placed) {
        await restRpcOk("increment_promo_click", { p_product: key });
      }
    }

    await restRpcOk("increment_article_promo", {
      p_slug: slug,
      p_product: key,
      p_placement: placement,
      p_event_type: eventType,
    });

    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
