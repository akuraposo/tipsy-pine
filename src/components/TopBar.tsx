import {
  Check,
  Copy,
  ExternalLink,
  Home,
  Volume2,
  VolumeX,
  Activity,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { RoomMode, RoomSnapshot } from "../../shared/types.ts";
import type { ConnectionStatus } from "../hooks/useTipsySocket.ts";
import { PineBrandMark } from "./OrnamentIcon.tsx";

interface TopBarProps {
  mode: RoomMode;
  room: RoomSnapshot | null;
  roomCode: string | null;
  status: ConnectionStatus;
  rttMs: number | null;
  muted: boolean;
  telemetryOpen?: boolean;
  onToggleMute: () => void;
  onToggleTelemetry: () => void;
  onReturnHome: () => void;
  onOpenSecondTab: () => void;
}

function formatTimer(sec: number): string {
  const clamped = Math.max(0, Math.ceil(sec));
  const m = Math.floor(clamped / 60);
  const s = clamped % 60;
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function TopBar({
  mode,
  room,
  roomCode,
  status,
  rttMs,
  muted,
  telemetryOpen = false,
  onToggleMute,
  onToggleTelemetry,
  onReturnHome,
  onOpenSecondTab,
}: TopBarProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const isAttract = mode === "attract";
  const activeHazard = room?.activeHazards[0] ?? null;

  let phaseLabel = "DECORATING";
  let compactPhaseLabel: string | null = null;
  let phaseTone = "bg-[#FCF9F2] text-[#17302A]";
  let dotColor = "bg-[#C89B3C]";

  if (room?.phase === "lobby") {
    phaseLabel = "PARTY LOBBY";
  } else if (room?.phase === "ended") {
    phaseLabel = room.outcome === "timber" ? "TIMBER!" : "STILL STANDING!";
    compactPhaseLabel = room.outcome === "timber" ? "TIMBER!" : "SAFE!";
    phaseTone =
      room.outcome === "timber"
        ? "bg-[#C84630] text-[#F6F1E7]"
        : "bg-[#17302A] text-[#F6F1E7]";
    dotColor = "bg-[#F3E6C4]";
  } else if (room?.solsticeRush) {
    phaseLabel = "SOLSTICE RUSH 2×";
    compactPhaseLabel = "2×";
    phaseTone = "bg-[#F3E6C4] text-[#17302A] border-[#C89B3C]";
    dotColor = "bg-[#C84630]";
  } else if (activeHazard?.kind === "barnaby_cat") {
    phaseLabel = "BARNABY!";
    compactPhaseLabel = "CAT!";
    phaseTone = "bg-[#C84630]/12 text-[#C84630] border-[#C84630]/40";
    dotColor = "bg-[#C84630]";
  } else if (activeHazard?.kind === "porch_draft") {
    phaseLabel = "PORCH DRAFT";
    compactPhaseLabel = "GUST";
    phaseTone = "bg-[#F3E6C4]/75 text-[#17302A]";
    dotColor = "bg-[#C89B3C]";
  }

  const handleCopyInvite = () => {
    if (!roomCode || roomCode === "ATTRACT") return;
    const url = `${window.location.origin}/?join=${encodeURIComponent(roomCode)}`;
    void navigator.clipboard?.writeText(url).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1600);
  };

  const wsDotClass =
    status === "connected"
      ? "bg-[#2E7D5B] animate-live-dot"
      : status === "reconnecting" || status === "connecting"
        ? "bg-[#C89B3C]"
        : "bg-[#C84630]";

  const canOpenSecondTab = Boolean(roomCode && roomCode !== "ATTRACT");

  return (
    <header className="relative z-40 flex h-14 w-full max-w-full shrink-0 items-center justify-between gap-1.5 overflow-hidden border-b border-[#17302A]/14 bg-[#F6F1E7]/95 px-2.5 sm:gap-2 sm:px-4 xl:px-5">
      {/* Left: Brand Mark */}
      <div className="flex shrink-0 items-center gap-2 sm:gap-2.5">
        <button
          type="button"
          onClick={onReturnHome}
          className="group flex min-h-[36px] shrink-0 items-center gap-1.5 rounded-full pr-0.5 text-left whitespace-nowrap transition-opacity hover:opacity-85 sm:gap-2 sm:pr-1"
          title="Return to Tipsy Pine lobby"
        >
          <PineBrandMark className="h-6 w-6 shrink-0 sm:h-7 sm:w-7" />
          <span className="font-display text-sm font-bold tracking-tight whitespace-nowrap text-[#17302A] sm:text-lg xl:text-xl">
            TIPSY PINE
          </span>
        </button>
        {isAttract ? (
          <span className="hidden border-l border-[#17302A]/20 pl-2.5 text-[11px] font-semibold uppercase tracking-[0.14em] whitespace-nowrap text-[#7A8A83] md:inline">
            Juleklip Edition
          </span>
        ) : (
          <button
            type="button"
            onClick={onReturnHome}
            className="hidden min-h-[36px] items-center gap-1 rounded-full border border-[#17302A]/14 bg-[#FCF9F2] px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#475D56] transition-colors hover:bg-[#EBE3D3] xl:inline-flex"
            title="Back to main screen"
          >
            <Home className="h-3.5 w-3.5 shrink-0" />
            <span>Lobby</span>
          </button>
        )}
      </div>

      {/* Center: Match Timer + Phase Pill (shown during solo/party) */}
      {!isAttract && room && (
        <div
          className={`editorial-pill flex shrink-0 items-center gap-1 rounded-full px-2 py-1 text-xs font-semibold whitespace-nowrap transition-colors sm:gap-1.5 sm:px-3 sm:py-1.5 xl:gap-2 xl:px-3.5 ${phaseTone}`}
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
          <span className="font-mono-tabular text-xs font-semibold sm:text-sm">
            {formatTimer(room.timeRemainingSec)}
          </span>
          {compactPhaseLabel && (
            <span className="text-[10px] font-bold tracking-wide uppercase sm:hidden">
              {compactPhaseLabel}
            </span>
          )}
          <span className="hidden opacity-40 sm:inline">·</span>
          <span className="hidden tracking-wide uppercase sm:inline">
            {phaseLabel}
          </span>
        </div>
      )}

      {/* Right: Room Code + Open 2nd Player Tab + Audio Mute + Netlify Server Live Pill */}
      <div className="flex shrink-0 items-center gap-1.5 xl:gap-2">
        {canOpenSecondTab && roomCode && (
          <>
            <button
              type="button"
              onClick={handleCopyInvite}
              aria-label={
                copied
                  ? `Invite link copied for room ${roomCode}`
                  : `Copy party invite link for room ${roomCode}`
              }
              className="editorial-pill hidden items-center gap-1.5 rounded-full bg-[#EBE3D3] px-2.5 py-1.5 text-xs font-medium whitespace-nowrap text-[#17302A] transition-colors hover:bg-[#E2D6C0] md:inline-flex xl:px-3"
              title="Copy party invite link"
            >
              <span className="text-[#475D56]">Room</span>
              <span className="font-mono-tabular font-semibold tracking-wider">
                {roomCode}
              </span>
              {copied ? (
                <Check className="h-3.5 w-3.5 shrink-0 text-[#2E7D5B]" />
              ) : (
                <Copy className="h-3.5 w-3.5 shrink-0 text-[#475D56]" />
              )}
            </button>

            <button
              type="button"
              onClick={onOpenSecondTab}
              className="hidden items-center gap-1.5 rounded-full bg-[#17302A] px-2.5 py-1.5 text-xs font-semibold whitespace-nowrap text-[#F6F1E7] shadow-[0_2px_0_rgba(23,48,42,0.22)] transition-transform hover:bg-[#23473D] active:translate-y-[1px] sm:inline-flex xl:px-3"
              title="Open a 2nd live WebSocket player tab in this exact room"
            >
              <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden xl:inline">Open 2nd Tab</span>
              <span className="xl:hidden">2nd Tab</span>
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onToggleMute}
          aria-pressed={muted}
          className="editorial-pill flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FCF9F2] text-[#17302A] transition-colors hover:bg-[#EBE3D3]"
          aria-label={muted ? "Unmute sound effects" : "Mute sound effects"}
          title={muted ? "Unmute sound (M)" : "Mute sound (M)"}
        >
          {muted ? (
            <VolumeX className="h-4 w-4 text-[#7A8A83]" />
          ) : (
            <Volume2 className="h-4 w-4 text-[#17302A]" />
          )}
        </button>

        {/* Clickable Netlify Server Live Pill */}
        <button
          type="button"
          onClick={onToggleTelemetry}
          aria-expanded={telemetryOpen}
          className="editorial-pill inline-flex shrink-0 items-center gap-1.5 rounded-full bg-[#FCF9F2] px-2 py-1.5 text-xs font-medium whitespace-nowrap text-[#17302A] transition-colors hover:bg-[#EBE3D3] sm:px-2.5 xl:gap-2 xl:px-3"
          title="Inspect Netlify Server Live Telemetry"
          aria-label="Inspect Netlify Server Live Telemetry"
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${wsDotClass}`} />
          <span className="hidden font-semibold xl:inline">
            Netlify Server Live
          </span>
          <span className="hidden font-semibold md:inline xl:hidden">
            Server Live
          </span>
          <span className="font-semibold md:hidden">WS</span>
          <span className="hidden font-mono-tabular text-[#475D56] sm:inline">
            {status === "connected"
              ? `${rttMs !== null ? `${rttMs}ms` : "--ms"} · 30Hz`
              : status === "reconnecting"
                ? "Reconnecting…"
                : status === "offline"
                  ? "Offline"
                  : "Connecting…"}
          </span>
          <Activity className="h-3.5 w-3.5 shrink-0 text-[#2E7D5B] xl:hidden" />
        </button>
      </div>
    </header>
  );
}
