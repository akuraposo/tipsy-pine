import {
  BOT_PROFILES,
  BRANCH_HOOKS,
  HOOK_MAP,
  ORNAMENTS,
  REACTION_LABELS,
} from "../../shared/constants.ts";
import type {
  BranchHook,
  HungOrnament,
  PlayerState,
  ReactionId,
  RoomMode,
  TrayOrnamentId,
} from "../../shared/types.ts";
import { predictTiltDelta } from "../../shared/physicsMath.ts";

export interface BotMemory {
  nextActionAtMs: number;
  targetX: number;
  targetY: number;
  pendingHookId: string | null;
  pendingSlotIndex: number | null;
  lastReactionAtMs: number;
}

export interface BotAction {
  type: "place";
  playerId: string;
  slotIndex: number;
  hookId: string;
}

export interface BotReactionAction {
  type: "react";
  playerId: string;
  reaction: ReactionId;
}

export function createBotMemory(
  nowMs: number,
  index: number,
  isSolo = false
): BotMemory {
  const initialPaceScale = isSolo ? 1.55 : 1;
  return {
    nextActionAtMs: nowMs + Math.round((900 + index * 550) * initialPaceScale),
    targetX: (index - 1) * 0.45,
    targetY: 0.45,
    pendingHookId: null,
    pendingSlotIndex: null,
    lastReactionAtMs: nowMs,
  };
}

