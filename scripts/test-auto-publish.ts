// 自動公開の条件を、実際の定時生成・手動生成の処理を通して確かめる。
// 通信はすべて偽物に差し替える（.env.local は読まない。本番DB・AI・Slackには届かない）。
// 実行: npx tsx scripts/test-auto-publish.ts

type Row = Record<string, unknown>;
type Db = Record<string, Row[]>;

const DB_HOST = "http://supabase.test";
const SLACK = "http://slack.test/hook";
const SITE = "https://www.kaitaimedia.test";

for (const key of [
  "OPENAI_API_KEY",
  "GEMINI_API_KEY",
  "GOOGLE_API_KEY",
  "GOOGLE_GENERATIVE_AI_API_KEY",
  "REVALIDATE_SITE_URL",
  "REVALIDATE_SECRET",
]) {
  delete process.env[key];
}
process.env.NEXT_PUBLIC_SUPABASE_URL = DB_HOST;
process.env.SUPABASE_SERVICE_ROLE_KEY = "test";
process.env.ANTHROPIC_API_KEY = "test";
process.env.SLACK_WEBHOOK_URL = SLACK;
process.env.NEXT_PUBLIC_SITE_URL = SITE;

let failed = 0;
function assert(name: string, ok: boolean, detail = ""): void {
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${ok || !detail ? "" : ` — ${detail}`}`);
  if (!ok) failed += 1;
}

let db: Db = {};
let slack: string[] = [];
let revalidated: string[] = [];
let failOn: ((method: string, table: string, body: Row) => boolean) | null = null;
let onAiBody: (() => void) | null = null;
let seq = 0;

const SENTENCE = "現場の担当者は、作業の前に確認する項目を順番に並べて共有します。";
const ARTICLE_BODY = `## 確認の順番\n\n${SENTENCE.repeat(12)}\n\n## 共有の方法\n\n${SENTENCE.repeat(12)}`;

function aiText(prompt: string): string {
  const step = /^STEP:(\w+)/.exec(prompt)?.[1];
  if (step === "structure") return JSON.stringify({ headings: [] });
  if (step === "seo") {
    return JSON.stringify({ seo_title: "確認の順番", meta_description: "確認の順番を説明します。" });
  }
  if (step === "duplicate_check") return JSON.stringify({ duplicate: false });
  if (step === "industry_title") return JSON.stringify({ title: "発表から読む現場の動き" });
  if (step === "body") {
    onAiBody?.();
    return ARTICLE_BODY;
  }
  throw new Error(`想定外のAI呼び出し: ${prompt.slice(0, 40)}`);
}

function aiStream(text: string): Response {
  const usage = { input_tokens: 1, output_tokens: 1 };
  const events: Row[] = [
    {
      type: "message_start",
      message: { id: "m", type: "message", role: "assistant", model: "test", content: [], stop_reason: null, stop_sequence: null, usage },
    },
    { type: "content_block_start", index: 0, content_block: { type: "text", text: "" } },
    { type: "content_block_delta", index: 0, delta: { type: "text_delta", text } },
    { type: "content_block_stop", index: 0 },
    { type: "message_delta", delta: { stop_reason: "end_turn", stop_sequence: null }, usage: { output_tokens: 1 } },
    { type: "message_stop" },
  ];
  return new Response(
    events.map((e) => `event: ${String(e.type)}\ndata: ${JSON.stringify(e)}\n\n`).join(""),
    { status: 200, headers: { "content-type": "text/event-stream" } },
  );
}

const CONTROL = new Set(["select", "order", "limit", "on_conflict"]);

function matches(row: Row, params: URLSearchParams): boolean {
  for (const [col, cond] of params) {
    if (CONTROL.has(col)) continue;
    const value = row[col] ?? null;
    if (cond === "is.null") {
      if (value !== null) return false;
    } else if (cond === "not.is.null") {
      if (value === null) return false;
    } else if (cond.startsWith("in.(")) {
      if (!cond.slice(4, -1).split(",").includes(String(value))) return false;
    } else if (cond.startsWith("gte.")) {
      if (String(value) < cond.slice(4)) return false;
    } else if (cond.startsWith("eq.") || cond.startsWith("is.")) {
      if (String(value) !== cond.slice(3)) return false;
    } else {
      throw new Error(`想定外の条件: ${col}=${cond}`);
    }
  }
  return true;
}

function dbResponse(url: URL, method: string, raw: string): Response {
  const json = (v: unknown, status = 200) => new Response(JSON.stringify(v), { status });
  if (url.pathname.startsWith("/storage/v1/object/")) return json({});
  const table = url.pathname.replace("/rest/v1/", "");
  if (table.startsWith("rpc/")) return json([]);
  const rows = (db[table] ??= []);
  const body = raw ? (JSON.parse(raw) as Row | Row[]) : {};
  if (failOn?.(method, table, Array.isArray(body) ? (body[0] ?? {}) : body)) {
    return json({ message: "test failure" }, 500);
  }
  if (method === "GET") return json(rows.filter((r) => matches(r, url.searchParams)));
  if (method === "PATCH") {
    const hit = rows.filter((r) => matches(r, url.searchParams));
    hit.forEach((r) => Object.assign(r, body));
    return json(hit);
  }
  if (method === "POST") {
    const added = (Array.isArray(body) ? body : [body]).map((r) => {
      const key = url.searchParams.get("on_conflict");
      const current = key ? rows.find((x) => x[key] === r[key]) : undefined;
      if (current) return Object.assign(current, r);
      const row: Row = { id: `${table}-${(seq += 1)}`, started_at: new Date().toISOString(), ...r };
      rows.push(row);
      return row;
    });
    return json(added, 201);
  }
  throw new Error(`想定外の操作: ${method} ${table}`);
}

globalThis.fetch = (async (input: RequestInfo | URL, init?: RequestInit) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  const method = init?.method ?? "GET";
  const raw = typeof init?.body === "string" ? init.body : "";
  if (url.origin === DB_HOST) return dbResponse(url, method, raw);
  if (url.href === SLACK) {
    slack.push((JSON.parse(raw) as { text: string }).text);
    return new Response("ok");
  }
  if (url.origin === SITE && url.pathname === "/api/revalidate") {
    revalidated.push(...(JSON.parse(raw) as { slugs: string[] }).slugs);
    return new Response("{}");
  }
  if (url.hostname === "api.anthropic.com") {
    const req = JSON.parse(raw) as { messages: { content: string }[] };
    return aiStream(aiText(req.messages[0].content));
  }
  if (url.hostname === "www.mlit.go.jp") {
    return new Response(`<main><p>${SENTENCE.repeat(12)}</p></main>`, {
      headers: { "content-type": "text/html; charset=utf-8" },
    });
  }
  throw new Error(`テスト中の外部通信を止めました: ${url.origin}`);
}) as typeof fetch;

