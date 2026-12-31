'use strict';
/* Pictures of the cluster from the app's own code: its layers are caught by a stand-in renderer client and drawn by
 * tools/sim.html (the real shaders in WebGL, the real glyph tables). node sim.js <out dir>; then tools/sim.sh */
const fs = require('fs'), path = require('path'), B = path.join(__dirname, '../apps/map_to/');
const G = require(B + 'geometry'), R = require(B + 'readouts'), P = require(B + 'pages');
class Catch {
    constructor() { this.n = 1; this.layers = new Map(); }
    _a(kind, o) { const r = this.n++; this.layers.set(r, Object.assign({ kind, u: {}, visible: true }, o)); return r; }
    effect(o) { return this._a('effect', o); } asset(o) { return this._a('asset', o); }
    font(o) { return this._a('font', { w: o.w, h: o.h, line: o.line, px: o.pixels.toString('base64'), glyphs: o.glyphs }); }
    text(o) { return this._a('text', o); }
    pixels(r, x, b) { this.layers.get(r).px = b.toString('base64'); return true; }
    uniform(r, k, v) { this.layers.get(r).u[k] = v; } bind(r, k, a) { const l = this.layers.get(r); (l.binds = l.binds || {})[k] = a; }
    set(r, o) { Object.assign(this.layers.get(r), o); } setText(r, t) { this.layers.get(r).text = t; return true; }
    textStyle(r, o) { Object.assign(this.layers.get(r), o); return true; } drop(r) { this.layers.delete(r); }
}
const car = { stage: 'D', gear: 4, range: 410, oil: 96, avgFuel: 7.4, avgSpeed: 46, tripKm: 128, tripMin: 125, tyres: [2.4, 2.4, 2.5, 2.5], tyreTemps: [31, 32, 34, 33], torque: 315, rpm: 4300, boost: 0.8, gLat: 0.3, gLong: -0.2 };
const D = require(B + 'design'), PG = ['own', 'trip', 'sport', 'media', 'tyres', 'gforce'];
const NEW = { gemelli: 'tyres', sport: 'own', volvo: 'trip', navi: 'tyres', crystal: 'own', chicane: 'own', drive8: 'own' }, OLD = Object.keys(D.DIALS).filter((k) => !NEW[k]);
const V = {}; Object.keys(D.DIALS).forEach((k) => { const i = OLD.indexOf(k); V[k] = [k, k === 'dots' || k === 'segments' ? 'ice' : k === 'comet' || k === 'minimal' ? 'violet' : 'm', NEW[k] || PG[i % 6], k === 'ferrari' || k === 'm' || k === 'gemelli' ? 5200 : 4300]; });
Object.assign(V, { low: ['classic', 'm', 'tyres'], stock_day: ['stock', 'm', 'own'], stock_nomap: ['stock', 'm', 'own'], arc_day: ['arc', 'm', 'trip'], curve_day: ['curve', 'm', 'own'], curve_day_strong: ['curve', 'm', 'own'], stock_day_strong: ['stock', 'm', 'own'], audi_day: ['audi', 'm', 'media'] });
Object.assign(V, { tyres_stock: ['stock', 'm', 'tyres'], tyres_arc: ['arc', 'm', 'tyres'], tyres_audi: ['audi', 'm', 'tyres'], tyres_volvo: ['volvo', 'm', 'tyres'], tyres_low: ['sport', 'm', 'tyres'], gemelli_day: ['gemelli', 'm', 'own'], sport_day: ['sport', 'm', 'media'], volvo_day: ['volvo', 'm', 'sport'], navi_day: ['navi', 'm', 'own'], crystal_day: ['crystal', 'm', 'own'], chicane_day: ['chicane', 'm', 'own'], drive8_day: ['drive8', 'm', 'own'], crystal_red: ['crystal', 'm', 'sport', 6700], chicane_red: ['chicane', 'm', 'sport', 6700], drive8_red: ['drive8', 'm', 'sport', 6700], tyres_chicane: ['chicane', 'm', 'tyres'], tyres_drive8: ['drive8', 'm', 'tyres'], tyres_crystal: ['crystal', 'm', 'tyres'], drive8_media: ['drive8', 'm', 'media'], volvo_media: ['volvo', 'm', 'media'], navi_media: ['navi', 'm', 'media'] });
// every font on five looks: font_<font>_<look>
Object.keys(D.FONTS).forEach((f) => ['stock', 'plus', 'm', 'arc', 'audi', 'porsche', 'classic', 'lamborghini', 'gemelli', 'sport', 'volvo', 'navi', 'crystal', 'chicane', 'drive8'].forEach((k) => { V['font_' + f + '_' + k] = [k, 'm', k === 'arc' ? 'media' : 'own', 4300, f]; }));
['stock', 'arc', 'porsche', 'curve', 'aviator', 'plus', 'chrono', 'neon'].forEach((k, i) => { V['road' + i + k] = [k, 'm', 'own', 4300]; });
// the phone's guidance on the right: nav<i>_<look>
const NP = require(B + 'navpage'), NAVS = [{ type: 'continue', dir: 'straight', dist: 350, road: 'H\u1ea7m chui Trung H\u00f2a', text: '\u0110i ti\u1ebfp theo H\u1ea7m chui Trung H\u00f2a', left: 9100, secs: 2640, eta: '17:53' },
    { type: 'turn', dir: 'left', dist: 1240, road: 'Ph\u1ed1 B\u00e0 Tri\u1ec7u', text: 'R\u1ebd tr\u00e1i v\u00e0o Ph\u1ed1 B\u00e0 Tri\u1ec7u', left: 128400, secs: 5700, eta: '9:05' },
    { type: 'roundabout', dir: 'sharp left', exit: 3, dist: 80, road: 'Ho\u00e0ng V\u0103n Th\u1ee5', text: '', left: 640, secs: 95, eta: '23:59' },
    { type: 'turn', dir: 'slight right', dist: 12400, road: 'Cao t\u1ed1c H\u00e0 N\u1ed9i - Th\u00e1i Nguy\u00ean', text: 'Ch\u1ebfch ph\u1ea3i \u0111\u1ec3 nh\u1eadp v\u00e0o Cao t\u1ed1c H\u00e0 N\u1ed9i - Th\u00e1i Nguy\u00ean h\u01b0\u1edbng \u0111i B\u1eafc K\u1ea1n' },
    { type: 'turn', dir: 'uturn', dist: 250, road: '', text: 'Quay \u0111\u1ea7u', left: 3200, secs: 540, eta: '17:53' }, { type: 'arrive', dist: 180, road: 'H\u1ed3 G\u01b0\u01a1m', text: '', left: 180, secs: 40, eta: '17:53' },
    { type: 'turn', dir: 'sharp right', dist: 600, road: 'L\u00ea Du\u1ea9n', text: '', left: 20500, secs: 1500, eta: '17:53' }, { type: 'turn', dir: 'right', dist: 40, road: '\u0110\u01b0\u1eddng L\u00ea Du\u1ea9n', text: 'R\u1ebd ph\u1ea3i v\u00e0o \u0110\u01b0\u1eddng L\u00ea Du\u1ea9n', left: 2100, secs: 400, eta: '17:53' }];
