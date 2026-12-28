"use client";

import { useEffect } from "react";
import { createReadTracker } from "@/lib/analytics/read-tracker";
import { getVisitorId, tokyoTodayIso } from "@/lib/promo/visitor-id";

/** このタブで今日はじめてなら true。sessionStorage 不可でもカウントは試みる。 */
function markOnce(key: string): boolean {
  try {
    if (sessionStorage.getItem(key)) return false;
    sessionStorage.setItem(key, "1");
  } catch {
    // 重複はサーバー側でも防ぐ
  }
  return true;
}

function send(path: string, slug: string, visitorKey: string): void {
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ slug, visitorKey: visitorKey || undefined }),
    keepalive: true,
  }).catch(() => {});
}

// 記事詳細の閲覧数と「読まれた数」を記録する（同一ブラウザ・同一JST日の二重計測を防止）。
export function ViewBeacon({ slug }: { slug: string }) {
  useEffect(() => {
    if (markOnce(`viewed:${slug}:${tokyoTodayIso()}`)) {
      send("/api/articles/view", slug, getVisitorId());
    }
  }, [slug]);

  // 10秒以上表示し、スクロールもしたら1回だけ送る。
  useEffect(() => {
    const isVisible = () => document.visibilityState === "visible";
    const update = createReadTracker(performance.now(), isVisible());

    const stop = () => {
      window.clearInterval(timer);
      window.removeEventListener("scroll", check);
      document.removeEventListener("visibilitychange", check);
    };
    const check = () => {
      if (!update(performance.now(), isVisible(), window.scrollY)) return;
      stop();
      const visitorKey = getVisitorId();
      if (visitorKey && markOnce(`read:${slug}:${tokyoTodayIso()}`)) {
        send("/api/articles/read", slug, visitorKey);
      }
    };

    const timer = window.setInterval(check, 1000);
    window.addEventListener("scroll", check, { passive: true });
    document.addEventListener("visibilitychange", check);
    return stop;
  }, [slug]);

  return null;
}
