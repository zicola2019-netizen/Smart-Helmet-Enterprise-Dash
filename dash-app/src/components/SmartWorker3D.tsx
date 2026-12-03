"use client";
// Smart Helmet + Vest 3D, embedded in the dashboard.
// The 3D viewer lives in /public/smart-worker/index.html (static file, no extra packages).
// Data flows one way: dashboard -> iframe via postMessage. Clicks flow back via onSelect.
import { useEffect, useRef, useState } from "react";

export type SensorKey =
  | "gas" | "oxygen" | "noise" | "light" | "distance" | "worn" | "esp32" // helmet
  | "heart" | "dht" | "imu" | "gps"; // vest (esp32 is on both)

export type Reading = {
  value: number | string;
  unit?: string;
  // optional: if you leave it out, the viewer decides from built-in limits
  status?: "ok" | "warn" | "danger";
};
export type Readings = Partial<Record<SensorKey, Reading | number | string>>;

type Props = {
  readings: Readings;               // latest values from your API / websocket
  dangerKeys?: SensorKey[];         // force these sensors to glow red
  onSelect?: (key: SensorKey, part: "helmet" | "vest") => void;
  className?: string;
};

export default function SmartWorker3D({ readings, dangerKeys = [], onSelect, className }: Props) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [ready, setReady] = useState(false);

  // iframe sends {type:'select'} when the user clicks a sensor
  useEffect(() => {
    const h = (e: MessageEvent) => {
      if (e.source !== ref.current?.contentWindow) return;
      if (e.data?.type === "select" && e.data.key) onSelect?.(e.data.key, e.data.part);
    };
    window.addEventListener("message", h);
    return () => window.removeEventListener("message", h);
  }, [onSelect]);

  const post = (msg: unknown) => ref.current?.contentWindow?.postMessage(msg, "*");

  useEffect(() => { if (ready) post({ type: "readings", data: readings }); }, [ready, readings]);
  useEffect(() => { if (ready) post({ type: "alert", keys: dangerKeys }); }, [ready, dangerKeys.join(",")]);

  return (
    <iframe
      ref={ref}
      title="Smart worker 3D"
      src="/smart-worker/index.html?embed=1&mode=worker"
      onLoad={() => setTimeout(() => setReady(true), 1500)} // model is ~7MB, give it a moment
      className={className ?? "w-full h-[560px] rounded-2xl border border-slate-700"}
      allow="fullscreen"
    />
  );
}
