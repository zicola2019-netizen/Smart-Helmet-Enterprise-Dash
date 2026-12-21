// Single source of truth for every safety rule in the dashboard.
// Every surface (status strip, alert banner, hero card, sensor matrix, 3D tags,
// safety report and the WhatsApp SOS text) evaluates readings through this file,
// so no two screens can disagree.

export type Band = "ok" | "warning" | "danger";

export type HelmetData = {
  temperature: number;
  humidity: number;
  gas: number;
  heart_rate: number;
  spo2: number;
  distance: number;
  light: number;
  noise: number;
  fall: boolean;
  worn: boolean;
  // Raw MPU6050 magnitudes. The rule engine scores `fall` from the sketch's own decision;
  // these two exist because the trained model takes them as inputs, and the firmware
  // publishes them alongside the ten scored channels.
  acc_mag?: number;
  gyro_mag?: number;
  // the device also publishes its own flags; they are shown as a secondary note only
  danger?: boolean;
  reasons?: string;
};

export type ChannelKey =
  | "fall"
  | "worn"
  | "gas"
  | "spo2"
  | "heart"
  | "temperature"
  | "distance"
  | "noise"
  | "light"
  | "humidity";

export type Channel = {
  key: ChannelKey;
  label: string;
  labelAr: string;
  unit: string;
  order: number; // precedence inside the same band
  weight: { warning: number; danger: number };
  value: (d: HelmetData) => string | number;
  band: (d: HelmetData) => Band;
  message: (d: HelmetData) => string; // computed reason, English
  messageAr: (d: HelmetData) => string;
  recommendationAr: (d: HelmetData) => string;
};

const num = (v: unknown) => (typeof v === "number" && isFinite(v) ? v : Number(v) || 0);

// Thresholds, in the order they appear on screen.
// Defensible references are noted per channel so they can be defended in the defense.
export const THRESHOLDS: Record<
  ChannelKey,
  { warning: string; danger: string; basis: string }
> = {
  fall: { warning: "-", danger: "accelerometer reports a fall", basis: "MPU6050 impact + orientation change" },
  worn: { warning: "-", danger: "helmet not on head", basis: "worn switch on the helmet" },
  gas: { warning: "> 200 ppm", danger: "> 300 ppm", basis: "MQ-2 combustible-gas scale used by the prototype" },
  spo2: { warning: "91-94 %", danger: "<= 90 %", basis: "pulse-oximeter clinical bands" },
  heart: { warning: "< 50 or > 120 bpm", danger: "< 40 or > 140 bpm", basis: "resting 60-100, sustained work 100-120, >140 sustained is an emergency" },
  temperature: { warning: "> 35 C", danger: "> 40 C", basis: "heat-stress guidance for working environments (ACGIH action level)" },
  distance: { warning: "< 150 cm", danger: "< 100 cm", basis: "proximity warning for moving plant" },
  noise: { warning: "> 85 dB", danger: "> 95 dB", basis: "85 dB is the 8-hour action level, 95 dB is a short-exposure limit" },
  light: { warning: "< 50 lux", danger: "< 20 lux", basis: "below ~50 lux the work area is under-lit" },
  humidity: { warning: "< 25 % or > 70 %", danger: "< 15 % or > 85 %", basis: "comfort/safety band; dry air raises static risk, humid air fogs the visor" },
};

