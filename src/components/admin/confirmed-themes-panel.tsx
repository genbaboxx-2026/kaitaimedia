"use client";

import { useState, useTransition } from "react";
import { ARTICLE_GOAL_LABEL } from "@/lib/article-goal";
import { CONFIRMED_THEMES } from "@/lib/generation/confirmed-themes";
import { registerConfirmedThemesAction } from "@/app/admin/(app)/generation/actions";
import { getCategoryName } from "@/lib/dummy-data";

export function ConfirmedThemesPanel() {
  const [confirmed, setConfirmed] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function register() {
    if (!confirmed) {
      setMsg("先に一覧を確認し、「一覧を確認した」にチェックを入れてください。");
      return;
    }
    setMsg(null);
    startTransition(async () => {
      const res = await registerConfirmedThemesAction();
      if (res.ok) {
        setMsg(
          res.inserted && res.inserted > 0
            ? `${res.inserted}件を待ち行列に登録しました。`
            : "同じタイトルのテーマが既にあるため、追加はありません。",
        );
      } else {
        setMsg(res.error ?? "登録に失敗しました");
      }
    });
  }

  return (
    <section className="mt-5 rounded-xl border border-slate-200 bg-white p-5">
      <h2 className="text-sm font-bold text-slate-800">確定済みの手動テーマ</h2>
      <p className="mt-1 text-xs text-slate-500">
        登録する前に、次の8件を確認してください。手動登録テーマは自動提案より先に使います。
      </p>
      <ol className="mt-3 list-decimal space-y-2 pl-5 text-sm text-slate-700">
        {CONFIRMED_THEMES.map((t) => (
          <li key={t.title}>
            <span className="font-medium">{t.title}</span>
            <span className="ml-2 text-xs text-slate-500">
              {ARTICLE_GOAL_LABEL[t.articleGoal]} ／ {getCategoryName(t.categorySlug)}
            </span>
          </li>
        ))}
      </ol>
      <label className="mt-4 flex items-center gap-2 text-sm text-slate-700">
        <input
          type="checkbox"
          checked={confirmed}
          onChange={(e) => setConfirmed(e.target.checked)}
        />
        一覧を確認した
      </label>
      <button
        type="button"
        onClick={register}
        disabled={isPending}
        className="mt-3 rounded-md bg-navy-700 px-4 py-2 text-sm font-bold text-white hover:bg-navy-600 disabled:opacity-60"
      >
        {isPending ? "登録中…" : "確認した8件を登録する"}
      </button>
      {msg && <p className="mt-2 text-sm text-slate-600">{msg}</p>}
    </section>
  );
}
