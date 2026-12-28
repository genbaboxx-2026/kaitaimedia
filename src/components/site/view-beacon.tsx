"use client";

import { useEffect } from "react";
import { getVisitorId, tokyoTodayIso } from "@/lib/promo/visitor-id";

// 記事詳細の表示時に閲覧数を1回だけカウントする（同一ブラウザ・同一JST日の二重計測を防止）。
export function ViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    const day = tokyoTodayIso();
    const key = `viewed:${slug}:${day}`;
    try {
      if (sessionStorage.getItem(key)) return;
      sessionStorage.setItem(key, "1");
    } catch {
      // sessionStorage 不可でもカウントは試みる
    }
    const visitorKey = getVisitorId();
    fetch("/api/articles/view", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, visitorKey: visitorKey || undefined }),
      keepalive: true,
    }).catch(() => {});
  }, [slug]);

  return null;
}
