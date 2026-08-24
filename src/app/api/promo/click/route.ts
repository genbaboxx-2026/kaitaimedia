import { NextResponse } from "next/server";
import { restRpc } from "@/lib/supabase/rest";

const PRODUCTS = new Set(["bakusoq", "ninkuboxx"]);

/** サイドバーPRバナーのクリックを +1（失敗してもUXは落とさない） */
export async function POST(req: Request) {
  try {
    const { product } = (await req.json()) as { product?: string };
    const key = String(product ?? "")
      .trim()
      .toLowerCase();
    if (!PRODUCTS.has(key)) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    await restRpc("increment_promo_click", { p_product: key });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
