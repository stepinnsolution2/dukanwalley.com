"use client";

// The Online Darzi 3D preview: a figure built from the customer's measurements wearing their
// shalwar kameez, with orbit/zoom, preset views and close-ups, and a snapshot for the order.
import { useEffect, useMemo, useRef, useState } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { ContactShadows, Environment, Lightformer, OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type { OrbitControls as OrbitControlsImpl } from "three-stdlib";
import type { DesignChoice, Wearer } from "@/lib/darzi/catalog";
import {
  armLine,
  bodyFrame,
  collarGeometry,
  cuffGeometry,
  faceGeometry,
  handGeometry,
  headFrame,
  qameezBodyGeometry,
  qameezPatch,
  qameezShape,
  shalwarLegGeometry,
  shalwarSeatGeometry,
  sleeveGeometry,
  thetaForWidth,
  type Body,
  type Frame,
  type Qameez,
} from "./geometry";
import { DEFAULT_CROP, faceTexture, fabricTextures, type PhotoCrop } from "./textures";
import { loadDefaultHead, withNeck } from "./default-head";
import type { HeadCutout } from "./head-cutout";

export type SuitLook = {
  wearer: Wearer;
  body: Body;
  choice: DesignChoice;
  pattern: string;
  textureUrl: string | null;
  /** The texture is a photo of the real coloured cloth: shown as is, not tinted. */
  textureColored?: boolean;
  colorHex: string;
  skin: string;
  photo: HTMLImageElement | null;
  crop: PhotoCrop;
  /** The customer's own head cut out of their photo; replaces the default head when set. */
  head?: HeadCutout | null;
};

export type ViewName = "front" | "back" | "left" | "right" | "collar" | "cuff" | "full";

export type PreviewApi = {
  setView: (v: ViewName) => void;
  /** Front view picture of the current design (PNG), for the order and the tailor. */
  capture: () => Promise<Blob | null>;
};

const BUTTON_COLORS: Record<string, { color: string; metal: number; rough: number }> = {
  white: { color: "#f3f1ea", metal: 0, rough: 0.35 },
  black: { color: "#141414", metal: 0, rough: 0.3 },
  metal: { color: "#c9a24a", metal: 0.9, rough: 0.3 },
};

type Disposable = THREE.BufferGeometry | THREE.Texture | THREE.Material | null | undefined;

/** Frees GPU memory of geometries/materials this component made once they're replaced or it unmounts. */
function useDispose(...items: Disposable[]) {
  const held = useRef<Disposable[]>([]);
  useEffect(() => {
    for (const old of held.current) if (old && !items.includes(old)) old.dispose();
    held.current = items;
  });
  useEffect(() => () => held.current.forEach((i) => i?.dispose()), []);
}

/** Fabric material: weave or the admin's texture photo, tinted to the chosen colour, with cloth sheen. */
function useFabric(pattern: string, colorHex: string, textureUrl: string | null, textureColored = false) {
  const tex = useMemo(() => fabricTextures(pattern, textureUrl ? "#ffffff" : colorHex), [pattern, colorHex, textureUrl]);
  const material = useMemo(() => {
    const m = new THREE.MeshPhysicalMaterial({
      map: tex.map,
      normalMap: tex.normalMap,
      normalScale: new THREE.Vector2(0.55, 0.55),
      color: textureUrl && !textureColored ? new THREE.Color(colorHex) : new THREE.Color("#ffffff"),
      roughness: 0.86,
      sheen: 0.7,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(colorHex).lerp(new THREE.Color("#ffffff"), 0.45),
      side: THREE.DoubleSide,
    });
    return m;
  }, [tex, colorHex, textureUrl, textureColored]);
  // A texture photo replaces the drawn colour once loaded.
  useEffect(() => {
    if (!textureUrl) return;
    let alive = true;
    let loaded: THREE.Texture | null = null;
    new THREE.TextureLoader().load(textureUrl, (t) => {
      if (!alive) return t.dispose();
      t.colorSpace = THREE.SRGBColorSpace;
      t.wrapS = t.wrapT = THREE.RepeatWrapping;
      t.anisotropy = 8;
      loaded = t;
      material.map = t;
      material.needsUpdate = true;
    });
    return () => {
      alive = false;
      loaded?.dispose();
    };
  }, [textureUrl, material]);
  const trim = useMemo(() => {
    const m = material.clone();
    m.color = m.color.clone().multiplyScalar(0.9);
    return m;
  }, [material]);
  useEffect(() => () => (tex.dispose(), material.dispose(), trim.dispose()), [tex, material, trim]);
  return { material, trim };
}

const gold = new THREE.MeshStandardMaterial({ color: "#c9a24a", metalness: 0.85, roughness: 0.32 });
const stitchMat = new THREE.MeshStandardMaterial({ color: "#2a2a2a", roughness: 0.9, transparent: true, opacity: 0.55 });

function tube(points: THREE.Vector3[], radius: number, closed = false) {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), Math.max(16, points.length * 2), radius, 6, closed);
}

