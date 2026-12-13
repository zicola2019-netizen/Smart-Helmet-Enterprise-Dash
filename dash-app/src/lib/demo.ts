// Demo scenarios. They exist only so the dashboard can be demonstrated without hardware.
// acc_mag and gyro_mag are the two MPU6050 magnitudes the model takes as inputs; they are
// simulated here like every other channel, and the dashboard marks the whole screen DEMO.
// They never touch Firebase: the chosen scenario lives in localStorage, every screen that
// shows it also shows a DEMO badge, and "Live" returns to the real device readings.
import type { HelmetData } from "@/lib/rules";

export type Scenario = "live" | "normal" | "warning" | "danger" | "helmet" | "heart";

export const DEMO_KEY = "helmet-demo-v1";
export const DEMO_EVENT = "helmet-demo-change";

export const EMPTY_DATA: HelmetData = {
  temperature: 0,
  humidity: 0,
  gas: 0,
  heart_rate: 0,
  spo2: 0,
  distance: 0,
  light: 0,
  noise: 0,
  fall: false,
  worn: false,
};

export const SCENARIOS: {
  key: Scenario;
  label: string;
  hint: string;
  data?: HelmetData;
}[] = [
  { key: "live", label: "Live", hint: "Real readings from the helmet over Firebase" },
  {
    key: "normal",
    label: "All clear",
    hint: "Every channel inside its normal band",
    data: {
      temperature: 28.5, humidity: 45, gas: 120, heart_rate: 78, spo2: 98,
      distance: 240, light: 420, noise: 62, fall: false, worn: true,
      acc_mag: 1.02, gyro_mag: 12,
    },
  },
  {
    key: "warning",
    label: "Warning",
    hint: "Several channels in the warning band",
    data: {
      temperature: 36.4, humidity: 72, gas: 240, heart_rate: 126, spo2: 93,
      distance: 130, light: 40, noise: 88, fall: false, worn: true,
      acc_mag: 1.55, gyro_mag: 48,
    },
  },
  {
    key: "danger",
    label: "Danger",
    hint: "Multiple channels in the danger band",
    data: {
      temperature: 41.8, humidity: 88, gas: 420, heart_rate: 152, spo2: 88,
      distance: 70, light: 12, noise: 98, fall: false, worn: true,
      acc_mag: 2.75, gyro_mag: 190,
    },
  },
  {
    key: "helmet",
    label: "Helmet off",
    hint: "Everything normal except the helmet is not worn",
    data: {
      temperature: 29.1, humidity: 48, gas: 130, heart_rate: 82, spo2: 97,
      distance: 220, light: 380, noise: 64, fall: false, worn: false,
      acc_mag: 1.0, gyro_mag: 9,
    },
  },
  {
    key: "heart",
    label: "Heart high",
    hint: "Only the heart rate is in the danger band",
    data: {
      temperature: 30.2, humidity: 46, gas: 150, heart_rate: 148, spo2: 97,
      distance: 210, light: 360, noise: 68, fall: false, worn: true,
      acc_mag: 1.1, gyro_mag: 18,
    },
  },
];

export function scenarioData(key: Scenario): HelmetData | null {
  return SCENARIOS.find((s) => s.key === key)?.data ?? null;
}

export function scenarioLabel(key: Scenario): string {
  return SCENARIOS.find((s) => s.key === key)?.label ?? "Live";
}
