"use server";

import { restSelect, restUpdate, restDelete } from "@/lib/supabase/rest";
import { requirePublicCategoryId } from "@/lib/supabase/categories";
import { revalidateAfterArticleChange } from "@/lib/revalidate-public";

export type ActionResult = { ok: boolean; error?: string };

export interface ArticleUpdatePayload {
  title: string;
  slug: string;
  categorySlug: string;
  body: string;
  excerpt: string;
  seoTitle: string;
  metaDescription: string;
  status: "published" | "draft" | "unpublished" | "failed";
  publishAt: string | null; // datetime-local 文字列 or null
  tags: string[];
  articleGoal?: "deal" | "field" | "people" | "industry" | null;
}

// 記事編集の保存
export async function updateArticleAction(
  id: string,
  payload: ArticleUpdatePayload,
): Promise<ActionResult> {
  try {
    // カテゴリー slug → id（公開中のカテゴリーだけ）
    const categoryId = await requirePublicCategoryId(payload.categorySlug);

    const current = (
      await restSelect<{
        body: string;
        excerpt: string | null;
        seo_title: string | null;
        meta_description: string | null;
      }>(
        `articles?select=body,excerpt,seo_title,meta_description&id=eq.${encodeURIComponent(id)}&limit=1`,
        0,
      )
    )?.[0];
    if (!current) throw new Error("記事を取得できませんでした");
    // 未入力（null）を空文字で上書きして、更新日を動かさない
    const keepEmpty = (next: string, prev: string | null) =>
      prev === null && next === "" ? null : next;

    const publishedAt =
      payload.status === "published" && payload.publishAt
        ? new Date(payload.publishAt).toISOString()
        : payload.status === "published"
          ? new Date().toISOString()
          : null;

    const update: Record<string, unknown> = {
      title: payload.title,
      slug: payload.slug,
      category_id: categoryId,
      body: payload.body,
      // 抜粋は本文から作るため、本文が同じなら保存済みの値を残す
      excerpt:
        payload.body === current.body
          ? current.excerpt
          : keepEmpty(payload.excerpt, current.excerpt),
      seo_title: keepEmpty(payload.seoTitle, current.seo_title),
      meta_description: keepEmpty(payload.metaDescription, current.meta_description),
      status: payload.status,
      tags: payload.tags,
      char_count: payload.body.replace(/\s/g, "").length,
      published_at: publishedAt,
    };
    if (payload.articleGoal !== undefined) {
      update.article_goal = payload.articleGoal;
    }
    try {
      await restUpdate(`articles?id=eq.${id}`, update);
    } catch (e) {
      if (payload.articleGoal === undefined) throw e;
      delete update.article_goal;
      await restUpdate(`articles?id=eq.${id}`, update);
    }
    revalidateAfterArticleChange([payload.slug], [id]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// 記事を公開する
export async function publishArticleAction(id: string): Promise<ActionResult> {
  try {
    const rows = await restSelect<{ slug: string }>(
      `articles?select=slug&id=eq.${encodeURIComponent(id)}&limit=1`,
      0,
    );
    const slug = rows?.[0]?.slug ?? "";
    await restUpdate(`articles?id=eq.${id}`, {
      status: "published",
      published_at: new Date().toISOString(),
    });
    revalidateAfterArticleChange(slug ? [slug] : [], [id]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// 記事を公開停止する（下書きに戻す）
export async function unpublishArticleAction(id: string): Promise<ActionResult> {
  try {
    const rows = await restSelect<{ slug: string }>(
      `articles?select=slug&id=eq.${encodeURIComponent(id)}&limit=1`,
      0,
    );
    const slug = rows?.[0]?.slug ?? "";
    await restUpdate(`articles?id=eq.${id}`, {
      status: "unpublished",
      published_at: null,
    });
    revalidateAfterArticleChange(slug ? [slug] : [], [id]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}

// 記事を削除する
export async function deleteArticleAction(id: string): Promise<ActionResult> {
  try {
    const rows = await restSelect<{ slug: string }>(
      `articles?select=slug&id=eq.${encodeURIComponent(id)}&limit=1`,
      0,
    );
    const slug = rows?.[0]?.slug ?? "";
    await restDelete(`articles?id=eq.${id}`);
    revalidateAfterArticleChange(slug ? [slug] : [], [id]);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e instanceof Error ? e.message : String(e) };
  }
}
