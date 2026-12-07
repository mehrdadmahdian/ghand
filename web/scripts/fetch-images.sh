#!/bin/sh
# Downloads the background photos (Wikimedia Commons, CC BY-SA 4.0) into public/img.
# Credits are shown in the site footer; keep them if you change the photos.
set -e
mkdir -p "$(dirname "$0")/../public/img"
cd "$(dirname "$0")/../public/img"
UA="GhandeParsi/0.1 (image fetch)"
get() { curl -fsSL -A "$UA" -o "$1" "https://commons.wikimedia.org/wiki/Special:FilePath/$2?width=$3"; echo "✓ $1"; }
get hafez.jpg          "Hafeiyeh.jpg"                  1920   # Hassan kiani — Tomb of Hafez at dusk
get saadi.jpg          "HG75466.jpg"                   1600   # Herbert karim masihi — Tomb of Saadi
get hafez-morning.jpg  "Hafezieh%20morning%20view2.jpg" 1600  # Bernd81 — Tomb of Hafez, morning
if command -v sips >/dev/null; then sips -Z 1200 hafez.jpg --out og.jpg >/dev/null && sips -c 630 1200 og.jpg >/dev/null; else cp hafez.jpg og.jpg; fi
echo "✓ og.jpg"
