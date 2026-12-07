"use client";
// /safety3d : 3D worker driven by the same readings and the same rule engine as the dashboard.
import { useMemo } from "react";
import SmartWorker3D, { Readings, SensorKey } from "@/components/SmartWorker3D";
import DemoBar from "@/components/DemoBar";
import { useHelmetData } from "@/lib/useHelmetData";
import { evaluate, reasonText, type Band, type ChannelKey } from "@/lib/rules";
import { HardHat, Droplet, Heart, Wind, Thermometer, AlertTriangle, CheckCircle } from "@/components/icons";

// rule channel -> sensor key inside the 3D viewer
const SENSOR: Record<ChannelKey, SensorKey> = {
  fall: "imu",
  worn: "worn",
  gas: "gas",
  spo2: "oxygen",
  heart: "heart",
  temperature: "dht",
  distance: "distance",
  noise: "noise",
  light: "light",
  humidity: "dht",
};

const bandText = (b: Band) =>
  b === "danger" ? "text-rose-400" : b === "warning" ? "text-amber-400" : "text-emerald-400";
const bandTile = (b: Band) =>
  b === "danger"
    ? "border-rose-900/70 bg-gradient-to-br from-rose-950/70 to-slate-950"
    : b === "warning"
    ? "border-amber-900/70 bg-gradient-to-br from-amber-950/50 to-slate-950"
    : "border-slate-800 bg-slate-900/70";
const bandChip = (b: Band) =>
  b === "danger"
    ? "border-rose-900/70 bg-rose-950/50 text-rose-300"
    : b === "warning"
    ? "border-amber-900/70 bg-amber-950/50 text-amber-300"
    : "border-emerald-900/70 bg-emerald-950/50 text-emerald-300";