function Placket({ m, q, f, choice, trim, buttonMat }: { m: Body; q: Qameez; f: Frame; choice: DesignChoice; trim: THREE.Material; buttonMat: THREE.Material }) {
  // The opening is as deep as the front neck depth; a long placket goes further down the chest.
  const depth = Math.max(0.05, m.frontNeckDepth / 100) * (choice.options.placket === "long" ? 1.7 : 1);
  const top = f.neckBase - 0.004;
  const bottom = top - depth;
  const geo = useMemo(() => {
    const w = thetaForWidth(q, (top + bottom) / 2, 0.017 * f.s);
    return qameezPatch(q, -w, w, top, bottom, 0.0025);
  }, [q, f, top, bottom]);
  const edges = useMemo(() => {
    const w = thetaForWidth(q, (top + bottom) / 2, 0.017 * f.s);
    const line = (theta: number) => tube(Array.from({ length: 8 }, (_, i) => q.point(theta, top - ((top - bottom) * i) / 7, 0.0035, false)), 0.0009);
    return [line(-w), line(w)];
  }, [q, f, top, bottom]);
  const gems = useMemo(() => {
    if (choice.extras.includes("embroidery-placket")) {
      const w = thetaForWidth(q, (top + bottom) / 2, 0.022 * f.s);
      return [-1, 1].map((sd) => tube(Array.from({ length: 10 }, (_, i) => q.point(sd * w, top - ((top - bottom) * i) / 9, 0.004, false)), 0.0022));
    }
    return [];
  }, [q, f, top, bottom, choice.extras]);
  const count = Number(choice.options.buttons ?? 3);
  const buttons = useMemo(() => {
    if (choice.options.placket === "hidden") return [];
    return Array.from({ length: count }, (_, i) => q.point(0, top - 0.018 * f.s - ((depth - 0.03 * f.s) * i) / Math.max(1, count - 1), 0.006, false));
  }, [q, f, top, depth, count, choice.options.placket]);
  useDispose(geo, ...edges, ...gems);
  return (
    <group>
      <mesh geometry={geo} material={trim} />
      {edges.map((g, i) => (
        <mesh key={i} geometry={g} material={stitchMat} />
      ))}
      {gems.map((g, i) => (
        <mesh key={`e${i}`} geometry={g} material={gold} />
      ))}
      {buttons.map((p, i) => (
        <mesh key={`b${i}`} position={p} scale={[1, 1, 0.45]}>
          <sphereGeometry args={[0.0062 * f.s, 16, 12]} />
          <primitive object={buttonMat} attach="material" />
        </mesh>
      ))}
    </group>
  );
}

