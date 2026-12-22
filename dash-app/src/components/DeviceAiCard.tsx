"use client";
// The helmet's own verdict. The ESP32 runs the TFLite INT8 model on the board and publishes
// its answer next to the sensor readings (ai_class, ai_green/ai_red/ai_yellow, ai_inference_us,
// device_id, uptime_ms). Nothing here is computed in the browser: the class, the three
// probabilities and the inference time are the board's numbers, which is the whole point of
// the on-device vs server-side comparison. When the payload has no ai_ keys (the Wokwi demo,
// or any firmware older than the device-AI build) the card says so instead of inventing one.
import { useEffect, useState } from "react";
import type { Band, HelmetData } from "@/lib/rules";

type DeviceClass = "GREEN" | "YELLOW" | "RED" | "WAITING";

type DeviceAi = {
  cls: DeviceClass | null;
  green: number | null;
  yellow: number | null;
  red: number | null;
  inferenceUs: number | null;
  deviceId: string | null;
  uptimeMs: number | null;
};

const EMPTY_AI: DeviceAi = {
  cls: null,
  green: null,
  yellow: null,
  red: null,
  inferenceUs: null,
  deviceId: null,
  uptimeMs: null,
};

const CLASS_META: Record<DeviceClass, { band: Band | null; label: string; labelAr: string; text: string; dot: string; border: string }> = {
  GREEN: { band: "ok", label: "Green", labelAr: "آمن", text: "text-emerald-400", dot: "bg-emerald-500", border: "border-emerald-900/70 bg-emerald-950/40" },
  YELLOW: { band: "warning", label: "Yellow", labelAr: "تحذير", text: "text-amber-400", dot: "bg-amber-400", border: "border-amber-900/70 bg-amber-950/40" },
  RED: { band: "danger", label: "Red", labelAr: "خطر", text: "text-rose-400", dot: "bg-rose-500", border: "border-rose-900/70 bg-rose-950/40" },
  WAITING: { band: null, label: "Waiting", labelAr: "استعداد", text: "text-slate-400", dot: "bg-slate-500", border: "border-slate-800 bg-slate-950/40" },
};

const PROB_ROWS = [
  { key: "green" as const, label: "Green", labelAr: "آمن", bar: "bg-emerald-500", text: "text-emerald-400" },
  { key: "yellow" as const, label: "Yellow", labelAr: "تحذير", bar: "bg-amber-400", text: "text-amber-400" },
  { key: "red" as const, label: "Red", labelAr: "خطر", bar: "bg-rose-500", text: "text-rose-400" },
];

const num = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);

function readDeviceAi(data: HelmetData): DeviceAi {
  const raw = data as unknown as Record<string, unknown>;
  const cls = str(raw.ai_class)?.toUpperCase() ?? null;
  const known = cls === "GREEN" || cls === "YELLOW" || cls === "RED" || cls === "WAITING" ? (cls as DeviceClass) : null;

  let green = num(raw.ai_green);
  let yellow = num(raw.ai_yellow);
  let red = num(raw.ai_red);
  // The firmware sends percentages. Accept the 0-1 form too, so a payload from a build that
  // publishes fractions still lands on the same bar instead of reading as 0.9 %.
  const all = [green, yellow, red];
  if (all.every((v) => v !== null) && (green! + yellow! + red!) <= 1.5) {
    green = green! * 100;
    yellow = yellow! * 100;
    red = red! * 100;
  }

  return {
    cls: known,
    green,
    yellow,
    red,
    inferenceUs: num(raw.ai_inference_us),
    deviceId: str(raw.device_id),
    uptimeMs: num(raw.uptime_ms),
  };
}

// ?ai_preview=red|yellow|green drives the card with a fixed sample so the populated state can
// be checked on the deployed site without a board. It never writes to Firebase, it is opt-in
// per URL, and it is labelled PREVIEW on screen so it can never be mistaken for a live reading.
const PREVIEWS: Record<string, DeviceAi> = {
  green: { cls: "GREEN", green: 96.4, yellow: 2.6, red: 1.0, inferenceUs: 11840, deviceId: "esp32-helmet-01", uptimeMs: 184000 },
  yellow: { cls: "YELLOW", green: 12.5, yellow: 81.2, red: 6.3, inferenceUs: 12060, deviceId: "esp32-helmet-01", uptimeMs: 184000 },
  red: { cls: "RED", green: 2.4, yellow: 2.6, red: 95.0, inferenceUs: 12480, deviceId: "esp32-helmet-01", uptimeMs: 184000 },
};

