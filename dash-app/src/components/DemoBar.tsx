"use client";
// Demo controls. Deliberately loud: when a scenario is on, this bar says so in amber,
// and the whole dashboard carries a DEMO badge. It never writes to Firebase.
import { SCENARIOS, type Scenario } from "@/lib/demo";

export default function DemoBar({
  scenario,
  isDemo,
  setScenario,
}: {
  scenario: Scenario;
  isDemo: boolean;
  setScenario: (s: Scenario) => void;
}) {
  return (
    <div
      className={`relative mx-auto mb-3 max-w-6xl rounded-xl border px-3 py-2 ${
        isDemo ? "border-amber-700/80 bg-amber-950/50" : "border-slate-800 bg-slate-900/60"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
        <span
          className={`font-mono text-[10px] font-bold uppercase tracking-[0.18em] ${
            isDemo ? "text-amber-300" : "text-slate-500"
          }`}
        >
          {isDemo ? "Demo mode · simulated readings" : "Demo mode"}
        </span>
        <div className="flex flex-wrap gap-1">
          {SCENARIOS.map((s) => {
            const active = scenario === s.key;
            return (
              <button
                key={s.key}
                title={s.hint}
                onClick={() => setScenario(s.key)}
                className={`rounded-md border px-2.5 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider transition-colors ${
                  active
                    ? s.key === "live"
                      ? "border-emerald-700 bg-emerald-900/60 text-emerald-200"
                      : "border-amber-600 bg-amber-800/60 text-amber-100"
                    : "border-slate-800 text-slate-400 hover:border-slate-600 hover:text-slate-200"
                }`}
              >
                {s.label}
              </button>
            );
          })}
        </div>
        {isDemo && (
          <span className="ml-auto font-mono text-[10px] uppercase tracking-wider text-amber-300/80">
            Not device data · tap Live to return
          </span>
        )}
      </div>
    </div>
  );
}
