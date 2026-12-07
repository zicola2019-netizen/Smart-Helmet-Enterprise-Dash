"use client";
// Sensor simulator: a bench stand-in for the helmet.
// Ten controls produce the same payload the ESP32 publishes, written to the same
// Firebase path, so the live dashboard reacts exactly as it would to the board.
// These are simulated inputs. This page is not firmware and not device data.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  evaluate,
  THRESHOLDS,
  limitLabel,
  type Band,
  type ChannelKey,
  type HelmetData,
} from "@/lib/rules";

const DB = "https://smart-helmet-enterprise-default-rtdb.firebaseio.com";
const PATH = "/helmet_data.json";
const SNAPSHOT_KEY = "helmet-sim-snapshot-v1";
// The firmware loop publishes every 3 s; the simulator uses the same cadence.
const LOOP_MS = 3000;
// Every write carries all 12 fields the firmware sends, so the dashboard never
// sees a partial payload.
const FIELD_COUNT = 12;

type SliderKey =
  | "temperature"
  | "humidity"
  | "gas"
  | "heart_rate"
  | "spo2"
  | "light"
  | "noise"
  | "distance";

const SLIDERS: {
  key: SliderKey;
  channel: ChannelKey;
  label: string;
  unit: string;
  min: number;
  max: number;
  step: number;
  start: number;
  source: string;
}[] = [
  { key: "temperature", channel: "temperature", label: "Temperature", unit: "°C", min: 15, max: 45, step: 0.1, start: 28.5, source: "DHT22 · GPIO 15" },
  { key: "humidity", channel: "humidity", label: "Humidity", unit: "%", min: 0, max: 100, step: 0.5, start: 45, source: "DHT22 · GPIO 15" },
  { key: "gas", channel: "gas", label: "Gas", unit: "ppm", min: 0, max: 1000, step: 1, start: 120, source: "GPIO 34 · ADC 0-4095 → 0-1000" },
  { key: "heart_rate", channel: "heart", label: "Heart rate", unit: "bpm", min: 40, max: 150, step: 1, start: 78, source: "GPIO 35 · ADC → 40-150" },
  { key: "spo2", channel: "spo2", label: "Blood oxygen", unit: "%", min: 90, max: 100, step: 1, start: 98, source: "GPIO 26 · ADC → 90-100" },
  { key: "light", channel: "light", label: "Light", unit: "lux", min: 0, max: 1000, step: 1, start: 420, source: "GPIO 32 · ADC → 0-1000" },
  { key: "noise", channel: "noise", label: "Noise", unit: "dB", min: 30, max: 120, step: 1, start: 62, source: "GPIO 33 · ADC → 30-120" },
  { key: "distance", channel: "distance", label: "Distance", unit: "cm", min: 2, max: 400, step: 1, start: 240, source: "HC-SR04 · TRIG 5 / ECHO 18" },
];

const DEFAULTS = SLIDERS.reduce((acc, s) => {
  acc[s.key] = s.start;
  return acc;
}, {} as Record<SliderKey, number>);

const round1 = (v: number) => Math.round(v * 10) / 10;

// Same reason string the firmware builds, in the same order and the same wording,
// so the dashboard's "device reason" line reads identically either way.
function buildReasons(d: HelmetData): string {
  if (!d.worn) return "Helmet Not Worn [DANGER]; readings paused";
  const parts: string[] = [];
  if (d.fall) parts.push("Fall [DANGER]; ");
  const add = (name: string, value: string | number, danger: boolean, warn: boolean) => {
    if (danger) parts.push(`${name} ${value} [DANGER]; `);
    else if (warn) parts.push(`${name} ${value} [WARN]; `);
  };
  add("Gas", d.gas, d.gas > 300, d.gas > 200);
  add("SpO2", d.spo2, d.spo2 > 0 && d.spo2 <= 90, d.spo2 > 0 && d.spo2 <= 94);
  add("HR", d.heart_rate, d.heart_rate > 0 && (d.heart_rate < 40 || d.heart_rate > 140), d.heart_rate > 0 && (d.heart_rate < 50 || d.heart_rate > 120));
  add("Temp", d.temperature.toFixed(1), d.temperature > 40, d.temperature > 35);
  add("Dist", Math.round(d.distance), d.distance > 0 && d.distance < 100, d.distance > 0 && d.distance < 150);
  add("Noise", d.noise, d.noise > 95, d.noise > 85);
  add("Light", d.light, d.light > 0 && d.light < 20, d.light > 0 && d.light < 50);
  add("Hum", d.humidity.toFixed(1), d.humidity > 0 && (d.humidity < 15 || d.humidity > 85), d.humidity > 0 && (d.humidity < 25 || d.humidity > 70));
  return parts.length ? parts.join("") : "All parameters within limits";
}

