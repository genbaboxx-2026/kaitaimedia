/** 「読まれた」とみなす表示時間 */
export const READ_VISIBLE_MS = 10_000;
/** 表示直後の自動スクロール（前回位置の復元など）を無視する時間 */
export const SCROLL_SETTLE_MS = 1_000;
/** 読者が動かしたとみなすスクロール量 */
export const READ_SCROLL_PX = 50;

/**
 * 記事を「読んだ」かの判定。画面に見えていた時間だけを足し、
 * 一定時間の表示とスクロールの両方がそろったら true を返す。
 */
export function createReadTracker(now: number, visible: boolean) {
  let last = now;
  let wasVisible = visible;
  let visibleMs = 0;
  let baseY: number | null = null;
  let scrolled = false;

  return function update(at: number, isVisible: boolean, y: number): boolean {
    if (wasVisible) visibleMs += Math.max(0, at - last);
    last = at;
    wasVisible = isVisible;

    if (visibleMs >= SCROLL_SETTLE_MS) {
      if (baseY === null) baseY = y;
      else if (Math.abs(y - baseY) >= READ_SCROLL_PX) scrolled = true;
    }
    return scrolled && visibleMs >= READ_VISIBLE_MS;
  };
}
