// Single source of truth for every reading and every safety rule in the dashboard.
//
// The board Mina wired publishes eight signals and nothing else:
//   DHT22    -> temperature, humidity
//   MQ-135   -> gas
//   MPU6050  -> acc_mag, gyro_mag, fall
//   MAX30102 -> heart_rate, spo2 (only while a finger is on the sensor)
//
// Distance, light and noise are not on this hardware, so they are not channels:
// no card, no rule, no history row. A signal the board cannot produce must not sit
// on screen as "no data" - it simply is not part of this design.
//
// The one channel that genuinely disappears is heart rate / SpO2: the MAX30102 only
// reports while a finger rests on it, so a missing reading there is a real state and
// the UI says exactly that instead of a generic NO DATA.

export type Band = "ok" | "warning" | "danger";

export type HelmetData = {
  temperature: number;
  humidity: number;
  gas: number;
  heart_rate: number;
  spo2: number;
  fall: boolean;
  worn: boolean;
  acc_mag?: number;
  gyro_mag?: number;
  danger?: boolean;
  reasons?: string;
  device_id?: string;
  uptime_ms?: number;
  ai_class?: string;
  ai_inference_us?: number;
  ai_green?: number;
  ai_yellow?: number;
  ai_red?: number;
  help_requested?: boolean;
  gas_raw?: number;
  // Retired channels from the old ten-channel build. Kept optional so older payloads
  // and the bench simulator still type-check; nothing reads them any more.
  distance?: number;
  light?: number;
  noise?: number;
  sim?: boolean;
};

export const SIGNAL_KEYS = [
  "temperature",
  "humidity",
  "gas",
  "heart",
  "spo2",
  "acc",
  "gyro",
  "fall",
] as const;

export type SignalKey = (typeof SIGNAL_KEYS)[number];
// Old name, kept so the model panel keeps compiling.
export type ChannelKey = SignalKey;

export type ChartBand = { from: number | null; to: number | null; level: "warning" | "danger" };

export type Signal = {
  key: SignalKey;
  label: string;
  labelAr: string;
  unit: string;
  source: string;
  order: number;
  /** enters the rule engine, the score and the alert list */
  scored: boolean;
  /** has a meaningful time series (a boolean flag does not) */
  chartable: boolean;
  weight: { warning: number; danger: number };
  read: (d: HelmetData) => number | null;
  format: (v: number) => string;
  band: (v: number) => Band;
  message: (v: number) => string;
  messageAr: (v: number) => string;
  recommendationAr: (v: number) => string;
  /** shaded zones drawn on the history chart, from the same numbers as the rules */
  bands: ChartBand[];
  /** default y-axis for the history chart, widened when a reading leaves it */
  domain: [number, number];
};

const num = (v: unknown): number | null => {
  if (v === undefined || v === null || v === "") return null;
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? n : null;
};

const one = (v: number) => (Math.round(v * 10) / 10).toFixed(1);
const int = (v: number) => String(Math.round(v));

