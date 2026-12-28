import { NextResponse } from "next/server";
import { restRpcOk } from "@/lib/supabase/rest";
import { parsePromoPlacement } from "@/lib/promo/placement";

const PRODUCTS = new Set(["bakusoq", "ninkuboxx"]);

/** PRバナーのクリックを +1（失敗してもUXは落とさない） */
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      product?: string;
      placement?: string;
    };
    const key = String(body.product ?? "")
      .trim()
      .toLowerCase();
    if (!PRODUCTS.has(key)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    const placement = parsePromoPlacement(body.placement);
    // 位置付きRPCが未適用なら、従来の product のみへ倒す（二重計上しない）
    const placed = await restRpcOk("increment_promo_click", {
      p_product: key,
      p_placement: placement,
    });
    if (!placed) {
      await restRpcOk("increment_promo_click", { p_product: key });
    }
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