function chooseBotMove(
  bot: PlayerState,
  hooks: Record<string, HungOrnament>,
  angleDeg: number,
  angularVelDeg: number,
  windTorque: number,
  topperUnlocked: boolean,
  topperClaimed: boolean,
  isSolo: boolean,
  nowMs: number
): { slotIndex: number; hookId: string } | null {
  const absAngle = Math.abs(angleDeg);
  const effectiveTilt = angleDeg + angularVelDeg * 0.16;
  const absEffective = Math.abs(effectiveTilt);

  // Crown Hunter & opportunistic bots race for APEX topper during Solstice Rush (unless tree is dangerously tilted)
  const apexChance = isSolo
    ? bot.botPersona === "crown_hunter"
      ? 0.06
      : 0.0
    : bot.botPersona === "crown_hunter"
      ? 1
      : 0.45;
  if (
    topperUnlocked &&
    !topperClaimed &&
    !bot.topperUsed &&
    !hooks["APEX"] &&
    absAngle < 22 &&
    Math.random() < apexChance
  ) {
    return { slotIndex: -1, hookId: "APEX" };
  }

  const availableHooks = BRANCH_HOOKS.filter(
    (h) => !h.apexOnly && !hooks[h.id]
  );
  if (availableHooks.length === 0) return null;

  // Before T-15s Solstice Rush, conserve hooks so the 2x finale stays open & dramatic
  if (!topperUnlocked && availableHooks.length <= 6 && absAngle <= 15 && absEffective <= 17) {
    if (
      bot.botPersona !== "chaos_gremlin" ||
      availableHooks.length <= 4 ||
      Math.random() < 0.72
    ) {
      return null;
    }
  }

  const readySlots = bot.tray
    .map((slot, idx) => ({ slot, idx }))
    .filter(
      (item): item is { slot: { slotIndex: number; ornamentId: TrayOrnamentId; refillAtMs: number | null }; idx: number } =>
        item.slot.ornamentId !== null &&
        (item.slot.refillAtMs === null || nowMs >= item.slot.refillAtMs)
    );
  if (readySlots.length === 0) return null;

  const persona = bot.botPersona ?? "balancer";
  const angleLeanSign = angleDeg >= 0 ? 1 : -1;
  const effLeanSign = effectiveTilt >= 0 ? 1 : -1;

  // When |theta| > 18°, all bots visibly counter-balance; if no opposite hook is open, hold instead of suiciding
  if (absAngle > 18) {
    const hasCounterHook = availableHooks.some((h) => h.side === -angleLeanSign);
    if (!hasCounterHook) {
      return null;
    }
  }

  interface Candidate {
    slotIndex: number;
    hook: BranchHook;
    score: number;
  }

  const candidates: Candidate[] = [];

  for (const { idx, slot } of readySlots) {
    const orn = ORNAMENTS[slot.ornamentId];
    for (const hook of availableHooks) {
      const delta = predictTiltDelta(
        hooks,
        angleDeg,
        slot.ornamentId,
        hook.id,
        windTorque
      );
      const predictedAbs = Math.abs(angleDeg + delta);
      const predictedEffAbs = Math.abs(effectiveTilt + delta * 1.12);

      let utility = isSolo
        ? orn.basePoints * Math.min(1.5, hook.multiplier) * 0.55
        : orn.basePoints * hook.multiplier;

      if (isSolo) {
        if (hook.tier === 4) {
          utility -= 220;
        } else if (hook.tier === 3) {
          utility -= 80;
        } else if (hook.tier === 1) {
          utility += 20;
        }
        if (slot.ornamentId === "nutcracker") {
          utility -= 180;
        } else if (slot.ornamentId === "glass_pickle") {
          utility -= 50;
        } else if (slot.ornamentId === "paper_star") {
          utility += 15;
        }
      }

      if (absAngle > 18) {
        // Emergency counterweight instinct for every bot (even Bramble!)
        if (hook.side === -angleLeanSign) {
          utility += 520 + (absAngle - predictedAbs) * 32;
        } else {
          utility -= 1800;
        }
        if (predictedEffAbs >= 28) {
          utility -= 1200;
        }
      } else if (persona === "balancer") {
        // Strongly reward reducing |angleDeg| and penalize dangerous tilts
        const improvement = absAngle - predictedAbs;
        utility += improvement * 24;
        if (absEffective > 6 && hook.side === -effLeanSign) {
          utility += 130;
        }
        if (predictedEffAbs >= 19) {
          utility -= 450;
        }
        if (predictedEffAbs >= 25) {
          utility -= 1200;
        }
      } else if (persona === "crown_hunter") {
        // Loves Tier 3 & Tier 4 multipliers, turns greedy during Solstice 2x Rush (softened in solo)
        utility += hook.tier * (isSolo ? 8 : 55);
        if (topperUnlocked && !isSolo) {
          utility += orn.basePoints * hook.multiplier * 0.65;
        }
        if (absAngle > 12 && hook.side === -angleLeanSign) {
          utility += 95;
        }
        if (predictedEffAbs >= (topperUnlocked ? 28.5 : 23)) {
          utility -= 600;
        }
      } else {
        // chaos_gremlin: loves Nutcrackers & dramatic swings when safe, respects >18° danger
        if (slot.ornamentId === "nutcracker") utility += isSolo ? 10 : 130;
        if (topperUnlocked && orn.weightGrams >= 55) utility += isSolo ? 15 : 115;
        if (absAngle <= 14 && hook.side === angleLeanSign) {
          utility += isSolo ? 35 : 85;
        }
        if (predictedEffAbs >= (topperUnlocked ? 29.5 : 24.5)) {
          utility -= 520;
        }
      }

      // Slight jitter for organic variety
      utility += Math.random() * (isSolo ? 65 : 20);
      candidates.push({ slotIndex: idx, hook, score: utility });
    }
  }

  candidates.sort((a, b) => b.score - a.score);
  const best = candidates[0];
  if (!best) return null;

  return { slotIndex: best.slotIndex, hookId: best.hook.id };
}