export default function Page() {
  const { data, isDemo, scenario, setScenario } = useHelmetData();
  const ev = useMemo(() => evaluate(data), [data]);

  const readings: Readings = useMemo(
    () => ({
      gas: { value: data.gas ?? 0, unit: "PPM" },
      oxygen: { value: data.spo2 ?? 0, unit: "%" },
      noise: { value: data.noise ?? 0, unit: "dB" },
      light: { value: data.light ?? 0, unit: "Lux" },
      distance: { value: data.distance ?? 0, unit: "cm" },
      worn: { value: data.worn ? "YES" : "NO" },
      heart: { value: data.heart_rate ?? 0, unit: "BPM" },
      dht: { value: `${data.temperature ?? 0}C / ${data.humidity ?? 0}%` },
      imu: { value: data.fall ? "FALL" : "OK" },
    }),
    [data]
  );

  // danger tags in the 3D view come from the shared engine, never a local copy
  const dangerKeys = useMemo(() => {
    const keys = ev.dangers.map((r) => SENSOR[r.channel.key]);
    return Array.from(new Set(keys)) as SensorKey[];
  }, [ev]);

  const spo2 = Number(data.spo2) || 0;
  const spo2Band: Band = spo2 <= 0 ? "ok" : spo2 <= 90 ? "danger" : spo2 <= 94 ? "warning" : "ok";

  return (
    <main className="relative min-h-screen bg-[#060b14] px-4 py-5 text-slate-200 font-sans md:px-6 md:py-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-teal-500/10 via-slate-900/0 to-transparent" />

      <header className="relative mx-auto mb-4 max-w-6xl border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900">
              <HardHat className="h-6 w-6 text-teal-400" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Smart Helmet</p>
              <h1 className="text-xl font-semibold tracking-tight text-slate-100">3D Worker View</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isDemo && (
              <span className="rounded-md border border-amber-600 bg-amber-800/60 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100">
                Demo · simulated
              </span>
            )}
            <a
              href="/"
              className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100"
            >
              Back to dashboard
            </a>
          </div>
        </div>
      </header>

      <DemoBar scenario={scenario} isDemo={isDemo} setScenario={setScenario} />

      {/* Computed state line, identical wording to the dashboard banner */}
      <div
        className={`relative mx-auto mb-3 flex max-w-6xl items-center gap-3 rounded-xl border px-4 py-2.5 ${
          ev.level === "danger"
            ? "border-rose-900/70 bg-rose-950/50 text-rose-200"
            : ev.level === "warning"
            ? "border-amber-900/70 bg-amber-950/40 text-amber-200"
            : "border-emerald-900/70 bg-emerald-950/40 text-emerald-200"
        }`}
      >
        {ev.level === "ok" ? <CheckCircle className="h-4 w-4 shrink-0 text-emerald-400" /> : <AlertTriangle className={`h-4 w-4 shrink-0 ${ev.level === "danger" ? "text-rose-400" : "text-amber-400"}`} />}
        <p className="text-sm font-medium">{reasonText(ev)}</p>
        <span className="ml-auto font-mono text-[10px] uppercase tracking-wider opacity-70">
          {isDemo ? "demo · not device data" : "live · firebase"}
        </span>
      </div>

      {ev.isPaused && (
        <p className="relative mx-auto mb-3 max-w-6xl text-xs text-slate-500">
          {ev.pausedResults.length} channels paused until the helmet is worn again — the model keeps their last values but they are not monitored.
        </p>
      )}

      {/* Key vitals in the page flow, above the model: nothing overlaps the 3D view */}
      <section className="relative mx-auto mb-4 grid max-w-6xl grid-cols-3 gap-3 md:grid-cols-4">
        <div className={`col-span-3 rounded-2xl border p-4 md:col-span-1 ${bandTile(spo2Band)}`}>
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            <Droplet className="h-3.5 w-3.5" /> Blood Oxygen SpO₂
          </p>
          <div className="mt-2 flex items-end gap-2">
            <span className={`font-mono text-5xl font-semibold tabular-nums leading-none tracking-tight ${bandText(spo2Band)}`}>{spo2 || "--"}</span>
            <span className="mb-1 text-base text-slate-500">%</span>
          </div>
          <p className={`mt-2 inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${bandChip(spo2Band)}`}>
            {spo2Band === "danger" ? "DANGER · 90% AND BELOW" : spo2Band === "warning" ? "WARNING · 91-94%" : "NORMAL · 95% AND ABOVE"}
          </p>
          <div className="mt-3 flex gap-1">
            <span className={`h-1.5 flex-1 rounded-full ${spo2Band === "danger" ? "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.7)]" : "bg-slate-800"}`} />
            <span className={`h-1.5 flex-1 rounded-full ${spo2Band === "warning" ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]" : "bg-slate-800"}`} />
            <span className={`h-1.5 flex-1 rounded-full ${spo2Band === "ok" && spo2 > 0 ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]" : "bg-slate-800"}`} />
          </div>
        </div>

        {(
          [
            { key: "heart", label: "Heart", unit: "bpm", value: data.heart_rate, Icon: Heart },
            { key: "gas", label: "Gas", unit: "ppm", value: data.gas, Icon: Wind },
            { key: "temperature", label: "Temp", unit: "°C", value: data.temperature, Icon: Thermometer },
          ] as const
        ).map(({ key, label, unit, value, Icon }) => {
          const band = ev.results.find((r) => r.channel.key === key)?.band ?? "ok";
          return (
            <div key={key} className={`rounded-2xl border p-4 ${bandTile(band)}`}>
              <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                <Icon className="h-3.5 w-3.5" /> {label}
              </p>
              <p className={`mt-2 font-mono text-4xl font-semibold tabular-nums leading-none ${band === "ok" ? "text-slate-100" : bandText(band)}`}>
                {value ?? "--"}
                <span className="ml-1 text-xs font-normal text-slate-500">{unit}</span>
              </p>
            </div>
          );
        })}
      </section>

      <div className="relative mx-auto max-w-6xl">
        <SmartWorker3D
          readings={readings}
          dangerKeys={dangerKeys}
          onSelect={() => {}}
          className="h-[560px] w-full rounded-2xl border border-slate-800 md:h-[640px]"
        />
      </div>

      <p className="relative mx-auto mt-3 max-w-6xl text-xs text-slate-500">
        Tap a sensor on the model to open its full reading. Red tags are driven by the same rules as the dashboard.
      </p>
    </main>
  );
}
