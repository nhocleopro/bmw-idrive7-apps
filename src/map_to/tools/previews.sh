#!/usr/bin/env bash
# tools/previews.sh <work dir> [look ...]: the styles' pictures of the app's page, from previews/<style>.png (tools/sim.sh first)
set -euo pipefail
cd "$(dirname "$0")/.."; W="$1"; shift; mkdir -p "$W" apps/map_to/styles
[ $# -gt 0 ] || set -- $(node -p "Object.keys(require('./apps/map_to/design').DIALS).join(' ')")
for k in "$@"; do
    ffmpeg -v error -y -i "previews/$k.png" -vf "scale=800:300:flags=lanczos,split[a][b];[a]palettegen=max_colors=256:reserve_transparent=0[p];[b][p]paletteuse=dither=none" -pix_fmt pal8 -f rawvideo "$W/$k.pal8"
    node -e '
const fs=require("fs"),z=require("zlib"),b=fs.readFileSync(process.argv[1]),N=800*300;if(b.length!==N+1024)throw new Error("size "+b.length);
const p=Buffer.alloc(768);for(let i=0;i<256;i++){p[i*3]=b[N+i*4+2];p[i*3+1]=b[N+i*4+1];p[i*3+2]=b[N+i*4]}
fs.writeFileSync(process.argv[2],JSON.stringify({w:800,h:300,p:p.toString("base64"),z:z.deflateSync(b.subarray(0,N),{level:9}).toString("base64")}));' "$W/$k.pal8" "apps/map_to/styles/$k.json"
done; du -sh apps/map_to/styles
