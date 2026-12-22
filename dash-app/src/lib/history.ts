"use client";
// History: one archived row a minute, per person, in Firebase Realtime Database.
//
// Layout, keyed by person so one person's month is a bounded read:
//   helmet_history/{worker}/raw/{YYYY-MM-DD}/{HHmm}   one archived sample
//   helmet_history/{worker}/hour/{YYYY-MM-DD}/{HH}    min/max/sum rollup of that hour
//   helmet_history/{worker}/day/{YYYY-MM-DD}          min/max/sum rollup of that day
//   helmet_history/{worker}/sessions/{startMs}        {start, end, name, imp}
//
// The views read raw for the last hour and the last day, hourly rollups for the last
// week and daily rollups for the last month, so no view ever scans a month of minute
// rows. Raw rows older than RAW_KEEP_DAYS are pruned; the rollups stay.
//
// Rows recorded with no session open go to the "unassigned" bucket, never to whoever
// was selected last, and the charts say how many there are.
import { db } from "@/app/firebase";
import { get, ref, runTransaction, set, update } from "firebase/database";
import { SIGNALS, type HelmetData, type SignalKey } from "@/lib/rules";
import { dayKey, dayKeysBetween, hourKey, minuteKey } from "@/lib/time";

// re-exported so components can take the clock from one place
export { dayKey, hourKey, minuteKey };

export const HISTORY_ROOT = "helmet_history";
export const UNASSIGNED = "unassigned";
export const RAW_KEEP_DAYS = 8;

export const FIELD_OF: Record<SignalKey, string> = {
  temperature: "temp",
  humidity: "hum",
  gas: "gas",
  heart: "hr",
  spo2: "spo2",
  acc: "acc",
  gyro: "gyro",
  fall: "fall",
};

export const SIGNAL_OF: Record<string, SignalKey> = Object.fromEntries(
  Object.entries(FIELD_OF).map(([k, v]) => [v, k as SignalKey])
) as Record<string, SignalKey>;

export type Sample = {
  t: number; // epoch ms
  s: number; // session start epoch ms, 0 when no session was open
  d: string; // device_id, provenance only
  u: number; // the device's uptime_ms at that reading, used to detect a frozen board
  src?: "import"; // present only on rows imported from the simulator CSV
  temp?: number;
  hum?: number;
  gas?: number;
  hr?: number;
  spo2?: number;
  acc?: number;
  gyro?: number;
  fall?: 0 | 1;
};

/** One live reading -> one history row. Null when the payload carries no numeric signal. */
export function toSample(d: HelmetData, sessionStart: number, t: number): Sample | null {
  const out: Sample = {
    t,
    s: sessionStart,
    d: String(d.device_id ?? "unknown"),
    u: Number(d.uptime_ms ?? 0) || 0,
  };
  let any = false;
  for (const sig of SIGNALS) {
    if (sig.key === "fall") continue;
    const v = sig.read(d);
    if (v === null) continue;
    (out as unknown as Record<string, number>)[FIELD_OF[sig.key]] = Math.round(v * 100) / 100;
    any = true;
  }
  out.fall = d.fall ? 1 : 0;
  return any ? out : null;
}

export type Stat = { mn: number; mx: number; sm: number };
export type Rollup = { n: number; t0?: number; imp?: number; fl?: number; ch: Record<string, Stat> };

function addToRollup(cur: unknown, s: Sample): Rollup {
  const node: Rollup =
    cur && typeof cur === "object" ? { ...(cur as Rollup) } : { n: 0, ch: {} };
  node.n = (node.n ?? 0) + 1;
  if (typeof node.t0 !== "number") node.t0 = s.t;
  if (s.src === "import") node.imp = (node.imp ?? 0) + 1;
  if (s.fall) node.fl = (node.fl ?? 0) + 1;
  const ch: Record<string, Stat> = { ...(node.ch ?? {}) };
  for (const field of Object.keys(SIGNAL_OF)) {
    const v = (s as unknown as Record<string, unknown>)[field];
    if (typeof v !== "number") continue;
    const st = ch[field];
    ch[field] = st
      ? { mn: Math.min(st.mn, v), mx: Math.max(st.mx, v), sm: st.sm + v }
      : { mn: v, mx: v, sm: v };
  }
  node.ch = ch;
  return node;
}

/** The one write path every archived row goes through: live readings and imports alike. */
export async function archiveSample(
  workerKey: string,
  s: Sample,
  sessionName?: string
): Promise<void> {
  const base = `${HISTORY_ROOT}/${workerKey}`;
  const dk = dayKey(s.t);
  await set(ref(db, `${base}/raw/${dk}/${minuteKey(s.t)}`), s);
  await runTransaction(ref(db, `${base}/hour/${dk}/${hourKey(s.t)}`), (cur) => addToRollup(cur, s));
  await runTransaction(ref(db, `${base}/day/${dk}`), (cur) => addToRollup(cur, s));
  if (s.s > 0) {
    await update(ref(db, `${base}/sessions/${s.s}`), {
      start: s.s,
      end: s.t,
      ...(sessionName ? { name: sessionName } : {}),
      ...(s.src === "import" ? { imp: 1 } : {}),
    });
  }
}

