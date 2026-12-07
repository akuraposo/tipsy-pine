# Tipsy Pine

Tipsy Pine is a 4-player holiday tree-decorating physics game built for Netlify Unwrapped 2026 (Track 1: Holiday Games). Styled after Nordic paper-cut craft (*Juleklip*) and brass ornaments, players hang weighted ornaments on a shared pine over a 60-second round while keeping the trunk inside its `±30°` tipping limit.

Opening the page connects straight to a live WebSocket room where three server-side bots decorate and sway a tree at `30Hz`. From there, you can play solo against three bots in one click without signing in, or host a 5-character party room to play across browsers and phones.

## How to play

### Controls and audio

Each player has a 3-slot velvet ornament tray, and placed slots refill independently after `1.2s`. Click or tap an ornament in the tray (or press `1`, `2`, `3`, and `T` or `4` for the topper), then click or tap an open brass hook on the tree, or drag the ornament directly onto a hook. Hovering or selecting a hook previews the expected tilt shift before you commit.

Four 1-tap `Table Reactions` buttons (`Timber!`, `Nice save!`, `Barnaby!`, `Too heavy!`) pop speech bubbles (`Timber! 😱`, `Nice save! 👏`, `Barnaby!! 🐈`, `Too heavy! ⚖️`) beside your knitted-mitten cursor on every connected screen. A procedural Web Audio synthesizer (`src/audio/soundEngine.ts`) generates wood creaks pitched to trunk lean past `16°`, glass clinks, brass chimes, shatter bursts, and collapse clatter, with a mute toggle (`M`) in the top bar. Audio stays silent during Attract Mode until your first pointer interaction.

### 19 branch hooks

The pine has 19 fixed brass hook eyelets arranged around the base pivot so ornaments never overlap and simultaneous clicks on the same hook resolve deterministically on the server:

| Tier | Hooks | Score Multiplier | Lever Arm (`r`) | Notes |
| :--- | :--- | :---: | :---: | :--- |
| Tier 1: Lower boughs | `L1a` to `L1c`, `R1a` to `R1c` (6) | `1.0×` | `0.45` | Lowest leverage near the trunk base |
| Tier 2: Mid boughs | `L2a` to `L2c`, `R2a` to `R2c` (6) | `1.5×` | `0.70` | Moderate leverage and point return |
| Tier 3: Upper boughs | `L3a` to `L3b`, `R3a` to `R3b` (4) | `2.0×` | `0.95` | High torque per gram |
| Tier 4: Crown boughs | `L4a`, `R4a` (2) | `3.0×` | `1.20` | Steep leverage near the top |
| Apex spire | `APEX` (1) | Fixed `+200` | `1.45` | Unlocks at `0:15` for the Brass Star Topper only |

### 5 + 1 ornaments

| Ornament | Weight | Base Points | Rule |
| :--- | :---: | :---: | :--- |
| Paper Star | `15g` | `15` | Light counterweight for trimming a dangerous lean |
| Blown-Glass Bauble | `35g` | `35` | Fragile: shatters off the tree if tilt reaches `±22°`, removing its weight and points |
| Twisted Copper Bell | `55g` | `55` | Mid-weight scorer |
| Heirloom Glass Pickle | `25g` | `40` | Pays an extra `+80` Midnight Bonus if the tree survives to `0:00` |
| Cast-Iron Nutcracker | `120g` | `100` | Heavy weight that pulls hard on outer branches |
| Brass Star Topper | `150g` | `200` | Unlocks at `0:15` during Solstice Rush; fits only on `APEX` |

### 60-second round events

Rounds open at `1:00` with calm air while players claim hooks and test the trunk's restoring spring. From `0:40` to `0:34`, a Porch Draft blows laterally (`-1` or `+1`, base torque `0.62`) against the boughs. At `0:25`, Barnaby the Cat leaps onto a lower branch and injects an instant `±0.96 rad/s` angular velocity impulse. At `0:15`, the Solstice Bell starts a `2×` point rush on newly placed standard ornaments, adds rhythmic bell-chime sway (`solsticeSwayTorque = 0.78`), and unlocks `APEX` for the `150g` Brass Star Topper (`Apex Topper`, fixed `+200`).

