#!/usr/bin/env bash
# Build HUD Widgets with the idrive7-apps kit (cauliflowermossgrape), which this app is written for.
#
#   IDRIVE7_APPS=/path/to/idrive7-apps ./build.sh            # -> dist/hud_widgets@<version>.tgz (+ .mgu)
#   IDRIVE7_APPS=... ./build.sh --preview-only               # no BMW SDK needed: stages a host preview only
#
# Needs: Python 3.6+, Node 14+, and (for an installable build) the car's own oap-sdk extracted into
# $IDRIVE7_APPS/oap-sdk (idrive7-apps README, "Quick start": kit/tools/extract_sdk.js). The app folder is
# copied into the kit's apps/ for the build and the result copied back here; the kit's tree is left as it was
# apart from that copy, so you can also keep it there and use the kit's deploy scripts directly.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
KIT="${IDRIVE7_APPS:-$HERE/../idrive7-apps}"
[ -f "$KIT/kit/tools/build.py" ] || { echo "idrive7-apps not found at $KIT (set IDRIVE7_APPS)"; exit 2; }
APP=hud_widgets
rm -rf "$KIT/apps/$APP"; mkdir -p "$KIT/apps/$APP"
# everything but the host-preview kit symlink
( cd "$HERE/apps/$APP" && tar --exclude=kit -cf - . ) | ( cd "$KIT/apps/$APP" && tar -xf - )
cp "$HERE/apps/$APP/app.json" "$KIT/apps/$APP/app.json"
( cd "$KIT" && python3 kit/tools/build.py "$@" "$APP" )
mkdir -p "$HERE/dist"
cp -f "$KIT"/dist/"$APP"@* "$HERE/dist/" 2>/dev/null || true
# the page is English and Vietnamese only: the kit's other languages, its CJK atlas (0.5 MB) and the gear font (a readout's)
# are taken out of the package. A font family that is not there falls back to "label" (kit/fonts.js); the locales folder
# is not read at run time (the build writes locale.json).
VER="$(python3 -c 'import json,sys; print(json.load(open(sys.argv[1]))["version"])' "$HERE/apps/$APP/app.json")"
[ ! -f "$HERE/dist/$APP@$VER.tgz" ] || python3 "$HERE/tools/slim_package.py" "$HERE/dist/$APP@$VER.tgz"
ls -la "$HERE/dist" 2>/dev/null || true
echo "Built. Install on the car with the kit's deploy scripts (idrive7-apps/deploy/push-to-car.sh) or add this repo to the Store once published."