export const CHANNELS: Channel[] = [
  {
    key: "fall",
    label: "Fall",
    labelAr: "السقوط",
    unit: "",
    order: 1,
    weight: { warning: 0, danger: 40 },
    value: (d) => (d.fall ? "DETECTED" : "SECURE"),
    band: (d) => (d.fall ? "danger" : "ok"),
    message: () => "Worker fall detected",
    messageAr: () => "تم رصد سقوط للعامل",
    recommendationAr: () => "التأكد من حالة العامل فوراً وإرسال موقع الحادث.",
  },
  {
    key: "worn",
    label: "Helmet worn",
    labelAr: "ارتداء الخوذة",
    unit: "",
    order: 2,
    weight: { warning: 0, danger: 10 },
    value: (d) => (d.worn ? "YES" : "NO"),
    band: (d) => (d.worn === false ? "danger" : "ok"),
    message: () => "Helmet is not being worn",
    messageAr: () => "الخوذة غير مرتدية",
    recommendationAr: () => "ارتداء الخوذة قبل استكمال العمل.",
  },
  {
    key: "gas",
    label: "Gas",
    labelAr: "الغاز",
    unit: "ppm",
    order: 3,
    weight: { warning: 20, danger: 30 },
    value: (d) => num(d.gas),
    band: (d) => (num(d.gas) > 300 ? "danger" : num(d.gas) > 200 ? "warning" : "ok"),
    message: (d) => `Gas level ${num(d.gas)} ppm`,
    messageAr: (d) => `مستوى الغاز ${num(d.gas)} ppm`,
    recommendationAr: () => "إخلاء المنطقة وتشغيل التهوية فوراً.",
  },
  {
    key: "spo2",
    label: "Blood oxygen",
    labelAr: "أكسجين الدم",
    unit: "%",
    order: 4,
    weight: { warning: 10, danger: 25 },
    value: (d) => num(d.spo2),
    band: (d) => {
      const v = num(d.spo2);
      if (v <= 0) return "ok";
      return v <= 90 ? "danger" : v <= 94 ? "warning" : "ok";
    },
    message: (d) => `Low blood oxygen ${num(d.spo2)}%`,
    messageAr: (d) => `أكسجين الدم ${num(d.spo2)}%`,
    recommendationAr: () => "الجلوس في مكان جيد التهوية واستدعاء المساعدة الطبية.",
  },
  {
    key: "heart",
    label: "Heart rate",
    labelAr: "نبض القلب",
    unit: "bpm",
    order: 5,
    weight: { warning: 8, danger: 20 },
    value: (d) => num(d.heart_rate),
    band: (d) => {
      const v = num(d.heart_rate);
      if (v <= 0) return "ok";
      if (v < 40 || v > 140) return "danger";
      if (v < 50 || v > 120) return "warning";
      return "ok";
    },
    message: (d) => `Heart rate ${num(d.heart_rate)} bpm`,
    messageAr: (d) => `نبض القلب ${num(d.heart_rate)} bpm`,
    recommendationAr: () => "إيقاف المجهود وأخذ راحة ومراقبة النبض، وطلب مساعدة طبية لو استمر.",
  },
  {
    key: "temperature",
    label: "Temperature",
    labelAr: "درجة الحرارة",
    unit: "°C",
    order: 6,
    weight: { warning: 8, danger: 20 },
    value: (d) => num(d.temperature),
    band: (d) => (num(d.temperature) > 40 ? "danger" : num(d.temperature) > 35 ? "warning" : "ok"),
    message: (d) => `High temperature ${num(d.temperature)} C`,
    messageAr: (d) => `درجة الحرارة ${num(d.temperature)} C`,
    recommendationAr: () => "أخذ استراحة في مكان بارد وشرب مياه.",
  },
  {
    key: "distance",
    label: "Distance",
    labelAr: "المسافة",
    unit: "cm",
    order: 7,
    weight: { warning: 6, danger: 15 },
    value: (d) => num(d.distance),
    band: (d) => {
      const v = num(d.distance);
      if (v <= 0) return "ok";
      return v < 100 ? "danger" : v < 150 ? "warning" : "ok";
    },
    message: (d) => `Obstacle at ${num(d.distance)} cm`,
    messageAr: (d) => `عائق على مسافة ${num(d.distance)} cm`,
    recommendationAr: () => "الابتعاد عن المعدات أو العوائق فوراً.",
  },
  {
    key: "noise",
    label: "Noise",
    labelAr: "الضوضاء",
    unit: "dB",
    order: 8,
    weight: { warning: 5, danger: 12 },
    value: (d) => num(d.noise),
    band: (d) => (num(d.noise) > 95 ? "danger" : num(d.noise) > 85 ? "warning" : "ok"),
    message: (d) => `Noise ${num(d.noise)} dB`,
    messageAr: (d) => `الضوضاء ${num(d.noise)} dB`,
    recommendationAr: () => "استخدام واقي سمع أو تقليل مدة التعرض للضوضاء.",
  },
  {
    key: "light",
    label: "Light",
    labelAr: "الإضاءة",
    unit: "lux",
    order: 9,
    weight: { warning: 5, danger: 10 },
    value: (d) => num(d.light),
    band: (d) => {
      const v = num(d.light);
      if (v <= 0) return "ok";
      return v < 20 ? "danger" : v < 50 ? "warning" : "ok";
    },
    message: (d) => `Low light ${num(d.light)} lux`,
    messageAr: (d) => `الإضاءة منخفضة ${num(d.light)} lux`,
    recommendationAr: () => "تشغيل إضاءة إضافية قبل استكمال العمل.",
  },
  {
    key: "humidity",
    label: "Humidity",
    labelAr: "الرطوبة",
    unit: "%",
    order: 10,
    weight: { warning: 4, danger: 8 },
    value: (d) => num(d.humidity),
    band: (d) => {
      const v = num(d.humidity);
      if (v <= 0) return "ok";
      return v < 15 || v > 85 ? "danger" : v < 25 || v > 70 ? "warning" : "ok";
    },
    message: (d) => `Humidity ${num(d.humidity)} %`,
    messageAr: (d) => `الرطوبة ${num(d.humidity)} %`,
    recommendationAr: () => "ضبط التهوية أو أخذ راحة من الجو الحالي.",
  },
];