### Win conditions and the Tree Toppler rule

If the tree stays inside `±30°` through `0:00` (`STILL STANDING!`), every player earns a `+120` survival bonus, surviving Heirloom Glass Pickles add `+80` each, and the highest score wins.

If `|θ|` reaches `30°` (`TIMBER!`), any active player who hung an ornament on the leaning side (or `APEX`) within the last `1.5s` (`45` ticks) gets the Paper Crown of Shame, drops to `0` net points in last place, and forfeits first place to the highest-scoring remaining decorator. When wind or Barnaby pushes the tree past `30°` without a recent placement, the penalty goes to whichever active player hung the most torque on the falling side.

## How Netlify Server runs the game

`netlify/server/index.ts` runs on `@netlify/server` (`v0.1.6`) with `config = { path: ["/api/*"], scale: { max: 1 } }`, pinning in-memory room state and the shared keepsake gallery to a single active instance that scales to zero when idle while static client assets in `dist/` serve from the Netlify CDN.

### WebSocket rooms (`upgradeWebSocket`)

`GET /api/ws` upgrades connections with `upgradeWebSocket(req, { idleTimeout: 30 })`. Query parameters attach browsers to the read-only `ATTRACT` room (`?mode=attract`), start a 1-human + 3-bot round (`?mode=solo`), or host and join cryptographically random 5-character party rooms (`?mode=host`, `?mode=join&code=SB8DY`, or `/?join=SB8DY` on the client; unknown codes return `room_not_found` / close `4004`). Clicking `Open 2nd Player Tab` in the Party Lobby modal (or `Open 2nd Tab` in the top bar) opens a second live socket in the same room; when a human joins an active match that still has bot seats, the server swaps out a bot without restarting the round.

### 30Hz torque solver and atomic hook locking (`netlify/server/physics.ts`)

A persistent `30Hz` (`dt = 1/30`) server interval integrates rotational torque across all active rooms. Starting from bare-pine inertia `baseInertia = 0.44`, each hung ornament adds gravity torque `(weightGrams / 100) * (x * cos(θ) + 0.58 * y * sin(θ))` (`heightGravityFactor = 0.58`) and increases rotational inertia, balanced against trunk spring stiffness (`kTrunk = 6.6`), rotational damping (`damping = 1.3`), Porch Draft wind (`windTorqueMag = 0.62`), Barnaby paw impulses (`catImpulseRadPerSec = 0.96`), and Solstice chime sway (`solsticeSwayTorque = 0.78`). Because the server owns hook state, two players clicking the same eyelet within milliseconds resolve atomically: the first socket locks the hook (`placed`) and the second receives a clean bounce (`slot_rejected`). Crossing `|θ| >= 22°` triggers `shatter` events on every hung Blown-Glass Bauble.

### In-process bots and keepsake gallery (`netlify/server/bots.ts`, `gallery.ts`)

Three bots run inside the server tick loop: Ingrid counter-balances heavy leans, Soren targets high-multiplier upper hooks, and Bramble drops heavy ornaments on wide branches. They drive the `ATTRACT` room and fill open seats in solo and party matches. Finished rounds record a vector Polaroid keepsake (exportable on the client via `Download Polaroid PNG`) into a 16-slot in-memory ring buffer (`GET /api/gallery`), pre-seeded with 3 trees at startup and pushed to connected browsers via `gallery_update` frames (`Live Forest Keepsake Gallery` on the landing screen, `Live Forest` in the telemetry rail, and `Live Forest Gallery` in the end-of-round modal).

### Lifecycle hooks and `1012` reconnects (`onStart`, `onHealthCheck`, `onShutdown`)

`onStart` starts the `30Hz` physics interval and the persistent `ATTRACT` room. `onHealthCheck` runs every 5 seconds, reporting `utilization.game_rooms` alongside `active_rooms`, `active_sockets` (checked against `getWebSockets()`), and `tick_hz`. Matching live metrics appear in the `Netlify Server Live` telemetry panel (`Socket`, `RTT / WS`, `Tick`, `Tilt / Vel`, `Net Torque`, `Rooms`, `onShutdown`, and `onHealthCheck`) via WebSocket `state` frames and `GET /api/telemetry`.

