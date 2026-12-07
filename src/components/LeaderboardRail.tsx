import { Crown, Wind, Sparkles, AlertTriangle } from "lucide-react";
import type { ReactionId, RoomSnapshot } from "../../shared/types.ts";
import { MittenAvatar } from "./OrnamentIcon.tsx";

interface LeaderboardRailProps {
  room: RoomSnapshot | null;
  playerId: string | null;
  canReact: boolean;
  onReact: (reaction: ReactionId) => void;
}

const REACTION_ORDER: ReactionId[] = [
  "timber",
  "nice_save",
  "barnaby",
  "too_heavy",
];

const SHORT_REACTIONS: Record<ReactionId, string> = {
  timber: "Timber!",
  nice_save: "Nice save!",
  barnaby: "Barnaby!",
  too_heavy: "Too heavy!",
};

export function LeaderboardRail({
  room,
  playerId,
  canReact,
  onReact,
}: LeaderboardRailProps) {
  const players = room?.players ?? [];
  const sorted = [...players].sort((a, b) => {
    if (a.isWinner !== b.isWinner) return a.isWinner ? -1 : 1;
    if (a.isToppler !== b.isToppler) return a.isToppler ? 1 : -1;
    if (b.score !== a.score) return b.score - a.score;
    if (b.ornamentsPlaced !== a.ornamentsPlaced) {
      return b.ornamentsPlaced - a.ornamentsPlaced;
    }
    return Number(!b.isBot) - Number(!a.isBot);
  });

  const activeHazard = room?.activeHazards[0] ?? null;
  const endedInTimber =
    room?.phase === "ended" && (room.outcome === "timber" || room.physics.collapsed);

  return (
    <aside className="editorial-card flex h-full w-full flex-col justify-between overflow-y-auto thin-scroll rounded-2xl p-3 xl:p-3.5">
      {/* Top: Leaderboard */}
      <div className="flex min-h-0 flex-col">
        <div className="mb-3 flex items-baseline justify-between">
          <h2 className="font-display text-base font-semibold text-[#17302A]">
            Leaderboard
          </h2>
          <span className="font-mono-tabular text-xs font-medium text-[#7A8A83]">
            {players.length}/4
          </span>
        </div>

        <div className="flex flex-col gap-2">
          {sorted.map((p, idx) => {
            const isSelf = p.id === playerId;
            const showYouPill = isSelf && p.name.trim().toLowerCase() !== "you";
            const isLeader = idx === 0 && p.score > 0 && !p.isToppler;
            const statusText = p.isToppler
              ? "Toppler!"
              : p.isBot
                ? p.botPersona === "balancer"
                  ? "Balance"
                  : p.botPersona === "crown_hunter"
                    ? "Crown"
                    : "Chaos"
                : p.isHost
                  ? "Host"
                  : p.selectedSlot !== null
                    ? "Aiming"
                    : "Ready";

            return (
              <div
                key={p.id}
                className={`flex items-center justify-between gap-1.5 rounded-xl border px-2 py-2 transition-colors xl:gap-2 xl:px-2.5 ${
                  p.isToppler
                    ? "border-[#C84630]/40 bg-[#C84630]/8"
                    : isSelf
                      ? "border-[#C89B3C] bg-[#F3E6C4]/45"
                      : "border-[#17302A]/12 bg-[#F6F1E7]/55"
                }`}
              >
                <div className="flex min-w-0 flex-1 items-center gap-1.5 xl:gap-2">
                  <MittenAvatar
                    color={p.color}
                    pattern={p.mittenPattern}
                    size={28}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1">
                      <span
                        className="truncate text-[13px] font-semibold text-[#17302A]"
                        title={p.name}
                      >
                        {p.name}
                      </span>
                      {showYouPill && (
                        <span className="shrink-0 rounded bg-[#17302A] px-1 py-0.5 text-[9px] font-semibold leading-none uppercase text-[#F6F1E7]">
                          You
                        </span>
                      )}
                      {isLeader && (
                        <Crown className="h-3.5 w-3.5 shrink-0 text-[#C89B3C]" />
                      )}
                    </div>
                    <div className="flex min-w-0 items-center gap-0.5 text-[10.5px] leading-tight text-[#475D56] xl:gap-1 xl:text-[11px]">
                      {p.isBot && !p.isToppler && (
                        <span className="shrink-0 rounded bg-[#EBE3D3] px-1 py-0 font-mono-tabular text-[8px] font-bold leading-tight uppercase text-[#475D56]">
                          BOT
                        </span>
                      )}
                      <span className="truncate">{statusText}</span>
                      {p.pickleCount > 0 && !endedInTimber && !p.isToppler && (
                        <span
                          className="shrink-0 rounded bg-[#2E7D5B]/15 px-1 py-0 font-mono-tabular text-[9px] font-semibold leading-tight text-[#2E7D5B]"
                          title="Heirloom Pickle held (+80★ if tree stands)"
                        >
                          +{p.pickleCount * 80}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="shrink-0 text-right">
                  <div
                    className={`font-mono-tabular text-sm font-semibold ${
                      p.isToppler ? "text-[#C84630] line-through" : "text-[#17302A]"
                    }`}
                  >
                    {p.score}
                  </div>
                  <div className="font-mono-tabular text-[10px] text-[#7A8A83]">
                    {p.ornamentsPlaced} hung
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {/* Active Hazard Banner */}
        <div className="mt-3">
          {activeHazard ? (
            <div
              className={`rounded-xl border px-3 py-2.5 text-xs ${
                activeHazard.kind === "barnaby_cat"
                  ? "animate-hazard border-[#C84630]/45 bg-[#C84630]/10 text-[#C84630]"
                  : activeHazard.kind === "solstice_rush"
                    ? "border-[#C89B3C] bg-[#F3E6C4]/70 text-[#17302A]"
                    : "border-[#23473D]/30 bg-[#EBE3D3]/80 text-[#17302A]"
              }`}
            >
              <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wide text-[11px]">
                {activeHazard.kind === "porch_draft" && (
                  <Wind className="h-3.5 w-3.5 text-[#23473D]" />
                )}
                {activeHazard.kind === "barnaby_cat" && (
                  <AlertTriangle className="h-3.5 w-3.5 text-[#C84630]" />
                )}
                {activeHazard.kind === "solstice_rush" && (
                  <Sparkles className="h-3.5 w-3.5 text-[#C89B3C]" />
                )}
                <span>{activeHazard.label}</span>
              </div>
              <p className="mt-1 text-[11px] leading-snug text-[#475D56]">
                {activeHazard.kind === "porch_draft"
                  ? `Gust pushing ${activeHazard.direction > 0 ? "right" : "left"}! Counterbalance fast.`
                  : activeHazard.kind === "barnaby_cat"
                    ? "Barnaby batted a lower bough! Watch the tilt!"
                    : "All ornaments score 2× and the Apex Star Topper is unlocked!"}
              </p>
            </div>
          ) : room?.physics.dangerZone ? (
            <div className="animate-hazard rounded-xl border border-[#C84630]/45 bg-[#C84630]/10 px-3 py-2 text-xs text-[#C84630]">
              <div className="font-semibold uppercase tracking-wide text-[11px]">
                ±22° Danger Zone
              </div>
              <p className="mt-0.5 text-[11px]">
                Blown-glass baubles shatter! Counterweight the opposite side.
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-dashed border-[#17302A]/14 bg-[#F6F1E7]/50 px-3 py-2 text-[11px] text-[#7A8A83]">
              <span className="font-semibold text-[#475D56]">Tip:</span> Click,
              drag, or press{" "}
              <kbd className="rounded bg-[#EBE3D3] px-1 font-mono-tabular text-[10px] font-semibold text-[#17302A]">
                Enter
              </kbd>{" "}
              to hang an ornament. Higher boughs score up to{" "}
              <span className="font-mono-tabular font-semibold">3×</span>!
            </div>
          )}
        </div>
      </div>

      {/* Bottom: 4 One-Tap Table-Talk Reactions */}
      <div className="mt-3 border-t border-[#17302A]/10 pt-3">
        <div className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-[#7A8A83]">
          Table Reactions
        </div>
        <div className="grid grid-cols-2 gap-1.5">
          {REACTION_ORDER.map((rid) => (
            <button
              key={rid}
              type="button"
              disabled={!canReact}
              onClick={() => onReact(rid)}
              title={`Call out "${SHORT_REACTIONS[rid]}"`}
              className="editorial-pill rounded-full bg-[#FCF9F2] px-2 py-1.5 text-[11px] font-semibold whitespace-nowrap text-[#17302A] transition-all hover:bg-[#F3E6C4]/65 active:scale-95 disabled:opacity-50 disabled:hover:bg-[#FCF9F2] disabled:active:scale-100"
            >
              {SHORT_REACTIONS[rid]}
            </button>
          ))}
        </div>
      </div>
    </aside>
  );
}
