import { useEffect, useState } from "react";
import { ORNAMENTS, TRAY_REFILL_COOLDOWN_MS } from "../../shared/constants.ts";
import type { OrnamentId, TraySlot } from "../../shared/types.ts";
import { OrnamentIcon } from "./OrnamentIcon.tsx";

interface VelvetTrayProps {
  tray: TraySlot[];
  selectedSlot: number | null; // 0..2 or -1 for topper
  topperUnlocked: boolean;
  topperClaimed: boolean;
  topperUsed: boolean;
  solsticeRush: boolean;
  disabled: boolean;
  clockOffsetMs?: number;
  onSelectSlot: (slotIndex: number) => void;
  onStartDrag: (
    slotIndex: number,
    ornamentId: OrnamentId,
    clientX: number,
    clientY: number
  ) => void;
  onQuickHang?: () => void;
}

const TRAY_DISPLAY_NAMES: Record<OrnamentId, string> = {
  paper_star: "Paper Star",
  glass_bauble: "Glass Bauble",
  copper_bell: "Copper Bell",
  glass_pickle: "Glass Pickle",
  nutcracker: "Nutcracker",
  topper: "Apex Topper",
};

const TRAY_MOBILE_NAMES: Record<OrnamentId, string> = {
  paper_star: "Star",
  glass_bauble: "Bauble",
  copper_bell: "Bell",
  glass_pickle: "Pickle",
  nutcracker: "Cracker",
  topper: "Topper",
};

