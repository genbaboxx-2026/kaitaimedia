import {
  parseGoalSequence,
  type ArticleGoal,
} from "@/lib/article-goal";
import { getNumber, getString, loadSettings } from "@/lib/ai/settings";
import { restUpsert } from "@/lib/supabase/rest";

export async function loadGoalCursor(): Promise<{
  sequence: ArticleGoal[];
  index: number;
  current: ArticleGoal;
}> {
  const settings = await loadSettings();
  const sequence = parseGoalSequence(
    getString(settings, "generation_goal_sequence", ""),
  );
  const rawIndex = Math.max(
    0,
    Math.floor(getNumber(settings, "generation_goal_index", 0)),
  );
  const index = sequence.length === 0 ? 0 : rawIndex % sequence.length;
  return { sequence, index, current: sequence[index] ?? "deal" };
}

export async function advanceGoalCursor(): Promise<void> {
  const { sequence, index } = await loadGoalCursor();
  if (sequence.length === 0) return;
  const next = (index + 1) % sequence.length;
  await restUpsert(
    "settings",
    {
      key: "generation_goal_index",
      value: String(next),
      value_type: "number",
      updated_at: new Date().toISOString(),
    },
    "key",
  );
}
