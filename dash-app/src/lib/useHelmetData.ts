"use client";
// Live Firebase readings, with an optional clearly-marked demo override.
import { useCallback, useEffect, useState } from "react";
import { db } from "@/app/firebase";
import { ref, onValue } from "firebase/database";
import type { HelmetData, ChannelKey, PresentMap } from "@/lib/rules";
import { DEMO_EVENT, DEMO_KEY, EMPTY_DATA, scenarioData, type Scenario } from "@/lib/demo";

// The firmware's own key for each scored channel. A key the device does not
// publish is a channel with no reading, never a zero.
const REPORTED_FIELDS: { field: keyof HelmetData; channel: ChannelKey }[] = [
  { field: "temperature", channel: "temperature" },
  { field: "humidity", channel: "humidity" },
  { field: "gas", channel: "gas" },
  { field: "heart_rate", channel: "heart" },
  { field: "spo2", channel: "spo2" },
  { field: "distance", channel: "distance" },
  { field: "light", channel: "light" },
  { field: "noise", channel: "noise" },
  { field: "fall", channel: "fall" },
  { field: "worn", channel: "worn" },
];

// Nothing is known before the first snapshot, so nothing renders as a reading.
const NOTHING_PRESENT: PresentMap = {
  temperature: false,
  humidity: false,
  gas: false,
  heart: false,
  spo2: false,
  distance: false,
  light: false,
  noise: false,
  fall: false,
  worn: false,
};

export function useHelmetData() {
  const [live, setLive] = useState<HelmetData>(EMPTY_DATA);
  const [scenario, setScenarioState] = useState<Scenario>("live");
  const [updated, setUpdated] = useState<Date | null>(null);
  const [reported, setReported] = useState(0);
  const [present, setPresent] = useState<PresentMap>(NOTHING_PRESENT);

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_data"), (snap) => {
      const val = snap.val();
      if (val) {
        setLive({ ...EMPTY_DATA, ...val });
        setUpdated(new Date());
        // which of the ten channels this snapshot actually carries
        const nextPresent: PresentMap = {};
        let count = 0;
        for (const { field, channel } of REPORTED_FIELDS) {
          const has = val[field] !== undefined && val[field] !== null;
          nextPresent[channel] = has;
          if (has) count += 1;
        }
        setPresent(nextPresent);
        setReported(count);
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

  return {
    data,
    isDemo,
    scenario,
    setScenario,
    updated,
    reported: isDemo ? 10 : reported,
    // demo scenarios carry all ten channels; live carries only what the device sent
    present: isDemo ? undefined : present,
  };
}
