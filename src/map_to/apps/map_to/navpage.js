'use strict';
/**
 * navpage.js - the phone's guidance (CarPilot) on the right-hand side while it guides: the arrow of the next manoeuvre on
 * a blue tile, the distance to it, what to do in words, and the minutes, the way left and the time of arrival.
 * CarPilot sends it to HUD Widgets (the phone link), which passes it on in a small file (its limitshare.js, 0.7.1):
 *   { v: 1, n, nav: { type, dir, dist m, road, exit, text, left m, secs, eta 'HH:MM', kmh } | null }
 * NavFeed reads it; page() makes the page readouts.js lays out; arrowPixels() draws the arrow (one byte a pixel).
 */
const fs = require('fs');
const FILE = '/dev/shm/hud-widgets/nav.json', STALE_MS = 6000, AHEAD_MS = 2500;
const num = (x) => typeof x === 'number' && isFinite(x);
const str = (x, n) => (typeof x === 'string' ? x.normalize('NFC').replace(/\s+/g, ' ').trim().slice(0, n) : '');

class NavFeed {
    constructor(file) { this.file = file || process.env.MAPTO_NAV_FILE || FILE; this.n = null; this.at = -Infinity; this.v = null; }
    /** Reads the file; now: a clock that never jumps (ms). */
    poll(now) {
        let m = null;
        try { const s = fs.readFileSync(this.file, 'utf8'); if (s.length < 1200) m = JSON.parse(s); } catch (e) { /* HUD Widgets not there or older, or its link off */ }
        if (!m || typeof m !== 'object' || !num(m.n)) { this.n = null; this.v = null; this.at = -Infinity; return; }
        // as limit.js: the first read may be an old file
        if (this.n !== null && m.n !== this.n) { this.at = now; this.v = NavFeed.read(m.nav); }
        this.n = m.n;
    }
    static read(n) {
        if (!n || typeof n !== 'object' || !num(n.dist) || n.dist < 0 || n.dist > 99000 || !str(n.type, 16)) return null;
        const exit = num(n.exit) && n.exit >= 1 && n.exit <= 9 ? Math.round(n.exit) : null;
        return { type: str(n.type, 16), dir: str(n.dir, 16), dist: n.dist, road: str(n.road, 60), exit, text: str(n.text, 90),
            left: num(n.left) && n.left >= 0 ? n.left : null, secs: num(n.secs) && n.secs >= 0 ? n.secs : null, eta: /^\d{1,2}:\d\d$/.test(n.eta) ? n.eta : '', kmh: num(n.kmh) && n.kmh > 0 ? n.kmh : 0 };
    }
    /** The manoeuvre ahead or null; between the phone's messages the car goes on at its speed. */
    get(now) {
        if (now - this.at > STALE_MS || !this.v) return null;
        const v = this.v, on = v.kmh / 3.6 * Math.min(now - this.at, AHEAD_MS) / 1000;
        return on > 0 ? Object.assign({}, v, { dist: Math.max(0, v.dist - on) }) : v;
    }
}

/* ---------------- the words ---------------- */

const comma = (x) => x.toFixed(1).replace('.', ',');
/** [number, unit]: 10 m steps under 300 m, 50 m steps to 1 km, then 0,1 km, whole km from 10 (as HUD Widgets' card). */
function distParts(m) {
    if (m < 300) return [String(Math.max(0, Math.round(m / 10) * 10)), 'm'];
    if (m < 950) return [String(Math.round(m / 50) * 50), 'm'];
    if (m < 9950) return [comma(Math.round(m / 100) / 10), 'km'];
    return [String(Math.round(m / 1000)), 'km'];
}
/** Which arrow: straight | left | right | slight left | ... | uturn | roundabout | arrive. */
function arrowKind(n) {
    if (n.type === 'arrive' || n.type === 'stop') return 'arrive';
    if (n.type === 'roundabout') return 'roundabout';
    if (/^u-?turn$/.test(n.dir)) return 'uturn';
    if (/^(sharp |slight )?(left|right)$/.test(n.dir)) return n.dir;
    return 'straight';
}
const SAY = { straight: '\u0110i th\u1eb3ng', left: 'R\u1ebd tr\u00e1i', right: 'R\u1ebd ph\u1ea3i', 'slight left': 'Ch\u1ebfch tr\u00e1i', 'slight right': 'Ch\u1ebfch ph\u1ea3i',
    'sharp left': 'Ngo\u1eb7t tr\u00e1i', 'sharp right': 'Ngo\u1eb7t ph\u1ea3i', uturn: 'Quay \u0111\u1ea7u', arrive: '\u0110\u1ebfn n\u01a1i' };
