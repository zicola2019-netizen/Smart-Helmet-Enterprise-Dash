"use client";
// Live Firebase readings, with an optional clearly-marked demo override.
import { useCallback, useEffect, useState } from "react";
import { db } from "@/app/firebase";
import { ref, onValue } from "firebase/database";
import type { HelmetData } from "@/lib/rules";
import { DEMO_EVENT, DEMO_KEY, EMPTY_DATA, scenarioData, type Scenario } from "@/lib/demo";

const REPORTED_FIELDS = [
  "temperature", "humidity", "gas", "heart_rate", "spo2",
  "distance", "light", "noise", "fall", "worn",
] as const;

export function useHelmetData() {
  const [live, setLive] = useState<HelmetData>(EMPTY_DATA);
  const [scenario, setScenarioState] = useState<Scenario>("live");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [reported, setReported] = useState(0);

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_data"), (snap) => {
      const val = snap.val();
      if (val) {
        setLive({ ...EMPTY_DATA, ...val });
        setUpdated(new Date());
        // how many of the ten channels the device actually published this cycle
        setReported(
          REPORTED_FIELDS.filter((k) => val[k] !== undefined && val[k] !== null).length
        );
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const read = () => {
      try {
        const saved = localStorage.getItem(DEMO_KEY) as Scenario | null;
        if (saved) setScenarioState(saved);
      } catch {
        /* storage blocked: stay on live */
      }
    };
    read();
    const onStorage = () => read();
    const onCustom = (e: Event) => {
      const detail = (e as CustomEvent).detail as Scenario;
      if (detail) setScenarioState(detail);
    };
    window.addEventListener("storage", onStorage);
    window.addEventListener(DEMO_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener(DEMO_EVENT, onCustom);
    };
  }, []);

  const setScenario = useCallback((next: Scenario) => {
    setScenarioState(next);
    try {
      localStorage.setItem(DEMO_KEY, next);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent(DEMO_EVENT, { detail: next }));
  }, []);

  const demoData = scenarioData(scenario);
  const isDemo = scenario !== "live" && demoData !== null;
  const data: HelmetData = isDemo ? { ...EMPTY_DATA, ...demoData } : live;

  return { data, isDemo, scenario, setScenario, updated, reported: isDemo ? 10 : reported };
}
