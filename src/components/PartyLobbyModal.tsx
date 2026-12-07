import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Copy, ExternalLink, Play, Users } from "lucide-react";
import type { RoomSnapshot } from "../../shared/types.ts";
import { generateQrMatrix } from "../utils/qr.ts";
import { MittenAvatar } from "./OrnamentIcon.tsx";

interface PartyLobbyModalProps {
  room: RoomSnapshot;
  isHost: boolean;
  playerId: string | null;
  onStartMatch: () => void;
  onOpenSecondTab: () => void;
  onLeave: () => void;
}

export function PartyLobbyModal({
  room,
  isHost,
  playerId,
  onStartMatch,
  onOpenSecondTab,
  onLeave,
}: PartyLobbyModalProps) {
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<number | null>(null);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        onLeave();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, [onLeave]);

  const inviteUrl = useMemo(() => {
    if (typeof window === "undefined") return `/?join=${room.code}`;
    return `${window.location.origin}/?join=${encodeURIComponent(room.code)}`;
  }, [room.code]);

  const qrMatrix = useMemo(() => generateQrMatrix(inviteUrl), [inviteUrl]);

  const handleCopy = () => {
    void navigator.clipboard?.writeText(inviteUrl).catch(() => {});
    setCopied(true);
    if (copyTimerRef.current !== null) {
      window.clearTimeout(copyTimerRef.current);
    }
    copyTimerRef.current = window.setTimeout(() => {
      setCopied(false);
      copyTimerRef.current = null;
    }, 1800);
  };

  const humanCount = room.players.filter((p) => !p.isBot).length;
  const openSeats = Math.max(0, 4 - room.players.length);
  const hostConnected = room.players.some((p) => !p.isBot && p.isHost && p.connected);
  const canStart = isHost || !hostConnected;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="party-lobby-title"
      className="fixed inset-x-0 top-14 bottom-0 z-30 flex items-center justify-center bg-[#17302A]/30 p-3 backdrop-blur-[2px] sm:p-4"
    >
      <div className="editorial-card-raised max-h-[94dvh] w-full max-w-[660px] overflow-y-auto thin-scroll rounded-2xl p-4 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[#17302A]/12 pb-4">
          <div>
            <span className="rounded-full border border-[#C89B3C]/50 bg-[#F3E6C4] px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-[#17302A]">
              Party Lobby · Netlify Server Live
            </span>
            <h2
              id="party-lobby-title"
              className="font-display mt-2 text-2xl font-bold text-[#17302A] sm:text-3xl"
            >
              Invite Friends to the Pine
            </h2>
            <p className="mt-1 text-xs text-[#475D56] sm:text-sm">
              Scan the QR code, copy the link, or open a 2nd tab to play together
              right away.
            </p>
          </div>

          <div className="rounded-xl border border-[#C89B3C] bg-[#F3E6C4]/55 px-4 py-2 text-center">
            <div className="text-[10px] font-semibold uppercase tracking-wider text-[#475D56]">
              Room Code
            </div>
            <div className="font-mono-tabular text-2xl font-bold tracking-[0.18em] text-[#17302A]">
              {room.code}
            </div>
          </div>
        </div>

        {/* Middle 2-column: QR + Actions | Connected Players */}
        <div className="mt-5 grid grid-cols-1 gap-5 sm:grid-cols-2">
          {/* Left: Inline SVG QR + Share Actions */}
          <div className="flex flex-col items-center justify-between rounded-xl border border-[#17302A]/12 bg-[#F6F1E7] p-4">
            <div className="rounded-xl border border-[#17302A]/16 bg-[#FCF9F2] p-3">
              <svg
                viewBox={`-2 -2 ${qrMatrix.length + 4} ${qrMatrix.length + 4}`}
                className="h-36 w-36"
                role="img"
                aria-label={`QR code to join room ${room.code}`}
              >
                <rect
                  x="-2"
                  y="-2"
                  width={qrMatrix.length + 4}
                  height={qrMatrix.length + 4}
                  fill="#FCF9F2"
                />
                {qrMatrix.map((row, r) =>
                  row.map((dark, c) =>
                    dark ? (
                      <rect
                        key={`${r}-${c}`}
                        x={c}
                        y={r}
                        width={1}
                        height={1}
                        fill="#17302A"
                      />
                    ) : null
                  )
                )}
              </svg>
            </div>

            <div className="mt-3 flex w-full flex-col gap-2">
              <button
                type="button"
                onClick={handleCopy}
                className="editorial-pill inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#FCF9F2] px-3 py-2 text-xs font-semibold text-[#17302A] hover:bg-[#EBE3D3]"
              >
                {copied ? (
                  <>
                    <Check className="h-3.5 w-3.5 text-[#2E7D5B]" />
                    <span>Invite Link Copied!</span>
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" />
                    <span>Copy Invite Link</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenSecondTab}
                className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#C89B3C] px-3 py-2 text-xs font-semibold text-[#17302A] shadow-[0_2px_0_rgba(23,48,42,0.16)] hover:bg-[#B88C2F]"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                <span>Open 2nd Player Tab</span>
              </button>
            </div>
          </div>

          {/* Right: Live Connected Players */}
          <div className="flex flex-col justify-between">
            <div>
              <div className="mb-2.5 flex items-center justify-between">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#17302A]">
                  <Users className="h-3.5 w-3.5 text-[#2E7D5B]" />
                  Connected Decorators
                </span>
                <span className="font-mono-tabular text-xs font-semibold text-[#475D56]">
                  {humanCount}/4 Humans
                </span>
              </div>

              <div className="flex flex-col gap-2">
                {room.players.map((p) => {
                  const isSelf = p.id === playerId;
                  const showYouPill =
                    isSelf && p.name.trim().toLowerCase() !== "you";
                  return (
                    <div
                      key={p.id}
                      className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 ${
                        isSelf
                          ? "border-[#C89B3C] bg-[#F3E6C4]/45"
                          : "border-[#17302A]/12 bg-[#F6F1E7]/70"
                      }`}
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-2.5">
                        <MittenAvatar
                          color={p.color}
                          pattern={p.mittenPattern}
                          size={28}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-center gap-1.5">
                            <span
                              className="truncate text-xs font-semibold text-[#17302A]"
                              title={p.name}
                            >
                              {p.name}
                            </span>
                            {showYouPill && (
                              <span className="shrink-0 rounded bg-[#17302A] px-1 py-0.5 text-[9px] font-semibold leading-none uppercase text-[#F6F1E7]">
                                You
                              </span>
                            )}
                          </div>
                          <div className="text-[10px] text-[#475D56]">
                            {p.isHost ? "Room Host" : "Joined via WS"}
                          </div>
                        </div>
                      </div>
                      <span
                        className={`h-2 w-2 shrink-0 rounded-full ${
                          p.connected ? "bg-[#2E7D5B]" : "bg-[#7A8A83]/50"
                        }`}
                        title={p.connected ? "Connected" : "Disconnected"}
                        aria-label={p.connected ? "Connected" : "Disconnected"}
                      />
                    </div>
                  );
                })}

                {Array.from({ length: openSeats }).map((_, idx) => (
                  <div
                    key={`seat-${idx}`}
                    className="flex items-center justify-between rounded-xl border border-dashed border-[#17302A]/18 bg-[#F6F1E7]/35 px-3 py-2 text-xs text-[#7A8A83]"
                  >
                    <span>Open Seat (Auto-fills with Bot)</span>
                    <span className="font-mono-tabular text-[10px]">BOT</span>
                  </div>
                ))}
              </div>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              {canStart ? (
                <button
                  type="button"
                  onClick={onStartMatch}
                  className="inline-flex w-full items-center justify-center gap-2 rounded-full bg-[#17302A] px-5 py-3 text-sm font-semibold text-[#F6F1E7] shadow-[0_3px_0_rgba(23,48,42,0.28)] transition-all hover:bg-[#23473D] active:translate-y-[1px]"
                >
                  <Play className="h-4 w-4 fill-current" />
                  <span>Start Match Now (Fill with Bots)</span>
                </button>
              ) : (
                <div className="rounded-xl border border-[#C89B3C]/45 bg-[#F3E6C4]/45 px-3 py-2.5 text-center text-xs font-medium text-[#17302A]">
                  Waiting for Host to start the 60s match…
                </div>
              )}

              <button
                type="button"
                onClick={onLeave}
                className="inline-flex min-h-[36px] w-full items-center justify-center rounded-full px-2.5 py-1.5 text-center text-xs font-medium text-[#475D56] underline-offset-2 transition-colors hover:bg-[#EBE3D3]/70 hover:text-[#17302A] hover:underline"
              >
                Back to Lobby
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
