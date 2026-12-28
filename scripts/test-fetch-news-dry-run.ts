/**
 * ニュース取得のドライラン。本番DBには接続しない。
 *   npx tsx scripts/test-fetch-news-dry-run.ts
 */
import { passesNewsFilter } from "../src/lib/news/filter";
import {
  buildNewsUpsertPayload,
  collectNewsDryRun,
} from "../src/lib/news/fetch-news";
import { getEnabledNewsSources } from "../src/lib/news/sources";

function assert(cond: unknown, message: string): asserts cond {
  if (!cond) throw new Error(message);
}

async function main(): Promise<void> {
  delete process.env.NEXT_PUBLIC_SUPABASE_URL;
  delete process.env.SUPABASE_SERVICE_ROLE_KEY;
  delete process.env.ANTHROPIC_API_KEY;

  const fetchedHosts = new Set<string>();
  const originalFetch = globalThis.fetch;
  globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
    fetchedHosts.add(new URL(url).hostname);
    return originalFetch(input, init);
  }) as typeof fetch;

  try {
    const sources = getEnabledNewsSources();
    assert(sources.length === 1, `有効ソースが1件ではない: ${sources.map((s) => s.id).join(",")}`);
    assert(sources[0]?.id === "mlit", `有効ソースが mlit ではない: ${sources[0]?.id}`);

    const payload = buildNewsUpsertPayload([
      {
        title: "建設業の人材確保",
        url: "https://www.mlit.go.jp/example",
        source_id: "mlit",
        source_name: "国土交通省",
        published_at: "2026-12-01T00:00:00.000Z",
        fetched_at: "2026-12-01T00:00:00.000Z",
        is_visible: true,
        image_url: "https://www.mlit.go.jp/example.jpg",
        summary: "要約",
      },
    ]);
    const keys = Object.keys(payload[0] ?? {}).sort();
    assert(!keys.includes("is_visible"), "upsert が is_visible を送っている");
    assert(!keys.includes("image_url"), "upsert が image_url を送っている");

    const excludeSamples = [
      "建設業者に監督処分",
      "建設業者に行政処分を実施",
      "建設業者の指名停止の公表",
      "建設現場の事故について",
      "建設現場で作業員の死亡事案",
      "建設会社の倒産",
      "建設会社の破産手続開始",
      "建設業者の逮捕者を発表",
      "建設業者を書類送検",
      "建設業の許可取消処分",
      "建設業の入札参加資格の取り消し",
      "建設現場の死傷災害について",
      "建設作業員が重傷",
      "建設現場での転落について",
      "解体作業中の墜落死について",
      "解体工事現場の火災について",
      "解体工事現場の爆発について",
      "建設業法に関する容疑について",
      "建設会社の役員を起訴",
      "建設工事をめぐる判決について",
      "建設会社を提訴",
      "建設会社の民事再生手続",
      "建設会社の負債について",
      "産業廃棄物の不法投棄について",
      "建設業法違反について",
    ];
    for (const title of excludeSamples) {
      assert(
        !passesNewsFilter(title, { requireIncludeKeyword: true }),
        `除外語が通っている: ${title}`,
      );
    }
    assert(
      passesNewsFilter("建設業の人材確保・育成に向けた取組を進めていきます", {
        requireIncludeKeyword: true,
      }),
      "通常の国土交通省見出しが落ちている",
    );
    for (const title of [
      "建設リサイクル法に基づく全国一斉パトロールの実施について",
      "解体工事業の登録に関するお知らせ",
      "建設現場の墜落・転倒を防ぐ取組について",
      "建設廃棄物の再資源化について",
    ]) {
      assert(
        passesNewsFilter(title, { requireIncludeKeyword: true }),
        `普通の発表が落ちている: ${title}`,
      );
    }

    const results = await collectNewsDryRun();
    assert(results.length === 1, `取得ソース数が1ではない: ${results.length}`);
    assert(results[0]?.sourceId === "mlit", "取得結果が mlit 以外");
    assert((results[0]?.fetched ?? 0) > 0, "国土交通省RSSが0件");
    assert((results[0]?.accepted ?? 0) > 0, "フィルタ後が0件");

    for (const row of results[0]?.rows ?? []) {
      assert(row.source_id === "mlit", `mlit 以外の行: ${row.source_id}`);
      assert(row.image_url === null, `外部画像が残っている: ${row.image_url}`);
      assert(
        passesNewsFilter(row.title, { requireIncludeKeyword: true }),
        `除外対象が見出しに残っている: ${row.title}`,
      );
    }

    const unexpectedHosts = [...fetchedHosts].filter(
      (host) => host !== "www.mlit.go.jp" && host !== "mlit.go.jp",
    );
    assert(
      unexpectedHosts.length === 0,
      `国土交通省以外へアクセスした: ${unexpectedHosts.join(", ")}`,
    );

    console.log(
      JSON.stringify(
        {
          ok: true,
          sources: sources.map((s) => s.id),
          fetched: results[0]?.fetched,
          accepted: results[0]?.accepted,
          hosts: [...fetchedHosts],
          sampleTitles: (results[0]?.rows ?? []).slice(0, 5).map((r) => r.title),
          upsertKeys: keys,
        },
        null,
        2,
      ),
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
