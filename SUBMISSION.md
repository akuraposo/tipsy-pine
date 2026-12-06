# Netlify Unwrapped 2026 submission copy

Paste-ready fields for `https://www.netlify.com/unwrapped/submit/`.

## Portal form fields

### App name
```text
Tipsy Pine
```

### One-line description
```text
A 4-player real-time holiday tree-decorating physics game where weighted ornaments, wind gusts, and Barnaby the Cat push a swaying Nordic pine toward a 30-degree collapse.
```

### Track
```text
Track 1: Holiday Games
```

### Featured Netlify primitive
```text
Netlify Server
```

### One-line explanation of how Netlify Server is used
```text
netlify/server/index.ts runs on @netlify/server v0.1.6 (scale: { max: 1 }, upgradeWebSocket, getWebSockets, onStart, onHealthCheck, and onShutdown code 1012 0ms reconnect) to host 30Hz WebSocket rooms with server-authoritative torque physics, atomic 19-hook locking, in-process bots, and an in-memory Polaroid gallery.
```

### Links
- Live Netlify URL: `https://tipsy-pine-game.netlify.app`
- Public GitHub repo: `https://github.com/akuraposo/tipsy-pine`
- Netlify team slug: `akuraposo`

## Judge quick-start (under 30 seconds)

```text
1. Open the live URL. Before you click anything, Attract Mode connects over WebSockets to Netlify Server ("Netlify Server Live" pill in the top right) and streams three server-side bots decorating a swaying pine at 30Hz.
2. Click "Play Solo vs 3 Bots" (no login). Pick a 120g Nutcracker or 35g Glass Bauble from the tray and click an upper brass hook: the 30Hz torque solver leans the trunk, shatters glass baubles past ±22°, and runs Porch Drafts (0:40 to 0:34), Barnaby the Cat (0:25, ±0.96 rad/s impulse), and the 2x Solstice Rush + Apex Topper + 0.78 chime sway (0:15).
3. Click "Host Party", then click "Open 2nd Player Tab" (/?join=CODE) and "Start Match Now (Fill with Bots)" (or click "Open 2nd Tab" directly from the top bar in any match). Move both mitten cursors side by side, tap "Barnaby!" under Table Reactions, and click the same hook from both tabs to see the server lock one ornament and bounce the second.
4. Open the "Netlify Server Live" panel to inspect live Tick, RTT / WS, Tilt / Vel, Net Torque, Rooms, onShutdown (1012 Ready), and onHealthCheck (Active · 5s), then finish the 60s round to click "Download Polaroid PNG" and see your tree broadcast to the shared Live Forest Gallery.
```

## Pre-submission compliance check

- [ ] App UI and submission fields are in English.
- [ ] Deployed on a credit-based Netlify plan and publicly accessible without login or paywall through December 31, 2026.
- [ ] `netlify/server/index.ts` is live in production and `npm run verify:server` exits `0`.
- [ ] Deploy freeze: trigger no production deploys after Monday, December 7, 2026 at 11:59pm PT (`Tuesday, December 8, 2026 at 14:59 WIB`) until winners are announced on December 18, 2026.
