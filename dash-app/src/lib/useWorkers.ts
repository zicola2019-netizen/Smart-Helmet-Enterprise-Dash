"use client";
// Five people, one helmet. The person is the identity; the board's device_id is
// provenance only. A session tags every archived reading with the person and the
// moment the session started, so the history of a person is the union of their
// sessions and nothing is ever assigned to whoever happened to be selected last.
import { useCallback, useEffect, useRef, useState } from "react";
import { db } from "@/app/firebase";
import { onValue, ref, remove, set } from "firebase/database";

export type Worker = { id: string; name: string };
export type ActiveSession = { workerId: string; name: string; startedAt: number } | null;

export const WORKER_IDS = ["w1", "w2", "w3", "w4", "w5"] as const;

export const DEFAULT_WORKERS: Worker[] = [
  { id: "w1", name: "Mina" },
  { id: "w2", name: "Adham" },
  { id: "w3", name: "Tarek" },
  { id: "w4", name: "" },
  { id: "w5", name: "" },
];

export function workerLabel(w: Worker): string {
  return w.name.trim() || `Slot ${w.id.slice(1)}`;
}

export function useWorkers() {
  const [workers, setWorkers] = useState<Worker[]>(DEFAULT_WORKERS);
  const [session, setSession] = useState<ActiveSession>(null);
  const seeded = useRef(false);

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_workers"), (snap) => {
      const val = snap.val() as Record<string, { name?: string }> | null;
      if (!val) {
        if (!seeded.current) {
          seeded.current = true;
          const seed: Record<string, { name: string }> = {};
          for (const w of DEFAULT_WORKERS) seed[w.id] = { name: w.name };
          void set(ref(db, "helmet_workers"), seed);
        }
        return;
      }
      setWorkers(WORKER_IDS.map((id) => ({ id, name: String(val[id]?.name ?? "") })));
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    const unsub = onValue(ref(db, "helmet_workers/_session"), (snap) => {
      const val = snap.val() as { workerId?: string; name?: string; startedAt?: number } | null;
      if (!val || !val.workerId || !val.startedAt) {
        setSession(null);
        return;
      }
      setSession({ workerId: val.workerId, name: String(val.name ?? ""), startedAt: Number(val.startedAt) });
    });
    return () => unsub();
  }, []);

  const startSession = useCallback(async (worker: Worker) => {
    await set(ref(db, "helmet_workers/_session"), {
      workerId: worker.id,
      name: workerLabel(worker),
      startedAt: Date.now(),
    });
  }, []);

  const endSession = useCallback(async () => {
    await remove(ref(db, "helmet_workers/_session"));
  }, []);

  const renameWorker = useCallback(async (id: string, name: string) => {
    await set(ref(db, `helmet_workers/${id}`), { name });
  }, []);

  return { workers, session, startSession, endSession, renameWorker };
}
