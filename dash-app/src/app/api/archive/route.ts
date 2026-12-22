import { NextResponse } from "next/server";
import { dayKey, hourKey, minuteKey } from "@/lib/time";

// One archived row, written by whatever pings this route.
//
// The dashboard archives while it is open. This route is the no-reflash way to get
// history around the clock: point any scheduler (cron-job.org, a GitHub Action, a
// phone shortcut) at /api/archive once a minute and the same rows appear.
//
// It writes through exactly the same shape the browser writes, so a row from here and
// a row from an open tab are indistinguishable in the charts.
//
// Guard: the board's own uptime_ms must have moved since the last archived row. A
// board that stopped sending cannot leave a flat line of identical rows behind it.


const DB = "https://smart-helmet-enterprise-default-rtdb.firebaseio.com";
const HISTORY_ROOT = "helmet_history";
const UNASSIGNED = "unassigned";

const FIELD: Record<string, string> = {
  temperature: "temp",
  humidity: "hum",
  gas: "gas",
  heart_rate: "hr",
  spo2: "spo2",
  acc_mag: "acc",
  gyro_mag: "gyro",
};

type Stat = { mn: number; mx: number; sm: number };
type Rollup = { n: number; t0?: number; imp?: number; fl?: number; ch: Record<string, Stat> };

async function readJson(path: string): Promise<unknown> {
  const res = await fetch(`${DB}/${path}.json`, { cache: "no-store" });
  if (!res.ok) throw new Error(`read ${path}: HTTP ${res.status}`);
  return res.json();
}

async function putJson(path: string, body: unknown): Promise<void> {
  const res = await fetch(`${DB}/${path}.json`, {
    method: "PUT",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`write ${path}: HTTP ${res.status}`);
}

function addToRollup(cur: unknown, sample: Record<string, unknown>): Rollup {
  const node: Rollup = cur && typeof cur === "object" ? { ...(cur as Rollup) } : { n: 0, ch: {} };
  node.n = (node.n ?? 0) + 1;
  if (typeof node.t0 !== "number") node.t0 = Number(sample.t);
  if (sample.fall) node.fl = (node.fl ?? 0) + 1;
  const ch: Record<string, Stat> = { ...(node.ch ?? {}) };
  for (const [key, st] of Object.entries(ch)) ch[key] = { ...st };
  for (const [field, short] of Object.entries(FIELD)) {
    const v = sample[short];
    if (typeof v !== "number") continue;
    const prev = ch[short];
    ch[short] = prev
      ? { mn: Math.min(prev.mn, v), mx: Math.max(prev.mx, v), sm: prev.sm + v }
      : { mn: v, mx: v, sm: v };
  }
  node.ch = ch;
  return node;
}

async function archive(dry: boolean) {
  try {
    const live = (await readJson("helmet_data")) as Record<string, unknown> | null;
    if (!live) return NextResponse.json({ archived: false, reason: "helmet_data is empty" });
    if (live.sim) return NextResponse.json({ archived: false, reason: "payload is from the bench simulator" });

    const t = Date.now();
    const session = (await readJson("helmet_workers/_session").catch(() => null)) as
      | { workerId?: string; name?: string; startedAt?: number }
      | null;
    const worker = session?.workerId ?? UNASSIGNED;
    const base = `${HISTORY_ROOT}/${worker}`;
    const dk = dayKey(t);

    const sample: Record<string, unknown> = {
      t,
      s: session?.startedAt ?? 0,
      d: String(live.device_id ?? "unknown"),
      u: Number(live.uptime_ms ?? 0) || 0,
    };
    let any = false;
    for (const [field, short] of Object.entries(FIELD)) {
      const raw = live[field];
      if (raw === undefined || raw === null || raw === "") continue;
      const v = Number(raw);
      if (!Number.isFinite(v) || (short === "hr" || short === "spo2") && v <= 0) continue;
      sample[short] = Math.round(v * 100) / 100;
      any = true;
    }
    if (!any) return NextResponse.json({ archived: false, reason: "no numeric signal in the payload" });
    sample.fall = live.fall ? 1 : 0;

    // same snapshot as the last archived row -> nothing new happened
    const today = (await readJson(`${base}/raw/${dk}`).catch(() => null)) as Record<string, { t: number; u: number }> | null;
    if (today) {
      const rows = Object.values(today).filter((r) => r && typeof r.t === "number");
      rows.sort((a, b) => b.t - a.t);
      const last = rows[0];
      if (last && last.u && last.u === sample.u) {
        return NextResponse.json({ archived: false, reason: "the board has not sent a new reading since the last row" });
      }
      const minute = minuteKey(t);
      if (today[minute]) {
        return NextResponse.json({ archived: false, reason: "this minute already has a row" });
      }
    }

    if (dry) {
      return NextResponse.json({ archived: false, dry_run: true, would_archive: sample, worker });
    }

    await putJson(`${base}/raw/${dk}/${minuteKey(t)}`, sample);
    const hour = (await readJson(`${base}/hour/${dk}/${hourKey(t)}`).catch(() => null)) as Rollup | null;
    await putJson(`${base}/hour/${dk}/${hourKey(t)}`, addToRollup(hour, sample));
    const day = (await readJson(`${base}/day/${dk}`).catch(() => null)) as Rollup | null;
    await putJson(`${base}/day/${dk}`, addToRollup(day, sample));
    if (session?.startedAt) {
      const sessions = (await readJson(`${base}/sessions`).catch(() => null)) as Record<string, unknown> | null;
      await putJson(`${base}/sessions/${session.startedAt}`, {
        ...(sessions?.[String(session.startedAt)] ?? {}),
        start: session.startedAt,
        end: t,
        name: session.name ?? "",
      });
    }

    return NextResponse.json({ archived: true, worker, session: session?.name ?? null, t, device: sample.d });
  } catch (err) {
    return NextResponse.json(
      { archived: false, reason: err instanceof Error ? err.message : "unknown error" },
      { status: 500 }
    );
  }
}

export async function GET(request: Request) {
  const dry = new URL(request.url).searchParams.has("dry");
  return archive(dry);
}

export async function POST(request: Request) {
  const dry = new URL(request.url).searchParams.has("dry");
  return archive(dry);
}
