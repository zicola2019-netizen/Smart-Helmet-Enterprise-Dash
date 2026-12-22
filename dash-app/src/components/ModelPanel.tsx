"use client";
// The trained model, live. Sends the channels the helmet and vest publish, in the firmware's
// own key order, to /api/predict and shows the model's own three class probabilities, its
// accuracy on the held-out test split and how long inference took. Nothing here is a
// placeholder: the numbers come back from the exported artifact on every reading.
import { useEffect, useRef, useState } from "react";
import type { ChannelKey, HelmetData, PresentMap } from "@/lib/rules";
import card from "@/lib/model/model-card.json";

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
    red_recall: number;
    trained_on: string;
    dataset_note?: string;
    rows?: number;
    best_classical?: { name: string; test_accuracy: number; red_recall: number };
  };
};

type State =
  | { kind: "waiting"; missing: string[] }
  | { kind: "loading" }
  | { kind: "ok"; data: PredictResponse; roundTripMs: number }
  | { kind: "error"; message: string };

type Excluded = { key: string; part: string; component: string; reason: string };
const EXCLUDED = card.excluded as Excluded[];
// Channel metadata comes from the model card, not the weights: the browser never downloads
// model.json. The route does the scoring.
const CHANNELS = card.channels as { key: string; index: number; unit: string; part: string; component: string }[];

const CLASSES = [
  { key: "green" as const, label: "Green", labelAr: "آمن", bar: "bg-emerald-500", text: "text-emerald-400", border: "border-emerald-900/70 bg-emerald-950/40" },
  { key: "yellow" as const, label: "Yellow", labelAr: "تحذير", bar: "bg-amber-400", text: "text-amber-400", border: "border-amber-900/70 bg-amber-950/40" },
  { key: "red" as const, label: "Red", labelAr: "خطر", bar: "bg-rose-500", text: "text-rose-400", border: "border-rose-900/70 bg-rose-950/40" },
];

// One row per model input, read straight off the live payload by its firmware key.
// `worn` arrives as a boolean and the model takes it as 0/1, which is the only conversion.
function readValue(data: HelmetData, key: string): number | null {
  const raw = (data as Record<string, unknown>)[key];
  if (raw === undefined || raw === null) return null;
  if (typeof raw === "boolean") return raw ? 1 : 0;
  const n = Number(raw);
  return Number.isFinite(n) ? n : null;
}

// The model reads firmware keys; the presence map is keyed by the dashboard's channel names.
const MODEL_KEY_TO_CHANNEL: Record<string, ChannelKey> = { heart_rate: "heart" };

