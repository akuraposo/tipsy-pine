import { useState } from "react";
import { ArrowRight, Play, Users } from "lucide-react";
import type { GallerySnapshot } from "../../shared/types.ts";
import { MiniTreeThumb } from "./OrnamentIcon.tsx";

interface AttractOverlayProps {
  playerName: string;
  onChangeName: (name: string) => void;
  onPlaySolo: () => void;
  onHostParty: () => void;
  onJoinCode: (code: string) => void;
  gallery: GallerySnapshot[];
  onPreviewSnapshot: (snap: GallerySnapshot) => void;
  connectionNotice?: string | null;
  onDismissNotice?: () => void;
}

function timeAgoLabel(ts: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return "just now";
  const mins = Math.floor(diffSec / 60);
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  return `${days}d ago`;
}

export function AttractOverlay({
  playerName,
  onChangeName,
  onPlaySolo,
  onHostParty,
  onJoinCode,
  gallery,
  onPreviewSnapshot,
  connectionNotice,
  onDismissNotice,
}: AttractOverlayProps) {
  const [joinInput, setJoinInput] = useState("");

  const handleJoinSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinInput.trim().toUpperCase();
    if (cleaned.length >= 4) {
      onJoinCode(cleaned);
    }
  };

  return (
    <div className="pointer-events-none absolute inset-0 z-20 flex flex-col justify-between gap-3 overflow-y-auto thin-scroll p-3 sm:gap-4 sm:p-6 lg:p-8">
      {/* Main Hero Card positioned left-center so the live swaying Attract Tree shines on the right */}
      <div className="my-auto flex w-full max-w-6xl mx-auto shrink-0 items-center">
        <div className="editorial-card-raised pointer-events-auto w-full max-w-[440px] rounded-2xl bg-[#FCF9F2]/94 p-4 backdrop-blur-[2px] sm:p-7">
          <div className="flex flex-wrap items-center gap-2">
            <span className="rounded-full border border-[#C89B3C]/50 bg-[#F3E6C4] px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider text-[#17302A]">
              Real-Time Physics
            </span>
            <span className="font-mono-tabular text-[11px] font-medium uppercase tracking-wider text-[#7A8A83]">
              30Hz WebSockets · Up to 4 Players
            </span>
          </div>

          <h1 className="font-display mt-3 text-4xl font-bold tracking-tight text-[#17302A] sm:text-[42px] sm:leading-[1.05]">
            TIPSY PINE
          </h1>

          <p className="mt-2.5 text-sm leading-relaxed text-[#475D56] sm:text-[15px]">
            Hang ornaments together on one shared swaying spruce. Chase{" "}
            <span className="font-semibold text-[#17302A]">3× crown boughs</span>,
            survive Barnaby the Cat, and don&apos;t be the one who yells{" "}
            <span className="font-semibold text-[#C84630]">TIMBER!</span>
          </p>

          {/* Optional quick display name */}
          <div className="mt-4 flex items-center gap-2">
            <label
              htmlFor="player-name-input"
              className="text-xs font-semibold text-[#475D56]"
            >
              Your Name
            </label>
            <input
              id="player-name-input"
              type="text"
              maxLength={16}
              autoComplete="nickname"
              value={playerName}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder="You"
              className="w-40 rounded-lg border border-[#17302A]/16 bg-[#F6F1E7] px-2.5 py-1 text-xs font-semibold text-[#17302A] outline-none transition-colors focus:border-[#C89B3C] focus:ring-2 focus:ring-[#C89B3C]/35"
            />
          </div>

          {/* Primary & Secondary CTAs */}
          <div className="mt-4 flex flex-col gap-2.5 sm:mt-5 sm:flex-row">
            <button
              type="button"
              onClick={onPlaySolo}
              className="inline-flex flex-1 items-center justify-center gap-2 rounded-full bg-[#17302A] px-5 py-3 text-sm font-semibold text-[#F6F1E7] shadow-[0_3px_0_rgba(23,48,42,0.28)] transition-all hover:bg-[#23473D] active:translate-y-[1px]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>Play Solo vs 3 Bots</span>
            </button>

            <button
              type="button"
              onClick={onHostParty}
              className="editorial-pill inline-flex items-center justify-center gap-2 rounded-full bg-[#FCF9F2] px-4 py-3 text-sm font-semibold text-[#17302A] transition-colors hover:bg-[#EBE3D3]"
            >
              <Users className="h-4 w-4" />
              <span>Host Party</span>
            </button>
          </div>

          {/* Join with Room Code */}
          <form
            onSubmit={handleJoinSubmit}
            className="mt-4 flex items-center justify-between gap-2 border-t border-[#17302A]/12 pt-4"
          >
            <label
              htmlFor="room-code-input"
              className="text-xs font-medium text-[#475D56]"
            >
              Join with Room Code
            </label>
            <div className="flex items-center gap-1.5">
              <input
                id="room-code-input"
                type="text"
                maxLength={6}
                autoComplete="off"
                spellCheck={false}
                value={joinInput}
                onChange={(e) =>
                  setJoinInput(
                    e.target.value.replace(/[^a-zA-Z0-9]/g, "").toUpperCase()
                  )
                }
                placeholder="K7M9P"
                aria-label="Room Code"
                className="font-mono-tabular w-24 rounded-lg border border-[#17302A]/18 bg-[#EBE3D3]/70 px-2.5 py-1.5 text-center text-xs font-semibold uppercase tracking-widest text-[#17302A] outline-none transition-colors placeholder:text-[#7A8A83] focus:border-[#C89B3C] focus:bg-[#FCF9F2] focus:ring-2 focus:ring-[#C89B3C]/35"
              />
              <button
                type="submit"
                disabled={joinInput.trim().length < 4}
                className="inline-flex items-center gap-1 rounded-lg bg-[#C89B3C] px-3 py-1.5 text-xs font-semibold text-[#17302A] shadow-[0_2px_0_rgba(23,48,42,0.16)] transition-all hover:bg-[#B88C2F] disabled:opacity-45 disabled:hover:bg-[#C89B3C]"
              >
                <span>Join</span>
                <ArrowRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </form>

          {connectionNotice && (
            <div
              role="alert"
              className="mt-3 flex items-center justify-between gap-2 rounded-lg border border-[#C84630]/35 bg-[#C84630]/10 px-3 py-2 text-xs font-medium text-[#8C2B1B]"
            >
              <span>{connectionNotice}</span>
              {onDismissNotice && (
                <button
                  type="button"
                  onClick={onDismissNotice}
                  className="shrink-0 rounded px-1.5 py-0.5 text-[11px] font-semibold text-[#8C2B1B] hover:bg-[#C84630]/15"
                  aria-label="Dismiss notice"
                >
                  ×
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom: Live Forest Keepsake Gallery Strip */}
      {gallery.length > 0 && (
        <div className="pointer-events-auto mx-auto w-full max-w-6xl shrink-0">
          <div className="mb-2 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="h-2 w-2 shrink-0 rounded-full bg-[#C84630]" />
              <span className="text-xs font-semibold text-[#17302A]">
                Live Forest Keepsake Gallery
              </span>
            </div>
            <span className="hidden font-mono-tabular text-[10px] font-medium uppercase tracking-wider text-[#7A8A83] sm:inline">
              Recently Finished Trees · Synced via Netlify Server
            </span>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-2.5">
            {gallery.slice(0, 4).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => onPreviewSnapshot(item)}
                aria-label={`Preview keepsake for room ${item.roomCode}, winner ${item.winnerName}`}
                className="editorial-card flex items-center gap-2 rounded-xl px-2 py-2 text-left transition-colors hover:border-[#C89B3C] hover:bg-[#FCF9F2] sm:gap-2.5 sm:px-2.5"
              >
                <MiniTreeThumb snapshot={item} className="h-11 w-11 rounded-md" />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <span
                      className={`rounded px-1.5 py-0.5 font-mono-tabular text-[9px] font-bold uppercase ${
                        item.outcome === "timber"
                          ? "bg-[#C84630]/14 text-[#C84630]"
                          : "bg-[#F3E6C4] text-[#17302A]"
                      }`}
                    >
                      {item.outcome === "timber" ? "TIMBER!" : "UPRIGHT"}
                    </span>
                    <span className="font-mono-tabular text-[10px] text-[#7A8A83]">
                      #{item.roomCode}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate text-xs font-semibold text-[#17302A]">
                    {item.hooks.length} Ornaments · {item.winnerScore}★
                  </div>
                  <div className="flex items-center gap-1 font-mono-tabular text-[10px] text-[#7A8A83]">
                    <span className="min-w-0 truncate">{item.winnerName}</span>
                    <span className="shrink-0">
                      · {item.isSeed ? "Studio Archive" : timeAgoLabel(item.createdAt)}
                    </span>
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
