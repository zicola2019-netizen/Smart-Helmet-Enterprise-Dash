"use client";
// /safety3d : 3D worker connected to the same Firebase data as the main dashboard (helmet_data)
import { useEffect, useMemo, useState } from "react";
import { db } from "../firebase";
import { ref, onValue } from "firebase/database";
import SmartWorker3D, { Readings, SensorKey } from "@/components/SmartWorker3D";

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

  return (
    <main className="p-6 space-y-3">
      <SmartWorker3D
        readings={readings}
        dangerKeys={dangerKeys}
        onSelect={(k, p) => setPicked(`${p}:${k}`)}
      />
      <p className="text-sm text-slate-400">
        Selected: {picked || "click a sensor"}
      </p>
    </main>
  );
}
