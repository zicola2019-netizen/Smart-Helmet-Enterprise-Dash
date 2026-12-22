// One clock for the whole app. Day and hour buckets are keyed in Cairo time on both
// the browser and the server, so a row archived by /api/archive lands in the same
// bucket the dashboard reads, whatever timezone the machine running it is in.
export const TZ = "Africa/Cairo";

type Parts = { y: string; m: string; d: string; hh: string; mm: string };

const formatters = new Map<string, Intl.DateTimeFormat>();

function parts(ms: number): Parts {
  let f = formatters.get(TZ);
  if (!f) {
    f = new Intl.DateTimeFormat("en-GB", {
      timeZone: TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    });
    formatters.set(TZ, f);
  }
  const out: Record<string, string> = {};
  for (const p of f.formatToParts(new Date(ms))) {
    if (p.type !== "literal") out[p.type] = p.value;
  }
  return {
    y: out.year ?? "1970",
    m: out.month ?? "01",
    d: out.day ?? "01",
    hh: out.hour === "24" ? "00" : out.hour ?? "00",
    mm: out.minute ?? "00",
  };
}

export function dayKey(ms: number): string {
  const p = parts(ms);
  return `${p.y}-${p.m}-${p.d}`;
}

export function hourKey(ms: number): string {
  return parts(ms).hh;
}

export function minuteKey(ms: number): string {
  const p = parts(ms);
  return `${p.hh}${p.mm}`;
}

/** Every day key the window touches, oldest first. */
export function dayKeysBetween(fromMs: number, toMs: number): string[] {
  const keys: string[] = [];
  const step = 3 * 3600e3;
  for (let t = fromMs; t <= toMs; t += step) {
    const k = dayKey(t);
    if (keys[keys.length - 1] !== k) keys.push(k);
  }
  const last = dayKey(toMs);
  if (keys[keys.length - 1] !== last) keys.push(last);
  return keys;
}
