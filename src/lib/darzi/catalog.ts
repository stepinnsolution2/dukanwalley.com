// Online Darzi style choices. Pure data, shared by the designer, the 3D preview and the server.
// The keys here are what the 3D preview knows how to draw; admins rename them, set their prices
// and turn them off in Admin › Online Darzi (stored in DarziOption, created from this list).

export type Wearer = "MAN" | "BOY";

export const WEARER_LABELS: Record<Wearer, string> = { MAN: "Man", BOY: "Boy" };

export type OptionGroupDef = {
  group: string;
  label: string;
  section: "qameez" | "shalwar" | "finishing";
  /** Shown under the group title. */
  hint?: string;
  /** Several can be chosen (only "extras"). */
  multi?: boolean;
  choices: { key: string; label: string; price: number; description?: string }[];
};

export const OPTION_GROUPS: OptionGroupDef[] = [
  {
    group: "collar",
    label: "Collar",
    section: "qameez",
    choices: [
      { key: "shirt", label: "Shirt collar", price: 0, description: "Classic folded collar" },
      { key: "ban", label: "Ban (sherwani) collar", price: 0, description: "Short standing band" },
      { key: "round", label: "Round neck (no collar)", price: 0 },
    ],
  },
  {
    group: "placket",
    label: "Front placket (button strip)",
    section: "qameez",
    choices: [
      { key: "classic", label: "Classic, buttons showing", price: 0 },
      { key: "hidden", label: "Hidden buttons", price: 200, description: "Buttons covered by a fold of fabric" },
      { key: "long", label: "Long placket", price: 100, description: "Reaches the middle of the chest" },
    ],
  },
  {
    group: "buttons",
    label: "Number of front buttons",
    section: "qameez",
    choices: [
      { key: "3", label: "3 buttons", price: 0 },
      { key: "4", label: "4 buttons", price: 0 },
      { key: "5", label: "5 buttons", price: 0 },
    ],
  },
  {
    group: "buttonStyle",
    label: "Buttons",
    section: "qameez",
    choices: [
      { key: "matching", label: "Matching the fabric", price: 0 },
      { key: "white", label: "White", price: 0 },
      { key: "black", label: "Black", price: 0 },
      { key: "metal", label: "Metal (gold tone)", price: 150 },
    ],
  },
  {
    group: "chestPocket",
    label: "Chest pocket",
    section: "qameez",
    choices: [
      { key: "none", label: "No chest pocket", price: 0 },
      { key: "left", label: "Chest pocket", price: 0 },
    ],
  },
  {
    group: "sidePockets",
    label: "Side pockets",
    section: "qameez",
    choices: [
      { key: "both", label: "Both sides", price: 0 },
      { key: "one", label: "One side", price: 0 },
      { key: "none", label: "No side pockets", price: 0 },
    ],
  },
  {
    group: "sleeve",
    label: "Sleeves",
    section: "qameez",
    choices: [
      { key: "full", label: "Full sleeves", price: 0 },
      { key: "half", label: "Half sleeves", price: 0 },
    ],
  },
  {
    group: "cuff",
    label: "Cuffs",
    section: "qameez",
    hint: "Only for full sleeves",
    choices: [
      { key: "square", label: "Square cuff", price: 0 },
      { key: "round", label: "Round cuff", price: 100 },
      { key: "plain", label: "No cuff (plain sleeve)", price: 0 },
    ],
  },
  {
    group: "cuffButtons",
    label: "Cuff buttons",
    section: "qameez",
    choices: [
      { key: "1", label: "1 button", price: 0 },
      { key: "2", label: "2 buttons", price: 0 },
    ],
  },
  {
    group: "hem",
    label: "Qameez bottom (daaman)",
    section: "qameez",
    choices: [
      { key: "straight", label: "Straight", price: 0 },
      { key: "round", label: "Round (gol daaman)", price: 0 },
    ],
  },
  {
    group: "slits",
    label: "Side slits (chaak)",
    section: "qameez",
    hint: "Slit height is in the measurements",
    choices: [
      { key: "open", label: "Side slits", price: 0 },
      { key: "closed", label: "No slits (closed sides)", price: 0 },
    ],
  },
  {
    group: "shalwar",
    label: "Shalwar style",
    section: "shalwar",
    choices: [
      { key: "traditional", label: "Traditional loose shalwar", price: 0 },
      { key: "straight", label: "Straight shalwar", price: 0 },
      { key: "slim", label: "Slim shalwar", price: 0 },
      { key: "trouser", label: "Modern trouser style", price: 200 },
    ],
  },
  {
    group: "waistband",
    label: "Waist",
    section: "shalwar",
    choices: [
      { key: "drawstring", label: "Drawstring (azarband)", price: 0 },
      { key: "elastic", label: "Elastic", price: 0 },
      { key: "both", label: "Elastic + drawstring", price: 100 },
    ],
  },
  {
    group: "shalwarPockets",
    label: "Shalwar pockets",
    section: "shalwar",
    choices: [
      { key: "one", label: "One pocket", price: 0 },
      { key: "two", label: "Two pockets", price: 0 },
      { key: "none", label: "No pockets", price: 0 },
    ],
  },
  {
    group: "stitching",
    label: "Stitching",
    section: "finishing",
    choices: [
      { key: "single", label: "Single stitching", price: 0 },
      { key: "double", label: "Double stitching (stronger seams)", price: 300 },
    ],
  },
  {
    group: "extras",
    label: "Embroidery and extras",
    section: "finishing",
    multi: true,
    choices: [
      { key: "embroidery-collar", label: "Embroidered collar", price: 800 },
      { key: "embroidery-placket", label: "Embroidered placket", price: 1200 },
      { key: "embroidery-cuffs", label: "Embroidered cuffs", price: 600 },
    ],
  },
];

