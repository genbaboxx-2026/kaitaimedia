import { NextResponse } from "next/server";
import { restRpcOk } from "@/lib/supabase/rest";
import { countSkipReason } from "@/lib/analytics/skip-count";
import { isPublishedArticleSlug } from "@/lib/promo/slug";

// 記事が「読まれた」（10秒以上表示し、スクロールもした）ことを記録する。
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      slug?: string;
      visitorKey?: string;
    };
    const slug = String(body.slug ?? "")
      .trim()
      .toLowerCase();
    const visitorKey = String(body.visitorKey ?? "").trim();
    if (!slug || visitorKey.length < 8 || visitorKey.length > 80) {
      return NextResponse.json({ ok: false }, { status: 400 });
    }
    if (!(await isPublishedArticleSlug(slug))) {
      return NextResponse.json({ ok: false, error: "invalid slug" }, { status: 400 });
    }

    const skip = await countSkipReason(req);
    if (skip) {
      return NextResponse.json({ ok: true, skipped: skip });
    }

    const ok = await restRpcOk("record_article_read", {
      p_slug: slug,
      p_visitor_key: visitorKey,
    });
    if (!ok) console.error("[articles/read] 読まれた数の記録に失敗", slug);
    return NextResponse.json({ ok });
  } catch (e) {
    console.error("[articles/read]", e instanceof Error ? e.message : e);
    return NextResponse.json({ ok: false });
  }
}
