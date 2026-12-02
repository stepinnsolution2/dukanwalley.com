// Body measurements a tailor needs for a shalwar kameez. Pure data and checks, shared by the
// designer (live warnings) and the server (which refuses missing or impossible values).
// Values are stored in cm; weight in kg.

import type { Wearer } from "./catalog";

export type MeasurementKey =
  | "height"
  | "weight"
  | "shoulder"
  | "chest"
  | "waist"
  | "belly"
  | "hip"
  | "neck"
  | "qameezLength"
  | "sleeveLength"
  | "bicep"
  | "elbow"
  | "wrist"
  | "cuff"
  | "armhole"
  | "frontNeckDepth"
  | "backNeckDepth"
  | "chestWidth"
  | "backWidth"
  | "sideSlit"
  | "shalwarLength"
  | "thigh"
  | "knee"
  | "bottomOpening"
  | "crotchDepth"
  | "inseam";

export type MeasurementDef = {
  key: MeasurementKey;
  label: string;
  /** Urdu/Roman Urdu name tailors use, shown next to the label. */
  local?: string;
  section: "body" | "qameez" | "shalwar";
  required: boolean;
  /** How to take it. */
  how: string;
  /** Usual range in cm (kg for weight) for a man and for a boy (about 3–15 years). */
  range: Record<Wearer, [number, number]>;
  /** Weight is kg and never converted to inches. */
  kg?: boolean;
};

export const MEASUREMENTS: MeasurementDef[] = [
  { key: "height", label: "Full height", local: "Qad", section: "body", required: true, how: "Stand straight without shoes against a wall; measure from the floor to the top of the head.", range: { MAN: [145, 205], BOY: [90, 175] } },
  { key: "weight", label: "Weight", local: "Wazan", section: "body", required: false, kg: true, how: "Optional. Helps us check the other measurements.", range: { MAN: [40, 160], BOY: [12, 75] } },
  { key: "shoulder", label: "Shoulder width", local: "Teera", section: "body", required: true, how: "Across the back, from the tip of one shoulder bone to the other.", range: { MAN: [38, 56], BOY: [25, 44] } },
  { key: "chest", label: "Chest", local: "Chaati", section: "body", required: true, how: "Around the fullest part of the chest, under the arms, tape level and snug (not tight).", range: { MAN: [80, 140], BOY: [52, 96] } },
  { key: "waist", label: "Waist", local: "Kamar", section: "body", required: true, how: "Around the waist where the shalwar sits, usually just above the hip bones.", range: { MAN: [66, 140], BOY: [48, 92] } },
  { key: "belly", label: "Belly / stomach", local: "Pait", section: "body", required: false, how: "Around the fullest part of the stomach, at the navel.", range: { MAN: [66, 150], BOY: [48, 95] } },
  { key: "hip", label: "Hips", local: "Hip / Seat", section: "body", required: true, how: "Around the widest part of the seat, feet together.", range: { MAN: [80, 140], BOY: [54, 98] } },
  { key: "neck", label: "Neck (collar)", local: "Gala", section: "body", required: true, how: "Around the base of the neck where the collar sits; keep one finger under the tape.", range: { MAN: [34, 50], BOY: [25, 38] } },

  { key: "qameezLength", label: "Qameez length", local: "Qameez lambai", section: "qameez", required: true, how: "From the highest point of the shoulder (next to the neck) down to where you want the qameez to end.", range: { MAN: [86, 118], BOY: [46, 96] } },
  { key: "sleeveLength", label: "Sleeve length", local: "Bazu lambai", section: "qameez", required: true, how: "From the shoulder tip, over a slightly bent elbow, to the wrist bone (where the cuff should end).", range: { MAN: [54, 70], BOY: [30, 62] } },
  { key: "bicep", label: "Upper arm (bicep)", local: "Dola", section: "qameez", required: false, how: "Around the fullest part of the upper arm.", range: { MAN: [24, 46], BOY: [16, 34] } },
  { key: "elbow", label: "Elbow", local: "Kohni", section: "qameez", required: false, how: "Around the elbow, arm slightly bent.", range: { MAN: [22, 38], BOY: [16, 30] } },
  { key: "wrist", label: "Wrist", local: "Kalai", section: "qameez", required: false, how: "Around the wrist bone.", range: { MAN: [15, 22], BOY: [11, 18] } },
  { key: "cuff", label: "Cuff", local: "Kaf", section: "qameez", required: false, how: "Around the wrist with room for the hand to slide; usually 5–7 cm (2–3 in) more than the wrist.", range: { MAN: [21, 31], BOY: [15, 26] } },
  { key: "armhole", label: "Armhole", local: "Bagal / Mohri", section: "qameez", required: true, how: "Around the arm where it joins the shoulder, under the armpit.", range: { MAN: [40, 62], BOY: [28, 48] } },
  { key: "frontNeckDepth", label: "Front neck depth", local: "Gala gehrai (aage)", section: "qameez", required: false, how: "From the neck base down to where the front opening should end.", range: { MAN: [6, 20], BOY: [5, 15] } },
  { key: "backNeckDepth", label: "Back neck depth", local: "Gala gehrai (peeche)", section: "qameez", required: false, how: "From the neck base at the back down to the neckline. Usually 2–4 cm.", range: { MAN: [1, 8], BOY: [1, 6] } },
  { key: "chestWidth", label: "Chest width (front)", local: "Seena chaurai", section: "qameez", required: false, how: "Across the front of the chest from armpit to armpit.", range: { MAN: [32, 52], BOY: [22, 42] } },
  { key: "backWidth", label: "Back width", local: "Kamar chaurai", section: "qameez", required: false, how: "Across the back from armpit to armpit.", range: { MAN: [34, 54], BOY: [24, 44] } },
  { key: "sideSlit", label: "Side slit height", local: "Chaak", section: "qameez", required: false, how: "How high the side slits go, measured up from the bottom of the qameez.", range: { MAN: [15, 40], BOY: [8, 30] } },

  { key: "shalwarLength", label: "Shalwar length", local: "Shalwar lambai", section: "shalwar", required: true, how: "From the waist (where the shalwar sits) down to the ankle.", range: { MAN: [90, 115], BOY: [50, 100] } },
  { key: "thigh", label: "Thigh", local: "Raan", section: "shalwar", required: false, how: "Around the fullest part of one thigh.", range: { MAN: [46, 76], BOY: [28, 58] } },
  { key: "knee", label: "Knee", local: "Ghutna", section: "shalwar", required: false, how: "Around the knee.", range: { MAN: [34, 52], BOY: [22, 42] } },
  { key: "bottomOpening", label: "Bottom opening", local: "Paincha", section: "shalwar", required: true, how: "Around the bottom of one leg, as wide as you like it (try an old shalwar laid flat × 2).", range: { MAN: [28, 60], BOY: [20, 48] } },
  { key: "crotchDepth", label: "Crotch depth (rise)", local: "Asan / Gol", section: "shalwar", required: false, how: "Sitting on a flat chair: from the waist down the side to the seat of the chair.", range: { MAN: [22, 36], BOY: [15, 30] } },
  { key: "inseam", label: "Inseam", local: "Andar ki lambai", section: "shalwar", required: false, how: "Inside of the leg, from the crotch to the ankle.", range: { MAN: [66, 90], BOY: [35, 78] } },
];