function Pockets({ q, f, choice, trim }: { q: Qameez; f: Frame; choice: DesignChoice; trim: THREE.Material }) {
  const chest = useMemo(() => {
    if (choice.options.chestPocket !== "left") return null;
    const y0 = f.chestY + 0.03 * f.s;
    const y1 = y0 - 0.12 * f.s;
    const t0 = thetaForWidth(q, y0, 0.055 * f.s);
    const t1 = thetaForWidth(q, y0, 0.165 * f.s);
    return {
      patch: qameezPatch(q, t0, t1, y0, y1, 0.003),
      stitch: tube([t0, (t0 + t1) / 2, t1].map((t) => q.point(t, y0 - 0.008, 0.0042, false)), 0.0008),
    };
  }, [q, f, choice.options.chestPocket]);
  const sides = useMemo(() => {
    const which = choice.options.sidePockets;
    const list: THREE.BufferGeometry[] = [];
    const sidesWanted = which === "both" ? [1, -1] : which === "one" ? [-1] : [];
    for (const sd of sidesWanted) {
      const theta = sd > 0 ? Math.PI / 2 - 0.2 : Math.PI * 1.5 + 0.2;
      list.push(tube(Array.from({ length: 6 }, (_, i) => q.point(theta, f.hipY + 0.07 * f.s - (0.16 * f.s * i) / 5, 0.003)), 0.0016));
    }
    return list;
  }, [q, f, choice.options.sidePockets]);
  useDispose(chest?.patch, chest?.stitch, ...sides);
  return (
    <group>
      {chest ? (
        <>
          <mesh geometry={chest.patch} material={trim} />
          <mesh geometry={chest.stitch} material={stitchMat} />
        </>
      ) : null}
      {sides.map((g, i) => (
        <mesh key={i} geometry={g} material={stitchMat} />
      ))}
    </group>
  );
}

function HemStitch({ q, double }: { q: Qameez; double: boolean }) {
  const lines = useMemo(() => {
    const ring = (lift: number) =>
      tube(
        Array.from({ length: 96 }, (_, i) => {
          const theta = (i / 96) * Math.PI * 2;
          return q.point(theta, q.hemAt(theta) + lift, 0.0015);
        }),
        0.0007,
        true,
      );
    return double ? [ring(0.012), ring(0.018)] : [ring(0.014)];
  }, [q, double]);
  useDispose(...lines);
  return (
    <>
      {lines.map((g, i) => (
        <mesh key={i} geometry={g} material={stitchMat} />
      ))}
    </>
  );
}

function Arm({ m, q, f, side, choice, fabric, trim, skin, buttonMat }: { m: Body; q: Qameez; f: Frame; side: 1 | -1; choice: DesignChoice; fabric: THREE.Material; trim: THREE.Material; skin: THREE.Material; buttonMat: THREE.Material }) {
  const full = choice.options.sleeve !== "half";
  const cuffKind = full ? (choice.options.cuff ?? "square") : "plain";
  const sleeve = useMemo(() => sleeveGeometry(m, q, f, side, full, cuffKind === "plain"), [m, q, f, side, full, cuffKind]);
  const cuff = useMemo(
    () => (cuffKind === "plain" ? null : cuffGeometry(sleeve.end, sleeve.dir, sleeve.e1, sleeve.e2, sleeve.endRadius, f, cuffKind === "round")),
    [sleeve, f, cuffKind],
  );
  const embroidered = cuff && choice.extras.includes("embroidery-cuffs");
  const trims = useMemo(() => {
    if (!embroidered) return [];
    const ring = (back: number) =>
      tube(
        Array.from({ length: 24 }, (_, i) => {
          const th = (i / 24) * Math.PI * 2;
          return sleeve.end
            .clone()
            .addScaledVector(sleeve.dir, -back)
            .addScaledVector(sleeve.e1, Math.cos(th) * (sleeve.endRadius + 0.0045))
            .addScaledVector(sleeve.e2, Math.sin(th) * (sleeve.endRadius + 0.0045) * 0.9);
        }),
        0.0018,
        true,
      );
    return [ring(0.008 * f.s), ring(0.052 * f.s)];
  }, [embroidered, sleeve, f]);
  // Bare forearm for half sleeves, then the hand.
  const arm = useMemo(() => {
    const { start, dir, inset } = armLine(m, q, f, side);
    const wristAt = start.clone().addScaledVector(dir, inset + m.sleeveLength / 100);
    const forearm = !full
      ? (() => {
          const a = sleeve.end.clone().addScaledVector(dir, -0.02);
          const curve = new THREE.LineCurve3(a, wristAt);
          return new THREE.TubeGeometry(curve, 8, (m.wrist + 3) / 100 / (2 * Math.PI), 16, false);
        })()
      : null;
    // The hand's wrist starts a little inside the cuff so no gap shows.
    return { forearm, hand: wristAt.clone().addScaledVector(dir, -0.012 * f.s), dir };
  }, [m, q, f, side, full, sleeve]);
  const hand = useMemo(() => handGeometry(f.s, side), [f.s, side]);
  const cuffButtons = Number(choice.options.cuffButtons ?? 1);
  useDispose(sleeve.geometry, cuff, arm.forearm, hand, ...trims);
  // The hand is modelled hanging straight down; turn it to follow the arm.
  const handTurn = useMemo(() => new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, -1, 0), arm.dir), [arm.dir]);
  return (
    <group>
      <mesh geometry={sleeve.geometry} material={fabric} />
      {cuff ? <mesh geometry={cuff} material={trim} /> : null}
      {trims.map((g, i) => (
        <mesh key={i} geometry={g} material={gold} />
      ))}
      {cuff
        ? Array.from({ length: cuffButtons }, (_, i) => (
            <mesh
              key={i}
              position={sleeve.end
                .clone()
                .addScaledVector(sleeve.dir, -0.022 * f.s - i * 0.016 * f.s)
                .addScaledVector(sleeve.e2, sleeve.endRadius * 0.9 + 0.004)}
              scale={[1, 1, 0.45]}
            >
              <sphereGeometry args={[0.0052 * f.s, 12, 10]} />
              <primitive object={buttonMat} attach="material" />
            </mesh>
          ))
        : null}
      {arm.forearm ? <mesh geometry={arm.forearm} material={skin} /> : null}
      <mesh geometry={hand} position={arm.hand} quaternion={handTurn} material={skin} />
    </group>
  );
}

