"use client";

import dynamic from "next/dynamic";
import { useState, useSyncExternalStore } from "react";
import type { PreviewApi, SuitLook, ViewName } from "./suit-scene";

const SuitScene = dynamic(() => import("./suit-scene"), {
  ssr: false,
  loading: () => <div className="flex h-full items-center justify-center text-sm text-zinc-500">Loading 3D preview…</div>,
});

let webglCache: boolean | undefined;
function hasWebGL() {
  if (webglCache !== undefined) return webglCache;
  try {
    const c = document.createElement("canvas");
    webglCache = !!(c.getContext("webgl2") ?? c.getContext("webgl"));
  } catch {
    webglCache = false;
  }
  return webglCache;
}
const noSubscribe = () => () => {};

const VIEWS: { v: ViewName; label: string }[] = [
  { v: "front", label: "Front" },
  { v: "back", label: "Back" },
  { v: "left", label: "Left" },
  { v: "right", label: "Right" },
  { v: "collar", label: "Collar" },
  { v: "cuff", label: "Cuff" },
];

/** Simple drawing for devices without 3D graphics. */
function FlatPreview({ look }: { look: SuitLook }) {
  const c = look.colorHex;
  const wide = look.choice.options.shalwar === "traditional";
  return (
    <svg viewBox="0 0 200 400" className="mx-auto h-full max-h-[460px]" role="img" aria-label="Drawing of your shalwar kameez">
      <circle cx="100" cy="38" r="22" fill={look.skin} />
      <path d={wide ? "M62 230 L40 372 L92 372 L100 250 L108 372 L160 372 L138 230 Z" : "M70 230 L60 372 L94 372 L100 250 L106 372 L140 372 L130 230 Z"} fill={c} opacity="0.92" />
      <path d="M70 70 L130 70 L160 90 L176 200 L158 204 L146 120 L146 262 L54 262 L54 120 L42 204 L24 200 L40 90 Z" fill={c} stroke="rgba(0,0,0,0.25)" />
      {look.choice.options.collar !== "round" ? <path d="M86 66 L100 80 L114 66 L112 60 L88 60 Z" fill={c} stroke="rgba(0,0,0,0.35)" /> : null}
      <line x1="100" y1="72" x2="100" y2={look.choice.options.placket === "long" ? 140 : 112} stroke="rgba(0,0,0,0.35)" strokeWidth="2" />
      <ellipse cx="78" cy="380" rx="16" ry="7" fill="#3a2618" />
      <ellipse cx="122" cy="380" rx="16" ry="7" fill="#3a2618" />
    </svg>
  );
}

export function SuitPreview({
  look,
  apiRef,
  compact = false,
}: {
  look: SuitLook;
  apiRef: React.RefObject<PreviewApi | null>;
  /** Small floating window: fewer captions, one scrollable row of view buttons. */
  compact?: boolean;
}) {
  // null on the server and during hydration; the real check runs only in the browser.
  const webgl = useSyncExternalStore<boolean | null>(noSubscribe, hasWebGL, () => null);
  const [spin, setSpin] = useState(false);

  return (
    <div className="relative flex h-full flex-col overflow-hidden rounded-2xl border border-zinc-200 bg-[#eef1f0]">
      <div className="relative min-h-0 flex-1">
        {webgl === null ? null : webgl ? (
          <SuitScene look={look} apiRef={apiRef} autoRotate={spin} />
        ) : (
          <div className="flex h-full flex-col items-center justify-center p-4">
            <FlatPreview look={look} />
            <p className="mt-2 text-center text-xs text-zinc-600">Your device can&apos;t show the 3D preview, so this is a simple drawing. Your order will be stitched exactly as chosen.</p>
          </div>
        )}
        {webgl && !compact ? (
          <p className="pointer-events-none absolute left-3 top-3 rounded-full bg-white/80 px-2.5 py-1 text-[11px] text-zinc-600 shadow-sm">
            Drag to turn · pinch or scroll to zoom
          </p>
        ) : null}
      </div>
      {webgl ? (
        <div
          className={`flex items-center gap-1.5 border-t border-zinc-200 bg-white/90 ${compact ? "overflow-x-auto p-1.5" : "flex-wrap justify-center p-2"}`}
        >
          {VIEWS.map(({ v, label }) => (
            <button
              key={v}
              type="button"
              onClick={() => {
                setSpin(false);
                apiRef.current?.setView(v);
              }}
              className="shrink-0 rounded-full border border-zinc-300 bg-white px-3 py-1 text-xs font-medium text-zinc-700 hover:border-teal-500 hover:text-teal-800"
            >
              {label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setSpin((x) => !x)}
            aria-pressed={spin}
            className={`shrink-0 rounded-full border px-3 py-1 text-xs font-medium ${spin ? "border-teal-600 bg-teal-600 text-white" : "border-zinc-300 bg-white text-zinc-700"}`}
          >
            360° turn
          </button>
        </div>
      ) : null}
      {compact ? null : (
        <p className="bg-white/90 px-3 pb-2 text-center text-[11px] text-zinc-500">
          Virtual preview for style and colour only. The actual fit comes from your measurements.
        </p>
      )}
    </div>
  );
}
