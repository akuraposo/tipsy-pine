import type {
  BotPersona,
  BranchHook,
  MittenPattern,
  OrnamentDef,
  OrnamentId,
  ReactionId,
  TrayOrnamentId,
} from "./types.ts";

export const TICK_HZ = 30;
export const DT = 1 / TICK_HZ;
export const MATCH_DURATION_SEC = 60;
export const SOLSTICE_RUSH_SEC = 15;
export const PORCH_DRAFT_START_SEC = 40;
export const PORCH_DRAFT_END_SEC = 34;
export const BARNABY_TRIGGER_SEC = 25;
export const DANGER_ZONE_DEG = 22.0;
export const TIMBER_COLLAPSE_DEG = 30.0;
export const TRAY_REFILL_COOLDOWN_MS = 1200;
export const SOLSTICE_SURVIVAL_BONUS = 120;
export const PICKLE_MIDNIGHT_BONUS = 80;
export const IDLE_ROOM_PRUNE_MS = 120_000;
export const GALLERY_MAX_ITEMS = 16;

export const PHYSICS_PARAMS = {
  /** Trunk restoring spring stiffness (torque units / rad) */
  kTrunk: 6.6,
  /** Rotational damping coefficient */
  damping: 1.3,
  /** Base moment of inertia of the bare pine */
  baseInertia: 0.44,
  /** Height lever coupling factor as tree leans */
  heightGravityFactor: 0.58,
  /** Porch draft base wind torque magnitude */
  windTorqueMag: 0.62,
  /** Barnaby cat paw impulse in rad/s */
  catImpulseRadPerSec: 0.96,
  /** Solstice Bell Rush rhythmic chime sway torque */
  solsticeSwayTorque: 0.78,
} as const;

export const BRANCH_HOOKS: BranchHook[] = [
  // Tier 1 — Lower Boughs (1x, r = 0.45, 6 hooks)
  { id: "L1a", tier: 1, tierName: "Lower Bough", side: -1, x: -0.84, y: 0.24, leverRadius: 0.45, multiplier: 1 },
  { id: "L1b", tier: 1, tierName: "Lower Bough", side: -1, x: -0.58, y: 0.28, leverRadius: 0.45, multiplier: 1 },
  { id: "L1c", tier: 1, tierName: "Lower Bough", side: -1, x: -0.32, y: 0.25, leverRadius: 0.45, multiplier: 1 },
  { id: "R1a", tier: 1, tierName: "Lower Bough", side: 1, x: 0.32, y: 0.25, leverRadius: 0.45, multiplier: 1 },
  { id: "R1b", tier: 1, tierName: "Lower Bough", side: 1, x: 0.58, y: 0.28, leverRadius: 0.45, multiplier: 1 },
  { id: "R1c", tier: 1, tierName: "Lower Bough", side: 1, x: 0.84, y: 0.24, leverRadius: 0.45, multiplier: 1 },

  // Tier 2 — Mid Boughs (1.5x, r = 0.70, 6 hooks)
  { id: "L2a", tier: 2, tierName: "Mid Bough", side: -1, x: -0.68, y: 0.44, leverRadius: 0.70, multiplier: 1.5 },
  { id: "L2b", tier: 2, tierName: "Mid Bough", side: -1, x: -0.45, y: 0.48, leverRadius: 0.70, multiplier: 1.5 },
  { id: "L2c", tier: 2, tierName: "Mid Bough", side: -1, x: -0.22, y: 0.45, leverRadius: 0.70, multiplier: 1.5 },
  { id: "R2a", tier: 2, tierName: "Mid Bough", side: 1, x: 0.22, y: 0.45, leverRadius: 0.70, multiplier: 1.5 },
  { id: "R2b", tier: 2, tierName: "Mid Bough", side: 1, x: 0.45, y: 0.48, leverRadius: 0.70, multiplier: 1.5 },
  { id: "R2c", tier: 2, tierName: "Mid Bough", side: 1, x: 0.68, y: 0.44, leverRadius: 0.70, multiplier: 1.5 },

  // Tier 3 — Upper Boughs (2x, r = 0.95, 4 hooks)
  { id: "L3a", tier: 3, tierName: "Upper Bough", side: -1, x: -0.48, y: 0.65, leverRadius: 0.95, multiplier: 2 },
  { id: "L3b", tier: 3, tierName: "Upper Bough", side: -1, x: -0.24, y: 0.68, leverRadius: 0.95, multiplier: 2 },
  { id: "R3a", tier: 3, tierName: "Upper Bough", side: 1, x: 0.24, y: 0.68, leverRadius: 0.95, multiplier: 2 },
  { id: "R3b", tier: 3, tierName: "Upper Bough", side: 1, x: 0.48, y: 0.65, leverRadius: 0.95, multiplier: 2 },

  // Tier 4 — Crown Boughs (3x, r = 1.20, 2 hooks)
  { id: "L4a", tier: 4, tierName: "Crown Bough", side: -1, x: -0.26, y: 0.84, leverRadius: 1.20, multiplier: 3 },
  { id: "R4a", tier: 4, tierName: "Crown Bough", side: 1, x: 0.26, y: 0.84, leverRadius: 1.20, multiplier: 3 },

  // Tier 5 — Apex Spire (+200 fixed Topper slot, r = 1.45, 1 hook)
  { id: "APEX", tier: 5, tierName: "Apex Spire", side: 0, x: 0.0, y: 1.0, leverRadius: 1.45, multiplier: 1, apexOnly: true },
];

