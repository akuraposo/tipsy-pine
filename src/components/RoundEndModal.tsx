import { useEffect, useMemo, useState } from "react";
import {
  Crown,
  Download,
  Home,
  RotateCcw,
  Users,
  Sparkles,
  X,
  Image as ImageIcon,
} from "lucide-react";
import type { GallerySnapshot, RoomSnapshot } from "../../shared/types.ts";
import {
  renderPolaroidDataUrlAsync,
  triggerPolaroidDownload,
} from "../utils/polaroid.ts";
import { MiniTreeThumb, MittenAvatar } from "./OrnamentIcon.tsx";

interface RoundEndModalProps {
  /** Active match room (null when previewing an older gallery Polaroid from Attract screen) */
  room: RoomSnapshot | null;
  playerId: string | null;
  snapshot: GallerySnapshot;
  gallery: GallerySnapshot[];
  previewOnly?: boolean;
  isCurrentMatch?: boolean;
  onPlayAgain: () => void;
  onHostParty: () => void;
  onReturnHome?: () => void;
  onSelectGalleryItem: (item: GallerySnapshot) => void;
  onClosePreview?: () => void;
  onBackToMatchResult?: () => void;
}

export function RoundEndModal({
  room,
  playerId,
  snapshot,
  gallery,
  previewOnly = false,
  isCurrentMatch = true,
  onPlayAgain,
  onHostParty,
  onReturnHome,
  onSelectGalleryItem,
  onClosePreview,
  onBackToMatchResult,
}: RoundEndModalProps) {
  const [polaroidUrl, setPolaroidUrl] = useState<string>("");

  useEffect(() => {
    let active = true;
    void renderPolaroidDataUrlAsync(snapshot).then((url) => {
      if (active) setPolaroidUrl(url);
    });
    return () => {
      active = false;
    };
  }, [snapshot]);

  const isTimber = snapshot.outcome === "timber";
  const normalizedFinalAngle =
    Math.abs(snapshot.finalAngleDeg) < 0.05 ? 0 : snapshot.finalAngleDeg;

  const sortedPlayers = useMemo(() => {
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
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="round-end-title"
      onClick={previewOnly && onClosePreview ? onClosePreview : undefined}
      className="fixed inset-x-0 top-[56px] bottom-0 z-30 flex items-center justify-center bg-[#17302A]/35 p-3 backdrop-blur-[2px] sm:p-5"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex max-h-full w-full max-w-[940px] flex-col gap-3 overflow-y-auto thin-scroll"
      >
        {/* Main 2-Column Editorial Celebration Card */}
        <div className="editorial-card-raised relative grid shrink-0 grid-cols-1 overflow-hidden rounded-2xl md:grid-cols-[340px_1fr]">
          {previewOnly && onClosePreview && (
            <button
              type="button"
              onClick={onClosePreview}
              title="Close (Esc)"
              className="editorial-pill absolute top-3 right-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-[#FCF9F2] text-[#17302A] hover:bg-[#EBE3D3]"
              aria-label="Close keepsake preview"
            >
              <X className="h-4 w-4" />
            </button>
          )}

          {/* Left Column: Tilted Crisp Polaroid Keepsake */}
          <div className="relative flex flex-col items-center justify-center border-b border-[#17302A]/12 bg-[#EFE7D8] p-5 md:border-r md:border-b-0">
            <span className="editorial-pill mb-3 inline-flex items-center gap-1.5 rounded-full bg-[#FCF9F2] px-3 py-1 text-[11px] font-semibold text-[#17302A]">
              <Sparkles className="h-3.5 w-3.5 text-[#C89B3C]" />
              <span>
                Room {snapshot.roomCode}{" "}
                {snapshot.isSeed ? "· Studio Archive" : "Keepsake"}
              </span>
            </span>

            <div className="relative -rotate-2 transition-transform duration-300 hover:rotate-0">
              {polaroidUrl ? (
                <img
                  src={polaroidUrl}
                  alt={`Tipsy Pine Keepsake for Room ${snapshot.roomCode}`}
                  className="w-[240px] rounded-[4px] border border-[#17302A]/18 shadow-[0_10px_24px_rgba(23,48,42,0.18)] sm:w-[262px]"
                />
              ) : (
                <div className="flex h-[310px] w-[250px] items-center justify-center rounded bg-[#FCF9F2] text-xs text-[#7A8A83]">
                  Rendering keepsake…
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={!polaroidUrl}
              onClick={() =>
                triggerPolaroidDownload(polaroidUrl, snapshot.roomCode)
              }
              className="editorial-pill mt-4 inline-flex items-center gap-2 rounded-full bg-[#FCF9F2] px-4 py-2 text-xs font-semibold text-[#17302A] transition-colors hover:bg-[#F3E6C4] disabled:opacity-50"
            >
              <Download className="h-3.5 w-3.5" />
              <span>Download Polaroid PNG</span>
            </button>
          </div>

          {/* Right Column: Verdict + Podium + Actions */}
          <div className="flex min-w-0 flex-col justify-between p-4 sm:p-6">
            <div>
              <div
                className={`flex flex-wrap items-center justify-between gap-2 ${
                  previewOnly && onClosePreview ? "pr-10" : ""
                }`}
              >
                <div className="flex items-center gap-2">
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                      isTimber
                        ? "bg-[#C84630]/14 text-[#C84630]"
                        : "bg-[#F3E6C4] text-[#17302A]"
                    }`}
                  >
                    {isTimber ? "Tree Collapsed" : "Solstice Match Complete"}
                  </span>
                  <span className="font-mono-tabular text-xs text-[#7A8A83]">
                    Final Tilt {normalizedFinalAngle >= 0 ? "+" : ""}
                    {normalizedFinalAngle.toFixed(1)}°
                  </span>
                </div>

                {!isTimber && (
                  <span className="rounded-full border border-[#C89B3C]/50 bg-[#F3E6C4]/70 px-2.5 py-0.5 font-mono-tabular text-[11px] font-semibold text-[#17302A]">
                    +120★ Survival Bonus
                  </span>
                )}
              </div>

              <h2
                id="round-end-title"
                className={`font-display mt-2.5 text-3xl font-bold tracking-tight sm:text-4xl ${
                  isTimber ? "text-[#C84630]" : "text-[#17302A]"
                }`}
              >
                {isTimber ? "TIMBER!" : "STILL STANDING!"}
              </h2>

              <p className="mt-1 text-sm text-[#475D56]">{snapshot.caption}</p>

              {/* 4-Player Ranked Podium (shown for current match; gallery summary when inspecting another Polaroid) */}
              {!previewOnly && isCurrentMatch && sortedPlayers.length > 0 ? (
                <div className="mt-4 overflow-hidden rounded-xl border border-[#17302A]/14 bg-[#FCF9F2]">
                  {sortedPlayers.map((p, idx) => {
                    const isSelf = p.id === playerId;
                    const isFirst = idx === 0 && !p.isToppler;
                    return (
                      <div
                        key={p.id}
                        className={`flex items-center justify-between gap-3 border-b border-[#17302A]/10 px-3.5 py-2.5 last:border-b-0 ${
                          isFirst
                            ? "bg-[#F3E6C4]/65"
                            : p.isToppler
                              ? "bg-[#C84630]/10"
                              : "bg-[#FCF9F2]"
                        }`}
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-2.5">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full font-mono-tabular text-xs font-bold">
                            {isFirst ? (
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#C89B3C] text-[#17302A]">
                                <Crown className="h-3.5 w-3.5" />
                              </span>
                            ) : p.isToppler ? (
                              <span
                                className="flex h-6 w-6 items-center justify-center rounded-full border border-[#C84630] bg-[#FCF9F2] text-[10px] font-bold text-[#C84630]"
                                title="Paper Crown of Shame"
                              >
                                !
                              </span>
                            ) : (
                              <span className="text-[#7A8A83]">{idx + 1}</span>
                            )}
                          </span>

                          <MittenAvatar
                            color={p.color}
                            pattern={p.mittenPattern}
                            size={26}
                          />

                          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5">
                            <span
                              className="max-w-full truncate text-sm font-semibold text-[#17302A]"
                              title={p.name}
                            >
                              {p.name}
                            </span>
                            {isSelf && p.name.trim().toLowerCase() !== "you" && (
                              <span className="shrink-0 rounded bg-[#17302A] px-1.5 py-0.5 text-[9px] font-semibold leading-none uppercase text-[#F6F1E7]">
                                You
                              </span>
                            )}
                            {p.isToppler && (
                              <span className="shrink-0 whitespace-nowrap rounded-full bg-[#C84630] px-2 py-0.5 text-[10px] font-semibold text-[#F6F1E7]">
                                Paper Crown of Shame
                              </span>
                            )}
                            {!isTimber && p.pickleCount > 0 && (
                              <span className="shrink-0 whitespace-nowrap rounded-full border border-[#2E7D5B]/30 bg-[#FCF9F2] px-2 py-0.5 font-mono-tabular text-[10px] font-semibold text-[#2E7D5B]">
                                Heirloom Pickle +{p.pickleCount * 80}
                              </span>
                            )}
                          </div>
                        </div>

                        <div className="shrink-0 font-mono-tabular text-sm font-bold text-[#17302A]">
                          {p.score.toLocaleString()} pts
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-4 rounded-xl border border-[#17302A]/12 bg-[#F6F1E7] p-4 text-sm text-[#475D56]">
                  <div className="flex items-center justify-between gap-2">
                    <span
                      className="min-w-0 truncate font-semibold text-[#17302A]"
                      title={snapshot.winnerName}
                    >
                      Champion: {snapshot.winnerName}
                    </span>
                    <span className="shrink-0 font-mono-tabular font-bold text-[#17302A]">
                      {snapshot.winnerScore.toLocaleString()} pts
                    </span>
                  </div>
                  <div className="mt-1 break-words text-xs text-[#7A8A83]">
                    {snapshot.hooks.length} ornaments hung
                    {snapshot.topplerName
                      ? ` · Toppled by ${snapshot.topplerName}`
                      : " · Survived to 0:00"}
                  </div>
                </div>
              )}
            </div>

            {/* Action Buttons */}
            <div className="mt-5 flex flex-wrap items-center gap-2.5">
              {!previewOnly ? (
                <>
                  <button
                    type="button"
                    onClick={onPlayAgain}
                    className="inline-flex items-center gap-2 rounded-full bg-[#17302A] px-5 py-2.5 text-sm font-semibold text-[#F6F1E7] shadow-[0_3px_0_rgba(23,48,42,0.26)] transition-all hover:bg-[#23473D] active:translate-y-[1px]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>Play Again</span>
                  </button>

                  <button
                    type="button"
                    onClick={onHostParty}
                    className="editorial-pill inline-flex items-center gap-2 rounded-full bg-[#FCF9F2] px-4 py-2.5 text-sm font-semibold text-[#17302A] hover:bg-[#EBE3D3]"
                  >
                    <Users className="h-4 w-4" />
                    <span>Host Party Room</span>
                  </button>

                  {onReturnHome && (
                    <button
                      type="button"
                      onClick={onReturnHome}
                      className="editorial-pill inline-flex items-center gap-2 rounded-full bg-[#FCF9F2] px-4 py-2.5 text-sm font-semibold text-[#475D56] hover:bg-[#EBE3D3] hover:text-[#17302A]"
                    >
                      <Home className="h-4 w-4" />
                      <span>Back to Lobby</span>
                    </button>
                  )}

                  {!isCurrentMatch && onBackToMatchResult && (
                    <button
                      type="button"
                      onClick={onBackToMatchResult}
                      className="editorial-pill inline-flex items-center gap-2 rounded-full bg-[#F3E6C4]/80 px-4 py-2.5 text-sm font-semibold text-[#17302A] hover:bg-[#F3E6C4]"
                    >
                      <span>Back to Match Podium</span>
                    </button>
                  )}
                </>
              ) : (
                <button
                  type="button"
                  onClick={onClosePreview}
                  className="inline-flex items-center gap-2 rounded-full bg-[#17302A] px-5 py-2.5 text-sm font-semibold text-[#F6F1E7] hover:bg-[#23473D]"
                >
                  <span>Back to Live Tree</span>
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Bottom Horizontal Live Forest Gallery Strip */}
        {gallery.length > 0 && (
          <div className="editorial-card flex shrink-0 flex-col items-start justify-between gap-3 rounded-2xl p-3.5 sm:flex-row sm:items-center">
            <div className="flex items-center gap-2.5 shrink-0">
              <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#17302A]/14 bg-[#F6F1E7] text-[#17302A]">
                <ImageIcon className="h-4 w-4" />
              </span>
              <div>
                <div className="font-display text-sm font-bold text-[#17302A]">
                  Live Forest Gallery
                </div>
                <div className="font-mono-tabular text-[11px] text-[#7A8A83]">
                  Synced via Netlify Server · Click any Polaroid
                </div>
              </div>
            </div>

            <div className="flex w-full gap-2 overflow-x-auto pb-1 thin-scroll sm:w-auto sm:pb-0">
              {gallery.slice(0, 6).map((item) => {
                const active = item.id === snapshot.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`Inspect keepsake for room ${item.roomCode}`}
                    onClick={() => onSelectGalleryItem(item)}
                    className={`flex shrink-0 items-center gap-2 rounded-xl border px-2.5 py-1.5 text-left transition-colors ${
                      active
                        ? "border-[#C89B3C] bg-[#F3E6C4]/65"
                        : "border-[#17302A]/12 bg-[#F6F1E7]/70 hover:border-[#C89B3C]"
                    }`}
                  >
                    <MiniTreeThumb snapshot={item} className="h-9 w-9 rounded" />
                    <div>
                      <div className="font-mono-tabular text-[11px] font-semibold text-[#17302A]">
                        Room {item.roomCode}
                      </div>
                      <div className="font-mono-tabular text-[10px] text-[#2E7D5B]">
                        +{item.winnerScore.toLocaleString()} pts
                        {item.isSeed && (
                          <span className="text-[#7A8A83]"> · Archive</span>
                        )}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