function Collar({ q, f, choice, trim }: { q: Qameez; f: Frame; choice: DesignChoice; trim: THREE.Material }) {
  const kind = choice.options.collar ?? "shirt";
  const geo = useMemo(() => (kind === "round" ? null : collarGeometry(q, f, kind)), [q, f, kind]);
  const neckTrim = useMemo(() => {
    if (kind !== "round") return null;
    return tube(
      Array.from({ length: 48 }, (_, i) => {
        const th = 0.12 + (i / 47) * (Math.PI * 2 - 0.24);
        return new THREE.Vector3((q.neck.a + 0.004) * Math.sin(th), f.neckBase, (q.neck.b + 0.004) * Math.cos(th));
      }),
      0.003,
    );
  }, [q, f, kind]);
  const embroidery = useMemo(() => {
    if (!choice.extras.includes("embroidery-collar") || kind === "round") return null;
    const r = { a: q.neck.a + 0.0065, b: q.neck.b + 0.0065 };
    const y = f.neckBase + 0.03 * f.s;
    return tube(
      Array.from({ length: 48 }, (_, i) => {
        const th = 0.18 + (i / 47) * (Math.PI * 2 - 0.36);
        return new THREE.Vector3(r.a * 0.95 * Math.sin(th), y, r.b * 0.95 * Math.cos(th));
      }),
      0.0022,
    );
  }, [q, f, kind, choice.extras]);
  useDispose(geo?.band, geo?.leaf, neckTrim, embroidery);
  return (
    <group>
      {geo ? <mesh geometry={geo.band} material={trim} /> : null}
      {geo?.leaf ? <mesh geometry={geo.leaf} material={trim} /> : null}
      {neckTrim ? <mesh geometry={neckTrim} material={trim} /> : null}
      {embroidery ? <mesh geometry={embroidery} material={gold} /> : null}
    </group>
  );
}

/**
 * The customer's real head (face and hair from their photo) in place of the default one: a cut-out
 * that turns to face the camera, showing the hair-coloured outline from behind. Its size and
 * place come from the face in the photo, fitted to the figure's head; the photo sliders fine-tune.
 */
