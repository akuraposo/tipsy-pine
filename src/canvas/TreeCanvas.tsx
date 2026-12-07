import { useEffect, useRef } from "react";
import { BRANCH_HOOKS, DANGER_ZONE_DEG, HOOK_MAP } from "../../shared/constants.ts";
import { predictTiltDelta } from "../../shared/physicsMath.ts";
import type {
  OrnamentId,
  RoomSnapshot,
} from "../../shared/types.ts";
import type { EventEnvelope } from "../hooks/useTipsySocket.ts";
import {
  canvasToTree,
  drawBirchStand,
  drawMittenCursor,
  drawNordicPine,
  drawVectorOrnament,
  treeToCanvas,
  type TreeGeometry,
} from "./ornamentArt.ts";

export interface DraggingOrnament {
  slotIndex: number; // 0..2 or -1 for topper
  ornamentId: OrnamentId;
  clientX: number;
  clientY: number;
}

interface TreeCanvasProps {
  room: RoomSnapshot | null;
  playerId: string | null;
  selectedSlot: number | null; // 0..2 or -1 for topper
  selectedOrnamentId: OrnamentId | null;
  dragging: DraggingOrnament | null;
  interactive: boolean;
  attractOffsetRight?: boolean;
  lastEvent?: EventEnvelope | null;
  recentEvents?: EventEnvelope[];
  onHookClick: (hookId: string) => void;
  onCursorMove: (normX: number, normY: number) => void;
  onDragDropHook?: (slotIndex: number, hookId: string) => void;
}

interface FloatingPopup {
  id: number;
  x: number;
  y: number;
  text: string;
  subtext?: string;
  color: string;
  createdAt: number;
  durationMs: number;
}

interface ShatterParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  rot: number;
  vrot: number;
  color: string;
  createdAt: number;
}

interface ReactionBubble {
  id: number;
  playerId: string;
  normX: number;
  normY: number;
  text: string;
  createdAt: number;
}

interface BarnabyAnim {
  activeUntil: number;
  startedAt: number;
  direction: -1 | 1;
}