export const HOOK_MAP: Record<string, BranchHook> = Object.fromEntries(
  BRANCH_HOOKS.map((hook) => [hook.id, hook])
);

export const ORNAMENTS: Record<OrnamentId, OrnamentDef> = {
  paper_star: {
    id: "paper_star",
    name: "Paper Star",
    shortName: "Star",
    weightGrams: 15,
    basePoints: 15,
    description: "Featherlight folded Juleklip stabilizer.",
  },
  glass_bauble: {
    id: "glass_bauble",
    name: "Blown-Glass Bauble",
    shortName: "Bauble",
    weightGrams: 35,
    basePoints: 35,
    fragile: true,
    description: "Fragile: shatters if tilt reaches ±22° Danger Zone.",
  },
  copper_bell: {
    id: "copper_bell",
    name: "Twisted Copper Bell",
    shortName: "Bell",
    weightGrams: 55,
    basePoints: 55,
    description: "Sturdy mid-weight scorer.",
  },
  glass_pickle: {
    id: "glass_pickle",
    name: "Heirloom Glass Pickle",
    shortName: "Pickle",
    weightGrams: 25,
    basePoints: 40,
    pickleBonus: PICKLE_MIDNIGHT_BONUS,
    description: "+80★ Midnight Bonus if tree survives to 0:00.",
  },
  nutcracker: {
    id: "nutcracker",
    name: "Cast-Iron Nutcracker",
    shortName: "Nutcracker",
    weightGrams: 120,
    basePoints: 100,
    description: "Heavyweight torque bomb. Handle with care!",
  },
  topper: {
    id: "topper",
    name: "Brass Star Topper",
    shortName: "Topper",
    weightGrams: 150,
    basePoints: 200,
    apexOnly: true,
    description: "Unlocks at T-15s for the Apex Spire (+200★).",
  },
};

export const TRAY_ORNAMENT_POOL: TrayOrnamentId[] = [
  "paper_star",
  "paper_star",
  "glass_bauble",
  "glass_bauble",
  "copper_bell",
  "copper_bell",
  "glass_pickle",
  "nutcracker",
];

export const REACTION_LABELS: Record<ReactionId, string> = {
  timber: "Timber! 😱",
  nice_save: "Nice save! 👏",
  barnaby: "Barnaby!! 🐈",
  too_heavy: "Too heavy! ⚖️",
};

export interface PlayerPaletteEntry {
  color: string;
  mittenPattern: MittenPattern;
}

export const PLAYER_PALETTE: PlayerPaletteEntry[] = [
  { color: "#C84630", mittenPattern: "nordic_dot" }, // Lingonberry
  { color: "#2E7D5B", mittenPattern: "snowflake" },  // Spruce
  { color: "#C89B3C", mittenPattern: "cable" },      // Burnished Brass
  { color: "#355C7D", mittenPattern: "stripe" },     // Fjord Slate
];

export interface BotProfile {
  name: string;
  persona: BotPersona;
  color: string;
  mittenPattern: MittenPattern;
  minIntervalMs: number;
  maxIntervalMs: number;
}

export const BOT_PROFILES: BotProfile[] = [
  {
    name: "Ingrid",
    persona: "balancer",
    color: "#2E7D5B",
    mittenPattern: "snowflake",
    minIntervalMs: 2800,
    maxIntervalMs: 4200,
  },
  {
    name: "Soren",
    persona: "crown_hunter",
    color: "#C89B3C",
    mittenPattern: "cable",
    minIntervalMs: 3100,
    maxIntervalMs: 4600,
  },
  {
    name: "Bramble",
    persona: "chaos_gremlin",
    color: "#355C7D",
    mittenPattern: "stripe",
    minIntervalMs: 2700,
    maxIntervalMs: 4100,
  },
];

export const PARTY_CODE_WORDS = [
  "PINE",
  "YULE",
  "NOEL",
  "GLOG",
  "SNOW",
  "STAR",
  "BELL",
  "TWIG",
  "JULE",
  "BARK",
  "MIST",
  "CONE",
  "WREH",
  "KNIT",
  "SLED",
  "FIRS",
];