function PhotoHead({ f, look, cut }: { f: Frame; look: SuitLook; cut: HeadCutout }) {
  const head = headFrame(f);
  // Hairline to chin is about 0.78 of the whole head's height; the chin sits at the bottom of the head.
  const faceH = head.ry * 2 * 0.78 * look.crop.zoom;
  const h = faceH / Math.max(0.05, cut.face.bottom - cut.face.top);
  const w = h * cut.aspect;
  // Chin a little below the plain head's, so the visible neck is a natural length.
  const chinY = head.center.y - head.ry * 0.97 - 0.014 * f.s;
  const y = chinY - (0.5 - cut.face.bottom) * h - look.crop.y * head.ry * 2;
  const x = -(cut.face.cx - 0.5) * w + look.crop.x * head.rx * 2;
  // A neck is drawn into the picture below the chin, down to the top of the collar (the picture
  // sits in front of the collar, so it must stop there), so the face flows into the neck.
  const round = (look.choice.options.collar ?? "shirt") === "round";
  const collarTop = round ? f.neckBase + 0.006 * f.s : f.neckBase + 0.03 * f.s;
  const ch = cut.front.height;
  const extPx = Math.max(0, Math.round(((y - h / 2 - collarTop) / h) * ch));
  const h2 = (h * (ch + extPx)) / ch;
  const y2 = y + h / 2 - h2 / 2;

  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.6 }), [look.skin]);
  const [frontTex, backTex] = useMemo(() => {
    const make = (c: HTMLCanvasElement, mirror: boolean) => {
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.SRGBColorSpace;
      t.anisotropy = 8;
      if (mirror) {
        t.wrapS = THREE.RepeatWrapping;
        t.repeat.x = -1;
      }
      return t;
    };
    return [make(withNeck(cut.front, cut, extPx, cut.skin), false), make(withNeck(cut.back, cut, extPx, cut.skin), true)];
  }, [cut, extPx]);
  const mats = useMemo(
    () =>
      [frontTex, backTex].map(
        (map) => new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.08, side: THREE.DoubleSide, toneMapped: false }),
      ),
    [frontTex, backTex],
  );
  const plane = useMemo(() => new THREE.PlaneGeometry(1, 1), []);
  useDispose(skin, frontTex, backTex, ...mats, plane);

  const turn = useRef<THREE.Group>(null);
  const front = useRef<THREE.Mesh>(null);
  const back = useRef<THREE.Mesh>(null);
  const camLocal = useMemo(() => new THREE.Vector3(), []);
  useFrame(({ camera }) => {
    const g = turn.current;
    if (!g?.parent) return;
    camLocal.copy(camera.position);
    g.parent.worldToLocal(camLocal);
    const angle = Math.atan2(camLocal.x - head.center.x, camLocal.z - head.center.z);
    g.rotation.y = angle;
    const behind = Math.abs(angle) > 1.75;
    if (front.current) front.current.visible = !behind;
    if (back.current) back.current.visible = behind;
  });

  const neckR = f.neckR;
  // A short 3D neck fills the collar opening, kept below the collar's top edge; above the collar
  // only the drawn neck shows.
  const neckTop = collarTop - 0.004 * f.s;
  return (
    <group>
      <mesh position={[0, (f.neckBase + neckTop) / 2, 0]} material={skin}>
        <cylinderGeometry args={[neckR * 0.9, neckR * 0.95, neckTop - f.neckBase, 24]} />
      </mesh>
      <group ref={turn} position={[head.center.x, 0, head.center.z]}>
        {/* In front of the neck, roughly where the face would be. */}
        <mesh ref={front} geometry={plane} material={mats[0]} position={[x, y2, head.rz * 0.8]} scale={[w, h2, 1]} />
        <mesh ref={back} geometry={plane} material={mats[1]} position={[-x, y2, head.rz * 0.8]} scale={[w, h2, 1]} visible={false} />
      </group>
    </group>
  );
}

