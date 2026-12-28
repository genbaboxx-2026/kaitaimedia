import nextConfig from "../next.config";
import { CATEGORIES } from "../src/lib/dummy-data";
import { toPublicCategorySlug } from "../src/lib/generation/theme-suggest";
import { requirePublicCategoryId } from "../src/lib/supabase/categories";

let failed = 0;

function assert(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`PASS ${name}`);
    return;
  }
  failed += 1;
  console.error(`FAIL ${name} ${detail}`);
}

async function main(): Promise<void> {
  const publicSlugs = new Set(CATEGORIES.map((c) => c.slug));
  const expected: Record<string, string> = {
    hr: "management",
    asbestos: "waste",
    cost: "estimate",
    machinery: "field",
  };

  const redirects = (await nextConfig.redirects?.()) ?? [];
  assert("redirect count", redirects.length === 4, String(redirects.length));
  for (const [from, to] of Object.entries(expected)) {
    const r = redirects.find((x) => x.source === `/category/${from}`);
    assert(
      `redirect ${from}`,
      r?.destination === `/category/${to}` && "permanent" in r && r.permanent === true,
    );
    assert(`map ${from}`, toPublicCategorySlug(from, publicSlugs) === to);
  }
  assert("keep public", toPublicCategorySlug("field", publicSlugs) === "field");
  assert("drop unknown", toPublicCategorySlug("news", publicSlugs) === null);
  assert("drop empty", toPublicCategorySlug("", publicSlugs) === null);

  // DBには接続せず、取得結果を差し替えて確かめる
  process.env.NEXT_PUBLIC_SUPABASE_URL = "http://supabase.test";
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
  let requested = "";
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    requested = String(input);
    return new Response(
      JSON.stringify(CATEGORIES.map((c) => ({ id: `id-${c.slug}`, slug: c.slug, name: c.name }))),
      { status: 200 },
    );
  }) as typeof fetch;

  assert("public id", (await requirePublicCategoryId("waste")) === "id-waste");
  assert("only active categories", requested.includes("is_active=eq.true"));
  for (const slug of ["hr", "news", ""]) {
    let rejected = false;
    try {
      await requirePublicCategoryId(slug);
    } catch {
      rejected = true;
    }
    assert(`reject "${slug}"`, rejected);
  }

  if (failed > 0) process.exit(1);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
