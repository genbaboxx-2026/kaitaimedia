import { ArticleTable } from "@/components/admin/article-table";
import { AutoPublishToggle } from "@/components/admin/auto-publish-toggle";
import { GenerateArticleButton } from "@/components/admin/generate-article-button";
import { fetchAdminArticles } from "@/lib/admin/fetch-articles";
import {
  fetchGenerationSettings,
  fetchPendingThemes,
} from "@/lib/admin/fetch-generation";

export const dynamic = "force-dynamic";

export default async function AdminArticlesPage() {
  const [articles, pendingThemes, settings] = await Promise.all([
    // 確認待ち画面：公開済みは別タブなので除外して軽くする
    fetchAdminArticles({ status: "neq.published" }),
    fetchPendingThemes(),
    fetchGenerationSettings(),
  ]);

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="hidden text-xl font-bold text-slate-900 md:block">
            記事管理
          </h1>
          <p className="mt-1 hidden text-sm text-slate-500 md:block">
            「記事を生成する」でキュー先頭・テーマ選択・手入力から1本作成します。
          </p>
        </div>
        <div className="flex w-full flex-col items-stretch gap-3 sm:w-auto sm:items-end">
          <div className="text-right">
            <AutoPublishToggle enabled={settings.autoPublishEnabled} />
            <p className="mt-1 text-xs text-slate-400">
              {settings.autoPublishEnabled
                ? "定時生成の合格記事は自動で公開します。業界・不合格・手動生成の記事は下書きになります。"
                : "生成した記事はすべて下書きです。確認してから公開します。"}
            </p>
          </div>
          <GenerateArticleButton pendingThemes={pendingThemes ?? []} />
        </div>
      </div>
      <div className="mt-5">
        <ArticleTable show="review" articles={articles ?? undefined} />
      </div>
    </div>
  );
}
