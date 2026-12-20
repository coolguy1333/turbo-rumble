# Hosting Turbo Rumble on WebManager

WebManager clones a Git
repository and deploys a **folder** from it. It recognises two kinds of folder:

| Folder contains | Deployed as | Needs |
|---|---|---|
| `index.html` | static site | nothing — no server, no database |
| `Dockerfile` **and** `webmanager.json` | app (container) | app hosting turned on (nothing else) |

This repository ships both, so you choose in the dashboard when you add the site.

---

## Option 1 — the game as a static site (recommended, 2 minutes)

Single player: three circuits, four cars, bot rivals, local lap records. Works offline
after the first load and runs on any static host.

1. Push this repository to GitHub.
2. In WebManager: **Deployments → New site → connect the repository**.
3. When it asks which folder to deploy, pick the **repository root** (`.`) — it is the
   folder holding `index.html`, and WebManager recommends it because it is at depth 0.
4. Give it a name, deploy, and it is live on your domain immediately.

The root `index.html` is generated from `standalone/` by `bash standalone/export.sh`.
Re-run that command whenever you change the game, then commit.

```
index.html              ← the game (menus, race, records)
style.css               ← design system + Tailwind
turbo-rumble.js         ← React + engine, minified (≈270 KB)
fonts/ fonts.css        ← Barlow Condensed + Inter, self-hosted
manifest.webmanifest    ← installable as a PWA
sw.js                   ← offline cache
icon.svg icon-*.png
```

Everything else in the repository (`src/`, `public/`, `standalone/`, `Dockerfile`, …) is
source code. It is public on GitHub anyway, and it is not needed to play.

## Option 2 — the full site as an app (online multiplayer + leaderboard)

This is the Next.js application: menus, online rooms for up to six drivers, and the
global leaderboard.

1. **System → App hosting → Turn app hosting on** (installs Docker and the app firewall).
2. **Deployments → New site → connect the repository → folder `.` (the app entry)**.
   WebManager lists it as an *app* because the root has `Dockerfile` + `webmanager.json`.
3. Deploy. The health check is `GET /api/health`, memory default 512 MB.

Rooms and the leaderboard live in a SQLite file (`turbo-rumble.db`) inside the app's persistent
`$DATA_DIR` (`/data`), so there is no database server and no variable to set. The schema is
created on first start. Back it up like any other WebManager app data.

---

## Which one should I pick?

* Just want the game on a URL → **Option 1**.
* Want friends in the same room and a shared leaderboard → **Option 2**.

The two are independent: you can deploy the static game now and add the app later, each
on its own subdomain.

## Regenerating the static site

```bash
node standalone/build.mjs     # builds standalone/dist/turbo-rumble/
bash standalone/export.sh     # copies it to the repo root (for WebManager)
                               # and refreshes public/turbo-rumble/ + the download zips
```

`export.sh` is what keeps the committed root `index.html` in sync with the source in
`standalone/` and `src/`. CI runs the same build on every push.
