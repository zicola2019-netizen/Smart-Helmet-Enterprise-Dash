"use client";
// History for one person: stored readings plotted over time.
//
// The view reads a different bucket per range (raw minutes for an hour and a day,
// hourly rollups for a week, daily rollups for a month), so nothing ever tries to
// draw a month of minute rows on a phone. The alert bands are drawn from the same
// numbers the rule engine uses, so a reading that leaves its band is visible as the
// line crossing into the shaded zone.
//
// Two kinds of row exist and the chart never blurs them: measured rows are solid,
// rows imported from the simulator CSV are dashed and marked "imported" in the legend.
import { useEffect, useMemo, useState } from "react";
import { readHistory, RANGES, type HistPoint, type HistorySlice, type RangeKey, type SessionSpan } from "@/lib/history";
import { SIGNALS, SIGNAL_BY_KEY, type SignalKey } from "@/lib/rules";
import { workerLabel, type ActiveSession, type Worker } from "@/lib/useWorkers";

const W = 360;
const H = 190;
const PL = 34;
const PR = 8;
const PT = 10;
const PB = 20;

const GAP_BREAK: Record<RangeKey, number> = {
  "1h": 4 * 60e3,
  "24h": 10 * 60e3,
  "7d": 2 * 3600e3,
  "30d": 2 * 86400e3,
};

const fmtTick = (t: number, range: RangeKey) => {
  const d = new Date(t);
  if (range === "1h" || range === "24h") {
    return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
  }
  return `${d.getDate()} ${d.toLocaleString("en-GB", { month: "short" })}`;
};

// A readable axis: 1, 2, 2.5 or 5 times a power of ten, so the labels are round
// numbers instead of whatever the data happened to produce.
function niceStep(raw: number): number {
  if (!Number.isFinite(raw) || raw <= 0) return 1;
  const exp = Math.floor(Math.log10(raw));
  const base = Math.pow(10, exp);
  const n = raw / base;
  const mult = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return mult * base;
}

const fmtStamp = (t: number) =>
  new Date(t).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });

function seriesFor(points: HistPoint[], key: SignalKey) {
  const out: { t: number; v: number; imp: boolean; n: number; mn?: number; mx?: number }[] = [];
  for (const p of points) {
    const v = p.avg[key];
    if (typeof v !== "number") continue;
    out.push({ t: p.t, v, imp: p.imp, n: p.n, mn: p.mn[key], mx: p.mx[key] });
  }
  return out;
}

