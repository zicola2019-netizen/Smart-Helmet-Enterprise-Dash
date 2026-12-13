"use client";
// The trained model, live. Sends the seven raw readings the helmet publishes to
// /api/predict and shows the model's own three class probabilities, its accuracy on
// the held-out test split and how long inference took. Nothing here is a placeholder:
// the numbers come back from the exported artifact on every reading.
import { useEffect, useRef, useState } from "react";
import type { HelmetData } from "@/lib/rules";

type Probabilities = { green: number; yellow: number; red: number };

type PredictResponse = {
  label: "green" | "yellow" | "red";
  index: number;
  probabilities: Probabilities;
  probability_array: number[];
  latency_ms: number;
  warnings: string[];
  model: {
    name: string;
    test_accuracy: number;
    red_recall?: number;
    trained_on: string;
    dataset_note?: string;
    rows?: number;
    classes?: string[];
  };
};

type State =
  | { kind: "idle" }
  | { kind: "waiting" }
  | { kind: "loading" }
  | { kind: "ok"; data: PredictResponse; roundTripMs: number }
  | { kind: "error"; message: string };

const CLASSES = [
  { key: "green" as const, label: "Green", labelAr: "آمن", bar: "bg-emerald-500", text: "text-emerald-400", border: "border-emerald-900/70 bg-emerald-950/40" },
  { key: "yellow" as const, label: "Yellow", labelAr: "تحذير", bar: "bg-amber-400", text: "text-amber-400", border: "border-amber-900/70 bg-amber-950/40" },
  { key: "red" as const, label: "Red", labelAr: "خطر", bar: "bg-rose-500", text: "text-rose-400", border: "border-rose-900/70 bg-rose-950/40" },
];

// The seven inputs the model was trained on, in the trained order. The first five come
// straight from the helmet payload; acc_mag and gyro_mag are the MPU6050 magnitudes,
// which only appear once the firmware publishes them.
const INPUTS = [
  { key: "HR", label: "HR", unit: "bpm", field: "heart_rate" as keyof HelmetData },
  { key: "SpO2", label: "SpO2", unit: "%", field: "spo2" as keyof HelmetData },
  { key: "env_temp", label: "env_temp", unit: "°C", field: "temperature" as keyof HelmetData },
  { key: "humidity", label: "humidity", unit: "%", field: "humidity" as keyof HelmetData },
  { key: "MQ135", label: "MQ135", unit: "ppm", field: "gas" as keyof HelmetData },
  { key: "acc_mag", label: "acc_mag", unit: "g", field: "acc_mag" as keyof HelmetData },
  { key: "gyro_mag", label: "gyro_mag", unit: "°/s", field: "gyro_mag" as keyof HelmetData },
];