const bandText = (b: Band) => (b === "danger" ? "text-rose-400" : b === "warning" ? "text-amber-400" : "text-emerald-400");
const bandChip = (b: Band) =>
  b === "danger"
    ? "border-rose-900/70 bg-rose-950/50 text-rose-300"
    : b === "warning"
    ? "border-amber-900/70 bg-amber-950/50 text-amber-300"
    : "border-emerald-900/70 bg-emerald-950/50 text-emerald-300";
const bandLabel = (b: Band) => (b === "danger" ? "DANGER" : b === "warning" ? "WARNING" : "OK");

export default function Simulator() {
  const [vals, setVals] = useState<Record<SliderKey, number>>(DEFAULTS);
  const [fall, setFall] = useState(false);
  const [worn, setWorn] = useState(true);
  const [streaming, setStreaming] = useState(false);
  const [writes, setWrites] = useState(0);
  const [snapshot, setSnapshot] = useState<string | null>(null);
  const [status, setStatus] = useState<{ kind: "idle" | "busy" | "ok" | "error"; text: string }>({
    kind: "idle",
    text: "Nothing written yet",
  });

  const data: HelmetData = useMemo(
    () => ({
      temperature: vals.temperature,
      humidity: vals.humidity,
      gas: vals.gas,
      heart_rate: vals.heart_rate,
      spo2: vals.spo2,
      light: vals.light,
      noise: vals.noise,
      distance: vals.distance,
      fall,
      worn,
    }),
    [vals, fall, worn]
  );

  const ev = useMemo(() => evaluate(data), [data]);
  const reasons = useMemo(() => buildReasons(data), [data]);
  const danger = reasons !== "All parameters within limits";

  // Field order matches the firmware's snprintf, so the payload reads the same in
  // the Firebase console.
  const payload = useMemo(
    () => ({
      temperature: round1(vals.temperature),
      humidity: round1(vals.humidity),
      gas: Math.round(vals.gas),
      heart_rate: Math.round(vals.heart_rate),
      spo2: Math.round(vals.spo2),
      light: Math.round(vals.light),
      noise: Math.round(vals.noise),
      distance: round1(vals.distance),
      fall,
      worn,
      danger,
      reasons,
    }),
    [vals, fall, worn, danger, reasons]
  );

  const payloadRef = useRef(payload);
  payloadRef.current = payload;
  const snapshotRef = useRef<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem(SNAPSHOT_KEY);
      if (saved) {
        snapshotRef.current = saved;
        setSnapshot(saved);
      }
    } catch {
      /* storage blocked: restore will still work for this session */
    }
  }, []);

  const publish = useCallback(async (takeSnapshot = false) => {
    setStatus({ kind: "busy", text: "writing…" });
    try {
      if (takeSnapshot && !snapshotRef.current) {
        const current = await fetch(`${DB}${PATH}`);
        if (current.ok) {
          const text = await current.text();
          if (text && text !== "null") {
            snapshotRef.current = text;
            setSnapshot(text);
            try {
              localStorage.setItem(SNAPSHOT_KEY, text);
            } catch {
              /* ignore */
            }
          }
        }
      }
      const body = JSON.stringify(payloadRef.current);
      const res = await fetch(`${DB}${PATH}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setWrites((n) => n + 1);
      setStatus({
        kind: "ok",
        text: `Published ${new Date().toLocaleTimeString()} · ${Object.keys(payloadRef.current).length}/${FIELD_COUNT} fields`,
      });
    } catch (e) {
      setStatus({ kind: "error", text: `Write failed: ${(e as Error).message}` });
      setStreaming(false);
    }
  }, []);

  useEffect(() => {
    if (!streaming) return;
    void publish(true);
    const id = setInterval(() => {
      void publish();
    }, LOOP_MS);
    return () => clearInterval(id);
  }, [streaming, publish]);

  const restore = useCallback(async () => {
    const snap = snapshotRef.current;
    if (!snap) {
      setStatus({ kind: "error", text: "No saved device payload yet: publish once first, the previous payload is captured before the first write" });
      return;
    }
    setStreaming(false);
    setStatus({ kind: "busy", text: "restoring…" });
    try {
      const res = await fetch(`${DB}${PATH}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: snap,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setStatus({ kind: "ok", text: `Previous payload restored ${new Date().toLocaleTimeString()}` });
    } catch (e) {
      setStatus({ kind: "error", text: `Restore failed: ${(e as Error).message}` });
    }
  }, []);

  const byKey = useMemo(() => {
    const map: Partial<Record<ChannelKey, (typeof ev.results)[number]>> = {};
    for (const r of ev.results) map[r.channel.key] = r;
    return map;
  }, [ev]);

  const card = "rounded-xl border border-slate-800 bg-slate-900/70 p-3.5";

  return (
    <div
      className="relative min-h-screen bg-[#060b14] px-4 py-6 font-sans text-slate-200 md:px-6 md:py-8"
      style={{
        backgroundImage:
          "linear-gradient(rgba(148,163,184,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.045) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    >
      <header className="relative mx-auto mb-4 max-w-6xl border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Smart Helmet · Test bench</p>
            <h1 className="text-xl font-semibold tracking-tight text-slate-100 md:text-2xl">Sensor Simulator</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span className="rounded-md border border-sky-700 bg-sky-950/60 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-sky-200">
              Simulated inputs · not firmware
            </span>
            <span className="inline-flex items-center gap-2 rounded-full border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-400">
              <span className={`h-1.5 w-1.5 rounded-full ${streaming ? "animate-pulse bg-sky-400" : "bg-slate-600"}`} />
              {streaming ? "Streaming to Firebase" : "Idle"}
            </span>
            <a href="/" className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100">
              Open live dashboard
            </a>
          </div>
        </div>
      </header>

      <div className="relative mx-auto mb-4 max-w-6xl rounded-xl border border-amber-900/70 bg-amber-950/30 px-4 py-3">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-amber-300">Simulated readings</p>
        <p className="mt-1 text-sm text-amber-100/80">
          These ten controls replace the helmet for a demonstration. They are not sensor measurements, and this page is not
          firmware. Every value is written as a full 12-field payload to the same Firebase path the live dashboard reads, so
          while it streams the dashboard shows these numbers, not the board. The ESP32 publishes to the same path every 3 s,
          so if the helmet is powered the last writer wins.
        </p>
      </div>

      <div className="mx-auto grid max-w-6xl gap-4 lg:grid-cols-[1.35fr_1fr]">
        <section className="grid gap-3">
          <div className={card}>
            <div className="mb-3 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Channel inputs · 8 analog + 2 states</p>
              <button
                onClick={() => {
                  setVals(DEFAULTS);
                  setFall(false);
                  setWorn(true);
                }}
                className="rounded-md border border-slate-800 px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:border-slate-600 hover:text-slate-200"
              >
                Reset to baseline
              </button>
            </div>

            <div className="divide-y divide-slate-800/70">
              {SLIDERS.map((s) => {
                const r = byKey[s.channel];
                const band: Band = r?.band ?? "ok";
                const shown = s.step < 1 ? vals[s.key].toFixed(1) : String(Math.round(vals[s.key]));
                const t = THRESHOLDS[s.channel];
                return (
                  <div key={s.key} className="py-2.5">
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                        {s.label} <span className="ml-1 normal-case tracking-normal text-slate-600">{s.source}</span>
                      </p>
                      <p className="flex items-center gap-2">
                        <span className={`font-mono text-lg font-semibold tabular-nums ${r?.paused ? "text-slate-500" : bandText(band)}`}>
                          {shown}
                          <span className="ml-1 text-[10px] font-normal text-slate-500">{s.unit}</span>
                        </span>
                        <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${r?.paused ? "border-slate-700 text-slate-500" : bandChip(band)}`}>
                          {r?.paused ? "paused" : bandLabel(band)}
                        </span>
                      </p>
                    </div>
                    <input
                      type="range"
                      min={s.min}
                      max={s.max}
                      step={s.step}
                      value={vals[s.key]}
                      onChange={(e) => setVals((v) => ({ ...v, [s.key]: Number(e.target.value) }))}
                      className="mt-2 h-1.5 w-full cursor-pointer appearance-none rounded-full bg-slate-800 accent-teal-500"
                    />
                    <p className="mt-1 font-mono text-[10px] uppercase tracking-wider text-slate-600">
                      {s.min}-{s.max} {s.unit} · warning {t.warning} · danger {t.danger}
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-3 grid gap-3 border-t border-slate-800 pt-3 sm:grid-cols-2">
              <button
                onClick={() => setFall((f) => !f)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  fall ? "border-rose-800 bg-rose-950/50" : "border-slate-800 bg-slate-950/40 hover:border-slate-700"
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Fall detected</span>
                <span className={`font-mono text-sm font-bold ${fall ? "text-rose-300" : "text-slate-500"}`}>{fall ? "DETECTED" : "SECURE"}</span>
              </button>
              <button
                onClick={() => setWorn((w) => !w)}
                className={`flex items-center justify-between rounded-lg border px-3 py-2.5 text-left transition-colors ${
                  worn ? "border-emerald-800 bg-emerald-950/40" : "border-rose-800 bg-rose-950/50"
                }`}
              >
                <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Helmet worn</span>
                <span className={`font-mono text-sm font-bold ${worn ? "text-emerald-300" : "text-rose-300"}`}>{worn ? "WORN" : "OFF"}</span>
              </button>
            </div>
            {!worn && (
              <p className="mt-2 text-[11px] text-slate-500">
                With the helmet off, the dashboard pauses the nine on-board channels and scores only the worn switch, exactly as
                it does for the real board.
              </p>
            )}
          </div>
        </section>

        <aside className="grid content-start gap-3">
          <div className={card}>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Publish to dashboard</p>
            <div className="flex flex-wrap gap-2">
              <button
                onClick={() => setStreaming((s) => !s)}
                className={`flex-1 rounded-lg px-4 py-2.5 text-sm font-semibold text-white transition-colors ${
                  streaming ? "bg-rose-600 hover:bg-rose-500" : "bg-teal-600 hover:bg-teal-500"
                }`}
              >
                {streaming ? "Stop streaming" : `Start streaming · every ${LOOP_MS / 1000} s`}
              </button>
              <button
                onClick={() => void publish(true)}
                className="rounded-lg border border-slate-700 bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-300 hover:border-slate-600 hover:text-slate-100"
              >
                Publish once
              </button>
            </div>
            <button
              onClick={() => void restore()}
              disabled={!snapshot}
              className="mt-2 w-full rounded-lg border border-slate-800 bg-slate-950/40 px-4 py-2 text-xs font-medium text-slate-400 hover:border-slate-700 hover:text-slate-200 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Restore the payload that was there before
            </button>
            <p
              className={`mt-2 font-mono text-[10px] uppercase tracking-wider ${
                status.kind === "error" ? "text-rose-400" : status.kind === "ok" ? "text-emerald-400" : "text-slate-500"
              }`}
            >
              {status.text} · {writes} write{writes === 1 ? "" : "s"} this session
            </p>
            <p className="mt-1 text-[11px] text-slate-500">
              Every write is a single full payload of all {FIELD_COUNT} fields (10 channels, the danger flag and the reason line),
              never a partial update, so the dashboard can never render a half-filled cycle. The previous payload is saved before
              the first write so it can be put back.
            </p>
          </div>

          <div className={card}>
            <div className="mb-2 flex items-center justify-between">
              <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Dashboard will show</p>
              <span className={`rounded border px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider ${bandChip(ev.level)}`}>
                {bandLabel(ev.level)}
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="rounded-lg border border-slate-800 bg-slate-950/40 py-2">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">Score</p>
                <p className={`font-mono text-2xl font-semibold tabular-nums ${bandText(ev.level)}`}>{ev.score}</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/40 py-2">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">Channels</p>
                <p className="font-mono text-2xl font-semibold tabular-nums text-slate-200">10/10</p>
              </div>
              <div className="rounded-lg border border-slate-800 bg-slate-950/40 py-2">
                <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">Out of limits</p>
                <p className={`font-mono text-2xl font-semibold tabular-nums ${ev.active.length ? "text-rose-400" : "text-emerald-400"}`}>
                  {ev.active.length}
                </p>
              </div>
            </div>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">{limitLabel(ev)}</p>
            <p className="mt-2 text-sm leading-snug text-slate-300">{ev.isPaused ? "Helmet is not being worn - readings paused" : reasons}</p>
          </div>

          <div className={card}>
            <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">Payload · PUT {PATH}</p>
            <pre className="max-h-72 overflow-auto rounded-lg border border-slate-800 bg-slate-950/60 p-3 font-mono text-[11px] leading-relaxed text-slate-300">
{JSON.stringify(payload, null, 2)}
            </pre>
            <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-slate-600">
              {Object.keys(payload).length}/{FIELD_COUNT} fields · danger {String(payload.danger)}
            </p>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-3.5">
            <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">How this compares to the board</p>
            <p className="mt-1 text-[11px] leading-relaxed text-slate-500">
              Same field names, same units, same bands as the firmware and the dashboard rule engine. The slider ranges are the
              ranges the firmware maps each pin to, so no value here is one the board could not produce. What differs is the
              source: a slider instead of a sensor, which is why this page is labelled as a simulator on every screen.
            </p>
          </div>
        </aside>
      </div>
    </div>
  );
}
