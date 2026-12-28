import { cookies } from "next/headers";
import { createServerClient } from "@supabase/ssr";
import { isBotUserAgent } from "@/lib/analytics/bot";
import {
  hasAuthCookie,
  isProductionRecording,
} from "@/lib/analytics/record-env";

export type CountSkipReason = "bot" | "admin" | "non-production";

async function isLoggedInAdmin(): Promise<boolean> {
  const cookieStore = await cookies();
  if (!hasAuthCookie(cookieStore.getAll())) return false;

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll() {
          // 計測APIではセッションを更新しない
        },
      },
    },
  );

  const { data } = await supabase.auth.getClaims();
  return Boolean(data?.claims?.sub);
}

/** PV・バナー・サービスサイト遷移を数えない理由。数えるときは null。 */
export async function countSkipReason(
  req: Request,
): Promise<CountSkipReason | null> {
  if (isBotUserAgent(req.headers.get("user-agent"))) return "bot";
  if (await isLoggedInAdmin()) return "admin";
  if (!isProductionRecording()) return "non-production";
  return null;
}
