"use client";
// Example page: /safety3d. Replace the fake data with your real feed (fetch / SSE / websocket).
import { useEffect, useMemo, useState } from "react";
import SmartWorker3D, { Readings, SensorKey } from "@/components/SmartWorker3D";

export default function Page() {
  const [readings, setReadings] = useState<Readings>({});
  const [picked, setPicked] = useState<string>("");

  useEffect(() => {
    // TODO: swap for your own data source, e.g. your existing /api/telemetry route
    const id = setInterval(async () => {
      try {
        const r = await fetch("/api/telemetry", { cache: "no-store" });
        if (r.ok) setReadings(await r.json());
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, []);

  // anything the dashboard already treats as an alarm can be forced red here
  const dangerKeys = useMemo(
    () => (Object.entries(readings) as [SensorKey, any][])
      .filter(([, v]) => typeof v === "object" && v?.status === "danger").map(([k]) => k),
    [readings]
  );

  return (
    <main className="p-6 space-y-3">
      <SmartWorker3D readings={readings} dangerKeys={dangerKeys} onSelect={(k, p) => setPicked(`${p}:${k}`)} />
      <p className="text-sm text-slate-400">Selected: {picked || "click a sensor"}</p>
    </main>
  );
}
