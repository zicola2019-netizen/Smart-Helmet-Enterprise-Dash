"use client";
// Five people, one helmet. The person wearing it is what the history is keyed by, so
// this bar is the first thing on the page: who is selected, who is being recorded, and
// the one button that starts or ends a session.
import { useState } from "react";
import type { ActiveSession, Worker } from "@/lib/useWorkers";
import { workerLabel } from "@/lib/useWorkers";

const time = (ms: number) =>
  new Date(ms).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

export default function WorkerBar({
  workers,
  session,
  selected,
  onSelect,
  onStart,
  onEnd,
  onRename,
}: {
  workers: Worker[];
  session: ActiveSession;
  selected: string;
  onSelect: (id: string) => void;
  onStart: (worker: Worker) => void;
  onEnd: () => void;
  onRename: (id: string, name: string) => void;
}) {
  const [editing, setEditing] = useState(false);
  const selectedWorker = workers.find((w) => w.id === selected) ?? workers[0];
  const recording = session ? workers.find((w) => w.id === session.workerId) : null;

  return (
    <section className="relative mx-auto mb-3 max-w-6xl rounded-xl border border-slate-800 bg-slate-900/70 p-3">
      <div className="mb-2 flex items-center justify-between gap-2">
        <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-500">
          Team · who is wearing it
        </p>
        <button
          onClick={() => setEditing((v) => !v)}
          className="rounded-md border border-slate-800 px-2 py-1 font-mono text-[10px] font-semibold uppercase tracking-wider text-slate-400 hover:border-slate-600 hover:text-slate-200"
        >
          {editing ? "Done" : "Edit names"}
        </button>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {workers.map((w) => {
          const isSel = w.id === selected;
          const isRec = session?.workerId === w.id;
          const unnamed = !w.name.trim();
          return (
            <button
              key={w.id}
              onClick={() => onSelect(w.id)}
              className={`flex min-w-0 items-center gap-1.5 rounded-lg border px-2.5 py-2 text-left transition-colors ${
                isSel
                  ? "border-teal-700 bg-teal-950/50 text-slate-100"
                  : "border-slate-800 bg-slate-950/40 text-slate-400 hover:border-slate-700"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 shrink-0 rounded-full ${
                  isRec ? "animate-pulse bg-emerald-400" : unnamed ? "bg-slate-700" : "bg-slate-600"
                }`}
              />
              <span className={`truncate text-[12px] font-semibold ${unnamed ? "italic text-slate-500" : ""}`}>
                {workerLabel(w)}
              </span>
            </button>
          );
        })}
      </div>

      {editing && (
        <div className="mt-2 grid gap-1.5">
          {workers.map((w) => (
            <label key={w.id} className="flex items-center gap-2">
              <span className="w-8 font-mono text-[10px] uppercase tracking-wider text-slate-600">
                {w.id}
              </span>
              <input
                defaultValue={w.name}
                placeholder="Name"
                onBlur={(e) => {
                  const next = e.target.value.trim();
                  if (next !== w.name) onRename(w.id, next);
                }}
                className="min-w-0 flex-1 rounded-md border border-slate-800 bg-slate-950/60 px-2 py-1.5 text-[12px] text-slate-200 outline-none focus:border-teal-700"
              />
            </label>
          ))}
          <p className="text-[10px] leading-snug text-slate-600">
            Names are saved in Firebase, so they survive a reload and follow the person into their history.
          </p>
        </div>
      )}

      <div className="mt-2.5">
        {session ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-emerald-900/70 bg-emerald-950/40 px-3 py-2">
            <p className="flex items-center gap-2 text-[12px] text-emerald-100">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" />
              Recording <b className="font-semibold">{recording ? workerLabel(recording) : session.name}</b>
              <span className="font-mono text-[10px] uppercase tracking-wider text-emerald-300/80">
                since {time(session.startedAt)}
              </span>
            </p>
            <button
              onClick={onEnd}
              className="rounded-md border border-emerald-800 bg-emerald-900/40 px-3 py-1.5 text-[11px] font-semibold text-emerald-100 hover:bg-emerald-900/70"
            >
              End session
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-800 bg-slate-950/40 px-3 py-2">
            <p className="text-[11px] leading-snug text-slate-500">
              No session open. Readings are archived as <b className="text-slate-400">unattributed</b> and
              belong to nobody.
            </p>
            <button
              onClick={() => selectedWorker && onStart(selectedWorker)}
              className="rounded-md bg-teal-600 px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-teal-500"
            >
              Start session for {workerLabel(selectedWorker)}
            </button>
          </div>
        )}
      </div>
    </section>
  );
}
