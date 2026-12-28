import Link from "next/link";

/** 自動公開の現在の状態。切り替えは生成設定で行う */
export function AutoPublishToggle({ enabled }: { enabled: boolean }) {
  return (
    <Link
      href="/admin/generation?tab=settings"
      className="inline-flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 hover:bg-slate-50 md:gap-3 md:px-4 md:py-2"
    >
      <span className="text-xs text-slate-600 md:text-sm">合格記事の自動公開</span>
      <span
        className={`rounded-full px-2 py-0.5 text-xs font-bold ${
          enabled ? "bg-navy-700 text-white" : "bg-slate-200 text-slate-600"
        }`}
      >
        {enabled ? "ON" : "OFF"}
      </span>
    </Link>
  );
}
