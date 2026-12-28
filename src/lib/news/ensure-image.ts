import { createAndUploadNewsThumb } from "@/lib/news/generate-thumb";
import { isSelfMadeNewsImageUrl } from "@/lib/news/publish";

export interface EnsureNewsImageInput {
  id: string;
  url: string;
  title: string;
  sourceName: string;
  existingImageUrl?: string | null;
  /** true なら既存が汎用画像でも作り直す */
  replaceGeneric?: boolean;
}

/**
 * 自社生成サムネだけを返す。外部OGP・Jina・RSS画像は使わない。
 */
export async function ensureNewsImageUrl(
  input: EnsureNewsImageInput,
): Promise<string | null> {
  const existing = input.existingImageUrl ?? null;
  if (isSelfMadeNewsImageUrl(existing)) {
    return existing;
  }

  return createAndUploadNewsThumb({
    id: input.id,
    title: input.title,
    sourceName: input.sourceName,
  });
}
