// 完全自動公開はOFF固定。生成記事はすべて下書きにし、人が確認して公開する。
export function AutoPublishToggle() {
  return (
    <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-white px-3 py-1.5 md:gap-3 md:px-4 md:py-2">
      <span className="text-xs text-slate-600 md:text-sm">完全自動公開</span>
      <span className="rounded-full bg-slate-200 px-2 py-0.5 text-xs font-bold text-slate-600">
        OFF
      </span>
    </div>
  );
}