['stock', 'm', 'arc', 'audi', 'porsche', 'sport', 'volvo', 'navi', 'classic', 'lamborghini', 'curve', 'mercedes', 'gemelli', 'neon', 'bentley', 'chrono'].forEach((k, i) => { V['nav' + i % NAVS.length + '_' + k] = [k, 'm', 'own', 4300, i % 5 === 4 ? 'montserrat' : undefined]; });
Object.keys(D.DIALS).forEach((k) => { V['navall_' + k] = [k, 'm', 'own', 4300]; });
// cruise control's set speed: cruise_<look>, cruisewait_<look> (standing by), cruisenav_<look> (with the guidance)
Object.keys(D.DIALS).forEach((k) => { ['', 'wait', 'nav'].forEach((w) => { V['cruise' + w + '_' + k] = [k, 'm', 'own', 4300]; }); });
const { LimitSign } = require(B + 'limit'), LIM = { porsche: [60, 1], audi: [80, 0], stock: [50, 0], stock_day: [120, 1], arc: [80, 0], plus: [60, 0] };
for (const n in V) {
    const [dials, theme, pg, rpm, font] = V[n], low = n === 'low', cr = new Catch(), out = new R.Readouts(cr, { dials, theme, low, font }), c = Object.assign({}, car, { rpm: rpm || 4300 }, n === 'tyres_low' ? { tyres: [2.4, 2.4, 1.6, null], tyreTemps: [31, 32, 34, null] } : n === 'tyres_arc' ? { tyreTemps: null } : {});
    const show = () => out.show({ speed: 78, kmh: 78, rpm: c.rpm, cruise: /^cruise/.test(n) ? { speed: 80, active: !/wait/.test(n) } : null, shade: /strong/.test(n) ? 'strong' : 'light', page: /^nav\d/.test(n) ? NP.page(NP.NavFeed.read(NAVS[Number(n[3])])) : /^cruisenav/.test(n) ? NP.page(NP.NavFeed.read(NAVS[1])) : /^navall/.test(n) ? NP.page(NP.NavFeed.read(NAVS[3])) : P.make(pg, c, { rows: ['gear', 'range', 'oil'], song: { title: 'N\u01a1i N\u00e0y C\u00f3 Anh', artist: 'S\u01a1n T\u00f9ng M-TP' } }) });
    show(); cr.layers.forEach((l, r) => out.onLayer(r, 'shown')); show(); for (let i = 0; i < 80; i++) out.step();
    if (/^cruise/.test(n)) LIM[n] = [80, 0];
    if (LIM[n]) { const s = new LimitSign(cr, { fill: R.fonts('big').fill, ref: R.fonts('big').fill.asset(cr, 'panel') }); s.show({ limit: LIM[n][0] }, LIM[n][1]); }
    if (/^road/.test(n)) { const RR = require(B + 'roadsign'), f = R.fonts('big').fill, q = require('../test/road_signs.json')[Number(n.slice(4)[0]) || 0], font = { fill: f, ref: f.asset(cr, 'panel') }, s = new LimitSign(cr, font); s.show({ limit: 60 }, 0); new RR.RoadSignLayer(cr, font).show({ dist: 180, id: 'x', pic: RR.unpack(q.img) }); }
    const layers = Array.from(cr.layers);
    fs.writeFileSync(path.join(process.argv[2], n + '.js'), 'window.L=' + JSON.stringify(layers) + ';window.H=' + JSON.stringify(G.hostRect(true, 'map_to', low)) + ';window.NOMAP=' + /nomap/.test(n) + ';window.DAY=' + /day/.test(n));
}
console.log(Object.keys(V).join(' '));
