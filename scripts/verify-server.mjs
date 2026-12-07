import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";
import WebSocket from "ws";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, "..");
const tsxCli = path.join(rootDir, "node_modules", "tsx", "dist", "cli.mjs");
const localServerScript = path.join(rootDir, "scripts", "local-server.ts");

const PORT = 18889;
const BASE_HTTP = `http://127.0.0.1:${PORT}`;
const BASE_WS = `ws://127.0.0.1:${PORT}/api/ws`;

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForHealth(timeoutMs = 8000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${BASE_HTTP}/api/health`);
      if (res.ok) {
        return await res.json();
      }
    } catch {
      // retry
    }
    await delay(100);
  }
  throw new Error("Timed out waiting for local-server /api/health");
}

function connectWs(query) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(`${BASE_WS}?${query}`);
    const messages = [];
    const listeners = new Set();

    ws.on("message", (raw) => {
      const msg = JSON.parse(raw.toString());
      messages.push(msg);
      for (const fn of listeners) fn(msg);
    });

    let closedCode = null;
    const closeListeners = new Set();
    ws.on("close", (code) => {
      closedCode = code;
      for (const fn of closeListeners) fn(code);
      closeListeners.clear();
    });

    ws.on("open", () => {
      resolve({
        ws,
        messages,
        waitFor(predicate, timeoutMs = 4000) {
          const existing = messages.find(predicate);
          if (existing) return Promise.resolve(existing);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              listeners.delete(onMsg);
              rej(new Error("Timed out waiting for WebSocket message"));
            }, timeoutMs);
            function onMsg(msg) {
              if (predicate(msg)) {
                clearTimeout(timer);
                listeners.delete(onMsg);
                res(msg);
              }
            }
            listeners.add(onMsg);
          });
        },
        waitForClose(timeoutMs = 4000) {
          if (closedCode !== null) return Promise.resolve(closedCode);
          return new Promise((res, rej) => {
            const timer = setTimeout(() => {
              closeListeners.delete(onClose);
              rej(new Error("Timed out waiting for WebSocket close"));
            }, timeoutMs);
            function onClose(code) {
              clearTimeout(timer);
              res(code);
            }
            closeListeners.add(onClose);
          });
        },
        send(obj) {
          ws.send(JSON.stringify(obj));
        },
        close() {
          return new Promise((res) => {
            if (ws.readyState === WebSocket.CLOSED) return res();
            ws.once("close", res);
            ws.close();
          });
        },
      });
    });

    ws.on("error", reject);
  });
}

async function main() {
  const serverProc = spawn(process.execPath, [tsxCli, localServerScript], {
    cwd: rootDir,
    env: { ...process.env, PORT: String(PORT), HOST: "127.0.0.1" },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stderr = "";
  serverProc.stderr.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    // 1. HTTP Health, Telemetry, Gallery
    const health = await waitForHealth();
    assert.equal(health.ok, true);
    assert.equal(health.service, "tipsy-pine-server");
    assert.equal(health.tickHz, 30);
    assert.ok(health.activeRooms >= 1, "Expected ATTRACT room active");
    console.log("✓ GET /api/health", health);

    const telRes = await fetch(`${BASE_HTTP}/api/telemetry`);
    assert.equal(telRes.status, 200);
    const telemetry = await telRes.json();
    assert.equal(telemetry.tickHz, 30);
    assert.equal(telemetry.rooms, undefined);
    assert.equal("rooms" in telemetry, false);
    assert.ok(!JSON.stringify(telemetry).includes("ATTRACT"));
    for (const key of [
      "uptimeSec",
      "activeRooms",
      "activeSockets",
      "totalMatchesCompleted",
      "totalOrnamentsHung",
      "tickHz",
      "memoryRssMb",
    ]) {
      assert.equal(typeof telemetry[key], "number", `Expected ${key} to be number`);
    }
    console.log("✓ GET /api/telemetry is O(1) with zero room codes leaked");

    const galRes = await fetch(`${BASE_HTTP}/api/gallery`);
    assert.equal(galRes.status, 200);
    const gallery = await galRes.json();
    assert.ok(Array.isArray(gallery.items));
    assert.ok(gallery.items.length >= 3, "Expected 3 pre-seeded gallery trees");
    const seedCodes = gallery.items.filter((i) => i.isSeed).map((i) => i.roomCode);
    assert.deepEqual(seedCodes, ["EX-01", "EX-02", "EX-03"]);
    console.log("✓ GET /api/gallery (seed items:", seedCodes.join(", "), ")");

    // 2. Attract mode 30Hz state stream
    const attract = await connectWs("mode=attract");
    const attractWelcome = await attract.waitFor((m) => m.type === "welcome");
    assert.equal(attractWelcome.roomCode, "ATTRACT");
    assert.equal(attractWelcome.mode, "attract");
    await delay(550);
    const attractStates = attract.messages.filter((m) => m.type === "state");
    assert.ok(
      attractStates.length >= 10,
      `Expected >=10 30Hz state frames in 550ms, got ${attractStates.length}`
    );
    for (let i = 0; i < attractStates.length; i++) {
      assert.equal(attractStates[i].telemetry.rooms, undefined);
      assert.equal("rooms" in attractStates[i].telemetry, false);
      if (i > 0) {
        assert.ok(
          attractStates[i].tickSeq > attractStates[i - 1].tickSeq,
          "Expected strictly monotonic tickSeq"
        );
      }
    }
    await attract.close();
    console.log(
      `✓ Attract Mode 30Hz WS stream (${attractStates.length} monotonic ticks, O(1) telemetry)`
    );

    // 3. Host Party Room + 5-char unpredictable code + Ping/Pong + Start Match
    const host = await connectWs("mode=host&name=Matt");
    const hostWelcome = await host.waitFor((m) => m.type === "welcome");
    assert.equal(hostWelcome.isHost, true);
    assert.equal(hostWelcome.mode, "party");
    const roomCode = hostWelcome.roomCode;
    assert.equal(roomCode.length, 5);
    assert.match(roomCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
    assert.notEqual(roomCode, "ATTRACT");

    const host2 = await connectWs("mode=host&name=Control");
    const host2Welcome = await host2.waitFor((m) => m.type === "welcome");
    assert.match(host2Welcome.roomCode, /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{5}$/);
    assert.notEqual(host2Welcome.roomCode, roomCode);
    await host2.close();

    const pingTs = Date.now();
    host.send({ type: "ping", clientTs: pingTs });
    const pong = await host.waitFor((m) => m.type === "pong");
    assert.equal(pong.clientTs, pingTs);
    assert.ok(typeof pong.serverTs === "number");
    console.log(`✓ Party room ${roomCode} hosted + ping/pong RTT verified`);

    host.send({ type: "start_match" });
    const playingState = await host.waitFor(
      (m) => m.type === "state" && m.room.phase === "playing"
    );
    assert.equal(playingState.room.players.length, 4);
    console.log("✓ Match started with 1 human + 3 bots");

    // 4. 2nd Player Tab Hot-Swap Join + Atomic Hook Contention
    const guest = await connectWs(`mode=join&code=${roomCode}&name=Wade`);
    const guestWelcome = await guest.waitFor((m) => m.type === "welcome");
    assert.equal(guestWelcome.roomCode, roomCode);
    assert.equal(guestWelcome.isHost, false);

    const joinedState = await guest.waitFor(
      (m) =>
        m.type === "state" &&
        m.room.players.filter((p) => !p.isBot).length === 2
    );
    assert.equal(joinedState.room.players.length, 4);
    console.log("✓ 2nd player hot-swapped bot seat in active match");

    // Simultaneous double-click contention on hook L1a
    const hostOffset = host.messages.length;
    const guestOffset = guest.messages.length;
    host.send({ type: "place_ornament", slotIndex: 0, hookId: "L1a" });
    guest.send({ type: "place_ornament", slotIndex: 0, hookId: "L1a" });

    const [hostPlaced, rejectedMsg] = await Promise.all([
      host.waitFor(
        (m) =>
          host.messages.indexOf(m) >= hostOffset &&
          m.type === "event" &&
          m.event.kind === "placed" &&
          m.event.hookId === "L1a"
      ),
      Promise.race([
        host.waitFor(
          (m) =>
            host.messages.indexOf(m) >= hostOffset &&
            m.type === "event" &&
            m.event.kind === "slot_rejected" &&
            m.event.hookId === "L1a"
        ),
        guest.waitFor(
          (m) =>
            guest.messages.indexOf(m) >= guestOffset &&
            m.type === "event" &&
            m.event.kind === "slot_rejected" &&
            m.event.hookId === "L1a"
        ),
      ]),
    ]);

    assert.equal(hostPlaced.event.kind, "placed");
    assert.equal(rejectedMsg.event.kind, "slot_rejected");
    assert.equal(rejectedMsg.event.reason, "taken");
    console.log("✓ Atomic hook contention verified (1 placed, 1 slot_rejected: taken)");

    // Cooldown rejection check on slot 0 for the winner
    const winnerClient =
      hostPlaced.event.playerId === hostWelcome.playerId ? host : guest;
    const prevCount = winnerClient.messages.length;
    winnerClient.send({ type: "place_ornament", slotIndex: 0, hookId: "R1a" });
    const cooldownMsg = await winnerClient.waitFor(
      (m) =>
        winnerClient.messages.indexOf(m) >= prevCount &&
        m.type === "event" &&
        m.event.kind === "slot_rejected" &&
        m.event.hookId === "R1a"
    );
    assert.equal(cooldownMsg.event.reason, "cooldown");
    console.log("✓ 1.2s tray slot cooldown rejection verified");

    // 5. Reaction broadcast check
    guest.send({ type: "react", reaction: "nice_save" });
    const reactMsg = await host.waitFor(
      (m) => m.type === "event" && m.event.kind === "reaction"
    );
    assert.ok(reactMsg.event.text.includes("Nice save"));
    console.log("✓ Reaction event broadcast verified");

    // 6. Adversarial input hardening: malformed JSON, prototype pollution, non-string name, XSS, ATTRACT guard
    guest.ws.send("{not-valid-json");
    guest.send({ type: "set_name", name: { bad: true } });
    guest.send({ type: "react", reaction: "toString" });
    guest.send({ type: "place_ornament", slotIndex: 0, hookId: "__proto__" });
    guest.send({ type: "place_ornament", slotIndex: 0, hookId: "APEX" });

    const xssOffset = guest.messages.length;
    guest.send({ type: "set_name", name: "<script>alert(1)</script> Astrid" });

    const pingCheckTs = Date.now();
    guest.send({ type: "ping", clientTs: pingCheckTs });
    const postFuzzPong = await guest.waitFor(
      (m) => m.type === "pong" && m.clientTs === pingCheckTs
    );
    assert.equal(postFuzzPong.clientTs, pingCheckTs);

    const xssCheckState = await guest.waitFor(
      (m) =>
        guest.messages.indexOf(m) >= xssOffset &&
        m.type === "state" &&
        m.room.players.some(
          (p) => p.id === guestWelcome.playerId && p.name !== "Wade"
        )
    );
    const updatedGuest = xssCheckState.room.players.find(
      (p) => p.id === guestWelcome.playerId
    );
    assert.ok(updatedGuest);
    assert.equal(updatedGuest.name, "scriptalert1scri");
    assert.ok(!/[<>"'&]/.test(updatedGuest.name));
    console.log("✓ Adversarial WS fuzzing & XSS name sanitization verified:", updatedGuest.name);

    const attractHijack = await connectWs("mode=join&code=ATTRACT&name=Hijacker");
    const hijackErr = await attractHijack.waitFor((m) => m.type === "error");
    assert.equal(hijackErr.code, "room_not_found");
    const hijackCloseCode = await attractHijack.waitForClose();
    assert.equal(hijackCloseCode, 4004);
    console.log("✓ ATTRACT room join-hijack guard verified (4004 room_not_found)");

    await Promise.all([host.close(), guest.close()]);

    // 6b. Mid-match 6s disconnect bot backfill check
    const bfHost = await connectWs("mode=host&name=HostA");
    const bfHostWelcome = await bfHost.waitFor((m) => m.type === "welcome");
    const bfGuest = await connectWs(`mode=join&code=${bfHostWelcome.roomCode}&name=GuestB`);
    await bfGuest.waitFor((m) => m.type === "welcome");
    bfHost.send({ type: "start_match" });
    await bfHost.waitFor(
      (m) =>
        m.type === "state" &&
        m.room.phase === "playing" &&
        m.room.players.filter((p) => !p.isBot).length === 2
    );
    await bfGuest.close();
    const backfilledState = await bfHost.waitFor(
      (m) =>
        m.type === "state" &&
        m.room.phase === "playing" &&
        m.room.players.filter((p) => !p.isBot).length === 1 &&
        m.room.players.filter((p) => p.isBot).length === 3,
      8000
    );
    assert.equal(backfilledState.room.players.length, 4);
    await bfHost.close();
    console.log("✓ Mid-match 6s disconnect bot backfill verified");

    // 7. Reconnect with sessionToken + ZZZZ non-existent code + stale token guard + 2-human bot color uniqueness
    const reconnectToken = "verify-token-1012-reattach";
    const solo1 = await connectWs(`mode=solo&name=Tester&token=${reconnectToken}`);
    const solo1Welcome = await solo1.waitFor((m) => m.type === "welcome");
    assert.equal(solo1Welcome.mode, "solo");
    assert.equal(solo1Welcome.isHost, true);
    assert.equal(solo1Welcome.roomCode.length, 5);
    assert.match(solo1Welcome.roomCode, /^S[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/);
    await solo1.close();

    const soloReattach = await connectWs(
      `mode=join&code=${solo1Welcome.roomCode}&name=Tester&token=${reconnectToken}`
    );
    const reattachWelcome = await soloReattach.waitFor((m) => m.type === "welcome");
    assert.equal(reattachWelcome.roomCode, solo1Welcome.roomCode);
    assert.equal(reattachWelcome.playerId, solo1Welcome.playerId);
    assert.equal(reattachWelcome.mode, "solo");
    assert.equal(reattachWelcome.isHost, true);
    await soloReattach.close();
    console.log("✓ 1012/reconnect sessionToken re-attachment verified");

    // Switching back to attract clears stale token mapping; invalid code doesn't teleport back to old solo room
    const backAttract = await connectWs(`mode=attract&token=${reconnectToken}`);
    await backAttract.waitFor((m) => m.type === "welcome");
    await backAttract.close();

    const invalidJoin = await connectWs(`mode=join&code=---&name=Tester&token=${reconnectToken}`);
    const invalidErr = await invalidJoin.waitFor((m) => m.type === "error");
    assert.equal(invalidErr.code, "room_not_found");
    assert.equal(await invalidJoin.waitForClose(), 4004);

    const shortCodeJoin = await connectWs("mode=join&code=AB&name=Shorty");
    const shortErr = await shortCodeJoin.waitFor((m) => m.type === "error");
    assert.equal(shortErr.code, "room_not_found");
    assert.equal(await shortCodeJoin.waitForClose(), 4004);

    // Non-existent room code (ZZZZ) cleanly rejects with room_not_found (4004) instead of silently creating a room
    const zzzzJoin = await connectWs("mode=join&code=ZZZZ&name=Ada");
    const zzzzErr = await zzzzJoin.waitFor((m) => m.type === "error");
    assert.equal(zzzzErr.code, "room_not_found");
    assert.equal(await zzzzJoin.waitForClose(), 4004);

    // Real hosted party room verifies 4-player unique mitten colors across humans + bots
    const colorHost = await connectWs("mode=host&name=Ada");
    const colorHostWelcome = await colorHost.waitFor((m) => m.type === "welcome");
    assert.equal(colorHostWelcome.mode, "party");
    assert.equal(colorHostWelcome.isHost, true);
    const colorGuest = await connectWs(`mode=join&code=${colorHostWelcome.roomCode}&name=Linus`);
    await colorGuest.waitFor((m) => m.type === "welcome");
    colorHost.send({ type: "start_match" });
    const colorPlaying = await colorHost.waitFor(
      (m) => m.type === "state" && m.room.phase === "playing" && m.room.players.length === 4
    );
    const playerColors = new Set(colorPlaying.room.players.map((p) => p.color));
    assert.equal(playerColors.size, 4, "Expected 4 unique mitten colors across humans + bots");
    await Promise.all([colorHost.close(), colorGuest.close()]);
    console.log("✓ room_not_found (4004) on invalid/unknown codes & 4-player color uniqueness verified");

    // 7a-2. 1012 Server-Restart Recovery (party & solo) + Party Lobby Host-Disconnect Failover + Lobby 1Hz Throttle + Bot Name Collision
    const recPartyToken = "recover-party-token-123456";
    const recParty = await connectWs(
      `mode=join&code=REC99&recover=1&origMode=party&name=RecoverHost&token=${recPartyToken}`
    );
    const recPartyWelcome = await recParty.waitFor((m) => m.type === "welcome");
    assert.equal(recPartyWelcome.roomCode, "REC99");
    assert.equal(recPartyWelcome.mode, "party");
    assert.equal(recPartyWelcome.isHost, true);
    const recPartyInitState = await recParty.waitFor((m) => m.type === "state");
    assert.equal(recPartyInitState.room.phase, "lobby");

    // Verify static lobby room throttles broadcasts (not 30Hz spam)
    const lobbyMsgCountBefore = recParty.messages.filter((m) => m.type === "state").length;
    await delay(450);
    const lobbyMsgCountAfter = recParty.messages.filter((m) => m.type === "state").length;
    assert.ok(
      lobbyMsgCountAfter - lobbyMsgCountBefore <= 2,
      `Expected throttled lobby state frames (<=2 in 450ms), got ${lobbyMsgCountAfter - lobbyMsgCountBefore}`
    );

    // Connect a Guest to REC99, then disconnect Host -> Guest immediately promoted to Host!
    const failoverGuest = await connectWs("mode=join&code=REC99&name=Ingrid");
    const fgWelcome = await failoverGuest.waitFor((m) => m.type === "welcome");
    assert.equal(fgWelcome.roomCode, "REC99");
    assert.equal(fgWelcome.isHost, false);

    const fgStateOffset = failoverGuest.messages.length;
    await recParty.close();
    const promotedState = await failoverGuest.waitFor(
      (m) =>
        failoverGuest.messages.indexOf(m) >= fgStateOffset &&
        m.type === "state" &&
        m.room.players.some((p) => p.id === fgWelcome.playerId && p.isHost === true)
    );
    const origHostPlayer = promotedState.room.players.find(
      (p) => p.id === recPartyWelcome.playerId
    );
    assert.equal(origHostPlayer?.isHost, false, "Disconnected host must lose isHost");

    // Promoted guest (named "Ingrid") starts match -> still spawns full 4 players with disambiguated bot name!
    failoverGuest.send({ type: "start_match" });
    const failoverPlaying = await failoverGuest.waitFor(
      (m) => m.type === "state" && m.room.phase === "playing"
    );
    assert.equal(failoverPlaying.room.players.length, 4, "Expected 4 players even when human is named Ingrid");
    const uniqueNames = new Set(failoverPlaying.room.players.map((p) => p.name));
    assert.equal(uniqueNames.size, 4, "Expected 4 unique player/bot names");
    await failoverGuest.close();

    // Solo 1012 recovery check
    const recSolo = await connectWs(
      "mode=join&code=SREC1&recover=1&origMode=solo&name=SoloRecover&token=recover-solo-token-123456"
    );
    const recSoloWelcome = await recSolo.waitFor((m) => m.type === "welcome");
    assert.equal(recSoloWelcome.roomCode, "SREC1");
    assert.equal(recSoloWelcome.mode, "solo");
    assert.equal(recSoloWelcome.isHost, true);
    const recSoloState = await recSolo.waitFor((m) => m.type === "state");
    assert.equal(recSoloState.room.phase, "playing");
    assert.equal(recSoloState.room.players.length, 4);
    assert.equal(recSoloState.room.players.filter((p) => p.isBot).length, 3);
    await recSolo.close();
    console.log("✓ 1012 restart recovery (REC99/SREC1), Party Lobby host failover, 1Hz lobby throttle & Ingrid collision verified");

    // 7b. MAX_ROOMS = 60 capacity cap + 0-human eviction + 1013 close code
    const telBeforeCap = await (await fetch(`${BASE_HTTP}/api/telemetry`)).json();
    const roomsNeededToCap = Math.max(0, 60 - telBeforeCap.activeRooms);
    const capSockets = [];
    for (let i = 0; i < roomsNeededToCap; i++) {
      const c = await connectWs(`mode=host&name=Cap${i}`);
      await c.waitFor((m) => m.type === "welcome");
      capSockets.push(c);
    }
    // Now server is at MAX_ROOMS = 60 with all non-ATTRACT rooms having active humans
    //Wait: earlier closed rooms (host, guest, solo1, etc.) are 0-human idle, so let's open until 1013 hits!
    let capCloseInfo = null;
    for (let attempt = 0; attempt < 15; attempt++) {
      const probe = await new Promise((resolve, reject) => {
        const ws = new WebSocket(`${BASE_WS}?mode=host&name=Overflow${attempt}`);
        let welcomed = false;
        const msgList = [];
        ws.on("message", (raw) => {
          const parsed = JSON.parse(raw.toString());
          msgList.push(parsed);
          if (parsed.type === "welcome") {
            welcomed = true;
            resolve({ welcomed: true, ws, msgList });
          }
        });
        ws.on("close", (code, reason) => {
          if (!welcomed) {
            resolve({ welcomed: false, code, reason: reason.toString() });
          }
        });
        ws.on("error", reject);
      });
      if (probe.welcomed) {
        capSockets.push({
          close: () =>
            new Promise((res) => {
              if (probe.ws.readyState === WebSocket.CLOSED) return res();
              probe.ws.once("close", res);
              probe.ws.close();
            }),
        });
      } else {
        capCloseInfo = probe;
        break;
      }
    }
    assert.ok(capCloseInfo, "Expected server to reject 61st active room with 1013");
    assert.equal(capCloseInfo.code, 1013);
    assert.equal(capCloseInfo.reason, "Server at capacity");

    // Closing 1 active room makes it 0-human idle; next room creation evicts it and succeeds
    await capSockets[0].close();
    const afterEvict = await connectWs("mode=host&name=EvictOk");
    const afterEvictWelcome = await afterEvict.waitFor((m) => m.type === "welcome");
    assert.equal(afterEvictWelcome.roomCode.length, 5);
    capSockets.push(afterEvict);
    await Promise.all(capSockets.slice(1).map((c) => c.close()));
    console.log("✓ MAX_ROOMS=60 cap (1013 Server at capacity) & 0-human eviction verified");

    // 8. Direct @netlify/server entrypoint smoke test (netlify/server/index.ts) + Origin CSWSH 403 + predictTiltDelta sanity
    await new Promise((resolve, reject) => {
      const checkCode = [
        'import assert from "node:assert/strict";',
        'import handler, { config, isAllowedWsOrigin } from "./netlify/server/index.ts";',
        'import { serverCore } from "./netlify/server/rooms.ts";',
        'import { predictTiltDelta } from "./shared/physicsMath.ts";',
        '(async () => {',
        '  assert.deepEqual(config.path, ["/api/*"]);',
        '  assert.equal(config.scale?.max, 1);',
        '  const healthRes = await handler(new Request("http://localhost/api/health"), {});',
        '  assert.equal(healthRes.status, 200);',
        '  const healthJson = await healthRes.json();',
        '  assert.equal(healthJson.ok, true);',
        '  const telRes = await handler(new Request("http://localhost/api/telemetry"), {});',
        '  assert.equal(telRes.status, 200);',
        '  const galRes = await handler(new Request("http://localhost/api/gallery"), {});',
        '  assert.equal(galRes.status, 200);',
        '  const wsHttpRes = await handler(new Request("http://localhost/api/ws"), {});',
        '  assert.equal(wsHttpRes.status, 426);',
        '  // Origin CSWSH 403 rejection check',
        '  const evilWsRes = await handler(new Request("http://localhost/api/ws", {',
        '    headers: { upgrade: "websocket", origin: "https://evil-attacker.example" }',
        '  }), {});',
        '  assert.equal(evilWsRes.status, 403);',
        '  assert.equal(isAllowedWsOrigin(new Request("http://localhost/api/ws", { headers: { origin: "https://preview-1--tipsy-pine.netlify.app" } }), new URL("http://localhost/api/ws")), true);',
        '  assert.equal(isAllowedWsOrigin(new Request("http://localhost/api/ws", { headers: { origin: "http://127.0.0.1:5173" } }), new URL("http://localhost/api/ws")), true);',
        '  assert.equal(isAllowedWsOrigin(new Request("http://localhost/api/ws", { headers: { origin: "https://evil-attacker.example" } }), new URL("http://localhost/api/ws")), false);',
        '  // predictTiltDelta sanity check',
        '  const rightDelta = predictTiltDelta({}, 0, "nutcracker", "R1c", 0);',
        '  const leftDelta = predictTiltDelta({}, 0, "nutcracker", "L1a", 0);',
        '  assert.ok(rightDelta > 0, `Expected positive delta on R1c, got ${rightDelta}`);',
        '  assert.ok(leftDelta < 0, `Expected negative delta on L1a, got ${leftDelta}`);',
        '  assert.equal(predictTiltDelta({}, 0, "paper_star", "NONEXISTENT", 0), 0);',
        '  serverCore.stop();',
        '  console.log("✓ Direct netlify/server/index.ts handler, Origin CSWSH 403 & predictTiltDelta verified");',
        '})().catch((err) => { console.error(err); process.exit(1); });',
      ].join("\n");

      const proc = spawn(process.execPath, [tsxCli, "--eval", checkCode], {
        cwd: rootDir,
        stdio: ["ignore", "pipe", "pipe"],
      });
      let out = "";
      let err = "";
      proc.stdout.on("data", (d) => (out += d.toString()));
      proc.stderr.on("data", (d) => (err += d.toString()));
      proc.on("close", (code) => {
        if (out.trim()) process.stdout.write(out);
        if (code === 0) resolve();
        else reject(new Error(`Direct handler check failed (${code}): ${err}`));
      });
    });

    console.log("\nALL SERVER CHECKS PASSED!");
  } finally {
    serverProc.kill("SIGTERM");
    await delay(200);
    if (serverProc.exitCode === null) {
      serverProc.kill("SIGKILL");
    }
    if (stderr.trim()) {
      console.error("Server stderr:", stderr);
    }
  }
}

main().catch((err) => {
  console.error("Verification failed:", err);
  process.exit(1);
});
