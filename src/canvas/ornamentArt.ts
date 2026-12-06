import type { MittenPattern, OrnamentId } from "../../shared/types.ts";

export interface TreeGeometry {
  pivotX: number;
  pivotY: number;
  treeHeight: number;
  treeHalfWidth: number;
}

/** Map normalized tree coordinates (x in [-1, 1], y in [0, 1]) to rotated canvas coords */
export function treeToCanvas(
  normX: number,
  normY: number,
  geom: TreeGeometry,
  angleDeg: number
): { x: number; y: number } {
  const rad = (angleDeg * Math.PI) / 180;
  const localX = normX * geom.treeHalfWidth;
  const localY = -normY * geom.treeHeight;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: geom.pivotX + localX * cos - localY * sin,
    y: geom.pivotY + localX * sin + localY * cos,
  };
}

/** Inverse map canvas coordinates back to unrotated normalized tree coordinates */
export function canvasToTree(
  cx: number,
  cy: number,
  geom: TreeGeometry,
  angleDeg: number
): { x: number; y: number } {
  const rad = (-angleDeg * Math.PI) / 180;
  const dx = cx - geom.pivotX;
  const dy = cy - geom.pivotY;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const localX = dx * cos - dy * sin;
  const localY = dx * sin + dy * cos;
  return {
    x: localX / geom.treeHalfWidth,
    y: -localY / geom.treeHeight,
  };
}

/** Draw the birch wood tree stand (stays planted on tabletop) */
export function drawBirchStand(
  ctx: CanvasRenderingContext2D,
  geom: TreeGeometry,
  dangerZone: boolean
): void {
  const { pivotX, pivotY, treeHalfWidth } = geom;
  const standW = treeHalfWidth * 0.62;
  const standH = Math.max(14, treeHalfWidth * 0.12);

  ctx.save();

  // Tabletop soft contact shadow
  ctx.beginPath();
  ctx.ellipse(pivotX, pivotY + standH + 4, standW * 0.84, 7, 0, 0, Math.PI * 2);
  ctx.fillStyle = dangerZone
    ? "rgba(200, 70, 48, 0.16)"
    : "rgba(23, 48, 42, 0.12)";
  ctx.fill();

  // Birch pedestal base
  const bx = pivotX - standW / 2;
  const by = pivotY - 2;
  ctx.beginPath();
  ctx.roundRect(bx, by, standW, standH, 7);
  ctx.fillStyle = "#D8B994";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#17302A";
  ctx.stroke();

  // Subtle wood grain lines on birch stand
  ctx.beginPath();
  ctx.moveTo(bx + 12, by + standH * 0.42);
  ctx.lineTo(bx + standW * 0.46, by + standH * 0.42);
  ctx.moveTo(bx + standW * 0.56, by + standH * 0.66);
  ctx.lineTo(bx + standW - 12, by + standH * 0.66);
  ctx.strokeStyle = "rgba(115, 76, 38, 0.32)";
  ctx.lineWidth = 1.2;
  ctx.lineCap = "round";
  ctx.stroke();

  // Brass pivot collar
  ctx.beginPath();
  ctx.arc(pivotX, pivotY, 6, 0, Math.PI * 2);
  ctx.fillStyle = "#C89B3C";
  ctx.fill();
  ctx.lineWidth = 1.4;
  ctx.strokeStyle = "#17302A";
  ctx.stroke();

  ctx.restore();
}