export const MEASUREMENTS_BY_KEY = new Map(MEASUREMENTS.map((m) => [m.key, m]));

export type Measurements = Partial<Record<MeasurementKey, number>>;
export type Unit = "in" | "cm";

export const CM_PER_INCH = 2.54;

/** cm → the unit shown, rounded to ¼ inch or 0.5 cm (weight stays kg). */
export function toUnit(cm: number, unit: Unit, def?: MeasurementDef) {
  if (def?.kg || unit === "cm") return Math.round(cm * 2) / 2;
  return Math.round((cm / CM_PER_INCH) * 4) / 4;
}

export function fromUnit(value: number, unit: Unit, def?: MeasurementDef) {
  return def?.kg || unit === "cm" ? value : value * CM_PER_INCH;
}

export function formatMeasurement(cm: number | undefined, def: MeasurementDef) {
  if (cm == null) return "—";
  if (def.kg) return `${cm} kg`;
  return `${toUnit(cm, "in")}″ (${toUnit(cm, "cm")} cm)`;
}

/** e.g. 175 cm → 5′ 9″ */
export function feetAndInches(cm: number) {
  const inches = Math.round(cm / CM_PER_INCH);
  return `${Math.floor(inches / 12)}′ ${inches % 12}″`;
}

export type MeasurementIssue = { key: MeasurementKey; level: "error" | "warning"; message: string };

/**
 * Missing required values and impossible values are errors; values outside the usual range or
 * that don't fit together are warnings the customer can confirm.
 */
