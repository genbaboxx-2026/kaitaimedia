"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import type {
  OutcomeGoalRow,
  OutcomeTableData,
} from "@/lib/admin/fetch-outcome";

const CELL = "border border-slate-200 px-2 py-1.5 text-xs leading-tight";

function formatMetric(value: number | null): string {
  if (value == null) return "—";
  return value.toLocaleString();
}

function MetricCells({ row }: { row: Pick<OutcomeGoalRow, "pv" | "banner" | "outbound"> }) {
  return (
    <>
      <td className={`${CELL} text-right tabular-nums`}>{formatMetric(row.pv)}</td>
      <td className={`${CELL} text-right tabular-nums`}>
        {formatMetric(row.banner)}
      </td>
      <td className={`${CELL} text-right tabular-nums`}>
        {formatMetric(row.outbound)}
      </td>
    </>
  );
}

export function OutcomeMonthTable({
  data,
  days,
}: {
  data: OutcomeTableData;
  days: string;
}) {
  const router = useRouter();

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-800">成果の計測（月次）</h2>
          <p className="mt-1 text-xs text-slate-500">
            PVの計測開始 {data.pvStartDate ?? "—"}
            {" / "}
            バナー・サービスサイトの計測開始{" "}
            {data.promoTableReady
              ? (data.promoStartDate ?? "まだ記録がありません")
              : "SQL未適用"}
            。開始前の月は「—」です。
          </p>
        </div>
        <label className="text-xs text-slate-600">
          月
          <select
            className="ml-2 rounded-md border border-slate-300 bg-white px-2 py-1.5 text-sm"
            value={data.month}
            onChange={(e) =>
              router.push(`/admin/pv?days=${days}&month=${e.target.value}`)
            }
          >
            {data.months.map((month) => (
              <option key={month} value={month}>
                {month.replace("-", "年")}月
              </option>
            ))}
          </select>
        </label>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-600">
              <th className={`${CELL} font-semibold`}>型</th>
              <th className={`${CELL} text-right font-semibold`}>PV</th>
              <th className={`${CELL} text-right font-semibold`}>
                バナーを押した数
              </th>
              <th className={`${CELL} text-right font-semibold`}>
                サービスサイトへ進んだ数
              </th>
            </tr>
          </thead>
          <tbody>
            {data.goals.map((row) => (
              <tr key={row.key}>
                <td className={`${CELL} font-medium text-slate-900`}>
                  {row.label}
                </td>
                <MetricCells row={row} />
              </tr>
            ))}
            <tr>
              <td className={`${CELL} font-medium text-slate-900`}>
                {data.top.label}
              </td>
              <MetricCells row={data.top} />
            </tr>
          </tbody>
        </table>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead>
            <tr className="bg-slate-50 text-xs text-slate-600">
              <th className={`${CELL} font-semibold`}>記事</th>
              <th className={`${CELL} font-semibold`}>型</th>
              <th className={`${CELL} text-right font-semibold`}>PV</th>
              <th className={`${CELL} text-right font-semibold`}>
                バナーを押した数
              </th>
              <th className={`${CELL} text-right font-semibold`}>
                サービスサイトへ進んだ数
              </th>
            </tr>
          </thead>
          <tbody>
            {data.articles.map((row) => (
              <tr key={row.id}>
                <td className={`${CELL} max-w-[280px]`}>
                  <Link
                    href={`/admin/articles/${row.id}`}
                    className="block truncate font-medium text-slate-900 hover:underline"
                    title={row.title}
                  >
                    {row.title}
                  </Link>
                </td>
                <td className={`${CELL} text-slate-600`}>{row.goalLabel}</td>
                <MetricCells row={row} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
