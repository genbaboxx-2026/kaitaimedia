"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import type { PromoClickRow, PvTableData } from "@/lib/admin/fetch-pv";

const PERIODS = [
  { days: 7, label: "7日" },
  { days: 14, label: "14日" },
  { days: 30, label: "30日" },
] as const;

const CELL =
  "border border-slate-200 px-1.5 py-1 text-xs leading-tight";

function shortDateLabel(iso: string): string {
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
}

function weekdayLabel(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return ["日", "月", "火", "水", "木", "金", "土"][wd] ?? "";
}

function DateHeaders({
  dates,
  todayIso,
  firstLabel,
  trailing,
}: {
  dates: string[];
  todayIso: string;
  firstLabel: string;
  trailing: ReactNode;
}) {
  return (
    <tr className="bg-slate-50 text-xs text-slate-600">
      <th
        className={`${CELL} sticky left-0 z-20 min-w-[180px] bg-slate-50 px-2 font-semibold md:min-w-[240px]`}
      >
        {firstLabel}
      </th>
      {dates.map((d) => {
        const isToday = d === todayIso;
        const isSun = weekdayLabel(d) === "日";
        return (
          <th
            key={d}
            className={`${CELL} min-w-[40px] text-center font-semibold ${
              isToday ? "bg-slate-100 text-slate-900" : "bg-slate-50"
            } ${isSun && !isToday ? "text-red-600" : ""}`}
            title={d}
          >
            <div className="leading-none">{shortDateLabel(d)}</div>
            <div className="mt-0.5 text-[10px] font-normal opacity-80">
              {weekdayLabel(d)}
            </div>
          </th>
        );
      })}
      {trailing}
    </tr>
  );
}

function DailyCells({
  dates,
  todayIso,
  daily,
  unit,
}: {
  dates: string[];
  todayIso: string;
  daily: Record<string, number>;
  unit: string;
}) {
  return (
    <>
      {dates.map((d) => {
        const count = daily[d] ?? 0;
        return (
          <td
            key={d}
            className={`${CELL} text-center tabular-nums ${
              d === todayIso ? "bg-slate-50/80" : "bg-white"
            }`}
            title={`${d}: ${count} ${unit}`}
          >
            <span
              className={
                count > 0 ? "font-medium text-slate-900" : "text-slate-300"
              }
            >
              {count > 0 ? count.toLocaleString() : "·"}
            </span>
          </td>
        );
      })}
    </>
  );
}

