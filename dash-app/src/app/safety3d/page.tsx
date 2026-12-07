"use client";
// /safety3d : 3D worker connected to the same Firebase data as the main dashboard (helmet_data)
import { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { ref, onValue } from "firebase/database";
import SmartWorker3D, { Readings, SensorKey } from "@/components/SmartWorker3D";
import { HardHat, Droplet, Heart, Wind, Thermometer } from "@/components/icons";

export default function Page() {
  const [d, setD] = useState<any>({});
  const [picked, setPicked] = useState<string>("");

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_data"), (snap) => {
      const val = snap.val();
      if (val) setD(val);
    });
    return () => unsub();
  }, []);

  const readings: Readings = useMemo(
    () => ({
      gas: { value: d.gas ?? 0, unit: "PPM" },
      oxygen: { value: d.spo2 ?? 0, unit: "%" },
      noise: { value: d.noise ?? 0, unit: "dB" },
      light: { value: d.light ?? 0, unit: "Lux" },
      distance: { value: d.distance ?? 0, unit: "cm" },
      worn: { value: d.worn ? "YES" : "NO" },
      heart: { value: d.heart_rate ?? 0, unit: "BPM" },
      dht: { value: `${d.temperature ?? 0}C / ${d.humidity ?? 0}%` },
      imu: { value: d.fall ? "FALL" : "OK" },
    }),
    [d]
  );

  // same alarm rules as the main dashboard
  const dangerKeys = useMemo(() => {
    const k: SensorKey[] = [];
    if (d.gas > 300) k.push("gas");
    if (d.temperature > 40) k.push("dht");
    if (d.spo2 > 0 && d.spo2 <= 90) k.push("oxygen");
    if (d.distance < 100 && d.distance > 0) k.push("distance");
    if (d.fall) k.push("imu");
    if (d.worn === false) k.push("worn");
    return k;
  }, [d]);

  // SpO2 bands: 95+ normal, 91-94 warning, 90 and below danger
  const spo2 = Number(d.spo2) || 0;
  const band = spo2 >= 95 ? "NORMAL" : spo2 >= 91 ? "WARNING" : "DANGER";
  const bandText = spo2 >= 95 ? "95% and above" : spo2 >= 91 ? "91-94%" : "90% and below";
  const valueColor = spo2 >= 95 ? "text-emerald-400" : spo2 >= 91 ? "text-amber-400" : "text-rose-400";
  const tile = spo2 >= 95
    ? "border-emerald-900/70 bg-gradient-to-br from-emerald-950/60 to-slate-950"
    : spo2 >= 91
    ? "border-amber-900/70 bg-gradient-to-br from-amber-950/50 to-slate-950"
    : "border-rose-900/70 bg-gradient-to-br from-rose-950/70 to-slate-950";
  const chip = spo2 >= 95
    ? "border-emerald-900/70 bg-emerald-950/50 text-emerald-300"
    : spo2 >= 91
    ? "border-amber-900/70 bg-amber-950/50 text-amber-300"
    : "border-rose-900/70 bg-rose-950/50 text-rose-300";

  return (
    <main className="relative min-h-screen bg-slate-950 px-4 py-5 text-slate-200 font-sans md:px-6 md:py-6">
      <div className="pointer-events-none absolute inset-x-0 top-0 h-64 bg-gradient-to-b from-teal-500/10 via-slate-900/0 to-transparent" />

      <header className="relative mx-auto mb-5 max-w-6xl border-b border-slate-800 pb-4">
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
          <a
            href="/"
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 transition-colors hover:border-slate-700 hover:text-slate-100"
          >
            Back to dashboard
          </a>
        </div>
      </header>

      {/* Key vitals stay in the page flow, above the model: nothing overlaps the 3D view */}
      <section className="relative mx-auto mb-4 grid max-w-6xl grid-cols-3 gap-3 md:grid-cols-4">
        <div className={`col-span-3 rounded-2xl border p-4 md:col-span-1 ${tile}`}>
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-400">
            <Droplet className="h-3.5 w-3.5" /> Blood Oxygen SpO₂
          </p>
          <div className="mt-2 flex items-end gap-2">
            <span className={`text-5xl font-semibold leading-none tracking-tight ${valueColor}`}>{spo2 || "--"}</span>
            <span className="mb-1 text-base text-slate-500">%</span>
          </div>
          <p className={`mt-2 inline-block rounded-md border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${chip}`}>
            {band} · {bandText}
          </p>
          <div className="mt-3 flex gap-1">
            <span className={`h-1.5 flex-1 rounded-full ${spo2 > 0 && spo2 <= 90 ? "bg-rose-500 shadow-[0_0_10px_rgba(244,63,94,0.7)]" : "bg-slate-800"}`} />
            <span className={`h-1.5 flex-1 rounded-full ${spo2 > 90 && spo2 <= 94 ? "bg-amber-400 shadow-[0_0_10px_rgba(251,191,36,0.6)]" : "bg-slate-800"}`} />
            <span className={`h-1.5 flex-1 rounded-full ${spo2 >= 95 ? "bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.6)]" : "bg-slate-800"}`} />
          </div>
        </div>

        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500"><Heart className="h-3.5 w-3.5" /> Heart rate</p>
          <p className="mt-2 text-4xl font-semibold leading-none text-slate-100">{d.heart_rate ?? "--"}<span className="ml-1 text-xs font-normal text-slate-500">bpm</span></p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500"><Wind className="h-3.5 w-3.5" /> Gas</p>
          <p className={`mt-2 text-4xl font-semibold leading-none ${d.gas > 300 ? "text-rose-400" : "text-slate-100"}`}>{d.gas ?? "--"}<span className="ml-1 text-xs font-normal text-slate-500">ppm</span></p>
        </div>
        <div className="rounded-2xl border border-slate-800 bg-slate-900/70 p-4">
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500"><Thermometer className="h-3.5 w-3.5" /> Temp</p>
          <p className={`mt-2 text-4xl font-semibold leading-none ${d.temperature > 40 ? "text-rose-400" : "text-slate-100"}`}>{d.temperature ?? "--"}<span className="ml-1 text-xs font-normal text-slate-500">°C</span></p>
        </div>
      </section>

      <div className="relative mx-auto max-w-6xl">
        <SmartWorker3D
          readings={readings}
          dangerKeys={dangerKeys}
          onSelect={(k, p) => setPicked(`${p}:${k}`)}
          className="h-[560px] w-full rounded-2xl border border-slate-800 md:h-[640px]"
        />
      </div>

      <p className="relative mx-auto mt-3 max-w-6xl text-xs text-slate-500">
        {picked ? `Selected: ${picked}` : "Tap a sensor on the model to open its full reading."}
      </p>
    </main>
  );
}
