import { X } from "lucide-react";
import type {
  GallerySnapshot,
  RoomSnapshot,
  ServerTelemetry,
} from "../../shared/types.ts";
import type { ConnectionStatus } from "../hooks/useTipsySocket.ts";
import { MiniTreeThumb } from "./OrnamentIcon.tsx";

interface TelemetryDrawerProps {
  status: ConnectionStatus;
  rttMs: number | null;
  tickSeq: number;
  reconnectedFrom1012: boolean;
  room: RoomSnapshot | null;
  telemetry: ServerTelemetry | null;
  gallery: GallerySnapshot[];
  mobileOpen: boolean;
  alwaysDrawer?: boolean;
  onCloseMobile: () => void;
  onSelectGalleryItem?: (item: GallerySnapshot) => void;
}

export function TelemetryDrawer({
  status,
  rttMs,
  tickSeq,
  reconnectedFrom1012,
  room,
  telemetry,
  gallery,
  mobileOpen,
  alwaysDrawer = false,
  onCloseMobile,
  onSelectGalleryItem,
}: TelemetryDrawerProps) {
  const rawAngle = room?.physics.angleDeg ?? 0;
  const rawVel = room?.physics.angularVelDeg ?? 0;
  const rawTorque = room?.physics.netTorque ?? 0;
  const angleDeg = Math.abs(rawAngle) < 0.05 ? 0 : rawAngle;
  const angularVel = Math.abs(rawVel) < 0.05 ? 0 : rawVel;
  const netTorque = Math.abs(rawTorque) < 0.005 ? 0 : rawTorque;
  const activeRooms = telemetry?.activeRooms ?? 1;
  const activeSockets = telemetry?.activeSockets ?? 1;
  const tickHz = telemetry?.tickHz ?? 30;

  const content = (
    <div className="editorial-card flex h-full w-full flex-col justify-between overflow-y-auto thin-scroll rounded-2xl p-3 xl:p-3.5">
      {/* Top: Netlify Server Live Telemetry */}
      <div>
        <div className="mb-2.5 flex items-center justify-between gap-2 xl:mb-3">
          <div className="flex min-w-0 items-center gap-1.5 xl:gap-2">
            <span
              className={`h-2 w-2 shrink-0 rounded-full ${
                status === "connected"
                  ? "bg-[#2E7D5B] animate-live-dot"
                  : status === "offline"
                    ? "bg-[#C84630]"
                    : "bg-[#C89B3C]"
              }`}
            />
            <span className="truncate text-xs font-semibold text-[#17302A]">
              Netlify Server Live
            </span>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="font-mono-tabular text-xs font-semibold text-[#2E7D5B]">
              {tickHz}Hz
            </span>
            {mobileOpen && (
              <button
                type="button"
                onClick={onCloseMobile}
                title="Close (Esc)"
                className={`rounded-full p-1 text-[#475D56] hover:bg-[#EBE3D3] ${
                  alwaysDrawer ? "" : "xl:hidden"
                }`}
                aria-label="Close telemetry drawer"
              >
                <X className="h-4 w-4" />
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-col gap-1.5">
          <TelemetryRow
            label="Socket"
            value={
              status === "connected"
                ? "WS Connected"
                : status === "reconnecting"
                  ? "Reconnecting"
                  : status === "offline"
                    ? "Offline"
                    : "Connecting"
            }
            valueClass={
              status === "connected"
                ? "text-[#2E7D5B]"
                : status === "offline"
                  ? "text-[#C84630]"
                  : "text-[#C89B3C]"
            }
          />
          <TelemetryRow
            label="RTT / WS"
            value={`${rttMs !== null ? `${rttMs}ms` : "--ms"} · ${activeSockets} ws`}
          />
          <TelemetryRow label="Tick" value={`#${tickSeq}`} />
          <TelemetryRow
            label="Tilt / Vel"
            value={`${angleDeg >= 0 ? "+" : ""}${angleDeg.toFixed(1)}° / ${angularVel >= 0 ? "+" : ""}${angularVel.toFixed(1)}°/s`}
            valueClass={
              Math.abs(angleDeg) >= 22 ? "text-[#C84630]" : "text-[#17302A]"
            }
          />
          <TelemetryRow
            label="Net Torque"
            value={`${netTorque >= 0 ? "+" : ""}${netTorque.toFixed(2)} N·m`}
          />
          <TelemetryRow label="Rooms" value={String(activeRooms)} />
          <TelemetryRow
            label="onShutdown"
            value={reconnectedFrom1012 ? "1012 Recovered" : "1012 Ready"}
            valueClass="text-[#2E7D5B]"
          />
          <TelemetryRow
            label="onHealthCheck"
            value="Active · 5s"
            valueClass="text-[#2E7D5B]"
          />
        </div>
      </div>

      {/* Bottom: Compact Live Forest Keepsake Strip */}
      <div className="mt-3 border-t border-[#17302A]/10 pt-3">
        <div className="mb-2 flex items-center justify-between">
          <span className="text-xs font-semibold text-[#17302A]">
            Live Forest
          </span>
          <span className="font-mono-tabular text-[11px] text-[#7A8A83]">
            {gallery.length} saved
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2">
          {gallery.slice(0, 4).map((item) => {
            const normDeg =
              Math.abs(item.finalAngleDeg) < 0.05 ? 0 : item.finalAngleDeg;
            return (
              <button
                key={item.id}
                type="button"
                aria-label={`Preview room ${item.roomCode} keepsake`}
                onClick={() => onSelectGalleryItem?.(item)}
                className="group flex flex-col items-center rounded-xl border border-[#17302A]/12 bg-[#F6F1E7]/75 p-2 text-center transition-colors hover:border-[#C89B3C] hover:bg-[#FCF9F2]"
              >
                <MiniTreeThumb snapshot={item} className="h-12 w-full rounded-lg" />
                <div className="mt-1.5 w-full truncate font-mono-tabular text-[10px] font-semibold text-[#17302A]">
                  {item.roomCode} · {normDeg >= 0 ? "+" : ""}
                  {normDeg.toFixed(1)}°
                </div>
                <div
                  className={`w-full truncate text-[9px] font-semibold uppercase tracking-wide ${
                    item.outcome === "timber"
                      ? "text-[#C84630]"
                      : "text-[#2E7D5B]"
                  }`}
                >
                  {item.outcome === "timber" ? "TIMBER" : "STANDING"}
                  {item.isSeed && (
                    <span className="text-[#7A8A83]"> · ARCHIVE</span>
                  )}
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent right rail (docked at >=1280px; slide-over drawer below xl) */}
      {!alwaysDrawer && (
        <aside className="hidden h-full w-[254px] shrink-0 xl:block">
          {content}
        </aside>
      )}

      {/* Slide-over drawer (mobile/tablet/1024px, or desktop when alwaysDrawer is true) */}
      {mobileOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Netlify Server Live Telemetry"
          onClick={onCloseMobile}
          className={`fixed inset-0 z-40 flex justify-end bg-[#17302A]/35 backdrop-blur-[1px] ${
            alwaysDrawer ? "" : "xl:hidden"
          }`}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="h-full w-[290px] max-w-[88vw] p-3"
          >
            {content}
          </div>
        </div>
      )}
    </>
  );
}

function TelemetryRow({
  label,
  value,
  valueClass = "text-[#17302A]",
}: {
  label: string;
  value: string;
  valueClass?: string;
}) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-[#17302A]/10 bg-[#EBE3D3]/65 px-2 py-1.5 text-[11px] xl:px-2.5">
      <span className="shrink-0 font-medium whitespace-nowrap text-[#475D56]">
        {label}
      </span>
      <span
        className={`truncate font-mono-tabular font-semibold whitespace-nowrap ${valueClass}`}
      >
        {value}
      </span>
    </div>
  );
}
