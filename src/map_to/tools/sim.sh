#!/usr/bin/env bash
# tools/sim.sh <work dir>: every look as previews/<name>.png
cd "$(dirname "$0")/.."; W="$1"; mkdir -p "$W" previews
for v in $(node tools/sim.js "$W" | tr " " "\n" | /usr/bin/grep -E "${2:-.}"); do ( "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader --hide-scrollbars --allow-file-access-from-files --user-data-dir="$W/p_$v" --window-size=1920,720 --virtual-time-budget=6000 --screenshot="$W/$v.png" "file://$PWD/tools/sim.html?f=file://$W/$v.js" >/dev/null 2>&1; cp "$W/$v.png" "previews/$v.png" ) & done; wait
