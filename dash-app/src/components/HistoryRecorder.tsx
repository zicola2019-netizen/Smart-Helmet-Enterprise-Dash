"use client";
// The archiver. While the board is sending fresh readings, this writes at most one row
// a minute to helmet_history, through the same archiveSample path the CSV import uses.
//
// Guards, in order:
//   - never while a demo scenario is selected (that is simulated data)
//   - never while the payload is frozen: the firmware's own uptime_ms must have moved
//     since the last archived row, so a board that stopped sending cannot leave a flat
//     line of identical rows behind it
//   - at most one row per minute key, so several open tabs cannot duplicate a minute
import { useEffect, useRef, useState } from "react";
import { archiveSample, latestArchived, minuteKey, pruneRaw, toSample, UNASSIGNED } from "@/lib/history";
import type { HelmetData } from "@/lib/rules";
import type { ActiveSession } from "@/lib/useWorkers";

type Status = { kind: "idle" | "ok" | "skip" | "error"; text: string };

export default function HistoryRecorder({
  data,
  changedAt,
  isDemo,
  session,
}: {
  data: HelmetData;
  changedAt: Date | null;
  isDemo: boolean;
  session: ActiveSession;
}) {
  const [status, setStatus] = useState<Status>({ kind: "idle", text: "Waiting for the first reading" });
  const [count, setCount] = useState(0);
  const dataRef = useRef(data);
  const changedRef = useRef(changedAt);
  const sessionRef = useRef(session);
  const mountedAt = useRef<number>(0);
  const lastKey = useRef<string>("");
  const lastUptime = useRef<number | null>(null);
  const workerKey = session ? session.workerId : UNASSIGNED;

  dataRef.current = data;
  changedRef.current = changedAt;
  sessionRef.current = session;

  // Seed the uptime guard from the newest row already on disk, so a reload does not
  // archive the same frozen snapshot again.
  useEffect(() => {
    let alive = true;
    void latestArchived(workerKey).then((row) => {
      if (alive && row) lastUptime.current = row.u;
    });
    return () => {
      alive = false;
    };
  }, [workerKey]);

  // Raw minute rows are kept for RAW_KEEP_DAYS; once a day this browser drops the
  // older day buckets for the person on screen. The rollups stay, so the month view
  // is unaffected.
  useEffect(() => {
    const stamp = `helmet-pruned-${new Date().toDateString()}`;
    try {
      if (localStorage.getItem(stamp)) return;
      localStorage.setItem(stamp, "1");
    } catch {
      return;
    }
    void pruneRaw([workerKey]);
  }, [workerKey]);

  useEffect(() => {
    if (!mountedAt.current) mountedAt.current = Date.now();
    const tick = async () => {
      const d = dataRef.current;
      const changed = changedRef.current;
      const s = sessionRef.current;
      const key = `${s ? s.workerId : UNASSIGNED}`;
      if (isDemo) {
        setStatus({ kind: "skip", text: "Demo scenario selected - nothing is archived" });
        return;
      }
      if (d.sim) {
        setStatus({ kind: "skip", text: "Bench simulator payload - nothing is archived" });
        return;
      }
      if (!changed) return;
      // A snapshot that arrived with the page load is the stored value, not a new
      // reading. Only a payload that changed after this page opened is evidence that
      // the board is alive, so a frozen board can never be archived as if it were now.
      if (changed.getTime() <= mountedAt.current + 500) {
        setStatus({ kind: "skip", text: "Not archiving: the stored snapshot has not changed since this page opened" });
        return;
      }
      const ageMs = Date.now() - changed.getTime();
      if (ageMs > 120000) {
        setStatus({
          kind: "skip",
          text: `Not archiving: the board has not sent a new reading for ${Math.round(ageMs / 60000)} min`,
        });
        return;
      }
      const m = minuteKey(Date.now());
      if (lastKey.current === `${key}:${m}`) return;
      const sample = toSample(d, s ? s.startedAt : 0, Date.now());
      if (!sample) return;
      if (sample.u > 0 && lastUptime.current === sample.u) {
        setStatus({ kind: "skip", text: "Not archiving: the reading has not changed since the last row" });
        return;
      }
      try {
        await archiveSample(key, sample, s?.name);
        lastKey.current = `${key}:${m}`;
        lastUptime.current = sample.u;
        setCount((n) => n + 1);
        setStatus({
          kind: "ok",
          text: `${s ? `Archived for ${s.name}` : "Archived as unattributed"} · ${new Date(
            sample.t
          ).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`,
        });
      } catch (err) {
        setStatus({
          kind: "error",
          text: `Archive failed: ${err instanceof Error ? err.message : "unknown error"}`,
        });
      }
    };
    void tick();
    const id = setInterval(() => void tick(), 20000);
    return () => clearInterval(id);
  }, [isDemo]);

  const tone =
    status.kind === "ok"
      ? "text-emerald-400/90"
      : status.kind === "error"
      ? "text-rose-400"
      : "text-slate-500";

  return (
    <p className={`mx-auto mb-3 max-w-6xl px-1 font-mono text-[10px] uppercase tracking-wider ${tone}`}>
      History recorder · {status.text}
      {count > 0 ? ` · ${count} row${count === 1 ? "" : "s"} this session` : ""}
    </p>
  );
}