/** The phone's own words, or ours from the manoeuvre where an older CarPilot sends none. */
function words(n) {
    if (n.text) return n.text;
    const k = arrowKind(n);
    if (k === 'roundabout') return 'V\u00e0o v\u00f2ng xuy\u1ebfn' + (n.exit ? ', l\u1ed1i ra ' + n.exit : '') + (n.road ? ' v\u00e0o ' + n.road : '');
    return SAY[k] + (n.road ? (k === 'arrive' ? ': ' : k === 'straight' ? ' theo ' : ' v\u00e0o ') + n.road : '');
}
/** The page of a manoeuvre (NavFeed's): { nav: { arrow, deg, dist, unit, text, stats: [{ v, label }] } }. */
function page(n) {
    const [dist, unit] = distParts(n.dist), stats = [], k = arrowKind(n);
    if (n.secs !== null) { const min = Math.max(1, Math.round(n.secs / 60)); stats.push(min < 60 ? { v: String(min), label: 'ph\u00fat' } : { v: Math.floor(min / 60) + ':' + ('0' + min % 60).slice(-2), label: 'gi\u1edd' }); }
    if (n.left !== null) stats.push(n.left < 950 ? { v: String(Math.round(n.left / 50) * 50), label: 'm n\u1eefa' } : { v: n.left < 99500 ? comma(n.left / 1000) : String(Math.round(n.left / 1000)), label: 'km n\u1eefa' });
    if (n.eta) stats.push({ v: n.eta, label: '\u0111\u1ebfn l\u00fac' });
    return { nav: { arrow: k, deg: k === 'roundabout' ? exitAngle(n.dir) : 0, dist, unit, text: words(n), stats }, items: [] };
}
/** One line for the log: only what the driver would call a change. */
const brief = (n) => arrowKind(n) + (n.exit ? ' exit ' + n.exit : '') + (n.road ? ' onto ' + n.road : '');

/* ---------------- the arrow ---------------- */

