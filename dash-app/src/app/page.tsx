"use client";
import { useEffect, useMemo, useState } from "react";
import TrendChart from "@/components/TrendChart";
import DemoBar from "@/components/DemoBar";
import ModelPanel from "@/components/ModelPanel";
import DeviceAiCard from "@/components/DeviceAiCard";
import { useHelmetData } from "@/lib/useHelmetData";
import { evaluate, reasonText, countLimits, limitLabel, type Band, type ChannelKey, type Evaluation } from "@/lib/rules";
import {
  HardHat, Thermometer, Droplet, Wind, Heart, Activity, Ruler, Sun, Volume,
  ShieldAlert, MapPin, Sparkles, AlertTriangle, CheckCircle, MessageCircle,
} from "@/components/icons";

const ICONS: Record<ChannelKey, (p: { className?: string }) => any> = {
  fall: ShieldAlert,
  worn: HardHat,
  gas: Wind,
  spo2: Activity,
  heart: Heart,
  temperature: Thermometer,
  distance: Ruler,
  noise: Volume,
  light: Sun,
  humidity: Droplet,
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
const bandDot = (b: Band) => (b === "danger" ? "bg-rose-500" : b === "warning" ? "bg-amber-400" : "bg-emerald-500/70");

// The payload carries no timestamp from the board, so the only time we can honestly
// report is when this browser received the newest snapshot. Past this age the page
// stops calling itself live and says how old the last reading is.
const STALE_MS = 60_000;

function ageText(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  return `${h}h ${String(m % 60).padStart(2, "0")}m ago`;
}

// Ticks after mount only, so the prerendered HTML never bakes in a clock reading.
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
  const { data, isDemo, scenario, setScenario, updated, reported, present } = useHelmetData();
  const ev: Evaluation = useMemo(() => evaluate(data, present), [data, present]);
  const [showReport, setShowReport] = useState(false);

  const byKey = useMemo(() => {
    const map: Partial<Record<ChannelKey, Evaluation["results"][number]>> = {};
    for (const r of ev.results) map[r.channel.key] = r;
    return map;
  }, [ev]);

  const hero = ev.worst;
  // Channels the device actually published this cycle. This is a presence count,
  // not a limit count: a real 0 (dark room, calibrated gas baseline) still counts.
  const channelsReporting = reported;
  const counts = countLimits(ev);
  // Some of the ten channels carry no reading at all. The screen must not answer
  // for them: no score, no green dot, no "all clear" over half a payload.
  const missing = ev.missingResults;
  const partial = ev.isPartial && !isDemo;
  const missingList = missing.map((r) => r.channel.label).join(", ");
  const partialPanel =
    "border-amber-900/60 bg-gradient-to-br from-amber-950/40 via-slate-900 to-slate-950";

  // How old the newest snapshot is, measured from when this browser received it.
  const now = useNow();
  const ageMs = now !== null && updated ? now - updated.getTime() : null;
  const stale = !isDemo && ageMs !== null && ageMs > STALE_MS;
  const ageLabel = ageMs !== null ? ageText(ageMs) : "";

  const phoneNumber = "201283605279";
  const locationLink = "https://maps.google.com/?q=30.0444,31.2357";
  const sosReason = reasonText(ev);
  const whatsappMessage = encodeURIComponent(
    `🚨 EMERGENCY ALERT! 🚨\nHelmet Status: ${ev.level === "ok" ? "NORMAL" : "DANGER"}\nReason: ${sosReason}\nLocation: ${locationLink}`
  );
  const whatsappUrl = `https://wa.me/${phoneNumber}?text=${whatsappMessage}`;

  const card = "rounded-xl border border-slate-800 bg-slate-900/70 p-3.5 transition-colors hover:border-slate-700";
  const label = "flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500 mb-2";
  const value = "font-mono text-3xl font-semibold tabular-nums text-slate-100 leading-none";
  const unit = "text-xs font-normal text-slate-500 ml-1";

  const HeroIcon = hero ? ICONS[hero.channel.key] : CheckCircle;

  return (
    <div
      className="relative min-h-screen bg-[#060b14] text-slate-200 px-4 py-6 font-sans md:px-6 md:py-8"
      style={{
        backgroundImage:
          "linear-gradient(rgba(148,163,184,0.045) 1px, transparent 1px), linear-gradient(90deg, rgba(148,163,184,0.045) 1px, transparent 1px)",
        backgroundSize: "48px 48px",
      }}
    >
      <div className="pointer-events-none absolute inset-x-0 top-0 h-80 bg-gradient-to-b from-teal-500/12 via-slate-900/0 to-transparent" />

      <header className="relative mx-auto mb-4 max-w-6xl border-b border-slate-800 pb-5">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-xl border border-slate-800 bg-slate-900">
              <HardHat className="h-6 w-6 text-teal-400" />
            </span>
            <div>
              <p className="text-[10px] font-semibold uppercase tracking-[0.22em] text-slate-500">Smart Helmet</p>
              <h1 className="text-xl md:text-2xl font-semibold tracking-tight text-slate-100">Worker Safety Platform</h1>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            {isDemo && (
              <span className="rounded-md border border-amber-600 bg-amber-800/60 px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.18em] text-amber-100">
                Demo · simulated
              </span>
            )}
            <span
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-[11px] font-medium ${
                stale
                  ? "border-amber-900/70 bg-amber-950/40 text-amber-200"
                  : "border-slate-800 bg-slate-900 text-slate-400"
              }`}
            >
              <span className={`h-1.5 w-1.5 rounded-full ${isDemo ? "bg-amber-400" : stale ? "bg-amber-400" : ev.level === "ok" ? "bg-emerald-400" : "animate-pulse bg-rose-400"}`} />
              {isDemo
                ? "DEMO · no device data"
                : stale
                ? `Stale · last reading received ${ageLabel}`
                : `${ev.level === "ok" ? "Live" : "Alert"} · Firebase${updated ? ` · received ${updated.toLocaleTimeString()}` : ""}`}
            </span>
            <a href="/simulator" className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100">
              Open sensor simulator
            </a>
            <a href="/safety3d" className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100">
              Open 3D Worker View
            </a>
          </div>
        </div>
      </header>

      <DemoBar scenario={scenario} isDemo={isDemo} setScenario={setScenario} />

      {/* Control-room status bar: every value comes from the shared rule engine */}
      <div className="relative mx-auto mb-4 max-w-6xl overflow-hidden rounded-xl border border-slate-800 bg-slate-900/80">
        <div className="flex flex-wrap items-center divide-x divide-slate-800 font-mono text-[11px] uppercase tracking-wider text-slate-500">
          <span className="px-3 py-2">Channels <b className="ml-1 text-slate-100">{channelsReporting}/10</b> <span className="normal-case tracking-normal text-slate-500">reporting</span></span>
          {ev.isPaused && (
            <span className="px-3 py-2">Paused <b className="ml-1 text-slate-400">{ev.pausedResults.length}</b></span>
          )}
          <span className="px-3 py-2">Out of limits <b className={`ml-1 ${counts.total ? "text-rose-400" : "text-emerald-400"}`}>{counts.total}</b>
            {counts.total > 0 && (
              <span className="ml-2 normal-case tracking-normal text-slate-500">
                {counts.danger} danger · {counts.warning} warning
              </span>
            )}
          </span>
          <span className="px-3 py-2">Worst <b className={`ml-1 ${bandText(ev.level)}`}>{hero ? hero.channel.label : "none"}</b></span>
          <span className="px-3 py-2">Score <b className={`ml-1 ${partial ? "text-slate-400" : bandText(ev.level)}`}>{partial ? "—" : ev.score}</b></span>
          <span className="px-3 py-2">Helmet <b className={`ml-1 ${!byKey.worn?.present ? "text-slate-400" : byKey.worn?.band === "ok" ? "text-emerald-400" : "text-rose-400"}`}>{!byKey.worn?.present ? "NO DATA" : data.worn ? "WORN" : "OFF"}</b></span>
          <span className="px-3 py-2">Fall <b className={`ml-1 ${!byKey.fall?.present ? "text-slate-400" : byKey.fall?.band === "ok" ? "text-emerald-400" : "text-rose-400"}`}>{!byKey.fall?.present ? "NO DATA" : data.fall ? "DETECTED" : "SECURE"}</b></span>
          <span className="ml-auto flex items-center gap-2 px-3 py-2">
            <span className={`h-1.5 w-1.5 rounded-full ${isDemo ? "bg-amber-400" : stale ? "bg-amber-400" : ev.level === "ok" ? "bg-emerald-400" : "animate-pulse bg-rose-400"}`} />
            {isDemo ? "DEMO · simulated" : "Firebase · helmet_data"}
          </span>
        </div>
      </div>

      {/* Hero: the worst active reading drives the whole panel */}
      <section className="relative mx-auto mb-6 grid max-w-6xl gap-4 lg:grid-cols-[1.1fr_1fr]">
        <div className={`relative overflow-hidden rounded-2xl border p-6 ${partial ? partialPanel : bandPanel(ev.level)}`}>
          <div className={`pointer-events-none absolute -right-20 -top-24 h-56 w-56 rounded-full blur-3xl opacity-20 ${ev.level === "danger" ? "bg-rose-500" : ev.level === "warning" || partial ? "bg-amber-500" : "bg-emerald-500"}`} />
          <div className="relative">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-400">
              <HeroIcon className="h-4 w-4" />
              {hero
                ? `${hero.channel.label} · ${hero.channel.labelAr}`
                : partial
                ? "Coverage · القنوات المتصلة"
                : "Safety score · كل القنوات"}
            </p>
            <div className="mt-3 flex flex-wrap items-end gap-3">
              <span className={`font-mono text-8xl font-semibold leading-none tracking-tighter tabular-nums md:text-9xl ${hero ? bandText(hero.band) : partial ? "text-amber-300" : "text-emerald-400"}`}>
                {hero ? hero.value : partial ? `${ev.reporting}/10` : ev.score}
              </span>
              <span className="mb-2 text-xl font-medium text-slate-500">
                {hero ? hero.channel.unit : partial ? "channels" : "/100"}
              </span>
              <span className={`mb-2 rounded-md border px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider ${hero ? bandChip(hero.band) : partial ? "border-amber-900/70 bg-amber-950/50 text-amber-300" : bandChip("ok")}`}>
                {hero
                  ? `${hero.band === "danger" ? "DANGER" : "WARNING"} · ${hero.message}`
                  : partial
                  ? `PARTIAL DATA · ${missing.length} CHANNELS NO DATA`
                  : "ALL CLEAR"}
              </span>
            </div>

            <div className="mt-6 flex gap-1.5">
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "danger" ? "bg-rose-500 shadow-[0_0_12px_rgba(244,63,94,0.7)]" : "bg-slate-800"}`} />
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "warning" ? "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.6)]" : "bg-slate-800"}`} />
              <span className={`h-1.5 flex-1 rounded-full ${ev.level === "ok" && !partial ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.6)]" : "bg-slate-800"}`} />
            </div>
            <div className="mt-2 flex justify-between text-[10px] uppercase tracking-wider text-slate-500">
              <span>Danger</span>
              <span>Warning</span>
              <span>Normal</span>
            </div>

            <p className={`mt-5 flex items-center gap-2 text-xs ${stale ? "text-amber-300" : "text-slate-500"}`}>
              <span className={`h-1.5 w-1.5 rounded-full ${isDemo ? "bg-amber-400" : stale ? "bg-amber-400" : ev.level === "ok" ? "bg-emerald-400" : "bg-rose-400"}`} />
              {isDemo
                ? `Simulated scenario · ${scenario} · not device data`
                : !updated
                ? "Connecting to Firebase…"
                : stale
                ? `No new reading from the helmet · last reading received ${ageLabel} (${updated.toLocaleTimeString()})`
                : `Live readings from the helmet · received ${updated.toLocaleTimeString()}`}
            </p>
            {partial && (
              <p className="mt-1.5 text-xs text-amber-200/90">
                No reading from {missing.length} of 10 channels ({missingList}) — shown as no data, not as zero.
              </p>
            )}
            {ev.isPaused && (
              <p className="mt-1.5 text-xs text-slate-400">
                {ev.pausedResults.length} channels paused until the helmet is worn again — values stay visible below.
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-4">
          <div
            className={`flex flex-1 flex-col justify-center gap-4 rounded-2xl border p-5 ${
              ev.level === "danger"
                ? "border-rose-900/70 bg-gradient-to-r from-rose-950/70 to-rose-950/20"
                : ev.level === "warning"
                ? "border-amber-900/70 bg-gradient-to-r from-amber-950/60 to-amber-950/20"
                : partial
                ? "border-amber-900/70 bg-gradient-to-r from-amber-950/50 to-amber-950/10"
                : "border-emerald-900/70 bg-gradient-to-r from-emerald-950/50 to-emerald-950/10"
            }`}
          >
            <div className="flex items-start gap-3">
              {ev.level === "ok" && !partial ? (
                <CheckCircle className="mt-0.5 h-6 w-6 shrink-0 text-emerald-400" />
              ) : ev.level === "ok" ? (
                <AlertTriangle className="mt-0.5 h-6 w-6 shrink-0 text-amber-400" />
              ) : (
                <span className="relative mt-1.5 flex h-3 w-3 shrink-0">
                  <span className={`absolute inline-flex h-full w-full animate-ping rounded-full opacity-70 ${ev.level === "danger" ? "bg-rose-500" : "bg-amber-400"}`} />
                  <span className={`relative inline-flex h-3 w-3 rounded-full ${ev.level === "danger" ? "bg-rose-500" : "bg-amber-400"}`} />
                </span>
              )}
              <div>
                <p className={`text-[11px] font-semibold uppercase tracking-[0.18em] ${ev.level === "ok" ? (partial ? "text-amber-400/90" : "text-emerald-500/90") : ev.level === "warning" ? "text-amber-400/90" : "text-rose-400/90"}`}>
                  {ev.level === "ok" ? (partial ? "Partial data" : "All clear") : ev.level === "warning" ? "Warning" : "Critical warning"}
                  {isDemo ? " · demo" : ""}
                </p>
                <p className={`mt-1 text-xl font-semibold leading-tight ${ev.level === "ok" ? (partial ? "text-amber-100" : "text-emerald-200") : ev.level === "warning" ? "text-amber-100" : "text-rose-100"}`}>
                  {ev.level === "ok" && partial
                    ? `No reading from ${missing.length} of 10 channels: ${missingList}`
                    : sosReason}
                </p>
                {!isDemo && data.reasons && ev.level !== "ok" && (
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    device reason: {data.reasons}
                  </p>
                )}
                {!isDemo && data.danger && ev.level === "ok" && (
                  <p className="mt-2 font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    device flag: danger — ignored, live readings are within limits
                  </p>
                )}
              </div>
            </div>
            {isDemo ? (
              <div className="inline-flex items-center justify-center gap-2 rounded-lg border border-amber-800/70 bg-amber-950/40 px-5 py-3 text-sm font-semibold text-amber-300/80">
                <MessageCircle className="h-4 w-4" />
                SOS disabled in demo mode
              </div>
            ) : (
              <a
                href={whatsappUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-emerald-600 px-5 py-3 text-sm font-semibold text-white shadow-lg shadow-emerald-950/40 transition-colors hover:bg-emerald-500"
              >
                <MessageCircle className="h-4 w-4" />
                Send WhatsApp SOS
              </a>
            )}
          </div>

          <div className="grid grid-cols-3 gap-3">
            {(["heart", "gas", "temperature"] as ChannelKey[]).map((k) => {
              const r = byKey[k]!;
              const Icon = ICONS[k];
              return (
                <div key={k} className={`rounded-xl border p-3 ${r.band === "ok" ? "border-slate-800 bg-slate-900/70" : r.band === "warning" ? "border-amber-900/70 bg-amber-950/30" : "border-rose-900/70 bg-rose-950/30"}`}>
                  <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500"><Icon className="h-3.5 w-3.5" /> {r.channel.label}</p>
                  <p className={`mt-2 font-mono font-semibold tabular-nums leading-none ${r.present ? `text-3xl ${bandText(r.band)}` : "text-lg tracking-wider text-slate-500"}`}>
                    {r.present ? (
                      <>
                        {r.value}
                        <span className={unit}>{r.channel.unit}</span>
                      </>
                    ) : (
                      "NO DATA"
                    )}
                  </p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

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

      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="grid grid-cols-2 content-start gap-4 md:grid-cols-3 lg:col-span-2">
          {(["humidity", "distance", "light", "noise", "fall", "worn"] as ChannelKey[]).map((k) => {
            const r = byKey[k]!;
            const Icon = ICONS[k];
            const isFlag = k === "fall" || k === "worn";
            return (
              <div key={k} className={`${card} ${r.paused ? "opacity-50" : ""}`}>
                <p className={label}>
                  <Icon className="h-3.5 w-3.5" /> {r.channel.label}
                  {r.paused && <span className="ml-auto rounded border border-slate-700 px-1 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500">paused</span>}
                </p>
                <p className={!r.present ? "font-mono text-lg font-semibold tracking-wider text-slate-500" : isFlag ? `text-2xl font-semibold ${bandText(r.band)}` : value}>
                  {r.present ? (
                    <>
                      {r.value}
                      {!isFlag && <span className={unit}>{r.channel.unit}</span>}
                    </>
                  ) : (
                    "NO DATA"
                  )}
                </p>
              </div>
            );
          })}

          <div className="col-span-2 overflow-hidden rounded-xl border border-slate-800 bg-slate-900/70 md:col-span-3">
            <div className="flex items-center justify-between border-b border-slate-800 px-3 py-2">
              <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-500">
                Sensor matrix · all 10 channels
                {ev.isPaused && <span className="ml-2 normal-case tracking-normal text-slate-500">— greyed rows are not monitored while the helmet is off</span>}
              </p>
              <p className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                <span className={`mr-1 inline-block h-1.5 w-1.5 rounded-full ${ev.level === "ok" && !partial ? "bg-emerald-400" : ev.level === "warning" || partial ? "bg-amber-400" : "bg-rose-400"}`} />
                {limitLabel(ev)}
                {missing.length > 0 && <span className="text-slate-600"> · {missing.length} no data</span>}
              </p>
            </div>
            <div className="divide-y divide-slate-800/70">
              {ev.results.map((r) => (
                <div key={r.channel.key} className={`flex items-center justify-between px-3 py-[7px] ${r.paused ? "opacity-50" : ""}`}>
                  <span className="font-mono text-[11px] uppercase tracking-wider text-slate-500">{r.channel.label}</span>
                  <span className="flex items-center gap-2">
                    {r.paused && (
                      <span className="rounded border border-slate-700 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500">
                        paused
                      </span>
                    )}
                    <span className={`font-mono text-[11px] font-semibold tabular-nums ${!r.present ? "text-slate-500" : r.paused ? "text-slate-500" : r.band === "ok" ? "text-slate-200" : bandText(r.band)}`}>
                      {r.present ? `${r.value}${r.channel.unit ? ` ${r.channel.unit}` : ""}` : "NO DATA"}
                    </span>
                    <span className={`h-1.5 w-1.5 rounded-full ${!r.present ? "bg-slate-700" : r.paused ? "bg-slate-600" : bandDot(r.band)}`} />
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className={`${card} flex flex-col`}>
          <p className={`${label} mb-3`}><MapPin className="h-3.5 w-3.5" /> Live Location Tracker</p>
          <div className="flex-grow overflow-hidden rounded-lg border border-slate-800 min-h-[280px]">
            <iframe width="100%" height="100%" style={{ border: 0, minHeight: "320px" }} loading="lazy" allowFullScreen referrerPolicy="no-referrer-when-downgrade" src="https://maps.google.com/maps?q=30.0444,31.2357&t=&z=13&ie=UTF8&iwloc=&output=embed"></iframe>
          </div>
        </div>
      </div>

      <div className="mx-auto mt-6 max-w-6xl">
        <TrendChart
          spo2={byKey.spo2?.present ? Number(data.spo2) || 0 : null}
          heart={byKey.heart?.present ? Number(data.heart_rate) || 0 : null}
          gas={byKey.gas?.present ? Number(data.gas) || 0 : null}
          temp={byKey.temperature?.present ? Number(data.temperature) || 0 : null}
          isDemo={isDemo}
        />
      </div>

      <div className="mx-auto mt-6 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/60 p-6">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold uppercase tracking-wider text-slate-300">
            <Sparkles className="h-4 w-4 text-teal-400" />
            AI Diagnostics &amp; Safety Report
          </h2>
          <span className="rounded-md border border-slate-800 px-2 py-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Rule-based · all 10 channels{isDemo ? " · demo data" : ""}
          </span>
        </div>
        <button
          onClick={() => setShowReport(true)}
          className="mb-4 w-full rounded-lg bg-teal-600 px-6 py-2.5 text-sm font-semibold text-white transition-colors hover:bg-teal-500 md:w-auto"
        >
          {showReport ? "إعادة تشغيل التحليل" : "تشغيل تحليل السلامة"}
        </button>
        {showReport && (
          <div className="grid gap-6 md:grid-cols-[150px_1fr]">
            <div className={`flex flex-col items-center justify-center rounded-xl border p-4 ${partial ? partialPanel : bandPanel(ev.level)}`}>
              <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Safety score</p>
              <p className={`mt-1 font-mono text-4xl font-semibold tabular-nums leading-none ${partial ? "text-amber-300" : bandText(ev.level)}`}>{partial ? "—" : ev.score}</p>
              <p className={`mt-1.5 text-[11px] font-semibold ${partial ? "text-amber-300" : bandText(ev.level)}`}>
                {partial ? "بيانات ناقصة" : ev.level === "ok" ? "آمن" : ev.level === "warning" ? "تحذير" : "خطر"}
              </p>
            </div>
            <div className="space-y-4">
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">Findings · per sensor</p>
                {ev.isPaused && (
                  <p className="mb-2 text-xs text-slate-500">
                    {ev.pausedResults.length} قنوات متوقفة مؤقتاً لأن الخوذة مش مرتدية — القيم ظاهرة لكنها مش داخلة في التقييم.
                  </p>
                )}
                <ul className="grid gap-1.5 md:grid-cols-2">
                  {ev.results.map((r) => (
                    <li key={r.channel.key} className="flex items-start gap-2 text-sm">
                      {!r.present ? (
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-600" />
                      ) : r.band === "ok" ? (
                        <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                      ) : (
                        <AlertTriangle className={`mt-0.5 h-4 w-4 shrink-0 ${r.band === "danger" ? "text-rose-400" : "text-amber-400"}`} />
                      )}
                      <span className={!r.present ? "text-slate-500" : r.paused ? "text-slate-500" : r.band === "ok" ? "text-slate-400" : "text-slate-200"}>
                        {r.channel.labelAr}: {r.present ? `${r.value}${r.channel.unit ? ` ${r.channel.unit}` : ""}` : "لا قراءة (NO DATA)"}
                        {!r.present ? "" : r.paused ? " · متوقف" : r.band !== "ok" ? ` · ${r.band === "danger" ? "خطر" : "تحذير"}` : ""}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
              <div>
                <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400">التوصيات الفورية</p>
                <ol className="space-y-1.5">
                  {(ev.active.length
                    ? Array.from(new Set(ev.active.map((r) => r.channel.recommendationAr(data))))
                    : ["الاستمرار في العمل بأمان، كل القنوات داخل الحدود."]
                  ).map((rec, i) => (
                    <li key={i} className="flex items-start gap-2 text-sm text-slate-300">
                      <span className="mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-slate-800 text-[9px] font-semibold text-slate-400">{i + 1}</span>
                      <span>{rec}</span>
                    </li>
                  ))}
                </ol>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
