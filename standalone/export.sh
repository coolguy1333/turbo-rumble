#!/usr/bin/env bash
# Rebuilds the standalone game and refreshes every place it is published from:
#   .                              <- repository root: the folder WebManager deploys as a static site
#   public/turbo-rumble/           <- live copy served by the Next.js site at /turbo-rumble/
#   public/downloads/*.zip         <- the two download packages
set -euo pipefail
cd "$(dirname "$0")/.."

node standalone/build.mjs

# --- the folder WebManager clones and serves as a static site (must contain index.html) ---
for f in index.html style.css turbo-rumble.js fonts.css icon.svg icon-192.png icon-512.png manifest.webmanifest sw.js README.txt; do
  cp "standalone/dist/turbo-rumble/$f" "./$f"
done
rm -rf fonts && cp -r standalone/dist/turbo-rumble/fonts ./fonts

# --- copy served by the running Next.js site ---
rm -rf public/turbo-rumble
cp -r standalone/dist/turbo-rumble public/turbo-rumble

# --- download packages ---
mkdir -p public/downloads
rm -f public/downloads/*.zip
(cd standalone/dist && zip -qr ../../public/downloads/turbo-rumble-standalone.zip turbo-rumble)

TMP="$(mktemp -d)"
mkdir "$TMP/turbo-rumble-project"
tar \
  --exclude=./node_modules --exclude=./.next --exclude=./.tmp --exclude=./.git \
  --exclude=./.env --exclude=./public/downloads --exclude=./standalone/dist \
  --exclude='*.tsbuildinfo' --exclude=./next-env.d.ts \
  --exclude=./fonts --exclude=./turbo-rumble.js --exclude=./style.css \
  --exclude=./manifest.webmanifest --exclude=./sw.js --exclude=./icon-192.png \
  --exclude=./icon-512.png --exclude=./icon.svg --exclude=./README.txt \
  -cf - . | tar -xf - -C "$TMP/turbo-rumble-project"
(cd "$TMP" && zip -qr "$OLDPWD/public/downloads/turbo-rumble-full-project.zip" turbo-rumble-project)
rm -rf "$TMP"

echo "root index.html: $(test -f index.html && echo present || echo MISSING)"
ls -la public/downloads
