"use client";
// Live Firebase readings, with an optional clearly-marked demo override.
//
// Two clocks matter and they are not the same:
//   received - when this browser last got a snapshot from Firebase
//   changed  - when the payload last actually changed
// Firebase hands a new subscriber the stored value immediately, so `received` is
// always "now" even when the board stopped sending hours ago. Only `changed` can
// tell the page whether the helmet is really alive, and the header uses it.
import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/app/firebase";
import { ref, onValue } from "firebase/database";
import { SIGNALS, type HelmetData, type PresentMap } from "@/lib/rules";
import { DEMO_EVENT, DEMO_KEY, EMPTY_DATA, scenarioData, type Scenario } from "@/lib/demo";

const NOTHING_PRESENT: PresentMap = SIGNALS.reduce((acc, s) => {
  acc[s.key] = false;
  return acc;
}, {} as PresentMap);

export function useHelmetData() {
  const [live, setLive] = useState<HelmetData>(EMPTY_DATA);
  const [scenario, setScenarioState] = useState<Scenario>("live");
  const [changed, setChanged] = useState<Date | null>(null);
  const [received, setReceived] = useState<Date | null>(null);
  const [present, setPresent] = useState<PresentMap>(NOTHING_PRESENT);
  const lastPayload = useRef<string>("");

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_data"), (snap) => {
      const val = snap.val() as Record<string, unknown> | null;
      if (!val) return;
      const text = JSON.stringify(val);
      setReceived(new Date());
      if (lastPayload.current === "") {
        // The first snapshot is the stored value, not a new reading: Firebase hands
        // every new subscriber the last thing written, however old it is. It becomes
        // the baseline, and only a payload that differs from it counts as a change.
        lastPayload.current = text;
      } else if (text !== lastPayload.current) {
        lastPayload.current = text;
        setChanged(new Date());
      }
      setLive({ ...EMPTY_DATA, ...(val as Partial<HelmetData>) });
      // which of the eight signals this snapshot actually carries
      const next: PresentMap = {};
      for (const s of SIGNALS) {
        next[s.key] = s.read({ ...EMPTY_DATA, ...(val as Partial<HelmetData>) }) !== null;
      }
      setPresent(next);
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
    window.addEventListener("storage", onCustom);
    window.addEventListener(DEMO_EVENT, onCustom);
    return () => {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("storage", onCustom);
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

  return {
    data,
    isDemo,
    scenario,
    setScenario,
    /** when the payload last changed - the honest freshness clock */
    updated: isDemo ? new Date() : changed,
    /** when Firebase last delivered a snapshot, new or not */
    received,
    present: isDemo ? undefined : present,
    deviceId: isDemo ? null : (data.device_id ?? null),
  };
}