/** Draw the layered Nordic Mid-Century paper-cut pine tree in rotated local space */
export function drawNordicPine(
  ctx: CanvasRenderingContext2D,
  geom: TreeGeometry,
  angleDeg: number,
  branchSag = 0
): void {
  const { pivotX, pivotY, treeHeight, treeHalfWidth } = geom;
  const rad = (angleDeg * Math.PI) / 180;

  ctx.save();
  ctx.translate(pivotX, pivotY);
  ctx.rotate(rad);

  // Trunk
  const trunkW = Math.max(16, treeHalfWidth * 0.14);
  const trunkH = treeHeight * 0.24;
  ctx.beginPath();
  ctx.roundRect(-trunkW / 2, -trunkH, trunkW, trunkH + 2, 3);
  ctx.fillStyle = "#8C5A2B";
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#17302A";
  ctx.stroke();

  // Trunk highlight stripe
  ctx.fillStyle = "rgba(246, 241, 231, 0.16)";
  ctx.fillRect(-trunkW / 2 + 3, -trunkH + 2, trunkW * 0.3, trunkH - 4);

  // 4 layered scalloped paper-cut spruce boughs (bottom to top)
  const tiers = [
    {
      yBot: -treeHeight * 0.18,
      yTop: -treeHeight * 0.52,
      wBot: treeHalfWidth * 1.04,
      fill: "#17302A",
      highlight: "#1F4239",
      scallops: 5,
    },
    {
      yBot: -treeHeight * 0.38,
      yTop: -treeHeight * 0.72,
      wBot: treeHalfWidth * 0.84,
      fill: "#1E3E35",
      highlight: "#275145",
      scallops: 4,
    },
    {
      yBot: -treeHeight * 0.59,
      yTop: -treeHeight * 0.89,
      wBot: treeHalfWidth * 0.62,
      fill: "#23473D",
      highlight: "#2E5D50",
      scallops: 3,
    },
    {
      yBot: -treeHeight * 0.78,
      yTop: -treeHeight * 1.01,
      wBot: treeHalfWidth * 0.38,
      fill: "#2D584B",
      highlight: "#3A6E5E",
      scallops: 2,
    },
  ];

  const sagPx = branchSag * 5;

  tiers.forEach((tier, idx) => {
    const yBot = tier.yBot + sagPx * (1 - idx * 0.2);
    const yTop = tier.yTop;
    const halfW = tier.wBot;

    // Subtle paper-cut drop shadow under each tier
    ctx.save();
    ctx.translate(0, 4);
    traceScallopedTier(ctx, halfW, yBot, yTop, tier.scallops);
    ctx.fillStyle = "rgba(23, 48, 42, 0.14)";
    ctx.fill();
    ctx.restore();

    // Main spruce bough silhouette
    traceScallopedTier(ctx, halfW, yBot, yTop, tier.scallops);
    ctx.fillStyle = tier.fill;
    ctx.fill();

    // Left sunlit paper-cut facet (mid-century print craft look)
    ctx.save();
    ctx.clip();
    ctx.beginPath();
    ctx.moveTo(0, yTop);
    ctx.lineTo(-halfW, yBot + 10);
    ctx.lineTo(0, yBot + 10);
    ctx.closePath();
    ctx.fillStyle = tier.highlight;
    ctx.globalAlpha = 0.52;
    ctx.fill();

    // Fine diagonal screenprint stitch highlight near edge
    ctx.globalAlpha = 0.22;
    ctx.strokeStyle = "#F6F1E7";
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(-2, yTop + 10);
    ctx.lineTo(-halfW + 12, yBot - 6);
    ctx.stroke();
    ctx.restore();

    // Crisp dark ink paper-cut border
    traceScallopedTier(ctx, halfW, yBot, yTop, tier.scallops);
    ctx.strokeStyle = "#17302A";
    ctx.lineWidth = 1.6;
    ctx.lineJoin = "round";
    ctx.stroke();
  });

  // Subtle decorative brass garland thread across boughs
  ctx.save();
  ctx.strokeStyle = "rgba(200, 155, 60, 0.42)";
  ctx.lineWidth = 1.25;
  ctx.setLineDash([4, 4]);
  const garlandRows = [
    { y: -treeHeight * 0.3, w: treeHalfWidth * 0.72 },
    { y: -treeHeight * 0.51, w: treeHalfWidth * 0.55 },
    { y: -treeHeight * 0.71, w: treeHalfWidth * 0.36 },
  ];
  for (const row of garlandRows) {
    ctx.beginPath();
    ctx.moveTo(-row.w, row.y);
    ctx.quadraticCurveTo(0, row.y + 14, row.w, row.y);
    ctx.stroke();
  }
  ctx.restore();

  ctx.restore();
}

function traceScallopedTier(
  ctx: CanvasRenderingContext2D,
  halfW: number,
  yBot: number,
  yTop: number,
  scallops: number
): void {
  ctx.beginPath();
  ctx.moveTo(0, yTop);
  ctx.quadraticCurveTo(halfW * 0.55, (yTop + yBot) * 0.52, halfW, yBot);

  const step = (halfW * 2) / scallops;
  for (let i = 0; i < scallops; i++) {
    const xStart = halfW - i * step;
    const xEnd = xStart - step;
    const xMid = (xStart + xEnd) / 2;
    ctx.quadraticCurveTo(xMid, yBot + 6.5, xEnd, yBot);
  }

  ctx.quadraticCurveTo(-halfW * 0.55, (yTop + yBot) * 0.52, 0, yTop);
  ctx.closePath();
}

