"use client";

import { useMemo, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { PromoClickRow, PvPeriod, PvTableData } from "@/lib/admin/fetch-pv";

type PeriodKey = PvPeriod;
type Metric = "pv" | "uu" | "both" | "reads";

const PERIODS: { key: PeriodKey; label: string }[] = [
  { key: 7, label: "7日" },
  { key: 14, label: "14日" },
  { key: 30, label: "30日" },
  { key: 90, label: "90日" },
  { key: "all", label: "全て" },
];

const METRICS: { key: Metric; label: string }[] = [
  { key: "pv", label: "PV" },
  { key: "uu", label: "UU" },
  { key: "both", label: "PV/UU" },
  { key: "reads", label: "読まれた数" },
];

/** 確認作業のアクセスが混ざっている日 */
const DATE_NOTES: Record<string, string> = {
  "2026-12-28": "12/28は確認作業を含む",
};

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

function formatCell(
  pv: number,
  uu: number,
  reads: number,
  metric: Metric,
): string {
  if (metric === "reads") return reads > 0 ? reads.toLocaleString() : "·";
  if (metric === "pv") return pv > 0 ? pv.toLocaleString() : "·";
  if (metric === "uu") return uu > 0 ? uu.toLocaleString() : "·";
  if (pv <= 0 && uu <= 0) return "·";
  return `${pv.toLocaleString()}/${uu.toLocaleString()}`;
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
            title={DATE_NOTES[d] ?? d}
          >
            <div className="leading-none">
              {shortDateLabel(d)}
              {DATE_NOTES[d] ? <span className="text-amber-700">※</span> : null}
            </div>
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

export function PvTable({
  data,
  month,
}: {
  data: PvTableData;
  month: string;
}) {
  const router = useRouter();
  const period = data.period;
  const [metric, setMetric] = useState<Metric>("both");

  const dates = data.dates;

  const enriched = useMemo(() => {
    return data.rows.map((row) => {
      const periodPv = dates.reduce((s, d) => s + (row.daily[d] ?? 0), 0);
      const periodReads = dates.reduce(
        (s, d) => s + (row.dailyReads[d] ?? 0),
        0,
      );
      return { ...row, periodPv, periodReads };
    });
  }, [data.rows, dates]);

  const promoEnriched = useMemo(() => {
    const rows = data.promoClicks ?? [];
    return rows.map((row) => {
      const periodTotal = dates.reduce((s, d) => s + (row.daily[d] ?? 0), 0);
      return { ...row, periodTotal };
    });
  }, [data.promoClicks, dates]);

  const periodPvSum = useMemo(
    () => enriched.reduce((s, r) => s + r.periodPv, 0),
    [enriched],
  );
  const periodReadsSum = useMemo(
    () => enriched.reduce((s, r) => s + r.periodReads, 0),
    [enriched],
  );
  // 集計できないときに 0 と見せない
  const readsText = (n: number) =>
    data.readsAvailable ? n.toLocaleString() : "—";
  const notes = dates.flatMap((d) => (DATE_NOTES[d] ? [DATE_NOTES[d]] : []));

  const todayIso = data.dates[data.dates.length - 1] ?? "";
  const todayPv = useMemo(
    () =>
      enriched.reduce((s, r) => s + (todayIso ? (r.daily[todayIso] ?? 0) : 0), 0),
    [enriched, todayIso],
  );
  const todayUu = data.dailyUuTotal[todayIso] ?? 0;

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
            <p className="text-[11px] text-slate-500">期間PV</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {periodPvSum.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">PV</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">期間UU</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {data.periodUuTotal.toLocaleString()}
              <span className="ml-1 text-xs font-normal text-slate-500">UU</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">期間の読まれた数</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {readsText(periodReadsSum)}
              <span className="ml-1 text-xs font-normal text-slate-500">回</span>
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-white px-3 py-2">
            <p className="text-[11px] text-slate-500">今日 PV / UU</p>
            <p className="font-semibold tabular-nums text-slate-900">
              {todayPv.toLocaleString()}
              <span className="mx-0.5 text-xs font-normal text-slate-400">/</span>
              {todayUu.toLocaleString()}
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

        <div className="flex flex-wrap items-center gap-2">
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
            role="group"
            aria-label="表示指標"
          >
            {METRICS.map((m) => (
              <button
                key={m.key}
                type="button"
                onClick={() => setMetric(m.key)}
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  metric === m.key
                    ? "bg-navy-800 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
          <div
            className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5"
            role="group"
            aria-label="表示期間"
          >
            {PERIODS.map((p) => (
              <button
                key={String(p.key)}
                type="button"
                onClick={() =>
                  router.push(`/admin/pv?days=${p.key}&month=${month}`)
                }
                className={`rounded-md px-2.5 py-1.5 text-xs font-semibold transition-colors ${
                  period === p.key
                    ? "bg-navy-800 text-white"
                    : "text-slate-600 hover:bg-slate-50"
                }`}
              >
                {p.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-800">記事PV / UU / 読まれた数</h2>
          <p className="text-xs text-slate-400">
            データ開始 {data.earliestDate} 〜 {todayIso}
            {period === "all" ? `（${dates.length}日分）` : null}
          </p>
        </div>
        {notes.map((note) => (
          <p key={note} className="text-xs font-medium text-amber-700">
            ※ {note}
          </p>
        ))}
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
                      className={`${CELL} min-w-[52px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      期間PV
                    </th>
                    <th
                      className={`${CELL} min-w-[52px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      期間UU
                    </th>
                    <th
                      className={`${CELL} min-w-[64px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      読まれた数
                    </th>
                    <th
                      className={`${CELL} min-w-[48px] bg-slate-50 px-2 text-right font-semibold`}
                    >
                      累計PV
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
                  {dates.map((d) => {
                    const pv = row.daily[d] ?? 0;
                    const uu = row.dailyUu[d] ?? 0;
                    const reads = row.dailyReads[d] ?? 0;
                    const text = formatCell(pv, uu, reads, metric);
                    return (
                      <td
                        key={d}
                        className={`${CELL} text-center tabular-nums ${
                          d === todayIso ? "bg-slate-50/80" : "bg-white"
                        }`}
                        title={`${d}: PV ${pv} / UU ${uu} / 読まれた数 ${readsText(reads)}`}
                      >
                        <span
                          className={
                            text === "·"
                              ? "text-slate-300"
                              : "font-medium text-slate-900"
                          }
                        >
                          {text}
                        </span>
                      </td>
                    );
                  })}
                  <td
                    className={`${CELL} px-2 text-right tabular-nums font-semibold text-slate-800`}
                  >
                    {row.periodPv.toLocaleString()}
                  </td>
                  <td
                    className={`${CELL} px-2 text-right tabular-nums font-semibold text-slate-800`}
                  >
                    {row.periodUu.toLocaleString()}
                  </td>
                  <td
                    className={`${CELL} px-2 text-right tabular-nums font-semibold text-slate-800`}
                  >
                    {readsText(row.periodReads)}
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
                  const pv = enriched.reduce(
                    (s, r) => s + (r.daily[d] ?? 0),
                    0,
                  );
                  const uu = data.dailyUuTotal[d] ?? 0;
                  const reads = enriched.reduce(
                    (s, r) => s + (r.dailyReads[d] ?? 0),
                    0,
                  );
                  const text = formatCell(pv, uu, reads, metric);
                  return (
                    <td
                      key={d}
                      className={`${CELL} bg-slate-50 text-center tabular-nums`}
                    >
                      {text}
                    </td>
                  );
                })}
                <td
                  className={`${CELL} bg-slate-50 px-2 text-right tabular-nums`}
                >
                  {periodPvSum.toLocaleString()}
                </td>
                <td
                  className={`${CELL} bg-slate-50 px-2 text-right tabular-nums`}
                >
                  {data.periodUuTotal.toLocaleString()}
                </td>
                <td
                  className={`${CELL} bg-slate-50 px-2 text-right tabular-nums`}
                >
                  {readsText(periodReadsSum)}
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
        periodPv={periodPvSum}
      />

      <p className="text-xs text-slate-400">
        日付は JST。UU
        は来たブラウザの数で、合計と期間も重複なしで数えます（記事ごとの足し算とは一致しません）。読まれた数は、記事を10秒以上表示し、スクロールもした回数です（1ブラウザにつき1記事1日1回）。どちらも計測開始以降のみで、過去分は出せません。バナークリックはPRを開いた回数です（位置別SQL適用後はサイドバー・本文中・本文末）。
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
          {periodPv > 0 ? <> / 記事PV比 約 {rate}%</> : null}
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
              <tr
                key={`${row.product}-${row.placement}`}
                className="hover:bg-slate-50/70"
              >
                <td
                  className={`${CELL} sticky left-0 z-10 bg-white px-2 text-[13px] font-medium text-slate-900`}
                >
                  {row.label}
                </td>
                {dates.map((d) => {
                  const count = row.daily[d] ?? 0;
                  return (
                    <td
                      key={d}
                      className={`${CELL} text-center tabular-nums ${
                        d === todayIso ? "bg-slate-50/80" : "bg-white"
                      }`}
                      title={`${d}: ${count} 回`}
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
