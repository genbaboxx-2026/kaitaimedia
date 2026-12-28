import Link from "next/link";

export function PendingDraftBanner({ count }: { count: number }) {
  if (count <= 0) return null;
  return (
    <div className="border-b border-amber-300 bg-amber-100 px-4 py-3 md:px-6">
      <p className="text-sm font-bold text-amber-950">
        確認待ちの下書きが {count} 件あります。
        <Link
          href="/admin/articles"
          className="ml-2 underline underline-offset-2"
        >
          記事管理で確認する
        </Link>
      </p>
    </div>
  );
}