export const SIGNALS: Signal[] = [
  {
    key: "temperature",
    label: "Temperature",
    labelAr: "درجة الحرارة",
    unit: "°C",
    source: "DHT22 · GPIO 4",
    order: 3,
    scored: true,
    chartable: true,
    weight: { warning: 8, danger: 20 },
    read: (d) => num(d.temperature),
    format: one,
    band: (v) => (v > 40 ? "danger" : v > 35 ? "warning" : "ok"),
    message: (v) => `High temperature ${one(v)} C`,
    messageAr: (v) => `درجة الحرارة ${one(v)} C`,
    recommendationAr: () => "أخذ استراحة في مكان بارد وشرب مياه.",
    bands: [
      { from: 35, to: 40, level: "warning" },
      { from: 40, to: null, level: "danger" },
    ],
    domain: [10, 50],
  },
  {
    key: "humidity",
    label: "Humidity",
    labelAr: "الرطوبة",
    unit: "%",
    source: "DHT22 · GPIO 4",
    order: 4,
    scored: true,
    chartable: true,
    weight: { warning: 4, danger: 8 },
    read: (d) => num(d.humidity),
    format: one,
    band: (v) => (v < 15 || v > 85 ? "danger" : v < 25 || v > 70 ? "warning" : "ok"),
    message: (v) => `Humidity ${one(v)} %`,
    messageAr: (v) => `الرطوبة ${one(v)} %`,
    recommendationAr: () => "ضبط التهوية أو أخذ راحة من الجو الحالي.",
    bands: [
      { from: null, to: 15, level: "danger" },
      { from: 15, to: 25, level: "warning" },
      { from: 70, to: 85, level: "warning" },
      { from: 85, to: null, level: "danger" },
    ],
    domain: [0, 100],
  },
  {
    key: "gas",
    label: "Gas",
    labelAr: "الغاز",
    unit: "ppm",
    source: "MQ-135 · GPIO 34",
    order: 1,
    scored: true,
    chartable: true,
    weight: { warning: 20, danger: 30 },
    read: (d) => num(d.gas),
    format: int,
    band: (v) => (v > 300 ? "danger" : v > 200 ? "warning" : "ok"),
    message: (v) => `Gas level ${int(v)} ppm`,
    messageAr: (v) => `مستوى الغاز ${int(v)} ppm`,
    recommendationAr: () => "إخلاء المنطقة وتشغيل التهوية فوراً.",
    bands: [
      { from: 200, to: 300, level: "warning" },
      { from: 300, to: null, level: "danger" },
    ],
    domain: [0, 400],
  },
  {
    key: "heart",
    label: "Heart rate",
    labelAr: "نبض القلب",
    unit: "bpm",
    source: "MAX30102 · I2C 21/22",
    order: 2,
    scored: true,
    chartable: true,
    weight: { warning: 8, danger: 20 },
    read: (d) => {
      const v = num(d.heart_rate);
      return v !== null && v > 0 ? v : null;
    },
    format: int,
    band: (v) => (v < 40 || v > 140 ? "danger" : v < 50 || v > 120 ? "warning" : "ok"),
    message: (v) => `Heart rate ${int(v)} bpm`,
    messageAr: (v) => `نبض القلب ${int(v)} bpm`,
    recommendationAr: () => "إيقاف المجهود وأخذ راحة ومراقبة النبض، وطلب مساعدة طبية لو استمر.",
    bands: [
      { from: null, to: 40, level: "danger" },
      { from: 40, to: 50, level: "warning" },
      { from: 120, to: 140, level: "warning" },
      { from: 140, to: null, level: "danger" },
    ],
    domain: [40, 160],
  },
  {
    key: "spo2",
    label: "Blood oxygen",
    labelAr: "أكسجين الدم",
    unit: "%",
    source: "MAX30102 · I2C 21/22",
    order: 5,
    scored: true,
    chartable: true,
    weight: { warning: 10, danger: 25 },
    read: (d) => {
      const v = num(d.spo2);
      return v !== null && v > 0 ? v : null;
    },
    format: int,
    band: (v) => (v <= 90 ? "danger" : v <= 94 ? "warning" : "ok"),
    message: (v) => `Low blood oxygen ${int(v)}%`,
    messageAr: (v) => `أكسجين الدم ${int(v)}%`,
    recommendationAr: () => "الجلوس في مكان جيد التهوية واستدعاء المساعدة الطبية.",
    bands: [
      { from: null, to: 90, level: "danger" },
      { from: 90, to: 94, level: "warning" },
    ],
    domain: [85, 100],
  },
  {
    key: "acc",
    label: "Acceleration",
    labelAr: "العجلة",
    unit: "g",
    source: "MPU6050 · I2C 21/22",
    order: 6,
    scored: false,
    chartable: true,
    weight: { warning: 0, danger: 0 },
    read: (d) => num(d.acc_mag),
    format: (v) => (Math.round(v * 100) / 100).toFixed(2),
    band: () => "ok",
    message: (v) => `Acceleration ${(Math.round(v * 100) / 100).toFixed(2)} g`,
    messageAr: (v) => `العجلة ${(Math.round(v * 100) / 100).toFixed(2)} g`,
    recommendationAr: () => "",
    bands: [],
    domain: [0, 4],
  },
  {
    key: "gyro",
    label: "Gyroscope",
    labelAr: "الجيروسكوب",
    unit: "°/s",
    source: "MPU6050 · I2C 21/22",
    order: 7,
    scored: false,
    chartable: true,
    weight: { warning: 0, danger: 0 },
    read: (d) => num(d.gyro_mag),
    format: one,
    band: () => "ok",
    message: (v) => `Rotation ${one(v)} deg/s`,
    messageAr: (v) => `الدوران ${one(v)} deg/s`,
    recommendationAr: () => "",
    bands: [],
    domain: [0, 120],
  },
  {
    key: "fall",
    label: "Fall",
    labelAr: "السقوط",
    unit: "",
    source: "MPU6050 · impact + orientation",
    order: 0,
    scored: true,
    chartable: false,
    weight: { warning: 0, danger: 40 },
    read: (d) => (typeof d.fall === "boolean" ? (d.fall ? 1 : 0) : null),
    format: (v) => (v ? "DETECTED" : "SECURE"),
    band: (v) => (v ? "danger" : "ok"),
    message: () => "Worker fall detected",
    messageAr: () => "تم رصد سقوط للعامل",
    recommendationAr: () => "التأكد من حالة العامل فوراً وإرسال موقع الحادث.",
    bands: [],
    domain: [0, 1],
  },
];