function usePreview(): { ai: DeviceAi; active: boolean } {
  const [preview, setPreview] = useState<{ ai: DeviceAi; active: boolean }>({ ai: EMPTY_AI, active: false });
  useEffect(() => {
    const key = new URLSearchParams(window.location.search).get("ai_preview");
    if (key && PREVIEWS[key]) setPreview({ ai: PREVIEWS[key], active: true });
  }, []);
  return preview;
}

function ageText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 5) return "just now";
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return `${m}m ${String(s % 60).padStart(2, "0")}s ago`;
}

export default function DeviceAiCard({
  data,
  updated,
  level,
  score,
  isDemo,
  partial,
  reporting,
}: {
  data: HelmetData;
  updated: Date | null;
  level: Band;
  score: number;
  isDemo: boolean;
  // some of the ten channels carry no reading, so the rule engine has no full verdict
  partial: boolean;
  reporting: number;
}) {
  const live = readDeviceAi(data);
  const preview = usePreview();
  const ai = preview.active ? preview.ai : live;
  // Read the clock only after mount: the prerender must not bake a timestamp into the HTML.
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  const label = "text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500";
  const hasVerdict = ai.cls !== null;
  // Demo scenarios replace the readings with simulated ones, so the board's verdict does not
  // belong beside them; the preview sample is the only thing allowed to override that.
  const showEmpty = !hasVerdict || (isDemo && !preview.active);
  const meta = hasVerdict ? CLASS_META[ai.cls as DeviceClass] : null;
  const confident = hasVerdict && ai.cls !== "WAITING" ? ai[ai.cls!.toLowerCase() as "green" | "yellow" | "red"] : null;
  const ageMs = updated && now !== null ? now - updated.getTime() : null;
  const stale = ageMs !== null && ageMs > 15000 && !preview.active && !isDemo;

  const ruleChip =
    level === "danger"
      ? "border-rose-900/70 bg-rose-950/50 text-rose-300"
      : level === "warning"
      ? "border-amber-900/70 bg-amber-950/50 text-amber-300"
      : "border-emerald-900/70 bg-emerald-950/50 text-emerald-300";

  const agrees =
    hasVerdict && ai.cls !== "WAITING" ? meta!.band === level : null;

  return (
    <section className="relative mx-auto mb-6 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-slate-800 pb-3">
        <div className="flex items-center gap-2">
          <span className="flex h-7 w-7 items-center justify-center rounded-md border border-teal-900/70 bg-teal-950/40 font-mono text-[11px] font-bold text-teal-300">
            AI
          </span>
          <div>
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-200">
              On-device AI · helmet board
            </h2>
            <p className="text-[11px] text-slate-500">
              The INT8 model running on the ESP32 itself, not on this server · its own verdict, published with every reading
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[10px] uppercase tracking-wider">
          {preview.active && (
            <span className="rounded border border-amber-700 bg-amber-900/50 px-2 py-1 font-bold text-amber-100">
              Preview · not device data
            </span>
          )}
          {ai.deviceId && (
            <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-400">{ai.deviceId}</span>
          )}
          {ai.uptimeMs !== null && (
            <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-500">
              up <b className="text-slate-300">{Math.floor(ai.uptimeMs / 1000)}s</b>
            </span>
          )}
          <span className="rounded border border-slate-800 bg-slate-950/60 px-2 py-1 text-slate-500">
            {preview.active
              ? "sample"
              : !hasVerdict
              ? "no device ai"
              : isDemo
              ? "demo readings"
              : stale
              ? "stale"
              : "live"}
          </span>
        </div>
      </div>

      {showEmpty ? (
        <div className="rounded-lg border border-dashed border-slate-700 bg-slate-950/40 p-4">
          <p className="flex items-start gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            <span className="mt-1 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-600" />
            {isDemo && !preview.active ? "Device AI hidden · demo mode" : "No on-device verdict in this payload"}
          </p>
          <p className="mt-2 max-w-3xl text-[12px] leading-relaxed text-slate-500">
            {isDemo && !preview.active ? (
              <>
                The screen is showing a simulated scenario, not the helmet, so the board&apos;s own verdict is hidden here instead of
                being mixed with simulated readings. Switch back to <span className="text-slate-400">Live</span> to see what the ESP32
                decided.
              </>
            ) : (
              <>
                The helmet is publishing readings without its own AI result: no{" "}
                <span className="font-mono text-slate-400">ai_class</span> key arrived. That is expected from the Wokwi demo and from
                any firmware built before the on-device model. The card stays empty on purpose — nothing here is inferred or filled in.
                The dashboard&apos;s own model panel above still scores the readings it receives.
              </>
            )}
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-3">
            {PROB_ROWS.map((p) => (
              <div key={p.key} className="rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    <span className={`h-1.5 w-1.5 rounded-full ${p.bar} opacity-40`} />
                    {p.label}
                  </span>
                  <span className="font-mono text-sm font-semibold tabular-nums text-slate-600">—</span>
                </div>
                <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-slate-800/70" />
              </div>
            ))}
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-3 md:grid-cols-3">
            <div className={`rounded-lg border p-3 ${meta!.border}`}>
              <p className={label}>Device verdict</p>
              <div className="mt-1 flex items-end gap-2">
                <span className={`font-mono text-4xl font-semibold leading-none tracking-tight ${meta!.text}`}>
                  {ai.cls}
                </span>
                {confident !== null && (
                  <span className={`mb-0.5 font-mono text-lg font-semibold tabular-nums ${meta!.text}`}>
                    {confident.toFixed(1)}%
                  </span>
                )}
              </div>
              <p className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                <span className={`h-1.5 w-1.5 rounded-full ${meta!.dot}`} />
                {meta!.label} · {meta!.labelAr}
                {ai.cls === "WAITING" && <span className="text-slate-500">· model warming up</span>}
              </p>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <p className={`${label} mb-2`}>Class probabilities · from the board</p>
              <div className="space-y-1.5">
                {PROB_ROWS.map((p) => {
                  const v = ai[p.key];
                  const isPick = hasVerdict && ai.cls === p.label.toUpperCase();
                  return (
                    <div key={p.key} className="flex items-center gap-2">
                      <span className="w-14 text-[10px] font-semibold uppercase tracking-wider text-slate-500">{p.label}</span>
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div
                          className={`h-full rounded-full ${p.bar}`}
                          style={{ width: `${Math.min(100, Math.max(0, v ?? 0))}%` }}
                        />
                      </div>
                      <span className={`w-14 text-right font-mono text-[11px] font-semibold tabular-nums ${isPick ? p.text : "text-slate-400"}`}>
                        {v === null ? "—" : `${v.toFixed(1)}%`}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="rounded-lg border border-slate-800 bg-slate-950/40 p-3">
              <p className={label}>Inference on the board</p>
              <p className="mt-1 font-mono text-3xl font-semibold leading-none tabular-nums text-slate-100">
                {ai.inferenceUs === null ? "—" : (ai.inferenceUs / 1000).toFixed(2)}
                <span className="ml-1 text-xs font-normal text-slate-500">ms</span>
              </p>
              <p className="mt-1.5 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                {ai.inferenceUs === null ? "not published" : `${ai.inferenceUs.toLocaleString()} µs · measured by the firmware`}
              </p>
              <p className={`mt-2 font-mono text-[10px] uppercase tracking-wider ${stale ? "text-amber-400" : "text-slate-500"}`}>
                last change {preview.active ? "sample" : ageMs === null ? "—" : ageText(ageMs)}
              </p>
            </div>
          </div>

          <div className="mt-3 grid gap-2 rounded-lg border border-slate-800 bg-slate-950/50 p-3 sm:grid-cols-3">
            <div>
              <p className={label}>Dashboard rule engine</p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                <span className={`rounded border px-1.5 py-0.5 ${partial ? "border-amber-900/70 bg-amber-950/50 text-amber-300" : ruleChip}`}>
                  {partial ? "Partial" : level === "ok" ? "Normal" : level}
                </span>
                <span className="text-slate-500">{partial ? `${reporting}/10 channels` : `score ${score}`}</span>
              </p>
            </div>
            <div>
              <p className={label}>Device model</p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[11px] font-semibold uppercase tracking-wider text-slate-300">
                <span className={`rounded border px-1.5 py-0.5 ${meta!.border} ${meta!.text}`}>{meta!.label}</span>
                {confident !== null && <span className="text-slate-500">{confident.toFixed(1)}%</span>}
              </p>
            </div>
            <div>
              <p className={label}>Agreement</p>
              <p className={`mt-1 font-mono text-[11px] font-semibold uppercase tracking-wider ${agrees === null ? "text-slate-500" : agrees ? "text-emerald-400" : "text-amber-400"}`}>
                {agrees === null ? "not comparable" : agrees ? "agree" : "disagree"}
              </p>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
