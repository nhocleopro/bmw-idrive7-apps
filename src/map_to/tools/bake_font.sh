#!/usr/bin/env bash
# tools/bake_font.sh [font ...]: the letters and faces of the setting "Font" (tools/bake.html?font=<key>), side by side ->
# apps/map_to/letters/<key>_{big,text,faces}.json. The looks' own fonts are tools/bake.sh's. Chrome hangs now and then: 3 tries.
set -euo pipefail
cd "$(dirname "$0")/.."; T="$(mktemp -d)"
[ $# -gt 0 ] || set -- montserrat unbounded sora
one() { k="$1"; for n in 1 2 3; do
timeout 25 "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --user-data-dir="$T/p_$k$n" --allow-file-access-from-files --virtual-time-budget=60000 --dump-dom "file://$PWD/tools/bake.html?font=$k" 2>/dev/null > "$T/$k.html" || continue
node -e '
const fs=require("fs"),z=require("zlib"),k=process.argv[2],s=fs.readFileSync(process.argv[1],"utf8"),i=s.indexOf("BAKED{\"font");if(i<0)throw new Error("not baked: "+k);const j=JSON.parse(s.slice(i+5,s.indexOf("}END",i)+1).replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">"));
const D=(b)=>b?z.deflateSync(Buffer.from(b,"base64"),{level:9}).toString("base64"):"",P="apps/map_to/letters/"+k+"_";
j.font.text.glyphs=j.font.text.glyphs.filter((g)=>g.c<127||g.c===176);if(k==="unbounded")delete j.font.text;for(const n in j.font){for(const g of j.font[n].glyphs){g.f.d=D(g.f.d);g.s.d=D(g.s.d)}fs.writeFileSync(P+n+".json",JSON.stringify(j.font[n]))}
for(const n in j.face)for(const q in j.face[n])j.face[n][q]=D(j.face[n][q]);fs.writeFileSync(P+"faces.json",JSON.stringify(j.face));' "$T/$k.html" "$k" && return 0
done; echo "not baked: $k" >&2; return 1; }
P=""; for k in "$@"; do one "$k" & P="$P $!"; done
F=0; for p in $P; do wait "$p" || F=1; done
rm -rf "$T"; exit $F