export function checkMeasurements(values: Measurements, wearer: Wearer): MeasurementIssue[] {
  const issues: MeasurementIssue[] = [];
  const v = values;
  for (const def of MEASUREMENTS) {
    const x = v[def.key];
    if (x == null || Number.isNaN(x)) {
      if (def.required) issues.push({ key: def.key, level: "error", message: `${def.label} is needed` });
      continue;
    }
    const [lo, hi] = def.range[wearer];
    if (x <= 0 || x < lo * 0.6 || x > hi * 1.4) {
      issues.push({ key: def.key, level: "error", message: `${def.label} looks wrong. Check the number and the unit (inches or cm).` });
    } else if (x < lo || x > hi) {
      issues.push({ key: def.key, level: "warning", message: `${def.label} is unusual for a ${wearer === "BOY" ? "boy" : "man"}. Please double-check it.` });
    }
  }
  const warn = (key: MeasurementKey, message: string) => {
    if (!issues.some((i) => i.key === key)) issues.push({ key, level: "warning", message });
  };
  const h = v.height;
  if (h) {
    if (v.qameezLength && (v.qameezLength > h * 0.66 || v.qameezLength < h * 0.38))
      warn("qameezLength", "Qameez length doesn't fit your height. It's measured from the shoulder, not the floor.");
    if (v.sleeveLength && (v.sleeveLength > h * 0.42 || v.sleeveLength < h * 0.26))
      warn("sleeveLength", "Sleeve length doesn't fit your height. Measure from the shoulder tip to the wrist.");
    if (v.shalwarLength && (v.shalwarLength > h * 0.66 || v.shalwarLength < h * 0.48))
      warn("shalwarLength", "Shalwar length doesn't fit your height. Measure from the waist to the ankle.");
  }
  if (v.cuff && v.wrist && v.cuff < v.wrist + 2) warn("cuff", "The cuff is usually 5–7 cm (2–3 in) more than the wrist, so the hand fits through.");
  if (v.chest && v.shoulder && v.shoulder > v.chest * 0.62) warn("shoulder", "Shoulder width looks large next to your chest. Measure across the back, shoulder tip to tip.");
  if (v.chest && v.neck && v.neck > v.chest * 0.55) warn("neck", "Neck looks large next to your chest. Measure around the base of the neck.");
  if (v.hip && v.waist && v.hip < v.waist * 0.75) warn("hip", "Hips look small next to your waist. Measure around the widest part of the seat.");
  if (v.armhole && v.bicep && v.armhole < v.bicep) warn("armhole", "The armhole is usually larger than the upper arm.");
  if (v.inseam && v.shalwarLength && v.inseam >= v.shalwarLength) warn("inseam", "The inseam is usually shorter than the shalwar length.");
  return issues;
}

/** Keeps only known keys with sensible numbers (rounded to 0.1). */
export function cleanMeasurements(input: unknown): Measurements {
  const out: Measurements = {};
  if (!input || typeof input !== "object") return out;
  for (const def of MEASUREMENTS) {
    const x = Number((input as Record<string, unknown>)[def.key]);
    if (Number.isFinite(x) && x > 0 && x < 400) out[def.key] = Math.round(x * 10) / 10;
  }
  return out;
}

/**
 * Typical measurements for a body of this height, used to shape the 3D preview before the
 * customer has entered theirs (and for any they leave out).
 */
/** Height the form starts from: an average man of 5′ 6″ (66 in); a boy of about 10 years. */
export const DEFAULT_HEIGHT_IN: Record<Wearer, number> = { MAN: 66, BOY: 53 };

/**
 * Average sizes the measurement form starts with, so a customer only changes what differs.
 * Rounded to ½ inch (weight to 1 kg) so the boxes show tidy numbers.
 */
export function defaultMeasurements(wearer: Wearer): Measurements {
  const typical = typicalMeasurements(wearer, DEFAULT_HEIGHT_IN[wearer] * CM_PER_INCH);
  const out: Measurements = {};
  for (const def of MEASUREMENTS) {
    const cm = typical[def.key];
    out[def.key] = def.kg ? Math.round(cm) : Math.round((Math.round((cm / CM_PER_INCH) * 2) / 2) * CM_PER_INCH * 10) / 10;
  }
  return out;
}

export function typicalMeasurements(wearer: Wearer, heightCm?: number): Required<Measurements> {
  const h = heightCm ?? (wearer === "BOY" ? 135 : 173);
  const s = h / 173;
  const boy = wearer === "BOY";
  const girth = boy ? 0.82 * s + 0.1 : s;
  return {
    height: h,
    weight: boy ? Math.round(h * 0.25) : Math.round(h * 0.42),
    shoulder: 45 * s,
    chest: 100 * girth,
    waist: 88 * girth,
    belly: 90 * girth,
    hip: 100 * girth,
    neck: 39 * girth,
    qameezLength: h * 0.6,
    sleeveLength: h * 0.36,
    bicep: 32 * girth,
    elbow: 28 * girth,
    wrist: 17.5 * girth,
    cuff: 24 * girth,
    armhole: 50 * girth,
    frontNeckDepth: 13 * s,
    backNeckDepth: 3 * s,
    chestWidth: 41 * girth,
    backWidth: 43 * girth,
    sideSlit: 28 * s,
    shalwarLength: h * 0.58,
    thigh: 60 * girth,
    knee: 42 * girth,
    bottomOpening: 40 * girth,
    crotchDepth: 28 * s,
    inseam: h * 0.44,
  };
}