/** The newest row already archived for a person today, so a restart never double-writes. */
export async function latestArchived(workerKey: string): Promise<Sample | null> {
  const snap = await get(ref(db, `${HISTORY_ROOT}/${workerKey}/raw/${dayKey(Date.now())}`));
  const val = snap.val() as Record<string, Sample> | null;
  if (!val) return null;
  const rows = Object.values(val).filter((r) => r && typeof r.t === "number");
  rows.sort((a, b) => b.t - a.t);
  return rows[0] ?? null;
}

export type RangeKey = "1h" | "24h" | "7d" | "30d";

export const RANGES: {
  key: RangeKey;
  label: string;
  short: string;
  ms: number;
  bucket: "raw" | "hour" | "day";
  maxPoints: number;
}[] = [
  { key: "1h", label: "Last hour", short: "1h", ms: 3600e3, bucket: "raw", maxPoints: 60 },
  { key: "24h", label: "Last 24 hours", short: "24h", ms: 86400e3, bucket: "raw", maxPoints: 240 },
  { key: "7d", label: "Last 7 days", short: "7d", ms: 7 * 86400e3, bucket: "hour", maxPoints: 168 },
  { key: "30d", label: "Last 30 days", short: "30d", ms: 30 * 86400e3, bucket: "day", maxPoints: 30 },
];

export type HistPoint = {
  t: number;
  n: number;
  imp: boolean;
  session: number;
  avg: Partial<Record<SignalKey, number>>;
  mn: Partial<Record<SignalKey, number>>;
  mx: Partial<Record<SignalKey, number>>;
};

export type SessionSpan = { start: number; end: number; name: string; imp: boolean };

export type HistorySlice = {
  points: HistPoint[];
  sessions: SessionSpan[];
  unassigned: number;
  rows: number;
  imported: number;
};

function pointFromSample(s: Sample): HistPoint {
  const avg: Partial<Record<SignalKey, number>> = {};
  const mn: Partial<Record<SignalKey, number>> = {};
  const mx: Partial<Record<SignalKey, number>> = {};
  for (const [field, key] of Object.entries(SIGNAL_OF)) {
    const v = (s as unknown as Record<string, unknown>)[field];
    if (typeof v !== "number") continue;
    avg[key] = v;
    mn[key] = v;
    mx[key] = v;
  }
  return { t: s.t, n: 1, imp: s.src === "import", session: s.s || 0, avg, mn, mx };
}

function pointFromRollup(r: Rollup, fallback: number): HistPoint {
  const t = typeof r.t0 === "number" ? r.t0 : fallback;
  const avg: Partial<Record<SignalKey, number>> = {};
  const mn: Partial<Record<SignalKey, number>> = {};
  const mx: Partial<Record<SignalKey, number>> = {};
  const n = r.n || 1;
  for (const [field, st] of Object.entries(r.ch ?? {})) {
    const k = SIGNAL_OF[field];
    if (!k) continue;
    avg[k] = st.sm / n;
    mn[k] = st.mn;
    mx[k] = st.mx;
  }
  return { t, n, imp: (r.imp ?? 0) > 0, session: 0, avg, mn, mx };
}

function mergePoints(bin: HistPoint[]): HistPoint {
  const total = bin.reduce((n, p) => n + p.n, 0) || bin.length;
  const avg: Partial<Record<SignalKey, number>> = {};
  const mn: Partial<Record<SignalKey, number>> = {};
  const mx: Partial<Record<SignalKey, number>> = {};
  for (const p of bin) {
    for (const [k, v] of Object.entries(p.avg)) {
      const key = k as SignalKey;
      const weight = p.n;
      avg[key] = ((avg[key] ?? 0) * (total - weight) + v * weight) / total;
    }
    for (const [k, v] of Object.entries(p.mn)) {
      const key = k as SignalKey;
      mn[key] = mn[key] === undefined ? v : Math.min(mn[key]!, v);
    }
    for (const [k, v] of Object.entries(p.mx)) {
      const key = k as SignalKey;
      mx[key] = mx[key] === undefined ? v : Math.max(mx[key]!, v);
    }
  }
  return {
    t: bin.reduce((sum, p) => sum + p.t, 0) / bin.length,
    n: total,
    imp: bin.some((p) => p.imp),
    session: bin[0].session,
    avg,
    mn,
    mx,
  };
}

