import type { ArticleGoal } from "@/lib/article-goal";
import { articleTypeForGoal } from "@/lib/article-goal";
import type { ArticleType } from "@/lib/types";

export interface ConfirmedTheme {
  title: string;
  categorySlug: string;
  targetKeyword: string;
  articleGoal: ArticleGoal;
  articleType: ArticleType;
  priority: "high" | "medium" | "low";
}

function theme(
  title: string,
  categorySlug: string,
  targetKeyword: string,
  articleGoal: ArticleGoal,
): ConfirmedTheme {
  return {
    title,
    categorySlug,
    targetKeyword,
    articleGoal,
    articleType: articleTypeForGoal(articleGoal),
    priority: "high",
  };
}

/** 確定済みの手動登録テーマ。登録前に管理画面で一覧表示する */
export const CONFIRMED_THEMES: ConfirmedTheme[] = [
  theme(
    "見積もりに時間がかかる原因と短縮する順番",
    "estimate",
    "解体 見積もり 時間",
    "deal",
  ),
  theme(
    "概算見積もりと本見積もりの使い分けと精度の揃え方",
    "estimate",
    "解体 概算見積もり 本見積もり",
    "deal",
  ),
  theme(
    "見積もりの属人化をなくす判断の分け方",
    "estimate",
    "解体 見積もり 属人化",
    "deal",
  ),
  theme(
    "単価マスタの作り方と更新ルール",
    "estimate",
    "解体 単価マスタ",
    "deal",
  ),
  theme(
    "残置物の範囲でもめないための事前確認",
    "field",
    "解体 残置物 事前確認",
    "field",
  ),
  theme(
    "強風・乾燥時の粉じん対策と散水の段取り",
    "field",
    "解体 粉じん 散水",
    "field",
  ),
  theme(
    "解体後の整地と引き渡しで確認する項目",
    "field",
    "解体 整地 引き渡し",
    "field",
  ),
  theme(
    "見積担当者の育て方と新人に任せる順番",
    "management",
    "解体 見積担当 育成",
    "people",
  ),
];
