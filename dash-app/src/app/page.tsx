"use client";
// Worker Safety Platform - the live dashboard for the helmet Mina actually wired.
//
// Eight signals from four parts (DHT22, MQ-135, MPU6050, MAX30102). The three channels
// the board does not have - distance, light, noise - are not on this page at all.
// Heart rate and SpO2 are the only signals that genuinely come and go, because the
// MAX30102 only reports while a finger is on it, and the card says so in plain words.
//
// The person is the identity, not the board: one helmet, five people taking turns.
// The live readings are always the same board; the worker selector decides whose
// history is on screen and whose session is recording.
import { useEffect, useMemo, useState } from "react";
import DemoBar from "@/components/DemoBar";
import ModelPanel from "@/components/ModelPanel";
import DeviceAiCard from "@/components/DeviceAiCard";
import WorkerBar from "@/components/WorkerBar";
import HistoryPanel from "@/components/HistoryPanel";
import HistoryRecorder from "@/components/HistoryRecorder";
import { useHelmetData } from "@/lib/useHelmetData";
import { useWorkers, workerLabel } from "@/lib/useWorkers";
import {
  evaluate,
  reasonText,
  countLimits,
  limitLabel,
  HARDWARE_NOTES,
  type Band,
  type SignalKey,
  type Evaluation,
} from "@/lib/rules";
import {
  HardHat,
  Thermometer,
  Droplet,
  Wind,
  Heart,
  Activity,
  ShieldAlert,
  Sparkles,
  AlertTriangle,
  CheckCircle,
  MessageCircle,
} from "@/components/icons";

const ICONS: Record<SignalKey, (p: { className?: string }) => React.ReactElement> = {
  temperature: Thermometer,
  humidity: Droplet,
  gas: Wind,
  heart: Heart,
  spo2: Activity,
  acc: Activity,
  gyro: Wind,
  fall: ShieldAlert,
};

const bandText = (b: Band) =>
  b === "danger" ? "text-rose-400" : b === "warning" ? "text-amber-400" : "text-emerald-400";
const bandChip = (b: Band) =>
  b === "danger"
    ? "border-rose-900/70 bg-rose-950/50 text-rose-300"
    : b === "warning"
    ? "border-amber-900/70 bg-amber-950/50 text-amber-300"
    : "border-emerald-900/70 bg-emerald-950/50 text-emerald-300";
const bandPanel = (b: Band) =>
  b === "danger"
    ? "border-rose-900/70 bg-gradient-to-br from-rose-950/70 via-slate-900 to-slate-950"
    : b === "warning"
    ? "border-amber-900/60 bg-gradient-to-br from-amber-950/50 via-slate-900 to-slate-950"
    : "border-emerald-900/50 bg-gradient-to-br from-emerald-950/40 via-slate-900 to-slate-950";
const bandDot = (b: Band) =>
  b === "danger" ? "bg-rose-500" : b === "warning" ? "bg-amber-400" : "bg-emerald-500/70";

const STALE_MS = 90_000;

