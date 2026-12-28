import sitemap from "../src/app/sitemap";
import { articleJsonLd } from "../src/lib/seo";
import { articleUpdatedAt, getArticleBySlug } from "../src/lib/site-data";
import type { Article } from "../src/lib/types";

let failed = 0;

function assert(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`PASS ${name}`);
    return;
  }
  failed += 1;
  console.error(`FAIL ${name} ${detail}`);
}

function row(slug: string, publishedAt: string, updatedAt: string) {
  return {
    slug,
    title: "テスト記事",
    article_type: "A",
    article_goal: "field",
    excerpt: "抜粋",
    body: "本文です。",
    seo_title: null,
    meta_description: null,
    eyecatch_url: null,
    published_at: publishedAt,
    updated_at: updatedAt,
    source_urls: [],
    tags: [],
    related_article_ids: [],
    category: { slug: "field" },
  };
}

// 記事ページで「更新」を出す条件と同じ
function showsUpdated(a: Article): boolean {
  return Boolean(a.updatedAt && a.updatedAt !== a.publishedAt);
}

async function main(): Promise<void> {
  const rows = [
    // 下書きを作った翌日に公開した
    row("draft-next-day", "2026-12-29T00:00:00+00:00", "2026-12-28T03:00:00.123456+00:00"),
    // 公開した翌日に本文を直した
    row("edited-after", "2026-12-28T00:00:00+00:00", "2026-12-29T03:00:00.123456+00:00"),
  ];

  // DBには接続せず、取得結果を差し替えて確かめる
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    const url = String(input);
    if (url.includes("/categories?")) {
      return Response.json([{ slug: "field", name: "現場運営", description: "" }]);
    }
    const slug = /slug=eq\.([^&]+)/.exec(url)?.[1];
    return Response.json(slug ? rows.filter((r) => r.slug === slug) : rows);
  }) as typeof fetch;

  const draft = await getArticleBySlug("draft-next-day");
  const edited = await getArticleBySlug("edited-after");
  if (!draft || !edited) throw new Error("記事を取得できませんでした");

  assert("翌日公開の下書きは「更新」が出ない", !showsUpdated(draft));
  assert("翌日公開の下書きの updatedAt は undefined", draft.updatedAt === undefined);
  assert(
    "翌日公開の下書きの dateModified は公開日",
    articleJsonLd(draft, "現場運営").dateModified === "2026-12-29",
  );
  assert("公開後に直した記事は「更新」が出る", showsUpdated(edited));
  assert(
    "公開後に直した記事の dateModified は更新日",
    articleJsonLd(edited, "現場運営").dateModified === "2026-12-29",
  );

  const entries = await sitemap();
  const lastModified = (slug: string) =>
    new Date(entries.find((e) => e.url.endsWith(`/articles/${slug}`))?.lastModified ?? 0)
      .toISOString()
      .slice(0, 10);
  assert("翌日公開の下書きの lastModified は公開日", lastModified("draft-next-day") === "2026-12-29");
  assert("公開後に直した記事の lastModified は更新日", lastModified("edited-after") === "2026-12-29");

  assert(
    "同じ日時なら undefined",
    articleUpdatedAt("2026-12-28T01:00:00+00:00", "2026-12-28T10:00:00+09:00") === undefined,
  );
  assert(
    "同じ日でも公開より前の時刻なら undefined",
    articleUpdatedAt("2026-12-28T01:00:00+00:00", "2026-12-28T02:00:00+00:00") === undefined,
  );
  assert(
    "同じ日でも公開より後の時刻なら更新日を返す",
    articleUpdatedAt("2026-12-28T03:00:00+00:00", "2026-12-28T02:00:00+00:00") === "2026-12-28",
  );
  assert(
    "マイクロ秒の差でも比べる",
    articleUpdatedAt("2026-12-28T02:00:00.000002+00:00", "2026-12-28T02:00:00.000001+00:00") ===
      "2026-12-28",
  );

  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
