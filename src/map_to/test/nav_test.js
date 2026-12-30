'use strict';
/* The phone's guidance on the right-hand side, end to end on the PC: HUD Widgets' real phone link takes the message as
 * CarPilot sends it, passes it on, this app reads it and lays the page out. HUDW = hud-widgets/apps/hud_widgets */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'nav-')), 'share'); process.env.HUDW_SHARE_DIR = dir;
const N = require('../apps/map_to/navpage'), R = require('../apps/map_to/readouts'), D = require('../apps/map_to/design'), G = require('../apps/map_to/geometry');
const Phone = require(path.join(process.env.HUDW || path.join(__dirname, '../../hud-widgets/apps/hud_widgets'), 'phone.js'));
const log = { info() {}, warn(m) { throw new Error(m); }, error(m) { throw new Error(m); } }, set = { phoneLink: 'off' };
const ph = new Phone({ log, dataDir: path.dirname(dir), spec: { id: 'hud_widgets', version: '0' }, settings: { get: (k) => set[k], onChange() {} } });
const file = path.join(dir, 'nav.json'), f = new N.NavFeed(file), send = (o) => assert(ph._take(JSON.stringify(o), 'test').ok);
const jn = { r: 40, back: 40, seg: Array.from({ length: 380 }, (x, i) => [-400, i, 400, i, 1]), route: [[0, -400], [0, 0], [400, 0]] };
const nav = { type: 'continue', dir: 'straight', dist: 350, road: 'H\u1ea7m chui Trung H\u00f2a', text: '\u0110i ti\u1ebfp theo H\u1ea7m chui Trung H\u00f2a', left: 9100, secs: 2640, eta: '17:53', jn };
f.poll(0); assert.strictEqual(f.get(0), null);
let t = 1000; send({ limit: 60, speed: 36, lat: 21.5, lon: 105.8, nav }); f.poll(t); assert.strictEqual(f.get(t), null, 'a file already there may be old');
t += 1000; send({ limit: 60, speed: 36, lat: 21.5, lon: 105.8, nav }); f.poll(t);
let g = f.get(t); assert(g && g.dist === 350 && g.text === nav.text && g.left === 9100 && g.secs === 2640 && g.eta === '17:53' && g.kmh === 36, JSON.stringify(g));
const raw = fs.readFileSync(file, 'utf8'); assert(!/21\.5|105\.8|seg|route/.test(raw) && raw.length < 600, 'no position, no junction: ' + raw.length); assert.strictEqual(fs.statSync(file).mode & 0o777, 0o644);
assert.strictEqual(Math.round(f.get(t + 1000).dist), 340, 'the car goes on between messages'); assert.strictEqual(Math.round(f.get(t + 5000).dist), 325, 'but not for long');
assert.strictEqual(f.get(t + N.STALE_MS + 1), null, 'the phone went quiet');
let p = N.page(g).nav; assert.deepStrictEqual([p.arrow, p.dist, p.unit, p.text], ['straight', '350', 'm', nav.text]); assert.deepStrictEqual(p.stats.map((q) => q.v), ['44', '9,1', '17:53']);
// an older CarPilot: no words, nothing of the trip
t += 1000; send({ nav: { type: 'roundabout', dir: 'sharp left', exit: 3, dist: 1240, road: 'Ho\u00e0ng V\u0103n Th\u1ee5' } }); f.poll(t); p = N.page(f.get(t)).nav;
assert.deepStrictEqual([p.arrow, p.deg, p.dist, p.unit, p.stats.length], ['roundabout', -135, '1,2', 'km', 0]); assert(/l\u1ed1i ra 3 v\u00e0o Ho\u00e0ng/.test(p.text), p.text);
assert.deepStrictEqual(N.page(N.NavFeed.read({ type: 'turn', dir: 'left', dist: 12400, left: 128400, secs: 5700, eta: '9:05' })).nav.stats.map((q) => q.v + ' ' + q.label), ['1:35 gi\u1edd', '128 km n\u1eefa', '9:05 \u0111\u1ebfn l\u00fac']);
assert.deepStrictEqual(N.page(N.NavFeed.read({ type: 'arrive', dist: 80, left: 80, secs: 20, eta: '0:07' })).nav.stats.map((q) => q.v + ' ' + q.label), ['1 ph\u00fat', '100 m n\u1eefa', '0:07 \u0111\u1ebfn l\u00fac']);
[null, {}, { type: 'turn' }, { type: 'turn', dist: -1 }, { type: 'turn', dist: 1e6 }, { dist: 5 }, { type: 7, dist: 5 }].forEach((b, i) => assert.strictEqual(N.NavFeed.read(b), null, 'bad ' + i));
assert.strictEqual(N.NavFeed.read({ type: 'turn', dist: 5, eta: '25 gi\u1edd', left: 'x', secs: -4 }).eta + N.NavFeed.read({ type: 'turn', dist: 5, left: 'x', secs: -4 }).left, 'null');
t += 1000; send({ limit: 60 }); f.poll(t); assert.strictEqual(f.get(t), null, 'not guiding');
fs.writeFileSync(file, '{"v":1,'); f.poll(t += 1000); assert.strictEqual(f.get(t), null, 'broken file');
send({ nav }); ph.stop(); assert(!fs.existsSync(file), 'link turned off');
// every arrow: something drawn, nothing at the tile's very edge
const kinds = ['straight', 'left', 'right', 'slight left', 'slight right', 'sharp left', 'sharp right', 'uturn', 'arrive'].map((k) => [k, 0]).concat([0, 45, 90, 135, -45, -90, -135, -160].map((d) => ['roundabout', d]));
kinds.forEach(([k, d]) => { const b = N.arrowPixels(k, d), S = N.ARROW; let on = 0; assert.strictEqual(b.length, S * S); for (let i = 0; i < b.length; i++) { if (b[i] > 128) on++; const x = i % S, y = (i - x) / S; assert(!(b[i] > 20 && (x < 3 || y < 3 || x > S - 4 || y > S - 4)), k + ' ' + d + ' touches the edge at ' + x + ',' + y); } assert(on > 500 && on < 4000, k + ' ' + d + ': ' + on); });
const mirror = (b) => { const S = N.ARROW, o = Buffer.alloc(b.length); for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) o[y * S + x] = b[y * S + S - 1 - x]; return o; };
assert(N.arrowPixels('left', 0).equals(mirror(N.arrowPixels('right', 0))), 'left is right mirrored');
// its place in every look: clear of BMW's bottom strip, inside the screen, the lines within the page's width, in the font the look has
const longest = [nav, { type: 'turn', dir: 'slight right', dist: 12400, text: 'Ch\u1ebfch ph\u1ea3i \u0111\u1ec3 nh\u1eadp v\u00e0o Cao t\u1ed1c H\u00e0 N\u1ed9i - Th\u00e1i Nguy\u00ean h\u01b0\u1edbng \u0111i B\u1eafc K\u1ea1n', left: 128400, secs: 86000, eta: '23:59' }, { type: 'turn', dir: 'left', dist: 9900, text: 'R\u1ebd', left: 99400, secs: 3540, eta: '23:59' }];
Object.keys(R.PLACES).forEach((place) => Object.keys(D.FONTS).forEach((font) => longest.forEach((m) => {
    const lines = R.layout(place, N.page(N.NavFeed.read(m)), D.font(font)), P = R.PLACES[place], who = place + ' ' + font + ' ';
    assert(lines.filter((l) => l.slot === 'navArrow').length === 1 && lines.filter((l) => /^navText/.test(l.slot)).length <= 2, who);
    lines.forEach((l) => {
        assert(l.y >= 150 && l.y + l.h <= G.STRIP_Y - 150 && l.x >= P.right.cx - 180 && l.x + l.w <= P.right.cx + 180, who + l.slot + ' at ' + [l.x, l.y, l.w, l.h]);
        if (l.text) assert(R.fonts(l.font, D.font(font)).fill.measure(l.text, l.h, 0).width <= l.w + 0.5 && l.text.length <= (l.font === 'song' ? 64 : 16), who + l.slot + ' "' + l.text + '" wider than ' + l.w);
    });
    const v = lines.filter((l) => /^navValue/.test(l.slot)); for (let i = 1; i < v.length; i++) assert(v[i].x >= v[i - 1].x + v[i - 1].w - 8 && v[i].h === v[0].h, who + 'figures side by side, one size');
})));
assert.deepStrictEqual(R.wrap(R.fonts('song').fill, 'R\u1ebd', 200, 38), ['R\u1ebd']);
// the layers: the tile comes with the page and goes with it, the arrow sent again only when it changes
class Cr { constructor() { this.n = 1; this.live = new Map(); this.px = 0; } _a(k, o) { const r = this.n++; this.live.set(r, Object.assign({ k }, o)); return r; }
    effect(o) { return this._a('effect', o); } asset(o) { return this._a('asset', o); } font(o) { return this._a('font', {}); } text(o) { return this._a('text', o); }
    pixels(r, x, b) { if (this.live.get(r).format === 'r8' && b.length === N.ARROW * N.ARROW) this.px++; return true; } uniform() {} bind(r, k, a) { this.live.get(r).bound = a; } set(r, o) { Object.assign(this.live.get(r), o); } setText() { return true; } textStyle() { return true; } drop(r) { assert(this.live.delete(r), 'dropped twice'); } }
