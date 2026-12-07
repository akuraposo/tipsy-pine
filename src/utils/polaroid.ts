import { HOOK_MAP } from "../../shared/constants.ts";
import type { GallerySnapshot } from "../../shared/types.ts";
import {
  drawBirchStand,
  drawNordicPine,
  drawVectorOrnament,
  treeToCanvas,
  type TreeGeometry,
} from "../canvas/ornamentArt.ts";

function formatSignedDeg(deg: number): string {
  const normalized = Math.abs(deg) < 0.05 ? 0 : deg;
  return `${normalized >= 0 ? "+" : ""}${normalized.toFixed(1)}°`;
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid).trimEnd() + ellipsis).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return lo > 0 ? text.slice(0, lo).trimEnd() + ellipsis : ellipsis;
}

function truncateName(name: string, maxChars: number): string {
  const trimmed = name.trim();
  if (trimmed.length <= maxChars) return trimmed;
  return `${trimmed.slice(0, Math.max(1, maxChars - 1)).trimEnd()}…`;
}

/**
 * Preload the italic Fraunces + Mono + Sans faces used on the Polaroid canvas
 * so the very first Polaroid export renders Fraunces italic instead of Georgia.
 */
export async function ensurePolaroidFontsLoaded(
  timeoutMs = 300
): Promise<void> {
  if (typeof document === "undefined" || !document.fonts?.load) return;
  try {
    await Promise.race([
      Promise.all([
        document.fonts.load('italic 700 28px "Fraunces"'),
        document.fonts.load('600 14px "JetBrains Mono"'),
        document.fonts.load('500 16px "Plus Jakarta Sans"'),
      ]),
      new Promise<void>((resolve) => {
        window.setTimeout(resolve, timeoutMs);
      }),
    ]);
  } catch {
    // Fall back safely to system fonts if Font Loading API rejects
  }
}

/**
 * Async wrapper that awaits Polaroid italic WebFont loading (with 300ms timeout)
 * before rendering the Polaroid PNG data URL.
 */
export async function renderPolaroidDataUrlAsync(
  snapshot: GallerySnapshot
): Promise<string> {
  await ensurePolaroidFontsLoaded(300);
  return renderPolaroidDataUrl(snapshot);
}

/**
 * Render a crisp high-DPI Polaroid Keepsake PNG data URL from a GallerySnapshot.
 * Works completely client-side with zero external images.
 */