export function stepBots(
  players: PlayerState[],
  botMemories: Map<string, BotMemory>,
  hooks: Record<string, HungOrnament>,
  angleDeg: number,
  windTorque: number,
  topperUnlocked: boolean,
  topperClaimed: boolean,
  nowMs: number,
  dtSec: number,
  angularVelDeg = 0,
  roomMode: RoomMode = "attract"
): { placements: BotAction[]; reactions: BotReactionAction[] } {
  const placements: BotAction[] = [];
  const reactions: BotReactionAction[] = [];
  const absAngle = Math.abs(angleDeg);
  const leanSign = angleDeg >= 0 ? 1 : -1;
  const isSolo = roomMode === "solo";

  for (const player of players) {
    if (!player.isBot) continue;

    let mem = botMemories.get(player.id);
    if (!mem) {
      mem = createBotMemory(nowMs, 0, isSolo);
      botMemories.set(player.id, mem);
    }

    // Smoothly interpolate bot mitten cursor toward its target
    const lerpFactor = Math.min(1, dtSec * 6.5);
    player.cursorX += (mem.targetX - player.cursorX) * lerpFactor;
    player.cursorY += (mem.targetY - player.cursorY) * lerpFactor;

    // Occasional organic table-talk reaction in tense moments
    if (nowMs - mem.lastReactionAtMs > 9000) {
      if (absAngle >= 20 && Math.random() < 0.04) {
        mem.lastReactionAtMs = nowMs;
        const r: ReactionId =
          player.botPersona === "chaos_gremlin" ? "timber" : "too_heavy";
        reactions.push({ type: "react", playerId: player.id, reaction: r });
      }
    }

    // Cancel stale queued move if hook was taken mid-glide, slot is cooling down, or tree swings >18° into the lean
    if (mem.pendingHookId !== null) {
      const hookTaken =
        Boolean(hooks[mem.pendingHookId]) ||
        (mem.pendingHookId === "APEX" && (topperClaimed || !topperUnlocked));
      const queuedSlot =
        mem.pendingSlotIndex !== null && mem.pendingSlotIndex >= 0
          ? player.tray[mem.pendingSlotIndex]
          : undefined;
      const slotCoolingDown =
        mem.pendingSlotIndex !== null &&
        mem.pendingSlotIndex >= 0 &&
        (!queuedSlot ||
          queuedSlot.ornamentId === null ||
          (queuedSlot.refillAtMs !== null && nowMs < queuedSlot.refillAtMs));
      const queuedHook = Object.hasOwn(HOOK_MAP, mem.pendingHookId)
        ? HOOK_MAP[mem.pendingHookId]
        : undefined;
      const unsafeLean =
        absAngle > 18 &&
        (!queuedHook || queuedHook.side === leanSign || queuedHook.apexOnly);
      if (hookTaken || slotCoolingDown || unsafeLean) {
        mem.pendingHookId = null;
        mem.pendingSlotIndex = null;
        player.selectedSlot = null;
      }
    }

    // Plan next move ~450ms ahead so cursor glides visibly to the hook before hanging!
    if (
      mem.pendingHookId === null &&
      nowMs >= mem.nextActionAtMs - 450
    ) {
      const move = chooseBotMove(
        player,
        hooks,
        angleDeg,
        angularVelDeg,
        windTorque,
        topperUnlocked,
        topperClaimed,
        isSolo,
        nowMs
      );
      if (move) {
        const targetHook = Object.hasOwn(HOOK_MAP, move.hookId)
          ? HOOK_MAP[move.hookId]
          : undefined;
        if (targetHook) {
          mem.pendingHookId = move.hookId;
          mem.pendingSlotIndex = move.slotIndex;
          mem.targetX = targetHook.x;
          mem.targetY = targetHook.y;
          player.selectedSlot = move.slotIndex;
        }
      } else {
        // Avoid re-evaluating chooseBotMove every 30Hz tick during the 450ms pre-plan window
        mem.nextActionAtMs = Math.max(mem.nextActionAtMs, nowMs + 500);
      }
    }

    // Execute placement when timer hits
    if (nowMs >= mem.nextActionAtMs) {
      const profile =
        BOT_PROFILES.find((b) => b.persona === player.botPersona) ??
        BOT_PROFILES[0];
      const soloPaceScale = isSolo ? 1.55 : 1;
      const speedScale = topperUnlocked
        ? isSolo
          ? 1.05
          : 0.65
        : absAngle > 18
          ? 0.72
          : 1;
      const interval =
        (profile.minIntervalMs +
          Math.random() * (profile.maxIntervalMs - profile.minIntervalMs)) *
        speedScale *
        soloPaceScale;
      mem.nextActionAtMs = nowMs + interval;

      if (mem.pendingHookId !== null && mem.pendingSlotIndex !== null) {
        placements.push({
          type: "place",
          playerId: player.id,
          slotIndex: mem.pendingSlotIndex,
          hookId: mem.pendingHookId,
        });
        mem.pendingHookId = null;
        mem.pendingSlotIndex = null;
        player.selectedSlot = null;
      } else {
        // Gentle idle hover
        mem.targetX = (Math.random() - 0.5) * 1.1;
        mem.targetY = 0.25 + Math.random() * 0.55;
      }
    }
  }

  return { placements, reactions };
}

export function getBotReactionText(reaction: ReactionId): string {
  return REACTION_LABELS[reaction];
}
