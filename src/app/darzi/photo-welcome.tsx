"use client";

import { useEffect, useRef, useState } from "react";
import { BEAUTY_LEVELS, drawBeautified, type BeautyLevel } from "@/components/darzi/beauty";

type Stage = "choose" | "camera" | "review";
/** The picture being reviewed: camera shot or uploaded photo, before the filter. */
type Source = { el: CanvasImageSource; w: number; h: number; mirror: boolean };

const LIVE_MAX = 480; // camera preview size (filter runs on every frame)
const PHOTO_MAX = 1400; // saved photo size

/**
 * Asks for the customer's photo so the 3D figure wears their face: a selfie with a beauty camera,
 * or an uploaded photo, both shown with the beauty filter before use. Consent to storing the photo
 * is asked here as well (the same promise as on the "Your photo" step).
 */
export function PhotoWelcome({
  intro,
  consent,
  onConsent,
  onPhoto,
  onClose,
}: {
  /** First visit: explains why we ask. */
  intro: boolean;
  consent: boolean;
  onConsent: (v: boolean) => void;
  onPhoto: (file: File) => void;
  onClose: () => void;
}) {
  const [stage, setStage] = useState<Stage>("choose");
  const [level, setLevel] = useState<BeautyLevel>(1);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<Source | null>(null);
  const [busy, setBusy] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const live = useRef<HTMLCanvasElement>(null);
  const shot = useRef<HTMLCanvasElement>(null);
  const stream = useRef<MediaStream | null>(null);
  const levelRef = useRef(level);
  useEffect(() => {
    levelRef.current = level;
  }, [level]);

  function stopCamera() {
    stream.current?.getTracks().forEach((t) => t.stop());
    stream.current = null;
  }
  useEffect(() => stopCamera, []);

  // Close on Escape.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function close() {
    stopCamera();
    onClose();
  }

  async function openCamera() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError("Your browser can't open the camera here. Please upload a photo instead.");
      return;
    }
    try {
      const s = await navigator.mediaDevices.getUserMedia({ video: { facingMode: "user", width: { ideal: 1280 }, height: { ideal: 960 } }, audio: false });
      stream.current = s;
      setStage("camera");
    } catch {
      setError("We couldn't open your camera (permission was not given or no camera found). You can upload a photo instead.");
    }
  }

  // Live camera with the filter: draw each frame to the canvas.
  useEffect(() => {
    if (stage !== "camera") return;
    const v = video.current, c = live.current;
    if (!v || !c || !stream.current) return;
    v.srcObject = stream.current;
    v.play().catch(() => {});
    let frame = 0;
    const draw = () => {
      if (v.videoWidth) drawBeautified(c, v, v.videoWidth, v.videoHeight, levelRef.current, LIVE_MAX, true);
      frame = requestAnimationFrame(draw);
    };
    frame = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(frame);
  }, [stage]);

  // Review: the photo with the chosen filter.
  useEffect(() => {
    if (stage !== "review" || !source || !shot.current) return;
    drawBeautified(shot.current, source.el, source.w, source.h, level, PHOTO_MAX, source.mirror);
  }, [stage, source, level]);

  function capture() {
    const v = video.current;
    if (!v?.videoWidth) return;
    // Keep the raw frame; the filter is applied (and can be changed) on review.
    const raw = document.createElement("canvas");
    raw.width = v.videoWidth;
    raw.height = v.videoHeight;
    raw.getContext("2d")?.drawImage(v, 0, 0);
    stopCamera();
    setSource({ el: raw, w: raw.width, h: raw.height, mirror: true });
    setStage("review");
  }

  function upload(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Please choose a photo (JPG or PNG).");
    if (file.size > 10 * 1024 * 1024) return setError("That photo is larger than 10 MB. Please choose a smaller one.");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      if (img.width < 200 || img.height < 200) return setError("That photo is too small. Please use a clearer, bigger photo.");
      stopCamera();
      setSource({ el: img, w: img.naturalWidth, h: img.naturalHeight, mirror: false });
      setStage("review");
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setError("We couldn't read that photo. Please try a different one (JPG or PNG).");
    };
    img.src = url;
  }

  function use() {
    const c = shot.current;
    if (!c) return;
    setBusy(true);
    c.toBlob(
      (blob) => {
        setBusy(false);
        if (!blob) return setError("Something went wrong with that photo. Please try again.");
        onPhoto(new File([blob], "photo.jpg", { type: "image/jpeg" }));
        close();
      },
      "image/jpeg",
      0.92,
    );
  }

  const uploadButton = (label: string, primary = false) => (
    <label
      className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold ${
        !consent ? "cursor-not-allowed bg-zinc-100 text-zinc-400" : primary ? "bg-teal-700 text-white" : "border border-teal-700 text-teal-800"
      }`}
    >
      <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
        <path d="M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3M12 4v12M7 9l5-5 5 5" />
      </svg>
      {label}
      <input
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        disabled={!consent}
        onChange={(e) => {
          upload(e.target.files?.[0]);
          e.target.value = "";
        }}
      />
    </label>
  );

  const levels = (
    <div className="flex justify-center gap-1.5" role="group" aria-label="Beauty filter">
      {BEAUTY_LEVELS.map((b) => (
        <button
          key={b.level}
          type="button"
          onClick={() => setLevel(b.level)}
          aria-pressed={level === b.level}
          className={`rounded-full px-3 py-1 text-xs font-medium ${level === b.level ? "bg-teal-700 text-white" : "bg-white text-zinc-700 ring-1 ring-zinc-300"}`}
        >
          {b.level === 2 ? "✨ " : ""}
          {b.label}
        </button>
      ))}
    </div>
  );

  return (
    <div className="fixed inset-0 z-[60] flex items-end justify-center bg-black/50 sm:items-center sm:p-3" role="dialog" aria-modal="true" aria-labelledby="photo-welcome">
      <div className="max-h-[94vh] w-full max-w-md overflow-y-auto rounded-t-2xl bg-white p-4 sm:rounded-2xl">
        <div className="flex items-start justify-between gap-2">
          <h2 id="photo-welcome" className="text-lg font-semibold">
            {stage === "choose" ? (intro ? "See yourself in your new suit" : "Your photo") : stage === "camera" ? "Take a selfie" : "Looking good!"}
          </h2>
          <button type="button" onClick={close} aria-label="Close" className="-mr-1 -mt-1 rounded-full p-1.5 text-zinc-500 hover:bg-zinc-100">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {stage === "choose" ? (
          <div className="mt-2 space-y-3">
            <p className="text-sm text-zinc-600">
              {intro
                ? "Start with a photo of your face and the 3D model will wear your head and hair, so you can see exactly how each fabric and design looks on you."
                : "Take a selfie or upload a clear, front-facing photo."}
            </p>
            <label className="flex items-start gap-2 rounded-xl bg-zinc-50 p-3 text-xs text-zinc-700">
              <input type="checkbox" className="mt-0.5" checked={consent} onChange={(e) => onConsent(e.target.checked)} />
              <span>
                I agree to my photo being used for my 3D preview and to help my tailor. It is stored privately (only you and our order team
                can see it), never shown publicly, and you can delete it any time from My Darzi.
              </span>
            </label>
            <div className="grid gap-2">
              <button
                type="button"
                disabled={!consent}
                onClick={openCamera}
                className="flex items-center justify-center gap-2 rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white disabled:bg-zinc-100 disabled:text-zinc-400"
              >
                <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                  <path d="M4 8h3l2-3h6l2 3h3v11H4z" />
                  <circle cx="12" cy="13" r="3.5" />
                </svg>
                Take a selfie (beauty camera)
              </button>
              {uploadButton("Upload a photo")}
            </div>
            {!consent ? <p className="text-center text-xs text-zinc-500">Tick the box above to add your photo.</p> : null}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <button type="button" onClick={close} className="w-full py-1 text-center text-sm text-zinc-500 underline">
              {intro ? "Skip for now, use the default face" : "Cancel"}
            </button>
          </div>
        ) : null}

        {stage === "camera" ? (
          <div className="mt-3 space-y-3">
            <div className="relative overflow-hidden rounded-2xl bg-black">
              {/* The raw camera feed stays hidden; the canvas shows it with the filter. */}
              <video ref={video} playsInline muted className="hidden" />
              <canvas ref={live} className="mx-auto block max-h-[55vh] w-full object-contain" />
              <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                <div className="h-[62%] w-[46%] rounded-[50%] border-2 border-dashed border-white/60" />
              </div>
            </div>
            <p className="text-center text-xs text-zinc-500">Face the camera in good light and fit your face in the oval.</p>
            {levels}
            <div className="flex items-center justify-between">
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setStage("choose");
                }}
                className="rounded-lg px-3 py-2 text-sm text-zinc-600"
              >
                Back
              </button>
              <button type="button" onClick={capture} aria-label="Take photo" className="h-16 w-16 rounded-full border-4 border-teal-700 bg-white shadow-md active:scale-95">
                <span className="m-auto block h-11 w-11 rounded-full bg-teal-700" />
              </button>
              <span className="w-14" />
            </div>
          </div>
        ) : null}

        {stage === "review" ? (
          <div className="mt-3 space-y-3">
            <canvas ref={shot} className="mx-auto block max-h-[55vh] w-full rounded-2xl bg-zinc-100 object-contain" />
            {levels}
            {error ? <p className="text-sm text-red-700">{error}</p> : null}
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => {
                  setSource(null);
                  if (source?.mirror) openCamera();
                  else setStage("choose");
                }}
                className="rounded-xl border border-zinc-300 px-4 py-3 text-sm font-medium"
              >
                {source?.mirror ? "Retake" : "Choose another"}
              </button>
              <button type="button" disabled={busy} onClick={use} className="rounded-xl bg-teal-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50">
                Use this photo
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
