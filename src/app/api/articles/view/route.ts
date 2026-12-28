import { NextResponse } from "next/server";
import { restRpcOk } from "@/lib/supabase/rest";
import { countSkipReason } from "@/lib/analytics/skip-count";
import { isPublishedArticleSlug } from "@/lib/promo/slug";

// 記事の閲覧数を +1 する。失敗しても閲覧は止めない。
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      slug?: string;
      visitorKey?: string;
    };
    const slug = String(body.slug ?? "")
      .trim()
      .toLowerCase();
    if (!slug) return NextResponse.json({ ok: false }, { status: 400 });
    if (!(await isPublishedArticleSlug(slug))) {
      return NextResponse.json({ ok: false, error: "invalid slug" }, { status: 400 });
    }

    const skip = await countSkipReason(req);
    if (skip) {
      return NextResponse.json({ ok: true, skipped: skip });
    }

    const visitorKey = String(body.visitorKey ?? "").trim();
    await restRpcOk("increment_article_view", {
      p_slug: slug,
      ...(visitorKey ? { p_visitor_key: visitorKey } : {}),
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