/** The exit's angle on a roundabout (degrees clockwise from straight up), from its direction words. */
function exitAngle(dir) {
    return { 'sharp right': 135, right: 90, 'slight right': 45, 'slight left': -45, left: -90, 'sharp left': -135, uturn: -160 }[dir] || 0;
}
const ARROW = 96;
/** The arrow as ARROW x ARROW bytes (255 the arrow, about 110 a roundabout's ring), after HUD Widgets' navcard.js. */
function arrowPixels(kind, deg) {
    const S = ARROW, px = new Float32Array(S * S), s = S;
    const each = (f, a) => { for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const c = Math.min(1, Math.max(0, 0.5 - f(x + 0.5, y + 0.5))) * a; if (c > px[y * S + x]) px[y * S + x] = c; } };
    const seg = (x1, y1, x2, y2, w, a) => each((x, y) => { const dx = x2 - x1, dy = y2 - y1, l = dx * dx + dy * dy, t = l ? Math.min(1, Math.max(0, ((x - x1) * dx + (y - y1) * dy) / l)) : 0; return Math.hypot(x - x1 - dx * t, y - y1 - dy * t) - w / 2; }, a);
    const road = (pts, w) => { for (let i = 1; i < pts.length; i++) seg(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, 1); };
    const disc = (cx, cy, r, a) => each((x, y) => Math.hypot(x - cx, y - cy) - r, a);
    // three corners, either way round
    const tri = (p) => { const o = (p[1][0] - p[0][0]) * (p[2][1] - p[0][1]) - (p[1][1] - p[0][1]) * (p[2][0] - p[0][0]) > 0 ? 1 : -1;
        each((x, y) => { let d = -Infinity; for (let i = 0; i < 3; i++) { const a = p[i], b = p[(i + 1) % 3], ex = b[0] - a[0], ey = b[1] - a[1]; d = Math.max(d, -o * (ex * (y - a[1]) - ey * (x - a[0])) / Math.hypot(ex, ey)); } return d; }, 1); };
    // a head at (x, y) pointing along a (radians, 0 = up, clockwise)
    const head = (x, y, a, hs) => { const dx = Math.sin(a), dy = -Math.cos(a), qx = -dy, qy = dx; tri([[x + dx * hs, y + dy * hs], [x + qx * hs * 0.95 - dx * hs * 0.15, y + qy * hs * 0.95 - dy * hs * 0.15], [x - qx * hs * 0.95 - dx * hs * 0.15, y - qy * hs * 0.95 - dy * hs * 0.15]]); };
    let w = s * 0.13, hs = s * 0.2;
    const cx = s / 2, bottom = s * 0.88;
    if (kind === 'arrive') {
        // a map pin: a round head over a point, a hole in it
        const r = s * 0.25, hy = s * 0.38;
        tri([[cx - r * 0.86, hy + r * 0.5], [cx + r * 0.86, hy + r * 0.5], [cx, s * 0.9]]); disc(cx, hy, r, 1);
        for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const d = Math.hypot(x + 0.5 - cx, y + 0.5 - hy) - r * 0.42; if (d < 0.5) px[y * S + x] *= Math.min(1, Math.max(0, d + 0.5)); }
    } else if (kind === 'roundabout') {
        const r = s * 0.19, ry = s * 0.5, a = deg * Math.PI / 180, ex = cx + Math.sin(a) * r, ey = ry - Math.cos(a) * r;
        w *= 0.8; hs *= 0.75;          // slimmer than a turn's: the ring must stay a ring
        each((x, y) => Math.abs(Math.hypot(x - cx, y - ry) - r) - w * 0.5, 0.4);
        road([[cx, s * 0.9], [cx, ry + r]], w);
        // the way round, against the clock (traffic on the right) from the entry to the exit
        const pts = []; let a1 = deg; if (a1 >= 180) a1 -= 360;
        for (let t = 180; t >= a1; t -= 10) { const q = t * Math.PI / 180; pts.push([cx + Math.sin(q) * r, ry - Math.cos(q) * r]); }
        pts.push([ex, ey]); road(pts, w);
        const len = s * 0.07, tx = ex + Math.sin(a) * len, ty = ey - Math.cos(a) * len;
        road([[ex, ey], [tx, ty]], w); head(tx, ty, a, hs);
    } else if (kind === 'uturn') {
        const rx = cx + s * 0.16, lx = cx - s * 0.18, top = s * 0.34, pts = [[rx, bottom], [rx, top]];
        for (let t = 0; t <= 180; t += 15) { const q = t * Math.PI / 180; pts.push([(rx + lx) / 2 + Math.cos(q) * (rx - lx) / 2, top - Math.sin(q) * (rx - lx) / 2]); }
        pts.push([lx, s * 0.6]); road(pts, w); head(lx, s * 0.6 + hs * 0.6, Math.PI, hs);
    } else if (kind === 'straight') {
        road([[cx, bottom], [cx, s * 0.3]], w); head(cx, s * 0.29, 0, hs);
    } else {
        // turns: up to the junction, then off at the turn's angle
        const sign = /right/.test(kind) ? 1 : -1, d = /slight/.test(kind) ? 45 : /sharp/.test(kind) ? 135 : 90, a = sign * d * Math.PI / 180;
        const jy = d === 135 ? s * 0.24 : d === 45 ? s * 0.52 : s * 0.42, jx = cx - sign * s * (d === 90 ? 0.14 : d === 135 ? 0.22 : 0.1), len = d === 90 ? s * 0.26 : d === 135 ? s * 0.4 : s * 0.3;
        const tx = jx + Math.sin(a) * len, ty = jy - Math.cos(a) * len;
        road([[jx, bottom], [jx, jy], [tx, ty]], w); head(tx + Math.sin(a) * hs * 0.2, ty - Math.cos(a) * hs * 0.2, a, hs);
    }
    const out = Buffer.alloc(S * S);
    for (let i = 0; i < out.length; i++) out[i] = Math.round(px[i] * 255);
    return out;
}

/* the tile: a blue rounded square, the arrow white on it */
const TILE = 76;
const TILE_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_arrow;
void main() {
    vec2 p = (v_uv - 0.5) * ${TILE}.0, q = abs(p) - ${(TILE / 2 - 17).toFixed(1)};
    float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 15.0;
    float tile = 1.0 - smoothstep(-0.7, 0.7, d), a = texture2D(u_arrow, (v_uv - 0.5) * 1.16 + 0.5).r;
    vec3 c = mix(vec3(0.13, 0.46, 0.98) * (1.0 - 0.22 * v_uv.y), vec3(1.0), a);
    gl_FragColor = vec4(c, tile);
}`;

module.exports = { NavFeed, page, words, distParts, arrowKind, exitAngle, arrowPixels, brief, ARROW, TILE, TILE_FS, FILE, STALE_MS };