function Head({ f, look }: { f: Frame; look: SuitLook }) {
  // A photo with no face found goes on the plain 3D head; with no photo, the default photo head.
  const fallback = useDefaultHead(!look.head && !look.photo);
  if (look.head) return <PhotoHead f={f} look={look} cut={look.head} />;
  if (!look.photo && fallback) return <PhotoHead f={f} look={{ ...look, crop: DEFAULT_CROP }} cut={fallback} />;
  return <DefaultHead f={f} look={look} />;
}

/** The default photo head, once its image has loaded (the plain 3D head shows until then). */
function useDefaultHead(wanted: boolean) {
  const [head, setHead] = useState<HeadCutout | null>(null);
  useEffect(() => {
    if (!wanted || head) return;
    let live = true;
    loadDefaultHead()
      .then((h) => live && setHead(h))
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [wanted, head]);
  return head;
}

function DefaultHead({ f, look }: { f: Frame; look: SuitLook }) {
  const head = headFrame(f);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.6 }), [look.skin]);
  const faceTex = useMemo(() => faceTexture(look.skin, look.photo, look.crop, look.wearer), [look.skin, look.photo, look.crop, look.wearer]);
  const faceMat = useMemo(
    () => new THREE.MeshStandardMaterial({ map: faceTex, transparent: true, roughness: 0.62, polygonOffset: true, polygonOffsetFactor: -2 }),
    [faceTex],
  );
  const faceGeo = useMemo(() => faceGeometry(f), [f]);
  const hair = useMemo(() => new THREE.MeshStandardMaterial({ color: "#1d1510", roughness: 0.75 }), []);
  useDispose(skin, faceTex, faceMat, faceGeo, hair);
  const neckR = f.neckR;
  return (
    <group>
      {/* Neck */}
      <mesh position={[0, f.neckBase + (head.center.y - f.neckBase) * 0.35, 0]} material={skin}>
        <cylinderGeometry args={[neckR * 0.95, neckR, (head.center.y - f.neckBase) * 0.9, 24]} />
      </mesh>
      <mesh position={head.center} scale={[head.rx, head.ry, head.rz]} material={skin}>
        <sphereGeometry args={[1, 48, 36]} />
      </mesh>
      <mesh geometry={faceGeo} material={faceMat} />
      {/* Ears */}
      {[-1, 1].map((sd) => (
        <mesh key={sd} position={[sd * head.rx * 0.98, head.center.y + head.ry * 0.02, -head.rz * 0.05]} scale={[0.25, 1, 0.6]} material={skin}>
          <sphereGeometry args={[head.ry * 0.22, 16, 12]} />
        </mesh>
      ))}
      {/* Hair */}
      <mesh position={[head.center.x, head.center.y + head.ry * 0.04, head.center.z - head.rz * 0.06]} scale={[head.rx * 1.06, head.ry * 1.02, head.rz * 1.06]} rotation={[-0.3, 0, 0]} material={hair}>
        <sphereGeometry args={[1, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.46]} />
      </mesh>
    </group>
  );
}

function Feet({ f, skin }: { f: Frame; skin: THREE.Material }) {
  const shoe = useMemo(() => new THREE.MeshStandardMaterial({ color: "#3a2618", roughness: 0.5 }), []);
  const gem = useMemo(() => new THREE.MeshStandardMaterial({ color: "#b8923e", metalness: 0.7, roughness: 0.4 }), []);
  useDispose(shoe, gem);
  const s = f.s;
  const ankleTop = f.ankleY + 0.02;
  return (
    <group>
      {[-1, 1].map((sd) => (
        <group key={sd} position={[sd * 0.09 * s, 0, 0]}>
          {ankleTop > 0.06 * s ? (
            <mesh position={[0, (ankleTop + 0.04 * s) / 2, 0]} material={skin}>
              <cylinderGeometry args={[0.03 * s, 0.032 * s, ankleTop - 0.04 * s, 16]} />
            </mesh>
          ) : null}
          {/* Khussa */}
          <mesh position={[0, 0.026 * s, 0.035 * s]} scale={[0.046 * s, 0.03 * s, 0.13 * s]} material={shoe}>
            <sphereGeometry args={[1, 24, 16]} />
          </mesh>
          <mesh position={[0, 0.05 * s, 0.1 * s]} scale={[0.02 * s, 0.006 * s, 0.03 * s]} material={gem}>
            <sphereGeometry args={[1, 12, 8]} />
          </mesh>
        </group>
      ))}
    </group>
  );
}

