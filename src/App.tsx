import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { BRANCH_HOOKS, ORNAMENTS } from "../shared/constants.ts";
import type {
  GallerySnapshot,
  OrnamentId,
  PlayerState,
  ReactionId,
  RoomSnapshot,
} from "../shared/types.ts";
import { soundEngine } from "./audio/soundEngine.ts";
import { TreeCanvas, type DraggingOrnament } from "./canvas/TreeCanvas.tsx";
import { AttractOverlay } from "./components/AttractOverlay.tsx";
import { LeaderboardRail } from "./components/LeaderboardRail.tsx";
import { PartyLobbyModal } from "./components/PartyLobbyModal.tsx";
import { RoundEndModal } from "./components/RoundEndModal.tsx";
import { TelemetryDrawer } from "./components/TelemetryDrawer.tsx";
import { TiltMeter } from "./components/TiltMeter.tsx";
import { TopBar } from "./components/TopBar.tsx";
import { VelvetTray } from "./components/VelvetTray.tsx";
import { useTipsySocket } from "./hooks/useTipsySocket.ts";

function buildFallbackSnapshot(
  room: RoomSnapshot,
  createdAt: number
): GallerySnapshot {
  const sorted = [...room.players].sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (a.isToppler !== b.isToppler) return a.isToppler ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    if (b.ornamentsPlaced !== a.ornamentsPlaced) {
      return b.ornamentsPlaced - a.ornamentsPlaced;
    }
    return Number(!b.isBot) - Number(!a.isBot);
  });
  const winner = sorted[0];
  const toppler = room.players.find((p) => p.isToppler) ?? null;
  const outcome = room.outcome ?? (room.physics.collapsed ? "timber" : "standing");
  return {
    id: `local-${room.code}-${createdAt}`,
    roomCode: room.code,
    outcome,
    finalAngleDeg: room.physics.angleDeg,
    winnerName: winner?.name ?? "Champion",
    winnerScore: winner?.score ?? 0,
    topplerName: toppler?.name ?? null,
    caption:
      outcome === "timber"
        ? `Tree toppled at ${Math.abs(room.physics.angleDeg).toFixed(1)}°!`
        : "Held upright through Solstice Rush!",
    createdAt,
    hooks: Object.values(room.hooks).map((h) => ({
      hookId: h.hookId,
      ornamentId: h.ornamentId,
      playerColor: h.playerColor,
    })),
  };
}

function pickBestAvailableHook(
  room: RoomSnapshot,
  selectedSlot: number | null,
  me: PlayerState | null
): string | null {
  if (
    selectedSlot === -1 &&
    room.topperUnlocked &&
    !room.topperClaimed &&
    !me?.topperUsed &&
    !room.hooks["APEX"]
  ) {
    return "APEX";
  }

  const openHooks = BRANCH_HOOKS.filter(
    (hook) => !hook.apexOnly && !room.hooks[hook.id]
  );
  if (openHooks.length === 0) return null;

  const tilt = room.physics.angleDeg;
  const absTilt = Math.abs(tilt);

  // When leaning noticeably, choose the open hook that best counter-balances current trunk tilt θ
  if (absTilt >= 1.0) {
    const counterSign = tilt > 0 ? -1 : 1;
    const counterHooks = openHooks.filter((hook) => hook.side === counterSign);
    if (counterHooks.length > 0) {
      counterHooks.sort((a, b) => {
        const torqueA = Math.abs(a.x) * a.leverRadius;
        const torqueB = Math.abs(b.x) * b.leverRadius;
        const urgency = absTilt >= 10 ? 4 : 2;
        const scoreA = torqueA * urgency + a.multiplier * 0.35;
        const scoreB = torqueB * urgency + b.multiplier * 0.35;
        return scoreB - scoreA;
      });
      return counterHooks[0].id;
    }

    // Fallback if only same-side hooks remain: minimize extra tilt torque, tie-break by multiplier
    openHooks.sort((a, b) => {
      const torqueA = Math.abs(a.x) * a.leverRadius;
      const torqueB = Math.abs(b.x) * b.leverRadius;
      if (Math.abs(torqueA - torqueB) > 0.01) return torqueA - torqueB;
      return b.multiplier - a.multiplier;
    });
    return openHooks[0].id;
  }

  // Near-upright: prefer high-multiplier hooks near center that gently oppose residual tilt
  openHooks.sort((a, b) => {
    const scoreA = a.multiplier - Math.abs(a.x) * 0.5 - tilt * a.x * 0.3;
    const scoreB = b.multiplier - Math.abs(b.x) * 0.5 - tilt * b.x * 0.3;
    return scoreB - scoreA;
  });
  return openHooks[0].id;
}