function ageText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, "0")}m ago`;
}

function useNow(intervalMs = 15000) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    setNow(Date.now());
    const id = setInterval(() => setNow(Date.now()), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}

export default function Home() {
  const { data, isDemo, scenario, setScenario, updated, received, present } = useHelmetData();
  const { workers, session, startSession, endSession, renameWorker } = useWorkers();
  const [selected, setSelected] = useState<string>("w1");
  const [showReport, setShowReport] = useState(false);

  const ev: Evaluation = useMemo(() => evaluate(data, present), [data, present]);
  const byKey = useMemo(() => {
    const map = {} as Record<SignalKey, Evaluation["results"][number]>;
    for (const r of ev.results) map[r.channel.key] = r;
    return map;
  }, [ev]);

  const selectedWorker = workers.find((w) => w.id === selected) ?? workers[0];
  const hero = ev.worst;
  const counts = countLimits(ev);
  const partial = ev.isPartial && !isDemo;

  const now = useNow();
  const ageMs = now !== null && updated ? now - updated.getTime() : null;
  const stale = !isDemo && ageMs !== null && ageMs > STALE_MS;
  const ageLabel = ageMs !== null ? ageText(ageMs) : "";

  const phoneNumber = "201283605279";
  const sosReason = reasonText(ev);
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${encodeURIComponent(
    `🚨 EMERGENCY ALERT! 🚨\nHelmet Status: ${ev.level === "ok" ? "NORMAL" : "DANGER"}\nReason: ${sosReason}`
  )}`;

  const HeroIcon = hero ? ICONS[hero.channel.key] : CheckCircle;
  const noFinger = !byKey.heart.present && !byKey.spo2.present;

  const card = "rounded-xl border border-slate-800 bg-slate-900/70 p-3 transition-colors hover:border-slate-700";
  const label = "flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-1.5";
  const value = "font-mono text-2xl font-semibold tabular-nums text-slate-100 leading-none";
  const unit = "text-[10px] font-normal text-slate-500 ml-1";

  return (
    <div
      className="relative min-h-screen bg-[#060b14] px-3 py-5 font-sans text-slate-200 md:px-6 md:py-8"
      style={{
        backgroundImage:
          "linear-gradient(rgba(148,163,184,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.045) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-teal-500/12 via-slate-900/0 to-transparent" />

      <header className="relative mx-auto mb-3 max-w-6xl border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-10 w-10 items-center justify-center rounded-xl border border-slate-800 bg-slate-900">
              <HardHat className="h-5 w-5 text-teal-400" />
            </span>
            <div>
              <p className="text-[9px] font-semibold uppercase tracking-[0.22em] text-slate-500">Smart Helmet</p>
              <h1 className="text-lg font-semibold tracking-tight text-slate-100 md:text-2xl">
                Worker Safety Platform
              </h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {isDemo && (
              <span className="rounded-md border border-amber-600 bg-amber-800/60 px-2 py-1 font-mono text-[9px] font-bold uppercase tracking-[0.18em] text-amber-100">
                Demo · simulated
              </span>
            )}
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-2.5 py-1.5 text-[10px] font-medium ${
                stale
                  ? "border-amber-900/70 bg-amber-950/40 text-amber-200"
                  : "border-slate-800 bg-slate-900 text-slate-400"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  isDemo
                    ? "bg-amber-400"
                    : stale
                    ? "bg-amber-400"
                    : ev.level === "ok"
                    ? "bg-emerald-400"
                    : "animate-pulse bg-rose-400"
                }`}
              />
              {isDemo
                ? "DEMO · no device data"
                : !updated
                ? received
                  ? "Board silent · no new reading since this page opened"
                  : "Connecting…"
                : stale
                ? `Board silent · last change ${ageLabel}`
                : `${ev.level === "ok" ? "Live" : "Alert"} · ${data.device_id ?? "device"}`}
            </span>
            <a
              href="/safety3d"
              className="rounded-lg border border-slate-800 bg-slate-900 px-3 py-1.5 text-[11px] font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100"
            >
              3D view
            </a>
          </div>
        </div>
      </header>

      <DemoBar scenario={scenario} isDemo={isDemo} setScenario={setScenario} />

      <WorkerBar
        workers={workers}
        session={session}
        selected={selected}
        onSelect={setSelected}
        onStart={(w) => void startSession(w)}
        onEnd={() => void endSession()}
        onRename={(id, name) => void renameWorker(id, name)}
      />

      <HistoryRecorder data={data} changedAt={updated} isDemo={isDemo} session={session} />

      {/* Status strip: every number comes from the shared rule engine */}
      <div className="relative mx-auto mb-3 max-w-6xl overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">
          <span>
            Signals <b className="text-slate-100">{ev.reporting}/{ev.total}</b>
          </span>
          <span>
            Out of limits{" "}
            <b className={counts.total ? "text-rose-400" : "text-emerald-400"}>{counts.total}</b>
            {counts.total > 0 && (
              <span className="ml-1 normal-case tracking-normal text-slate-500">
                {counts.danger} danger · {counts.warning} warning
              </span>
            )}
          </span>
          <span>
            Worst <b className={bandText(ev.level)}>{hero ? hero.channel.label : "none"}</b>
          </span>
          <span>
            Score <b className={bandText(ev.level)}>{ev.score}</b>
          </span>
          <span className="ml-auto flex items-center gap-1.5">
            <span className={`h-1.5 w-1.5 rounded-full ${bandDot(ev.level)}`} />
            {ev.isPaused ? "PAUSED · helmet off" : limitLabel(ev)}
          </span>
        </div>
      </div>

      {/* Hero: the worst active reading drives the panel */}
      <section className="relative mx-auto mb-3 grid max-w-6xl gap-3 lg:grid-cols-[1.1fr_1fr]">
        <div className={`relative overflow-hidden rounded-2xl border p-4 md:p-6 ${bandPanel(ev.level)}`}>
          <div
            className={`pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full opacity-20 blur-3xl ${
              ev.level === "danger" ? "bg-rose-500" : ev.level === "warning" ? "bg-amber-500" : "bg-emerald-500"
            }`}
          />
          <div className="relative">
            <p className="flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              <HeroIcon className="h-4 w-4" />
              {hero ? `${hero.channel.label} · ${hero.channel.labelAr}` : "Safety score · كل الإشارات"}
            </p>
            <div className="mt-2 flex flex-wrap items-end gap-2">
              <span
                className={`font-mono text-6xl font-semibold leading-none tracking-tighter tabular-nums md:text-8xl ${bandText(
                  hero ? hero.band : ev.level
                )}`}
              >
                {hero ? hero.display : ev.score}
              </span>
              <span className="mb-1.5 text-base font-medium text-slate-500">
                {hero ? hero.channel.unit : "/100"}
              </span>
              <span
                className={`mb-1.5 rounded-md border px-2 py-1 text-[10px] font-bold uppercase tracking-wider ${bandChip(
                  hero ? hero.band : ev.level
                )}`}
              >
                {hero ? `${hero.band === "danger" ? "DANGER" : "WARNING"} · ${hero.message}` : "ALL CLEAR"}
              </span>
            </div>

            <div className="mt-4 flex gap-1.5">
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "danger" ? "bg-rose-500" : "bg-slate-800"}`} />
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "warning" ? "bg-amber-400" : "bg-slate-800"}`} />
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "ok" ? "bg-emerald-400" : "bg-slate-800"}`} />
            </div>

            <p className={`mt-3 flex items-center gap-2 text-[11px] ${stale ? "text-amber-300" : "text-slate-500"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${stale ? "bg-amber-400" : bandDot(ev.level)}`} />
              {isDemo
                ? `Simulated scenario · ${scenario} · not device data`
                : !updated
                ? received
                  ? "Connected to Firebase. The board has not sent a new reading since this page opened, so this is the last snapshot it stored."
                  : "Waiting for the first reading from Firebase…"
                : stale
                ? `The board has not sent a new reading for ${ageLabel}. What you see is its last snapshot.`
                : `Live from ${data.device_id ?? "the board"} · last change ${ageLabel}`}
            </p>
            {noFinger && !isDemo && (
              <p className="mt-1.5 text-[11px] text-slate-400">
                No finger on the MAX30102, so heart rate and blood oxygen are not being measured right
                now. They are the only two signals that come and go.
              </p>
            )}
            {ev.isPaused && (
              <p className="mt-1.5 text-[11px] text-slate-400">
                The helmet is reported as off, so the five continuous signals are paused rather than scored.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div
            className={`flex flex-1 flex-col justify-center gap-3 rounded-2xl border p-4 ${
              ev.level === "danger"
                ? "border-rose-900/70 bg-gradient-to-r from-rose-950/70 to-rose-950/20"
                : ev.level === "warning"
                ? "border-amber-900/70 bg-gradient-to-r from-amber-950/60 to-amber-950/20"
                : "border-emerald-900/70 bg-gradient-to-r from-emerald-950/50 to-emerald-950/10"
            }`}
          >
            <div className="flex items-start gap-2.5">
              {ev.level === "ok" ? (
                <CheckCircle className="mt-0.5 h-5 w-5 shrink-0 text-emerald-400" />
              ) : (
                <AlertTriangle
                  className={`mt-0.5 h-5 w-5 shrink-0 ${ev.level === "danger" ? "text-rose-400" : "text-amber-400"}`}
                />
              )}
              <div>
                <p
                  className={`text-[10px] font-semibold uppercase tracking-[0.18em] ${
                    ev.level === "ok" ? "text-emerald-500/90" : ev.level === "warning" ? "text-amber-400/90" : "text-rose-400/90"
                  }`}
                >
                  {ev.level === "ok" ? "All clear" : ev.level === "warning" ? "Warning" : "Critical"}
                  {isDemo ? " · demo" : ""}
                </p>
                <p
                  className={`mt-1 text-base font-semibold leading-tight ${
                    ev.level === "ok" ? "text-emerald-200" : ev.level === "warning" ? "text-amber-100" : "text-rose-100"
                  }`}
                >
                  {sosReason}
                </p>
                {!isDemo && data.reasons && data.reasons !== sosReason && (
                  <p className="mt-1.5 font-mono text-[9px] uppercase tracking-wider text-slate-500">
                    device reason: {data.reasons}
                  </p>
                )}
              </div>
            </div>
            {isDemo ? (
              <div className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-800/70 bg-amber-950/40 px-4 py-2.5 text-[13px] font-semibold text-amber-300/80">
                <MessageCircle className="h-4 w-4" />
                SOS disabled in demo mode
              </div>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-[13px] font-semibold text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-500"
              >
                <MessageCircle className="h-4 w-4" />
                Send WhatsApp SOS
              </a>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            {(["heart", "spo2", "gas"] as SignalKey[]).map((k) => {
              const r = byKey[k];
              const Icon = ICONS[k];
              return (
                <div
                  key={k}
                  className={`rounded-xl border p-2.5 ${
                    !r.present
                      ? "border-slate-800 bg-slate-900/50"
                      : r.band === "ok"
                      ? "border-slate-800 bg-slate-900/70"
                      : r.band === "warning"
                      ? "border-amber-900/70 bg-amber-950/30"
                      : "border-rose-900/70 bg-rose-950/30"
                  }`}
                >
                  <p className="flex items-center gap-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                    <Icon className="h-3 w-3" /> {r.channel.label}
                  </p>
                  {r.present ? (
                    <p className={`mt-1.5 font-mono text-xl font-semibold tabular-nums leading-none ${bandText(r.band)}`}>
                      {r.display}
                      <span className={unit}>{r.channel.unit}</span>
                    </p>
                  ) : (
                    <p className="mt-1.5 text-[10px] font-semibold leading-tight text-slate-500">
                      No finger on sensor
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* The eight signals this board can actually produce */}
      <section className="mx-auto mb-3 grid max-w-6xl grid-cols-2 gap-2 md:grid-cols-4">
        {ev.results.map((r) => {
          const Icon = ICONS[r.channel.key];
          const isFlag = r.channel.key === "fall";
          const missing = !r.present;
          return (
            <div
              key={r.channel.key}
              className={`${card} ${r.paused ? "opacity-50" : ""} ${
                !missing && r.band !== "ok" ? (r.band === "danger" ? "border-rose-900/70" : "border-amber-900/70") : ""
              }`}
            >
              <p className={label}>
                <Icon className="h-3 w-3" /> {r.channel.label}
                {r.paused && (
                  <span className="ml-auto rounded border border-slate-700 px-1 py-0.5 text-[8px] font-semibold uppercase tracking-wider text-slate-500">
                    paused
                  </span>
                )}
              </p>
              {missing ? (
                <p className="font-mono text-[11px] font-semibold leading-tight text-slate-500">
                  {r.channel.key === "heart" || r.channel.key === "spo2"
                    ? "No finger on the MAX30102"
                    : "No reading"}
                </p>
              ) : (
                <p className={isFlag ? `text-lg font-semibold ${bandText(r.band)}` : value}>
                  {r.display}
                  {!isFlag && <span className={unit}>{r.channel.unit}</span>}
                </p>
              )}
              <p className="mt-1 font-mono text-[8px] uppercase tracking-wider text-slate-600">
                {r.channel.source}
              </p>
            </div>
          );
        })}
      </section>

      <HistoryPanel worker={selectedWorker} session={session} />

      <ModelPanel data={data} isDemo={isDemo} present={present} />

      <DeviceAiCard
        data={data}
        updated={updated}
        level={ev.level}
        score={ev.score}
        isDemo={isDemo}
        partial={partial}
        reporting={ev.reporting}
      />

      <div className="mx-auto mt-3 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/60 p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-[13px] font-semibold uppercase tracking-wider text-slate-300">
            <Sparkles className="h-4 w-4 text-teal-400" />
            Safety report
          </h2>
          <span className="rounded-md border border-slate-800 px-2 py-1 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
            Rule-based · {ev.total} signals{isDemo ? " · demo data" : ""}
          </span>
        </div>
        <button
          onClick={() => setShowReport(true)}
          className="mb-3 w-full rounded-lg bg-teal-600 px-5 py-2.5 text-[13px] font-semibold text-white transition-colors hover:bg-teal-500 md:w-auto"
        >
          {showReport ? "إعادة تشغيل التحليل" : "تشغيل تحليل السلامة"}
        </button>
        {showReport && (
          <div className="grid gap-4 md:grid-cols-[130px_1fr]">
            <div className={`flex flex-col items-center justify-center rounded-xl border p-3 ${bandPanel(ev.level)}`}>
              <p className="text-[9px] font-semibold uppercase tracking-wider text-slate-500">Safety score</p>
              <p className={`mt-1 font-mono text-3xl font-semibold tabular-nums leading-none ${bandText(ev.level)}`}>
                {ev.score}
              </p>
              <p className={`mt-1 text-[10px] font-semibold ${bandText(ev.level)}`}>
                {ev.level === "ok" ? "آمن" : ev.level === "warning" ? "تحذير" : "خطر"}
              </p>
            </div>
            <div className="space-y-3">
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  Findings · per signal
                </p>
                <ul className="grid gap-1 md:grid-cols-2">
                  {ev.results.map((r) => (
                    <li key={r.channel.key} className="flex items-start gap-1.5 text-[12px]">
                      {!r.present ? (
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-600" />
                      ) : r.band === "ok" ? (
                        <CheckCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertTriangle
                          className={`mt-0.5 h-3.5 w-3.5 shrink-0 ${r.band === "danger" ? "text-rose-400" : "text-amber-400"}`}
                        />
                      )}
                      <span
                        className={
                          !r.present
                            ? "text-slate-500"
                            : r.paused
                            ? "text-slate-500"
                            : r.band === "ok"
                            ? "text-slate-400"
                            : "text-slate-200"
                        }
                      >
                        {r.channel.labelAr}: {r.present ? `${r.display}${r.channel.unit ? ` ${r.channel.unit}` : ""}` : "لا قراءة"}
                        {!r.present ? "" : r.paused ? " · متوقف" : r.band !== "ok" ? ` · ${r.band === "danger" ? "خطر" : "تحذير"}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                  التوصيات الفورية
                </p>
                <ol className="space-y-1">
                  {(ev.active.length
                    ? Array.from(
                        new Set(ev.active.map((r) => r.channel.recommendationAr(r.value ?? 0)))
                      ).filter(Boolean)
                    : ["الاستمرار في العمل بأمان، كل الإشارات داخل الحدود."]
                  ).map((rec, i) => (
                    <li key={i} className="flex items-start gap-2 text-[12px] text-slate-300">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[9px] font-semibold text-slate-400">
                        {i + 1}
                      </span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>

      <section className="mx-auto mt-3 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/40 p-3">
        <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
          What is on this board
        </p>
        <ul className="grid gap-1 md:grid-cols-2">
          {HARDWARE_NOTES.map((n) => (
            <li key={n} className="flex items-start gap-1.5 text-[11px] leading-snug text-slate-500">
              <span className="mt-1.5 h-1 w-1 shrink-0 rounded-full bg-slate-600" />
              {n}
            </li>
          ))}
        </ul>
        <p className="mt-2 text-[10px] leading-snug text-slate-600">
          Bench simulator: <a className="text-slate-400 underline" href="/simulator">/simulator</a> writes
          test values to the same Firebase node and is labelled simulated everywhere it appears.
        </p>
      </section>
    </div>
  );
}
