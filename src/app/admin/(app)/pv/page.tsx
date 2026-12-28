import { PvTable } from "@/components/admin/pv-table";
import { fetchPvTable } from "@/lib/admin/fetch-pv";

export const dynamic = "force-dynamic";

export default async function AdminPvPage() {
  const data = await fetchPvTable();

  return (
    <div className="mx-auto max-w-[1400px]">
      <h1 className="hidden text-xl font-bold text-slate-900 md:block">
        PV表
      </h1>
      <p className="text-sm text-slate-500 md:mt-1">
        公開記事の日次PV / UU と、BAKUSOQ / NiNKU BOXX
        バナークリックです。期間は「全て」で過去分を表示できます。
      </p>
      <div className="mt-5">
        {data ? (
          <PvTable data={data} />
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-800">
            PVデータを取得できませんでした。Supabase の接続と
            article_daily_views マイグレーションを確認してください。
          </p>
        )}
      </div>
    </div>
  );
}