export function TreeCanvas({
  room,
  playerId,
  selectedSlot,
  selectedOrnamentId,
  dragging,
  interactive,
  attractOffsetRight = false,
  lastEvent = null,
  recentEvents,
  onHookClick,
  onCursorMove,
  onDragDropHook,
}: TreeCanvasProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Mutable animation refs so RAF runs smoothly at 60fps without React re-renders
  const roomRef = useRef<RoomSnapshot | null>(room);
  const playerIdRef = useRef<string | null>(playerId);
  const selectedSlotRef = useRef<number | null>(selectedSlot);
  const selectedOrnRef = useRef<OrnamentId | null>(selectedOrnamentId);
  const draggingRef = useRef<DraggingOrnament | null>(dragging);
  const interactiveRef = useRef<boolean>(interactive);
  const attractOffsetRef = useRef<boolean>(attractOffsetRight);

  const smoothAngleRef = useRef<number>(0);
  const smoothSagRef = useRef<number>(0);
  const hoveredHookRef = useRef<string | null>(null);
  const pointerCanvasRef = useRef<{ x: number; y: number } | null>(null);
  const geomRef = useRef<TreeGeometry>({
    pivotX: 300,
    pivotY: 480,
    treeHeight: 360,
    treeHalfWidth: 145,
  });

  const popupsRef = useRef<FloatingPopup[]>([]);
  const particlesRef = useRef<ShatterParticle[]>([]);
  const reactionsRef = useRef<ReactionBubble[]>([]);
  const barnabyRef = useRef<BarnabyAnim | null>(null);
  const rejectedHookFlashRef = useRef<{ hookId: string; until: number } | null>(null);
  const smoothCursorsRef = useRef<Map<string, { x: number; y: number }>>(new Map());
  const popupIdRef = useRef<number>(1);
  const lastProcessedEventIdRef = useRef<number>(0);
  const onDragDropHookRef = useRef(onDragDropHook);
  const prevRoomKeyRef = useRef<string | null>(null);

  useEffect(() => {
    onDragDropHookRef.current = onDragDropHook;
  }, [onDragDropHook]);

  useEffect(() => {
    roomRef.current = room;
    const roomKey = room ? `${room.code}:${room.phase === "playing" ? "play" : room.phase}` : null;
    if (roomKey !== prevRoomKeyRef.current) {
      if (room?.phase === "playing" || room?.code !== prevRoomKeyRef.current?.split(":")[0]) {
        smoothCursorsRef.current.clear();
        barnabyRef.current = null;
        rejectedHookFlashRef.current = null;
        if (room?.code !== prevRoomKeyRef.current?.split(":")[0]) {
          popupsRef.current = [];
          particlesRef.current = [];
          reactionsRef.current = [];
        }
      }
      prevRoomKeyRef.current = roomKey;
    }
  }, [room]);

  useEffect(() => {
    playerIdRef.current = playerId;
  }, [playerId]);

  useEffect(() => {
    selectedSlotRef.current = selectedSlot;
  }, [selectedSlot]);

  useEffect(() => {
    selectedOrnRef.current = selectedOrnamentId;
  }, [selectedOrnamentId]);

  useEffect(() => {
    interactiveRef.current = interactive;
  }, [interactive]);

  useEffect(() => {
    attractOffsetRef.current = attractOffsetRight;
  }, [attractOffsetRight]);

  // Update hover target & cursor telemetry while dragging from VelvetTray
  useEffect(() => {
    draggingRef.current = dragging;

    if (dragging && canvasRef.current) {
      const rect = canvasRef.current.getBoundingClientRect();
      const cx = dragging.clientX - rect.left;
      const cy = dragging.clientY - rect.top;
      const inCanvas = cx >= 0 && cy >= 0 && cx <= rect.width && cy <= rect.height;

      if (inCanvas) {
        pointerCanvasRef.current = { x: cx, y: cy };
        hoveredHookRef.current = findNearestHook(
          cx,
          cy,
          geomRef.current,
          smoothAngleRef.current,
          roomRef.current,
          dragging.slotIndex === -1
        );
        const norm = canvasToTree(cx, cy, geomRef.current, smoothAngleRef.current);
        onCursorMove(
          Math.max(-1.2, Math.min(1.2, norm.x)),
          Math.max(0, Math.min(1.15, norm.y))
        );
      } else {
        pointerCanvasRef.current = null;
        hoveredHookRef.current = null;
      }
    } else if (!dragging) {
      hoveredHookRef.current = null;
      pointerCanvasRef.current = null;
    }
  }, [dragging, onCursorMove]);

  // Capture exact drop coordinates on pointerup while a drag is active
  const isDragging = dragging !== null;
  useEffect(() => {
    if (!isDragging) return;
    const onUp = (e: PointerEvent) => {
      const activeDrag = draggingRef.current;
      const canvas = canvasRef.current;
      const dropHandler = onDragDropHookRef.current;
      if (activeDrag && canvas && dropHandler) {
        const rect = canvas.getBoundingClientRect();
        const cx = e.clientX - rect.left;
        const cy = e.clientY - rect.top;
        if (cx >= 0 && cy >= 0 && cx <= rect.width && cy <= rect.height) {
          const hit = findNearestHook(
            cx,
            cy,
            geomRef.current,
            smoothAngleRef.current,
            roomRef.current,
            activeDrag.slotIndex === -1
          );
          if (hit) {
            dropHandler(activeDrag.slotIndex, hit);
          }
        }
      }
      hoveredHookRef.current = null;
      pointerCanvasRef.current = null;
    };
    window.addEventListener("pointerup", onUp);
    return () => window.removeEventListener("pointerup", onUp);
  }, [isDragging]);

  // React to discrete server GameEvents for canvas FX (drains recentEvents queue so React 19 batching never drops simultaneous shatters)
  useEffect(() => {
    const batch =
      recentEvents && recentEvents.length > 0
        ? recentEvents
        : lastEvent
          ? [lastEvent]
          : [];
    if (batch.length === 0) return;

    const now = performance.now();
    const geom = geomRef.current;
    const angle = smoothAngleRef.current;

    for (const envelope of batch) {
      if (envelope.id <= lastProcessedEventIdRef.current) continue;
      lastProcessedEventIdRef.current = envelope.id;
      const ev = envelope.event;

      if (ev.kind === "placed") {
        const hook = HOOK_MAP[ev.hookId];
        if (hook) {
          const pos = treeToCanvas(hook.x, hook.y, geom, angle);
          popupsRef.current.push({
            id: popupIdRef.current++,
            x: pos.x,
            y: pos.y - 12,
            text: `+${ev.pointsAwarded}★`,
            subtext: ev.isSolstice2x ? "2× RUSH!" : undefined,
            color: ev.isSolstice2x ? "#C89B3C" : "#17302A",
            createdAt: now,
            durationMs: 1150,
          });
        }
      } else if (ev.kind === "shatter") {
        const hook = HOOK_MAP[ev.hookId];
        if (hook) {
          const pos = treeToCanvas(hook.x, hook.y, geom, angle);
          popupsRef.current.push({
            id: popupIdRef.current++,
            x: pos.x,
            y: pos.y - 10,
            text: `SHATTER! -${ev.pointsLost}`,
            color: "#C84630",
            createdAt: now,
            durationMs: 1350,
          });
          const colors = ["#C84630", "#FCF9F2", "#C89B3C", "#F3E6C4"];
          for (let i = 0; i < 16; i++) {
            const a = (Math.PI * 2 * i) / 16 + Math.random() * 0.4;
            const speed = 55 + Math.random() * 145;
            particlesRef.current.push({
              x: pos.x,
              y: pos.y + 12,
              vx: Math.cos(a) * speed,
              vy: Math.sin(a) * speed - 45,
              size: 3 + Math.random() * 4.5,
              rot: Math.random() * Math.PI,
              vrot: (Math.random() - 0.5) * 8,
              color: colors[i % colors.length],
              createdAt: now,
            });
          }
        }
      } else if (ev.kind === "slot_rejected") {
        rejectedHookFlashRef.current = { hookId: ev.hookId, until: now + 450 };
        const hook = HOOK_MAP[ev.hookId];
        if (hook) {
          const pos = treeToCanvas(hook.x, hook.y, geom, angle);
          const msg =
            ev.reason === "taken"
              ? "TAKEN!"
              : ev.reason === "cooldown"
                ? "REFILLING"
                : "LOCKED";
          popupsRef.current.push({
            id: popupIdRef.current++,
            x: pos.x,
            y: pos.y - 8,
            text: msg,
            color: "#C84630",
            createdAt: now,
            durationMs: 750,
          });
        }
      } else if (ev.kind === "hazard" && ev.hazard === "barnaby_cat") {
        barnabyRef.current = {
          startedAt: now,
          activeUntil: now + 2600,
          direction: ev.direction ?? 1,
        };
      } else if (ev.kind === "reaction") {
        // Strip stock OS color emojis so canvas stays 100% Nordic editorial vector/type
        const cleanText = ev.text
          .replace(/(?:[\u{1F300}-\u{1FAFF}\u{2600}-\u{2604}\u{2606}-\u{27BF}]|\uFE0F)/gu, "")
          .replace(/\s+/g, " ")
          .trim();
        reactionsRef.current.push({
          id: popupIdRef.current++,
          playerId: ev.playerId,
          normX: ev.x,
          normY: ev.y,
          text: cleanText || "Timber!",
          createdAt: now,
        });
      }
    }
  }, [recentEvents, lastEvent]);

  // High-DPI ResizeObserver + 60fps render loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let cssW = container.clientWidth || 640;
    let cssH = container.clientHeight || 520;

    const resize = () => {
      cssW = Math.max(200, container.clientWidth);
      cssH = Math.max(220, container.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(cssW * dpr);
      canvas.height = Math.floor(cssH * dpr);
      canvas.style.width = `${cssW}px`;
      canvas.style.height = `${cssH}px`;
    };
    resize();

    const ro = new ResizeObserver(resize);
    ro.observe(container);

    let rafId = 0;
    let prevTime = performance.now();

    const render = (now: number) => {
      const dt = Math.min(0.05, (now - prevTime) / 1000);
      prevTime = now;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        rafId = window.requestAnimationFrame(render);
        return;
      }

      const dpr = canvas.width / cssW;
      ctx.save();
      ctx.scale(dpr, dpr);
      ctx.clearRect(0, 0, cssW, cssH);

      const currentRoom = roomRef.current;
      const targetAngle = currentRoom?.physics.angleDeg ?? 0;
      const targetSag = currentRoom?.physics.branchSag ?? 0;

      // Smoothly interpolate angle toward 30Hz authoritative server angle
      const lerpAlpha = 1 - Math.exp(-22 * dt);
      smoothAngleRef.current += (targetAngle - smoothAngleRef.current) * lerpAlpha;
      smoothSagRef.current += (targetSag - smoothSagRef.current) * lerpAlpha;
      const angleDeg = smoothAngleRef.current;

      // Compute responsive tree geometry so the pine + Apex badge + stand + Tilt-o-Meter never clip
      const isAttractRight = attractOffsetRef.current && cssW >= 920;
      const topClearance = isAttractRight ? 44 : Math.max(146, Math.min(168, cssH * 0.24));
      const bottomClearance = isAttractRight ? 148 : 44;
      const availH = Math.max(190, cssH - topClearance - bottomClearance);
      const treeHeight = Math.min(availH * 0.9, cssW * (isAttractRight ? 0.56 : 0.78), 426);
      const treeHalfWidth = treeHeight * 0.42;
      const pivotX = isAttractRight ? cssW * 0.69 : cssW * 0.5;
      const verticalPad = Math.max(0, (availH - treeHeight) * 0.52);
      const pivotY = topClearance + verticalPad + treeHeight;

      const geom: TreeGeometry = {
        pivotX,
        pivotY,
        treeHeight,
        treeHalfWidth,
      };
      geomRef.current = geom;

      const dangerZone = currentRoom?.physics.dangerZone ?? false;
      const solsticeRush = currentRoom?.solsticeRush ?? false;

      // 1. Subtle warm Scandinavian sun halo behind the tree
      ctx.save();
      ctx.beginPath();
      ctx.arc(
        pivotX,
        pivotY - treeHeight * 0.52,
        treeHeight * 0.44,
        0,
        Math.PI * 2
      );
      if (dangerZone) {
        ctx.fillStyle = "rgba(200, 70, 48, 0.08)";
      } else if (solsticeRush) {
        ctx.fillStyle = "rgba(200, 155, 60, 0.16)";
      } else {
        ctx.fillStyle = "rgba(200, 155, 60, 0.1)";
      }
      ctx.fill();
      ctx.restore();

      // 2. Subtle tabletop horizon line under birch stand
      ctx.save();
      const standFloorY = pivotY + Math.max(14, treeHalfWidth * 0.12) + 4;
      ctx.strokeStyle = "rgba(23, 48, 42, 0.1)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(pivotX - treeHalfWidth * 1.25, standFloorY);
      ctx.lineTo(pivotX + treeHalfWidth * 1.25, standFloorY);
      ctx.stroke();
      ctx.restore();

      // 3. Porch Draft animated wind streaks (behind/across tree)
      const draftHazard = currentRoom?.activeHazards.find(
        (h) => h.kind === "porch_draft"
      );
      if (draftHazard) {
        drawPorchDraftWind(ctx, cssW, cssH, draftHazard.direction || 1, now);
      }

      // 4. Birch stand + swaying layered paper-cut pine
      drawBirchStand(ctx, geom, dangerZone);
      drawNordicPine(ctx, geom, angleDeg, smoothSagRef.current);

      // 5. Discrete 19 brass branch hooks
      const activeSlot = draggingRef.current
        ? draggingRef.current.slotIndex
        : selectedSlotRef.current;
      const wantsTopper = activeSlot === -1;
      const hooksState = currentRoom?.hooks ?? {};
      const topperUnlocked = currentRoom?.topperUnlocked ?? false;
      const topperClaimed = currentRoom?.topperClaimed ?? false;
      const selfPlayer = currentRoom?.players.find((p) => p.id === playerIdRef.current);
      const canClaimTopper =
        topperUnlocked && !topperClaimed && !(selfPlayer?.topperUsed ?? false);
      const hasReadyOrnament = wantsTopper
        ? canClaimTopper
        : Boolean(draggingRef.current?.ornamentId ?? selectedOrnRef.current);
      const hasSelection = activeSlot !== null && interactiveRef.current && hasReadyOrnament;
      const hoveredId = hoveredHookRef.current;
      const rejectedFlash =
        rejectedHookFlashRef.current && rejectedHookFlashRef.current.until > now
          ? rejectedHookFlashRef.current.hookId
          : null;

      for (const hook of BRANCH_HOOKS) {
        const occupied = Boolean(hooksState[hook.id]);
        if (occupied) continue;

        const pos = treeToCanvas(hook.x, hook.y, geom, angleDeg);
        const isApex = Boolean(hook.apexOnly);
        const isHovered = hoveredId === hook.id;
        const isRejected = rejectedFlash === hook.id;

        // Apex hook hidden/dim until unlocked, then glows warmly
        if (isApex && !topperUnlocked) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 5, 0, Math.PI * 2);
          ctx.strokeStyle = "rgba(200, 155, 60, 0.35)";
          ctx.lineWidth = 1.2;
          ctx.setLineDash([2, 2]);
          ctx.stroke();
          ctx.restore();
          continue;
        }

        const canPlaceHere = isApex ? canClaimTopper : !wantsTopper;

        ctx.save();

        // Magnetic highlight ring when holding an ornament or hovering
        if (isRejected) {
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 14, 0, Math.PI * 2);
          ctx.fillStyle = "rgba(200, 70, 48, 0.28)";
          ctx.fill();
          ctx.strokeStyle = "#C84630";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (isHovered && (hasSelection || (isApex && canClaimTopper && interactiveRef.current))) {
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, isApex ? 20 : 16, 0, Math.PI * 2);
          ctx.fillStyle = canPlaceHere
            ? "rgba(243, 230, 196, 0.9)"
            : "rgba(200, 70, 48, 0.22)";
          ctx.fill();
          ctx.strokeStyle = canPlaceHere ? "#C89B3C" : "#C84630";
          ctx.lineWidth = isApex ? 2.4 : 2;
          ctx.stroke();
        } else if (isApex && canClaimTopper) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.008);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 13 + pulse * 5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(229, 185, 82, ${0.26 + pulse * 0.22})`;
          ctx.fill();
          ctx.strokeStyle = "#C89B3C";
          ctx.lineWidth = 2;
          ctx.stroke();
        } else if (hasSelection && canPlaceHere) {
          const pulse = 0.5 + 0.5 * Math.sin(now * 0.006 + hook.tier);
          ctx.beginPath();
          ctx.arc(pos.x, pos.y, 9.5 + pulse * 2.5, 0, Math.PI * 2);
          ctx.fillStyle = `rgba(243, 230, 196, ${0.26 + pulse * 0.18})`;
          ctx.fill();
        }

        // Brass eyelet ring
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isApex ? 7.2 : 5.2, 0, Math.PI * 2);
        ctx.fillStyle = isHovered && canPlaceHere ? "#FCF9F2" : "#F3E6C4";
        ctx.fill();
        ctx.lineWidth = isApex ? 2.1 : 1.8;
        ctx.strokeStyle = "#C89B3C";
        ctx.stroke();

        // Inner eyelet dot
        ctx.beginPath();
        ctx.arc(pos.x, pos.y, isApex ? 2.2 : 1.8, 0, Math.PI * 2);
        ctx.fillStyle = "#17302A";
        ctx.fill();

        // Tier multiplier + live equilibrium tilt-delta preview badge on hover or Apex unlock
        if (
          (isHovered && hasSelection && canPlaceHere) ||
          (isHovered && isApex && canClaimTopper && interactiveRef.current) ||
          (isApex && canClaimTopper)
        ) {
          const previewOrnId: OrnamentId | null = isApex
            ? canClaimTopper
              ? "topper"
              : null
            : (draggingRef.current?.ornamentId ?? selectedOrnRef.current);

          let badge = isApex ? "APEX +200★" : `${hook.multiplier}×`;
          let willDanger = false;

          if (isHovered && previewOrnId && currentRoom) {
            const rawDelta = predictTiltDelta(
              hooksState,
              currentRoom.physics.angleDeg,
              previewOrnId,
              hook.id,
              currentRoom.physics.windTorque
            );
            const delta = Math.abs(rawDelta) < 0.05 ? 0 : rawDelta;
            const signedDelta = `${delta >= 0 ? "+" : ""}${delta.toFixed(1)}°`;
            willDanger =
              Math.abs(currentRoom.physics.angleDeg + rawDelta) >= DANGER_ZONE_DEG;
            badge = isApex
              ? `APEX +200★ · ${signedDelta}`
              : `${hook.multiplier}× · ${signedDelta}`;
          }

          ctx.font = '700 10px "JetBrains Mono", monospace';
          const tw = ctx.measureText(badge).width;
          const bw = tw + 12;
          const bh = 18;
          const bx = Math.max(6, Math.min(cssW - bw - 6, pos.x - bw / 2));
          const by = Math.max(6, pos.y - (isApex ? 30 : 26));
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 9);
          ctx.fillStyle = willDanger
            ? "#C84630"
            : isApex
              ? "#C89B3C"
              : "#17302A";
          ctx.fill();
          if (isApex && !willDanger) {
            ctx.lineWidth = 1.2;
            ctx.strokeStyle = "#17302A";
            ctx.stroke();
          }
          ctx.fillStyle = willDanger
            ? "#FCF9F2"
            : isApex
              ? "#17302A"
              : "#FCF9F2";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(badge, bx + bw / 2, by + bh / 2 + 0.5);
        }

        ctx.restore();
      }

      // 6. Hung vector ornaments on tree
      const swingRad = -(angleDeg * Math.PI) / 180 * 0.35;
      for (const hung of Object.values(hooksState)) {
        const hook = HOOK_MAP[hung.hookId];
        if (!hook) continue;
        const pos = treeToCanvas(hook.x, hook.y, geom, angleDeg);
        drawVectorOrnament(
          ctx,
          hung.ornamentId,
          pos.x,
          pos.y,
          1.05,
          hung.playerColor,
          hung.ornamentId === "topper" ? (angleDeg * Math.PI) / 180 : swingRad
        );
      }

      // 7. Barnaby the Cat playful lower-bough bat animation
      if (barnabyRef.current && barnabyRef.current.activeUntil > now) {
        drawBarnabyCat(ctx, geom, barnabyRef.current, now);
      }

      // 8. Glass shatter particles
      const aliveParticles: ShatterParticle[] = [];
      for (const p of particlesRef.current) {
        const age = (now - p.createdAt) / 1000;
        if (age > 0.95) continue;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vy += 380 * dt; // gravity
        p.rot += p.vrot * dt;
        const alpha = Math.max(0, 1 - age / 0.95);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.moveTo(0, -p.size);
        ctx.lineTo(p.size * 0.8, p.size * 0.6);
        ctx.lineTo(-p.size * 0.7, p.size * 0.4);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = "#17302A";
        ctx.lineWidth = 0.8;
        ctx.stroke();
        ctx.restore();

        aliveParticles.push(p);
      }
      particlesRef.current = aliveParticles;

      // 9. Knitted-mitten cursors for other players / bots (and bots in attract mode)
      if (currentRoom) {
        for (const p of currentRoom.players) {
          if (!p.connected) continue;
          const isSelf = p.id === playerIdRef.current;
          if (isSelf && interactiveRef.current) continue; // Local user uses crisp OS pointer / ghost

          const target = treeToCanvas(p.cursorX, p.cursorY, geom, angleDeg);
          const prev = smoothCursorsRef.current.get(p.id) ?? target;
          const cAlpha = 1 - Math.exp(-12 * dt);
          const nx = prev.x + (target.x - prev.x) * cAlpha;
          const ny = prev.y + (target.y - prev.y) * cAlpha;
          smoothCursorsRef.current.set(p.id, { x: nx, y: ny });

          drawMittenCursor(
            ctx,
            nx,
            ny,
            p.color,
            p.mittenPattern,
            p.name,
            isSelf,
            cssW
          );
        }
      }

      // 10. Dragged ornament ghost (or hover preview when selected in tray)
      if (draggingRef.current && pointerCanvasRef.current) {
        const pt = pointerCanvasRef.current;
        const snapHook = hoveredHookRef.current
          ? HOOK_MAP[hoveredHookRef.current]
          : null;
        const drawPos = snapHook
          ? treeToCanvas(snapHook.x, snapHook.y, geom, angleDeg)
          : pt;
        const ghostOrnId =
          snapHook?.apexOnly && canClaimTopper
            ? "topper"
            : draggingRef.current.ornamentId;
        ctx.save();
        ctx.globalAlpha = snapHook ? 0.95 : 0.85;
        drawVectorOrnament(
          ctx,
          ghostOrnId,
          drawPos.x,
          drawPos.y - (snapHook ? 0 : 10),
          1.15,
          undefined,
          0
        );
        ctx.restore();
      } else if (
        interactiveRef.current &&
        hoveredHookRef.current
      ) {
        const snapHook = HOOK_MAP[hoveredHookRef.current];
        if (snapHook && !hooksState[snapHook.id]) {
          const isApexPreview = Boolean(snapHook.apexOnly && canClaimTopper);
          const previewOrnId = isApexPreview
            ? "topper"
            : selectedSlotRef.current !== -1
              ? selectedOrnRef.current
              : null;
          if (previewOrnId) {
            const drawPos = treeToCanvas(snapHook.x, snapHook.y, geom, angleDeg);
            ctx.save();
            ctx.globalAlpha = isApexPreview ? 0.72 : 0.58;
            drawVectorOrnament(
              ctx,
              previewOrnId,
              drawPos.x,
              drawPos.y,
              1.08,
              undefined,
              0
            );
            ctx.restore();
          }
        }
      }

      // 11. Floating +pts / SHATTER popups
      const alivePopups: FloatingPopup[] = [];
      for (const pop of popupsRef.current) {
        const elapsed = now - pop.createdAt;
        if (elapsed > pop.durationMs) continue;
        const t = elapsed / pop.durationMs;
        const yOff = -36 * (1 - Math.pow(1 - t, 2));
        const alpha = t < 0.72 ? 1 : Math.max(0, 1 - (t - 0.72) / 0.28);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '700 15px "JetBrains Mono", monospace';
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const popX = Math.max(54, Math.min(cssW - 54, pop.x));
        const popY = Math.max(24, pop.y + yOff);
        // Crisp parchment outline halo for readability over dark spruce
        ctx.lineWidth = 4;
        ctx.strokeStyle = "#FCF9F2";
        ctx.strokeText(pop.text, popX, popY);
        ctx.fillStyle = pop.color;
        ctx.fillText(pop.text, popX, popY);

        if (pop.subtext) {
          ctx.font = '700 10px "Plus Jakarta Sans", sans-serif';
          ctx.lineWidth = 3;
          ctx.strokeText(pop.subtext, popX, popY - 16);
          ctx.fillStyle = "#C84630";
          ctx.fillText(pop.subtext, popX, popY - 16);
        }
        ctx.restore();
        alivePopups.push(pop);
      }
      popupsRef.current = alivePopups;

      // 12. Floating 1-tap reaction speech bubbles
      const aliveReactions: ReactionBubble[] = [];
      for (const r of reactionsRef.current) {
        const elapsed = now - r.createdAt;
        if (elapsed > 2200) continue;
        const t = elapsed / 2200;
        const pos = treeToCanvas(r.normX, r.normY, geom, angleDeg);
        const yFloat = pos.y - 28 - t * 34;
        const alpha = t < 0.75 ? 1 : Math.max(0, 1 - (t - 0.75) / 0.25);

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.font = '600 12px "Plus Jakarta Sans", sans-serif';
        const tw = ctx.measureText(r.text).width;
        const bw = tw + 20;
        const bh = 26;
        const bx = Math.max(12, Math.min(cssW - bw - 12, pos.x - bw / 2));
        const by = Math.max(12, yFloat);

        ctx.beginPath();
        ctx.roundRect(bx, by, bw, bh, 13);
        ctx.fillStyle = "#FCF9F2";
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = "#17302A";
        ctx.stroke();

        ctx.fillStyle = "#17302A";
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(r.text, bx + bw / 2, by + bh / 2 + 0.5);
        ctx.restore();

        aliveReactions.push(r);
      }
      reactionsRef.current = aliveReactions;

      ctx.restore();
      rafId = window.requestAnimationFrame(render);
    };

    rafId = window.requestAnimationFrame(render);

    return () => {
      ro.disconnect();
      window.cancelAnimationFrame(rafId);
    };
  }, []);

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;
    pointerCanvasRef.current = { x: cx, y: cy };

    if (!interactive) return;

    const norm = canvasToTree(cx, cy, geomRef.current, smoothAngleRef.current);
    onCursorMove(
      Math.max(-1.2, Math.min(1.2, norm.x)),
      Math.max(0, Math.min(1.15, norm.y))
    );

    const wantsTopper = selectedSlot === -1;
    hoveredHookRef.current = findNearestHook(
      cx,
      cy,
      geomRef.current,
      smoothAngleRef.current,
      roomRef.current,
      wantsTopper
    );
  };

  const handlePointerLeave = () => {
    hoveredHookRef.current = null;
    pointerCanvasRef.current = null;
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!interactive || e.button !== 0) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const cx = e.clientX - rect.left;
    const cy = e.clientY - rect.top;

    const wantsTopper = selectedSlot === -1;
    const hit = findNearestHook(
      cx,
      cy,
      geomRef.current,
      smoothAngleRef.current,
      roomRef.current,
      wantsTopper
    );
    if (hit) {
      onHookClick(hit);
    }
  };

  const cursorClass = !interactive
    ? "cursor-default"
    : dragging !== null
      ? "cursor-grabbing"
      : selectedSlot !== null
        ? "cursor-crosshair"
        : "cursor-pointer";

  return (
    <div
      ref={containerRef}
      className="relative h-full min-w-0 w-full overflow-hidden select-none"
    >
      <canvas
        ref={canvasRef}
        role="img"
        aria-label={
          interactive
            ? "Interactive swaying Nordic pine tree. Click or drag ornaments onto glowing brass hooks."
            : "Live swaying Nordic pine tree preview"
        }
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
        onPointerDown={handlePointerDown}
        style={{ touchAction: "none" }}
        className={`block h-full max-w-full w-full ${cursorClass}`}
      />
    </div>
  );
}

function findNearestHook(
  cx: number,
  cy: number,
  geom: TreeGeometry,
  angleDeg: number,
  room: RoomSnapshot | null,
  wantsTopper: boolean
): string | null {
  const hooksState = room?.hooks ?? {};
  const topperUnlocked = room?.topperUnlocked ?? false;
  const topperClaimed = room?.topperClaimed ?? false;
  let bestId: string | null = null;
  let bestDist = Infinity;

  for (const hook of BRANCH_HOOKS) {
    if (hooksState[hook.id]) continue;
    if (hook.apexOnly && (!topperUnlocked || topperClaimed)) continue;
    // When Topper is explicitly selected/dragged, only snap to APEX
    if (wantsTopper && !hook.apexOnly) continue;

    // Generous magnetic snap radius for mouse & touch, extra generous for swaying APEX
    const maxDist = hook.apexOnly ? (wantsTopper ? 58 : 46) : 36;
    const pos = treeToCanvas(hook.x, hook.y, geom, angleDeg);
    const dist = Math.hypot(cx - pos.x, cy - pos.y);
    if (dist <= maxDist && dist < bestDist) {
      bestDist = dist;
      bestId = hook.id;
    }
  }
  return bestId;
}

function drawPorchDraftWind(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  direction: number,
  now: number
): void {
  ctx.save();
  ctx.strokeStyle = "rgba(45, 88, 75, 0.24)";
  ctx.lineWidth = 1.8;
  ctx.lineCap = "round";

  const speed = 260;
  for (let i = 0; i < 6; i++) {
    const laneY = h * (0.24 + i * 0.11);
    const cycle = ((now * 0.001 * speed + i * 170) % (w + 260)) - 130;
    const xStart = direction >= 0 ? cycle : w - cycle;
    const len = 75 + (i % 3) * 32;
    const xEnd = xStart + direction * len;

    ctx.beginPath();
    ctx.moveTo(xStart, laneY);
    ctx.quadraticCurveTo(
      (xStart + xEnd) / 2,
      laneY - 8 * Math.sin(now * 0.004 + i),
      xEnd,
      laneY
    );
    ctx.stroke();

    // Small curled Scandinavian wind swirl at tip
    ctx.beginPath();
    ctx.arc(xEnd, laneY - 5, 5, direction >= 0 ? 0.5 : Math.PI, direction >= 0 ? Math.PI * 1.6 : Math.PI * 2.1);
    ctx.stroke();
  }
  ctx.restore();
}

function drawBarnabyCat(
  ctx: CanvasRenderingContext2D,
  geom: TreeGeometry,
  anim: BarnabyAnim,
  now: number
): void {
  const progress = Math.min(1, (now - anim.startedAt) / 2600);
  // Slide in (0..0.2), bat paw (0.2..0.65), slide out (0.65..1.0)
  let enter = 1;
  if (progress < 0.2) enter = progress / 0.2;
  else if (progress > 0.72) enter = Math.max(0, 1 - (progress - 0.72) / 0.28);

  const side = anim.direction;
  const baseX = geom.pivotX + side * (geom.treeHalfWidth * 1.18 + (1 - enter) * 90);
  const baseY = geom.pivotY - geom.treeHeight * 0.24;
  const pawSwing =
    progress > 0.2 && progress < 0.7
      ? Math.sin(((progress - 0.2) / 0.5) * Math.PI * 3) * 18
      : 0;

  ctx.save();
  ctx.translate(baseX, baseY);
  ctx.scale(-side, 1); // Face toward the pine tree

  // Cat head silhouette (warm ginger tabby paper-cut)
  ctx.fillStyle = "#D47A3A";
  ctx.strokeStyle = "#17302A";
  ctx.lineWidth = 1.6;

  // Ears
  ctx.beginPath();
  ctx.moveTo(-14, -10);
  ctx.lineTo(-18, -28);
  ctx.lineTo(-3, -18);
  ctx.lineTo(5, -18);
  ctx.lineTo(17, -28);
  ctx.lineTo(14, -10);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Head oval
  ctx.beginPath();
  ctx.ellipse(0, -4, 18, 15, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Mischievous eyes
  ctx.fillStyle = "#17302A";
  ctx.beginPath();
  ctx.arc(5, -6, 2.3, 0, Math.PI * 2);
  ctx.arc(-6, -6, 2.3, 0, Math.PI * 2);
  ctx.fill();

  // Little nose
  ctx.fillStyle = "#C84630";
  ctx.beginPath();
  ctx.moveTo(0, -2);
  ctx.lineTo(-2.5, 1);
  ctx.lineTo(2.5, 1);
  ctx.closePath();
  ctx.fill();

  // Swatting paw reaching toward the tree
  ctx.save();
  ctx.translate(16, 4);
  ctx.rotate((pawSwing * Math.PI) / 180);
  ctx.fillStyle = "#D47A3A";
  ctx.beginPath();
  ctx.roundRect(0, -6, 28, 12, 6);
  ctx.fill();
  ctx.stroke();
  // Cream paw tip
  ctx.fillStyle = "#FCF9F2";
  ctx.beginPath();
  ctx.arc(24, 0, 5.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.restore();

  // Caption tag "BARNABY!"
  ctx.scale(-side, 1); // Unflip text so it reads left-to-right
  ctx.font = '700 10px "JetBrains Mono", monospace';
  ctx.fillStyle = "#C84630";
  ctx.textAlign = "center";
  ctx.fillText("BARNABY!", 0, -34);

  ctx.restore();
}