export const GROUPS_BY_KEY = new Map(OPTION_GROUPS.map((g) => [g.group, g]));

/** Chosen key per single-choice group, and the chosen extras. */
export type DesignChoice = { options: Record<string, string>; extras: string[] };

/** First choice of each group: what a new design starts with. */
export function defaultChoice(): DesignChoice {
  const options: Record<string, string> = {};
  for (const g of OPTION_GROUPS) if (!g.multi) options[g.group] = g.choices[0].key;
  return { options, extras: [] };
}

/** One option row as the designer receives it from the server (admin labels and prices). */
export type OptionRow = { group: string; key: string; label: string; description: string | null; price: number };

/** Fabric patterns the 3D preview can draw without a texture photo. */
export const FABRIC_PATTERNS = ["plain", "textured", "stripes", "checks"] as const;
export type FabricPattern = (typeof FABRIC_PATTERNS)[number];

/**
 * One colour of a fabric. `price` overrides the fabric's price (men's and boys' alike: the whole
 * suit piece is bought either way). `productId` is the shop product the fabric is ordered from:
 * staff only, removed before the catalogue reaches shoppers.
 */
export type FabricColor = {
  name: string;
  hex: string;
  price?: number;
  productId?: string;
  /** Close-up of this colour's real cloth (from its product photo), already in colour: not tinted. */
  textureUrl?: string;
};

/** Fabric price for one suit in the chosen colour. */
export function fabricPrice(fabric: Pick<FabricRow, "price" | "boyPrice">, color: Pick<FabricColor, "price"> | null | undefined, wearer: Wearer) {
  if (color?.price != null) return color.price;
  return wearer === "BOY" ? (fabric.boyPrice ?? fabric.price) : fabric.price;
}

/** Lowest fabric price over its colours, and whether colours differ in price ("from Rs …"). */
export function fabricPriceFrom(fabric: Pick<FabricRow, "price" | "boyPrice" | "colors">, wearer: Wearer) {
  const prices = fabric.colors.length ? fabric.colors.map((c) => fabricPrice(fabric, c, wearer)) : [fabricPrice(fabric, null, wearer)];
  return { min: Math.min(...prices), varies: new Set(prices).size > 1 };
}

/** A fabric as the designer receives it. */
export type FabricRow = {
  id: string;
  name: string;
  description: string | null;
  fabricType: string;
  quality: string;
  season: string;
  pattern: string;
  isPremium: boolean;
  imageUrl: string | null;
  textureUrl: string | null;
  colors: FabricColor[];
  price: number;
  boyPrice: number | null;
};

export type StitcherRow = {
  id: string;
  name: string;
  description: string | null;
  city: string | null;
  stitchingPrice: number;
  boyStitchingPrice: number | null;
  deliveryDays: number;
};

/** Stitching price and days when the customer doesn't pick a stitcher (Admin › Online Darzi). */
export type DarziDefaults = { stitchingPrice: number; boyStitchingPrice: number; deliveryDays: number; shippingDays: number };

export const DARZI_DEFAULTS: DarziDefaults = { stitchingPrice: 2500, boyStitchingPrice: 1800, deliveryDays: 10, shippingDays: 3 };

export type PriceLine = { label: string; amount: number };

/**
 * Price of one suit: fabric + stitching + options. The server recomputes it from its own rows
 * when the design is saved; the designer uses the same function for the live total.
 */
export function priceDesign(opts: {
  wearer: Wearer;
  fabric: Pick<FabricRow, "name" | "price" | "boyPrice">;
  /** The chosen colour, whose own price (if any) replaces the fabric's. */
  color?: Pick<FabricColor, "name" | "price"> | null;
  stitcher: Pick<StitcherRow, "name" | "stitchingPrice" | "boyStitchingPrice"> | null;
  defaults: DarziDefaults;
  choice: DesignChoice;
  optionRows: OptionRow[];
}): { total: number; lines: PriceLine[] } {
  const boy = opts.wearer === "BOY";
  const lines: PriceLine[] = [
    { label: `Fabric: ${opts.fabric.name}${opts.color ? `, ${opts.color.name}` : ""}`, amount: fabricPrice(opts.fabric, opts.color, opts.wearer) },
    opts.stitcher
      ? {
          label: `Stitching by ${opts.stitcher.name}`,
          amount: boy ? (opts.stitcher.boyStitchingPrice ?? opts.stitcher.stitchingPrice) : opts.stitcher.stitchingPrice,
        }
      : { label: "Stitching", amount: boy ? opts.defaults.boyStitchingPrice : opts.defaults.stitchingPrice },
  ];
  const find = (group: string, key: string) => opts.optionRows.find((r) => r.group === group && r.key === key);
  for (const [group, key] of Object.entries(opts.choice.options)) {
    const row = find(group, key);
    if (row && row.price > 0) lines.push({ label: row.label, amount: row.price });
  }
  for (const key of opts.choice.extras) {
    const row = find("extras", key);
    if (row && row.price > 0) lines.push({ label: row.label, amount: row.price });
  }
  return { total: lines.reduce((s, l) => s + l.amount, 0), lines };
}