const cr = new Cr(), out = new R.Readouts(cr, { dials: 'stock', theme: 'm', low: false, font: 'own' }), tiles = () => Array.from(cr.live.values()).filter((l) => l.fs === N.TILE_FS);
const show = (pg) => out.show({ speed: 78, kmh: 78, rpm: 2000, shade: 'light', page: pg }), own = { hero: { v: 'D4', u: '', tone: '' }, items: [] };
show(own); assert.strictEqual(tiles().length, 0);
show(N.page(N.NavFeed.read(nav))); assert.strictEqual(tiles().length, 1); assert.strictEqual(cr.px, 1); assert(cr.live.get(tiles()[0].bound).format === 'r8');
show(N.page(N.NavFeed.read(Object.assign({}, nav, { dist: 90 })))); assert.strictEqual(cr.px, 1, 'the same arrow is not sent again'); assert.strictEqual(tiles().length, 1);
show(N.page(N.NavFeed.read(Object.assign({}, nav, { dir: 'left', type: 'turn' })))); assert.strictEqual(cr.px, 2);
out.want('arc', 'm', 'own'); show(N.page(N.NavFeed.read(nav))); assert.strictEqual(tiles().length, 1, 'another look keeps one tile');
show(own); assert.strictEqual(tiles().length, 0, 'gone with the page'); const left = cr.live.size;
show(N.page(N.NavFeed.read(nav))); show(own); assert.strictEqual(cr.live.size, left, 'nothing left behind');
show(N.page(N.NavFeed.read(nav))); out.drop(); assert.strictEqual(Array.from(cr.live.values()).filter((l) => l.k !== 'font').length, 0, 'all dropped: ' + JSON.stringify(Array.from(cr.live.values()).filter((l) => l.k !== 'font')).slice(0, 300));
// the runtime: the guidance takes the right-hand side while the phone guides, the BC button goes on from it and comes back to it
const spec = require('../apps/map_to/app.json'), Rt = require('../apps/map_to/runtime'), logs = [], lg = {}; ['info', 'warn', 'error'].forEach((k) => { lg[k] = (m) => logs.push(k + ' ' + m); });
const vals = {}; spec.settings.forEach((x) => { vals[x.key] = x.default; }); assert.strictEqual(vals.navPage, 'on'); vals.map = 'on';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'navrt-')), nf = path.join(tmp, 'nav.json'); process.env.MAP_TO_LOG_DIR = path.join(tmp, 'shared');
const rt = Rt.create({ log: lg, spec, dataDir: tmp, holdMs: 0, navFile: nf, limitFile: path.join(tmp, 'l.json'), signFile: path.join(tmp, 's.json'), onPanic() {}, signals: { watch: async (i) => ({ iface: i }) },
    settings: { get: (k) => vals[k], set(k, x) { vals[k] = x; }, onChange() {} } });
