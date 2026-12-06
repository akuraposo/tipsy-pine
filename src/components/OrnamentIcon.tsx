import type {
  GallerySnapshot,
  MittenPattern,
  OrnamentId,
} from "../../shared/types.ts";

export function PineBrandMark({ className = "h-7 w-7" }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      className={className}
      aria-hidden="true"
    >
      <circle cx="16" cy="16" r="15" fill="#17302A" />
      <path
        d="M16 6L22.5 14H19.5L23.5 20.5H8.5L12.5 14H9.5L16 6Z"
        fill="#F6F1E7"
      />
      <rect x="14.5" y="20.5" width="3" height="4.5" rx="0.8" fill="#D8B994" />
      <circle cx="16" cy="5.5" r="2" fill="#C89B3C" />
    </svg>
  );
}

export function OrnamentIcon({
  id,
  className = "h-7 w-7",
}: {
  id: OrnamentId;
  className?: string;
}) {
  if (id === "paper_star") {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <line x1="16" y1="3" x2="16" y2="8" stroke="#C89B3C" strokeWidth="1.6" />
        <polygon
          points="16,7 18.8,13 25,13 20.2,17 22,24 16,20.2 10,24 11.8,17 7,13 13.2,13"
          fill="#FCF9F2"
          stroke="#17302A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="16" r="2.2" fill="#C89B3C" />
      </svg>
    );
  }
  if (id === "glass_bauble") {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <line x1="16" y1="2.5" x2="16" y2="7" stroke="#C89B3C" strokeWidth="1.6" />
        <rect
          x="13"
          y="6.5"
          width="6"
          height="3.2"
          rx="0.8"
          fill="#C89B3C"
          stroke="#17302A"
          strokeWidth="1.2"
        />
        <circle
          cx="16"
          cy="18.5"
          r="9"
          fill="#C84630"
          stroke="#17302A"
          strokeWidth="1.6"
        />
        <path
          d="M8.5 19C12 21.2 20 21.2 23.5 19"
          stroke="#FCF9F2"
          strokeWidth="1.4"
          strokeOpacity="0.8"
        />
        <path
          d="M12.2 14.5C12.8 13.2 14 12.4 15.2 12.2"
          stroke="#FCF9F2"
          strokeWidth="1.8"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  if (id === "copper_bell") {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <line x1="16" y1="3" x2="16" y2="7.5" stroke="#C89B3C" strokeWidth="1.6" />
        <path
          d="M12.2 8.5C9.4 12 8.2 17.5 7 23H25C23.8 17.5 22.6 12 19.8 8.5H12.2Z"
          fill="#C89B3C"
          stroke="#17302A"
          strokeWidth="1.6"
          strokeLinejoin="round"
        />
        <path
          d="M13 11.2C11.4 14 10.8 17.4 10.4 20.5"
          stroke="#F3E6C4"
          strokeWidth="1.6"
          strokeLinecap="round"
        />
        <circle
          cx="16"
          cy="25"
          r="2.4"
          fill="#8C5A2B"
          stroke="#17302A"
          strokeWidth="1.3"
        />
      </svg>
    );
  }
  if (id === "glass_pickle") {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <line x1="16" y1="3" x2="16" y2="7" stroke="#C89B3C" strokeWidth="1.6" />
        <g transform="rotate(-12 16 17)">
          <ellipse
            cx="16"
            cy="17.5"
            rx="5.5"
            ry="10"
            fill="#3E8B5B"
            stroke="#17302A"
            strokeWidth="1.6"
          />
          <circle cx="14.5" cy="13.5" r="1.2" fill="#8CD1A0" />
          <circle cx="17.6" cy="18" r="1.2" fill="#8CD1A0" />
          <circle cx="14.8" cy="22" r="1.1" fill="#8CD1A0" />
          <path
            d="M13.5 11.5C12.8 15 12.8 19.5 13.8 22.5"
            stroke="#FCF9F2"
            strokeWidth="1.3"
            strokeLinecap="round"
            strokeOpacity="0.75"
          />
        </g>
      </svg>
    );
  }
  if (id === "nutcracker") {
    return (
      <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
        <rect
          x="10.5"
          y="4.5"
          width="11"
          height="6"
          rx="1.2"
          fill="#17302A"
          stroke="#17302A"
          strokeWidth="1.2"
        />
        <rect
          x="11.5"
          y="10.5"
          width="9"
          height="5.5"
          fill="#E8CEAA"
          stroke="#17302A"
          strokeWidth="1.2"
        />
        <rect x="13" y="12" width="1.6" height="1.6" fill="#17302A" />
        <rect x="17.4" y="12" width="1.6" height="1.6" fill="#17302A" />
        <rect x="12.5" y="14.2" width="7" height="1.4" fill="#FCF9F2" />
        <rect
          x="10"
          y="16"
          width="12"
          height="11"
          rx="1.8"
          fill="#C84630"
          stroke="#17302A"
          strokeWidth="1.4"
        />
        <rect x="10" y="21" width="12" height="2.2" fill="#C89B3C" />
      </svg>
    );
  }
  // Brass Star Topper
  return (
    <svg viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <polygon
        points="16,3 19.6,11.6 29,12.4 21.8,18.4 24,27.5 16,22.6 8,27.5 10.2,18.4 3,12.4 12.4,11.6"
        fill="#E5B952"
        stroke="#17302A"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <circle cx="16" cy="16" r="2.6" fill="#C84630" />
    </svg>
  );
}

