export type OrnamentId =
  | "paper_star"
  | "glass_bauble"
  | "copper_bell"
  | "glass_pickle"
  | "nutcracker"
  | "topper";

export type TrayOrnamentId = Exclude<OrnamentId, "topper">;

export type HookTier = 1 | 2 | 3 | 4 | 5;

export interface BranchHook {
  id: string;
  tier: HookTier;
  tierName: string;
  side: -1 | 0 | 1;
  /** Normalized horizontal position relative to trunk base: [-1.0, +1.0] */
  x: number;
  /** Normalized vertical height from trunk base (0.0) to apex spire (1.0) */
  y: number;
  /** Effective lever radius used for tier difficulty & display */
  leverRadius: number;
  /** Tier score multiplier (1, 1.5, 2, 3, or 1 for fixed apex) */
  multiplier: number;
  apexOnly?: boolean;
}

export interface OrnamentDef {
  id: OrnamentId;
  name: string;
  shortName: string;
  weightGrams: number;
  basePoints: number;
  fragile?: boolean;
  pickleBonus?: number;
  apexOnly?: boolean;
  description: string;
}

export type ReactionId = "timber" | "nice_save" | "barnaby" | "too_heavy";

export type RoomMode = "attract" | "solo" | "party";

export type RoomPhase = "lobby" | "playing" | "ended";

export type MatchOutcome = "standing" | "timber";

export type HazardKind = "porch_draft" | "barnaby_cat" | "solstice_rush";

export type BotPersona = "balancer" | "crown_hunter" | "chaos_gremlin";

export type MittenPattern = "nordic_dot" | "stripe" | "cable" | "snowflake";

export interface HungOrnament {
  hookId: string;
  ornamentId: OrnamentId;
  playerId: string;
  playerName: string;
  playerColor: string;
  placedAtTick: number;
  pointsAwarded: number;
  isSolstice2x: boolean;
}

export interface TraySlot {
  slotIndex: number;
  ornamentId: TrayOrnamentId | null;
  /** Epoch ms when the slot finishes refilling; null when ready */
  refillAtMs: number | null;
}

export interface PlayerState {
  id: string;
  name: string;
  isBot: boolean;
  botPersona?: BotPersona;
  color: string;
  mittenPattern: MittenPattern;
  score: number;
  ornamentsPlaced: number;
  pickleCount: number;
  connected: boolean;
  isHost: boolean;
  isToppler: boolean;
  isWinner: boolean;
  /** Normalized tree-space cursor coordinates: x in [-1.2, 1.2], y in [0, 1.15] */
  cursorX: number;
  cursorY: number;
  selectedSlot: number | null;
  tray: TraySlot[];
  topperUsed: boolean;
}

export interface ActiveHazard {
  kind: HazardKind;
  label: string;
  direction: -1 | 0 | 1;
  endsAtSec: number;
}

export interface TreePhysicsState {
  /** Trunk lean angle in degrees (-35 to +35) */
  angleDeg: number;
  /** Angular velocity in deg/s */
  angularVelDeg: number;
  /** Total torque currently acting on trunk */
  netTorque: number;
  /** Current Porch Draft wind torque */
  windTorque: number;
  /** Visual bough sag factor [0, 1] */
  branchSag: number;
  /** True when |angleDeg| >= 22 */
  dangerZone: boolean;
  /** True when |angleDeg| >= 30 */
  collapsed: boolean;
}

export interface RoomSnapshot {
  code: string;
  mode: RoomMode;
  phase: RoomPhase;
  timeRemainingSec: number;
  matchDurationSec: number;
  solsticeRush: boolean;
  topperUnlocked: boolean;
  topperClaimed: boolean;
  outcome: MatchOutcome | null;
  topplerId: string | null;
  winnerId: string | null;
  lastPlacerId: string | null;
  physics: TreePhysicsState;
  hooks: Record<string, HungOrnament>;
  players: PlayerState[];
  activeHazards: ActiveHazard[];
}

export interface TelemetryRoomSummary {
  code: string;
  phase: RoomPhase;
  players: number;
  angleDeg: number;
}

export interface ServerTelemetry {
  uptimeSec: number;
  activeRooms: number;
  activeSockets: number;
  totalMatchesCompleted: number;
  totalOrnamentsHung: number;
  tickHz: number;
  memoryRssMb: number;
  rooms?: TelemetryRoomSummary[];
}

export interface GalleryHookSnap {
  hookId: string;
  ornamentId: OrnamentId;
  playerColor: string;
}

export interface GallerySnapshot {
  id: string;
  roomCode: string;
  outcome: MatchOutcome;
  finalAngleDeg: number;
  winnerName: string;
  winnerScore: number;
  topplerName: string | null;
  caption: string;
  createdAt: number;
  isSeed?: boolean;
  hooks: GalleryHookSnap[];
}

export type GameEvent =
  | {
      kind: "placed";
      hookId: string;
      ornamentId: OrnamentId;
      playerId: string;
      pointsAwarded: number;
      isSolstice2x: boolean;
    }
  | {
      kind: "slot_rejected";
      hookId: string;
      reason: "taken" | "cooldown" | "locked";
    }
  | {
      kind: "shatter";
      hookId: string;
      ornamentId: OrnamentId;
      playerId: string;
      pointsLost: number;
    }
  | {
      kind: "hazard";
      hazard: HazardKind;
      direction?: -1 | 1;
      label: string;
    }
  | {
      kind: "reaction";
      playerId: string;
      text: string;
      x: number;
      y: number;
    }
  | {
      kind: "match_end";
      outcome: MatchOutcome;
      topplerId: string | null;
      snapshot: GallerySnapshot;
    };

export type ClientMessage =
  | { type: "ping"; clientTs: number }
  | { type: "cursor"; x: number; y: number; selectedSlot: number | null }
  | { type: "place_ornament"; slotIndex: number; hookId: string }
  | { type: "react"; reaction: ReactionId }
  | { type: "start_match" }
  | { type: "play_again" }
  | { type: "set_name"; name: string };

export type ServerMessage =
  | {
      type: "welcome";
      playerId: string;
      sessionToken: string;
      roomCode: string;
      mode: RoomMode;
      isHost: boolean;
    }
  | {
      type: "state";
      tickSeq: number;
      serverTs: number;
      room: RoomSnapshot;
      telemetry: ServerTelemetry;
    }
  | { type: "event"; event: GameEvent }
  | { type: "pong"; clientTs: number; serverTs: number }
  | { type: "gallery_update"; items: GallerySnapshot[] };
