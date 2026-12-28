const FETCH_TIMEOUT_MS = 12000;
const MIN_BODY_CHARS = 200;

function decodeHtml(bytes: ArrayBuffer, contentType: string | null): string {
  const header = contentType ?? "";
  const buf = Buffer.from(bytes);
  const asUtf8 = buf.toString("utf8");
  const metaCharset =
    /charset\s*=\s*["']?([\w-]+)/i.exec(asUtf8.slice(0, 2000))?.[1] ??
    /charset\s*=\s*["']?([\w-]+)/i.exec(header)?.[1] ??
    "";
  const charset = metaCharset.toLowerCase();
  if (charset.includes("shift") || charset.includes("sjis")) {
    return new TextDecoder("shift_jis").decode(buf);
  }
  if (charset.includes("euc")) {
    return new TextDecoder("euc-jp").decode(buf);
  }
  if (!charset && asUtf8.includes("\uFFFD")) {
    try {
      return new TextDecoder("shift_jis").decode(buf);
    } catch {
      return asUtf8;
    }
  }
  return asUtf8;
}

export function htmlToPlainText(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|h[1-6]|li|tr|br|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#(\d+);/g, (_, n: string) => String.fromCharCode(Number(n)))
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function extractMainHtml(html: string): string {
  const contents = /<div[^>]+id=["']contents["'][^>]*>/i.exec(html);
  if (contents && contents.index != null) {
    const start = contents.index;
    const rest = html.slice(start);
    const endMarkers = [
      /<div[^>]+id=["']pageTopWrap["']/i,
      /<div[^>]+id=["']footer["']/i,
      /<\/body>/i,
    ];
    let end = rest.length;
    for (const marker of endMarkers) {
      const m = marker.exec(rest);
      if (m && m.index > 0 && m.index < end) end = m.index;
    }
    return rest.slice(0, end);
  }
  return (
    /<main[\s\S]*?<\/main>/i.exec(html)?.[0] ??
    /<article[\s\S]*?<\/article>/i.exec(html)?.[0] ??
    html
  );
}

export function isAllowedMlitUrl(url: string): boolean {
  try {
    const parsed = new URL(url.trim());
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return false;
    const host = parsed.hostname.toLowerCase();
    return host === "www.mlit.go.jp" || host === "mlit.go.jp";
  } catch {
    return false;
  }
}

const INDUSTRY_SOURCE_LINE_RE =
  /\n*出典：国土交通省ウェブサイト（[^\n]+）をもとに解体ナレッジ編集部が作成\s*$/;

/** 末尾の出典行を外した本文。数値・文字数・URLチェック用 */
export function stripTrailingIndustrySource(body: string): string {
  return body.replace(INDUSTRY_SOURCE_LINE_RE, "").trimEnd();
}

/** 国土交通省の発表ページ本文。取得失敗・本文不足なら null */
export async function fetchAnnouncementBody(url: string): Promise<string | null> {
  const target = url.trim();
  if (!isAllowedMlitUrl(target)) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(target, {
      signal: controller.signal,
      headers: {
        Accept: "text/html,application/xhtml+xml",
        "User-Agent": "KaitaiKnowledge/1.0 (editorial; +https://www.kaitaimedia.jp)",
      },
      redirect: "follow",
    });
    if (!res.ok) return null;
    if (res.url && !isAllowedMlitUrl(res.url)) return null;
    const bytes = await res.arrayBuffer();
    const html = decodeHtml(bytes, res.headers.get("content-type"));
    const text = htmlToPlainText(extractMainHtml(html));
    if (text.replace(/\s/g, "").length < MIN_BODY_CHARS) return null;
    return text.slice(0, 12000);
  } catch (e) {
    console.error("[industry-page] 発表ページの取得に失敗", target, e);
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export function formatIndustrySourceLine(input: {
  title: string;
  publishedAt: string;
  url: string;
}): string {
  const dateJa = input.publishedAt.replace(
    /^(\d{4})-(\d{2})-(\d{2})$/,
    (_, y, m, d) => `${y}年${Number(m)}月${Number(d)}日`,
  );
  return `出典：国土交通省ウェブサイト（${input.title}、${dateJa}、${input.url}）をもとに解体ナレッジ編集部が作成`;
}

export function stripAiSourceLines(body: string): string {
  return body
    .replace(/\n*出典[:：][^\n]*国土交通省[^\n]*/g, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function appendIndustrySource(
  body: string,
  sourceLine: string,
): string {
  const stripped = stripAiSourceLines(body);
  return `${stripped}\n\n${sourceLine}\n`;
}