On deploy or server recycle, `onShutdown` stops the tick interval, iterates over `getWebSockets()` to close active sockets with code `1012` (`"Server restarting"`), and awaits `drained`. `src/hooks/useTipsySocket.ts` detects code `1012` and reconnects at `0ms` delay with its `sessionToken` to reclaim its seat, and surfaces a clear retry banner on `1013` (`Server at capacity`, capped at 60 active rooms). Idle rooms with no connected humans pause their `30Hz` simulation immediately and prune after 30 seconds.

## Local development and verification

### Prerequisites

Node.js `22.12+` and `npm` (no API keys, external database, or `.env` file needed).

### Install and run locally

```bash
npm install
```

Run `netlify/server/index.ts` directly with the Netlify CLI:

```bash
npx netlify dev
```

Or run the standalone local Node adapter alongside Vite (`vite.config.ts` proxies `/api` HTTP and WebSocket traffic on port `5173` to `http://127.0.0.1:8889`):

```bash
# Terminal 1: start local HTTP + WebSocket physics server on 127.0.0.1:8889
npx tsx scripts/local-server.ts

# Terminal 2: start Vite frontend on http://localhost:5173
npm run dev
```

### Automated WebSocket and physics verification

`scripts/verify-server.mjs` checks `/api/health`, `/api/telemetry`, and `/api/gallery`, verifies `30Hz` `ATTRACT` broadcasts with monotonic `tickSeq`, hosts a party room with `ping`/`pong` RTT, hot-swaps a second player into a bot seat, confirms atomic `placed` vs `slot_rejected` (`taken` and `1.2s` `cooldown`) contention, checks reaction broadcasts, runs adversarial WebSocket fuzzing (malformed JSON, prototype pollution, XSS name sanitization, and `ATTRACT` join-hijack guard), and smoke-tests `netlify/server/index.ts` (`config.scale.max === 1` and HTTP `426` upgrade guard):

```bash
npm run verify:server
```

Typecheck, lint, and build the production bundle:

```bash
npm run typecheck
npm run lint
npm run build
```

## Deploying to Netlify

`netlify.toml` builds the Vite client to `dist/` (`command = "npm run build"`, `publish = "dist"`), while Netlify packages and deploys `netlify/server/index.ts` for `/api/*` traffic (with `scale: { max: 1 }` for single-instance in-memory room affinity). `netlify.toml` omits a catch-all `/* -> /index.html 200` rewrite so Netlify redirect rules never intercept `/api/ws`, `/api/health`, `/api/telemetry`, or `/api/gallery` before Netlify Server runs; `/` and `/?join=CODE` serve directly from `dist/index.html` on the CDN:

```bash
npx netlify deploy --build --prod
```

## Project structure

```text
├── netlify/
│   └── server/
│       ├── index.ts        # @netlify/server entry (upgradeWebSocket, lifecycle, HTTP routes)
│       ├── physics.ts      # 30Hz inverted-pendulum torque solver and shatter/timber rules
│       ├── rooms.ts        # In-memory room registry, ATTRACT loop, bot seat hot-swap
│       ├── bots.ts         # Ingrid, Soren, and Bramble server-side bot controllers
│       └── gallery.ts      # 16-slot Polaroid keepsake ring buffer in server RAM
├── shared/
│   ├── types.ts            # Shared WebSocket protocol and room state interfaces
│   └── constants.ts        # 19 branch hooks, 5+1 ornaments, physics constants
├── src/
│   ├── App.tsx             # Game shell, keyboard shortcuts, audio hooks, modal routing
│   ├── canvas/             # 2D Nordic paper-cut pine renderer and mitten cursors
│   ├── components/         # TopBar, VelvetTray, TiltMeter, TelemetryDrawer, modals
│   ├── hooks/              # WebSocket client with 1012 0ms reconnect and RTT ping loop
│   ├── audio/              # Procedural Web Audio synthesizer
│   └── utils/              # Inline SVG QR generator and Polaroid PNG export helpers
├── scripts/
│   ├── local-server.ts     # Local Node HTTP+WS dev adapter wrapping server logic
│   └── verify-server.mjs   # Automated 2-client WebSocket and hook contention test suite
└── netlify.toml            # Netlify build and publish config
```
