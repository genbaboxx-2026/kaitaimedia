import type { NextConfig } from "next";
import { LEGACY_CATEGORY_REDIRECTS } from "./src/lib/legacy-categories";

const nextConfig: NextConfig = {
  // native バイナリを webpack に食わせない
  serverExternalPackages: ["@resvg/resvg-js", "satori", "sharp"],
  // satori / YouTubeサムネ用フォントを API / 生成ルートに同梱
  outputFileTracingIncludes: {
    "/api/news/[id]/thumb": ["./assets/fonts/**/*"],
    "/api/generate/**/*": ["./assets/fonts/**/*"],
  },
  async redirects() {
    return Object.entries(LEGACY_CATEGORY_REDIRECTS).map(([from, to]) => ({
      source: `/category/${from}`,
      destination: `/category/${to}`,
      permanent: true,
    }));
  },
};

export default nextConfig;
