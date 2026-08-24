"use client";

import { useMemo, useState, type CSSProperties } from "react";
import Link from "next/link";
import type { PvTableData } from "@/lib/admin/fetch-pv";

const PERIODS = [
  { days: 7, label: "7日" },
  { days: 14, label: "14日" },
  { days: 30, label: "30日" },
] as const;

function shortDateLabel(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
}

function weekdayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return ["日", "月", "火", "水", "木", "金", "土"][wd] ?? "";
}

function cellStyle(count: number, max: number): CSSProperties | undefined {
  if (count <= 0 || max <= 0) return undefined;
  const t = Math.min(1, count / max);
  const alpha = 0.12 + t * 0.55;
  return { backgroundColor: `rgba(15, 76, 129, ${alpha})` };
}

export function PvTable({ data }: { data: PvTableData }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]["days"]>(14);

  const dates = useMemo(() => {
    const slice = data.dates.slice(-days);
    return slice;
  }, [data.dates, days]);

  const enriched = useMemo(() => {
    return data.rows.map((row) => {
      const periodTotal = dates.reduce((s, d) => s + (row.daily[d] ?? 0), 0);
      return { ...row, periodTotal };
    });
  }, [data.rows, dates]);

  const maxDaily = useMemo(() => {
    let max = 0;
    for (const row of enriched) {
      for (const d of dates) {
        const v = row.daily[d] ?? 0;
        if (v > max) max = v;
      }
    }
    return max;
  }, [enriched, dates]);

  const periodSum = useMemo(
    () => enriched.reduce((s, r) => s + r.periodTotal, 0),
    [enriched],
  );

  const todayIso = data.dates[data.dates.length - 1] ?? "";
  const todaySum = useMemo(
    () =>
      enriched.reduce((s, r) => s + (todayIso ? (r.daily[todayIso] ?? 0) : 0), 0),
    [enriched, todayIso],
  );

  if (data.rows.length === 0) {
    return (
      <p className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-8 text-center text-sm text-slate-500">
        公開中の記事がありません。
      </p>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-wrap gap-3 text-sm">
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">期間合計</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {periodSum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">PV</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">今日</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {todaySum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">PV</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">公開記事</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {data.rows.length}
              <span className="ml-1 text-xs font-normal text-slate-500">本</span>
            </p>
          </div>
        </div>

        <div
          className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
          role="group"
          aria-label="表示期間"
        >
          {PERIODS.map((p) => (
            <button
              key={p.days}
              type="button"
              onClick={() => setDays(p.days)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                days === p.days
                  ? "bg-navy-800 text-white"
                  : "text-slate-600 hover:bg-slate-50"
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500">
              <th className="sticky left-0 z-20 min-w-[200px] bg-slate-50 px-3 py-2.5 font-semibold md:min-w-[280px]">
                記事
              </th>
              {dates.map((d) => {
                const isToday = d === todayIso;
                const isSun = weekdayLabel(d) === "日";
                return (
                  <th
                    key={d}
                    className={`min-w-[44px] px-1.5 py-2 text-center font-semibold ${
                      isToday ? "bg-navy-50 text-navy-800" : ""
                    } ${isSun && !isToday ? "text-red-500/80" : ""}`}
                    title={d}
                  >
                    <div className="leading-tight">{shortDateLabel(d)}</div>
                    <div className="text-[10px] font-normal opacity-80">
                      {weekdayLabel(d)}
                    </div>
                  </th>
                );
              })}
              <th className="min-w-[56px] px-2 py-2.5 text-right font-semibold">
                期間
              </th>
              <th className="min-w-[56px] px-3 py-2.5 text-right font-semibold">
                累計
              </th>
            </tr>
          </thead>
          <tbody>
            {enriched.map((row) => (
              <tr
                key={row.id}
                className="border-b border-slate-100 last:border-0 hover:bg-slate-50/80"
              >
                <td className="sticky left-0 z-10 max-w-[280px] bg-white px-3 py-2.5">
                  <Link
                    href={`/admin/articles/${row.id}`}
                    className="line-clamp-2 font-medium text-slate-900 hover:text-navy-700 hover:underline"
                    title={row.title}
                  >
                    {row.title}
                  </Link>
                  <p className="mt-0.5 text-[11px] text-slate-400">
                    {row.categoryName}
                  </p>
                </td>
                {dates.map((d) => {
                  const count = row.daily[d] ?? 0;
                  const isToday = d === todayIso;
                  return (
                    <td
                      key={d}
                      className={`px-1.5 py-2 text-center tabular-nums ${
                        isToday ? "bg-navy-50/60" : ""
                      }`}
                      style={cellStyle(count, maxDaily)}
                      title={`${d}: ${count} PV`}
                    >
                      <span
                        className={
                          count > 0
                            ? "font-medium text-slate-900"
                            : "text-slate-300"
                        }
                      >
                        {count > 0 ? count.toLocaleString() : "·"}
                      </span>
                    </td>
                  );
                })}
                <td className="px-2 py-2.5 text-right tabular-nums font-semibold text-slate-800">
                  {row.periodTotal.toLocaleString()}
                </td>
                <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">
                  {row.viewCount.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="border-t border-slate-200 bg-slate-50 text-xs font-semibold text-slate-700">
              <td className="sticky left-0 z-10 bg-slate-50 px-3 py-2.5">
                合計
              </td>
              {dates.map((d) => {
                const sum = enriched.reduce(
                  (s, r) => s + (r.daily[d] ?? 0),
                  0,
                );
                return (
                  <td
                    key={d}
                    className="px-1.5 py-2 text-center tabular-nums"
                  >
                    {sum > 0 ? sum.toLocaleString() : "·"}
                  </td>
                );
              })}
              <td className="px-2 py-2.5 text-right tabular-nums">
                {periodSum.toLocaleString()}
              </td>
              <td className="px-3 py-2.5 text-right tabular-nums text-slate-500">
                {enriched
                  .reduce((s, r) => s + r.viewCount, 0)
                  .toLocaleString()}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>

      <p className="text-xs text-slate-400">
        日付は JST。濃いセルほどその日のPVが多いです。公開記事管理の「累計
        (昨日)」と同じ日次データです。
      </p>
    </div>
  );
}
