import { PvTable } from "@/components/admin/pv-table";
import { OutcomeMonthTable } from "@/components/admin/outcome-month-table";
import { fetchPvTable, parsePvPeriod } from "@/lib/admin/fetch-pv";
import { fetchOutcomeTable } from "@/lib/admin/fetch-outcome";

export const dynamic = "force-dynamic";

export default async function AdminPvPage({
  searchParams,
}: {
  searchParams: Promise<{ days?: string; month?: string }>;
}) {
  const sp = await searchParams;
  const period = parsePvPeriod(sp.days);
  const [data, outcome] = await Promise.all([
    fetchPvTable(period),
    fetchOutcomeTable(sp.month),
  ]);

  return (
    <div className="mx-auto max-w-[1400px]">
      <h1 className="hidden text-xl font-bold text-slate-900 md:block">
        PV表
      </h1>
      <p className="text-sm text-slate-500 md:mt-1">
        公開記事の日次PV / UU / 読まれた数と、BAKUSOQ / NiNKU BOXX
        バナークリックです。期間は「全て」で過去分を表示できます。月次の成果は下の表です。
      </p>
      <div className="mt-5 space-y-8">
        {outcome ? (
          <OutcomeMonthTable data={outcome} days={String(period)} />
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-800">
            月次の成果を取得できませんでした
          </p>
        )}
        {data ? (
          <PvTable data={data} month={outcome?.month ?? ""} />
        ) : (
          <p className="rounded-lg border border-amber-200 bg-amber-50 px-4 py-6 text-sm text-amber-800">
            取得に失敗しました
          </p>
        )}
      </div>
    </div>
  );
}
