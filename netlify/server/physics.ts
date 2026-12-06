import {
  DANGER_ZONE_DEG,
  DT,
  HOOK_MAP,
  ORNAMENTS,
  PHYSICS_PARAMS,
  TIMBER_COLLAPSE_DEG,
} from "../../shared/constants.ts";
import type {
  GameEvent,
  HungOrnament,
  OrnamentId,
  PlayerState,
  TreePhysicsState,
} from "../../shared/types.ts";

export interface InternalPhysicsState {
  angleRad: number;
  angularVelRad: number;
  netTorque: number;
  windTorque: number;
  branchSag: number;
  dangerZone: boolean;
  collapsed: boolean;
}

export function createInitialPhysicsState(): InternalPhysicsState {
  return {
    angleRad: 0,
    angularVelRad: 0,
    netTorque: 0,
    windTorque: 0,
    branchSag: 0,
    dangerZone: false,
    collapsed: false,
  };
}

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function toPublicPhysicsState(s: InternalPhysicsState): TreePhysicsState {
  return {
    angleDeg: Number(radToDeg(s.angleRad).toFixed(2)) || 0,
    angularVelDeg: Number(radToDeg(s.angularVelRad).toFixed(2)) || 0,
    netTorque: Number(s.netTorque.toFixed(3)) || 0,
    windTorque: Number(s.windTorque.toFixed(3)) || 0,
    branchSag: Number(s.branchSag.toFixed(3)) || 0,
    dangerZone: s.dangerZone,
    collapsed: s.collapsed,
  };
}

export function computeGravityTorqueAndInertia(
  hooks: Record<string, HungOrnament>,
  angleRad: number
): { gravityTorque: number; inertia: number; totalWeightGrams: number } {
  const cosT = Math.cos(angleRad);
  const sinT = Math.sin(angleRad);

  let gravityTorque = 0;
  let inertia = PHYSICS_PARAMS.baseInertia;
  let totalWeightGrams = 0;

  for (const hung of Object.values(hooks)) {
    const hook = HOOK_MAP[hung.hookId];
    const orn = ORNAMENTS[hung.ornamentId];
    if (!hook || !orn) continue;

    const weightUnits = orn.weightGrams / 100;
    totalWeightGrams += orn.weightGrams;

    const xWorld =
      hook.x * cosT + hook.y * PHYSICS_PARAMS.heightGravityFactor * sinT;
    gravityTorque += weightUnits * xWorld;
    inertia += weightUnits * (hook.x * hook.x + hook.y * hook.y) * 0.12;
  }

  return { gravityTorque, inertia, totalWeightGrams };
}

export interface StepPhysicsResult {
  shatterEvents: Array<Extract<GameEvent, { kind: "shatter" }>>;
  newlyCollapsed: boolean;
}

export function stepPhysics(
  hooks: Record<string, HungOrnament>,
  players: PlayerState[],
  state: InternalPhysicsState,
  windTorque: number,
  catImpulseRadPerSec: number,
  dt: number = DT
): StepPhysicsResult {
  if (catImpulseRadPerSec !== 0) {
    state.angularVelRad += catImpulseRadPerSec;
  }

  const { gravityTorque, inertia, totalWeightGrams } =
    computeGravityTorqueAndInertia(hooks, state.angleRad);

  const restoringTorque = -PHYSICS_PARAMS.kTrunk * state.angleRad;
  const dampingTorque = -PHYSICS_PARAMS.damping * state.angularVelRad;
  const netTorque = gravityTorque + restoringTorque + dampingTorque + windTorque;

  const angularAccel = netTorque / inertia;
  state.angularVelRad += angularAccel * dt;
  state.angleRad += state.angularVelRad * dt;

  // Clamp physical visual bounds slightly beyond collapse threshold
  const maxRad = degToRad(36);
  if (state.angleRad > maxRad) {
    state.angleRad = maxRad;
    state.angularVelRad = 0;
  } else if (state.angleRad < -maxRad) {
    state.angleRad = -maxRad;
    state.angularVelRad = 0;
  }

  state.netTorque = netTorque;
  state.windTorque = windTorque;
  state.branchSag = Math.min(1, totalWeightGrams / 900);

  const absAngleDeg = Math.abs(radToDeg(state.angleRad));
  state.dangerZone = absAngleDeg >= DANGER_ZONE_DEG;

  const shatterEvents: Array<Extract<GameEvent, { kind: "shatter" }>> = [];
  if (state.dangerZone) {
    const shatteredHookIds: string[] = [];
    for (const [hookId, hung] of Object.entries(hooks)) {
      if (ORNAMENTS[hung.ornamentId]?.fragile) {
        shatteredHookIds.push(hookId);
      }
    }
    for (const hookId of shatteredHookIds) {
      const hung = hooks[hookId];
      if (!hung) continue;
      delete hooks[hookId];
      const owner = players.find((p) => p.id === hung.playerId);
      if (owner) {
        owner.score = Math.max(0, owner.score - hung.pointsAwarded);
      }
      shatterEvents.push({
        kind: "shatter",
        hookId,
        ornamentId: hung.ornamentId,
        playerId: hung.playerId,
        pointsLost: hung.pointsAwarded,
      });
    }
  }

  const wasCollapsed = state.collapsed;
  if (absAngleDeg >= TIMBER_COLLAPSE_DEG) {
    state.collapsed = true;
  }

  return {
    shatterEvents,
    newlyCollapsed: !wasCollapsed && state.collapsed,
  };
}