export default function ModelPanel({ data, isDemo }: { data: HelmetData; isDemo: boolean }) {
  const [state, setState] = useState<State>({ kind: "idle" });
  const abortRef = useRef<AbortController | null>(null);

  const values = INPUTS.map((input) => {
    const raw = data[input.field];
    const n = typeof raw === "number" ? raw : Number(raw);
    return Number.isFinite(n) && raw !== undefined && raw !== null ? n : null;
  });
  const missing = INPUTS.filter((_, i) => values[i] === null).map((i) => i.key);

  // Re-score when the readings change. Debounced so a fast serial stream does not
  // fire a request per cycle.
  const signature = values.join("|");
  useEffect(() => {
    if (missing.length > 0) {
      setState({ kind: "waiting" });
      return;
    }
    const timer = setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      setState((prev) => (prev.kind === "ok" ? prev : { kind: "loading" }));
      const started = performance.now();
      fetch("/api/predict", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ features: values }),
        signal: controller.signal,
      })
        .then(async (res) => {
          const body = await res.json();
          if (!res.ok) throw new Error(body?.error || `request failed (${res.status})`);
          return body as PredictResponse;
        })
        .then((body) => setState({ kind: "ok", data: body, roundTripMs: performance.now() - started }))
        .catch((err: unknown) => {
          if (err instanceof DOMException && err.name === "AbortError") return;
          setState({ kind: "error", message: err instanceof Error ? err.message : "request failed" });
        });
    }, 500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, missing.length]);

  const card = "rounded-xl border border-slate-800 bg-slate-900/70";
  const label = "text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500";
  const result = state.kind === "ok" ? state.data : null;
  const winner = result ? CLASSES.find((c) => c.key === result.label) : null;

  return (
    <section className={`relative mx-auto mb-6 max-w-6xl ${card} p-4`}>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-teal-900/70 bg-teal-950/40 font-mono text-[11px] font-bold text-teal-300">
            ML
          </span>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">Model · alert level</h2>
            <p className="text-[11px] text-slate-500">
              Trained classifier scoring the same seven readings · separate from the rule engine
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
          {result && (
            <>
              <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
                {result.model.name}
              </span>
              <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
                acc <b className="text-slate-100">{(result.model.test_accuracy * 100).toFixed(2)}%</b>
              </span>
              {typeof result.model.red_recall === "number" && (
                <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
                  red recall <b className="text-rose-300">{(result.model.red_recall * 100).toFixed(2)}%</b>
                </span>
              )}
              <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
                inference <b className="text-slate-100">{result.latency_ms.toFixed(2)} ms</b>
              </span>
              <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-500">
                round trip {state.kind === "ok" ? state.roundTripMs.toFixed(0) : "-"} ms
              </span>
            </>
          )}
          <a
            href="/api/predict"
            target="_blank"
            rel="noreferrer"
            className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 normal-case tracking-normal text-slate-400 hover:text-slate-100"
          >
            /api/predict
          </a>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <p className={`${label} mb-2`}>Inputs · trained order and units</p>
          <div className="overflow-hidden rounded-lg border border-slate-800">
            {INPUTS.map((input, i) => {
              const v = values[i];
              return (
                <div
                  key={input.key}
                  className="flex items-center justify-between border-b border-slate-800/60 px-3 py-[6px] last:border-0"
                >
                  <span className="flex items-center gap-2">
                    <span className="font-mono text-[10px] text-slate-600">{i}</span>
                    <span className="font-mono text-[11px] uppercase tracking-wider text-slate-400">{input.label}</span>
                    <span className="font-mono text-[10px] text-slate-600">{input.unit}</span>
                  </span>
                  <span className={`font-mono text-[11px] font-semibold tabular-nums ${v === null ? "text-slate-600" : "text-slate-100"}`}>
                    {v === null ? "not published" : v}
                  </span>
                </div>
              );
            })}
          </div>
          {result?.model.dataset_note && (
            <p className="mt-2 text-[11px] leading-snug text-amber-500/90">{result.model.dataset_note}</p>
          )}
        </div>

        <div>
          <p className={`${label} mb-2`}>Model output · class probabilities</p>
          {state.kind === "waiting" && (
            <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-3 text-[12px] leading-snug text-amber-200/90">
              Waiting on {missing.join(" and ")}. The firmware publishes the other five readings, but not the two MPU6050
              magnitudes yet, so the model has nothing to score. No value is invented here.
            </div>
          )}
          {state.kind === "loading" && (
            <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3 font-mono text-[11px] text-slate-500">
              scoring…
            </div>
          )}
          {state.kind === "error" && (
            <div className="rounded-lg border border-rose-900/60 bg-rose-950/30 p-3 text-[12px] leading-snug text-rose-200/90">
              The model endpoint did not answer: {state.message}
            </div>
          )}
          {result && (
            <div className="space-y-2">
              {CLASSES.map((cls) => {
                const p = result.probabilities[cls.key] ?? 0;
                const isWinner = result.label === cls.key;
                return (
                  <div
                    key={cls.key}
                    className={`rounded-lg border px-3 py-2 ${isWinner ? cls.border : "border-slate-800 bg-slate-950/40"}`}
                  >
                    <div className="mb-1 flex items-center justify-between">
                      <span className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                        <span className={`h-1.5 w-1.5 rounded-full ${cls.bar}`} />
                        {cls.label}
                        <span className="font-normal normal-case tracking-normal text-slate-500">{cls.labelAr}</span>
                        {isWinner && (
                          <span className="rounded border border-slate-700 px-1 py-0.5 text-[9px] uppercase tracking-wider text-slate-400">
                            model pick
                          </span>
                        )}
                      </span>
                      <span className={`font-mono text-sm font-semibold tabular-nums ${isWinner ? cls.text : "text-slate-400"}`}>
                        {(p * 100).toFixed(2)}%
                      </span>
                    </div>
                    <div className="h-1.5 overflow-hidden rounded-full bg-slate-800">
                      <div className={`h-full rounded-full ${cls.bar}`} style={{ width: `${Math.max(p * 100, 0.4)}%` }} />
                    </div>
                  </div>
                );
              })}
              {result.warnings.length > 0 && (
                <ul className="space-y-1 rounded-lg border border-amber-900/60 bg-amber-950/30 p-2">
                  {result.warnings.map((w) => (
                    <li key={w} className="text-[11px] leading-snug text-amber-200/90">
                      {w}
                    </li>
                  ))}
                </ul>
              )}
              <p className="pt-1 text-[11px] leading-snug text-slate-500">
                Model verdict{" "}
                <b className={winner?.text}>{winner?.label}</b>
                {isDemo ? " · demo readings" : " · live readings"}
                {result.model.rows ? ` · trained on ${result.model.rows.toLocaleString()} rows, ${result.model.trained_on}` : ""}
              </p>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
