"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { PhotoWelcome } from "./photo-welcome";
import { useCart } from "@/components/cart-context";
import { MeasureGuide } from "@/components/darzi/measure-guide";
import { SuitPreview } from "@/components/darzi/suit-preview";
import type { HeadCutout } from "@/components/darzi/head-cutout";
import type { PreviewApi, SuitLook } from "@/components/darzi/suit-scene";
import { DEFAULT_CROP, SKIN_TONES, skinFromPhoto, type PhotoCrop } from "@/components/darzi/textures";
import { DEFAULT_HEAD } from "@/components/darzi/default-head";
import {
  OPTION_GROUPS,
  defaultChoice,
  fabricPrice,
  fabricPriceFrom,
  priceDesign,
  type DarziDefaults,
  type DesignChoice,
  type FabricRow,
  type OptionRow,
  type StitcherRow,
  type Wearer,
} from "@/lib/darzi/catalog";
import {
  MEASUREMENTS,
  checkMeasurements,
  defaultMeasurements,
  DEFAULT_HEIGHT_IN,
  feetAndInches,
  fromUnit,
  toUnit,
  typicalMeasurements,
  type MeasurementIssue,
  type MeasurementKey,
  type Measurements,
  type Unit,
} from "@/lib/darzi/measurements";
import { formatMoney } from "@/lib/markets";

export type DesignerProfile = { id: string; name: string; wearer: Wearer; unit: Unit; values: Measurements };

/** An earlier design opened from the cart or "My designs", to change or order again. */
export type DesignerStart = {
  id: string;
  wearer: Wearer;
  fabricId: string;
  colorName: string;
  stitcherId: string | null;
  choice: DesignChoice;
  measurements: Measurements;
  unit: Unit;
  notes: string | null;
  photoUrl: string | null;
};

type Props = {
  catalog: { fabrics: FabricRow[]; stitchers: StitcherRow[]; options: OptionRow[]; defaults: DarziDefaults };
  profiles: DesignerProfile[];
  signedIn: boolean;
  start: DesignerStart | null;
  initialWearer: Wearer;
  /** Opened from a fabric's product page: start with that fabric and colour. */
  initialFabric?: { fabricId: string; colorName: string } | null;
};

const PHOTO_ASKED = "dw_darzi_photo_asked";
const WIDE = "(min-width: 1024px)";
function subscribeWide(cb: () => void) {
  const mq = window.matchMedia(WIDE);
  mq.addEventListener("change", cb);
  return () => mq.removeEventListener("change", cb);
}
const isWide = () => window.matchMedia(WIDE).matches;

const STEPS = ["Fabric", "Qameez", "Shalwar", "Measurements", "Your photo", "Stitcher", "Review"] as const;

const money = (n: number) => formatMoney("PK", n);

function Card({ selected, onClick, children, disabled }: { selected: boolean; onClick: () => void; children: React.ReactNode; disabled?: boolean }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={selected}
      className={`rounded-xl border p-3 text-left text-sm transition disabled:opacity-40 ${
        selected ? "border-teal-600 bg-teal-50 ring-1 ring-teal-600" : "border-zinc-200 bg-white hover:border-teal-400"
      }`}
    >
      {children}
    </button>
  );
}

