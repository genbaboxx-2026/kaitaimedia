import { isBotUserAgent } from "../src/lib/analytics/bot";
import {
  hasAuthCookie,
  isProductionRecording,
} from "../src/lib/analytics/record-env";
import { isPromoSlugFormat } from "../src/lib/promo/slug";
import { buildPromoOutboundUrl } from "../src/lib/promo/utm";

let failed = 0;

function assert(name: string, ok: boolean, detail = ""): void {
  if (ok) {
    console.log(`PASS ${name}`);
    return;
  }
  failed += 1;
  console.log(`FAIL ${name}${detail ? ` ${detail}` : ""}`);
}

assert("bot empty ua", isBotUserAgent(""));
assert("bot googlebot", isBotUserAgent("Mozilla/5.0 (compatible; Googlebot/2.1)"));
assert("bot curl", isBotUserAgent("curl/8.7.1"));
assert(
  "human chrome",
  !isBotUserAgent(
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  ),
);

assert("preview is not production", !isProductionRecording("preview"));
assert("development is not production", !isProductionRecording("development"));
assert("undefined is not production", !isProductionRecording(undefined));
assert("production records", isProductionRecording("production"));

assert("no auth cookie", !hasAuthCookie([{ name: "km_vid" }]));
assert(
  "auth cookie present",
  hasAuthCookie([{ name: "sb-example-auth-token" }]),
);
assert(
  "chunked auth cookie present",
  hasAuthCookie([{ name: "sb-example-auth-token.0" }]),
);

assert("top slug allowed format", isPromoSlugFormat("top"));
assert("article slug format", isPromoSlugFormat("estimate-mtao5l57"));
assert("invalid slug rejected", !isPromoSlugFormat("Not A Slug"));
assert("empty slug rejected", !isPromoSlugFormat(""));
assert("path slug rejected", !isPromoSlugFormat("../admin"));

const url = buildPromoOutboundUrl("https://bakusoq-hp.vercel.app/", {
  product: "bakusoq",
  placement: "body",
  slug: "estimate-mtao5l57",
});
assert("utm_source", url.includes("utm_source=kaitai_knowledge"));
assert("utm_medium", url.includes("utm_medium=body"));
assert("utm_campaign", url.includes("utm_campaign=bakusoq"));
assert("utm_content", url.includes("utm_content=estimate-mtao5l57"));

if (failed > 0) {
  console.error(`FAILED ${failed}`);
  process.exit(1);
}
console.log("ALL PASS");