function downsample(points: HistPoint[], max: number): HistPoint[] {
  if (points.length <= max) return points;
  const t0 = points[0].t;
  const t1 = points[points.length - 1].t;
  const width = Math.max(1, (t1 - t0) / max);
  const bins: HistPoint[][] = Array.from({ length: max }, () => []);
  for (const p of points) {
    const i = Math.min(max - 1, Math.max(0, Math.floor((p.t - t0) / width)));
    bins[i].push(p);
  }
  return bins.filter((b) => b.length > 0).map(mergePoints);
}

async function readSessions(workerKey: string, from: number, to: number): Promise<SessionSpan[]> {
  const snap = await get(ref(db, `${HISTORY_ROOT}/${workerKey}/sessions`));
  const val = snap.val() as Record<string, { start?: number; end?: number; name?: string; imp?: number }> | null;
  if (!val) return [];
  return Object.values(val)
    .filter((s) => s && typeof s.start === "number")
    .map((s) => ({
      start: s.start as number,
      end: typeof s.end === "number" ? s.end : (s.start as number),
      name: s.name ?? "",
      imp: (s.imp ?? 0) > 0,
    }))
    .filter((s) => s.end >= from && s.start <= to)
    .sort((a, b) => a.start - b.start);
}

async function countUnassigned(range: (typeof RANGES)[number], from: number, now: number): Promise<number> {
  const base = `${HISTORY_ROOT}/${UNASSIGNED}`;
  if (range.bucket === "raw") {
    const days = dayKeysBetween(from, now);
    const snaps = await Promise.all(days.map((d) => get(ref(db, `${base}/raw/${d}`))));
    let n = 0;
    for (const snap of snaps) {
      const val = snap.val() as Record<string, Sample> | null;
      if (!val) continue;
      for (const s of Object.values(val)) {
        if (s && typeof s.t === "number" && s.t >= from) n += 1;
      }
    }
    return n;
  }
  const snap = await get(ref(db, `${base}/day`));
  const val = snap.val() as Record<string, Rollup> | null;
  if (!val) return 0;
  let n = 0;
  for (const r of Object.values(val)) {
    const t = typeof r.t0 === "number" ? r.t0 : 0;
    if (t >= from - 86400e3) n += r.n ?? 0;
  }
  return n;
}

export async function readHistory(workerKey: string, rangeKey: RangeKey): Promise<HistorySlice> {
  const range = RANGES.find((r) => r.key === rangeKey) ?? RANGES[1];
  const now = Date.now();
  const from = now - range.ms;
  const base = `${HISTORY_ROOT}/${workerKey}`;
  let points: HistPoint[] = [];

  if (range.bucket === "raw") {
    const days = dayKeysBetween(from, now);
    const snaps = await Promise.all(days.map((d) => get(ref(db, `${base}/raw/${d}`))));
    for (const snap of snaps) {
      const val = snap.val() as Record<string, Sample> | null;
      if (!val) continue;
      for (const s of Object.values(val)) {
        if (!s || typeof s.t !== "number" || s.t < from) continue;
        points.push(pointFromSample(s));
      }
    }
  } else if (range.bucket === "hour") {
    const days = dayKeysBetween(from, now);
    const snaps = await Promise.all(days.map((d) => get(ref(db, `${base}/hour/${d}`))));
    for (const snap of snaps) {
      const val = snap.val() as Record<string, Rollup> | null;
      if (!val) continue;
      for (const r of Object.values(val)) {
        const t = typeof r.t0 === "number" ? r.t0 : 0;
        if (!t || t < from - 3600e3 || t > now + 3600e3) continue;
        points.push(pointFromRollup(r, t));
      }
    }
  } else {
    const snap = await get(ref(db, `${base}/day`));
    const val = snap.val() as Record<string, Rollup> | null;
    if (val) {
      for (const r of Object.values(val)) {
        const t = typeof r.t0 === "number" ? r.t0 : 0;
        if (!t || t < from - 86400e3) continue;
        points.push(pointFromRollup(r, t));
      }
    }
  }

  points.sort((a, b) => a.t - b.t);
  points = downsample(points, range.maxPoints);
  const [sessions, unassigned] = await Promise.all([
    readSessions(workerKey, from, now),
    countUnassigned(range, from, now),
  ]);

  return {
    points,
    sessions,
    unassigned,
    rows: points.reduce((n, p) => n + p.n, 0),
    imported: points.filter((p) => p.imp).length,
  };
}

/** Delete raw day buckets older than RAW_KEEP_DAYS. Rollups are kept. */
export async function pruneRaw(workerKeys: string[]): Promise<void> {
  const now = Date.now();
  const stale = dayKeysBetween(now - 60 * 86400e3, now - RAW_KEEP_DAYS * 86400e3);
  for (const worker of workerKeys) {
    for (const dk of stale) {
      const snap = await get(ref(db, `${HISTORY_ROOT}/${worker}/raw/${dk}`));
      if (snap.exists()) await set(ref(db, `${HISTORY_ROOT}/${worker}/raw/${dk}`), null);
    }
  }
}