export function VelvetTray({
  tray,
  selectedSlot,
  topperUnlocked,
  topperClaimed,
  topperUsed,
  solsticeRush,
  disabled,
  clockOffsetMs = 0,
  onSelectSlot,
  onStartDrag,
  onQuickHang,
}: VelvetTrayProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const serverNowMs = nowMs + clockOffsetMs;

  // Tick at 10Hz whenever any slot is refilling (avoids 60fps React re-render overhead)
  const hasRefilling = tray.some(
    (s) => s.refillAtMs !== null && s.refillAtMs > serverNowMs
  );

  useEffect(() => {
    if (!hasRefilling) return;
    setNowMs(Date.now());
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 100);
    return () => window.clearInterval(id);
  }, [hasRefilling]);

  const topperReady = topperUnlocked && !topperClaimed && !topperUsed && !disabled;
  const topperSelected = selectedSlot === -1 && topperReady;
  const topperDef = ORNAMENTS.topper;

  const selectedReadyDef = (() => {
    if (disabled) return null;
    if (topperSelected) return topperDef;
    const activeSlot = tray.find((s) => s.slotIndex === selectedSlot);
    if (!activeSlot?.ornamentId) return null;
    const isRefilling =
      activeSlot.refillAtMs !== null && activeSlot.refillAtMs > serverNowMs;
    if (isRefilling) return null;
    return ORNAMENTS[activeSlot.ornamentId];
  })();

  const canQuickHang = Boolean(selectedReadyDef && onQuickHang && !disabled);

  return (
    <div
      role="group"
      aria-label="Ornament tray"
      className="editorial-card-raised mx-auto flex w-full min-w-0 max-w-full flex-col gap-1 overflow-hidden rounded-2xl p-1 sm:max-w-[740px] sm:gap-1.5 sm:p-2 xl:p-2.5"
    >
      <div className="flex w-full min-w-0 items-stretch gap-1 sm:gap-2 xl:gap-2.5">
        {/* 3 Tray Slots */}
      {tray.map((slot) => {
        const def = slot.ornamentId ? ORNAMENTS[slot.ornamentId] : null;
        const remainingMs =
          slot.refillAtMs !== null
            ? Math.max(0, Math.min(TRAY_REFILL_COOLDOWN_MS, slot.refillAtMs - serverNowMs))
            : 0;
        const isRefilling = !def || remainingMs > 0;
        const isUnavailable = disabled || isRefilling;
        const progress = isRefilling
          ? Math.max(0, Math.min(1, 1 - remainingMs / TRAY_REFILL_COOLDOWN_MS))
          : 1;
        const isSelected = selectedSlot === slot.slotIndex && !isUnavailable;
        const displayPoints = def
          ? solsticeRush
            ? def.basePoints * 2
            : def.basePoints
          : 0;

        return (
          <button
            key={slot.slotIndex}
            type="button"
            data-tray-slot="true"
            disabled={isUnavailable}
            aria-pressed={isSelected}
            aria-label={
              def
                ? `Slot ${slot.slotIndex + 1}: ${def.name}, ${def.weightGrams} grams, +${displayPoints} points${isRefilling ? ", refilling" : ""}`
                : `Slot ${slot.slotIndex + 1}: Refilling ornament`
            }
            onClick={(e) => {
              if (!isUnavailable) onSelectSlot(slot.slotIndex);
              if (e.detail > 0) e.currentTarget.blur();
            }}
            onPointerDown={(e) => {
              if (e.button !== 0 || isUnavailable || !slot.ornamentId) return;
              onStartDrag(slot.slotIndex, slot.ornamentId, e.clientX, e.clientY);
            }}
            title={def ? `${def.name} — ${def.description}` : "Refilling ornament slot"}
            style={{ touchAction: "none" }}
            className={`group relative flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 overflow-hidden rounded-xl border px-1 py-1.5 text-center transition-all select-none sm:flex-row sm:items-center sm:justify-start sm:gap-2 sm:px-2 sm:py-1.5 sm:text-left xl:gap-2.5 xl:px-2.5 xl:py-2 ${
              isUnavailable
                ? "cursor-not-allowed border-[#17302A]/10 bg-[#EBE3D3]/60 opacity-75"
                : isSelected
                  ? "cursor-grab border-[#C89B3C] bg-[#F3E6C4]/55 ring-1 ring-[#C89B3C] active:cursor-grabbing"
                  : "cursor-grab border-[#17302A]/14 bg-[#FCF9F2] hover:border-[#C89B3C]/70 hover:bg-[#F6F1E7] active:cursor-grabbing"
            }`}
          >
            {/* Refill cooldown progress bar at bottom */}
            {isRefilling && (
              <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1 bg-[#C89B3C]/30">
                <div
                  className="h-full bg-[#C89B3C] transition-[width] duration-75"
                  style={{ width: `${Math.round(progress * 100)}%` }}
                />
              </div>
            )}

            {def ? (
              <>
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[#17302A]/10 bg-[#F6F1E7] sm:h-9 sm:w-9">
                  <OrnamentIcon id={def.id} className="h-5 w-5 sm:h-7 sm:w-7" />
                </div>

                {/* Mobile (<640px): Crisp stacked 1-word label + compact points */}
                <div className="flex flex-col items-center leading-tight sm:hidden">
                  <span className="whitespace-nowrap text-[11px] font-semibold text-[#17302A]">
                    {TRAY_MOBILE_NAMES[def.id]}
                  </span>
                  <span
                    className={`mt-0.5 whitespace-nowrap font-mono-tabular text-[10px] font-semibold ${
                      solsticeRush
                        ? "text-[#C89B3C]"
                        : def.weightGrams >= 100
                          ? "text-[#C84630]"
                          : "text-[#475D56]"
                    }`}
                  >
                    +{displayPoints}★
                  </span>
                </div>

                {/* Desktop (>=640px): Full horizontal details */}
                <div className="hidden min-w-0 flex-1 sm:block">
                  <div className="flex items-center justify-between gap-1">
                    <span className="truncate text-[13px] font-semibold leading-tight text-[#17302A]">
                      {TRAY_DISPLAY_NAMES[def.id]}
                    </span>
                    <span className="shrink-0 rounded bg-[#EBE3D3]/80 px-1 py-0.5 font-mono-tabular text-[9px] font-semibold leading-none text-[#7A8A83]">
                      {slot.slotIndex + 1}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-center gap-1 whitespace-nowrap font-mono-tabular text-[11px] leading-tight">
                    <span
                      className={
                        def.weightGrams >= 100
                          ? "font-semibold text-[#C84630]"
                          : "text-[#475D56]"
                      }
                    >
                      {def.weightGrams}g
                    </span>
                    <span className="text-[#7A8A83]">·</span>
                    <span
                      className={
                        solsticeRush
                          ? "font-semibold text-[#C89B3C]"
                          : "font-medium text-[#17302A]"
                      }
                    >
                      +{displayPoints}★
                    </span>
                    {def.fragile && (
                      <span className="ml-0.5 rounded bg-[#C84630]/12 px-1 py-0.5 font-sans text-[9px] font-semibold leading-none text-[#C84630]">
                        Fragile
                      </span>
                    )}
                    {def.pickleBonus && (
                      <span className="ml-0.5 rounded bg-[#2E7D5B]/12 px-1 py-0.5 font-sans text-[9px] font-semibold leading-none text-[#2E7D5B]">
                        +80★
                      </span>
                    )}
                  </div>
                </div>
              </>
            ) : (
              <div className="flex w-full items-center justify-center py-2 font-mono-tabular text-[10px] text-[#7A8A83] sm:text-xs">
                Refilling…
              </div>
            )}
          </button>
        );
      })}

      {/* Special Brass Star Topper Slot (illuminates at T-15s) */}
      <button
        type="button"
        data-tray-slot="true"
        disabled={!topperReady}
        aria-pressed={topperSelected}
        aria-label={
          topperClaimed
            ? "Apex Star Topper already claimed"
            : topperReady
              ? `Brass Star Topper, +${topperDef.basePoints} points, ready for Apex Spire`
              : "Brass Star Topper, unlocks at 15 seconds remaining"
        }
        onClick={(e) => {
          if (topperReady) onSelectSlot(-1);
          if (e.detail > 0) e.currentTarget.blur();
        }}
        onPointerDown={(e) => {
          if (e.button !== 0 || !topperReady) return;
          onStartDrag(-1, "topper", e.clientX, e.clientY);
        }}
        style={{ touchAction: "none" }}
        title={
          topperClaimed
            ? "Apex Star Topper already claimed"
            : topperUnlocked
              ? "Select or drag onto the Apex Spire for +200★ (Key: T)"
              : "Unlocks at T-15s during Solstice Rush"
        }
        className={`relative flex w-[70px] shrink-0 flex-col items-center justify-center rounded-xl border px-1 py-1.5 text-center transition-all select-none sm:w-[124px] sm:px-2 ${
          topperSelected
            ? "cursor-grab border-[#C89B3C] bg-[#17302A] text-[#F6F1E7] ring-2 ring-[#C89B3C] active:cursor-grabbing"
            : topperReady
              ? "cursor-grab border-[#C89B3C] bg-[#F3E6C4] text-[#17302A] ring-1 ring-[#C89B3C]/60 shadow-[0_2px_0_rgba(200,155,60,0.35)] hover:bg-[#EEDBA8] active:cursor-grabbing"
              : "cursor-not-allowed border-dashed border-[#17302A]/16 bg-[#EBE3D3]/50 text-[#7A8A83]"
        }`}
      >
        {topperReady && (
          <span
            className={`absolute top-1 right-1.5 hidden rounded px-1 py-0.5 font-mono-tabular text-[9px] font-semibold leading-none sm:inline ${
              selectedSlot === -1
                ? "bg-[#FCF9F2]/15 text-[#F3E6C4]"
                : "bg-[#17302A]/10 text-[#475D56]"
            }`}
          >
            T
          </span>
        )}
        <div className="flex flex-col items-center gap-0.5 whitespace-nowrap sm:flex-row sm:gap-1">
          <OrnamentIcon id="topper" className="h-5 w-5 shrink-0" />
          <span className="font-mono-tabular text-[10px] font-bold sm:text-xs">
            +{topperDef.basePoints}★
          </span>
        </div>
        <span className="mt-0.5 whitespace-nowrap text-[10px] font-semibold leading-tight sm:hidden">
          {topperClaimed
            ? "Claimed"
            : topperUnlocked
              ? "Topper"
              : "T-15s"}
        </span>
        <span className="mt-0.5 hidden whitespace-nowrap text-[10px] font-semibold leading-tight sm:inline">
          {topperClaimed
            ? "Claimed"
            : topperUnlocked
              ? "Apex Topper"
              : "Unlocks T-15s"}
        </span>
      </button>
      </div>

      {/* Subtle Keyboard & Screen-Reader Quick-Hang Bar */}
      {onQuickHang && (
        <div className="sr-only focus-within:not-sr-only focus-within:flex focus-within:items-center focus-within:justify-between focus-within:gap-2 focus-within:border-t focus-within:border-[#17302A]/10 focus-within:px-1 focus-within:pt-1 sm:not-sr-only sm:flex sm:items-center sm:justify-between sm:gap-2 sm:border-t sm:border-[#17302A]/10 sm:px-1 sm:pt-1.5">
          <span className="truncate font-mono-tabular text-[10px] text-[#475D56]">
            Keys 1–3 · T Topper · Enter/Space hangs on best balance hook
          </span>
          <button
            type="button"
            disabled={!canQuickHang}
            onClick={onQuickHang}
            aria-label={
              selectedReadyDef
                ? selectedReadyDef.id === "topper"
                  ? "Hang Brass Star Topper on Apex Spire (Enter)"
                  : `Hang ${selectedReadyDef.name} on best balancing hook (Enter)`
                : "Select a ready ornament to hang (Enter)"
            }
            className="inline-flex min-h-[28px] shrink-0 items-center gap-1 rounded-full border border-[#17302A]/18 bg-[#17302A] px-3 py-1 text-[11px] font-semibold whitespace-nowrap text-[#F6F1E7] transition-colors hover:bg-[#23473D] disabled:cursor-not-allowed disabled:border-[#17302A]/10 disabled:bg-[#EBE3D3] disabled:text-[#7A8A83]"
          >
            <span>Hang (Enter)</span>
          </button>
        </div>
      )}
    </div>
  );
}
