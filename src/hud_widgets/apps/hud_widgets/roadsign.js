'use strict';
/**
 * roadsign.js - the next prohibition or mandatory sign ahead as a picture on the HUD, with the distance to it. The phone
 * (Halo HUD 0.3.0, ios/HUDLink/Sources/RoadSigns.swift) picks the sign and sends its picture; here it is only unpacked,
 * scaled and placed. hud.js gives it a small layer of its own, like the speed limit sign (limitsign.js), in both "On" and
 * "Song toast only".
 *
 *   const rs = new RoadSign(settings, () => phone.fields().roadSign);
 *   rs.state(now) -> null | { sign, look, key }              null = no sign now
 *   RoadSign.draw(cv, sign, settings)                          sign + distance on alpha 0, in a canvas of rect()'s size
 *   RoadSign.rect(settings) -> { x, y, w, h }                  where it goes in the 800 x 480 HUD scene
 *
 * sign = { type, group: 'ban' | 'must', label, dist m, img: { s, z } | null }. img.z is base64 of a raw deflate:
 *   byte 0 = number of colours n (1..64), n x RGBA (straight alpha), then s * s colour indexes.
 * Without a picture (the page's test button, the page's preview, a phone that sends none) a simple pictogram stands in:
 * draw.js's round signs for a prohibition, a blue disc with an arrow for a mandatory sign.
 *
 * Settings: roadSign on / off; roadSignFrom, the distance it shows from; roadSignPos (PLACES), roadSignX / roadSignY from
 * there; roadSignSize; roadSignDist, the distance below / right of the sign / off. A layer on the HUD target moves BMW's
 * speed right and hides the cruise-control readout while it shows (limitsign.js).
 */
const zlib = require('zlib');
const Draw = require('./draw');
const LimitSign = require('./limitsign');
const signKind = Draw.signKind;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const WHITE = '#ffffff', BLUE = '#1c86ff';
const GAP = 8, TEST_MS = 20000, MAX_SIDE = 128, MAX_Z = 3600;
const PLACES = {
    limit: { name: 'Above the speed limit sign' },
    limitLeft: { name: 'Left of the speed limit sign' },
    right: { name: "Right of BMW's speed" },
    above: { name: 'Above the speed row, centred' },
    top: { name: 'Top of the glass, centred' },
    topLeft: { name: 'Top left of the glass' },
    topRight: { name: 'Top right of the glass' },
};
const GLASS_TOP = 122, MID_Y = 358;                                  // navcard.js
const TESTS = [
    { type: 8, group: 'ban', label: 'Cấm rẽ trái' },
    { type: 22, group: 'must', label: 'Chỉ được rẽ phải' },
    { type: 11, group: 'ban', label: 'Cấm quay đầu' },
    { type: 21, group: 'must', label: 'Chỉ được đi thẳng' },
    { type: 1101, group: 'ban', label: 'Cấm đi ngược chiều' },
];

/** The picture as { s, d: RGBA bytes }, or null when it doesn't read. The last one is kept: the phone repeats it. */
let lastZ = '', lastPic = null;
function unpack(img) {
    if (!img || typeof img.z !== 'string' || !isNum(img.s) || img.s < 16 || img.s > MAX_SIDE || img.s % 1 || img.z.length > MAX_Z) return null;
    const id = img.s + ':' + img.z;
    if (id === lastZ) return lastPic;
    lastZ = id; lastPic = null;
    try {
        const raw = zlib.inflateRawSync(Buffer.from(img.z, 'base64')), n = raw[0], at = 1 + n * 4, count = img.s * img.s;
        if (n < 1 || n > 64 || raw.length !== at + count) return null;
        const d = new Uint8Array(count * 4);
        for (let i = 0; i < count; i++) {
            const k = raw[at + i];
            if (k >= n) return null;
            for (let c = 0; c < 4; c++) d[i * 4 + c] = raw[1 + k * 4 + c];
        }
        lastPic = { s: img.s, d: d };
    } catch (e) { /* not a picture */ }
    return lastPic;
}

/** pic scaled to d x d at (x, y) of cv: each pixel the average of the area it covers, weighted by alpha. */
function paint(cv, pic, x, y, d) {
    const k = pic.s / d, N = 4;
    for (let py = 0; py < d; py++) for (let px = 0; px < d; px++) {
        let r = 0, g = 0, b = 0, a = 0;
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            const sx = Math.min(pic.s - 1, Math.floor((px + (i + 0.5) / N) * k)), sy = Math.min(pic.s - 1, Math.floor((py + (j + 0.5) / N) * k));
            const o = (sy * pic.s + sx) * 4, pa = pic.d[o + 3];
            r += pic.d[o] * pa; g += pic.d[o + 1] * pa; b += pic.d[o + 2] * pa; a += pa;
        }
        if (!a) continue;
        const o = ((y + py) * cv.w + x + px) * 4;
        cv.d[o] = Math.round(r / a); cv.d[o + 1] = Math.round(g / a); cv.d[o + 2] = Math.round(b / a); cv.d[o + 3] = Math.round(a / (N * N));
    }
}