export function MittenAvatar({
  color,
  pattern,
  size = 28,
}: {
  color: string;
  pattern: MittenPattern;
  size?: number;
}) {
  return (
    <span
      className="inline-flex shrink-0 items-center justify-center rounded-full border border-[#17302A]/20"
      style={{
        width: size,
        height: size,
        backgroundColor: "#F6F1E7",
      }}
    >
      <svg
        width={size * 0.72}
        height={size * 0.72}
        viewBox="0 0 24 24"
        fill="none"
        aria-hidden="true"
      >
        <path
          d="M6.5 16.5V9.5C6.5 6.46 8.96 4 12 4C15.04 4 17.5 6.46 17.5 9.5V11C19.5 10.2 21 11.4 20.5 13.4C20.1 15 18.8 15.8 17.5 15.8V16.5H6.5Z"
          fill={color}
          stroke="#17302A"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        {pattern === "nordic_dot" && (
          <>
            <circle cx="10.2" cy="11" r="1.2" fill="#FCF9F2" />
            <circle cx="13.8" cy="11" r="1.2" fill="#FCF9F2" />
            <circle cx="12" cy="8.2" r="1.2" fill="#FCF9F2" />
          </>
        )}
        {pattern === "stripe" && (
          <>
            <rect x="7.5" y="9" width="9" height="1.8" fill="#FCF9F2" />
            <rect x="7.5" y="12.2" width="9" height="1.6" fill="#FCF9F2" />
          </>
        )}
        {pattern === "snowflake" && (
          <path
            d="M12 7.5V13.5M9 10.5H15"
            stroke="#FCF9F2"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        )}
        {pattern === "cable" && (
          <path
            d="M10.5 7.5C13.5 9.5 10.5 12 13.5 14"
            stroke="#FCF9F2"
            strokeWidth="1.4"
            strokeLinecap="round"
          />
        )}
        <rect
          x="6"
          y="16.5"
          width="12"
          height="3.5"
          rx="1.2"
          fill="#FCF9F2"
          stroke="#17302A"
          strokeWidth="1.3"
        />
      </svg>
    </span>
  );
}

/** Crisp miniature Polaroid tree preview SVG for Live Forest Gallery cards */
export function MiniTreeThumb({
  snapshot,
  className = "h-11 w-11",
}: {
  snapshot: GallerySnapshot;
  className?: string;
}) {
  const angle = Math.max(-36, Math.min(36, snapshot.finalAngleDeg));
  const isTimber = snapshot.outcome === "timber";

  return (
    <div
      className={`relative shrink-0 overflow-hidden rounded border border-[#17302A]/15 ${
        isTimber ? "bg-[#F4E7DE]" : "bg-[#EFE8DA]"
      } ${className}`}
    >
      <svg viewBox="0 0 48 48" className="h-full w-full" aria-hidden="true">
        <rect x="0" y="38" width="48" height="10" fill="#E3D7C4" />
        <rect
          x="17"
          y="37"
          width="14"
          height="3.5"
          rx="1.5"
          fill="#D8B994"
          stroke="#17302A"
          strokeWidth="1"
        />
        <g transform={`rotate(${angle} 24 37)`}>
          <rect x="22.3" y="31" width="3.4" height="6.5" fill="#8C5A2B" />
          <polygon
            points="24,8 35,21 31,21 37,32 11,32 17,21 13,21"
            fill="#1E3E35"
            stroke="#17302A"
            strokeWidth="1.2"
            strokeLinejoin="round"
          />
          {snapshot.hooks.slice(0, 8).map((h, i) => {
            // Quick approximate dot placement
            const side = h.hookId.startsWith("L")
              ? -1
              : h.hookId.startsWith("R")
                ? 1
                : 0;
            const tierMatch = h.hookId.match(/[1-4]/);
            const tier = tierMatch ? Number(tierMatch[0]) : 5;
            const cy = tier === 5 ? 8 : 33 - tier * 5.2;
            const cx = 24 + side * (11 - tier * 2 + (i % 2) * 2.5);
            return (
              <circle
                key={`${h.hookId}-${i}`}
                cx={cx}
                cy={cy}
                r={h.ornamentId === "topper" ? 2.4 : 1.7}
                fill={h.ornamentId === "topper" ? "#E5B952" : h.playerColor}
              />
            );
          })}
        </g>
      </svg>
    </div>
  );
}