const put = (n, m) => fs.writeFileSync(nf, JSON.stringify({ v: 1, n, nav: m && Object.assign({}, m, { jn: undefined }) })), wait = (ms) => new Promise((r) => setTimeout(r, ms)), pages = spec.settings.filter((x) => /^page_/.test(x.key)).length;
(async () => {
    assert.strictEqual(rt.rightLabel(), 'My values'); assert.strictEqual(rt.guideStatus().tone, 'dim');
    put(1, nav); await wait(1100); put(2, nav); await wait(1100);
    assert.strictEqual(rt.rightLabel(), 'Navigation', logs.join('\n')); assert(logs.some((l) => /guidance from the phone: straight onto H/.test(l)), logs.join('\n')); assert.strictEqual(rt.guideStatus().tone, 'ok');
    rt.nextPage(); assert.strictEqual(rt.rightLabel(), 'My values', 'the BC button: the page chosen before');
    for (let i = 1; i < pages; i++) { rt.nextPage(); assert.notStrictEqual(rt.rightLabel(), 'Navigation'); }
    rt.nextPage(); assert.strictEqual(rt.rightLabel(), 'Navigation', 'and round to the guidance again'); assert.strictEqual(vals.page, 'gforce');
    vals.navPage = 'off'; assert.strictEqual(rt.rightLabel(), 'G-force'); assert.strictEqual(rt.guideStatus().text, 'Off'); vals.navPage = 'on';
    rt.nextPage(); put(3, null); await wait(1100); assert.strictEqual(rt.rightLabel(), 'G-force', 'guidance over'); assert(logs.some((l) => /guidance from the phone: none/.test(l)));
    put(4, nav); await wait(1100); assert.strictEqual(rt.rightLabel(), 'Navigation', 'a new guidance shows again');
    assert(!logs.some((l) => /^error/.test(l)), logs.filter((l) => /^error/.test(l)).join('\n'));
    console.log('PASS guidance from the phone'); process.exit(0);
})().catch((e) => { console.error(e); process.exit(1); });
