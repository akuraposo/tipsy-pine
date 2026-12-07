import { HOOK_MAP, ORNAMENTS, PHYSICS_PARAMS } from "./constants.ts";
import type { HungOrnament, OrnamentId } from "./types.ts";

export function radToDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

export function degToRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Pure helper estimating the equilibrium tilt delta (in degrees)
 * if `ornamentId` were hung on `hookId` right now.
 * Shared between the server bot AI and the client Canvas hover preview.
 */
export function predictTiltDelta(
  hooks: Record<string, HungOrnament>,
  currentAngleDeg: number,
  ornamentId: OrnamentId,
  hookId: string,
  windTorque: number = 0
): number {
  const targetHook = Object.hasOwn(HOOK_MAP, hookId)
    ? HOOK_MAP[hookId]
    : undefined;
  const targetOrn = Object.hasOwn(ORNAMENTS, ornamentId)
    ? ORNAMENTS[ornamentId]
    : undefined;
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
