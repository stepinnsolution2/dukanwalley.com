// Figure showing where a measurement is taken; the active one is drawn in colour.
import type { MeasurementKey } from "@/lib/darzi/measurements";

type Mark = { line: [number, number, number, number] } | { ring: [number, number, number] };

const MARKS: Partial<Record<MeasurementKey, Mark>> = {
  height: { line: [146, 8, 146, 312] },
  shoulder: { line: [46, 68, 114, 68] },
  neck: { line: [70, 54, 90, 54] },
  chest: { line: [50, 96, 110, 96] },
  waist: { line: [54, 140, 106, 140] },
  belly: { line: [52, 150, 108, 150] },
  hip: { line: [50, 172, 110, 172] },
  qameezLength: { line: [62, 58, 62, 236] },
  sleeveLength: { line: [114, 68, 132, 176] },
  bicep: { line: [113, 96, 127, 94] },
  elbow: { line: [117, 128, 131, 126] },
  wrist: { line: [122, 168, 136, 166] },
  cuff: { line: [121, 176, 137, 174] },
  armhole: { ring: [108, 80, 11] },
  frontNeckDepth: { line: [80, 56, 80, 82] },
  backNeckDepth: { line: [84, 50, 84, 58] },
  chestWidth: { line: [56, 88, 104, 88] },
  backWidth: { line: [56, 82, 104, 82] },
  sideSlit: { line: [108, 206, 108, 236] },
  shalwarLength: { line: [100, 150, 100, 302] },
  thigh: { line: [80, 204, 102, 204] },
  knee: { line: [82, 248, 100, 248] },
  bottomOpening: { line: [80, 300, 102, 300] },
  crotchDepth: { line: [44, 150, 44, 196] },
  inseam: { line: [84, 196, 84, 302] },
};

export function MeasureGuide({ active }: { active: MeasurementKey | null }) {
  const mark = active ? MARKS[active] : undefined;
  return (
    <svg viewBox="0 0 160 320" className="h-full w-full" role="img" aria-label="Where to measure">
      {/* Figure */}
      <circle cx="80" cy="28" r="17" fill="#e4e4e7" />
      <path
        d="M70 44 L90 44 L92 56 L112 64 L118 72 L138 176 L126 180 L110 104 L110 236 L104 236 L102 304 L82 304 L80 200 L78 304 L58 304 L56 236 L50 236 L50 104 L34 180 L22 176 L42 72 L48 64 L68 56 Z"
        fill="#f4f4f5"
        stroke="#d4d4d8"
      />
      <line x1="50" y1="236" x2="110" y2="236" stroke="#d4d4d8" />
      {mark && "line" in mark ? (
        <g stroke="#0f766e" strokeWidth="3" strokeLinecap="round">
          <line x1={mark.line[0]} y1={mark.line[1]} x2={mark.line[2]} y2={mark.line[3]} />
          <circle cx={mark.line[0]} cy={mark.line[1]} r="2.5" fill="#0f766e" />
          <circle cx={mark.line[2]} cy={mark.line[3]} r="2.5" fill="#0f766e" />
        </g>
      ) : null}
      {mark && "ring" in mark ? <circle cx={mark.ring[0]} cy={mark.ring[1]} r={mark.ring[2]} fill="none" stroke="#0f766e" strokeWidth="3" /> : null}
    </svg>
  );
}
