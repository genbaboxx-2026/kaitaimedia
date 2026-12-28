// Slack Incoming Webhook 通知。SLACK_WEBHOOK_URL 未設定なら何もしない。
export async function notifySlack(text: string): Promise<void> {
  const url = process.env.SLACK_WEBHOOK_URL;
  if (!url) return;
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) console.error(`[slack] 通知に失敗 HTTP ${res.status}`);
  } catch (e) {
    // 通知失敗は本処理を止めない
    console.error("[slack] 通知に失敗", e instanceof Error ? e.name : "unknown");
  }
}
