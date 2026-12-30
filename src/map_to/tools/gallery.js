'use strict';
/* node tools/gallery.js <out.html>: every style on one page, press the ones to drop; what each weighs in the package (KB) */
const fs = require('fs'), z = require('zlib'), path = require('path'), { execFileSync } = require('child_process'), A = path.join(__dirname, '../apps/map_to/'), D = require(A + 'design'), spec = require(A + 'app.json');
const gz = (s) => z.deflateSync(Buffer.from(s), { level: 9 }).length / 1024, rd = (f) => fs.readFileSync(A + f, 'utf8'), types = Object.keys(D.FONTS), F = {}, NEW = Object.keys(require(A + 'extras').LOOKS);
types.forEach((f) => { F[f] = JSON.parse(rd('letters/' + (f === 'own' ? 'faces' : f + '_faces') + '.json')); });
const jpg = (f) => 'data:image/jpeg;base64,' + execFileSync('ffmpeg', ['-v', 'error', '-i', path.join(__dirname, '../previews', f), '-vf', 'scale=1120:-1:flags=lanczos', '-q:v', '4', '-f', 'mjpeg', '-'], { maxBuffer: 1e8 }).toString('base64');
const group = (k) => (NEW.includes(k) ? 'Mới' : D.DIALS[k].bmw !== undefined ? 'Theo BMW' : D.DIALS[k].lux ? 'Theo hãng khác' : 'Vòng tròn riêng của app');
const items = Object.keys(D.DIALS).map((k, i) => ({ n: i + 1, k, label: D.DIALS[k].label.replace(/ style$/, ''), g: group(k), kb: Math.round(gz(rd('styles/' + k + '.json')) + types.reduce((s, f) => s + gz(JSON.stringify(F[f][k])), 0)), img: jpg(k + '.png') }));
const fonts = types.slice(1).map((f) => ({ k: f, label: spec.settings.find((s) => s.key === 'font').options.find((o) => o[0] === f)[1], kb: Math.round(gz(rd('letters/' + f + '_big.json')) + (D.FONTS[f].big ? 0 : gz(rd('letters/' + f + '_text.json'))) + gz(rd('letters/' + f + '_faces.json'))) }));
const total = Math.round(fs.statSync(path.join(__dirname, '../dist/map_to@' + spec.version + '.tgz')).size / 1024);
console.log(total, items.map((i) => i.n + ' ' + i.label + ' ' + i.kb).join(' | '), fonts.map((f) => f.k + ' ' + f.kb).join(' | '));
const card = (i) => `<button class="card" data-t="s" data-k="${i.n}" data-l="${i.label}" data-kb="${i.kb}" aria-pressed="false"><img src="${i.img}" alt="${i.label}"><span class="row"><b>${i.n}. ${i.label}</b><i>${i.kb} KB</i><em></em></span></button>`;
const order = ['Mới', 'Theo BMW', 'Vòng tròn riêng của app', 'Theo hãng khác'];
fs.writeFileSync(process.argv[2], `<!doctype html><html lang="vi"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Chọn mẫu cụm Big Map</title><style>
body{margin:0;background:#101215;color:#e8ebef;font:16px/1.45 system-ui,sans-serif;padding:24px 24px 130px}h1{font-size:24px;margin:0 0 4px}p{margin:0 0 8px;color:#aab2bd}h2{font-size:18px;margin:28px 0 10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,440px),1fr));gap:14px}.card{all:unset;box-sizing:border-box;cursor:pointer;background:#1a1d22;border:2px solid #2b3038;border-radius:10px;overflow:hidden;display:block}.card:hover{border-color:#5a6472}.card:focus-visible{outline:3px solid #6fb1ff}
img{width:100%;display:block;aspect-ratio:8/3}.row{display:flex;gap:12px;align-items:center;padding:10px 12px}.row b{flex:1}.row i{font-style:normal;color:#aab2bd}.row em{font-style:normal;color:#5fd38a;min-width:32px;text-align:right}.row em:after{content:"Giữ"}
[aria-pressed=true]{border-color:#e5484d}[aria-pressed=true] img{opacity:.22}[aria-pressed=true] em{color:#ff7b80}[aria-pressed=true] em:after{content:"Bỏ"}
footer{position:fixed;left:0;right:0;bottom:0;background:#1a1d22;border-top:1px solid #363c46;padding:12px 24px;display:flex;gap:16px;align-items:center;flex-wrap:wrap}#t{flex:1;min-width:240px;user-select:all}#c{font:inherit;font-weight:600;padding:9px 18px;border-radius:8px;border:0;background:#e8ebef;color:#101215;cursor:pointer}
</style><h1>Chọn mẫu cụm muốn giữ</h1><p>Bấm vào mẫu hoặc font muốn bỏ, rồi copy dòng ở cuối trang gửi lại cho em. Ảnh mô phỏng, bản đồ và số liệu là mẫu.</p>
${order.map((g) => `<h2>${g}</h2><div class="grid">${items.filter((i) => i.g === g).map(card).join('')}</div>`).join('')}
<h2>Font</h2><div class="grid">${fonts.map((f) => `<button class="card" data-t="f" data-k="${f.label.split(' (')[0]}" data-l="" data-kb="${f.kb}" aria-pressed="false"><span class="row"><b>${f.label}</b><i>${f.kb} KB</i><em></em></span></button>`).join('')}</div>
<footer><span id="t"></span><span id="s"></span><button id="c">Copy</button></footer><script>
const T=${total},q=(s)=>[...document.querySelectorAll(s)],t=document.getElementById('t'),s=document.getElementById('s'),c=document.getElementById('c');
function up(){const o=q('.card[aria-pressed=true]'),d=o.filter(x=>x.dataset.t==='s').map(x=>x.dataset.k+' '+x.dataset.l),f=o.filter(x=>x.dataset.t==='f').map(x=>x.dataset.k),kb=o.reduce((a,x)=>a+ +x.dataset.kb,0);
t.textContent=o.length?[d.length?'Bỏ mẫu: '+d.join(', '):'',f.length?'Bỏ font: '+f.join(', '):''].filter(Boolean).join('. '):'Chưa bỏ mẫu nào';s.textContent='Gói khoảng '+((T-kb)/1024).toFixed(1)+' MB (đủ hết: '+(T/1024).toFixed(1)+' MB)'}
q('.card').forEach(x=>x.onclick=()=>{x.setAttribute('aria-pressed',x.getAttribute('aria-pressed')!=='true');up()});
c.onclick=async()=>{try{await navigator.clipboard.writeText(t.textContent);c.textContent='Đã copy'}catch(e){getSelection().selectAllChildren(t);c.textContent='Đã chọn, bấm Cmd+C'}setTimeout(()=>c.textContent='Copy',2500)};up();</script></html>`);