interface Scenario {
  goal?: string;
  setting?: string | null;
  pass?: boolean;
}

const OLD_DRAFTS: Row[] = [
  { id: "old-pass", title: "過去の合格下書き", slug: "old-pass", status: "draft", article_goal: "deal", failed_check_items: [], published_at: null, tags: [] },
  { id: "old-fail", title: "過去の不合格下書き", slug: "old-fail", status: "draft", article_goal: "field", failed_check_items: ["文字数不足"], published_at: null, tags: [] },
];

function reset({ goal = "deal", setting = "true", pass = true }: Scenario): void {
  slack = [];
  revalidated = [];
  failOn = null;
  onAiBody = null;
  const settings: Record<string, string> = {
    generation_enabled: "true",
    generation_time: "00:00",
    articles_per_day: "1",
    generation_goal_sequence: JSON.stringify([goal]),
    max_auto_revisions: "0",
    min_char_count: pass ? "10" : "90000",
    max_char_count: "99999",
    industry_min_char_count: pass ? "10" : "90000",
    industry_max_char_count: "99999",
  };
  if (setting !== null) settings.auto_publish_enabled = setting;
  const slug = goal === "industry" ? "industry" : "field";
  db = {
    settings: Object.entries(settings).map(([key, value]) => ({ key, value })),
    categories: ["field", "industry"].map((s) => ({ id: `cat-${s}`, slug: s, name: s, is_active: true })),
    prompts: ["structure", "body", "seo", "fix", "duplicate_check", "industry_title"].map((step) => ({
      step,
      is_active: true,
      content: `STEP:${step}`,
    })),
    themes:
      goal === "industry"
        ? []
        : [
            {
              id: "theme-1",
              title: "新しい記事の題名",
              category_id: `cat-${slug}`,
              category: { name: slug, slug },
              target_keyword: "確認",
              article_type: "A",
              article_goal: goal,
              status: "pending",
            },
          ],
    news_items: [
      {
        id: "news-1",
        title: "建設リサイクルの推進について",
        url: "https://www.mlit.go.jp/report/press/test.html",
        source_id: "mlit",
        source_name: "国土交通省",
        published_at: "2026-12-01T00:00:00.000Z",
        summary: "",
        is_visible: true,
      },
    ],
    articles: OLD_DRAFTS.map((r) => ({ ...r })),
  };
}

