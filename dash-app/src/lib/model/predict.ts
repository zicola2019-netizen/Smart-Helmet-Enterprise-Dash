// The trained alert-level model, running in JavaScript.
//
// model.json is the bundle exported by train_alert_model.py: the same network weights that
// were exported to TensorFlow Lite for the helmet, written as plain numbers so a serverless
// route can score a reading with no Python and no native build. predict() is a direct port of
// the bundle's own predict.mjs helper, which the training script cross-checked against the
// exported TFLite model.
//
// The inputs are the channels the helmet and vest actually publish, in the firmware's own key
// spellings, in this fixed order:
//   temperature, humidity, gas, heart_rate, spo2, light, noise, distance, worn, acc_mag, gyro_mag
import bundle from "./model.json";
import card from "./model-card.json";

export const FEATURES = bundle.features as readonly string[];
export const CLASSES = bundle.classes as readonly string[];
export const UNITS = bundle.units as Record<string, string>;
export const PARTS = bundle.parts as Record<string, string>;
export const COMPONENTS = bundle.components as Record<string, string>;

export type Channel = {
  key: string;
  unit: string;
  part: string;
  component: string;
  index: number;
};

/** The model's inputs, in trained order, each with the part and component it comes from. */
export const CHANNELS: Channel[] = FEATURES.map((key, index) => ({
  key,
  index,
  unit: UNITS[key] ?? "",
  part: PARTS[key] ?? "",
  component: COMPONENTS[key] ?? "",
}));

type Layer = { weights: number[][]; bias: number[]; activation: string };

const model = bundle as unknown as {
  scaler: { mean: number[]; scale: number[] };
  layers: Layer[];
  train_ranges?: Record<string, [number, number]>;
};

export const MODEL_CARD = {
  name: card.name,
  test_accuracy: card.test_accuracy,
  red_recall: card.red_recall,
  trained_on: card.trained_on,
  dataset_note: card.dataset_note,
  rows: card.rows,
  best_classical: card.best_classical,
  classes: CLASSES,
  channels: CHANNELS,
};

const relu = (x: number[]) => x.map((v) => Math.max(0, v));

function softmax(x: number[]): number[] {
  const max = Math.max(...x);
  const exps = x.map((v) => Math.exp(v - max));
  const total = exps.reduce((a, v) => a + v, 0);
  return exps.map((v) => v / total);
}

export type Prediction = {
  label: string;
  index: number;
  probabilities: Record<string, number>;
  probability_array: number[];
  warnings: string[];
};

/** Score one reading: raw values in FEATURES order, in their own units. */
export function predict(values: number[]): Prediction {
  if (!Array.isArray(values) || values.length !== FEATURES.length) {
    throw new Error(
      `expected ${FEATURES.length} values in the order ${FEATURES.join(", ")}, got ${Array.isArray(values) ? values.length : typeof values}`
    );
  }

  // A reading outside the range the model ever saw is an extrapolation, not an answer.
  // Say so instead of quietly scoring it: it usually means a miswired payload.
  const warnings: string[] = [];
  const row = values.map((raw, i) => {
    const n = Number(raw);
    if (!Number.isFinite(n)) throw new Error(`${FEATURES[i]} is not a finite number: ${raw}`);
    const bounds = model.train_ranges?.[FEATURES[i]];
    if (bounds && (n < bounds[0] || n > bounds[1])) {
      warnings.push(
        `${FEATURES[i]}=${n} is outside the training range [${bounds[0]}, ${bounds[1]}] ${UNITS[FEATURES[i]]}; the prediction is an extrapolation`
      );
    }
    return n;
  });

  // 1. standardise with the scaler fitted on the training rows only
  let activation = row.map((v, i) => (v - model.scaler.mean[i]) / model.scaler.scale[i]);

  // 2. forward pass through the dense layers
  for (const layer of model.layers) {
    const { weights, bias } = layer;
    const next = new Array(bias.length).fill(0) as number[];
    for (let out = 0; out < bias.length; out++) {
      let sum = bias[out];
      for (let inp = 0; inp < weights.length; inp++) sum += activation[inp] * weights[inp][out];
      next[out] = sum;
    }
    activation = layer.activation === "relu" ? relu(next) : softmax(next);
  }

  const index = activation.indexOf(Math.max(...activation));
  return {
    label: CLASSES[index],
    index,
    probabilities: Object.fromEntries(CLASSES.map((c, i) => [c, activation[i]])),
    probability_array: activation,
    warnings,
  };
}
