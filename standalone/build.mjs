// Builds the standalone (static, single-player) version of Turbo Rumble.
//
//   node standalone/build.mjs
//
// Output: standalone/dist/turbo-rumble/  — a plain folder of HTML, CSS and JS that you can drop onto
// GitHub Pages (or any static host). Needs esbuild (installed with drizzle-kit) and the Tailwind packages
// that are already part of this project.
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const out = path.join(here, "dist", "turbo-rumble");

let esbuild, postcss, tailwind, sharp;
try {
  esbuild = await import("esbuild");
  postcss = (await import("postcss")).default;
  tailwind = (await import("@tailwindcss/postcss")).default;
  sharp = (await import("sharp")).default;
} catch (e) {
  console.error("Missing a build dependency. Run `npm install` in the project root first.\n", e.message);
  process.exit(1);
}

await fs.rm(out, { recursive: true, force: true });
await fs.mkdir(path.join(out, "fonts"), { recursive: true });
process.chdir(root);

// 1. JavaScript bundle (React + the game engine + UI)
await esbuild.build({
  entryPoints: [path.join(here, "main.tsx")],
  outfile: path.join(out, "turbo-rumble.js"),
  bundle: true,
  minify: true,
  format: "iife",
  target: ["chrome87", "firefox90", "safari14"],
  jsx: "automatic",
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "none",
  logLevel: "warning",
});

// 2. Tailwind + the shared design system
const cssIn = path.join(here, "styles.css");
const css = await fs.readFile(cssIn, "utf8");
const result = await postcss([tailwind()]).process(css, { from: cssIn, to: path.join(out, "style.css") });
await fs.writeFile(path.join(out, "style.css"), result.css);

// 3. Self-hosted fonts (latin subset only)
const fontFiles = [
  ["@fontsource/barlow-condensed/files", "barlow-condensed-latin-500-normal.woff2"],
  ["@fontsource/barlow-condensed/files", "barlow-condensed-latin-600-normal.woff2"],
  ["@fontsource/barlow-condensed/files", "barlow-condensed-latin-700-normal.woff2"],
  ["@fontsource/barlow-condensed/files", "barlow-condensed-latin-800-normal.woff2"],
  ["@fontsource/barlow-condensed/files", "barlow-condensed-latin-800-italic.woff2"],
  ["@fontsource-variable/inter/files", "inter-latin-wght-normal.woff2"],
];
for (const [dir, file] of fontFiles) {
  await fs.copyFile(path.join(root, "node_modules", dir, file), path.join(out, "fonts", file));
}
const face = (weight, style, file) =>
  `@font-face{font-family:"Barlow Condensed";font-style:${style};font-weight:${weight};font-display:swap;src:url(fonts/${file}) format("woff2")}`;
await fs.writeFile(
  path.join(out, "fonts.css"),
  [
    face(500, "normal", "barlow-condensed-latin-500-normal.woff2"),
    face(600, "normal", "barlow-condensed-latin-600-normal.woff2"),
    face(700, "normal", "barlow-condensed-latin-700-normal.woff2"),
    face(800, "normal", "barlow-condensed-latin-800-normal.woff2"),
    face(800, "italic", "barlow-condensed-latin-800-italic.woff2"),
    `@font-face{font-family:"Inter Variable";font-style:normal;font-weight:100 900;font-display:swap;src:url(fonts/inter-latin-wght-normal.woff2) format("woff2-variations")}`,
  ].join("\n"),
);

// 4. Icons, manifest, page
const iconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512"><rect width="512" height="512" rx="96" fill="#0a0b0e"/><g fill="#f4f1ea"><rect x="96" y="96" width="80" height="80"/><rect x="256" y="96" width="80" height="80"/><rect x="176" y="176" width="80" height="80"/><rect x="336" y="176" width="80" height="80"/><rect x="96" y="256" width="80" height="80"/><rect x="256" y="256" width="80" height="80"/></g><rect x="96" y="360" width="320" height="56" rx="8" fill="#ffd21f"/></svg>`;
await fs.writeFile(path.join(out, "icon.svg"), iconSvg);
for (const size of [192, 512]) {
  await sharp(Buffer.from(iconSvg)).resize(size, size).png().toFile(path.join(out, `icon-${size}.png`));
}
await fs.writeFile(
  path.join(out, "manifest.webmanifest"),
  JSON.stringify(
    {
      name: "Turbo Rumble",
      short_name: "Turbo Rumble",
      description: "Top-down arcade racing.",
      start_url: "./",
      scope: "./",
      display: "fullscreen",
      orientation: "landscape",
      background_color: "#0a0b0e",
      theme_color: "#0a0b0e",
      icons: [
        { src: "icon-192.png", sizes: "192x192", type: "image/png" },
        { src: "icon-512.png", sizes: "512x512", type: "image/png", purpose: "any maskable" },
      ],
    },
    null,
    2,
  ),
);
await fs.writeFile(
  path.join(out, "index.html"),
  `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<title>Turbo Rumble</title>
<meta name="description" content="Top-down arcade racing. Drift, boost and bump your way to the podium.">
<meta name="theme-color" content="#0a0b0e">
<link rel="manifest" href="manifest.webmanifest">
<link rel="icon" href="icon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="icon-192.png">
<link rel="stylesheet" href="fonts.css">
<link rel="stylesheet" href="style.css">
</head>
<body>
<div id="root"></div>
<noscript><p style="padding:2rem;color:#eceae4;font-family:sans-serif">Turbo Rumble needs JavaScript to run.</p></noscript>
<script src="turbo-rumble.js"></script>
</body>
</html>
`,
);

// 5. Service worker so the game keeps working offline after the first visit
const files = (await fs.readdir(out, { recursive: true }))
  .filter((f) => !f.endsWith("sw.js") && !f.includes("."+"DS_Store") && (f.includes(".") ))
  .map((f) => "./" + f.split(path.sep).join("/"));
await fs.writeFile(
  path.join(out, "sw.js"),
  `const CACHE = "turbo-rumble-v${Date.now()}";
const FILES = ${JSON.stringify(["./", ...files])};
self.addEventListener("install", (e) => { e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILES)).then(() => self.skipWaiting())); });
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  if (e.request.method !== "GET") return;
  e.respondWith(caches.match(e.request).then((hit) => hit || fetch(e.request)));
});
`,
);

await fs.writeFile(
  path.join(out, "README.txt"),
  `Turbo Rumble — standalone build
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
`,
);

const total = (await fs.readdir(out, { recursive: true })).length;
const js = (await fs.stat(path.join(out, "turbo-rumble.js"))).size;
console.log(`Built ${total} files into ${path.relative(root, out)} (turbo-rumble.js ${(js / 1024).toFixed(0)} KB)`);
