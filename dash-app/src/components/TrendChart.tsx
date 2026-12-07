"use client";
// Rolling trend of recent sensor readings.
// Samples are recorded in the browser every few seconds and kept in localStorage,
// so the chart shows real readings collected while the dashboard is open.
// There is no server-side history: Firebase only stores the current helmet_data snapshot.
import { useEffect, useMemo, useRef, useState } from "react";
import { Activity } from "@/components/icons";

type Sample = { t: number; spo2: number; heart: number; gas: number; temp: number };

const STORE_KEY = "helmet-trend-v1";
const MAX_SAMPLES = 120;
const SAMPLE_MS = 5000;

const METRICS = [
  { key: "spo2", label: "SpO₂", unit: "%", color: "#fb7185", min: 85, max: 100 },
  { key: "heart", label: "Heart rate", unit: "BPM", color: "#2dd4bf", min: 0, max: 0 },
  { key: "gas", label: "Gas", unit: "PPM", color: "#fbbf24", min: 0, max: 0 },
  { key: "temp", label: "Temp", unit: "°C", color: "#38bdf8", min: 0, max: 0 },
] as const;

type MetricKey = (typeof METRICS)[number]["key"];

function loadSamples(): Sample[] {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (s) => s && typeof s.t === "number" && typeof s.spo2 === "number"
    ).slice(-MAX_SAMPLES);
  } catch {
    return [];
  }
}

