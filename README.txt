Turbo Rumble — standalone build
================================

A single-player version of the game that needs no server and no database.

Use it on GitHub Pages
  1. Copy this whole folder (turbo-rumble) into your website repository.
  2. Commit + push, then enable Pages in the repo settings.
  3. Open https://<you>.github.io/<repo>/turbo-rumble/

Embed it in another page
  <iframe src="turbo-rumble/index.html" title="Turbo Rumble"
          style="width:100%;height:80vh;border:0" allow="fullscreen; gamepad"></iframe>

Try it locally (any static server, opening index.html directly will not work because of the service worker):
  npx serve .      or      python3 -m http.server

Lap records are stored in the browser (localStorage). The multiplayer lobby and the global
leaderboard are part of the full Next.js project, not this folder.