export function renderPolaroidDataUrl(snapshot: GallerySnapshot): string {
  const width = 680;
  const height = 820;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  if (!ctx) return "";

  // Outer warm Polaroid cardstock paper
  ctx.fillStyle = "#FCF9F2";
  ctx.fillRect(0, 0, width, height);

  // Subtle paper border
  ctx.strokeStyle = "rgba(23, 48, 42, 0.16)";
  ctx.lineWidth = 4;
  ctx.strokeRect(2, 2, width - 4, height - 4);

  // Inner photo well
  const padX = 42;
  const padTop = 42;
  const photoW = width - padX * 2;
  const photoH = 590;

  // Warm parchment studio backdrop inside photo
  const bgGrad = ctx.createLinearGradient(0, padTop, 0, padTop + photoH);
  if (snapshot.outcome === "timber") {
    bgGrad.addColorStop(0, "#F4E7DE");
    bgGrad.addColorStop(1, "#E8D7C8");
  } else {
    bgGrad.addColorStop(0, "#F3ECE0");
    bgGrad.addColorStop(1, "#E5DCCB");
  }
  ctx.fillStyle = bgGrad;
  ctx.fillRect(padX, padTop, photoW, photoH);

  // Subtle sun/halo circle behind tree (like Screen 2)
  ctx.save();
  ctx.beginPath();
  ctx.rect(padX, padTop, photoW, photoH);
  ctx.clip();

  ctx.beginPath();
  ctx.arc(width / 2, padTop + photoH * 0.48, 195, 0, Math.PI * 2);
  ctx.fillStyle =
    snapshot.outcome === "timber"
      ? "rgba(200, 70, 48, 0.08)"
      : "rgba(200, 155, 60, 0.14)";
  ctx.fill();

  // Floor horizon line
  const floorY = padTop + photoH - 64;
  ctx.fillStyle = "#DFD3BF";
  ctx.fillRect(padX, floorY, photoW, 64);
  ctx.strokeStyle = "rgba(23, 48, 42, 0.14)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(padX, floorY);
  ctx.lineTo(padX + photoW, floorY);
  ctx.stroke();

  // Tree geometry inside photo
  const geom: TreeGeometry = {
    pivotX: width / 2,
    pivotY: floorY - 8,
    treeHeight: 410,
    treeHalfWidth: 165,
  };

  const displayAngle =
    snapshot.outcome === "timber"
      ? Math.sign(snapshot.finalAngleDeg || 1) *
        Math.max(32, Math.min(48, Math.abs(snapshot.finalAngleDeg)))
      : snapshot.finalAngleDeg;

  drawBirchStand(ctx, geom, snapshot.outcome === "timber");
  drawNordicPine(ctx, geom, displayAngle, snapshot.outcome === "timber" ? 0.5 : 0.15);

  // Draw all hung ornaments
  for (const h of snapshot.hooks) {
    const hook = HOOK_MAP[h.hookId];
    if (!hook) continue;
    const pos = treeToCanvas(hook.x, hook.y, geom, displayAngle);
    drawVectorOrnament(
      ctx,
      h.ornamentId,
      pos.x,
      pos.y,
      1.18,
      h.playerColor,
      h.ornamentId === "topper"
        ? (displayAngle * Math.PI) / 180
        : (-(displayAngle * Math.PI) / 180) * 0.25
    );
  }

  // Top-right editorial stamp inside photo
  ctx.fillStyle = "rgba(23, 48, 42, 0.52)";
  ctx.font = '600 14px "JetBrains Mono", monospace';
  ctx.textAlign = "right";
  ctx.textBaseline = "alphabetic";
  ctx.fillText(
    `ROOM ${snapshot.roomCode} · ${formatSignedDeg(snapshot.finalAngleDeg)}`,
    padX + photoW - 18,
    padTop + 28
  );

  // Photo inner hairline frame
  ctx.strokeStyle = "rgba(23, 48, 42, 0.18)";
  ctx.lineWidth = 2;
  ctx.strokeRect(padX, padTop, photoW, photoH);
  ctx.restore();

  // Bottom Polaroid margin typography (clean ellipsis truncation guards against squished glyphs or wax seal overlap)
  const captionY = padTop + photoH + 54;
  const maxCaptionW = width - padX * 2 - 76;
  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = snapshot.outcome === "timber" ? "#C84630" : "#17302A";
  ctx.font = 'italic 700 28px "Fraunces", Georgia, serif';
  const headline =
    snapshot.outcome === "timber"
      ? `TIMBER! · Room ${snapshot.roomCode}`
      : `STILL STANDING! · Room ${snapshot.roomCode}`;
  ctx.fillText(truncateCanvasText(ctx, headline, maxCaptionW), padX, captionY);

  ctx.fillStyle = "#475D56";
  ctx.font = '500 16px "Plus Jakarta Sans", sans-serif';
  const buildSubline = (maxNameChars: number): string => {
    const winName = truncateName(snapshot.winnerName, maxNameChars);
    if (snapshot.outcome === "timber" && snapshot.topplerName) {
      const topName = truncateName(snapshot.topplerName, maxNameChars);
      return `Winner: ${winName} (${snapshot.winnerScore.toLocaleString()}★) · Toppled by ${topName}`;
    }
    return `Winner: ${winName} (${snapshot.winnerScore.toLocaleString()}★) · ${snapshot.hooks.length} ornaments hung`;
  };
  let subline = buildSubline(16);
  if (ctx.measureText(subline).width > maxCaptionW) {
    subline = buildSubline(11);
  }
  ctx.fillText(
    truncateCanvasText(ctx, subline, maxCaptionW),
    padX,
    captionY + 34
  );

  // Subtle brass footer stamp
  ctx.fillStyle = "#7A8A83";
  ctx.font = '500 13px "JetBrains Mono", monospace';
  ctx.fillText("TIPSY PINE · NETLIFY UNWRAPPED 2026", padX, height - 34, maxCaptionW);

  // Wax/brass seal circle on bottom right
  const sealX = width - padX - 28;
  const sealY = height - 68;
  ctx.beginPath();
  ctx.arc(sealX, sealY, 26, 0, Math.PI * 2);
  ctx.fillStyle = snapshot.outcome === "timber" ? "#C84630" : "#C89B3C";
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = "#17302A";
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(sealX, sealY, 20, 0, Math.PI * 2);
  ctx.strokeStyle = "#FCF9F2";
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.fillStyle = "#FCF9F2";
  ctx.font = '700 12px "JetBrains Mono", monospace';
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(snapshot.outcome === "timber" ? "FALL" : "2026", sealX, sealY + 0.5);

  return canvas.toDataURL("image/png");
}

export function triggerPolaroidDownload(
  dataUrl: string,
  roomCode: string
): void {
  if (!dataUrl) return;
  const a = document.createElement("a");
  a.href = dataUrl;
  a.download = `tipsy-pine-${roomCode.toLowerCase()}-keepsake.png`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}