function Suit({ look }: { look: SuitLook }) {
  const { body: m, choice, wearer } = look;
  const f = useMemo(() => bodyFrame(m, wearer), [m, wearer]);
  const q = useMemo(() => qameezShape(m, f, choice), [m, f, choice]);
  const bodyGeo = useMemo(() => qameezBodyGeometry(q, f), [q, f]);
  const style = choice.options.shalwar ?? "traditional";
  const legs = useMemo(() => [shalwarLegGeometry(m, q, f, 1, style), shalwarLegGeometry(m, q, f, -1, style)], [m, q, f, style]);
  const seat = useMemo(() => shalwarSeatGeometry(m, q, f), [m, q, f]);
  useDispose(bodyGeo, seat, ...legs);
  const { material, trim } = useFabric(look.pattern, look.colorHex, look.textureUrl, look.textureColored);
  const skin = useMemo(() => new THREE.MeshStandardMaterial({ color: look.skin, roughness: 0.6 }), [look.skin]);
  const buttonMat = useMemo(() => {
    const b = BUTTON_COLORS[choice.options.buttonStyle ?? ""];
    if (b) return new THREE.MeshStandardMaterial({ color: b.color, metalness: b.metal, roughness: b.rough });
    return new THREE.MeshStandardMaterial({ color: new THREE.Color(look.colorHex).multiplyScalar(0.7), roughness: 0.4 });
  }, [choice.options.buttonStyle, look.colorHex]);
  useDispose(skin, buttonMat);
  return (
    <group>
      <mesh geometry={bodyGeo} material={material} />
      <Collar q={q} f={f} choice={choice} trim={material} />
      <Placket m={m} q={q} f={f} choice={choice} trim={trim} buttonMat={buttonMat} />
      <Pockets q={q} f={f} choice={choice} trim={trim} />
      <HemStitch q={q} double={choice.options.stitching === "double"} />
      {([1, -1] as const).map((sd) => (
        <Arm key={sd} m={m} q={q} f={f} side={sd} choice={choice} fabric={material} trim={trim} skin={skin} buttonMat={buttonMat} />
      ))}
      <mesh geometry={seat} material={material} />
      {legs.map((g, i) => (
        <mesh key={i} geometry={g} material={material} />
      ))}
      <Head f={f} look={look} />
      <Feet f={f} skin={skin} />
    </group>
  );
}

