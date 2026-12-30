#!/usr/bin/env bash
# tools/bake.html in headless Chrome -> apps/map_to/letters/{letters_big,letters_text,faces}.json (deflated R8 pictures)
set -euo pipefail
cd "$(dirname "$0")/.."; T="$(mktemp -d)"
"/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --user-data-dir="$T/p" --allow-file-access-from-files --virtual-time-budget=60000 --dump-dom "file://$PWD/tools/bake.html" 2>/dev/null > "$T/o.html"
mkdir -p apps/map_to/letters
node -e '
const fs=require("fs"),z=require("zlib"),s=fs.readFileSync(process.argv[1],"utf8"),j=JSON.parse(s.slice(s.indexOf("BAKED{")+5,s.indexOf("}END")+1).replace(/&amp;/g,"&").replace(/&lt;/g,"<").replace(/&gt;/g,">"));
const D=(b)=>b?z.deflateSync(Buffer.from(b,"base64"),{level:9}).toString("base64"):"";
for(const k in j.font)for(const g of j.font[k].glyphs){g.f.d=D(g.f.d);g.s.d=D(g.s.d)}
for(const k in j.face)for(const q in j.face[k])j.face[k][q]=D(j.face[k][q]);
for(const k in j.font)fs.writeFileSync("apps/map_to/letters/letters_"+k+".json",JSON.stringify(j.font[k]));fs.writeFileSync("apps/map_to/letters/faces.json",JSON.stringify(j.face));fs.writeFileSync("apps/map_to/letters/field.json",JSON.stringify({px:D(j.field)}));' "$T/o.html"
rm -rf "$T"; ls -la apps/map_to/letters
