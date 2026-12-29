# Turbo Rumble

A top-down arcade racing game that runs in the browser. Drift to charge nitro, hit boost pads, shove your rivals into
the barriers. Play solo against bots, or online in rooms of up to six.


## Two ways to ship it

| | What you get | Needs |
|---|---|---|
| **Static site** (repo root, `index.html`) | Single player: 3 tracks, 4 cars, bot rivals, local lap records, offline after first load | Nothing — WebManager deploys it as-is |
| **App** (`Dockerfile` + `webmanager.json`) | Everything above **plus** online rooms for 6 drivers and a global leaderboard | App hosting on (data is kept in the app's built-in `/data` folder: no database to set up) |

## Repository structure

```
index.html  style.css  turbo-rumble.js  fonts/  icons  sw.js  manifest.webmanifest
│                    ← the built single-player game. WebManager deploys the repo root as a static site.
├── Dockerfile  webmanager.json  .dockerignore   ← the same repo also deploys as an app (full site)
├── docs/WEBMANAGER.md                          ← step-by-step hosting guide
├── src/
│   ├── app/            pages + API routes (rooms, sync, control, records)
│   ├── components/     GameView (canvas + overlays + touch), Garage, SoloSetup, previews
│   └── lib/game/       track.ts · cars.ts · sim.ts (physics) · ai.ts · renderer.ts · engine.ts · audio.ts
├── standalone/         the single-player build (esbuild + Tailwind) and its export script
├── public/             images, icons, /turbo-rumble/ (live copy) and the download zips
└── lib/db.ts           built-in SQLite storage (rooms, players, leaderboard records)
```

The root game files are **generated** — never edit them by hand. Run `bash standalone/export.sh`
after changing `src/` or `standalone/`; CI does the same on every push.

## Hosting on WebManager

```bash
# 1. regenerate the root game files and the download packages
bash standalone/export.sh

# 2. push this repository to GitHub, then in WebManager:
#    Deployments → New site → connect the repo → pick the folder
#      "."                 → static site  (single player, instant, no database)
#      "." (the app entry) → full site    (online rooms + leaderboard; saved to the app's own /data, nothing to configure)
```

Full walkthrough, is in
[`docs/WEBMANAGER.md`](docs/WEBMANAGER.md).

### Local development (full project)

```bash
npm install
npm run dev                   # http://localhost:3000 (data goes to ./data, created automatically)
node scripts/smoke-test.mjs   # end-to-end server test against a running server
```

## Controls

`W A S D` / arrows drive · `Space` handbrake drift (charges nitro) · `Shift` nitro · `R` reset car · `P` / `Esc` pause ·
`F` fullscreen · `M` mute. Gamepads work (right trigger / left stick) and touch controls appear on tablets and phones.

## Chromebooks & older devices

* Track artwork is baked into cached tiles once, so a frame is only a few image draws.
* Frame rate is capped at 60 fps and the canvas resolution adapts automatically when frames drop.
* In-game menu → **Graphics → Low** forces a lower resolution and fewer particles. **FPS on** shows a counter.
* Tested at 320, 390, 768, 1024, 1366 and 1920 px wide with no overflow or clipped controls.

## How it works

* **Simulation** – fixed 60 Hz step shared by the player, the bots and network peers. Slip-based arcade physics;
  mass-based collisions with spin.
* **Multiplayer** – each client simulates its own car and posts it ~10×/s to `/api/rooms/[code]/sync`; the response
  contains everybody else. Remote cars are dead-reckoned and smoothed. The start time is a server timestamp and clients
  estimate their clock offset from the lowest-latency samples, so countdowns line up. No WebSocket server is needed.
* **Leaderboard** – `/api/records` rejects times that are physically impossible for the track. Solo runs must spend a single-use ticket from `/api/records/start` (issued when the race loads) and can't claim more race time than has really passed since; multiplayer results are taken from the room, whose race runs on the server clock, and count once per race.
* **Renderer** – Canvas 2D, static scenery pre-rendered into cached tiles, sprites drawn from offscreen canvases.

## Adding a track

Add an entry to `TRACKS` in `src/lib/game/track.ts`: a closed loop of control points (a centripetal Catmull-Rom spline
is generated), a half-width, boost-pad positions and a colour theme. Keep separate sections of road at least
`2 × (halfWidth + 75)` apart and avoid corners tighter than ~150 px radius. Then run `bash standalone/export.sh`.

## Licence

PolyForm Noncommercial 1.0.0 — see `LICENSE`. Fonts (Barlow Condensed, Inter) are bundled under the SIL Open Font License.
