import { NextResponse } from "next/server";
import { restRpc } from "@/lib/supabase/rest";

// 記事の閲覧数を +1 する。view_count 列/RPC が未適用でも安全に無視される。
export async function POST(req: Request) {
  try {
    const body = (await req.json()) as {
      slug?: string;
      visitorKey?: string;
    };
    const slug = body.slug;
    if (!slug) return NextResponse.json({ ok: false }, { status: 400 });

    const visitorKey = String(body.visitorKey ?? "").trim();
    await restRpc("increment_article_view", {
      p_slug: slug,
      ...(visitorKey ? { p_visitor_key: visitorKey } : {}),
    });
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: false });
  }
}