export const SIGNAL_BY_KEY: Record<SignalKey, Signal> = SIGNALS.reduce(
  (acc, s) => {
    acc[s.key] = s;
    return acc;
  },
  {} as Record<SignalKey, Signal>
);

// Human-readable limits, shown under the sliders on the bench simulator and in the
// hardware table. The numbers themselves live in the band() functions above, so there
// is one place that decides.
export const THRESHOLDS: Record<SignalKey, { warning: string; danger: string; basis: string }> = {
  temperature: { warning: "> 35 C", danger: "> 40 C", basis: "heat-stress guidance for working environments" },
  humidity: { warning: "< 25 % or > 70 %", danger: "< 15 % or > 85 %", basis: "comfort/safety band for a worn helmet" },
  gas: { warning: "> 200 ppm", danger: "> 300 ppm", basis: "MQ-135 combustible-gas scale used by this prototype" },
  heart: { warning: "< 50 or > 120 bpm", danger: "< 40 or > 140 bpm", basis: "resting 60-100, sustained work 100-120" },
  spo2: { warning: "91-94 %", danger: "<= 90 %", basis: "pulse-oximeter clinical bands" },
  acc: { warning: "-", danger: "-", basis: "motion magnitude, the model input; the fall flag carries the rule" },
  gyro: { warning: "-", danger: "-", basis: "rotation magnitude, the model input" },
  fall: { warning: "-", danger: "accelerometer reports a fall", basis: "MPU6050 impact + orientation change" },
};

// Which signals are monitored while the helmet is off the head. Everything except
// the fall flag is measuring a helmet on a bench in that state, so it is paused
// rather than scored.
const PAUSED_WHEN_OFF: SignalKey[] = ["temperature", "humidity", "gas", "heart", "spo2"];

export type PresentMap = Partial<Record<SignalKey, boolean>>;

export type SignalResult = {
  channel: Signal;
  value: number | null;
  display: string;
  band: Band;
  rawBand: Band;
  paused: boolean;
  present: boolean;
  message: string;
  messageAr: string;
};

