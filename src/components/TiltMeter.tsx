import { DANGER_ZONE_DEG, TIMBER_COLLAPSE_DEG } from "../../shared/constants.ts";

interface TiltMeterProps {
  angleDeg: number;
  dangerZone: boolean;
}

/**
 * Antique semicircular Brass Tilt-o-Meter (-30° to +30° with #C84630 danger arcs at ±22°).
 */
export function TiltMeter({ angleDeg, dangerZone }: TiltMeterProps) {
  const clamped = Math.max(-TIMBER_COLLAPSE_DEG, Math.min(TIMBER_COLLAPSE_DEG, angleDeg));
  // Map [-30, +30] degrees of tree tilt onto [-72, +72] degrees of gauge sweep for crisp readability
  const sweepMax = 72;
  const needleRot = (clamped / TIMBER_COLLAPSE_DEG) * sweepMax;

  const normalizedAngle = Math.abs(angleDeg) < 0.05 ? 0 : angleDeg;
  const signedStr = `${normalizedAngle >= 0 ? "+" : ""}${normalizedAngle.toFixed(1)}°`;
  const isDanger = dangerZone || Math.abs(angleDeg) >= DANGER_ZONE_DEG;

  // Helper for SVG arc path around center (100, 88), radius r
  const cx = 100;
  const cy = 88;
  const r = 72;

  const polar = (degFromTop: number, rad: number) => {
    const a = ((degFromTop - 90) * Math.PI) / 180;
    return {
      x: cx + Math.cos(a) * rad,
      y: cy + Math.sin(a) * rad,
    };
  };

  const arcPath = (startDeg: number, endDeg: number, rad: number) => {
    const s = polar(startDeg, rad);
    const e = polar(endDeg, rad);
    const large = Math.abs(endDeg - startDeg) > 180 ? 1 : 0;
    return `M ${s.x.toFixed(2)} ${s.y.toFixed(2)} A ${rad} ${rad} 0 ${large} 1 ${e.x.toFixed(2)} ${e.y.toFixed(2)}`;
  };

  const dangerSweepStart = (DANGER_ZONE_DEG / TIMBER_COLLAPSE_DEG) * sweepMax; // ~52.8°

  const ticks = [-30, -22, -15, 0, 15, 22, 30];

  return (
    <div
      role="meter"
      aria-label="Tree tilt angle"
      aria-valuemin={-TIMBER_COLLAPSE_DEG}
      aria-valuemax={TIMBER_COLLAPSE_DEG}
      aria-valuenow={Number(normalizedAngle.toFixed(1))}
      aria-valuetext={signedStr}
      className="pointer-events-none flex flex-col items-center select-none"
    >
      <svg
        viewBox="0 0 200 106"
        aria-hidden="true"
        className="h-[76px] w-[154px] overflow-visible sm:h-[96px] sm:w-[196px]"
      >
        {/* Subtle parchment gauge backplate */}
        <path
          d={`${arcPath(-sweepMax - 4, sweepMax + 4, r + 7)} L ${cx} ${cy} Z`}
          fill="#FCF9F2"
          fillOpacity="0.86"
        />

        {/* Outer antique brass bezel */}
        <path
          d={arcPath(-sweepMax - 3, sweepMax + 3, r + 6)}
          fill="none"
          stroke="#C89B3C"
          strokeWidth="3"
          strokeLinecap="round"
        />

        {/* Safe recessed arc track */}
        <path
          d={arcPath(-dangerSweepStart, dangerSweepStart, r)}
          fill="none"
          stroke="#EBE3D3"
          strokeWidth="7"
          strokeLinecap="butt"
        />

        {/* Left Danger Zone (-30° to -22°) */}
        <path
          d={arcPath(-sweepMax, -dangerSweepStart, r)}
          fill="none"
          stroke="#C84630"
          strokeWidth="7.5"
          strokeLinecap="round"
        />

        {/* Right Danger Zone (+22° to +30°) */}
        <path
          d={arcPath(dangerSweepStart, sweepMax, r)}
          fill="none"
          stroke="#C84630"
          strokeWidth="7.5"
          strokeLinecap="round"
        />

        {/* Tick marks */}
        {ticks.map((t) => {
          const deg = (t / TIMBER_COLLAPSE_DEG) * sweepMax;
          const isMajor = t === 0 || Math.abs(t) === 30 || Math.abs(t) === 22;
          const p1 = polar(deg, r - (isMajor ? 10 : 7));
          const p2 = polar(deg, r - 2);
          return (
            <line
              key={t}
              x1={p1.x}
              y1={p1.y}
              x2={p2.x}
              y2={p2.y}
              stroke={Math.abs(t) >= 22 ? "#C84630" : "#17302A"}
              strokeWidth={isMajor ? 1.8 : 1.1}
              strokeLinecap="round"
            />
          );
        })}

        {/* Scale labels */}
        <text
          x={cx}
          y={cy - r + 20}
          textAnchor="middle"
          fill="#475D56"
          fontSize="9"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          0°
        </text>
        <text
          x={cx - r + 2}
          y={cy - 10}
          textAnchor="middle"
          fill="#C84630"
          fontSize="8.5"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          -30°
        </text>
        <text
          x={cx + r - 2}
          y={cy - 10}
          textAnchor="middle"
          fill="#C84630"
          fontSize="8.5"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          +30°
        </text>

        {/* Smooth brass/ink instrument needle */}
        <g
          transform={`rotate(${needleRot.toFixed(2)} ${cx} ${cy})`}
          style={{ transition: "transform 45ms linear" }}
        >
          <polygon
            points={`${cx - 2.6},${cy} ${cx + 2.6},${cy} ${cx},${cy - r + 9}`}
            fill={isDanger ? "#C84630" : "#17302A"}
          />
          <line
            x1={cx}
            y1={cy}
            x2={cx}
            y2={cy - r + 14}
            stroke="#C89B3C"
            strokeWidth="1"
          />
        </g>

        {/* Center brass pivot screw */}
        <circle cx={cx} cy={cy} r="5.5" fill="#C89B3C" stroke="#17302A" strokeWidth="1.5" />
        <circle cx={cx} cy={cy} r="2" fill="#FCF9F2" />

        {/* Live numeric angle pill */}
        <rect
          x={cx - 34}
          y={cy + 3}
          width="68"
          height="20"
          rx="10"
          fill={isDanger ? "#C84630" : "#17302A"}
        />
        <text
          x={cx}
          y={cy + 16.5}
          textAnchor="middle"
          fill="#F6F1E7"
          fontSize="11"
          fontFamily="JetBrains Mono, monospace"
          fontWeight="600"
        >
          {signedStr}
        </text>
      </svg>

      {isDanger && (
        <span className="mt-0.5 rounded-full bg-[#C84630] px-2.5 py-0.5 font-mono-tabular text-[10px] font-semibold uppercase tracking-wider whitespace-nowrap text-[#F6F1E7]">
          Danger Zone · Glass Fragile
        </span>
      )}
    </div>
  );
}