export function DarziDesigner({ catalog, profiles, signedIn, start, initialWearer, initialFabric }: Props) {
  const { fabrics, stitchers, options, defaults } = catalog;
  const { reload, openCart } = useCart();
  const preview = useRef<PreviewApi | null>(null);

  const [step, setStep] = useState(0);
  const [wearer, setWearer] = useState<Wearer>(start?.wearer ?? initialWearer);
  const wanted = start ? { fabricId: start.fabricId, colorName: start.colorName } : initialFabric;
  const startFabric = fabrics.find((f) => f.id === wanted?.fabricId) ?? fabrics[0];
  const [fabricId, setFabricId] = useState(startFabric?.id ?? "");
  const [colorName, setColorName] = useState(
    startFabric?.colors.some((c) => c.name === wanted?.colorName) ? wanted!.colorName : (startFabric?.colors[0]?.name ?? ""),
  );
  const [choice, setChoice] = useState<DesignChoice>(() => {
    const base = defaultChoice();
    // Start each group on an offered choice (admins can turn choices off).
    for (const g of OPTION_GROUPS) {
      if (g.multi) continue;
      const offered = options.filter((o) => o.group === g.group);
      const wanted = start?.choice.options[g.group] ?? base.options[g.group];
      base.options[g.group] = offered.some((o) => o.key === wanted) ? wanted : (offered[0]?.key ?? wanted);
    }
    base.extras = (start?.choice.extras ?? []).filter((k) => options.some((o) => o.group === "extras" && o.key === k));
    return base;
  });
  const [unit, setUnit] = useState<Unit>(start?.unit ?? "in");
  // A new design starts from average sizes; they follow Man/Boy until the customer edits one.
  const [values, setValues] = useState<Measurements>(() => start?.measurements ?? defaultMeasurements(start?.wearer ?? initialWearer));
  const [usingDefaults, setUsingDefaults] = useState(!start?.measurements);
  /** What's typed in each box (in the shown unit), so partial input isn't reformatted while typing. */
  const [drafts, setDrafts] = useState<Partial<Record<MeasurementKey, string>>>({});
  const [activeField, setActiveField] = useState<MeasurementKey | null>("height");
  const [showWarnings, setShowWarnings] = useState(false);
  const [serverIssues, setServerIssues] = useState<MeasurementIssue[]>([]);
  const [profileName, setProfileName] = useState("");
  const [saveProfile, setSaveProfile] = useState(signedIn);

  const [consent, setConsent] = useState(false);
  const [photo, setPhoto] = useState<{ file: File | null; url: string; img: HTMLImageElement } | null>(null);
  const [keepPhotoFrom, setKeepPhotoFrom] = useState<string | null>(start?.photoUrl ? start.id : null);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const [crop, setCrop] = useState<PhotoCrop>(DEFAULT_CROP);
  // Starts as the default head's skin, so the neck and hands match its face.
  const [skin, setSkin] = useState<string>(DEFAULT_HEAD.skin);
  /** The customer's head cut out of the photo (face and hair), worn by the 3D figure. */
  const [headCut, setHeadCut] = useState<HeadCutout | null>(null);
  const [cutStatus, setCutStatus] = useState<"idle" | "working" | "done" | "noface" | "failed">("idle");
  const cutFor = useRef<HTMLImageElement | null>(null);

  /** Cuts the head out of the photo in the browser; without a face found, the photo goes on the default head. */
  function makeHeadCut(img: HTMLImageElement) {
    cutFor.current = img;
    setHeadCut(null);
    setCutStatus("working");
    import("@/components/darzi/head-cutout")
      .then(({ cutOutHead }) => cutOutHead(img))
      .then((cut) => {
        if (cutFor.current !== img) return; // another photo was chosen meanwhile
        if (!cut) return setCutStatus("noface");
        setHeadCut(cut);
        setCrop(DEFAULT_CROP);
        setSkin(cut.skin);
        setCutStatus("done");
      })
      .catch(() => {
        if (cutFor.current === img) setCutStatus("failed");
      });
  }

  const [stitcherId, setStitcherId] = useState<string | null>(start?.stitcherId && stitchers.some((s) => s.id === start.stitcherId) ? start.stitcherId : null);
  const [askStitcher, setAskStitcher] = useState<null | "cart" | "save">(null);
  const [notes, setNotes] = useState(start?.notes ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<null | "cart" | "saved">(null);

  // Photo prompt: on arrival (once per visit) and from the "Your photo" step.
  const [askPhoto, setAskPhoto] = useState<null | "intro" | "change">(null);
  useEffect(() => {
    if (start?.photoUrl) return;
    let seen = false;
    try {
      seen = sessionStorage.getItem(PHOTO_ASKED) === "1";
    } catch {}
    if (seen) return;
    const t = window.setTimeout(() => setAskPhoto("intro"), 500);
    return () => window.clearTimeout(t);
  }, [start?.photoUrl]);
  function closePhotoAsk() {
    setAskPhoto(null);
    try {
      sessionStorage.setItem(PHOTO_ASKED, "1");
    } catch {}
  }

  // Phones: the preview sits at the top; once scrolled past, it floats in a small window that can
  // be hidden (a tab stays on the right edge) or made full screen.
  const wide = useSyncExternalStore(subscribeWide, isWide, () => true);
  const slot = useRef<HTMLDivElement>(null);
  const [scrolledPast, setScrolledPast] = useState(false);
  const [floatMode, setFloatMode] = useState<"window" | "hidden">("window");
  const [fullScreen, setFullScreen] = useState(false);
  useEffect(() => {
    const el = slot.current;
    if (wide || !el) return;
    const io = new IntersectionObserver(([e]) => setScrolledPast(e.intersectionRatio < 0.4 && e.boundingClientRect.top < 0), {
      threshold: [0, 0.2, 0.4, 0.6, 1],
    });
    io.observe(el);
    return () => io.disconnect();
  }, [wide]);
  const floating = !wide && scrolledPast && !fullScreen;

  const fabric = fabrics.find((f) => f.id === fabricId) ?? null;
  const color = fabric?.colors.find((c) => c.name === colorName) ?? fabric?.colors[0] ?? null;
  const stitcher = stitchers.find((s) => s.id === stitcherId) ?? null;

  // A photo from an earlier design: load it so the preview shows it again.
  useEffect(() => {
    if (!start?.photoUrl || photo) return;
    const img = new Image();
    img.onload = () => {
      setPhoto({ file: null, url: start.photoUrl!, img });
      makeHeadCut(img);
    };
    img.src = start.photoUrl;
  }, [start?.photoUrl]); // eslint-disable-line react-hooks/exhaustive-deps

  const issues = useMemo(() => checkMeasurements(values, wearer), [values, wearer]);
  const errors = issues.filter((i) => i.level === "error");
  const warnings = issues.filter((i) => i.level === "warning");

  // The 3D figure uses the entered measurements, filling gaps with typical ones for this height.
  const body = useMemo(() => {
    const typical = typicalMeasurements(wearer, values.height && values.height > 80 && values.height < 230 ? values.height : undefined);
    const merged = { ...typical };
    const bad = new Set(issues.filter((i) => i.level === "error").map((i) => i.key));
    for (const def of MEASUREMENTS) {
      const v = values[def.key];
      if (v != null && !bad.has(def.key)) merged[def.key] = v;
    }
    return merged;
  }, [values, wearer, issues]);

  const look: SuitLook = useMemo(
    () => ({
      wearer,
      body,
      choice,
      pattern: fabric?.pattern ?? "plain",
      // A colour's own cloth photo wins over the fabric's (greyscale, tinted) texture.
      textureUrl: color?.textureUrl ?? fabric?.textureUrl ?? null,
      textureColored: !!color?.textureUrl,
      colorHex: color?.hex ?? "#e8e4da",
      skin,
      photo: photo?.img ?? null,
      crop,
      head: photo ? headCut : null,
    }),
    [wearer, body, choice, fabric, color, skin, photo, crop, headCut],
  );

  const price = useMemo(
    () =>
      fabric
        ? priceDesign({ wearer, fabric, color, stitcher, defaults, choice, optionRows: options })
        : { total: 0, lines: [] },
    [wearer, fabric, color, stitcher, defaults, choice, options],
  );
  const stitchDays = stitcher?.deliveryDays ?? defaults.deliveryDays;

  function setOption(group: string, key: string) {
    setChoice((c) => ({ ...c, options: { ...c.options, [group]: key } }));
  }
  function toggleExtra(key: string) {
    setChoice((c) => ({ ...c, extras: c.extras.includes(key) ? c.extras.filter((k) => k !== key) : [...c.extras, key] }));
  }

  function shown(key: MeasurementKey) {
    if (drafts[key] !== undefined) return drafts[key]!;
    const cm = values[key];
    const def = MEASUREMENTS.find((m) => m.key === key);
    return cm == null ? "" : String(toUnit(cm, unit, def));
  }
  function chooseWearer(w: Wearer) {
    setWearer(w);
    if (usingDefaults) {
      setValues(defaultMeasurements(w));
      setDrafts({});
    }
  }
  function setMeasurement(key: MeasurementKey, text: string) {
    setUsingDefaults(false);
    setDrafts((d) => ({ ...d, [key]: text }));
    const def = MEASUREMENTS.find((m) => m.key === key);
    const n = Number(text);
    setValues((v) => {
      const next = { ...v };
      if (text.trim() === "" || !Number.isFinite(n)) delete next[key];
      else next[key] = Math.round(fromUnit(n, unit, def) * 10) / 10;
      return next;
    });
    setServerIssues((list) => list.filter((i) => i.key !== key));
  }
  function changeUnit(u: Unit) {
    setUnit(u);
    setDrafts({});
  }
  function loadProfile(id: string) {
    const p = profiles.find((x) => x.id === id);
    if (!p) return;
    setWearer(p.wearer);
    setUnit(p.unit);
    setValues(p.values);
    setUsingDefaults(false);
    setDrafts({});
    setProfileName(p.name);
  }

  function pickPhoto(file: File | undefined, fullBody: boolean) {
    setPhotoError(null);
    if (!file) return;
    if (!file.type.startsWith("image/")) return setPhotoError("Please choose a photo (JPG or PNG).");
    if (file.size > 10 * 1024 * 1024) return setPhotoError("That photo is larger than 10 MB. Please choose a smaller one.");
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      if (img.width < 200 || img.height < 200) {
        URL.revokeObjectURL(url);
        return setPhotoError("That photo is too small. Please use a clearer, bigger photo.");
      }
      // Full-body photos: zoom in on the head at the top of the picture.
      const c = fullBody ? { zoom: 4, x: 0, y: 0.32 } : { zoom: 1.3, x: 0, y: 0.04 };
      setCrop(c);
      setPhoto({ file, url, img });
      setKeepPhotoFrom(null);
      try {
        setSkin(skinFromPhoto(img, c));
      } catch {
        // keep the chosen skin tone
      }
      makeHeadCut(img);
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
      setPhotoError("We couldn't read that photo. Please try a different one (JPG or PNG).");
    };
    img.src = url;
  }
  function removePhoto() {
    if (photo?.file) URL.revokeObjectURL(photo.url);
    setPhoto(null);
    setKeepPhotoFrom(null);
    setCrop(DEFAULT_CROP);
    cutFor.current = null;
    setHeadCut(null);
    setCutStatus("idle");
    setSkin(DEFAULT_HEAD.skin); // back on the default face
  }

  async function submit(mode: "cart" | "save", stitcherConfirmed = false) {
    setError(null);
    if (!fabric || !color) return setError("Please choose a fabric and colour.");
    if (errors.length) {
      setShowWarnings(true);
      setStep(3);
      return setError("Please complete your measurements first.");
    }
    // No stitcher: remind once more, with the list, before saving.
    if (!stitcherId && !stitcherConfirmed && stitchers.length) return setAskStitcher(mode);
    setAskStitcher(null);
    setBusy(true);
    try {
      const body = new FormData();
      body.set(
        "design",
        JSON.stringify({
          wearer,
          fabricId: fabric.id,
          colorName: color.name,
          stitcherId,
          options: choice.options,
          extras: choice.extras,
          measurements: values,
          unit,
          notes: notes.trim() || undefined,
          photoConsent: photo?.file ? consent : undefined,
          keepPhotoFrom: !photo?.file && keepPhotoFrom ? keepPhotoFrom : undefined,
          saveProfileName: signedIn && saveProfile ? profileName.trim() || (wearer === "BOY" ? "My son" : "Me") : undefined,
        }),
      );
      if (photo?.file) body.set("photo", photo.file);
      const picture = await preview.current?.capture().catch(() => null);
      if (picture) body.set("preview", picture, "preview.png");
      const res = await fetch("/api/darzi/designs", { method: "POST", body });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        if (j.issues?.length) {
          setServerIssues(j.issues);
          setShowWarnings(true);
          setStep(3);
        }
        throw new Error(j.error ?? "Couldn't save your design. Please try again.");
      }
      if (mode === "cart") {
        const add = await fetch("/api/cart", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ productId: j.productId, customDesignId: j.designId, quantity: 1 }),
        });
        const a = await add.json().catch(() => ({}));
        if (!add.ok) throw new Error(typeof a.error === "string" ? a.error : "Couldn't add it to your cart.");
        await reload();
        openCart();
      }
      setDone(mode === "cart" ? "cart" : "saved");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setBusy(false);
    }
  }

  const groupsFor = (section: "qameez" | "shalwar" | "finishing") =>
    OPTION_GROUPS.filter((g) => g.section === section)
      .map((g) => ({ ...g, rows: options.filter((o) => o.group === g.group) }))
      .filter((g) => g.rows.length);

  const issueFor = (key: MeasurementKey) =>
    serverIssues.find((i) => i.key === key) ?? (showWarnings || values[key] != null ? issues.find((i) => i.key === key) : undefined);

  function optionGroups(section: "qameez" | "shalwar" | "finishing") {
    return (
      <div className="space-y-5">
        {groupsFor(section).map((g) => {
          const disabled = (g.group === "cuff" || g.group === "cuffButtons") && choice.options.sleeve === "half";
          const noCuffButtons = g.group === "cuffButtons" && choice.options.cuff === "plain";
          const placketButtons = g.group === "buttons" && choice.options.placket === "hidden";
          return (
            <fieldset key={g.group} disabled={disabled || noCuffButtons} className="disabled:opacity-50">
              <legend className="text-sm font-semibold text-zinc-900">
                {g.label}
                {g.hint ? <span className="ml-2 text-xs font-normal text-zinc-500">{g.hint}</span> : null}
                {placketButtons ? <span className="ml-2 text-xs font-normal text-zinc-500">(hidden under the placket)</span> : null}
              </legend>
              <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
                {g.rows.map((o) => (
                  <Card
                    key={o.key}
                    selected={g.multi ? choice.extras.includes(o.key) : choice.options[g.group] === o.key}
                    onClick={() => (g.multi ? toggleExtra(o.key) : setOption(g.group, o.key))}
                  >
                    <span className="block font-medium">{o.label}</span>
                    {o.description ? <span className="block text-xs text-zinc-500">{o.description}</span> : null}
                    <span className="mt-1 block text-xs text-teal-800">{o.price > 0 ? `+ ${money(o.price)}` : "Included"}</span>
                  </Card>
                ))}
              </div>
            </fieldset>
          );
        })}
      </div>
    );
  }

  if (!fabrics.length) {
    return (
      <p className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
        Online Darzi is being set up. Fabrics will be added soon. Please check back later.
      </p>
    );
  }

  const stepBody = (() => {
    switch (STEPS[step]) {
      case "Fabric":
        return (
          <div className="space-y-5">
            <div>
              <p className="text-sm font-semibold">Who is it for?</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                {(["MAN", "BOY"] as const).map((w) => (
                  <Card key={w} selected={wearer === w} onClick={() => chooseWearer(w)}>
                    <span className="block font-medium">{w === "MAN" ? "Man" : "Boy"}</span>
                    <span className="text-xs text-zinc-500">{w === "MAN" ? "Adult sizes" : "About 3 to 15 years"}</span>
                  </Card>
                ))}
              </div>
            </div>
            <div>
              <p className="text-sm font-semibold">Fabric</p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                {fabrics.map((f) => {
                  const p = fabricPriceFrom(f, wearer);
                  return (
                    <Card
                      key={f.id}
                      selected={f.id === fabricId}
                      onClick={() => {
                        setFabricId(f.id);
                        if (!f.colors.some((c) => c.name === colorName)) setColorName(f.colors[0]?.name ?? "");
                      }}
                    >
                      <span className="flex gap-3">
                        <span
                          className="h-14 w-14 shrink-0 overflow-hidden rounded-lg border border-zinc-200 bg-cover bg-center"
                          style={{ backgroundImage: f.imageUrl ? `url(${f.imageUrl})` : undefined, backgroundColor: f.colors[0]?.hex }}
                        />
                        <span className="min-w-0">
                          <span className="block font-medium">
                            {f.name} {f.isPremium ? <span className="ml-1 rounded bg-amber-100 px-1.5 text-[10px] font-semibold text-amber-800">PREMIUM</span> : null}
                          </span>
                          <span className="block text-xs text-zinc-500">
                            {f.fabricType} · {f.quality} · {f.season}
                          </span>
                          <span className="block text-xs text-teal-800">
                            {p.varies ? "from " : ""}
                            {money(p.min)} fabric
                          </span>
                        </span>
                      </span>
                    </Card>
                  );
                })}
              </div>
              {fabric?.description ? <p className="mt-2 text-sm text-zinc-600">{fabric.description}</p> : null}
            </div>
            {fabric ? (
              <div>
                <p className="text-sm font-semibold">
                  Colour: <span className="font-normal">{color?.name}</span>
                  {color && fabricPriceFrom(fabric, wearer).varies ? (
                    <span className="ml-2 font-normal text-teal-800">{money(fabricPrice(fabric, color, wearer))} fabric</span>
                  ) : null}
                </p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {fabric.colors.map((c) => (
                    <button
                      key={c.name}
                      type="button"
                      title={c.name}
                      aria-label={c.name}
                      aria-pressed={c.name === color?.name}
                      onClick={() => setColorName(c.name)}
                      className={`h-10 w-10 rounded-full border-2 ${c.name === color?.name ? "border-teal-600 ring-2 ring-teal-200" : "border-white shadow"}`}
                      style={{ backgroundColor: c.hex }}
                    />
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      case "Qameez":
        return optionGroups("qameez");
      case "Shalwar":
        return (
          <div className="space-y-6">
            {optionGroups("shalwar")}
            {optionGroups("finishing")}
          </div>
        );
      case "Measurements":
        return (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex overflow-hidden rounded-full border border-zinc-300 text-sm" role="group" aria-label="Unit">
                {(["in", "cm"] as const).map((u) => (
                  <button key={u} type="button" onClick={() => changeUnit(u)} aria-pressed={unit === u} className={unit === u ? "bg-teal-700 px-3 py-1 text-white" : "px-3 py-1"}>
                    {u === "in" ? "Inches" : "Centimetres"}
                  </button>
                ))}
              </div>
              {profiles.length ? (
                <select className="rounded-lg border border-zinc-300 px-2 py-1.5 text-sm" defaultValue="" onChange={(e) => loadProfile(e.target.value)}>
                  <option value="" disabled>
                    Use saved measurements…
                  </option>
                  {profiles.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name} ({p.wearer === "BOY" ? "boy" : "man"})
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
            <p className="text-sm text-zinc-600">
              Measure over light clothing with a soft tape, as your local darzi would. Fields marked <span className="text-red-600">*</span> are needed;
              for the others the tailor uses standard sizes for your build.
            </p>
            {usingDefaults ? (
              <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900">
                These are <strong>average sizes</strong> for a {wearer === "BOY" ? "boy" : "man"} of {feetAndInches(DEFAULT_HEIGHT_IN[wearer] * 2.54)} ({DEFAULT_HEIGHT_IN[wearer]} in).
                Please replace them with your own measurements so your suit fits.
              </p>
            ) : null}
            <div className="grid gap-4 md:grid-cols-[1fr_140px]">
              <div className="space-y-5">
                {(["body", "qameez", "shalwar"] as const).map((section) => (
                  <div key={section}>
                    <h3 className="text-sm font-semibold text-zinc-900">
                      {section === "body" ? "Body" : section === "qameez" ? "Qameez" : "Shalwar"}
                    </h3>
                    <div className="mt-2 grid gap-x-3 gap-y-2 sm:grid-cols-2">
                      {MEASUREMENTS.filter((m) => m.section === section).map((m) => {
                        const issue = issueFor(m.key);
                        const id = `m-${m.key}`;
                        return (
                          <div key={m.key}>
                            <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-xs text-zinc-700">
                              <span>
                                {m.label}
                                {m.required ? <span className="text-red-600"> *</span> : null}
                                {m.local ? <span className="text-zinc-400"> · {m.local}</span> : null}
                              </span>
                            </label>
                            <div className="mt-0.5 flex items-center gap-1">
                              <input
                                id={id}
                                inputMode="decimal"
                                value={shown(m.key)}
                                onChange={(e) => setMeasurement(m.key, e.target.value.replace(/[^\d.]/g, ""))}
                                onFocus={() => setActiveField(m.key)}
                                className={`w-full rounded-lg border px-2 py-1.5 text-sm ${issue?.level === "error" ? "border-red-400" : issue ? "border-amber-400" : "border-zinc-300"}`}
                                aria-describedby={`${id}-help`}
                              />
                              <span className="w-8 text-xs text-zinc-500">{m.kg ? "kg" : unit}</span>
                            </div>
                            {m.key === "height" && values.height ? <p className="text-[11px] text-zinc-500">= {feetAndInches(values.height)}</p> : null}
                            {issue ? (
                              <p className={`text-[11px] ${issue.level === "error" ? "text-red-700" : "text-amber-700"}`}>{issue.message}</p>
                            ) : activeField === m.key ? (
                              <p id={`${id}-help`} className="text-[11px] text-zinc-500">
                                {m.how}
                              </p>
                            ) : null}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <div className="hidden md:block">
                <div className="sticky top-4 h-72 rounded-xl border border-zinc-200 bg-white p-2">
                  <MeasureGuide active={activeField} />
                </div>
              </div>
            </div>
            {warnings.length ? (
              <p className="rounded-lg bg-amber-50 p-3 text-xs text-amber-900">
                {warnings.length} measurement{warnings.length > 1 ? "s look" : " looks"} unusual (marked in orange). Please check, or leave as is if they&apos;re
                right. The tailor will also check your measurements before cutting.
              </p>
            ) : null}
            {signedIn ? (
              <label className="flex flex-wrap items-center gap-2 text-sm">
                <input type="checkbox" checked={saveProfile} onChange={(e) => setSaveProfile(e.target.checked)} />
                Save these measurements as
                <input
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  placeholder={wearer === "BOY" ? "My son" : "Me"}
                  className="w-40 rounded-lg border border-zinc-300 px-2 py-1 text-sm"
                  maxLength={60}
                />
              </label>
            ) : (
              <p className="text-xs text-zinc-500">
                <Link href="/auth/login?next=/darzi" className="text-teal-700 underline">
                  Sign in
                </Link>{" "}
                to save your measurements for next time.
              </p>
            )}
          </div>
        );
      case "Your photo":
        return (
          <div className="space-y-4">
            <p className="text-sm text-zinc-600">
              Add a photo to see yourself in the 3D preview. This is optional; without one we show a default face. Your body shape in the
              preview always comes from your measurements.
            </p>
            <div className="rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs text-zinc-700">
              <p className="font-semibold text-zinc-900">How we use your photo</p>
              <ul className="mt-1 list-disc space-y-0.5 pl-4">
                <li>It is only used to show your face in the 3D preview of this design and to help our tailor.</li>
                <li>It is stored privately: only you and our order team can see it. It is never shown publicly or used for anything else.</li>
                <li>We remove location and camera details from the photo.</li>
                <li>You can delete it any time from My Darzi in your account.</li>
              </ul>
              <label className="mt-2 flex items-start gap-2 text-sm text-zinc-900">
                <input type="checkbox" className="mt-1" checked={consent} onChange={(e) => setConsent(e.target.checked)} />I agree to my photo being
                stored and used for this as described above.
              </label>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={!consent}
                onClick={() => setAskPhoto("change")}
                className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:bg-zinc-100 disabled:text-zinc-400"
              >
                Take a selfie or upload a face photo
              </button>
              {[{ full: true, label: "Upload full-body photo" }].map(({ full, label }) => (
                <label
                  key={label}
                  className={`cursor-pointer rounded-lg border px-3 py-2 text-sm font-medium ${consent ? "border-teal-600 text-teal-800 hover:bg-teal-50" : "cursor-not-allowed border-zinc-200 text-zinc-400"}`}
                >
                  {label}
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    className="sr-only"
                    disabled={!consent}
                    onChange={(e) => {
                      pickPhoto(e.target.files?.[0], full);
                      e.target.value = "";
                    }}
                  />
                </label>
              ))}
              {photo ? (
                <button type="button" onClick={removePhoto} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm text-red-700">
                  Remove photo
                </button>
              ) : null}
            </div>
            {!consent ? <p className="text-xs text-zinc-500">Tick the box above to choose a photo.</p> : null}
            {photoError ? <p className="text-sm text-red-700">{photoError}</p> : null}
            {photo ? (
              <div className="grid gap-3 rounded-xl border border-zinc-200 bg-white p-3 sm:grid-cols-[96px_1fr]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={photo.url} alt="Your photo" className="h-24 w-24 rounded-lg object-cover" />
                <div className="space-y-2 text-xs">
                  {cutStatus === "working" ? (
                    <p className="text-teal-800">Fitting your head and hair onto the 3D figure… (the first time takes a few seconds)</p>
                  ) : cutStatus === "done" ? (
                    <p className="text-zinc-600">Your head and hair are on the figure. If needed, adjust the size and position (use the Front or Collar view).</p>
                  ) : (
                    <>
                      {cutStatus === "noface" ? (
                        <p className="text-amber-800">We couldn&apos;t find a face clearly in this photo, so it is shown on the default head. A front-facing photo in good light works best.</p>
                      ) : cutStatus === "failed" ? (
                        <p className="text-amber-800">Your device couldn&apos;t cut out your head, so the photo is shown on the default head.</p>
                      ) : null}
                      <p className="text-zinc-600">Move and zoom until your face fills the head in the preview (use the Front or Collar view).</p>
                    </>
                  )}
                  {(
                    [
                      ["zoom", "Zoom", 0.6, 6, 0.05],
                      ["x", "Left / right", -0.8, 0.8, 0.01],
                      ["y", "Up / down", -0.8, 0.8, 0.01],
                    ] as const
                  ).map(([k, label, min, max, stepSize]) => (
                    <label key={k} className="flex items-center gap-2">
                      <span className="w-20">{label}</span>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={stepSize}
                        value={crop[k]}
                        onChange={(e) => setCrop((c) => ({ ...c, [k]: Number(e.target.value) }))}
                        className="flex-1"
                      />
                    </label>
                  ))}
                  <button type="button" onClick={() => preview.current?.setView("collar")} className="text-teal-700 underline">
                    Zoom the preview to the face
                  </button>
                </div>
              </div>
            ) : null}
            {/* The default face has its own skin; tones only make sense with the customer's photo. */}
            {photo ? (
              <div>
                <p className="text-sm font-semibold">Skin tone</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {SKIN_TONES.map((t) => (
                    <button
                      key={t.hex}
                      type="button"
                      onClick={() => setSkin(t.hex)}
                      aria-pressed={skin === t.hex}
                      className={`flex items-center gap-2 rounded-full border px-3 py-1 text-xs ${skin === t.hex ? "border-teal-600 bg-teal-50" : "border-zinc-300"}`}
                    >
                      <span className="h-4 w-4 rounded-full" style={{ backgroundColor: t.hex }} />
                      {t.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        );
      case "Stitcher":
        return (
          <div className="space-y-3">
            <p className="text-sm text-zinc-600">Choose the tailor who will stitch your suit. Each has their own price and time.</p>
            {stitchers.length ? (
              <div className="grid gap-2 sm:grid-cols-2">
                {stitchers.map((s) => (
                  <Card key={s.id} selected={s.id === stitcherId} onClick={() => setStitcherId(s.id)}>
                    <span className="block font-medium">{s.name}</span>
                    {s.city ? <span className="block text-xs text-zinc-500">{s.city}</span> : null}
                    {s.description ? <span className="mt-1 block text-xs text-zinc-600">{s.description}</span> : null}
                    <span className="mt-1 block text-xs text-teal-800">
                      Stitching {money(wearer === "BOY" ? (s.boyStitchingPrice ?? s.stitchingPrice) : s.stitchingPrice)} · ready in {s.deliveryDays} days
                    </span>
                  </Card>
                ))}
              </div>
            ) : (
              <p className="text-sm text-zinc-600">Our own tailoring team will stitch your suit.</p>
            )}
            {stitcherId ? (
              <button type="button" onClick={() => setStitcherId(null)} className="text-xs text-zinc-500 underline">
                Clear my choice
              </button>
            ) : null}
            <label className="block text-sm">
              <span className="font-semibold">Note for the tailor (optional)</span>
              <textarea
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                maxLength={1000}
                rows={3}
                placeholder="e.g. a little loose around the stomach, collar like my white kurta"
                className="mt-1 w-full rounded-lg border border-zinc-300 px-2 py-1.5 text-sm"
              />
            </label>
          </div>
        );
      case "Review":
        return (
          <div className="space-y-4 text-sm">
            <section className="rounded-xl border border-zinc-200 bg-white p-3">
              <h3 className="font-semibold">Your shalwar kameez</h3>
              <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-zinc-500">For</dt>
                <dd>{wearer === "BOY" ? "Boy" : "Man"}</dd>
                <dt className="text-zinc-500">Fabric</dt>
                <dd>
                  {fabric?.name} ({fabric?.fabricType}, {fabric?.quality}), {color?.name}
                </dd>
                {OPTION_GROUPS.filter((g) => !g.multi && choice.options[g.group]).map((g) => {
                  const row = options.find((o) => o.group === g.group && o.key === choice.options[g.group]);
                  if (!row) return null;
                  if ((g.group === "cuff" || g.group === "cuffButtons") && choice.options.sleeve === "half") return null;
                  return [
                    <dt key={`${g.group}t`} className="text-zinc-500">
                      {g.label}
                    </dt>,
                    <dd key={`${g.group}d`}>{row.label}</dd>,
                  ];
                })}
                {choice.extras.length ? (
                  <>
                    <dt className="text-zinc-500">Extras</dt>
                    <dd>{choice.extras.map((k) => options.find((o) => o.group === "extras" && o.key === k)?.label ?? k).join(", ")}</dd>
                  </>
                ) : null}
                <dt className="text-zinc-500">Stitcher</dt>
                <dd>{stitcher ? stitcher.name : <span className="text-amber-700">Not chosen</span>}</dd>
                <dt className="text-zinc-500">Photo</dt>
                <dd>{photo ? (photo.file ? "Added (used for the preview)" : "From your earlier design") : "None (default face)"}</dd>
              </dl>
              <button type="button" onClick={() => setStep(0)} className="mt-2 text-xs text-teal-700 underline">
                Change design
              </button>
            </section>
            <section className="rounded-xl border border-zinc-200 bg-white p-3">
              <h3 className="font-semibold">Measurements ({unit === "in" ? "inches" : "cm"})</h3>
              <dl className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 sm:grid-cols-3">
                {MEASUREMENTS.filter((m) => values[m.key] != null).map((m) => (
                  <div key={m.key}>
                    <dt className="text-xs text-zinc-500">{m.label}</dt>
                    <dd>
                      {toUnit(values[m.key]!, unit, m)} {m.kg ? "kg" : unit}
                    </dd>
                  </div>
                ))}
              </dl>
              <button type="button" onClick={() => setStep(3)} className="mt-2 text-xs text-teal-700 underline">
                Edit measurements
              </button>
            </section>
            <section className="rounded-xl border border-zinc-200 bg-white p-3">
              <h3 className="font-semibold">Price</h3>
              <ul className="mt-2 space-y-1">
                {price.lines.map((l) => (
                  <li key={l.label} className="flex justify-between gap-2">
                    <span>{l.label}</span>
                    <span>{money(l.amount)}</span>
                  </li>
                ))}
                <li className="flex justify-between gap-2 border-t border-zinc-200 pt-1 font-semibold">
                  <span>Total per suit</span>
                  <span>{money(price.total)}</span>
                </li>
              </ul>
              <p className="mt-2 text-xs text-zinc-600">
                Stitching takes about {stitchDays} days, then delivery in {defaults.shippingDays} working days (about {stitchDays + defaults.shippingDays}{" "}
                days in total).
              </p>
            </section>
            <p className="text-xs text-zinc-500">
              The 3D preview shows style and colour; it is an approximate virtual fit, not a guarantee of the physical fit. Your suit is cut from your
              measurements.
            </p>
          </div>
        );
    }
  })();

  return (
    <div className="lg:grid lg:grid-cols-[minmax(0,1fr)_minmax(0,1.05fr)] lg:gap-6">
      {/* Preview: on the right on wide screens. On phones at the top of the page, then (once
          scrolled past) in a floating window; the same 3D view moves, it is never drawn twice. */}
      <div className="lg:order-2">
        <div ref={slot} className="h-[46vh] lg:sticky lg:top-4 lg:h-[calc(100vh-6rem)] lg:max-h-[820px]">
          <div
            className={
              fullScreen
                ? "fixed inset-0 z-[55] flex flex-col bg-white p-2"
                : floating
                  ? floatMode === "hidden"
                    ? "hidden"
                    : "fixed right-2 top-[4.5rem] z-[45] flex h-[min(46vh,400px)] w-[min(62vw,300px)] flex-col overflow-hidden rounded-2xl border border-zinc-300 bg-white shadow-2xl"
                  : "relative flex h-full flex-col"
            }
          >
            {!wide && (floating || fullScreen) ? (
              <div className="flex items-center justify-between gap-1 border-b border-zinc-200 bg-white px-2 py-1">
                <span className="text-xs font-semibold text-zinc-700">Your 3D preview</span>
                <span className="flex gap-1">
                  {!fullScreen ? (
                    <button type="button" onClick={() => setFloatMode("hidden")} aria-label="Hide 3D preview" className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100">
                      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
                        <path d="M5 12h14" />
                      </svg>
                    </button>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => setFullScreen((x) => !x)}
                    aria-label={fullScreen ? "Make 3D preview small" : "Make 3D preview full screen"}
                    className="rounded-md p-1.5 text-zinc-600 hover:bg-zinc-100"
                  >
                    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                      {fullScreen ? <path d="M9 4v5H4M15 4v5h5M9 20v-5H4M15 20v-5h5" /> : <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />}
                    </svg>
                  </button>
                </span>
              </div>
            ) : null}
            <div className="relative min-h-0 flex-1">
              <SuitPreview look={look} apiRef={preview} compact={floating} />
              {!wide && !floating && !fullScreen ? (
                <button
                  type="button"
                  onClick={() => setFullScreen(true)}
                  aria-label="Make 3D preview full screen"
                  className="absolute right-2 top-2 rounded-full bg-white/90 p-2 text-zinc-700 shadow-sm"
                >
                  <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
                    <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
                  </svg>
                </button>
              ) : null}
            </div>
          </div>
        </div>
        {floating && floatMode === "hidden" ? (
          <button
            type="button"
            onClick={() => setFloatMode("window")}
            aria-label="Show 3D preview"
            className="fixed right-0 top-1/2 z-[45] flex -translate-y-1/2 flex-col items-center gap-0.5 rounded-l-xl bg-teal-700 px-2 py-3 text-white shadow-lg"
          >
            <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden>
              <circle cx="12" cy="4.5" r="2.5" />
              <path d="M8 21V12L6 13V9l3-2h6l3 2v4l-2-1v9M10 21v-6h4v6" />
            </svg>
            <span className="text-[10px] font-bold">3D</span>
          </button>
        ) : null}
      </div>

      <div className="mt-3 lg:order-1 lg:mt-0">
        <ol className="flex gap-1 overflow-x-auto pb-1 text-xs" aria-label="Steps">
          {STEPS.map((s, i) => (
            <li key={s}>
              <button
                type="button"
                onClick={() => setStep(i)}
                aria-current={i === step ? "step" : undefined}
                className={`whitespace-nowrap rounded-full px-3 py-1 font-medium ${i === step ? "bg-teal-700 text-white" : "bg-white text-zinc-700 ring-1 ring-zinc-200"}`}
              >
                {i + 1}. {s}
              </button>
            </li>
          ))}
        </ol>

        <div className="mt-3 rounded-2xl border border-zinc-200 bg-white p-4">
          <h2 className="mb-3 text-lg font-semibold">{STEPS[step]}</h2>
          {stepBody}
        </div>

        {error ? <p className="mt-3 rounded-lg bg-red-50 p-3 text-sm text-red-800">{error}</p> : null}
        {done === "cart" ? (
          <p className="mt-3 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
            Added to your cart. <Link href="/checkout" className="font-semibold underline">Go to checkout</Link>, or change something and add another.
          </p>
        ) : done === "saved" ? (
          <p className="mt-3 rounded-lg bg-teal-50 p-3 text-sm text-teal-900">
            Design saved.{" "}
            {signedIn ? (
              <Link href="/account/darzi" className="font-semibold underline">
                See My Darzi
              </Link>
            ) : (
              "Sign in before you leave to keep it in your account."
            )}
          </p>
        ) : null}

        {/* Price and navigation */}
        <div className="sticky bottom-0 mt-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-zinc-200 bg-white/95 p-3 shadow-sm backdrop-blur">
          <div>
            <p className="text-xs text-zinc-500">Total per suit</p>
            <p className="text-lg font-semibold">{money(price.total)}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {step > 0 ? (
              <button type="button" onClick={() => setStep(step - 1)} className="rounded-lg border border-zinc-300 px-4 py-2 text-sm">
                Back
              </button>
            ) : null}
            {step < STEPS.length - 1 ? (
              <button
                type="button"
                onClick={() => {
                  if (STEPS[step] === "Measurements") setShowWarnings(true);
                  setStep(step + 1);
                }}
                className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white"
              >
                Next
              </button>
            ) : (
              <>
                <button type="button" disabled={busy} onClick={() => submit("save")} className="rounded-lg border border-teal-700 px-4 py-2 text-sm font-medium text-teal-800 disabled:opacity-50">
                  Save design
                </button>
                <button type="button" disabled={busy} onClick={() => submit("cart")} className="rounded-lg bg-teal-700 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
                  {busy ? "Saving…" : "Add to cart"}
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {askPhoto ? (
        <PhotoWelcome
          intro={askPhoto === "intro"}
          consent={consent}
          onConsent={setConsent}
          onPhoto={(file) => pickPhoto(file, false)}
          onClose={closePhotoAsk}
        />
      ) : null}

      {askStitcher ? (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" role="dialog" aria-modal="true" aria-labelledby="ask-stitcher">
          <div className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-4">
            <h2 id="ask-stitcher" className="text-lg font-semibold">
              You haven&apos;t chosen a stitcher
            </h2>
            <p className="mt-1 text-sm text-zinc-600">Pick a tailor for your suit. If you don&apos;t, our team will choose one for you.</p>
            <div className="mt-3 grid gap-2">
              {stitchers.map((s) => (
                <Card key={s.id} selected={s.id === stitcherId} onClick={() => setStitcherId(s.id)}>
                  <span className="flex justify-between gap-2">
                    <span className="font-medium">{s.name}</span>
                    <span className="text-xs text-teal-800">
                      {money(wearer === "BOY" ? (s.boyStitchingPrice ?? s.stitchingPrice) : s.stitchingPrice)} · {s.deliveryDays} days
                    </span>
                  </span>
                </Card>
              ))}
            </div>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" onClick={() => setAskStitcher(null)} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">
                Go back
              </button>
              <button type="button" onClick={() => submit(askStitcher, true)} className="rounded-lg border border-zinc-300 px-3 py-2 text-sm">
                Continue without a stitcher
              </button>
              <button
                type="button"
                disabled={!stitcherId}
                onClick={() => submit(askStitcher, true)}
                className="rounded-lg bg-teal-700 px-3 py-2 text-sm font-semibold text-white disabled:opacity-40"
              >
                Use this stitcher
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