/** Camera presets, eased to; the customer can orbit freely in between. */
function Rig({ look, apiRef }: { look: SuitLook; apiRef: React.RefObject<PreviewApi | null> }) {
  const { camera, gl, scene, controls } = useThree() as unknown as {
    camera: THREE.PerspectiveCamera;
    gl: THREE.WebGLRenderer;
    scene: THREE.Scene;
    controls: OrbitControlsImpl | null;
  };
  const f = useMemo(() => bodyFrame(look.body, look.wearer), [look.body, look.wearer]);
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);

  const presets = useMemo(() => {
    const dist = (f.H * 0.62) / Math.tan(THREE.MathUtils.degToRad(15));
    const mid = new THREE.Vector3(0, f.H * 0.52, 0);
    const at = (az: number, d = dist, target = mid, lift = 0.04) =>
      ({ pos: new THREE.Vector3(Math.sin(az) * d, target.y + lift * f.H, Math.cos(az) * d).add(new THREE.Vector3(target.x, 0, target.z)), target: target.clone() });
    const collarT = new THREE.Vector3(0, f.neckBase - 0.02, 0.05);
    const q = qameezShape(look.body, f, look.choice);
    const { start, dir, inset } = armLine(look.body, q, f, 1);
    const cuffT = start.clone().addScaledVector(dir, inset + (look.choice.options.sleeve === "half" ? 0.5 : 0.95) * (look.body.sleeveLength / 100));
    return {
      full: at(0.35),
      front: at(0),
      back: at(Math.PI),
      left: at(Math.PI / 2),
      right: at(-Math.PI / 2),
      collar: at(0.25, 0.55 * f.s + 0.25, collarT, 0.02),
      cuff: at(0.9, 0.45 * f.s + 0.2, cuffT, 0.02),
    } satisfies Record<ViewName, { pos: THREE.Vector3; target: THREE.Vector3 }>;
  }, [f, look.body, look.choice]);

  // Start at a three-quarter view; re-frame when the height changes a lot.
  const framedFor = useRef(0);
  useEffect(() => {
    // Controls appear a render after the camera; frame once they're there.
    if (!controls || Math.abs(framedFor.current - f.H) < 0.05) return;
    framedFor.current = f.H;
    camera.position.copy(presets.full.pos);
    controls.target.copy(presets.full.target);
    controls.update();
  }, [f.H, presets, camera, controls]);

  useEffect(() => {
    apiRef.current = {
      setView: (v) => (goal.current = presets[v]),
      capture: async () => {
        const prevPos = camera.position.clone();
        const prevTarget = controls?.target.clone();
        camera.position.copy(presets.front.pos);
        camera.lookAt(presets.front.target);
        controls?.target.copy(presets.front.target);
        gl.render(scene, camera);
        const blob = await new Promise<Blob | null>((res) => gl.domElement.toBlob(res, "image/png"));
        camera.position.copy(prevPos);
        if (prevTarget) controls?.target.copy(prevTarget);
        controls?.update();
        return blob;
      },
    };
  }, [apiRef, presets, camera, controls, gl, scene]);

  useFrame((_, dt) => {
    const g = goal.current;
    if (!g || !controls) return;
    const k = 1 - Math.exp(-dt * 5);
    camera.position.lerp(g.pos, k);
    controls.target.lerp(g.target, k);
    controls.update();
    if (camera.position.distanceTo(g.pos) < 0.005) goal.current = null;
  });
  return null;
}

export default function SuitScene({ look, apiRef, autoRotate }: { look: SuitLook; apiRef: React.RefObject<PreviewApi | null>; autoRotate: boolean }) {
  const H = look.body.height / 100;
  return (
    <Canvas
      dpr={[1, 1.75]}
      camera={{ fov: 30, near: 0.05, far: 30, position: [0, H * 0.55, 5] }}
      gl={{ preserveDrawingBuffer: true, antialias: true }}
      style={{ touchAction: "none" }}
    >
      <color attach="background" args={["#eef1f0"]} />
      <hemisphereLight args={["#ffffff", "#b9c2bd", 0.55]} />
      <directionalLight position={[2.5, 4, 3]} intensity={1.6} />
      <directionalLight position={[-3, 2.5, -2]} intensity={0.6} color="#dfe9ff" />
      <Environment resolution={128}>
        <Lightformer intensity={1.6} position={[0, 3, 4]} scale={[6, 3, 1]} />
        <Lightformer intensity={0.8} position={[-4, 2, -1]} rotation-y={Math.PI / 2} scale={[4, 3, 1]} />
        <Lightformer intensity={0.6} position={[4, 1, -3]} rotation-y={-Math.PI / 2} scale={[4, 2, 1]} />
      </Environment>
      <Suit look={look} />
      <ContactShadows position={[0, 0.001, 0]} opacity={0.45} scale={2.2} blur={2.4} far={1.2} resolution={512} />
      <mesh rotation-x={-Math.PI / 2} position={[0, -0.001, 0]}>
        <circleGeometry args={[1.6, 64]} />
        <meshStandardMaterial color="#e3e8e6" roughness={1} />
      </mesh>
      <OrbitControls
        makeDefault
        enablePan={false}
        minDistance={0.35}
        maxDistance={H * 4.5}
        minPolarAngle={0.25}
        maxPolarAngle={Math.PI / 2 - 0.02}
        autoRotate={autoRotate}
        autoRotateSpeed={1.2}
        target={[0, H * 0.52, 0]}
      />
      <Rig look={look} apiRef={apiRef} />
    </Canvas>
  );
}