export default function TrendChart({
  spo2,
  heart,
  gas,
  temp,
}: {
  spo2: number;
  heart: number;
  gas: number;
  temp: number;
}) {
  const [samples, setSamples] = useState<Sample[]>([]);
  const [metric, setMetric] = useState<MetricKey>("spo2");
  const latest = useRef({ spo2, heart, gas, temp });
  latest.current = { spo2, heart, gas, temp };

  // restore whatever this browser already recorded
  useEffect(() => {
    setSamples(loadSamples());
  }, []);

  // record a new sample on a fixed cadence
  useEffect(() => {
    const push = () => {
      const v = latest.current;
      if (!v.spo2 && !v.heart) return; // no live data yet
      const next = [
        ...loadSamples(),
        { t: Date.now(), spo2: v.spo2, heart: v.heart, gas: v.gas, temp: v.temp },
      ].slice(-MAX_SAMPLES);
      try {
        localStorage.setItem(STORE_KEY, JSON.stringify(next));
      } catch {
        /* storage full or blocked: chart still works for this session */
      }
      setSamples(next);
    };
    push();
    const id = setInterval(push, SAMPLE_MS);
    return () => clearInterval(id);
  }, []);

  const active = METRICS.find((m) => m.key === metric)!;

  const chart = useMemo(() => {
    const w = 640;
    const h = 190;
    const padL = 40;
    const padR = 14;
    const padT = 14;
    const padB = 22;
    const values = samples.map((s) => Number(s[metric]) || 0);
    if (values.length === 0) return null;

    let lo = active.min || Math.min(...values);
    let hi = active.max || Math.max(...values);
    if (active.min || active.max) {
      // fixed clinical scale: still widen if a reading falls outside it
      lo = Math.min(lo, Math.min(...values));
      hi = Math.max(hi, Math.max(...values));
    } else {
      const span = hi - lo;
      const pad = span === 0 ? Math.max(1, Math.abs(hi) * 0.1) : span * 0.15;
      lo -= pad;
      hi += pad;
    }
    if (hi === lo) hi = lo + 1;

    const n = values.length;
    const x = (i: number) =>
      padL + (n === 1 ? 0 : (i / (n - 1)) * (w - padL - padR));
    const y = (v: number) =>
      padT + (1 - (v - lo) / (hi - lo)) * (h - padT - padB);

    const pts = values.map((v, i) => [x(i), y(v)] as const);
    const line = pts
      .map(([px, py], i) => `${i === 0 ? "M" : "L"}${px.toFixed(1)},${py.toFixed(1)}`)
      .join(" ");
    const area = `${line} L${pts[pts.length - 1][0].toFixed(1)},${(h - padB).toFixed(
      1
    )} L${pts[0][0].toFixed(1)},${(h - padB).toFixed(1)} Z`;

    const grid = [0, 0.5, 1].map((f) => ({
      v: lo + (hi - lo) * f,
      y: y(lo + (hi - lo) * f),
    }));

    const thresholds =
      metric === "spo2"
        ? [
            { v: 94, color: "#f59e0b" },
            { v: 90, color: "#f43f5e" },
          ].map((t) => ({ ...t, y: y(t.v) }))
        : [];

    return { w, h, padL, padR, padB, lo, hi, pts, line, area, grid, values, thresholds };
  }, [samples, metric, active]);

  const current = chart ? chart.values[chart.values.length - 1] : 0;
  const spanMin = samples.length > 1 ? Math.round((samples[samples.length - 1].t - samples[0].t) / 60000) : 0;

  return (
    <div className="rounded-xl border border-slate-800 bg-slate-900/60 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-slate-400">
            <Activity className="h-3.5 w-3.5" /> Recent Readings Trend
          </p>
          <p className="mt-1 text-[11px] text-slate-500">
            Live samples recorded in this browser every {SAMPLE_MS / 1000}s
            {samples.length > 1 ? ` · ${samples.length} points · last ${spanMin || "<1"} min` : ""}
          </p>
        </div>
        <div className="flex flex-wrap gap-1">
          {METRICS.map((m) => (
            <button
              key={m.key}
              onClick={() => setMetric(m.key)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors ${
                metric === m.key
                  ? "bg-slate-800 text-slate-100"
                  : "text-slate-500 hover:text-slate-300"
              }`}
            >
              {m.label}
            </button>
          ))}
        </div>
      </div>

      {chart ? (
        <div className="relative">
          <svg viewBox={`0 0 ${chart.w} ${chart.h}`} className="h-[190px] w-full" role="img" aria-label={`${active.label} trend`}>
            <defs>
              <linearGradient id={`fill-${metric}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor={active.color} stopOpacity="0.16" />
                <stop offset="100%" stopColor={active.color} stopOpacity="0" />
              </linearGradient>
            </defs>
            {chart.grid.map((g, i) => (
              <g key={i}>
                <line
                  x1={chart.padL}
                  x2={chart.w - chart.padR}
                  y1={g.y}
                  y2={g.y}
                  stroke="#1e293b"
                  strokeWidth="1"
                />
                <text x={chart.padL - 8} y={g.y + 3.5} textAnchor="end" fontSize="9" fill="#64748b">
                  {Math.round(g.v)}
                </text>
              </g>
            ))}
            {chart.thresholds.map((t) => (
              <line
                key={t.v}
                x1={chart.padL}
                x2={chart.w - chart.padR}
                y1={t.y}
                y2={t.y}
                stroke={t.color}
                strokeWidth="1"
                strokeDasharray="4 4"
                opacity="0.5"
              />
            ))}
            <path d={chart.area} fill={`url(#fill-${metric})`} />
            <path d={chart.line} fill="none" stroke={active.color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            <circle
              cx={chart.pts[chart.pts.length - 1][0]}
              cy={chart.pts[chart.pts.length - 1][1]}
              r="3.5"
              fill={active.color}
              stroke="#020617"
              strokeWidth="1.5"
            />
          </svg>
          <div className="absolute right-2 top-0 text-right">
            <span className="text-lg font-semibold" style={{ color: active.color }}>
              {Math.round(current * 10) / 10}
            </span>
            <span className="ml-1 text-[10px] text-slate-500">{active.unit}</span>
          </div>
        </div>
      ) : (
        <p className="py-12 text-center text-xs text-slate-500">
          Collecting readings… the chart fills in as live data arrives.
        </p>
      )}
    </div>
  );
}
