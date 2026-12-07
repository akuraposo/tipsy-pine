# Tipsy Pine: 70-second demo script

- Target runtime: 68 to 72 seconds (`1920x1080`, 60fps)
- Spoken word count: 182 words (~156 WPM conversational pace)
- Audio mix: voiceover at `0 dB`, procedural Web Audio SFX (wood creaks, brass chimes, glass shatter, Solstice bell) ducked to `-16 dB`

## Storyboard and voiceover

| Time | On-screen action | Voiceover |
| :--- | :--- | :--- |
| `0:00 - 0:09` (9s) | Load the URL in a clean browser window. Before moving the mouse, frame the green `Netlify Server Live` (`30Hz`) pill in the top bar while three knitted-mitten bot cursors hang ornaments on the swaying pine in Attract Mode. | "Open Tipsy Pine and the browser connects straight to Netlify Server over WebSockets, where three bots are already decorating a swaying pine at thirty hertz." |
| `0:09 - 0:21` (12s) | Click `Play Solo vs 3 Bots`. Match begins immediately alongside Ingrid, Soren, and Bramble. Select a `120g` `Nutcracker` from the 3-slot tray, preview the tilt delta on a `3×` crown hook (`L4a` or `R4a`), and hang it as the trunk leans right. | "Click Play Solo vs Three Bots to start a sixty-second match with no login. Hang a hundred-and-twenty-gram Nutcracker on a three-times crown hook, and the server's torque solver leans the whole trunk." |
| `0:21 - 0:35` (14s) | At `0:25`, Barnaby leaps onto a lower branch (`±0.96 rad/s` impulse). The tilt meter crosses `±22°` into the red zone and hung Blown-Glass Baubles shatter off the boughs. At `0:15`, the Solstice Bell rings (`2×` Rush + `0.78` chime sway) and the `150g` `Apex Topper` unlocks on `APEX`. | "At twenty-five seconds, Barnaby the Cat bats a lower bough. Past twenty-two degrees, glass baubles shatter off the tree. Past thirty, the culprit gets zero points and the Paper Crown of Shame." |
| `0:35 - 0:50` (15s) | Click `Host Party`, click `Open 2nd Player Tab` (`/?join=CODE`), tile both windows side by side, and click `Start Match Now (Fill with Bots)`. Move both mitten cursors at `20Hz`, tap `Barnaby!` under `Table Reactions` (spawning a crisp `"Barnaby!!"` canvas bubble), and click the same brass hook in both tabs at once so one ornament locks (`placed`) and the other bounces (`slot_rejected`). | "Click Host Party and open a second player tab to run multiplayer side by side. Mitten cursors and reaction bubbles sync live, and clicking the same hook from both tabs locks the first ornament and bounces the second." |
| `0:50 - 1:01` (11s) | Open the `Netlify Server Live` telemetry panel showing `Socket` (`WS Connected`), `RTT / WS`, `Tick`, `Tilt / Vel`, `Net Torque`, `Rooms`, `onShutdown` (`1012 Ready`), and `onHealthCheck` (`Active · 5s`). Cut briefly to `netlify/server/index.ts` (`@netlify/server` `v0.1.6`, `scale: { max: 1 }`, `upgradeWebSocket`, `onHealthCheck`, `onShutdown` code `1012`). | "The Netlify Server Live panel shows the tick counter, round-trip latency, and room count from `@netlify/server`, backed by `upgradeWebSocket`, five-second health checks, and code `1012` reconnects." |
| `1:01 - 1:10` (9s) | Clock reaches `0:00` (`STILL STANDING!` with the Brass Star Topper on `APEX`). Click `Download Polaroid PNG` on the keepsake card and show the tree appearing in the `Live Forest Gallery` strip at the bottom. | "Hold the tree upright through the final Solstice Rush to download a Polaroid PNG and post your tree to the shared Live Forest Gallery." |

## Continuous voiceover script

> Open Tipsy Pine and the browser connects straight to Netlify Server over WebSockets, where three bots are already decorating a swaying pine at thirty hertz.
>
> Click Play Solo vs Three Bots to start a sixty-second match with no login. Hang a hundred-and-twenty-gram Nutcracker on a three-times crown hook, and the server's torque solver leans the whole trunk.
>
> At twenty-five seconds, Barnaby the Cat bats a lower bough. Past twenty-two degrees, glass baubles shatter off the tree. Past thirty, the culprit gets zero points and the Paper Crown of Shame.
>
> Click Host Party and open a second player tab to run multiplayer side by side. Mitten cursors and reaction bubbles sync live, and clicking the same hook from both tabs locks the first ornament and bounces the second.
>
> The Netlify Server Live panel shows the tick counter, round-trip latency, and room count from `@netlify/server`, backed by `upgradeWebSocket`, five-second health checks, and code `1012` reconnects.
>
> Hold the tree upright through the final Solstice Rush to download a Polaroid PNG and post your tree to the shared Live Forest Gallery.