/** The stand-in: a mandatory sign's blue disc with an arrow (or a ring, for a roundabout). */
function mandatory(cv, sign, cx, cy, d) {
    const L = String(sign.label || '').toLowerCase(), a = d * 0.24, w = Math.max(2, d * 0.09), h = a * 0.8;
    cv.circle(cx, cy, d / 2, BLUE);
    const arrow = (x0, y0, x1, y1) => {
        const an = Math.atan2(y1 - y0, x1 - x0);
        cv.line(x0, y0, x1, y1, w, WHITE);
        [0.78, -0.78].forEach((t) => cv.line(x1, y1, x1 + Math.cos(an + Math.PI * t) * h, y1 + Math.sin(an + Math.PI * t) * h, w, WHITE));
    };
    if (L.indexOf('vòng xuyến') >= 0) cv.arc(cx, cy, a - w / 2, a + w / 2, 0, 360, WHITE);
    else if (L.indexOf('trái') >= 0) arrow(cx + a, cy, cx - a, cy);
    else if (L.indexOf('phải') >= 0) arrow(cx - a, cy, cx + a, cy);
    else arrow(cx, cy + a, cx, cy - a);
}

/** 10 m steps, as the navigation card's under 300 m. */
const distText = (m) => Math.max(0, Math.round(m / 10) * 10) + ' m';

class RoadSign {
    constructor(settings, sign) { this.settings = settings; this.sign = sign; this.testUntil = 0; this.testIdx = -1; this.testAt = 0; }
    on() { const v = this.settings.get('roadSign'); return !(v === false || v === 'off' || v === 0); }
    from() { const n = Number(this.settings.get('roadSignFrom')); return n >= 50 && n <= 600 ? n : 300; }
    /** The page's test button: the next made-up sign, for 20 s, closing in. Returns it. */
    test(now) { this.testIdx = (this.testIdx + 1) % TESTS.length; this.testAt = now; this.testUntil = now + TEST_MS; return TESTS[this.testIdx]; }
    testing(now) { return now < this.testUntil; }

    state(now) {
        if (!this.on()) return null;
        const testing = this.testing(now);
        const s = testing ? Object.assign({ img: null }, TESTS[this.testIdx], { dist: 200 * (1 - (now - this.testAt) / TEST_MS) }) : this.sign ? this.sign() : null;
        if (!s || !isNum(s.dist) || s.dist < 0 || (!testing && s.dist > this.from())) return null;
        const showDist = this.settings.get('roadSignDist') !== 'off';
        return { sign: s, key: [s.group, s.type, s.label, s.img ? s.img.z : '', showDist ? distText(s.dist) : ''].join('|') };
    }
}

RoadSign.size = function (settings) { const n = Number(settings.get('roadSignSize')); return n >= 36 && n <= 120 ? Math.round(n) : 60; };

/** The layer's size and, in it, the sign's corner (sx, sy) and the distance's text size. */
function box(settings) {
    const d = RoadSign.size(settings), where = settings.get('roadSignDist'), t = Math.round(d * 0.34);
    if (where === 'off') return { d: d, w: d, h: d, sx: 0, t: t, where: 'off' };
    if (where === 'right') return { d: d, w: d + 6 + Math.round(t * 3.1), h: d, sx: 0, t: t, where: 'right' };
    const w = Math.max(d, Math.round(t * 3.1));
    return { d: d, w: w, h: d + 4 + t, sx: Math.round((w - d) / 2), t: t, where: 'below' };
}

RoadSign.draw = function (cv, sign, settings) {
    cv.clear();
    const b = box(settings), pic = cv.isPage ? null : unpack(sign.img);         // a page can't draw pixels (pageview.js)
    if (pic) paint(cv, pic, b.sx, 0, b.d);
    else if (sign.group === 'must') mandatory(cv, sign, b.sx + b.d / 2, b.d / 2, b.d - 2);
    else Draw.signIcon(cv, signKind(sign), b.sx + b.d / 2, b.d / 2, b.d - 2);
    const o = { font: 'bold', literal: true };
    if (b.where === 'below') cv.text(distText(sign.dist), Math.round(b.w / 2), b.h - Math.round(b.t * 0.15), b.t, WHITE, Object.assign(o, { align: 'center' }));
    else if (b.where === 'right') cv.text(distText(sign.dist), b.d + 6, Math.round(b.d / 2 + b.t * 0.36), b.t, WHITE, o);
    return cv;
};

RoadSign.rect = function (settings) {
    const b = box(settings), l = LimitSign.rect(settings), pos = PLACES[settings.get('roadSignPos')] ? settings.get('roadSignPos') : 'limit';
    let x, y;                                                                     // of the sign itself; the distance hangs off it
    if (pos === 'limitLeft') { x = l.x - GAP - (b.w - b.sx); y = l.y + l.h / 2 - b.d / 2; }
    else if (pos === 'right') { x = 372; y = MID_Y - b.d / 2; }
    else if (pos === 'above') { x = 400 - b.w / 2 + b.sx; y = 300 - b.h; }
    else if (pos === 'top') { x = 400 - b.w / 2 + b.sx; y = GLASS_TOP; }
    else if (pos === 'topLeft') { x = 130 + b.sx; y = GLASS_TOP; }
    else if (pos === 'topRight') { x = 670 - b.w + b.sx; y = GLASS_TOP; }
    else { x = l.x + l.w / 2 - b.d / 2; y = l.y - GAP - b.h; }
    const dx = Number(settings.get('roadSignX')) || 0, dy = Number(settings.get('roadSignY')) || 0;
    return { x: clamp(Math.round(x - b.sx + dx), 0, 800 - b.w), y: clamp(Math.round(y + dy), 0, 480 - b.h), w: b.w, h: b.h };
};

RoadSign.PLACES = PLACES;
RoadSign.TESTS = TESTS;
RoadSign.unpack = unpack;
module.exports = RoadSign;
