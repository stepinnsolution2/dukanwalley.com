// Geometry for the Online Darzi 3D preview, built from the customer's measurements: the qameez
// and shalwar are cut to the entered sizes (with a tailor's ease), not a scaled stock mannequin.
// Units are metres; y is up, the figure faces +z, x is the wearer's left.
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { DesignChoice, Wearer } from "@/lib/darzi/catalog";
import type { MeasurementKey } from "@/lib/darzi/measurements";

export type Body = Record<MeasurementKey, number>;

/** Heights and sizes on the figure, in metres, worked out from the measurements (cm). */
export function bodyFrame(m: Body, wearer: Wearer) {
  const H = m.height / 100;
  const s = H / 1.73;
  const headH = H / (wearer === "BOY" ? 6.6 : 7.6);
  const neckBase = H * 0.835;
  const shoulderY = H * 0.806;
  const chestY = H * 0.725;
  const waistY = H * 0.615;
  const hipY = H * 0.52;
  const shalwarWaistY = H * 0.6;
  const crotchY = Math.max(H * 0.42, shalwarWaistY - (m.crotchDepth || 28 * s) / 100);
  const hemY = Math.max(H * 0.12, neckBase - m.qameezLength / 100);
  const ankleY = Math.max(H * 0.035, shalwarWaistY - m.shalwarLength / 100);
  const neckR = (m.neck / 100 / (2 * Math.PI)) * 0.92;
  return { H, s, headH, neckBase, shoulderY, chestY, waistY, hipY, shalwarWaistY, crotchY, hemY, ankleY, neckR };
}

export type Frame = ReturnType<typeof bodyFrame>;

/** Half-width and half-depth of an ellipse with this circumference (cm) and depth ratio. */
function ellipse(circCm: number, k: number) {
  const a = circCm / 100 / (Math.PI * (1 + k));
  return { a, b: a * k };
}

const smooth = (t: number) => t * t * (3 - 2 * t);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => Math.min(1, Math.max(0, t));

