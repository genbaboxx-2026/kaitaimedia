import type { ArticleGoal } from "@/lib/article-goal";

/**
 * 生成した記事をその場で公開してよいか。
 * 定時生成・品質チェック合格・自動公開ON・業界以外の型が、すべてそろったときだけ公開する。
 * 型が分からない記事は公開しない。
 */
export function shouldAutoPublish(input: {
  scheduled: boolean;
  autoPublishEnabled: boolean;
  qualityPassed: boolean;
  articleGoal: ArticleGoal | null;
}): boolean {
  return (
    input.scheduled &&
    input.autoPublishEnabled &&
    input.qualityPassed &&
    input.articleGoal !== null &&
    input.articleGoal !== "industry"
  );
}
