import { NextResponse } from "next/server";
import { fetchAndStoreNews } from "@/lib/news/fetch-news";

export const runtime = "nodejs";
/** RSS取得＋画像＋解説。Vercel Pro 想定 */
export const maxDuration = 300;

function authorize(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  const auth = req.headers.get("authorization");
  if (secret && auth === `Bearer ${secret}`) return true;
  if (req.headers.get("x-vercel-cron") === "1") return true;
  if (req.headers.get("x-vercel-cron-schedule")) return true;
  return false;
}

/**
 * Vercel Cron 用ニュース取得。
 * GitHub Actions の schedule が 60 日無コミットで無効化されても止まらない主系。
 */
export async function GET(req: Request) {
  if (!authorize(req)) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }

  try {
    const { sources, editorial } = await fetchAndStoreNews();
    const failed = sources.filter((r) => r.error);
    const totalUpserted = sources.reduce((s, r) => s + r.upserted, 0);
    console.log(
      `[cron/fetch-news] upserted=${totalUpserted} errors=${failed.length}` +
        ` editorial=${editorial.generated}`,
    );
    return NextResponse.json(
      {
        ok: failed.length === 0 && sources.length > 0,
        sources,
        editorial: {
          generated: editorial.generated,
          reused: editorial.reused ?? 0,
          skipped: editorial.skipped,
          skipReason: editorial.skipReason,
        },
      },
      { status: failed.length > 0 || sources.length === 0 ? 500 : 200 },
    );
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);
    console.error("[cron/fetch-news]", message);
    return NextResponse.json({ ok: false, error: message }, { status: 500 });
  }
}