export default function ModelPanel({
  data,
  isDemo,
  present,
}: {
  data: HelmetData;
  isDemo: boolean;
  present?: PresentMap;
}) {
  const [state, setState] = useState<State>({ kind: "loading" });
  const abortRef = useRef<AbortController | null>(null);

  // A key the device did not publish has no reading: it is null here, never a zero.
  const values = CHANNELS.map((c) => {
    const channel = MODEL_KEY_TO_CHANNEL[c.key] ?? (c.key as ChannelKey);
    if (present && present[channel] === false) return null;
    return readValue(data, c.key);
  });
  const missing = CHANNELS.filter((_, i) => values[i] === null).map((c) => c.key);
  const signature = values.join("|");

  // Re-score when the readings change. Debounced so a fast serial stream does not fire a
  // request per cycle.
  useEffect(() => {
    if (missing.length > 0) {
      setState({ kind: "waiting", missing });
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

  const label = "text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500";
  const result = state.kind === "ok" ? state.data : null;
  const winner = result ? CLASSES.find((c) => c.key === result.label) : null;
  const parts = Array.from(new Set(CHANNELS.map((c) => c.part)));

  return (
    <section className="relative mx-auto mb-6 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-teal-900/70 bg-teal-950/40 font-mono text-[11px] font-bold text-teal-300">
            ML
          </span>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">Model · alert level</h2>
            <p className="text-[11px] text-slate-500">
              Trained classifier reading the helmet and vest channels · separate from the rule engine
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
          <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">{card.name}</span>
          <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
            acc <b className="text-slate-100">{(card.test_accuracy * 100).toFixed(2)}%</b>
          </span>
          <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">
            red recall <b className="text-rose-300">{(card.red_recall * 100).toFixed(2)}%</b>
          </span>
          {result && (
            <>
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

      <div className="mb-3 rounded-lg border border-amber-900/60 bg-amber-950/30 px-3 py-2">
        <p className="text-[11px] font-semibold uppercase tracking-wider text-amber-300">
          Not scored on this board yet
        </p>
        <p className="mt-1 text-[11px] leading-snug text-amber-100/80">
          This model was trained on eleven channels, including distance, light and noise, which this
          board does not have. The board provides eight. Until it is retrained on the eight-channel
          data there is no verdict here, and none is invented - the panel stays visible because the
          work is real even though its inputs are not on this hardware.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_1fr]">
        <div>
          <p className={`${label} mb-2`}>Inputs · {CHANNELS.length} channels, firmware keys, trained order</p>
          <div className="overflow-hidden rounded-lg border border-slate-800">
            <div className="flex items-center gap-2 border-b border-slate-800 bg-slate-950/50 px-3 py-1 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-600">
              <span className="w-4">#</span>
              <span className="flex-1">channel</span>
              <span className="w-10 text-right">unit</span>
              <span className="w-28">component</span>
              <span className="w-16 text-right">reading</span>
            </div>
            {parts.map((part) => (
              <div key={part}>
                <p className="border-b border-slate-800/60 bg-slate-950/40 px-3 py-[3px] font-mono text-[9px] uppercase tracking-[0.18em] text-teal-500/80">
                  {part}
                </p>
                {CHANNELS.filter((c) => c.part === part).map((c) => {
                  const v = values[c.index];
                  return (
                    <div
                      key={c.key}
                      className="flex items-center gap-2 border-b border-slate-800/50 px-3 py-[5px] last:border-0"
                    >
                      <span className="w-4 font-mono text-[10px] text-slate-600">{c.index}</span>
                      <span className="flex-1 font-mono text-[11px] text-slate-300">{c.key}</span>
                      <span className="w-10 text-right font-mono text-[10px] text-slate-600">{c.unit}</span>
                      <span className="w-28 truncate text-[10px] text-slate-500" title={c.component}>
                        {c.component}
                      </span>
                      <span
                        className={`w-16 text-right font-mono text-[11px] font-semibold tabular-nums ${v === null ? "text-slate-500" : "text-slate-100"}`}
                      >
                        {v === null ? "NO DATA" : v}
                      </span>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="mt-2 text-[10px] leading-snug text-slate-600">
            Also in the payload but not model inputs:{" "}
            {EXCLUDED.map((e) => `${e.key} (${e.reason})`).join(" · ")}
          </p>
          {card.dataset_note && (
            <p className="mt-1 text-[11px] leading-snug text-amber-500/90">{card.dataset_note}</p>
          )}
        </div>

        <div>
          <p className={`${label} mb-2`}>Model output · class probabilities</p>
          {state.kind === "waiting" && (
            <div className="rounded-lg border border-amber-900/60 bg-amber-950/30 p-3 text-[12px] leading-snug text-amber-200/90">
              <p className="mb-1 font-semibold uppercase tracking-wider text-amber-300">No verdict</p>
              {state.missing.length} of {CHANNELS.length} trained inputs have no reading on this board
              ({state.missing.join(", ")}). The model scores only when every channel it was trained on is
              present, so there is no verdict here and no value is invented.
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
                Model verdict <b className={winner?.text}>{winner?.label}</b>
                {isDemo ? " · demo readings" : " · live readings"}
                {result.model.rows ? ` · ${result.model.rows.toLocaleString()} rows, ${result.model.trained_on}` : ""}
              </p>
              {card.best_classical && (
                <p className="text-[10px] leading-snug text-slate-600">
                  Best classical model in the comparison: {card.best_classical.name}{" "}
                  {(card.best_classical.test_accuracy * 100).toFixed(2)}% accuracy,{" "}
                  {(card.best_classical.red_recall * 100).toFixed(2)}% red recall.
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
