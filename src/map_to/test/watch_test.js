'use strict';
const assert = require('assert'), W = require('../apps/map_to/watch'), G = require('../apps/map_to/geometry');
const off = { activeCruiseControl: { symbolACC: 'LDM_CAR_OFF', barsColorACC: 'LDM_OFF', accBarsHUD: 0 }, cruiseCtrlSpeedHUD: 65535, statusLimiter: 'STATUS_INACTIVE' };
assert.strictEqual(W.cruiseOn(null), false); assert.strictEqual(W.cruiseOn(off), false);
assert.strictEqual(W.cruiseOn(Object.assign({}, off, { cruiseCtrlSpeedHUD: 90 })), true);
assert.strictEqual(W.cruiseOn(Object.assign({}, off, { activeCruiseControl: { symbolACC: 'LDM_CAR_ON', barsColorACC: 'LDM_OFF' } })), true);
assert.strictEqual(W.assistOn(null), false); assert.strictEqual(W.assistOn(Object.assign({}, off, { cruiseCtrlSpeedHUD: 90, ldmSymColor: 'LDM_ACTIVE' })), false, 'plain cruise control');
assert(W.assistOn({ activeCruiseControl: { accBarsHUD: 2 } }) && W.assistOn({ trafficJamAssist: { steeringWheel: 'LDM_STW_GREEN' } }) && !W.assistOn({ trafficJamAssist: { steeringWheel: 'LDM_STW_GREY' } }));
{ const s = new W.SetSpeed(), f = (sp, sym) => s.feed({ cruiseCtrlSpeedHUD: sp, ldmSymColor: sym });
    assert.strictEqual(f(65535, 'LDM_OFF'), null); assert.strictEqual(f(65535, 'LDM_STANDBY'), null, 'on, nothing set'); assert.deepStrictEqual(f(51, 'LDM_ACTIVE'), { speed: 51, active: true });
    assert.deepStrictEqual(f(65535, 'LDM_ACTIVE'), { speed: 51, active: true }, 'the number went quiet, cruise control holds'); assert.deepStrictEqual(f(56, 1), { speed: 56, active: true }); assert.deepStrictEqual(f(56, 'LDM_STANDBY'), { speed: 56, active: false });
    assert.strictEqual(f(65535, 0), null); assert.strictEqual(f(65535, 1), null, 'nothing kept from before'); assert.deepStrictEqual(f(51, undefined), { speed: 51, active: true }, 'no symbol sent'); assert.strictEqual(f(65535, undefined), null); assert.strictEqual(s.feed(null), null); }
const m = (a, b) => ({ numberCheckControlMessage1: a, numberCheckControlMessage2: b || 65534, numberCheckControlMessage3: 65535 }), c = new W.CheckControl();
c.feed(m(275), 0); assert(!c.open(1), 'listed at start: no pop-up');
c.feed(m(275, 40), 100); assert(c.open(200)); c.feed(m(275), 3000); assert(!c.open(3001), 'gone with its message');
c.feed(m(275, 41), 5000); assert(c.open(5000 + W.CC_MAX_MS - 1)); assert(!c.open(5000 + W.CC_MAX_MS), 'closes by itself');
const r = G.hostRect(false, 'map_to'), q = (r.w / r.h) / (r.src_w / r.src_h); assert(Math.abs(q - 1) < 0.01, 'stretched ' + q); assert(r.src_y + r.src_h <= 480 && r.card_bottom <= r.y + r.h);
assert(r.y + r.h <= G.STRIP_Y && r.x > 215 && r.x + r.w < 1920 - 215, 'clear of the bottom strip and of the fuel and coolant gauges');
const o = { x: 0, y: 8, w: 10, h: 648, fs: 'precision highp float;\nvarying vec2 v_uv;\nvoid main() { gl_FragColor = vec4(v_uv, 0.0, 1.0); }' }, c1 = G.clip(o);
assert.strictEqual(c1.y + c1.h, G.STRIP_Y); assert(/varying vec2 v_uv;\n#define uv_all \(v_uv \* vec2\(1\.0, 0\.98/.test(c1.fs) && /vec4\(uv_all/.test(c1.fs)); const small = { y: 0, h: 646, fs: '' }; assert.strictEqual(G.clip(small), small);
for (const low of [false, true]) { const l = G.layouts(low)[0], hr = G.hostRect(true, 'map_to', low); assert(l.w === hr.w && l.h === hr.h && hr.layout === 'map_to/' + l.name && l.w % 4 === 0 && l.h % 2 === 0); }
assert(G.SIGN_FOOT.y === G.LOW_Y && G.SIGN_FOOT.y + G.SIGN_FOOT.h <= 667, 'above the clock and the gear letter');
console.log('PASS watch and geometry');
