#!/usr/bin/env bash
# Big Map (trial): builds dist/map_to@<version>.tgz with the idrive7-apps kit (needs its oap-sdk, as hud-widgets/build.sh).
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"; KIT="${IDRIVE7_APPS:-$HERE/../idrive7-apps}"; APP=map_to
[ -f "$KIT/kit/tools/build.py" ] || { echo "idrive7-apps not found at $KIT"; exit 2; }
rm -rf "$KIT/apps/$APP"; mkdir -p "$KIT/apps/$APP"
( cd "$HERE/apps/$APP" && tar --exclude=kit -cf - . ) | ( cd "$KIT/apps/$APP" && tar -xf - )
( cd "$KIT" && python3 kit/tools/build.py "$@" "$APP" )
mkdir -p "$HERE/dist"; cp -f "$KIT"/dist/"$APP"@* "$HERE/dist/"; rm -rf "$KIT/apps/$APP"
ls -la "$HERE/dist"
