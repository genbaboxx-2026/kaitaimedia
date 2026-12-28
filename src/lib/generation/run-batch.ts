import { getNumber, loadSettings } from "@/lib/ai/settings";
import {
  runGenerationPipeline,
  type ManualThemeInput,
  type PipelineResult,
} from "@/lib/generation/pipeline";

export interface RunBatchOptions {
  /** 生成する本数。未指定なら settings.articles_per_day */
  count?: number;
  /** 管理画面手動：自動生成OFFでも1本生成する */
  force?: boolean;
  /** 管理画面で指定したテーマ */
  manualTheme?: ManualThemeInput;
  /** 定時生成のときだけ true。省略時（手動生成）は必ず下書きにする */
  scheduled?: boolean;
}

export interface RunBatchResult {
  results: PipelineResult[];
  publishedDrafts: number;
}

/**
 * 記事生成バッチ本体（CLI / 管理画面 API 共通）。
 * 既存の下書きは公開しない。公開してよいのは、この回に生成して品質チェックに合格した記事だけ。
 */
export async function runGenerationBatch(
  opts: RunBatchOptions = {},
): Promise<RunBatchResult> {
  const settings = await loadSettings();
  const perDay = Math.max(
    0,
    opts.count ?? getNumber(settings, "articles_per_day", 1),
  );
  if (perDay === 0) {
    return {
      results: [
        {
          status: "skipped",
          message: "articles_per_day=0 のため生成をスキップしました。",
        },
      ],
      publishedDrafts: 0,
    };
  }

  const results: PipelineResult[] = [];
  for (let i = 0; i < perDay; i++) {
    const result = await runGenerationPipeline({
      force: opts.force,
      scheduled: opts.scheduled,
      manualTheme: opts.manualTheme,
    });
    results.push(result);
    if (result.status === "skipped" && !result.skipToNextGoal) break;
  }
  return { results, publishedDrafts: 0 };
}
