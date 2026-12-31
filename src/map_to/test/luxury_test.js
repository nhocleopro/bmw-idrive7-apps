'use strict';
/* The dials after other makes: in the menu, baked, and every page's text inside the calm middle of the dial. */
const assert = require('assert'), A = '../apps/map_to/', D = require(A + 'design'), R = require(A + 'readouts'), P = require(A + 'pages'), spec = require(A + 'app.json');
const HUB = 158, menu = spec.settings.find((s) => s.key === 'dials').options.map((o) => o[0]);
assert.deepStrictEqual(menu, Object.keys(D.DIALS), 'menu and looks agree');
const lux = Object.keys(D.DIALS).filter((k) => D.DIALS[k].lux); assert.strictEqual(lux.length, 18);
lux.forEach((k) => ['speed', 'revs'].forEach((s) => { const f = R.face(k, s); assert.strictEqual(f.length, 540 * 540, k); assert(f.reduce((n, x) => n + (x > 128), 0) > 800, k + ' ' + s + ' has its print'); }));
const cars = [{ stage: 'D', gear: 8, range: 1010, oil: 136, avgFuel: 17.4, avgSpeed: 146, tripKm: 1288, tripMin: 1325, tyres: [2.4, 2.4, 2.5, 2.5], tyreTemps: [31, 32, 34, 33], torque: 415, rpm: 6900, boost: 1.8, gLat: 0.3, gLong: -0.2 }];
const bad = [], C = R.PLACES.lux;
assert.deepStrictEqual(spec.settings.find((s) => s.key === 'font').options.map((o) => o[0]), Object.keys(D.FONTS), 'menu and fonts agree');
Object.keys(D.FONTS).forEach((font) => {
Object.keys(D.DIALS).forEach((k) => ['speed', 'revs'].forEach((s) => { const n = D.DIALS[k].bmw !== undefined ? 704 * 648 : 540 * 540, p = R.face(k, s, font); assert.strictEqual(p.length, n, font + ' ' + k); assert(p.reduce((q, x) => q + (x > 128), 0) > 400, font + ' ' + k + ' ' + s + ' has its print'); }));
const f = { big: R.fonts('big', font).fill, text: R.fonts('text', font).fill, song: R.fonts('song', font).fill };
const check = (what, l, cx) => {
    if (!l.text) return; const w = f[l.font].measure(l.text, l.h, 0).width, x0 = l.align === 'left' ? l.x : l.align === 'right' ? l.x + l.w - w : l.x + (l.w - w) / 2;
    // letters fill about 0.2 to 0.8 of the line's height
    [[x0, 0.24], [x0 + w, 0.24], [x0, 0.78], [x0 + w, 0.78]].forEach((q) => { const r = Math.hypot(q[0] - cx, l.y + l.h * q[1] - 360); if (r > HUB) bad.push(font + ' ' + what + ' ' + l.slot + ' "' + l.text + '" ' + r.toFixed(0)); });
};
const pg = (id) => P.make(id, cars[0], { rows: ['gear', 'range', 'oil'], song: { title: 'N\u01a1i N\u00e0y C\u00f3 Anh Remix Dai Lam', artist: 'S\u01a1n T\u00f9ng M-TP' } });
P.IDS.forEach((id) => { const L = R.layout('lux', pg(id), font); L.forEach((l) => check(id, l, 1516)); if (id === 'tyres') { L.filter((l) => l.slot !== 'wheelUnit').forEach((l) => { const w = f.text.measure(l.text, l.h, 0).width, in_ = l.align === 'right' ? 1516 - (l.x + l.w) : l.x - 1516; if (w > l.w || in_ < 23 + 8) bad.push(font + ' tyres ' + l.text + ' runs into the car'); }); return; }
    L.filter((l) => /^label/.test(l.slot)).forEach((l) => { const v = L.find((m) => m.slot === l.slot.replace('label', 'value')), a = l.x + f.text.measure(l.text, l.h, 0).width, b = v.x + v.w - f.text.measure(v.text, v.h, 0).width; if (a + 4 > b) bad.push(font + ' ' + id + ' ' + l.text + ' runs into ' + v.text); }); });
R.speedLines('lux', 268, font).forEach((l) => check('speed', l, 404));
});
assert.deepStrictEqual(bad, []); console.log('PASS other makes\' dials');
