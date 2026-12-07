"use client";
// /safety3d : 3D worker connected to the same Firebase data as the main dashboard (helmet_data)
import { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { ref, onValue } from "firebase/database";
import SmartWorker3D, { Readings, SensorKey } from "@/components/SmartWorker3D";
import { HardHat, Droplet } from "@/components/icons";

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
  const chip = spo2 >= 95
    ? "border-emerald-900/70 bg-emerald-950/40 text-emerald-300"
    : spo2 >= 91
    ? "border-amber-900/70 bg-amber-950/40 text-amber-300"
    : "border-rose-900/70 bg-rose-950/40 text-rose-300";

  return (
    <main className="min-h-screen bg-slate-950 px-6 py-6 text-slate-200 font-sans">
      <header className="mx-auto mb-5 max-w-6xl border-b border-slate-800 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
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
            className="inline-flex items-center gap-2 rounded-lg border border-slate-800 bg-slate-900 px-4 py-2 text-sm font-medium text-slate-300 hover:border-slate-700 hover:text-slate-100"
          >
            Back to dashboard
          </a>
        </div>
      </header>

      <div className="relative mx-auto max-w-6xl">
        <SmartWorker3D
          readings={readings}
          dangerKeys={dangerKeys}
          onSelect={(k, p) => setPicked(`${p}:${k}`)}
          className="h-[620px] w-full rounded-2xl border border-slate-800"
        />

        {/* Live SpO2 readout, always on screen next to the model */}
        <div className={`absolute right-4 top-4 z-10 w-[210px] rounded-xl border p-3 backdrop-blur ${chip}`}>
          <p className="flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-wider opacity-80">
            <Droplet className="h-3.5 w-3.5" /> Blood Oxygen SpO₂
          </p>
          <p className="mt-1 flex items-baseline gap-1">
            <span className={`text-3xl font-semibold leading-none ${valueColor}`}>{spo2 || "--"}</span>
            <span className="text-xs opacity-70">%</span>
          </p>
          <p className="mt-1.5 text-[11px] font-semibold uppercase tracking-wider">{band} · {bandText}</p>
          <div className="mt-2 flex gap-1">
            <span className={`h-1 flex-1 rounded-full ${spo2 >= 95 ? "bg-emerald-400" : "bg-slate-700"}`} />
            <span className={`h-1 flex-1 rounded-full ${spo2 >= 91 && spo2 < 95 ? "bg-amber-400" : "bg-slate-700"}`} />
            <span className={`h-1 flex-1 rounded-full ${spo2 > 0 && spo2 <= 90 ? "bg-rose-400" : "bg-slate-700"}`} />
          </div>
        </div>
      </div>

      <p className="mx-auto mt-3 max-w-6xl text-xs text-slate-500">
        Selected: {picked || "click a sensor on the model"}
      </p>
    </main>
  );
}
