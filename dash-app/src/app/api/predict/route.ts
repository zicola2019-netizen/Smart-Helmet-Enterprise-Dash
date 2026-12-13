import { NextResponse } from 'next/server';
import { FEATURES, UNITS, predict, MODEL_CARD } from '@/lib/model/predict';

// The trained alert-level model, served as-is. src/lib/model/model.json is the exact bundle
// the training script exported (the same network that runs on the helmet as TFLite), so the
// probabilities here are the model's own output. Nothing is looked up or hardcoded.

const isNumber = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);

// Accepts either {features: [11 numbers]} in the documented order, or an object keyed by
// channel name. The order is fixed and is the firmware's own key order:
// temperature, humidity, gas, heart_rate, spo2, light, noise, distance, worn, acc_mag, gyro_mag.
function readFeatures(body: unknown): { values?: number[]; error?: string } {
  if (!body || typeof body !== 'object') return { error: 'body must be a JSON object' };
  const b = body as Record<string, unknown>;

  let raw: unknown[] | undefined;
  if (Array.isArray(b.features)) raw = b.features;
  else if (Array.isArray(b.readings)) raw = b.readings;
  else if (FEATURES.every((k) => k in b)) raw = FEATURES.map((k) => b[k]);

  if (!raw) {
    return {
      error: `send {features: [...]} in this order: ${FEATURES.join(', ')}, or an object with those keys`,
    };
  }
  if (raw.length !== FEATURES.length) {
    return { error: `expected ${FEATURES.length} values (${FEATURES.join(', ')}), got ${raw.length}` };
  }

  const values = raw.map((v) => (typeof v === 'string' ? Number(v) : v));
  const bad = values.findIndex((v) => !isNumber(v));
  if (bad >= 0) return { error: `value ${bad} (${FEATURES[bad]}) is not a finite number` };

  return { values: values as number[] };
}

export async function POST(req: Request) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'body must be valid JSON' }, { status: 400 });
  }

  const parsed = readFeatures(body);
  if (!parsed.values) {
    return NextResponse.json({ error: parsed.error, features: FEATURES, units: UNITS }, { status: 400 });
  }

  const started = performance.now();
  const result = predict(parsed.values);
  const latencyMs = performance.now() - started;

  return NextResponse.json({
    label: result.label,
    index: result.index,
    probabilities: result.probabilities,
    probability_array: result.probability_array,
    warnings: result.warnings,
    features: FEATURES,
    inputs: Object.fromEntries(FEATURES.map((k, i) => [k, parsed.values![i]])),
    model: MODEL_CARD,
    // server-side inference time for this request; the browser adds network time on top
    latency_ms: Math.round(latencyMs * 1000) / 1000,
  });
}

// The contract, so the dashboard, the ESP32 payload and anyone testing by hand read the
// same channel order, units and model card.
export async function GET() {
  return NextResponse.json({
    model: MODEL_CARD,
    features: FEATURES,
    units: UNITS,
    example: {
      request: { features: [28.5, 45, 120, 78, 98, 420, 62, 240, 1, 1.02, 12] },
      note: 'temperature, humidity, gas, heart_rate, spo2, light, noise, distance, worn, acc_mag, gyro_mag - raw values in that order',
    },
  });
}