export default function App() {
  const [playerName, setPlayerNameState] = useState<string>(() => {
    try {
      return window.localStorage.getItem("tipsy_pine_name") || "You";
    } catch {
      return "You";
    }
  });

  const [muted, setMuted] = useState(false);
  const [telemetryDrawerOpen, setTelemetryDrawerOpen] = useState(false);
  const [selectedSlot, setSelectedSlot] = useState<number | null>(0);
  const [dragging, setDragging] = useState<DraggingOrnament | null>(null);
  const [previewSnapshot, setPreviewSnapshot] =
    useState<GallerySnapshot | null>(null);
  const [selectedEndSnapshot, setSelectedEndSnapshot] =
    useState<GallerySnapshot | null>(null);

  const socket = useTipsySocket(playerName);
  const {
    status,
    rttMs,
    serverClockOffsetMs,
    tickSeq,
    reconnectedFrom1012,
    playerId,
    roomCode,
    mode,
    isHost,
    room,
    telemetry,
    gallery,
    lastEvent,
    recentEvents,
    lastMatchSnapshot,
    connectionNotice,
    clearConnectionNotice,
    connectMode,
    sendCursor,
    placeOrnament,
    sendReaction,
    startMatch,
    playAgain,
    setPlayerName,
  } = socket;

  const lastAudioEventIdRef = useRef<number>(0);

  // Unlock procedural Web Audio on first pointer or keyboard interaction
  useEffect(() => {
    const unlock = () => {
      soundEngine.unlock();
    };
    window.addEventListener("pointerdown", unlock, { once: true });
    window.addEventListener("keydown", unlock, { once: true });
    return () => {
      window.removeEventListener("pointerdown", unlock);
      window.removeEventListener("keydown", unlock);
    };
  }, []);

  const handleChangeName = useCallback(
    (next: string) => {
      setPlayerNameState(next);
      try {
        window.localStorage.setItem("tipsy_pine_name", next);
      } catch {
        // ignore
      }
      if (mode !== "attract") {
        setPlayerName(next);
      }
    },
    [mode, setPlayerName]
  );

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      if (!next) {
        soundEngine.unlock();
      }
      soundEngine.setMuted(next);
      return next;
    });
  }, []);

  const me = useMemo(() => {
    if (!room || !playerId) return null;
    return room.players.find((p) => p.id === playerId) ?? null;
  }, [room, playerId]);

  // Reset end-round gallery override whenever a new match starts, and cancel stray drag when not playing
  useEffect(() => {
    if (room?.phase !== "ended") {
      setSelectedEndSnapshot(null);
    }
    if (mode === "attract" || room?.phase !== "playing") {
      setDragging(null);
    }
  }, [mode, room?.phase]);

  // Keep selectedSlot aligned with an available tray slot during active play
  useEffect(() => {
    if (!me || mode === "attract" || room?.phase !== "playing") return;
    const serverNow = Date.now() + serverClockOffsetMs;

    if (selectedSlot === -1) {
      if (!room.topperUnlocked || room.topperClaimed || me.topperUsed) {
        const ready = me.tray.find(
          (s) =>
            s.ornamentId !== null &&
            (s.refillAtMs === null || s.refillAtMs <= serverNow)
        );
        setSelectedSlot(ready ? ready.slotIndex : 0);
      }
      return;
    }

    const current = me.tray.find((s) => s.slotIndex === selectedSlot);
    const currentReady =
      current &&
      current.ornamentId !== null &&
      (current.refillAtMs === null || current.refillAtMs <= serverNow);

    if (!currentReady) {
      const nextReady = me.tray.find(
        (s) =>
          s.ornamentId !== null &&
          (s.refillAtMs === null || s.refillAtMs <= serverNow)
      );
      if (nextReady) {
        setSelectedSlot(nextReady.slotIndex);
      }
    }
  }, [
    me,
    mode,
    room?.phase,
    room?.topperUnlocked,
    room?.topperClaimed,
    selectedSlot,
    serverClockOffsetMs,
  ]);

  // Play procedural Web Audio SFX for every event in the queue (never drops simultaneous shatters in React 19)
  useEffect(() => {
    if (recentEvents.length === 0) return;

    for (const envelope of recentEvents) {
      if (envelope.id <= lastAudioEventIdRef.current) continue;
      lastAudioEventIdRef.current = envelope.id;
      // Stay silent during attract mode so visiting the landing page never surprises the user
      if (mode === "attract") continue;

      const ev = envelope.event;
      if (ev.kind === "placed") {
        const weight = ORNAMENTS[ev.ornamentId]?.weightGrams ?? 35;
        soundEngine.playPlace(ev.isSolstice2x, weight);
      } else if (ev.kind === "slot_rejected") {
        soundEngine.playReject();
      } else if (ev.kind === "shatter") {
        soundEngine.playShatter();
      } else if (ev.kind === "hazard") {
        if (ev.hazard === "porch_draft") soundEngine.playPorchDraft();
        else if (ev.hazard === "barnaby_cat") soundEngine.playBarnabyCat();
        else if (ev.hazard === "solstice_rush") soundEngine.playSolsticeBell();
      } else if (ev.kind === "reaction") {
        soundEngine.playReactionPop();
      } else if (ev.kind === "match_end") {
        if (ev.outcome === "timber") soundEngine.playTimber();
        else soundEngine.playStillStanding();
      }
    }
  }, [recentEvents, mode]);

  // Subtle wood-creak SFX when tree leans sharply during active play
  useEffect(() => {
    if (mode === "attract" || room?.phase !== "playing") return;
    const absDeg = Math.abs(room.physics.angleDeg);
    if (absDeg >= 16) {
      soundEngine.playWoodCreak(absDeg);
    }
  }, [mode, room?.phase, room?.physics.angleDeg]);

  // Global pointer tracking for Drag-and-Drop from VelvetTray onto TreeCanvas
  const isDragging = dragging !== null;
  useEffect(() => {
    if (!isDragging) return;
    const prevCursor = document.body.style.cursor;
    document.body.style.cursor = "grabbing";

    const onMove = (e: PointerEvent) => {
      setDragging((prev) =>
        prev ? { ...prev, clientX: e.clientX, clientY: e.clientY } : null
      );
    };
    const onUp = () => {
      setDragging(null);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);
    return () => {
      document.body.style.cursor = prevCursor;
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
    };
  }, [isDragging]);

  const handleQuickHang = useCallback(() => {
    if (mode === "attract" || room?.phase !== "playing" || !me) return;
    if (previewSnapshot || telemetryDrawerOpen) return;

    const serverNow = Date.now() + serverClockOffsetMs;
    let activeSlot: number | null = selectedSlot;

    if (activeSlot === -1) {
      if (!room.topperUnlocked || room.topperClaimed || me.topperUsed) {
        activeSlot = null;
      }
    } else if (activeSlot !== null) {
      const slot = me.tray.find((s) => s.slotIndex === activeSlot);
      const isReady =
        slot &&
        slot.ornamentId !== null &&
        (slot.refillAtMs === null || slot.refillAtMs <= serverNow);
      if (!isReady) {
        activeSlot = null;
      }
    }

    if (activeSlot === null) {
      const fallback = me.tray.find(
        (s) =>
          s.ornamentId !== null &&
          (s.refillAtMs === null || s.refillAtMs <= serverNow)
      );
      if (!fallback) return;
      activeSlot = fallback.slotIndex;
      setSelectedSlot(fallback.slotIndex);
    }

    const bestHookId = pickBestAvailableHook(room, activeSlot, me);
    if (!bestHookId) return;

    soundEngine.unlock();
    placeOrnament(activeSlot, bestHookId);
  }, [
    mode,
    room,
    me,
    previewSnapshot,
    telemetryDrawerOpen,
    selectedSlot,
    serverClockOffsetMs,
    placeOrnament,
  ]);

  // Keyboard shortcuts: Escape closes modals/drawers/drags; 1/2/3 slots, T topper, Enter/Space quick-hang, M mute
  useEffect(() => {
    const isEditableElement = (el: EventTarget | Element | null): boolean => {
      if (!el || !(el instanceof HTMLElement)) return false;
      return (
        el instanceof HTMLInputElement ||
        el instanceof HTMLTextAreaElement ||
        el instanceof HTMLSelectElement ||
        el.isContentEditable
      );
    };

    const isFocusedNonTrayButtonOrLink = (
      el: EventTarget | Element | null
    ): boolean => {
      if (!el || !(el instanceof HTMLElement)) return false;
      if (el.closest('[data-tray-slot="true"]')) return false;
      return Boolean(el.closest("button, a, [role='button'], [role='link']"));
    };

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (dragging !== null) {
          setDragging(null);
          return;
        }
        if (telemetryDrawerOpen) {
          setTelemetryDrawerOpen(false);
          return;
        }
        if (previewSnapshot !== null) {
          setPreviewSnapshot(null);
          return;
        }
        if (mode !== "attract" && room?.phase === "ended" && selectedEndSnapshot !== null) {
          setSelectedEndSnapshot(null);
          return;
        }
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) {
        return;
      }

      if (
        isEditableElement(e.target) ||
        isEditableElement(document.activeElement)
      ) {
        return;
      }

      if (e.key === "m" || e.key === "M") {
        handleToggleMute();
      } else if (
        mode !== "attract" &&
        room?.phase === "playing" &&
        !previewSnapshot &&
        !telemetryDrawerOpen
      ) {
        const serverNow = Date.now() + serverClockOffsetMs;
        const selectReadySlot = (idx: number) => {
          const slot = me?.tray.find((s) => s.slotIndex === idx);
          if (
            slot &&
            slot.ornamentId !== null &&
            (slot.refillAtMs === null || slot.refillAtMs <= serverNow)
          ) {
            setSelectedSlot(idx);
          }
        };

        if (e.key === "1") selectReadySlot(0);
        else if (e.key === "2") selectReadySlot(1);
        else if (e.key === "3") selectReadySlot(2);
        else if (
          (e.key === "t" || e.key === "T" || e.key === "4") &&
          room.topperUnlocked &&
          !room.topperClaimed &&
          !me?.topperUsed
        ) {
          setSelectedSlot(-1);
        } else if (
          (e.key === "Enter" || e.key === " " || e.code === "Space") &&
          !isFocusedNonTrayButtonOrLink(e.target) &&
          !isFocusedNonTrayButtonOrLink(document.activeElement)
        ) {
          e.preventDefault();
          handleQuickHang();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    dragging,
    telemetryDrawerOpen,
    previewSnapshot,
    selectedEndSnapshot,
    handleToggleMute,
    handleQuickHang,
    mode,
    room,
    me,
    serverClockOffsetMs,
  ]);

  const selectedOrnamentId: OrnamentId | null = useMemo(() => {
    if (selectedSlot === -1) return "topper";
    if (selectedSlot === null || !me) return null;
    const slot = me.tray.find((s) => s.slotIndex === selectedSlot);
    if (!slot?.ornamentId) return null;
    if (
      slot.refillAtMs !== null &&
      slot.refillAtMs > Date.now() + serverClockOffsetMs
    ) {
      return null;
    }
    return slot.ornamentId;
  }, [selectedSlot, me, serverClockOffsetMs]);

  const handlePlaySolo = useCallback(() => {
    soundEngine.unlock();
    setPreviewSnapshot(null);
    setSelectedSlot(0);
    connectMode({ mode: "solo", name: playerName.trim() || "You" });
  }, [connectMode, playerName]);

  const handleHostParty = useCallback(() => {
    soundEngine.unlock();
    setPreviewSnapshot(null);
    setSelectedSlot(0);
    connectMode({ mode: "host", name: playerName.trim() || "Host" });
  }, [connectMode, playerName]);

  const handleJoinCode = useCallback(
    (code: string) => {
      soundEngine.unlock();
      setPreviewSnapshot(null);
      setSelectedSlot(0);
      connectMode({
        mode: "join",
        code,
        name: playerName.trim() || "Guest",
      });
    },
    [connectMode, playerName]
  );

  const handleReturnHome = useCallback(() => {
    setTelemetryDrawerOpen(false);
    setPreviewSnapshot(null);
    setSelectedEndSnapshot(null);
    connectMode({ mode: "attract" });
  }, [connectMode]);

  const handleOpenSecondTab = useCallback(() => {
    if (!roomCode || roomCode === "ATTRACT") return;
    window.open(`/?join=${encodeURIComponent(roomCode)}`, "_blank");
  }, [roomCode]);

  const handleHookClick = useCallback(
    (hookId: string) => {
      if (mode === "attract" || room?.phase !== "playing") return;
      if (hookId === "APEX" && room.topperUnlocked && !room.topperClaimed && !me?.topperUsed) {
        placeOrnament(-1, "APEX");
        return;
      }
      if (selectedSlot === null) return;
      placeOrnament(selectedSlot, hookId);
    },
    [mode, room, selectedSlot, me, placeOrnament]
  );

  const handleDragDropHook = useCallback(
    (slotIndex: number, hookId: string) => {
      if (mode === "attract" || room?.phase !== "playing") return;
      if (
        hookId === "APEX" &&
        room.topperUnlocked &&
        !room.topperClaimed &&
        !me?.topperUsed
      ) {
        placeOrnament(-1, "APEX");
        return;
      }
      placeOrnament(slotIndex, hookId);
    },
    [mode, room, me, placeOrnament]
  );

  const handleCursorMove = useCallback(
    (normX: number, normY: number) => {
      if (mode === "attract" || room?.phase !== "playing") return;
      sendCursor(normX, normY, dragging ? dragging.slotIndex : selectedSlot);
    },
    [mode, room?.phase, sendCursor, dragging, selectedSlot]
  );

  const handleStartDrag = useCallback(
    (slotIndex: number, ornamentId: OrnamentId, clientX: number, clientY: number) => {
      setSelectedSlot(slotIndex);
      setDragging({ slotIndex, ornamentId, clientX, clientY });
    },
    []
  );

  const handleReact = useCallback(
    (reaction: ReactionId) => {
      soundEngine.unlock();
      sendReaction(reaction);
    },
    [sendReaction]
  );

  const isAttract = mode === "attract";
  const isPlaying = !isAttract && room?.phase === "playing";
  const isLobby = !isAttract && room?.phase === "lobby";
  const isEnded = !isAttract && room?.phase === "ended";

  const latestRoomRef = useRef<RoomSnapshot | null>(room);
  latestRoomRef.current = room;
  const fallbackMetaRef = useRef<{ key: string; ts: number }>({
    key: "",
    ts: 0,
  });

  const endRoomCode = isEnded && room ? room.code : "";
  const endPhase = isEnded && room ? room.phase : "";
  const endOutcome =
    isEnded && room
      ? (room.outcome ?? (room.physics.collapsed ? "timber" : "standing"))
      : "";
  const endAngleRounded =
    isEnded && room ? Math.round(room.physics.angleDeg * 10) : 0;
  const endHookCount = isEnded && room ? Object.keys(room.hooks).length : 0;
  const endWinnerId = isEnded && room ? (room.winnerId ?? "") : "";

  const fallbackEndSnapshot = useMemo<GallerySnapshot | null>(() => {
    if (!endRoomCode || endPhase !== "ended") return null;
    const snapRoom = latestRoomRef.current;
    if (!snapRoom) return null;
    const key = `${endRoomCode}:${endPhase}:${endOutcome}:${endAngleRounded}:${endHookCount}:${endWinnerId}`;
    if (fallbackMetaRef.current.key !== key) {
      fallbackMetaRef.current = { key, ts: Date.now() };
    }
    return buildFallbackSnapshot(snapRoom, fallbackMetaRef.current.ts);
  }, [
    endRoomCode,
    endPhase,
    endOutcome,
    endAngleRounded,
    endHookCount,
    endWinnerId,
  ]);

  const activeEndSnapshot = useMemo(() => {
    if (!isEnded) return null;
    return selectedEndSnapshot ?? lastMatchSnapshot ?? fallbackEndSnapshot;
  }, [isEnded, selectedEndSnapshot, lastMatchSnapshot, fallbackEndSnapshot]);

  const sortedMobilePlayers = useMemo(() => {
    if (!room) return [];
    return [...room.players].sort((a, b) => {
      if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
      if (a.isToppler !== b.isToppler) return a.isToppler ? 1 : -1;
      if (b.score !== a.score) return b.score - a.score;
      if (b.ornamentsPlaced !== a.ornamentsPlaced) {
        return b.ornamentsPlaced - a.ornamentsPlaced;
      }
      return Number(!b.isBot) - Number(!a.isBot);
    });
  }, [room]);

  return (
    <div className="paper-grain flex h-[100dvh] w-full max-w-[100vw] flex-col overflow-hidden overflow-x-clip text-[#17302A]">
      {/* Top 56px Utility Bar */}
      <TopBar
        mode={mode}
        room={room}
        roomCode={roomCode}
        status={status}
        rttMs={rttMs}
        muted={muted}
        telemetryOpen={telemetryDrawerOpen}
        onToggleMute={handleToggleMute}
        onToggleTelemetry={() => setTelemetryDrawerOpen((v) => !v)}
        onReturnHome={handleReturnHome}
        onOpenSecondTab={handleOpenSecondTab}
      />

      {/* Global Dismissible Connection Notice Banner (for Solo, Party Lobby, Playing & RoundEnd) */}
      {connectionNotice && !isAttract && (
        <div
          role="alert"
          className="relative z-40 flex w-full shrink-0 items-center justify-between gap-2 border-b border-[#C84630]/30 bg-[#F4E3DC] px-3 py-1.5 text-xs font-medium text-[#8C2B1B] sm:px-5"
        >
          <span className="min-w-0 truncate">{connectionNotice}</span>
          <button
            type="button"
            onClick={clearConnectionNotice}
            className="shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold text-[#8C2B1B] transition-colors hover:bg-[#C84630]/15"
            aria-label="Dismiss notice"
          >
            ×
          </button>
        </div>
      )}

      {/* Main Content Stage */}
      {isAttract ? (
        <main className="relative flex-1 min-h-0 min-w-0 w-full overflow-hidden">
          {/* Live Swaying Attract Tree (decorated in real time by 3 Netlify Server bots) */}
          <TreeCanvas
            room={room}
            playerId={null}
            selectedSlot={null}
            selectedOrnamentId={null}
            dragging={null}
            interactive={false}
            attractOffsetRight={true}
            lastEvent={lastEvent}
            recentEvents={recentEvents}
            onHookClick={() => {}}
            onCursorMove={() => {}}
          />

          <AttractOverlay
            playerName={playerName}
            onChangeName={handleChangeName}
            onPlaySolo={handlePlaySolo}
            onHostParty={handleHostParty}
            onJoinCode={handleJoinCode}
            gallery={gallery}
            onPreviewSnapshot={(snap) => setPreviewSnapshot(snap)}
            connectionNotice={connectionNotice}
            onDismissNotice={clearConnectionNotice}
          />

          {/* Slide-over telemetry drawer if user clicks Netlify Server Live pill on Attract screen */}
          <TelemetryDrawer
            status={status}
            rttMs={rttMs}
            tickSeq={tickSeq}
            reconnectedFrom1012={reconnectedFrom1012}
            room={room}
            telemetry={telemetry}
            gallery={gallery}
            mobileOpen={telemetryDrawerOpen}
            alwaysDrawer={true}
            onCloseMobile={() => setTelemetryDrawerOpen(false)}
            onSelectGalleryItem={(snap) => {
              setTelemetryDrawerOpen(false);
              setPreviewSnapshot(snap);
            }}
          />
        </main>
      ) : (
        /* Active 3-Zone Bento Game Arena */
        <main className="flex flex-1 min-h-0 min-w-0 w-full gap-3 overflow-hidden p-2 sm:p-3.5">
          {/* Left Rail: Leaderboard + Hazards + Table Reactions */}
          <div className="hidden h-full w-[228px] shrink-0 md:block lg:w-[238px] xl:w-[248px]">
            <LeaderboardRail
              room={room}
              playerId={playerId}
              canReact={isPlaying}
              onReact={handleReact}
            />
          </div>

          {/* Center Stage: Mobile Score Grid + Tilt-o-Meter + High-DPI Interactive Pine Canvas + Velvet Ornament Tray */}
          <section className="editorial-card relative flex min-w-0 w-full flex-1 flex-col overflow-hidden rounded-2xl">
            {/* Compact Mobile Score Grid (<768px) in normal flex flow ABOVE canvas stage */}
            {room && (
              <div className="grid shrink-0 grid-cols-4 gap-1 border-b border-[#17302A]/10 bg-[#FCF9F2]/95 px-2 py-1 md:hidden">
                {sortedMobilePlayers.map((p) => {
                  const firstName = p.name.trim().split(/\s+/)[0] || p.name;
                  return (
                    <div
                      key={p.id}
                      className={`flex min-w-0 flex-col items-center justify-center rounded-lg px-1 py-0.5 leading-tight ${
                        p.isToppler
                          ? "bg-[#C84630]/12 text-[#C84630]"
                          : p.id === playerId
                            ? "bg-[#F3E6C4] text-[#17302A] ring-1 ring-[#C89B3C]/60"
                            : "bg-[#EBE3D3]/70 text-[#475D56]"
                      }`}
                    >
                      <div className="flex w-full min-w-0 items-center justify-center gap-1">
                        <span
                          className="h-1.5 w-1.5 shrink-0 rounded-full"
                          style={{ backgroundColor: p.color }}
                        />
                        <span
                          className="min-w-0 truncate text-[10px] font-semibold"
                          title={p.name}
                        >
                          {firstName}
                        </span>
                      </div>
                      <span
                        className={`font-mono-tabular text-[11px] font-bold leading-tight ${
                          p.isToppler ? "line-through" : ""
                        }`}
                      >
                        {p.score}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Interactive Pine Tree Canvas + Anchored Antique Brass Tilt-o-Meter */}
            <div className="relative flex-1 min-h-0 min-w-0 w-full">
              {/* Antique Brass Tilt-o-Meter anchored top-center of canvas stage (zero overlap with mobile score grid) */}
              <div className="pointer-events-none absolute top-1.5 left-1/2 z-10 -translate-x-1/2 sm:top-2.5">
                <TiltMeter
                  angleDeg={room?.physics.angleDeg ?? 0}
                  dangerZone={room?.physics.dangerZone ?? false}
                />
              </div>

              <TreeCanvas
                room={room}
                playerId={playerId}
                selectedSlot={selectedSlot}
                selectedOrnamentId={selectedOrnamentId}
                dragging={dragging}
                interactive={isPlaying}
                lastEvent={lastEvent}
                recentEvents={recentEvents}
                onHookClick={handleHookClick}
                onCursorMove={handleCursorMove}
                onDragDropHook={handleDragDropHook}
              />
            </div>

            {/* Bottom 3-Slot Velvet Ornament Tray + Apex Topper */}
            <div className="shrink-0 w-full min-w-0 px-1.5 pb-1.5 pt-0.5 sm:px-3 sm:pb-3">
              <VelvetTray
                tray={
                  me?.tray ?? [
                    { slotIndex: 0, ornamentId: null, refillAtMs: null },
                    { slotIndex: 1, ornamentId: null, refillAtMs: null },
                    { slotIndex: 2, ornamentId: null, refillAtMs: null },
                  ]
                }
                selectedSlot={selectedSlot}
                topperUnlocked={room?.topperUnlocked ?? false}
                topperClaimed={room?.topperClaimed ?? false}
                topperUsed={me?.topperUsed ?? false}
                solsticeRush={room?.solsticeRush ?? false}
                disabled={!isPlaying}
                clockOffsetMs={serverClockOffsetMs}
                onSelectSlot={(idx) => setSelectedSlot(idx)}
                onStartDrag={handleStartDrag}
                onQuickHang={handleQuickHang}
              />
            </div>
          </section>

          {/* Right Rail: Netlify Server Live Telemetry + Live Forest Keepsake Strip */}
          <TelemetryDrawer
            status={status}
            rttMs={rttMs}
            tickSeq={tickSeq}
            reconnectedFrom1012={reconnectedFrom1012}
            room={room}
            telemetry={telemetry}
            gallery={gallery}
            mobileOpen={telemetryDrawerOpen}
            onCloseMobile={() => setTelemetryDrawerOpen(false)}
            onSelectGalleryItem={(snap) => {
              setTelemetryDrawerOpen(false);
              setPreviewSnapshot(snap);
            }}
          />
        </main>
      )}

      {/* Party Lobby Modal */}
      {isLobby && room && (
        <PartyLobbyModal
          room={room}
          isHost={isHost}
          playerId={playerId}
          onStartMatch={startMatch}
          onOpenSecondTab={handleOpenSecondTab}
          onLeave={handleReturnHome}
        />
      )}

      {/* End of Round Celebration & Polaroid Modal */}
      {isEnded && room && activeEndSnapshot && (
        <RoundEndModal
          room={room}
          playerId={playerId}
          snapshot={activeEndSnapshot}
          gallery={gallery}
          isCurrentMatch={
            !selectedEndSnapshot ||
            (lastMatchSnapshot !== null &&
              selectedEndSnapshot.id === lastMatchSnapshot.id)
          }
          onPlayAgain={playAgain}
          onHostParty={handleHostParty}
          onReturnHome={handleReturnHome}
          onSelectGalleryItem={(snap) => setSelectedEndSnapshot(snap)}
          onBackToMatchResult={() => setSelectedEndSnapshot(null)}
        />
      )}

      {/* Standalone Gallery Keepsake Preview Modal */}
      {previewSnapshot && !isEnded && (
        <RoundEndModal
          room={null}
          playerId={null}
          snapshot={previewSnapshot}
          gallery={gallery}
          previewOnly={true}
          onPlayAgain={handlePlaySolo}
          onHostParty={handleHostParty}
          onSelectGalleryItem={(snap) => setPreviewSnapshot(snap)}
          onClosePreview={() => setPreviewSnapshot(null)}
        />
      )}
    </div>
  );
}