const created = (): Row[] => db.articles.filter((r) => !String(r.id).startsWith("old-"));
const oldUntouched = (): boolean =>
  JSON.stringify(db.articles.filter((r) => String(r.id).startsWith("old-"))) ===
  JSON.stringify(OLD_DRAFTS);

function assertDraft(name: string): void {
  const a = created();
  assert(
    `${name} → 下書き`,
    a.length === 1 &&
      a[0].status === "draft" &&
      a[0].published_at === null &&
      revalidated.length === 0 &&
      !slack.some((t) => t.includes("公開しました")),
    JSON.stringify({ status: a.map((r) => r.status), slack }),
  );
  assert(`${name}：過去の下書きは変わらない`, oldUntouched());
}

async function main(): Promise<void> {
  const quiet = { log: console.log, warn: console.warn, error: console.error };
  const { runScheduledGeneration } = await import("../src/lib/generation/run-scheduled");
  const { runGenerationBatch } = await import("../src/lib/generation/run-batch");
  const run = async <T>(fn: () => Promise<T>): Promise<T> => {
    console.log = console.warn = console.error = () => {};
    try {
      return await fn();
    } finally {
      Object.assign(console, quiet);
    }
  };
  const scheduled = () => run(() => runScheduledGeneration({ maxArticlesPerRun: 1 }));

  for (const goal of ["deal", "field", "people"]) {
    reset({ goal });
    const result = await scheduled();
    const a = created();
    const slug = String(a[0]?.slug);
    assert(
      `定時・合格・ON・${goal} → 公開`,
      a.length === 1 && a[0].status === "published" && Boolean(a[0].published_at),
      JSON.stringify({ a: a.map((r) => [r.status, r.failed_check_items]), result: result.results, slack }),
    );
    assert(
      `${goal}：Slackに題名とURL`,
      slack.length === 1 &&
        slack[0].includes("新しい記事の題名") &&
        slack[0].includes(`${SITE}/articles/${slug}`),
      slack.join(" | "),
    );
    assert(`${goal}：公開ページの更新を依頼`, revalidated.join() === slug, revalidated.join());
    assert(`${goal}：履歴も公開`, db.generation_logs.length === 1 && db.generation_logs[0].status === "published");
    assert(`${goal}：過去の下書きは変わらない`, oldUntouched());
    await scheduled();
    assert(`${goal}：同じ日の次の定時では増えない`, created().length === 1 && oldUntouched());
  }

  reset({ pass: false });
  await scheduled();
  assertDraft("定時・不合格・ON");
  assert("不合格：Slackに要確認と不合格項目", slack.length === 1 && slack[0].includes("要確認") && slack[0].includes("文字数不足"), slack.join());

  reset({ goal: "industry" });
  await scheduled();
  assert("業界の記事は品質チェックに合格している", JSON.stringify(created()[0]?.failed_check_items) === "[]", JSON.stringify([created(), slack]));
  assertDraft("定時・合格・ON・industry");

  reset({ setting: "false" });
  await scheduled();
  assertDraft("定時・合格・OFF");

  reset({ setting: null });
  await scheduled();
  assertDraft("定時・合格・設定なし");

  reset({});
  onAiBody = () => {
    const row = db.settings.find((r) => r.key === "auto_publish_enabled");
    if (row) row.value = "false";
  };
  await scheduled();
  assertDraft("定時・合格・生成中にOFFへ変更");

  reset({});
  await run(() => runGenerationBatch({ count: 1, force: true, manualTheme: { mode: "queue_top" } }));
  assertDraft("管理画面の手動生成・合格・ON");

  reset({});
  await run(() => runGenerationBatch());
  assertDraft("GitHubの手動実行・合格・ON");

  reset({});
  await run(() => runGenerationBatch({ count: 1, scheduled: true, manualTheme: { mode: "queue_top" } }));
  assertDraft("テーマ指定があれば定時の印が付いていても");

  reset({});
  failOn = (method, table) => method === "POST" && table === "quality_checks";
  await scheduled();
  assertDraft("品質チェック結果の保存に失敗");

  reset({});
  failOn = (method, table, body) => method === "PATCH" && table === "articles" && body.status === "published";
  await scheduled();
  assertDraft("公開への切り替えに失敗");
  assert("公開に失敗：Slackで知らせる", slack.some((t) => t.includes("自動公開に失敗")), slack.join());

  if (failed > 0) {
    console.error(`FAILED ${failed}`);
    process.exit(1);
  }
  console.log("ALL PASS");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
