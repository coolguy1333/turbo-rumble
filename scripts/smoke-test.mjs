// End-to-end check of the server: node scripts/smoke-test.mjs http://127.0.0.1:3000
// Covers rooms, joining, host-only actions, token privacy, racing sync, finishing, records and rate limits.
import assert from "node:assert/strict";

const B = process.argv[2] || "http://127.0.0.1:3000";
const post = async (path, body) => {
  const r = await fetch(B + path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return { status: r.status, json: await r.json().catch(() => ({})) };
};
const get = async (path) => {
  const r = await fetch(B + path);
  return { status: r.status, json: await r.json().catch(() => ({})) };
};

assert.equal((await get("/api/health")).json.ok, true);

const a = (await post("/api/rooms", { name: "Alice", trackId: "sunset", laps: 2 })).json;
assert.ok(a.code && a.playerId && a.pid);
const b = (await post(`/api/rooms/${a.code}/join`, { name: "Bob" })).json;
assert.ok(b.playerId && b.pid && b.playerId !== b.pid);

const snap = (await get(`/api/rooms/${a.code}`)).json;
const leaked = JSON.stringify(snap);
assert.ok(!leaked.includes(a.playerId) && !leaked.includes(b.playerId), "secret tokens must never be public");
assert.equal(snap.room.hostId, a.pid);
assert.equal(snap.players.length, 2);

// only the host may start, and the public host id is not a credential
assert.equal((await post(`/api/rooms/${a.code}/control`, { playerId: b.playerId, action: "start" })).status, 403);
assert.equal((await post(`/api/rooms/${a.code}/control`, { playerId: a.pid, action: "start" })).status, 404);
assert.equal((await post(`/api/rooms/${a.code}/control`, { playerId: a.playerId, action: "start" })).json.room.status, "racing");
assert.equal((await post(`/api/rooms/${a.code}/join`, { name: "Late" })).status, 409);

// unknown players are rejected, state is stored while racing
assert.equal((await post(`/api/rooms/${a.code}/sync`, { playerId: "nope" })).status, 404);
const s = (await post(`/api/rooms/${a.code}/sync`, { playerId: a.playerId, state: { x: 1, y: 2, a: 0, vx: 0, vy: 0 }, total: 0.5, lap: 1 })).json;
assert.equal(s.you, a.pid);
assert.equal(s.players.find((p) => p.id === a.pid).total, 0.5);

// out-of-range values are clamped
const c = (await post(`/api/rooms/${a.code}/sync`, { playerId: a.playerId, state: { x: 1e12, y: 0, a: 0, vx: 0, vy: 0 }, total: 1e9 })).json;
assert.ok(c.players.find((p) => p.id === a.pid).total <= 1000);

// the race only counts after the 7 s countdown
await new Promise((r) => setTimeout(r, 7200));
// finishing ends the race
for (const t of [a.playerId, b.playerId]) {
  const r = (await post(`/api/rooms/${a.code}/sync`, { playerId: t, state: { x: 0, y: 0, a: 0, vx: 0, vy: 0 }, total: 2, lap: 2, finishTime: 60000, bestLap: 29000 })).json;
  assert.ok(r.room);
}
assert.equal((await get(`/api/rooms/${a.code}`)).json.room.status, "finished");

// leaderboard accepts plausible times only
assert.equal((await post("/api/records", { name: "X", trackId: "sunset", laps: 3, bestLapMs: 1, raceTimeMs: 2 })).status, 422);
assert.equal((await post("/api/records", { name: "Alice", trackId: "sunset", laps: 3, bestLapMs: 30000, raceTimeMs: 95000 })).json.ok, true);

// host leaving hands the room to the other driver
assert.equal((await post(`/api/rooms/${a.code}/control`, { playerId: a.playerId, action: "leave" })).json.ok, true);
assert.equal((await get(`/api/rooms/${a.code}`)).json.room.hostId, b.pid);
assert.equal((await get("/api/rooms/ZZZZZZZZ")).status, 404);
assert.equal((await get("/api/rooms/..%2f..")).status, 404);

// an oversized body is ignored, not parsed
assert.equal((await post(`/api/rooms/${a.code}/sync`, { playerId: b.playerId, pad: "x".repeat(5000) })).status, 404);

// a host who disappears mid-race hands the room over after 25 s, so nobody is stuck
const h = (await post("/api/rooms", { name: "Host" })).json;
const g = (await post(`/api/rooms/${h.code}/join`, { name: "Guest" })).json;
assert.equal((await post(`/api/rooms/${h.code}/control`, { playerId: h.playerId, action: "start" })).json.room.hostId, h.pid);
let handed = "";
for (let i = 0; i < 29 && handed !== g.pid; i++) {
  await new Promise((r) => setTimeout(r, 1000));
  handed = (await post(`/api/rooms/${h.code}/sync`, { playerId: g.playerId })).json.room.hostId;
  if (i < 20) assert.equal(handed, h.pid, "the host keeps the room while they may only be lagging");
}
assert.equal(handed, g.pid);
assert.equal((await post(`/api/rooms/${h.code}/control`, { playerId: g.playerId, action: "lobby" })).json.room.status, "lobby");

// rate limit on room creation
let limited = 0;
for (let i = 0; i < 12; i++) if ((await post("/api/rooms", {})).status === 429) limited++;
assert.ok(limited > 0, "room creation should be rate limited");
console.log("smoke test passed");