export default function HistoryPanel({
  worker,
  session,
}: {
  worker: Worker;
  session: ActiveSession;
}) {
  const [range, setRange] = useState<RangeKey>("24h");
  const [key, setKey] = useState<SignalKey>("temperature");
  const [slice, setSlice] = useState<HistorySlice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), 60000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let alive = true;
    setLoading(true);
    readHistory(worker.id, range)
      .then((s) => {
        if (!alive) return;
        setSlice(s);
        setError(null);
      })
      .catch((e: unknown) => {
        if (!alive) return;
        setError(e instanceof Error ? e.message : "could not read history");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [worker.id, range, tick]);

  const signal = SIGNAL_BY_KEY[key];
  const points = slice?.points ?? [];
  const series = useMemo(() => seriesFor(points, key), [points, key]);

  const chart = useMemo(() => {
    if (series.length === 0) return null;
    const values = series.map((s) => s.v);
    const rawLo = Math.min(signal.domain[0], ...values);
    const rawHi = Math.max(signal.domain[1], ...values);
    const step = niceStep((rawHi - rawLo) / 4);
    const lo = Math.floor(rawLo / step) * step;
    const hi = Math.ceil(rawHi / step) * step;
    // With a single stored point the data has no width, so the axis uses the whole
    // range instead: the point then sits where it belongs in that window instead of
    // stretching to fill it.
    const rangeMs = RANGES.find((r) => r.key === range)?.ms ?? 86400e3;
    const t0 = series.length > 1 ? series[0].t : Date.now() - rangeMs;
    const t1 = series.length > 1 ? series[series.length - 1].t : Date.now();
    const x = (t: number) => PL + ((t - t0) / Math.max(1, t1 - t0)) * (W - PL - PR);
    const y = (v: number) => PT + (1 - (v - lo) / (hi - lo)) * (H - PT - PB);
    const clampY = (v: number) => Math.max(PT, Math.min(H - PB, y(v)));

    const breaks: { t: number; v: number }[][] = [];
    let run: { t: number; v: number }[] = [series[0]];
    for (let i = 1; i < series.length; i++) {
      if (series[i].t - series[i - 1].t > GAP_BREAK[range]) {
        breaks.push(run);
        run = [];
      }
      run.push(series[i]);
    }
    breaks.push(run);

    const path = (run: { t: number; v: number }[]) =>
      run
        .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p.v).toFixed(1)}`)
        .join(" ");

    const importedRuns: { t: number; v: number }[][] = [];
    let imp: { t: number; v: number }[] = [];
    for (const p of series) {
      if (p.imp) imp.push(p);
      else if (imp.length) {
        importedRuns.push(imp);
        imp = [];
      }
    }
    if (imp.length) importedRuns.push(imp);

    const yTicks: number[] = [];
    for (let v = lo; v <= hi + step * 0.001; v += step) yTicks.push(Math.round(v * 1000) / 1000);
    const xTicks = [0, 0.5, 1].map((f) => t0 + (t1 - t0) * f);

    const bands = signal.bands
      .map((b) => {
        const top = clampY(b.to === null ? hi : b.to);
        const bottom = clampY(b.from === null ? lo : b.from);
        return { ...b, top, height: Math.max(0, bottom - top) };
      })
      .filter((b) => b.height > 0);

    const spans = (slice?.sessions ?? [])
      .map((s) => ({ ...s, x1: x(Math.max(s.start, t0)), x2: x(Math.min(s.end, t1)) }))
      .filter((s) => s.x2 > s.x1);

    const vals = series.map((s) => s.v);
    const mins = series.map((s) => s.mn ?? s.v);
    const maxs = series.map((s) => s.mx ?? s.v);
    const weight = series.reduce((n, s) => n + s.n, 0) || series.length;
    const avg = series.reduce((sum, s) => sum + s.v * s.n, 0) / weight;

    return {
      x, y, lo, hi, t0, t1, path, runs: breaks, importedRuns, yTicks, xTicks, bands, spans,
      min: Math.min(...mins),
      max: Math.max(...maxs),
      avg,
      last: series[series.length - 1],
      count: series.length,
    };
  }, [series, signal, range, slice]);

  const chartable = SIGNALS.filter((s) => s.chartable);
  const rangeMeta = RANGES.find((r) => r.key === range)!;
  const empty = !loading && series.length === 0;

  return (
    <section className="relative mx-auto mb-4 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
            History · {workerLabel(worker)}
          </h2>
          <p className="text-[11px] text-slate-500">
            Stored readings for this person, one row a minute while the dashboard is open
            {session?.workerId === worker.id ? " · recording now" : ""}
          </p>
        </div>
        <div className="flex gap-1">
          {RANGES.map((r) => (
            <button
              key={r.key}
              onClick={() => setRange(r.key)}
              className={`rounded-md border px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                range === r.key
                  ? "border-teal-700 bg-teal-950/60 text-teal-200"
                  : "border-slate-800 text-slate-500 hover:border-slate-700 hover:text-slate-300"
              }`}
            >
              {r.short}
            </button>
          ))}
        </div>
      </div>

      <div className="mb-2 flex flex-wrap gap-1">
        {chartable.map((s) => (
          <button
            key={s.key}
            onClick={() => setKey(s.key)}
            className={`rounded-md border px-2 py-1 text-[10px] font-semibold transition-colors ${
              key === s.key
                ? "border-slate-700 bg-slate-800 text-slate-100"
                : "border-slate-800/70 text-slate-500 hover:text-slate-300"
            }`}
          >
            {s.label}
            <span className="ml-1 font-mono text-[9px] text-slate-600">{s.unit}</span>
          </button>
        ))}
      </div>

      {loading && !chart && (
        <p className="py-10 text-center text-[11px] text-slate-500">Reading stored history…</p>
      )}

      {error && (
        <p className="rounded-lg border border-rose-900/60 bg-rose-950/30 px-3 py-2 text-[11px] text-rose-200">
          Could not read the history path: {error}
        </p>
      )}

      {empty && !error && (
        <div className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-4">
          <p className="text-[12px] font-semibold text-slate-300">
            No stored readings for {workerLabel(worker)} in the {rangeMeta.label.toLowerCase()}.
          </p>
          <p className="mt-1 text-[11px] leading-snug text-slate-500">
            History is written while the dashboard is open and the board is sending, or by an
            external pinger hitting /api/archive. If the helmet has not been on for this person in
            this window, the chart stays empty rather than showing invented points.
          </p>
        </div>
      )}

      {chart && (
        <>
          <div className="relative">
            <svg
              viewBox={`0 0 ${W} ${H}`}
              className="h-[190px] w-full"
              role="img"
              aria-label={`${signal.label} history for ${workerLabel(worker)}`}
            >
              {chart.spans.map((s, i) => (
                <g key={`s${i}`}>
                  <rect
                    x={s.x1}
                    y={PT}
                    width={Math.max(0, s.x2 - s.x1)}
                    height={H - PT - PB}
                    fill="#94a3b8"
                    opacity={i % 2 === 0 ? 0.05 : 0.09}
                  />
                  {s.x2 - s.x1 > 46 && (
                    <text x={s.x1 + 2} y={PT + 8} fontSize="7" fill="#64748b">
                      {s.imp ? "imported session" : "session"}
                    </text>
                  )}
                </g>
              ))}

              {chart.bands.map((b, i) => (
                <rect
                  key={`b${i}`}
                  x={PL}
                  y={b.top}
                  width={W - PL - PR}
                  height={b.height}
                  fill={b.level === "danger" ? "#f43f5e" : "#f59e0b"}
                  opacity={0.08}
                />
              ))}

              {chart.yTicks.map((v, i) => (
                <g key={`y${i}`}>
                  <line
                    x1={PL}
                    x2={W - PR}
                    y1={chart.y(v)}
                    y2={chart.y(v)}
                    stroke="#1e293b"
                    strokeWidth="1"
                  />
                  <text x={PL - 5} y={chart.y(v) + 3} textAnchor="end" fontSize="8" fill="#64748b">
                    {signal.format(v)}
                  </text>
                </g>
              ))}

              {chart.xTicks.map((t, i) => (
                <text
                  key={`x${i}`}
                  x={chart.x(t)}
                  y={H - 6}
                  textAnchor={i === 0 ? "start" : i === 2 ? "end" : "middle"}
                  fontSize="8"
                  fill="#64748b"
                >
                  {fmtTick(t, range)}
                </text>
              ))}

              {chart.runs.map((run, i) =>
                run.length > 1 ? (
                  <path
                    key={`l${i}`}
                    d={chart.path(run)}
                    fill="none"
                    stroke="#2dd4bf"
                    strokeWidth="1.8"
                    strokeLinejoin="round"
                    strokeLinecap="round"
                  />
                ) : (
                  <circle key={`l${i}`} cx={chart.x(run[0].t)} cy={chart.y(run[0].v)} r="2" fill="#2dd4bf" />
                )
              )}

              {chart.importedRuns.map((run, i) =>
                run.length > 1 ? (
                  <path
                    key={`i${i}`}
                    d={chart.path(run)}
                    fill="none"
                    stroke="#fbbf24"
                    strokeWidth="1.6"
                    strokeDasharray="3 2.5"
                    strokeLinejoin="round"
                  />
                ) : (
                  <circle key={`i${i}`} cx={chart.x(run[0].t)} cy={chart.y(run[0].v)} r="1.8" fill="#fbbf24" />
                )
              )}

              <circle
                cx={chart.x(chart.last.t)}
                cy={chart.y(chart.last.v)}
                r="2.6"
                fill="#2dd4bf"
                stroke="#020617"
                strokeWidth="1.2"
              />
            </svg>
            <div className="absolute right-1 top-0 text-right">
              <span className="font-mono text-base font-semibold text-teal-300">
                {signal.format(chart.last.v)}
              </span>
              <span className="ml-1 text-[10px] text-slate-500">{signal.unit}</span>
            </div>
          </div>

          <div className="mt-2 grid grid-cols-4 gap-1.5 rounded-lg border border-slate-800 bg-slate-950/40 px-2 py-1.5">
            {[
              { k: "min", v: chart.min },
              { k: "avg", v: chart.avg },
              { k: "max", v: chart.max },
            ].map((s) => (
              <div key={s.k}>
                <p className="font-mono text-[9px] uppercase tracking-wider text-slate-600">{s.k}</p>
                <p className="font-mono text-[12px] font-semibold tabular-nums text-slate-200">
                  {signal.format(s.v)}
                </p>
              </div>
            ))}
            <div>
              <p className="font-mono text-[9px] uppercase tracking-wider text-slate-600">rows</p>
              <p className="font-mono text-[12px] font-semibold tabular-nums text-slate-200">
                {slice?.rows ?? 0}
              </p>
            </div>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-slate-500">
            <span className="flex items-center gap-1">
              <span className="inline-block h-0.5 w-4 rounded bg-teal-400" /> measured
            </span>
            {chart.importedRuns.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="inline-block h-0.5 w-4 rounded border-t border-dashed border-amber-400" />
                imported from the simulator run
              </span>
            )}
            {signal.bands.length > 0 && (
              <span className="flex items-center gap-1">
                <span className="inline-block h-2 w-3 rounded-sm bg-amber-500/30" /> warning
                <span className="ml-1 inline-block h-2 w-3 rounded-sm bg-rose-500/30" /> danger
              </span>
            )}
          </div>
        </>
      )}

      {slice && slice.unassigned > 0 && (
        <p className="mt-2 rounded-lg border border-amber-900/60 bg-amber-950/30 px-2.5 py-1.5 text-[10px] leading-snug text-amber-200/90">
          {slice.unassigned} reading{slice.unassigned === 1 ? "" : "s"} in this window were archived
          with no session open. They belong to nobody and are not in {workerLabel(worker)}&apos;s
          series, so the gaps you see are where they fall.
        </p>
      )}

      {slice && slice.sessions.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1">
          {slice.sessions.slice(-5).map((s: SessionSpan) => (
            <span
              key={s.start}
              className="rounded border border-slate-800 bg-slate-950/50 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wider text-slate-500"
            >
              {fmtStamp(s.start)} → {fmtStamp(s.end)}
              {s.imp ? " · imported" : ""}
            </span>
          ))}
        </div>
      )}
    </section>
  );
}