export type ChannelResult = {
  channel: Channel;
  band: Band;
  // band the raw reading would have had, even while paused
  rawBand: Band;
  // true when the channel is not monitored (helmet not worn)
  paused: boolean;
  // false when the device did not publish this channel at all this cycle.
  // A missing channel has no reading: it is not a zero, so it is never scored.
  present: boolean;
  value: string | number;
  message: string;
  messageAr: string;
};

// Which of the ten channels the device actually published in this snapshot.
// Omitted keys count as present, so the demo scenarios and the 3D page keep
// evaluating a complete payload.
export type PresentMap = Partial<Record<ChannelKey, boolean>>;

// While the helmet is off, the sensors on it are measuring a helmet lying on a bench,
// not a worker, so every channel except "worn" is paused: no alert, no score.
export const PAUSED_KEYS: ChannelKey[] = [
  "fall", "gas", "spo2", "heart", "temperature", "distance", "noise", "light", "humidity",
];

export type Evaluation = {
  results: ChannelResult[];
  active: ChannelResult[];
  dangers: ChannelResult[];
  warnings: ChannelResult[];
  pausedResults: ChannelResult[];
  missingResults: ChannelResult[];
  // how many of the ten channels this snapshot actually carries
  reporting: number;
  isPartial: boolean;
  worst: ChannelResult | null;
  level: Band;
  score: number;
  isPaused: boolean;
};

export function evaluate(d: HelmetData, present?: PresentMap): Evaluation {
  const isPaused = d.worn === false;

  const results: ChannelResult[] = CHANNELS.map((channel) => {
    const rawBand = channel.band(d);
    const paused = isPaused && PAUSED_KEYS.includes(channel.key);
    return {
      channel,
      band: paused ? "ok" : rawBand,
      rawBand,
      paused,
      present: present ? present[channel.key] !== false : true,
      value: channel.value(d),
      message: channel.message(d),
      messageAr: channel.messageAr(d),
    };
  });

  const pausedResults = results.filter((r) => r.paused);
  const missingResults = results.filter((r) => !r.present);
  // A channel with no reading is not evidence either way: it never enters the
  // out-of-limits count, the worst-channel field or the score.
  const active = results.filter((r) => r.present && r.band !== "ok");
  const dangers = active.filter((r) => r.band === "danger");
  const warnings = active.filter((r) => r.band === "warning");
  // CHANNELS is already in precedence order, so the first danger wins, then the first warning.
  const worst = dangers[0] ?? warnings[0] ?? null;
  const level: Band = dangers.length ? "danger" : warnings.length ? "warning" : "ok";

  let score = 100;
  for (const r of active) {
    score -= r.band === "danger" ? r.channel.weight.danger : r.channel.weight.warning;
  }

  // A danger reading must never present as a high score.
  if (dangers.length) score = Math.min(score, 60);
  else if (warnings.length) score = Math.min(score, 85);

  return {
    results,
    active,
    dangers,
    warnings,
    pausedResults,
    missingResults,
    reporting: results.length - missingResults.length,
    isPartial: missingResults.length > 0,
    worst,
    level,
    score: Math.max(0, Math.min(100, score)),
    isPaused,
  };
}

// Composed reason lines, used by the alert banner and the WhatsApp SOS body.
export function reasonText(ev: Evaluation): string {
  if (ev.isPaused) return "Helmet is not being worn - readings paused";
  if (ev.dangers.length === 0 && ev.warnings.length === 0) return "All parameters within limits";
  return [...ev.dangers, ...ev.warnings].map((r) => r.message).join("; ");
}

// One count for every surface. "Outside limits" always means danger + warning
// channels, and the split is always shown next to it so a reader can reconcile
// the number with the list of reasons the device prints.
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
