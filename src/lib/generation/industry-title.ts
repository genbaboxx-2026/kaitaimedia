import { callJson } from "@/lib/ai/client";
import { getActivePrompt, interpolate } from "@/lib/ai/prompts";
import { getModel, loadSettings } from "@/lib/ai/settings";

interface TitleJson {
  title?: unknown;
}

export async function generateIndustryTitle(input: {
  announcementTitle: string;
  body: string;
}): Promise<{
  title: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}> {
  const template = await getActivePrompt("industry_title");
  const settings = await loadSettings();
  const prompt = interpolate(template, {
    announcement_title: input.announcementTitle,
    body: input.body.slice(0, 4000),
  });
  const res = await callJson<TitleJson>({
    prompt,
    model: getModel(settings),
    maxTokens: 300,
  });
  const title = typeof res.data.title === "string" ? res.data.title.trim() : "";
  if (!title) {
    throw new Error("業界記事の題名を作れませんでした");
  }
  if (title === input.announcementTitle.trim()) {
    throw new Error("業界記事の題名が発表の見出しと同じです");
  }
  return {
    title,
    inputTokens: res.inputTokens,
    outputTokens: res.outputTokens,
    costUsd: res.costUsd,
  };
}
