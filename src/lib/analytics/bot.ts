const BOT_UA =
  /bot|crawl|spider|slurp|facebookexternalhit|preview|headless|wget|curl|python-requests|scrapy|bytespider|gptbot|claudebot|anthropic|bingpreview/i;

/** User-Agent が空、または既知の bot なら true */
export function isBotUserAgent(ua: string | null | undefined): boolean {
  const value = String(ua ?? "").trim();
  if (!value) return true;
  return BOT_UA.test(value);
}
