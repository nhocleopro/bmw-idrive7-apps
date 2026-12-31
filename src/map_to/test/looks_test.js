'use strict';
/* What stands at the top in the middle and in the middle of the right-hand page, as looks and pages change: nothing is left behind. */
const assert = require('assert'), A = '../apps/map_to/', R = require(A + 'readouts'), P = require(A + 'pages'), D = require(A + 'design'), G = require(A + 'geometry');
let n = 1; const L = new Map(), put = (kind) => (o) => { const r = n++; L.set(r, Object.assign({ kind, u: {} }, o)); return r; };
const cr = { effect: put('effect'), asset: put('asset'), font: put('font'), text: put('text'), pixels: () => true, uniform: (r, k, v) => { assert(L.has(r), 'uniform on a dropped layer'); L.get(r).u[k] = v; }, bind: () => true, set: (r, o) => { assert(L.has(r), 'set on a dropped layer'); Object.assign(L.get(r), o); }, setText: () => true, textStyle: () => true, drop: (r) => L.delete(r) };
const car = { stage: 'D', gear: 4, range: 410, oil: 96, tyres: [2.4, 2.4, 1.6, 2.5], tyreTemps: [31, 32, 34, 33], torque: 315, rpm: 4300, boost: 0.8, gLat: 0.3, gLong: -0.2 };
const of = (fs) => Array.from(L.values()).filter((l) => l.fs === fs), out = new R.Readouts(cr, { dials: 'stock', theme: 'm' });
const show = (page, rpm) => { const go = () => { out.show({ speed: 78, kmh: 78, rpm: rpm || 4300, page: P.make(page, car, { rows: ['gear', 'range', 'oil'] }) }); L.forEach((l, r) => out.onLayer(r, 'shown')); }; go(); go(); };
const look = (k) => { out.want(k, 'm'); L.forEach((l, r) => out.onLayer(r, 'shown')); out.want(k, 'm'); assert.strictEqual(out.set.name, k); };
show('tyres'); assert(out.up()); assert.strictEqual(of(D.BADGE_FS).length, 1); assert.strictEqual(of(D.CAR_FS).length, 1); assert.deepStrictEqual(of(D.CAR_FS)[0].u.u_low, [0, 0, 1, 0]);
show('gforce'); assert.strictEqual(of(D.CAR_FS).length, 0); assert.strictEqual(of(D.G_FS).length, 1); show('tyres'); assert.strictEqual(of(D.G_FS).length, 0); assert.strictEqual(of(D.CAR_FS).length, 1);
look('gemelli'); show('tyres', 5200); assert.strictEqual(of(D.BADGE_FS).length, 0, 'shift lights in place of the badge'); assert.strictEqual(of(D.CAR_FS).length, 1);
const lights = (rpm) => { show('tyres', rpm); return of(D.SHIFT_FS)[0].u.u_n[0]; };
assert.deepStrictEqual([800, 4000, 4500, 5200, 6500, 7000].map(lights), [0, 0, 1, 4, 9, 9]); assert.strictEqual(of(D.SHIFT_FS)[0].visible, true);
['sport', 'volvo', 'navi', 'crystal', 'chicane', 'drive8'].forEach((k) => { look(k); show('tyres'); assert.strictEqual(of(D.SHIFT_FS).length + of(D.BADGE_FS).length, 0, k); assert.strictEqual(of(D.CAR_FS).length, 1); });
look('m'); assert.strictEqual(of(D.BADGE_FS).length, 1); show('own'); assert.strictEqual(of(D.CAR_FS).length, 0);
Array.from(L.values()).filter((l) => l.kind === 'effect').forEach((l) => assert(l.y + l.h <= G.STRIP_Y, 'nothing on the bottom strip'));
out.drop(); assert.strictEqual(L.size, 0, 'everything given back: ' + Array.from(L.values()).map((l) => l.kind + ' ' + (l.fs || '').length).join()); console.log('PASS looks and pages leave nothing behind');
