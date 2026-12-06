# TIPSY PINE — Anti-Slop Design System (`design.md`)

## 1. Aesthetic Direction: Nordic Mid-Century Paper-Cut & Brass (*Juleklip* × *The New Yorker*)
Warm, tactile, print-editorial Scandinavian holiday tabletop craft. Think Scandinavian screenprint poster meets precision brass instrument.
- **Strictly Forbidden (Anti-Slop Guardrails):**
  - Zero neon glows, zero generic `#FF0000` / `#00FF00` Christmas gradients, zero dark-mode cyberpunk glassmorphism, zero stock clipart/emojis inside game canvas.
  - Max 1 deep-pine accent surface per viewport; primary canvas stays warm parchment paper.
  - Crisp `1px` hairline ink borders and subtle letterpress offset shadows (`0 2px 0 rgba(23,48,42,0.12)`) — never muddy blur shadows.

## 2. Color System (Exact Hex Tokens)
- **Canvas & Surfaces:**
  - `--bg-parchment`: `#F6F1E7` (Primary warm cotton paper background)
  - `--bg-card`: `#FCF9F2` (Elevated editorial card / velvet tray surface)
  - `--bg-parchment-deep`: `#EBE3D3` (Recessed track / scoreboard stripe / brass gauge well)
  - `--bg-pine-ink`: `#17302A` (Hero dark Nordic pine surface for primary CTAs, Telemetry drawer, Polaroid dark badge)
  - `--bg-pine-mid`: `#23473D` (Secondary spruce bough fill)
- **Ink Hierarchy:**
  - `--ink-primary`: `#17302A` (Primary headlines & body)
  - `--ink-secondary`: `#475D56` (Subtitles, labels, metadata)
  - `--ink-muted`: `#7A8A83` (Captions, inactive slots)
  - `--ink-on-dark`: `#F6F1E7` (Text on `#17302A` pine surfaces)
- **Accents & Semantic Status:**
  - `--brass`: `#C89B3C` (Burnished brass — Tilt-o-Meter needle, branch hook eyelets, topper, 2x rush badge)
  - `--brass-soft`: `#F3E6C4` (Soft warm highlight for active hook ring / multiplier badge)
  - `--lingonberry`: `#C84630` (Lingonberry vermilion — Danger Zone `±22°`, TIMBER alert, cast-iron weight badge)
  - `--birch`: `#D8B994` (Warm birch wood — tree stand, tabletop rail)
  - `--spruce-live`: `#2E7D5B` (Live WebSocket `WS ●` indicator & healthy RTT pill)

## 3. Typography
- **Display / Editorial Titles:** `Fraunces` (optical serif, weights `500`–`700`, tight tracking `-0.02em`) — for *TIPSY PINE*, round verdicts (`STILL STANDING!`, `TIMBER!`), and Polaroid captions.
- **UI / Controls:** `Plus Jakarta Sans` (weights `400`, `500`, `600`, `700`) — crisp, legible buttons, player pills, and ornament labels.
- **Numeric / Telemetry:** `JetBrains Mono` (`font-variant-numeric: tabular-nums`, weight `500`–`600`) — live trunk angle (`+14.2°`), match timer (`00:42`), score counters, `30Hz` tick rate, `14ms` WebSocket RTT, room code (`PINE`).
- **Weight Discipline:** Keep hero numerals at `500`–`600` weight; avoid over-bolded text blocks.

## 4. Layout, Spacing & Grid
- **Base Unit:** `4px` (`8 / 12 / 16 / 24 / 32px` scale).
- **Desktop (`1440×900` & `1024×800`):** Single-screen zero-scroll arena (`100dvh`) with:
  - **Top Utility Bar (`56px`):** Brand mark (`TIPSY PINE`), Match Timer + Phase Pill (`Solstice Rush 2×`), Room Code + `Open 2nd Player Tab` action, Audio Mute toggle, and **Netlify Server Live** pill (`WS ● 14ms · 30Hz`).
  - **Main 3-Zone Bento Arena:**
    - **Left Rail (`240px`, collapsible on mobile):** Live Leaderboard (4 knitted-mitten avatars + scores + crown/status), Active Hazard feed (Porch Draft / Barnaby the Cat), and 4 one-tap Table-Talk Reaction pills.
    - **Center Stage (Fluid, ~62% width):** Full-height illustrated Nordic Pine Canvas with antique semicircular **Brass Tilt-o-Meter** (`-30°` to `+30°` with `±22°` lingonberry danger arcs) anchored at top-center, discrete glowing brass branch hooks, live swaying mittens, and bottom **3-Slot Velvet Ornament Tray**.
    - **Right Rail (`260px`, drawer on mobile):** Expandable **Netlify Server Live Telemetry** inspector (`WS state`, `RTT ms`, `Tick #seq`, `Active Rooms`, `Server θ / ω`, `1012 Reconnect` indicator) + mini **Live Forest Keepsake Strip**.
- **Radii:** Shell/cards `16px`, ornament cards `12px`, pills/buttons `9999px` (full pill), Polaroid frame `4px` with thick bottom paper margin.
- **Borders:** `1px solid rgba(23, 48, 42, 0.14)` on all parchment cards; `1.5px solid #C89B3C` on active/selected ornament or brass hook.