export type Evaluation = {
  results: SignalResult[];
  active: SignalResult[];
  dangers: SignalResult[];
  warnings: SignalResult[];
  pausedResults: SignalResult[];
  missingResults: SignalResult[];
  reporting: number;
  total: number;
  isPartial: boolean;
  worst: SignalResult | null;
  level: Band;
  score: number;
  isPaused: boolean;
};

export function evaluate(d: HelmetData, present?: PresentMap): Evaluation {
  const isPaused = d.worn === false;

  const results: SignalResult[] = SIGNALS.map((channel) => {
    const v = channel.read(d);
    const present0 = v !== null && (present ? present[channel.key] !== false : true);
    const rawBand: Band = present0 && v !== null ? channel.band(v) : "ok";
    const paused = isPaused && PAUSED_WHEN_OFF.includes(channel.key);
    return {
      channel,
      value: v,
      display: v === null ? "NO READING" : channel.format(v),
      band: paused ? "ok" : rawBand,
      rawBand,
      paused,
      present: present0,
      message: v === null ? `${channel.label} has no reading` : channel.message(v),
      messageAr: v === null ? `${channel.labelAr}: لا قراءة` : channel.messageAr(v),
    };
  });

  const pausedResults = results.filter((r) => r.paused);
  const missingResults = results.filter((r) => !r.present);
  // A signal with no reading is not evidence either way: it never enters the
  // out-of-limits count, the worst-channel field or the score.
  const active = results.filter((r) => r.present && r.channel.scored && r.band !== "ok");
  const dangers = active.filter((r) => r.band === "danger");
  const warnings = active.filter((r) => r.band === "warning");
  const worst = dangers[0] ?? warnings[0] ?? null;
  const level: Band = dangers.length ? "danger" : warnings.length ? "warning" : "ok";

  let score = 100;
  for (const r of active) {
    score -= r.band === "danger" ? r.channel.weight.danger : r.channel.weight.warning;
  }
  if (dangers.length) score = Math.min(score, 60);
  else if (warnings.length) score = Math.min(score, 85);

  const total = SIGNALS.length;

  return {
    results,
    active,
    dangers,
    warnings,
    pausedResults,
    missingResults,
    reporting: results.filter((r) => r.present).length,
    total,
    isPartial: missingResults.length > 0,
    worst,
    level,
    score: Math.max(0, Math.min(100, score)),
    isPaused,
  };
}

export function reasonText(ev: Evaluation): string {
  if (ev.isPaused) return "Helmet is not being worn - readings paused";
  if (ev.dangers.length === 0 && ev.warnings.length === 0) return "All parameters within limits";
  return [...ev.dangers, ...ev.warnings].map((r) => r.message).join("; ");
}

export type LimitCounts = { danger: number; warning: number; total: number };

export function countLimits(ev: Evaluation): LimitCounts {
  return { danger: ev.dangers.length, warning: ev.warnings.length, total: ev.active.length };
}

export function limitLabel(ev: Evaluation): string {
  const c = countLimits(ev);
  if (c.total === 0) return "0 outside limits";
  const parts: string[] = [];
  if (c.danger) parts.push(`${c.danger} danger`);
  if (c.warning) parts.push(`${c.warning} warning`);
  return `${c.total} outside limits (${parts.join(" · ")})`;
}

// What this board actually has, for the hardware note under the signal grid.
export const HARDWARE_NOTES = [
  "DHT22 on GPIO 4: temperature and humidity.",
  "MQ-135 on GPIO 34: gas.",
  "MPU6050 on I2C 21/22: acceleration, gyro and the derived fall flag.",
  "MAX30102 on the same I2C: heart rate and SpO2, only while a finger is on it.",
  "No switch is fitted for helmet-worn, so the firmware publishes worn = true by default and this dashboard does not score it.",
  "Distance, light and noise are not on this board, so they are not channels here.",
];