export function PvTable({ data }: { data: PvTableData }) {
  const [days, setDays] = useState<(typeof PERIODS)[number]["days"]>(14);

  const dates = useMemo(() => data.dates.slice(-days), [data.dates, days]);

  const enriched = useMemo(() => {
    return data.rows.map((row) => {
      const periodTotal = dates.reduce((s, d) => s + (row.daily[d] ?? 0), 0);
      return { ...row, periodTotal };
    });
  }, [data.rows, dates]);

  const promoEnriched = useMemo(() => {
    const rows = data.promoClicks ?? [];
    return rows.map((row) => {
      const periodTotal = dates.reduce((s, d) => s + (row.daily[d] ?? 0), 0);
      return { ...row, periodTotal };
    });
  }, [data.promoClicks, dates]);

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

  const promoPeriodSum = useMemo(
    () => promoEnriched.reduce((s, r) => s + r.periodTotal, 0),
    [promoEnriched],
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
            <p className="text-[11px] text-slate-500">期間PV合計</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {periodSum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">PV</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">今日PV</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {todaySum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">PV</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">期間バナークリック</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {promoPeriodSum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">回</span>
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

      <section className="space-y-2">
        <h2 className="text-sm font-bold text-slate-800">記事PV</h2>
        <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
          <table className="min-w-full border-collapse text-left text-sm">
            <thead>
              <DateHeaders
                dates={dates}
                todayIso={todayIso}
                firstLabel="記事"
                trailing={
                  <>
                    <th
                      className={`${CELL} min-w-[48px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      期間
                    </th>
                    <th
                      className={`${CELL} min-w-[48px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      累計
                    </th>
                  </>
                }
              />
            </thead>
            <tbody>
              {enriched.map((row) => (
                <tr key={row.id} className="hover:bg-slate-50/70">
                  <td
                    className={`${CELL} sticky left-0 z-10 max-w-[240px] bg-white px-2`}
                  >
                    <Link
                      href={`/admin/articles/${row.id}`}
                      className="block truncate text-[13px] font-medium text-slate-900 hover:text-navy-700 hover:underline"
                      title={row.title}
                    >
                      {row.title}
                    </Link>
                  </td>
                  <DailyCells
                    dates={dates}
                    todayIso={todayIso}
                    daily={row.daily}
                    unit="PV"
                  />
                  <td
                    className={`${CELL} px-2 text-right tabular-nums font-semibold text-slate-800`}
                  >
                    {row.periodTotal.toLocaleString()}
                  </td>
                  <td
                    className={`${CELL} px-2 text-right tabular-nums text-slate-500`}
                  >
                    {row.viewCount.toLocaleString()}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-slate-50 text-xs font-semibold text-slate-700">
                <td className={`${CELL} sticky left-0 z-10 bg-slate-50 px-2`}>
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
                      className={`${CELL} bg-slate-50 text-center tabular-nums`}
                    >
                      {sum > 0 ? sum.toLocaleString() : "·"}
                    </td>
                  );
                })}
                <td
                  className={`${CELL} bg-slate-50 px-2 text-right tabular-nums`}
                >
                  {periodSum.toLocaleString()}
                </td>
                <td
                  className={`${CELL} bg-slate-50 px-2 text-right tabular-nums text-slate-500`}
                >
                  {enriched
                    .reduce((s, r) => s + r.viewCount, 0)
                    .toLocaleString()}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </section>

      <PromoClickSection
        rows={promoEnriched}
        dates={dates}
        todayIso={todayIso}
        periodPv={periodSum}
      />

      <p className="text-xs text-slate-400">
        日付は JST。バナークリックはサイドバーPRを開いた回数です（計測開始以降のみ）。
      </p>
    </div>
  );
}

function PromoClickSection({
  rows,
  dates,
  todayIso,
  periodPv,
}: {
  rows: (PromoClickRow & { periodTotal: number })[];
  dates: string[];
  todayIso: string;
  periodPv: number;
}) {
  const periodClicks = rows.reduce((s, r) => s + r.periodTotal, 0);
  const rate =
    periodPv > 0 ? ((periodClicks / periodPv) * 100).toFixed(1) : "—";

  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h2 className="text-sm font-bold text-slate-800">
          PRバナークリック（BAKUSOQ / NiNKU BOXX）
        </h2>
        <p className="text-xs text-slate-500">
          期間クリック {periodClicks.toLocaleString()} 回
          {periodPv > 0 ? (
            <>
              {" "}
              / 記事PV比 約 {rate}%
            </>
          ) : null}
        </p>
      </div>
      <div className="overflow-x-auto rounded-lg border border-slate-300 bg-white">
        <table className="min-w-full border-collapse text-left text-sm">
          <thead>
            <DateHeaders
              dates={dates}
              todayIso={todayIso}
              firstLabel="バナー"
              trailing={
                <th
                  className={`${CELL} min-w-[48px] bg-slate-50 px-2 text-right font-semibold`}
                >
                  期間
                </th>
              }
            />
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.product} className="hover:bg-slate-50/70">
                <td
                  className={`${CELL} sticky left-0 z-10 bg-white px-2 text-[13px] font-medium text-slate-900`}
                >
                  {row.label}
                </td>
                <DailyCells
                  dates={dates}
                  todayIso={todayIso}
                  daily={row.daily}
                  unit="回"
                />
                <td
                  className={`${CELL} px-2 text-right tabular-nums font-semibold text-slate-800`}
                >
                  {row.periodTotal.toLocaleString()}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="bg-slate-50 text-xs font-semibold text-slate-700">
              <td className={`${CELL} sticky left-0 z-10 bg-slate-50 px-2`}>
                合計
              </td>
              {dates.map((d) => {
                const sum = rows.reduce((s, r) => s + (r.daily[d] ?? 0), 0);
                return (
                  <td
                    key={d}
                    className={`${CELL} bg-slate-50 text-center tabular-nums`}
                  >
                    {sum > 0 ? sum.toLocaleString() : "·"}
                  </td>
                );
              })}
              <td className={`${CELL} bg-slate-50 px-2 text-right tabular-nums`}>
                {periodClicks.toLocaleString()}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  );
}
