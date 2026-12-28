"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { CATEGORIES } from "@/lib/dummy-data";
import { legacyCategoryTarget } from "@/lib/legacy-categories";
import {
  STATUS_LABEL,
  type AdminArticle,
  type AdminStatus,
} from "@/lib/admin-data";
import { detectNumbers } from "@/lib/number-detection";
import { renderMarkdownToHtml } from "@/lib/markdown";
import { excerptFrom } from "@/lib/excerpt";
import { updateArticleAction } from "@/app/admin/(app)/articles/actions";
import {
  ARTICLE_GOAL_LABEL,
  ARTICLE_GOALS,
  type ArticleGoal,
} from "@/lib/article-goal";

// SEO 上限（本番は settings テーブルから取得する）
const SEO_TITLE_MAX = 32;
const META_DESC_MAX = 120;

interface CheckResult {
  ok: boolean;
  label: string;
  detail: string;
}

export function ArticleEditor({ article }: { article: AdminArticle }) {
  const [title, setTitle] = useState(article.title);
  const [slug, setSlug] = useState(article.slug);
  const [categorySlug, setCategorySlug] = useState(
    legacyCategoryTarget(article.categorySlug) ?? article.categorySlug,
  );
  const [articleGoal, setArticleGoal] = useState<ArticleGoal | "">(
    article.articleGoal ?? "",
  );
  const [tags, setTags] = useState(article.tags.join(", "));
  const [body, setBody] = useState(article.body);
  const [seoTitle, setSeoTitle] = useState(article.seoTitle);
  const [metaDescription, setMetaDescription] = useState(article.metaDescription);
  const [status, setStatus] = useState<AdminStatus>(article.status);
  const [publishAt, setPublishAt] = useState(
    `${(article.publishedAt ?? article.createdAt).slice(0, 10)}T09:00`,
  );
  const [showDiff, setShowDiff] = useState(false);
  const [checks, setChecks] = useState<CheckResult[] | null>(null);
  const [saved, setSaved] = useState(false);
  const [mobileTab, setMobileTab] = useState<"edit" | "preview">("edit");

  const bodyRef = useRef<HTMLTextAreaElement>(null);

  const previewHtml = useMemo(() => renderMarkdownToHtml(body), [body]);

  const diff = useMemo(() => {
    const orig = new Set(article.firstDraftBody.split("\n").map((l) => l.trim()));
    const cur = body.split("\n").map((l) => l.trim());
    const added = cur.filter((l) => l && !orig.has(l));
    const curSet = new Set(cur);
    const removed = article.firstDraftBody
      .split("\n")
      .map((l) => l.trim())
      .filter((l) => l && !curSet.has(l));
    return { added, removed };
  }, [body, article.firstDraftBody]);

  // 選択テキストを before/after で囲む（未選択なら placeholder を入れて選択状態にする）
  function surround(before: string, after: string, placeholder: string) {
    const ta = bodyRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const sel = body.slice(s, e) || placeholder;
    const next = body.slice(0, s) + before + sel + after + body.slice(e);
    setBody(next);
    const caretStart = s + before.length;
    const caretEnd = caretStart + sel.length;
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(caretStart, caretEnd);
    });
  }

  // 選択している行（複数可）の先頭に prefix を付ける／既に付いていれば外す（トグル）
  function prefixLines(prefix: string) {
    const ta = bodyRef.current;
    if (!ta) return;
    const s = ta.selectionStart;
    const e = ta.selectionEnd;
    const lineStart = body.lastIndexOf("\n", s - 1) + 1;
    const nl = body.indexOf("\n", e);
    const lineEnd = nl === -1 ? body.length : nl;
    const block = body.slice(lineStart, lineEnd) || "";
    const lines = block.split("\n");
    const allHave = lines.every((l) => l.startsWith(prefix));
    const newBlock = lines
      .map((l) => (allHave ? l.slice(prefix.length) : prefix + l))
      .join("\n");
    const next = body.slice(0, lineStart) + newBlock + body.slice(lineEnd);
    setBody(next);
    requestAnimationFrame(() => {
      ta.focus();
      ta.setSelectionRange(lineStart, lineStart + newBlock.length);
    });
  }

  function runChecks(): CheckResult[] {
    const results: CheckResult[] = [];
    const hits = detectNumbers(body);
    results.push({
      ok: hits.length === 0,
      label: "数値表現の混入",
      detail:
        hits.length === 0
          ? "検出なし"
          : `検出：${hits.map((h) => `${h.matched}（${h.type}）`).join(" / ")}`,
    });
    results.push({
      ok: seoTitle.length <= SEO_TITLE_MAX,
      label: "SEOタイトル長",
      detail: `${seoTitle.length} / ${SEO_TITLE_MAX} 文字`,
    });
    results.push({
      ok: metaDescription.length <= META_DESC_MAX,
      label: "メタディスクリプション長",
      detail: `${metaDescription.length} / ${META_DESC_MAX} 文字`,
    });
    results.push({
      ok: /^##\s/m.test(body),
      label: "見出し構成（H2の有無）",
      detail: /^##\s/m.test(body) ? "H2あり" : "H2が見つかりません",
    });
    return results;
  }

  const [isSaving, startSaving] = useTransition();
  const [saveError, setSaveError] = useState<string | null>(null);

  function handleSave() {
    setChecks(runChecks());
    setSaveError(null);
    startSaving(async () => {
      const res = await updateArticleAction(article.id, {
        title,
        slug,
        categorySlug,
        body,
        excerpt: excerptFrom(body),
        seoTitle,
        metaDescription,
        status,
        publishAt,
        tags: tags
          .split(",")
          .map((t) => t.trim())
          .filter(Boolean),
        articleGoal: articleGoal === "" ? null : articleGoal,
      });
      if (res.ok) {
        setSaved(true);
        window.setTimeout(() => setSaved(false), 2500);
      } else {
        setSaveError(res.error ?? "保存に失敗しました");
      }
    });
  }

  const bodyChars = body.replace(/\s/g, "").length;

  const field =
    "mt-1 w-full rounded-md border border-slate-300 px-3 py-2 text-sm text-slate-800 focus:border-navy-600 focus:outline-none focus:ring-1 focus:ring-navy-600";
  const toolBtn =
    "rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100";

  return (
    <div className="mx-auto max-w-6xl pb-24 md:pb-0">
      {/* ヘッダー（デスクトップ） */}
      <div className="hidden flex-wrap items-center justify-between gap-3 md:flex">
        <div>
          <Link
            href="/admin/articles"
            className="text-sm text-navy-700 hover:underline"
          >
            ← 記事一覧へ
          </Link>
          <h1 className="mt-1 text-xl font-bold text-slate-900">記事編集</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex flex-wrap items-end justify-end gap-3 rounded-md border border-slate-200 bg-white px-3 py-2">
            <label className="text-xs font-semibold text-slate-600">
              ステータス
              <select
                value={status}
                onChange={(e) => setStatus(e.target.value as AdminStatus)}
                className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-navy-600 focus:outline-none"
              >
                {(Object.keys(STATUS_LABEL) as AdminStatus[]).map((s) => (
                  <option key={s} value={s}>
                    {STATUS_LABEL[s]}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-xs font-semibold text-slate-600">
              公開日時
              <input
                type="datetime-local"
                value={publishAt}
                onChange={(e) => setPublishAt(e.target.value)}
                className="mt-1 block rounded-md border border-slate-300 px-2 py-1.5 text-sm text-slate-800 focus:border-navy-600 focus:outline-none"
              />
            </label>
          </div>
          <div className="flex items-center gap-3">
            {saved && (
              <span className="text-sm font-semibold text-emerald-700">
                保存しました
              </span>
            )}
            {saveError && (
              <span className="text-sm font-semibold text-red-600">
                保存失敗：{saveError}
              </span>
            )}
            <Link
              href={`/articles/${slug}`}
              target="_blank"
              className="rounded-md border border-slate-300 px-3 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
            >
              公開ページを確認
            </Link>
            <button
              onClick={handleSave}
              disabled={isSaving}
              className="rounded-md bg-navy-700 px-4 py-2 text-sm font-bold text-white hover:bg-navy-600 disabled:opacity-60"
            >
              {isSaving ? "保存中…" : "保存して再チェック"}
            </button>
          </div>
        </div>
      </div>

      {/* モバイル：編集/プレビュー切替 */}
      <div className="-mx-4 mb-3 border-b border-slate-200 md:hidden">
        <div className="flex">
          {(
            [
              { key: "edit", label: "編集" },
              { key: "preview", label: "プレビュー" },
            ] as const
          ).map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setMobileTab(t.key)}
              className={`relative flex-1 py-3 text-[14px] ${
                mobileTab === t.key
                  ? "font-bold text-ink"
                  : "font-medium text-slate-400"
              }`}
            >
              {t.label}
              {mobileTab === t.key && (
                <span
                  aria-hidden
                  className="absolute inset-x-8 bottom-0 h-[3px] rounded-full bg-ink"
                />
              )}
            </button>
          ))}
        </div>
      </div>

      {/* モバイル：ステータス行 */}
      <div className="mb-4 grid grid-cols-2 gap-2 md:hidden">
        <label className="text-[11px] font-bold text-slate-400">
          ステータス
          <select
            value={status}
            onChange={(e) => setStatus(e.target.value as AdminStatus)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2.5 text-sm text-ink"
          >
            {(Object.keys(STATUS_LABEL) as AdminStatus[]).map((s) => (
              <option key={s} value={s}>
                {STATUS_LABEL[s]}
              </option>
            ))}
          </select>
        </label>
        <label className="text-[11px] font-bold text-slate-400">
          公開日時
          <input
            type="datetime-local"
            value={publishAt}
            onChange={(e) => setPublishAt(e.target.value)}
            className="mt-1 block w-full rounded-lg border border-slate-300 px-2 py-2.5 text-sm text-ink"
          />
        </label>
      </div>

      <div className="mt-0 grid gap-6 lg:mt-6 lg:grid-cols-2 lg:items-start">
        {/* 左：編集 */}
        <div
          className={`space-y-5 ${mobileTab === "preview" ? "hidden md:block" : ""}`}
        >
          <div>
            <label className="text-sm font-semibold text-slate-700">タイトル</label>
            <input value={title} onChange={(e) => setTitle(e.target.value)} className={field} />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-sm font-semibold text-slate-700">カテゴリー</label>
              <select
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                className={field}
              >
                {!CATEGORIES.some((c) => c.slug === categorySlug) && (
                  <option value={categorySlug} disabled>
                    カテゴリーを選んでください
                  </option>
                )}
                {CATEGORIES.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">記事の目的</label>
              <select
                value={articleGoal}
                onChange={(e) =>
                  setArticleGoal(e.target.value as ArticleGoal | "")
                }
                className={field}
              >
                <option value="">未設定（カテゴリー基準のPR）</option>
                {ARTICLE_GOALS.map((g) => (
                  <option key={g} value={g}>
                    {ARTICLE_GOAL_LABEL[g]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="text-sm font-semibold text-slate-700">スラッグ（URL）</label>
              <input value={slug} onChange={(e) => setSlug(e.target.value)} className={field} />
            </div>
          </div>

          <div>
            <label className="text-sm font-semibold text-slate-700">タグ（カンマ区切り）</label>
            <input value={tags} onChange={(e) => setTags(e.target.value)} className={field} />
          </div>

          {/* 本文 */}
          <div>
            <div className="flex items-center justify-between">
              <label className="text-sm font-semibold text-slate-700">本文</label>
              <span className="text-xs text-slate-400">{bodyChars.toLocaleString()} 文字</span>
            </div>
            <div className="mt-1 flex flex-wrap gap-1 rounded-t-md border border-b-0 border-slate-300 bg-slate-50 p-1.5">
              <button type="button" className={toolBtn} title="見出し（大）" onClick={() => prefixLines("## ")}>
                <span className="font-bold">H2</span>
              </button>
              <button type="button" className={toolBtn} title="見出し（小）" onClick={() => prefixLines("### ")}>
                <span className="font-bold">H3</span>
              </button>
              <span className="mx-0.5 w-px self-stretch bg-slate-300" />
              <button type="button" className={`${toolBtn} font-bold`} title="太字" onClick={() => surround("**", "**", "太字")}>B</button>
              <button type="button" className={`${toolBtn} italic`} title="斜体" onClick={() => surround("*", "*", "斜体")}>I</button>
              <span className="mx-0.5 w-px self-stretch bg-slate-300" />
              <button type="button" className={toolBtn} title="箇条書き" onClick={() => prefixLines("- ")}>• リスト</button>
              <button type="button" className={toolBtn} title="番号リスト" onClick={() => prefixLines("1. ")}>1. 番号</button>
              <button type="button" className={toolBtn} title="引用" onClick={() => prefixLines("> ")}>❝ 引用</button>
              <button type="button" className={toolBtn} title="リンク" onClick={() => surround("[", "](https://)", "リンクテキスト")}>🔗 リンク</button>
            </div>
            <textarea
              ref={bodyRef}
              value={body}
              onChange={(e) => setBody(e.target.value)}
              rows={16}
              className="min-h-[20rem] w-full rounded-b-md border border-slate-300 px-3 py-2 font-mono text-[15px] leading-relaxed text-slate-800 focus:border-navy-600 focus:outline-none focus:ring-1 focus:ring-navy-600 md:min-h-[28rem] md:text-[13px]"
            />
            <p className="mt-1 hidden text-xs text-slate-400 md:block">
              文字を選んでボタンを押すと書式が付きます。右側「プレビュー」に実際の見た目が出ます。
            </p>
          </div>

          {/* 差分 */}
          <div className="rounded-md border border-slate-200 bg-slate-50 p-3">
            <button
              onClick={() => setShowDiff((v) => !v)}
              className="text-sm font-semibold text-navy-700 hover:underline"
            >
              {showDiff ? "初稿との差分を隠す" : "初稿との差分を表示"}
            </button>
            {showDiff && (
              <div className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <p className="font-semibold text-emerald-700">
                    追記された行（{diff.added.length}）
                  </p>
                  <ul className="mt-1 space-y-1 text-slate-600">
                    {diff.added.slice(0, 8).map((l, i) => (
                      <li key={i} className="truncate">＋ {l}</li>
                    ))}
                    {diff.added.length === 0 && <li className="text-slate-400">なし</li>}
                  </ul>
                </div>
                <div>
                  <p className="font-semibold text-red-700">
                    削除された行（{diff.removed.length}）
                  </p>
                  <ul className="mt-1 space-y-1 text-slate-600">
                    {diff.removed.slice(0, 8).map((l, i) => (
                      <li key={i} className="truncate">－ {l}</li>
                    ))}
                    {diff.removed.length === 0 && <li className="text-slate-400">なし</li>}
                  </ul>
                </div>
              </div>
            )}
          </div>

          {/* SEO */}
          <div className="space-y-4 rounded-md border border-slate-200 p-4">
            <p className="text-sm font-bold text-slate-800">SEO設定</p>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-700">SEOタイトル</label>
                <span
                  className={`text-xs ${seoTitle.length > SEO_TITLE_MAX ? "font-bold text-red-600" : "text-slate-400"}`}
                >
                  {seoTitle.length} / {SEO_TITLE_MAX}
                </span>
              </div>
              <input value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} className={field} />
            </div>
            <div>
              <div className="flex items-center justify-between">
                <label className="text-sm font-semibold text-slate-700">メタディスクリプション</label>
                <span
                  className={`text-xs ${metaDescription.length > META_DESC_MAX ? "font-bold text-red-600" : "text-slate-400"}`}
                >
                  {metaDescription.length} / {META_DESC_MAX}
                </span>
              </div>
              <textarea
                value={metaDescription}
                onChange={(e) => setMetaDescription(e.target.value)}
                rows={3}
                className={field}
              />
            </div>
          </div>
        </div>

        {/* 右：プレビュー＋チェック結果 */}
        <div
          className={`space-y-5 lg:sticky lg:top-6 lg:max-h-[calc(100vh-3rem)] lg:overflow-y-auto lg:pr-1 ${
            mobileTab === "edit" ? "hidden md:block" : ""
          }`}
        >
          <div className="rounded-xl border border-slate-200 bg-white p-4 md:rounded-md md:p-5">
            <p className="mb-3 text-xs font-semibold text-slate-400">プレビュー</p>
            <h2 className="text-[1.25rem] font-black leading-snug text-ink md:font-serif md:text-2xl md:font-bold md:leading-relaxed md:text-slate-900">
              {title}
            </h2>
            <div
              className="article-body mt-4"
              dangerouslySetInnerHTML={{ __html: previewHtml }}
            />
          </div>

          {checks && (
            <div className="rounded-xl border border-slate-200 bg-white p-4 md:rounded-md md:p-5">
              <p className="text-sm font-bold text-slate-800">
                品質チェック結果（保存時）
              </p>
              <ul className="mt-3 space-y-2">
                {checks.map((c) => (
                  <li key={c.label} className="flex items-start gap-2 text-sm">
                    <span
                      className={`mt-0.5 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-xs font-bold text-white ${c.ok ? "bg-emerald-500" : "bg-red-500"}`}
                    >
                      {c.ok ? "✓" : "!"}
                    </span>
                    <span>
                      <span className="font-semibold text-slate-800">{c.label}</span>
                      <span className="ml-2 text-slate-500">{c.detail}</span>
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-xs text-slate-400">
                ※ 数値・禁止表現・文字数などの機械チェック結果です。
              </p>
            </div>
          )}
        </div>
      </div>

      {/* モバイル：固定保存バー（編集画面ではボトムナビ非表示） */}
      <div
        className="fixed inset-x-0 bottom-0 z-30 border-t border-slate-200 bg-white/95 px-4 py-3 backdrop-blur-md md:hidden"
        style={{
          paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))",
        }}
      >
        <div className="flex items-center gap-2">
          {(saved || saveError) && (
            <span
              className={`shrink-0 text-xs font-bold ${saved ? "text-emerald-700" : "text-red-600"}`}
            >
              {saved ? "保存済" : "失敗"}
            </span>
          )}
          <Link
            href={`/articles/${slug}`}
            target="_blank"
            className="rounded-xl border border-slate-300 px-3 py-3 text-xs font-bold text-slate-700"
          >
            確認
          </Link>
          <button
            onClick={handleSave}
            disabled={isSaving}
            className="flex-1 rounded-xl bg-navy-700 py-3 text-sm font-bold text-white disabled:opacity-60"
          >
            {isSaving ? "保存中…" : "保存して再チェック"}
          </button>
        </div>
      </div>
    </div>
  );
}