/** Builds a grid surface; `skip(i, j)` leaves out the quad between rows i,i+1 and columns j,j+1. */
function grid(
  rows: number,
  cols: number,
  at: (i: number, j: number) => { p: THREE.Vector3; u: number; v: number },
  skip?: (i: number, j: number) => boolean,
) {
  const pos: number[] = [];
  const uv: number[] = [];
  for (let i = 0; i <= rows; i++)
    for (let j = 0; j <= cols; j++) {
      const { p, u, v } = at(i, j);
      pos.push(p.x, p.y, p.z);
      uv.push(u, v);
    }
  const idx: number[] = [];
  const w = cols + 1;
  for (let i = 0; i < rows; i++)
    for (let j = 0; j < cols; j++) {
      if (skip?.(i, j)) continue;
      const a = i * w + j;
      const b = a + 1;
      const c = a + w;
      const d = c + 1;
      idx.push(a, c, b, b, c, d);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Texture repeat: one tile of the fabric pattern covers this many metres. */
export const FABRIC_TILE = 0.09;

// ─── Qameez ────────────────────────────────────────────────────────────────────────────────

export type Qameez = ReturnType<typeof qameezShape>;

/** The qameez body as a stack of ellipses: neck → shoulders → chest → hips → hem, with ease. */
export function qameezShape(m: Body, f: Frame, choice: DesignChoice) {
  const neck = ellipse(m.neck + 3, 0.92);
  const chest = ellipse(m.chest + 12, 0.66);
  const waistC = Math.max((m.chest + 12) * 0.96, Math.max(m.waist, m.belly || 0) + 14);
  const waist = ellipse(waistC, 0.7);
  const hipC = Math.max(m.hip + 16, waistC);
  const hip = ellipse(hipC, 0.68);
  const flare = choice.options.hem === "round" ? 1.03 : 1.06;
  const hem = { a: hip.a * flare, b: hip.b * flare };
  const shoulderA = m.shoulder / 200 + 0.018;
  const shoulderB = chest.b * 0.78;
  const armpitY = f.chestY + 0.045 * f.s;

  // Key heights from top to bottom with their half-widths/depths; profile() interpolates.
  const keys: { y: number; a: number; b: number }[] = [
    { y: f.neckBase + 0.004, ...neck },
    { y: f.shoulderY - 0.022 * f.s, a: shoulderA, b: shoulderB },
    { y: armpitY, a: Math.max(chest.a, shoulderA * 0.96), b: chest.b * 0.97 },
    { y: f.chestY, ...chest },
    { y: f.waistY, ...waist },
    { y: f.hipY, ...hip },
    { y: f.hemY, ...hem },
  ];

  function profile(y: number) {
    if (y >= keys[0].y) return { a: keys[0].a, b: keys[0].b };
    for (let k = 0; k < keys.length - 1; k++) {
      const top = keys[k];
      const bot = keys[k + 1];
      if (y <= top.y && y >= bot.y) {
        const t = (top.y - y) / Math.max(1e-6, top.y - bot.y);
        // Neck to shoulder tip follows a quarter ellipse: a gently sloping shoulder line that
        // rounds over into the sides. The rest blends smoothly.
        const e = k === 0 ? Math.sqrt(1 - (1 - t) * (1 - t)) : smooth(t);
        return { a: lerp(top.a, bot.a, e), b: lerp(top.b, bot.b, e) };
      }
    }
    const last = keys[keys.length - 1];
    return { a: last.a, b: last.b };
  }

  const slits = choice.options.slits !== "closed";
  const slitTop = Math.min(f.hipY - 0.03, f.hemY + (m.sideSlit || 25) / 100);
  const roundLift = choice.options.hem === "round" ? 0.07 * f.s : 0;

  /** Hem height at angle θ (0 = front): a round daaman rises towards the sides. */
  const hemAt = (theta: number) => f.hemY + roundLift * Math.pow(Math.abs(Math.sin(theta)), 2.2);

  /** Soft vertical folds below the waist, deeper towards the hem. */
  function foldAt(theta: number, y: number) {
    const depth = clamp01((f.waistY - y) / Math.max(0.01, f.waistY - f.hemY));
    return 1 + depth * (0.022 * Math.sin(theta * 7 + 0.6) + 0.012 * Math.sin(theta * 13 + 1.7));
  }

  function point(theta: number, y: number, offset = 0, folds = true) {
    const { a, b } = profile(y);
    const k = folds ? foldAt(theta, y) : 1;
    return new THREE.Vector3((a * k + offset) * Math.sin(theta), y, (b * k + offset) * Math.cos(theta));
  }

  return { profile, point, hemAt, slits, slitTop, keys, armpitY, shoulderA, neck, chest, hem };
}

/** Columns around the body, with extra columns either side of each side seam (for slits). */
function aroundAngles(n: number, seamGap: number) {
  const out: number[] = [];
  for (let j = 0; j <= n; j++) out.push((j / n) * Math.PI * 2);
  for (const side of [Math.PI / 2, (Math.PI * 3) / 2]) out.push(side - seamGap, side + seamGap);
  return out.sort((x, y) => x - y);
}

export function qameezBodyGeometry(q: Qameez, f: Frame) {
  const gap = 0.012;
  const angles = aroundAngles(120, gap);
  const upperRows = 46;
  const lowerRows = 34;
  const rows = upperRows + lowerRows;
  const top = q.keys[0].y;
  const perimeter = Math.PI * (q.chest.a + q.chest.b);
  const g = grid(
    rows,
    angles.length - 1,
    (i, j) => {
      const theta = angles[j];
      // Upper part: neck to hips evenly; lower part: hips to this column's hem (round daaman).
      const y = i <= upperRows ? lerp(top, f.hipY, i / upperRows) : lerp(f.hipY, q.hemAt(theta), (i - upperRows) / lowerRows);
      return { p: q.point(theta, y), u: ((theta / (Math.PI * 2)) * perimeter) / FABRIC_TILE, v: y / FABRIC_TILE };
    },
    (i, j) => {
      if (!q.slits) return false;
      const theta = (angles[j] + angles[j + 1]) / 2;
      const onSeam = Math.abs(theta - Math.PI / 2) < gap || Math.abs(theta - (Math.PI * 3) / 2) < gap;
      if (!onSeam || i < upperRows) return false;
      const y = lerp(f.hipY, q.hemAt(theta), (i - upperRows + 0.5) / lowerRows);
      return y < q.slitTop;
    },
  );
  return g;
}

/** A patch lying on the qameez (placket, pocket, seam line), `offset` metres above the cloth. */
export function qameezPatch(q: Qameez, theta0: number, theta1: number, y0: number, y1: number, offset: number, folds = false) {
  const rows = 12;
  const cols = 10;
  return grid(rows, cols, (i, j) => {
    const theta = lerp(theta0, theta1, j / cols);
    const y = lerp(y0, y1, i / rows);
    const p = q.point(theta, y, offset, folds);
    return { p, u: (j / cols) * 0.5, v: y / FABRIC_TILE };
  });
}

/** Angle on the body for a distance `x` metres from the front centre, at height y. */
export function thetaForWidth(q: Qameez, y: number, x: number) {
  const { a } = q.profile(y);
  return Math.asin(Math.max(-0.99, Math.min(0.99, x / a)));
}

/** Collar: a standing band (ban), a band with a folded leaf (shirt), or none (round neck). */
export function collarGeometry(q: Qameez, f: Frame, kind: string) {
  const r = { a: q.neck.a + 0.004, b: q.neck.b + 0.004 };
  const gap = 0.16; // opening at the front
  const cols = 64;
  const bandH = 0.034 * f.s;
  const base = f.neckBase - 0.004;
  const band = grid(6, cols, (i, j) => {
    const theta = lerp(gap, Math.PI * 2 - gap, j / cols);
    const y = base + (bandH * i) / 6;
    const shrink = 1 - 0.06 * (i / 6);
    return {
      p: new THREE.Vector3(r.a * shrink * Math.sin(theta), y, r.b * shrink * Math.cos(theta)),
      u: (theta * r.a) / FABRIC_TILE,
      v: y / FABRIC_TILE,
    };
  });
  if (kind !== "shirt") return { band, leaf: null as THREE.BufferGeometry | null };
  // The leaf folds down from the top of the band and spreads over the shoulders; the front
  // corners come to points.
  const leaf = grid(8, cols, (i, j) => {
    const theta = lerp(gap * 0.6, Math.PI * 2 - gap * 0.6, j / cols);
    const t = i / 8;
    const front = Math.pow(Math.cos(theta / 2), 8); // 1 at the front, 0 at the back
    const drop = (0.042 + 0.03 * front) * f.s;
    const y = base + bandH + 0.002 - drop * t;
    const spread = 1.02 + 0.42 * Math.pow(t, 0.8) + 0.1 * front * t;
    return {
      p: new THREE.Vector3(r.a * spread * Math.sin(theta), y, r.b * spread * Math.cos(theta) + 0.004 * t),
      u: (theta * r.a) / FABRIC_TILE,
      v: y / FABRIC_TILE,
    };
  });
  return { band, leaf };
}

/** Straight-line arm: shoulder joint, direction (hanging slightly away from the body) and length. */
export function armLine(m: Body, q: Qameez, f: Frame, side: 1 | -1) {
  const angle = 0.17;
  // The sleeve starts with a rounded cap (like the top of the arm) at the qameez's shoulder line,
  // so it meets the shoulder with no step. `inset` is the height of that cap; the shoulder tip,
  // where sleeve length is measured from, is at its bottom. Starting lower made arms look too long.
  const rTop = sleeveTopRadius(m);
  const dir = new THREE.Vector3(side * Math.sin(angle), -Math.cos(angle), 0).normalize();
  const start = new THREE.Vector3(side * (q.shoulderA - rTop * 0.75), f.shoulderY + 0.01 * f.s, 0);
  const inset = rTop * 0.6;
  return { start, dir, inset };
}

function sleeveTopRadius(m: Body) {
  return (m.armhole + 2) / 100 / (2 * Math.PI);
}

/** Sleeve tube: armhole → bicep → elbow → cuff, with ease. Returns the tube and where it ends. */
export function sleeveGeometry(m: Body, q: Qameez, f: Frame, side: 1 | -1, full: boolean, plainCuff: boolean) {
  const { start, dir, inset } = armLine(m, q, f, side);
  const sleeve = (full ? m.sleeveLength : m.sleeveLength * 0.48) / 100;
  const length = inset + sleeve;
  const rTop = sleeveTopRadius(m);
  const rBicep = (m.bicep + 8) / 100 / (2 * Math.PI);
  const rElbow = (m.elbow + 7) / 100 / (2 * Math.PI);
  const rEnd = full ? (m.cuff + (plainCuff ? 3 : 0.5)) / 100 / (2 * Math.PI) : rElbow * 1.05;
  const radius = (t: number) => {
    const d = t * length - inset; // distance down the arm from the shoulder tip
    // Rounded cap over the top of the arm: closed at the top, full width at the shoulder tip.
    if (d < 0) {
      const u = 1 + d / inset;
      return rTop * Math.sqrt(Math.max(0, 1 - (1 - u) * (1 - u)));
    }
    const L = (d / sleeve) * (full ? 1 : 0.48);
    if (L < 0.25) return lerp(rTop, rBicep, smooth(L / 0.25));
    if (L < 0.55) return lerp(rBicep, rElbow, smooth((L - 0.25) / 0.3));
    return lerp(rElbow, full ? rEnd : rElbow * 1.05, smooth((L - 0.55) / 0.45));
  };
  const e1 = new THREE.Vector3(dir.y, -dir.x, 0).normalize(); // outward, perpendicular to the arm
  const e2 = new THREE.Vector3(0, 0, 1);
  const rows = 40;
  const cols = 40;
  const g = grid(rows, cols, (i, j) => {
    const t = i / rows;
    const theta = (j / cols) * Math.PI * 2;
    const r = radius(t);
    // Slightly flattened front-to-back, with a few soft wrinkles near the elbow and cuff.
    const wrinkle = 1 + 0.03 * Math.sin(theta * 5 + t * 9) * Math.sin(Math.PI * t);
    const c = start.clone().addScaledVector(dir, length * t);
    const p = c
      .addScaledVector(e1, Math.cos(theta) * r * wrinkle)
      .addScaledVector(e2, Math.sin(theta) * r * 0.9 * wrinkle);
    return { p, u: ((theta * r) / FABRIC_TILE) * 1.0, v: (length * t) / FABRIC_TILE };
  });
  const end = start.clone().addScaledVector(dir, length);
  return { geometry: g, end, dir, e1, e2, endRadius: radius(1), start, length };
}

/** Cuff band at the end of a full sleeve. Round cuffs get softened edges. */
export function cuffGeometry(end: THREE.Vector3, dir: THREE.Vector3, e1: THREE.Vector3, e2: THREE.Vector3, r: number, f: Frame, round: boolean) {
  const h = 0.06 * f.s;
  const rows = 8;
  const cols = 40;
  return grid(rows, cols, (i, j) => {
    const t = i / rows;
    const theta = (j / cols) * Math.PI * 2;
    const edge = round ? 1 - 0.18 * Math.pow(Math.abs(2 * t - 1), 6) : 1;
    const rr = (r + 0.003) * edge;
    const p = end
      .clone()
      .addScaledVector(dir, -h * (1 - t))
      .addScaledVector(e1, Math.cos(theta) * rr)
      .addScaledVector(e2, Math.sin(theta) * rr * 0.9);
    return { p, u: (theta * r) / FABRIC_TILE, v: (h * t) / FABRIC_TILE };
  });
}

// ─── Shalwar ───────────────────────────────────────────────────────────────────────────────

/** One shalwar leg from the crotch to the bottom opening, shaped by the shalwar style. */
export function shalwarLegGeometry(m: Body, q: Qameez, f: Frame, side: 1 | -1, style: string) {
  const s = f.s;
  const topX = side * 0.085 * s;
  const ankleX = side * 0.09 * s;
  const top = f.crotchY + 0.05 * s;
  const bottom = f.ankleY;
  const rThigh = (m.thigh + 10) / 100 / (2 * Math.PI);
  const rKnee = (m.knee + 8) / 100 / (2 * Math.PI);
  const rBottom = m.bottomOpening / 100 / (2 * Math.PI);
  const len = top - bottom;

  /** Radius at t (0 = top, 1 = bottom) and how deep the pleats are there. */
  const shape = (t: number): { r: number; pleat: number } => {
    switch (style) {
      case "traditional": {
        // Very full legs that keep their width, then gather into the bottom opening.
        const full = Math.max(rThigh * 1.45, 0.13 * s);
        if (t < 0.62) return { r: lerp(full * 0.9, full, smooth(t / 0.62)), pleat: 0.045 + 0.03 * t };
        const g = smooth((t - 0.62) / 0.38);
        return { r: lerp(full, Math.max(rBottom, full * 0.42), g), pleat: 0.075 - 0.03 * g };
      }
      case "straight":
        return { r: lerp(rThigh * 1.15, Math.max(rBottom, rKnee * 1.05), smooth(t)), pleat: 0.035 };
      case "trouser":
        return { r: lerp(rThigh, Math.max(rBottom, rKnee * 0.9), t), pleat: 0 };
      default: // slim
        return { r: lerp(rThigh, Math.max(rBottom * 0.98, rKnee * 0.75), smooth(t)), pleat: 0.02 };
    }
  };

  const rows = 56;
  const cols = 56;
  return grid(rows, cols, (i, j) => {
    const t = i / rows;
    const theta = (j / cols) * Math.PI * 2;
    const y = top - len * t;
    const cx = lerp(topX, ankleX, t);
    let { r } = shape(t);
    const { pleat } = shape(t);
    // Inside the qameez the leg stays within the hem (or it would poke through), widening gradually below it.
    r = Math.min(r, q.hem.a * 0.9 - Math.abs(cx) + Math.max(0, f.hemY - y) * 0.9);
    const folds = 1 + pleat * Math.sin(theta * 9 + t * 4) + pleat * 0.4 * Math.sin(theta * 17);
    // Trousers get a pressed crease down the front.
    const crease = style === "trouser" ? 0.006 * Math.exp(-((theta - 0) ** 2) / 0.02) + 0.006 * Math.exp(-((theta - Math.PI * 2) ** 2) / 0.02) : 0;
    const rr = r * folds + crease;
    return {
      p: new THREE.Vector3(cx + rr * Math.sin(theta), y, rr * Math.cos(theta) * 0.95),
      u: ((theta * r) / FABRIC_TILE) * 1.2,
      v: y / FABRIC_TILE,
    };
  });
}

/** The seat of the shalwar, from the waist to the crotch (mostly under the qameez). */
export function shalwarSeatGeometry(m: Body, q: Qameez, f: Frame) {
  const hip = ellipse(m.hip + 10, 0.7);
  const a = Math.min(hip.a, q.profile(f.hipY).a * 0.95);
  const b = Math.min(hip.b, q.profile(f.hipY).b * 0.95);
  const top = f.shalwarWaistY;
  const bottom = f.crotchY + 0.04 * f.s;
  return grid(10, 48, (i, j) => {
    const theta = (j / 48) * Math.PI * 2;
    const y = lerp(top, bottom, i / 10);
    return { p: new THREE.Vector3(a * Math.sin(theta), y, b * Math.cos(theta)), u: (theta * a) / FABRIC_TILE, v: y / FABRIC_TILE };
  });
}

// ─── Head ──────────────────────────────────────────────────────────────────────────────────

/** Head size and position. */
export function headFrame(f: Frame) {
  const h = f.headH;
  return { center: new THREE.Vector3(0, f.H - h / 2, 0.004), rx: h * 0.36, ry: h / 2, rz: h * 0.43 };
}

/**
 * The front of the head as its own mesh, with the face picture projected flat from the front,
 * so a photo keeps its proportions.
 */
export function faceGeometry(f: Frame) {
  const head = headFrame(f);
  const g = new THREE.SphereGeometry(1, 64, 48, Math.PI * 0.5 - 1.25, 2.5, 0.12 * Math.PI, 0.72 * Math.PI);
  // Centred on phi = π/2, which SphereGeometry puts at +z: the patch faces forward.
  g.scale(head.rx * 1.012, head.ry * 1.012, head.rz * 1.012);
  const pos = g.getAttribute("position");
  const uv = g.getAttribute("uv");
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    uv.setXY(i, 0.5 + x / (head.rx * 2.1), 0.5 + y / (head.ry * 2.1));
  }
  uv.needsUpdate = true;
  g.translate(head.center.x, head.center.y, head.center.z);
  return g;
}

export function lerpColor(hex: string, toward: string, t: number) {
  return new THREE.Color(hex).lerp(new THREE.Color(toward), t);
}

/**
 * A smooth tube through `points` whose radius tapers through `radii` (one per point), with a round
 * tip at the end. Used for fingers so they have no seams at the joints.
 */
function taperedTube(points: THREE.Vector3[], radii: number[], segments = 20, sides = 12) {
  const curve = new THREE.CatmullRomCurve3(points, false, "centripetal");
  const frames = curve.computeFrenetFrames(segments, false);
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  const radiusAt = (t: number) => {
    const x = t * (radii.length - 1);
    const i = Math.min(Math.floor(x), radii.length - 2);
    return radii[i] + (radii[i + 1] - radii[i]) * (x - i);
  };
  for (let i = 0; i <= segments; i++) {
    const t = i / segments;
    const c = curve.getPointAt(t);
    const r = radiusAt(t);
    for (let j = 0; j <= sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const v = c
        .clone()
        .addScaledVector(frames.normals[i], Math.cos(a) * r)
        .addScaledVector(frames.binormals[i], Math.sin(a) * r);
      positions.push(v.x, v.y, v.z);
      uvs.push(j / sides, t);
    }
  }
  for (let i = 0; i < segments; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const b = a + sides + 1;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * A relaxed hand hanging at the side: palm towards the thigh and a little backwards, thumb resting
 * beside the index finger, fingers gently curled. Built with the wrist at the origin and the
 * fingers pointing down (−Y); the caller turns it to follow the arm. +X is outward for side 1 and
 * the figure faces +Z. Sizes are an adult hand's, in metres × `s`.
 */
export function handGeometry(s: number, side: 1 | -1) {
  const medial = -side; // towards the body: where the palm faces and the fingers curl
  const parts: THREE.BufferGeometry[] = [];
  const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

  const blob = (c: THREE.Vector3, rx: number, ry: number, rz: number) => {
    const g = new THREE.SphereGeometry(1, 24, 16);
    g.scale(rx, ry, rz);
    g.translate(c.x, c.y, c.z);
    parts.push(g);
  };
  /** A finger or thumb: each joint bends `curl` radians towards the palm, starting along `dir`. */
  const digit = (base: THREE.Vector3, dir: THREE.Vector3, lengths: number[], radii: number[], curl: number[]) => {
    const d = dir.clone().normalize();
    const axis = new THREE.Vector3().crossVectors(d, V(medial, 0, 0)).normalize();
    // Start inside the palm so the finger grows out of it.
    const points = [base.clone().addScaledVector(d, -0.018), base.clone()];
    const r = [radii[0] * 1.15, radii[0]];
    let p = base.clone();
    lengths.forEach((len, i) => {
      d.applyAxisAngle(axis, curl[i]).normalize();
      p = p.clone().addScaledVector(d, len);
      points.push(p);
      r.push(radii[i + 1]);
    });
    parts.push(taperedTube(points, r));
    const tip = r[r.length - 1] * 0.97;
    blob(p, tip, tip, tip); // rounded fingertip
  };

  // Wrist (wider front-to-back than side-to-side), running up into the sleeve.
  parts.push(taperedTube([V(0, 0.035, 0), V(0, 0, 0), V(0, -0.03, 0)], [0.024, 0.022, 0.024]).scale(0.78, 1, 1.12));
  // Palm and back of the hand, and the fleshy base of the thumb.
  blob(V(0, -0.056, 0.001), 0.019, 0.05, 0.042);
  blob(V(medial * 0.006, -0.06, 0.024), 0.015, 0.03, 0.017);

  // Fingers, index (front, by the thumb) to little finger (back).
  const fingers = [
    { z: 0.028, y: -0.094, splay: 0.03, len: [0.043, 0.026, 0.019], r: 0.0098, curl: [0.16, 0.28, 0.2] },
    { z: 0.009, y: -0.098, splay: 0.0, len: [0.047, 0.029, 0.021], r: 0.0102, curl: [0.19, 0.3, 0.22] },
    { z: -0.01, y: -0.096, splay: -0.03, len: [0.044, 0.027, 0.02], r: 0.0097, curl: [0.22, 0.33, 0.24] },
    { z: -0.027, y: -0.09, splay: -0.08, len: [0.035, 0.022, 0.018], r: 0.0087, curl: [0.27, 0.36, 0.26] },
  ];
  for (const fg of fingers) {
    digit(V(medial * 0.002, fg.y, fg.z), V(0, -1, Math.sin(fg.splay)), fg.len, [fg.r, fg.r * 0.92, fg.r * 0.86, fg.r * 0.8], fg.curl);
  }
  // Thumb: from the base of the palm, down and slightly forward, lying along the index finger.
  digit(V(medial * 0.01, -0.052, 0.033), V(medial * 0.3, -0.85, 0.32), [0.028, 0.028, 0.022], [0.0122, 0.011, 0.01, 0.0092], [0.08, 0.16, 0.14]);

  const merged = mergeGeometries(
    parts.map((g) => (g.attributes.normal ? g : (g.computeVertexNormals(), g))),
    false,
  )!;
  parts.forEach((g) => g.dispose());
  // Turn the palm a little backwards, as a relaxed arm does, so the back of the hand shows from the front.
  merged.rotateY(-side * 0.5);
  merged.scale(s, s, s);
  return merged;
}