/** Draw a custom vector holiday ornament (ZERO emojis) hanging cleanly below (x, y) */
export function drawVectorOrnament(
  ctx: CanvasRenderingContext2D,
  ornamentId: OrnamentId,
  x: number,
  y: number,
  scale = 1,
  playerAccent?: string,
  swingRad = 0
): void {
  ctx.save();
  ctx.translate(x, y);
  // Subtle gravity-aligned dangle
  ctx.rotate(swingRad);
  ctx.scale(scale, scale);

  if (ornamentId === "topper") {
    // Brass Star Topper perches atop the spire
    drawStarPath(ctx, 0, -4, 5, 19, 8.2);
    ctx.fillStyle = "#E5B952";
    ctx.fill();
    ctx.lineWidth = 1.6;
    ctx.strokeStyle = "#17302A";
    ctx.stroke();

    // Inner origami paper-cut facet
    drawStarPath(ctx, 0, -4, 5, 10.5, 4.4);
    ctx.fillStyle = "#FCF9F2";
    ctx.globalAlpha = 0.6;
    ctx.fill();
    ctx.globalAlpha = 1;

    // Brass center jewel
    ctx.beginPath();
    ctx.arc(0, -4, 2.8, 0, Math.PI * 2);
    ctx.fillStyle = "#C84630";
    ctx.fill();

    ctx.restore();
    return;
  }

  // Brass hanging thread & eyelet
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(0, 6);
  ctx.strokeStyle = "#C89B3C";
  ctx.lineWidth = 1.5;
  ctx.stroke();

  if (ornamentId === "paper_star") {
    // Folded Nordic Juleklip parchment star
    drawStarPath(ctx, 0, 16, 6, 11.5, 5.2);
    ctx.fillStyle = "#FCF9F2";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#17302A";
    ctx.stroke();

    // Fold lines
    ctx.beginPath();
    for (let i = 0; i < 6; i++) {
      const a = (i * Math.PI) / 3 - Math.PI / 2;
      ctx.moveTo(0, 16);
      ctx.lineTo(Math.cos(a) * 10.5, 16 + Math.sin(a) * 10.5);
    }
    ctx.strokeStyle = "rgba(200, 155, 60, 0.55)";
    ctx.lineWidth = 0.9;
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(0, 16, 2.3, 0, Math.PI * 2);
    ctx.fillStyle = playerAccent ?? "#C89B3C";
    ctx.fill();
  } else if (ornamentId === "glass_bauble") {
    // Brass crown cap
    ctx.fillStyle = "#C89B3C";
    ctx.fillRect(-3.5, 5, 7, 3.5);
    ctx.strokeStyle = "#17302A";
    ctx.lineWidth = 1.1;
    ctx.strokeRect(-3.5, 5, 7, 3.5);

    // Blown-glass sphere
    ctx.beginPath();
    ctx.arc(0, 17, 10, 0, Math.PI * 2);
    ctx.fillStyle = playerAccent ?? "#C84630";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#17302A";
    ctx.stroke();

    // Decorative cream waist band
    ctx.beginPath();
    ctx.moveTo(-9.2, 17);
    ctx.quadraticCurveTo(0, 20.5, 9.2, 17);
    ctx.strokeStyle = "rgba(252, 249, 242, 0.72)";
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Crisp glass sheen crescent
    ctx.beginPath();
    ctx.arc(-3.5, 13.2, 2.8, Math.PI * 0.9, Math.PI * 1.65);
    ctx.strokeStyle = "#FCF9F2";
    ctx.lineWidth = 1.8;
    ctx.lineCap = "round";
    ctx.stroke();
  } else if (ornamentId === "copper_bell") {
    // Twisted brass/copper bell silhouette
    ctx.beginPath();
    ctx.moveTo(-4, 7);
    ctx.quadraticCurveTo(-9, 13, -10.5, 22);
    ctx.lineTo(10.5, 22);
    ctx.quadraticCurveTo(9, 13, 4, 7);
    ctx.closePath();
    ctx.fillStyle = "#C89B3C";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#17302A";
    ctx.stroke();

    // Bell inner highlight
    ctx.beginPath();
    ctx.moveTo(-2, 9);
    ctx.quadraticCurveTo(-5, 14, -5.8, 20);
    ctx.strokeStyle = "#F3E6C4";
    ctx.lineWidth = 1.6;
    ctx.lineCap = "round";
    ctx.stroke();

    // Clapper bead
    ctx.beginPath();
    ctx.arc(0, 23.5, 2.7, 0, Math.PI * 2);
    ctx.fillStyle = "#8C5A2B";
    ctx.fill();
    ctx.strokeStyle = "#17302A";
    ctx.lineWidth = 1.1;
    ctx.stroke();
  } else if (ornamentId === "glass_pickle") {
    // Heirloom Glass Pickle
    ctx.save();
    ctx.translate(0, 17);
    ctx.rotate(-0.18);
    ctx.beginPath();
    ctx.ellipse(0, 0, 5.8, 11.5, 0, 0, Math.PI * 2);
    ctx.fillStyle = "#3E8B5B";
    ctx.fill();
    ctx.lineWidth = 1.4;
    ctx.strokeStyle = "#17302A";
    ctx.stroke();

    // Pickle ridges & glass shine
    ctx.fillStyle = "#76BD88";
    ctx.beginPath();
    ctx.arc(-1.8, -4.5, 1.3, 0, Math.PI * 2);
    ctx.arc(1.6, 0.8, 1.3, 0, Math.PI * 2);
    ctx.arc(-1.4, 5.2, 1.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(-2.5, -6.5);
    ctx.quadraticCurveTo(-3.6, 0, -2.2, 5.5);
    ctx.strokeStyle = "rgba(252, 249, 242, 0.7)";
    ctx.lineWidth = 1.3;
    ctx.lineCap = "round";
    ctx.stroke();
    ctx.restore();
  } else if (ornamentId === "nutcracker") {
    // Cast-Iron Nutcracker (hefty rectangular silhouette with brass trim)
    // Hat
    ctx.fillStyle = "#17302A";
    ctx.beginPath();
    ctx.roundRect(-6.5, 5, 13, 6.5, 1.5);
    ctx.fill();
    ctx.strokeStyle = "#17302A";
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Face
    ctx.fillStyle = "#E8CEAA";
    ctx.fillRect(-5.5, 11.5, 11, 5.5);
    ctx.strokeRect(-5.5, 11.5, 11, 5.5);

    // Eyes & mustache
    ctx.fillStyle = "#17302A";
    ctx.fillRect(-3.2, 13, 1.6, 1.6);
    ctx.fillRect(1.6, 13, 1.6, 1.6);
    ctx.fillStyle = "#FCF9F2";
    ctx.fillRect(-4.2, 15.2, 8.4, 1.6);

    // Cast-iron crimson tunic
    ctx.fillStyle = "#C84630";
    ctx.beginPath();
    ctx.roundRect(-7, 17, 14, 11.5, 2);
    ctx.fill();
    ctx.strokeStyle = "#17302A";
    ctx.lineWidth = 1.4;
    ctx.stroke();

    // Brass belt & buttons
    ctx.fillStyle = "#C89B3C";
    ctx.fillRect(-7, 22, 14, 2.4);
    ctx.beginPath();
    ctx.arc(0, 19.4, 1.3, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

export function drawStarPath(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  spikes: number,
  outerR: number,
  innerR: number
): void {
  let rot = (Math.PI / 2) * 3;
  const step = Math.PI / spikes;
  ctx.beginPath();
  ctx.moveTo(cx, cy - outerR);
  for (let i = 0; i < spikes; i++) {
    ctx.lineTo(cx + Math.cos(rot) * outerR, cy + Math.sin(rot) * outerR);
    rot += step;
    ctx.lineTo(cx + Math.cos(rot) * innerR, cy + Math.sin(rot) * innerR);
    rot += step;
  }
  ctx.closePath();
}

function fitMittenLabel(
  ctx: CanvasRenderingContext2D,
  rawName: string,
  isSelf: boolean,
  maxWidth: number
): string {
  const trimmed = rawName.trim() || "Player";
  const suffix =
    isSelf && trimmed.toLowerCase() !== "you" ? " (You)" : "";
  const full = `${trimmed}${suffix}`;
  if (ctx.measureText(full).width <= maxWidth) return full;

  const ellipsis = "…";
  let lo = 1;
  let hi = trimmed.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    const candidate = `${trimmed.slice(0, mid).trimEnd()}${ellipsis}${suffix}`;
    if (ctx.measureText(candidate).width <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return `${trimmed.slice(0, lo).trimEnd()}${ellipsis}${suffix}`;
}

/** Draw a Scandinavian knitted mitten cursor + name pill on canvas */
export function drawMittenCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  color: string,
  pattern: MittenPattern,
  name: string,
  isSelf: boolean,
  canvasWidth?: number
): void {
  ctx.save();
  ctx.translate(x, y);

  // Soft shadow
  ctx.save();
  ctx.translate(1.5, 2.5);
  traceMittenPath(ctx);
  ctx.fillStyle = "rgba(23, 48, 42, 0.16)";
  ctx.fill();
  ctx.restore();

  // Mitten body
  traceMittenPath(ctx);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.lineWidth = 1.6;
  ctx.strokeStyle = "#17302A";
  ctx.stroke();

  // Knit pattern inside mitten
  ctx.fillStyle = "#FCF9F2";
  if (pattern === "nordic_dot") {
    ctx.beginPath();
    ctx.arc(-2, -1, 1.6, 0, Math.PI * 2);
    ctx.arc(3, -1, 1.6, 0, Math.PI * 2);
    ctx.arc(0.5, -5.5, 1.6, 0, Math.PI * 2);
    ctx.fill();
  } else if (pattern === "stripe") {
    ctx.fillRect(-5.5, -3.5, 11, 2.2);
    ctx.fillRect(-5, 0.5, 10, 1.8);
  } else if (pattern === "snowflake") {
    ctx.strokeStyle = "#FCF9F2";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(0, -6.5);
    ctx.lineTo(0, 1.5);
    ctx.moveTo(-4, -2.5);
    ctx.lineTo(4, -2.5);
    ctx.stroke();
  } else {
    // cable knit
    ctx.strokeStyle = "#FCF9F2";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(-2.5, -6);
    ctx.quadraticCurveTo(2.5, -2.5, -2.5, 1);
    ctx.stroke();
  }

  // Ribbed cream cuff
  ctx.fillStyle = "#FCF9F2";
  ctx.beginPath();
  ctx.roundRect(-6.5, 4.5, 13, 4.5, 2);
  ctx.fill();
  ctx.strokeStyle = "#17302A";
  ctx.lineWidth = 1.3;
  ctx.stroke();

  // Crisp name pill beside mitten (truncated cleanly & flipped left near right canvas edge)
  ctx.font = '600 11px "Plus Jakarta Sans", sans-serif';
  const label = fitMittenLabel(ctx, name, isSelf, 98);
  const tw = ctx.measureText(label).width;
  const pw = tw + 14;
  const ph = 20;
  let px = 14;
  if (canvasWidth !== undefined && x + px + pw > canvasWidth - 8) {
    px = -(14 + pw);
    if (x + px < 8) {
      px = 8 - x;
    }
  }
  const py = -10;

  ctx.beginPath();
  ctx.roundRect(px, py, pw, ph, 10);
  ctx.fillStyle = isSelf ? "#17302A" : "#FCF9F2";
  ctx.fill();
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = isSelf ? "#17302A" : "rgba(23, 48, 42, 0.25)";
  ctx.stroke();

  ctx.fillStyle = isSelf ? "#F6F1E7" : "#17302A";
  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillText(label, px + 7, py + ph / 2 + 0.5);

  ctx.restore();
}

function traceMittenPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  ctx.moveTo(-6, 5);
  ctx.lineTo(-6, -4);
  ctx.arc(0, -4, 6, Math.PI, 0, false);
  ctx.lineTo(6, -1);
  // Thumb jutting right
  ctx.quadraticCurveTo(11, -3, 10.5, 1.5);
  ctx.quadraticCurveTo(10, 4.5, 6, 4.5);
  ctx.lineTo(6, 5);
  ctx.closePath();
}