/**
 * Pure helper estimating the equilibrium tilt delta (in degrees)
 * if `ornamentId` were hung on `hookId` right now.
 */
export function predictTiltDelta(
  hooks: Record<string, HungOrnament>,
  currentAngleDeg: number,
  ornamentId: OrnamentId,
  hookId: string,
  windTorque: number = 0
): number {
  const targetHook = HOOK_MAP[hookId];
  const targetOrn = ORNAMENTS[ornamentId];
  if (!targetHook || !targetOrn) return 0;

  const solveEquilibriumDeg = (extraHook?: {
    x: number;
    y: number;
    weightUnits: number;
  }): number => {
    let theta = degToRad(currentAngleDeg);
    for (let i = 0; i < 6; i++) {
      const cosT = Math.cos(theta);
      const sinT = Math.sin(theta);
      let gTorque = windTorque;

      for (const hung of Object.values(hooks)) {
        const h = HOOK_MAP[hung.hookId];
        const o = ORNAMENTS[hung.ornamentId];
        if (!h || !o) continue;
        gTorque +=
          (o.weightGrams / 100) *
          (h.x * cosT + h.y * PHYSICS_PARAMS.heightGravityFactor * sinT);
      }

      if (extraHook) {
        gTorque +=
          extraHook.weightUnits *
          (extraHook.x * cosT +
            extraHook.y * PHYSICS_PARAMS.heightGravityFactor * sinT);
      }

      const nextTheta = gTorque / PHYSICS_PARAMS.kTrunk;
      theta = Math.max(-degToRad(35), Math.min(degToRad(35), nextTheta));
    }
    return radToDeg(theta);
  };

  const baseEq = solveEquilibriumDeg();
  const nextEq = solveEquilibriumDeg({
    x: targetHook.x,
    y: targetHook.y,
    weightUnits: targetOrn.weightGrams / 100,
  });

  return Number((nextEq - baseEq).toFixed(1));
}

export function determineToppler(
  hooks: Record<string, HungOrnament>,
  players: PlayerState[],
  angleDeg: number,
  lastPlacerId: string | null,
  lastPlaceHookId: string | null,
  ticksSinceLastPlace: number
): string | null {
  const leanSign = angleDeg >= 0 ? 1 : -1;
  const activePlayerIds = new Set(players.map((p) => p.id));

  // If an active player placed an ornament on the leaning side (or APEX) within the last 1.5s, they are the Toppler
  if (
    lastPlacerId &&
    activePlayerIds.has(lastPlacerId) &&
    lastPlaceHookId &&
    ticksSinceLastPlace <= 45
  ) {
    const lastHook = Object.hasOwn(HOOK_MAP, lastPlaceHookId)
      ? HOOK_MAP[lastPlaceHookId]
      : undefined;
    if (lastHook && (lastHook.side === leanSign || lastHook.side === 0)) {
      return lastPlacerId;
    }
  }

  // Otherwise (hazard-induced collapse), attribute to the heaviest active torque contributor on the leaning side
  const sideContribution = new Map<string, number>();
  for (const hung of Object.values(hooks)) {
    if (!activePlayerIds.has(hung.playerId)) continue;
    const hook = Object.hasOwn(HOOK_MAP, hung.hookId)
      ? HOOK_MAP[hung.hookId]
      : undefined;
    const orn = Object.hasOwn(ORNAMENTS, hung.ornamentId)
      ? ORNAMENTS[hung.ornamentId]
      : undefined;
    if (!hook || !orn) continue;
    if (hook.side === leanSign || hook.side === 0) {
      const torqueShare = orn.weightGrams * Math.max(0.2, Math.abs(hook.x));
      sideContribution.set(
        hung.playerId,
        (sideContribution.get(hung.playerId) ?? 0) + torqueShare
      );
    }
  }

  let worstPlayerId: string | null = null;
  let maxShare = -1;
  for (const [playerId, share] of sideContribution.entries()) {
    if (share > maxShare) {
      maxShare = share;
      worstPlayerId = playerId;
    }
  }

  if (worstPlayerId) return worstPlayerId;
  if (lastPlacerId && activePlayerIds.has(lastPlacerId)) return lastPlacerId;
  return players[0]?.id ?? null;
}
