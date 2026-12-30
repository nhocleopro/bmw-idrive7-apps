'use strict';
/**
 * navdiagram.js - the junction of the phone's next manoeuvre, drawn on the HUD in its last 400 m (the user chose the
 * design, 2026-12-05: "B + C + E tự đổi"). navcard.js shows it in place of the small card when the message carries
 * the junction (phone.js `nav.jn`, from CarPilot's offline map); the small card stays further out and where none came.
 *
 *   NavDiagram.show(nav) -> true when the diagram is due (a junction came, within DIAG_M, not an arrival)
 *   NavDiagram.mode(nav) -> 'round' (C: a roundabout, its exit's number in the ring) | 'lanes' (E: lanes big, where the
 *                           lanes are known and the way bears off or goes on) | 'cross' (B: the junction from above)
 *   NavDiagram.key(nav)  -> what the picture depends on (the car moves on it in 2 m steps)
 *   NavDiagram.draw(cv, nav, w, h, P)   P: { c: text, near: the near colour, dim: the road's words, route: the way }
 *
 * The plane (phone.js junction): metres, the junction at 0,0, the car coming in from below (y up = forward). The route
 * runs from `back` m before the junction; the car is `back - dist` m along it. Black is see-through on the HUD, so the
 * other roads are dim greys and the way is the one bright colour. From 100 m the distance turns the near colour, the
 * road's name goes and the way gets bolder (the "sát" stage).
 */
const Toast = require('./toast');
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

const DIAG_M = 400, NEAR_M = 100;
const MINOR = '#2c3238', MAJOR = '#434b54', DIVIDER = '#39424c', CAR = '#ffffff', LANE_DIM = '#4a525b';
/** LANEMASK's arrow bits (CarPilot's LaneArrows), leftmost lane first. */
const BIT = { through: 1, left: 2, right: 4, slightLeft: 8, slightRight: 16, sharpLeft: 32, sharpRight: 64, reverse: 128, mergeLeft: 256, mergeRight: 512 };
const LANE_ANGLES = [[BIT.sharpLeft, -135], [BIT.left, -90], [BIT.slightLeft | BIT.mergeLeft, -45], [BIT.through, 0],
    [BIT.slightRight | BIT.mergeRight, 45], [BIT.right, 90], [BIT.sharpRight, 135]];

function show(nav) {
    return !!(nav && nav.jn && isNum(nav.dist) && nav.dist <= DIAG_M && !/^(arrive|stop|depart)$/.test(String(nav.type || '')));
}
function mode(nav) {
    if (nav.type === 'roundabout') return 'round';
    const dir = String(nav.dir || '');
    if (nav.jn && nav.jn.lanes && (/^slight /.test(dir) || dir === 'straight' || nav.type === 'continue')) return 'lanes';
    return 'cross';
}
/** Metres along the route sent from its first point to the car. */
function carAlong(nav) { return nav.jn.back - nav.dist; }
function key(nav) {
    const j = nav.jn, near = nav.dist <= NEAR_M;
    return ['jn', mode(nav), nav.type, nav.dir || '', nav.exit || '', nav.road || '', j.seg.length, j.route.length, j.back,
        (j.lanes || []).join('.'), (j.pref || []).map(Number).join(''), near ? 'near' : '', distWords(nav.dist), Math.round(carAlong(nav) / 2)].join('|');
}
function distWords(m) {
    if (!isNum(m) || m < 0) return '';
    if (m < 300) return Math.max(0, Math.round(m / 10) * 10) + ' m';
    return Math.round(m / 50) * 50 + ' m';
}

/** The point m metres along pts (clamped to its ends). */
function along(pts, m) {
    if (m <= 0) return pts[0];
    for (let i = 1; i < pts.length; i++) {
        const dx = pts[i][0] - pts[i - 1][0], dy = pts[i][1] - pts[i - 1][1], d = Math.hypot(dx, dy);
        if (m <= d) { const f = d ? m / d : 0; return [pts[i - 1][0] + dx * f, pts[i - 1][1] + dy * f]; }
        m -= d;
    }
    return pts[pts.length - 1];
}

/** An arrowhead at (x, y) pointing along a (radians, 0 = up, clockwise), size s (as navcard.js). */
function head(cv, x, y, a, s, c) {
    const dx = Math.sin(a), dy = -Math.cos(a), px = -dy, py = dx;
    cv.quad([[x + dx * s, y + dy * s], [x + px * s * 0.95 - dx * s * 0.15, y + py * s * 0.95 - dy * s * 0.15],
        [x - dx * s * 0.15, y - dy * s * 0.15], [x - px * s * 0.95 - dx * s * 0.15, y - py * s * 0.95 - dy * s * 0.15]], c);
}
/** A thick line through pts with round joints and ends. */
function road(cv, pts, w, c) {
    for (let i = 1; i < pts.length; i++) cv.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, c);
    for (let i = 0; i < pts.length; i++) cv.circle(pts[i][0], pts[i][1], w / 2, c);
}
/** Up to two lines of s within width px (words kept whole where they fit). */
function lines(cv, s, size, width) {
    const words = String(s || '').split(/\s+/).filter((x) => x), out = [];
    let cur = '';
    for (const wd of words) {
        const t = cur ? cur + ' ' + wd : wd;
        if (Toast.textWidth(cv, t, size, 'bold') <= width || !cur) cur = t;
        else { out.push(cur); cur = wd; if (out.length === 2) break; }
    }
    if (cur && out.length < 2) out.push(cur);
    return out.map((l) => fit(cv, l, size, width));
}
function fit(cv, s, size, width) {
    if (Toast.textWidth(cv, s, size, 'bold') <= width) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (Toast.textWidth(cv, s.slice(0, m) + '…', size, 'bold') <= width) lo = m; else hi = m - 1; }
    return s.slice(0, Math.max(1, lo)).replace(/\s+$/, '') + '…';
}

/* ---------------- the junction from above (B, C) ---------------- */

/** The roundabout's ring: its centre and radius (m) from the ring's pieces, null without any. */
function ring(j) {
    let sx = 0, sy = 0, n = 0;
    j.seg.forEach((g) => { if (g[4] === 2) { sx += g[0] + g[2]; sy += g[1] + g[3]; n += 2; } });
    if (n < 6) return null;
    const c = [sx / n, sy / n];
    let rr = 0; j.seg.forEach((g) => { if (g[4] === 2) rr += Math.hypot(g[0] - c[0], g[1] - c[1]) + Math.hypot(g[2] - c[0], g[3] - c[1]); });
    return { c: c, r: rr / n };
}

function junction(cv, nav, bx, by, s, P, near) {
    const j = nav.jn, rg = mode(nav) === 'round' ? ring(j) : null;
    // a roundabout is centred on its ring and drawn so the ring is a fifth of the box across, whatever its size
    const k = rg ? Math.min((s * 0.46) / j.r * 2.2, (s * 0.2) / Math.max(rg.r, 4)) : (s * 0.46) / j.r;
    const ox = rg ? rg.c[0] : 0, oy = rg ? rg.c[1] : 0, cx = bx + s / 2, cy = by + (rg ? s * 0.45 : s * 0.52);
    const X = (x) => clamp(cx + (x - ox) * k, bx - s, bx + 2 * s), Y = (y) => clamp(cy - (y - oy) * k, by - s, by + 2 * s);
    const inBox = (p) => p[0] >= bx && p[0] <= bx + s && p[1] >= by && p[1] <= by + s;
    const minor = Math.max(5, Math.round(s * 0.035)), major = Math.max(8, Math.round(s * 0.06));
    // the other roads: minor ones first, the big roads and the roundabout's ring over them
    [0, 1, 2].forEach((kind) => j.seg.forEach((g) => {
        if (g[4] !== kind) return;
        road(cv, [[X(g[0]), Y(g[1])], [X(g[2]), Y(g[3])]], kind === 0 ? minor : major, kind === 0 ? MINOR : MAJOR);
    }));
    // the way through, bolder once near; the head where it leaves the picture
    const rw = Math.round(Math.max(6, s * 0.05) * (near ? 1.3 : 1)), hs = rw * 1.5;
    // the way, cut where it leaves the box less the head's length, so the head stays inside
    let pts = j.route.map((p) => [X(p[0]), Y(p[1])]).filter((p, i, a) => i === 0 || Math.hypot(p[0] - a[i - 1][0], p[1] - a[i - 1][1]) > 0.5);
    if (pts.length < 2) pts = [pts[0], [pts[0][0], pts[0][1] - 1]];
    const lastIn = pts.reduce((m, p, i) => inBox(p) ? i : m, -1);
    if (lastIn >= 0 && lastIn < pts.length - 1) {
        const a0 = pts[lastIn], b0 = pts[lastIn + 1];
        let lo = 0, hi = 1;
        for (let it = 0; it < 12; it++) { const t = (lo + hi) / 2; if (inBox([a0[0] + (b0[0] - a0[0]) * t, a0[1] + (b0[1] - a0[1]) * t])) lo = t; else hi = t; }
        pts = pts.slice(0, lastIn + 1).concat([[a0[0] + (b0[0] - a0[0]) * lo, a0[1] + (b0[1] - a0[1]) * lo]]);
    }
    const e = pts[pts.length - 1], f = pts[pts.length - 2], el = Math.hypot(e[0] - f[0], e[1] - f[1]) || 1;
    const ang = Math.atan2(e[0] - f[0], -(e[1] - f[1])), back = Math.min(hs * 1.1, el * 0.8);
    pts[pts.length - 1] = [e[0] - (e[0] - f[0]) / el * back, e[1] - (e[1] - f[1]) / el * back];
    road(cv, pts, rw, P.route);
    head(cv, pts[pts.length - 1][0], pts[pts.length - 1][1], ang, hs, P.route);
    // the roundabout's exit, big in the middle of its ring
    if (rg && nav.exit) {
        const size = Math.round(Math.min(s * 0.16, rg.r * k * 1.15));
        cv.text(String(nav.exit), X(rg.c[0]), Math.round(Y(rg.c[1]) + size * 0.36), size, P.c, { font: 'bold', align: 'center', literal: true });
    }
    // the car: on the way while within it, else where the way comes into the picture
    const at = carAlong(nav), p = along(j.route, Math.max(0, at));
    cv.circle(X(p[0]), Y(p[1]), Math.max(5, Math.round(s * 0.038)), CAR);
}

/* ---------------- the lanes (E, and a small strip under B's words) ---------------- */

function lanesStrip(cv, j, x, y, w, h, P) {
    const n = j.lanes.length, lw = Math.min(w / n, h * 0.75), x0 = x + (w - lw * n) / 2;
    const sw = Math.max(3, Math.round(lw * 0.1)), hs = sw * 1.7;
    const top = y + h * 0.06, mid = y + h * 0.46, bottom = y + h * 0.76, len = h * 0.3;
    for (let i = 0; i < n; i++) {
        const cx = x0 + lw * (i + 0.5), m = j.lanes[i], c = j.pref[i] ? P.route : LANE_DIM;
        cv.line(cx, bottom, cx, mid, sw, c);
        LANE_ANGLES.forEach(([bits, deg]) => {
            if (!(m & bits)) return;
            if (deg === 0) { cv.line(cx, mid, cx, top + hs * 0.6, sw, c); head(cv, cx, top + hs * 0.4, 0, hs, c); return; }
            const a = deg * Math.PI / 180, ex = cx + Math.sin(a) * len * 0.8, ey = mid - Math.cos(a) * len;
            cv.line(cx, mid, ex, ey, sw, c); cv.circle(cx, mid, sw / 2, c);
            head(cv, ex, ey, a, hs, c);
        });
        if (m & BIT.reverse) {
            const lx = cx - lw * 0.24, ty = top + h * 0.14;
            road(cv, [[cx, mid], [cx, ty], [lx, ty], [lx, mid - h * 0.06]], sw, c);
            head(cv, lx, mid - h * 0.02, Math.PI, hs, c);
        }
        // BMW's mark under the lanes to take
        if (j.pref[i]) { const t = Math.max(4, lw * 0.14); cv.quad([[cx, y + h - t * 1.3], [cx + t, y + h], [cx, y + h], [cx - t, y + h]], P.route); }
        if (i > 0) {
            const dx = x0 + lw * i;
            for (let d = y; d < y + h * 0.9; d += 12) cv.line(dx, d, dx, Math.min(d + 6, y + h * 0.9), 2, DIVIDER);
        }
    }
}

/* ---------------- the picture ---------------- */

function draw(cv, nav, w, h, P) {
    cv.clear();
    const md = mode(nav), near = nav.dist <= NEAR_M, distCol = near ? P.near : P.c, j = nav.jn;
    const big = Math.round(h * 0.2), small = Math.max(16, Math.round(h * 0.085));       // the words stay readable on a small one
    if (md === 'lanes') {
        Toast.text(cv, distWords(nav.dist), 0, Math.round(h * 0.22), big, distCol, 'bold');
        if (nav.road && !near) Toast.text(cv, fit(cv, String(nav.road), small, w), 0, Math.round(h * 0.34), small, P.dim, 'bold');
        lanesStrip(cv, j, 0, Math.round(h * 0.4), w, Math.round(h * 0.48), P);
        const by = Math.round(h * 0.93), bh = Math.max(4, Math.round(h * 0.03)), f = clamp(nav.dist / DIAG_M, 0, 1);
        cv.roundRect(0, by, w, bh, 2, MINOR);
        cv.roundRect(0, by, Math.max(bh, Math.round(w * f)), bh, 2, P.route);
        return cv;
    }
    const s = h, bx = w - s, tw = bx - Math.round(h * 0.06);
    junction(cv, nav, bx, 0, s, P, near);
    Toast.text(cv, distWords(nav.dist), 0, Math.round(h * 0.3), big, distCol, 'bold');
    let ty = Math.round(h * 0.3) + Math.round(small * 1.6);
    if (md === 'round' && nav.exit) { Toast.text(cv, 'Lối ra thứ ' + nav.exit, 0, ty, small, P.route, 'bold'); ty += Math.round(small * 1.35); }
    if (nav.road && !near) lines(cv, String(nav.road), small, tw).forEach((l) => { Toast.text(cv, l, 0, ty, small, P.dim, 'bold'); ty += Math.round(small * 1.3); });
    if (md === 'cross' && j.lanes) lanesStrip(cv, j, 0, Math.round(h * 0.7), tw, Math.round(h * 0.28), P);
    return cv;
}

/* ---------------- made-up junctions (the page's test button, the self-test, previews) ---------------- */

/** A straight road from a to b in 8 m pieces, as the phone sends them. */
function piece(out, a, b, kind) {
    const n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 8));
    for (let i = 0; i < n; i++) out.push([a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n, a[0] + (b[0] - a[0]) * (i + 1) / n, a[1] + (b[1] - a[1]) * (i + 1) / n, kind]);
}
/** 'cross' (a right turn, lanes known), 'left' (a left turn at a five-way), 'round' (a roundabout, its third exit), 'fork' (bearing right off a big road, lanes). */
function demo(kind) {
    const seg = [];
    if (kind === 'round') {
        const c = [0, 22], R = 18, ring = [];
        for (let t = 0; t <= 360; t += 20) ring.push([c[0] + R * Math.cos(t * Math.PI / 180), c[1] + R * Math.sin(t * Math.PI / 180)]);
        for (let i = 1; i < ring.length; i++) seg.push([ring[i - 1][0], ring[i - 1][1], ring[i][0], ring[i][1], 2]);
        piece(seg, [0, 4], [0, -60], 1); piece(seg, [18, 22], [62, 22], 1); piece(seg, [0, 40], [0, 70], 0); piece(seg, [-12.7, 34.7], [-46, 68], 1);
        const route = [[0, -60], [0, 4]];
        for (let t = -75; t <= 135; t += 15) route.push([c[0] + R * Math.cos(t * Math.PI / 180), c[1] + R * Math.sin(t * Math.PI / 180)]);
        route.push([-44, 66]);
        return { r: 70, back: 60, seg: seg, route: route, lanes: null, pref: null };
    }
    if (kind === 'fork') {
        piece(seg, [0, -50], [0, 50], 1); piece(seg, [0, 0], [34, 40], 1);
        return { r: 50, back: 50, seg: seg, route: [[0, -50], [0, 0], [12, 16], [34, 40]], lanes: [1, 1, 1, 1 | 16, 16], pref: [false, false, false, true, true] };
    }
    if (kind === 'left') {
        piece(seg, [0, -40], [0, 40], 1); piece(seg, [-40, 0], [40, 0], 1); piece(seg, [0, 0], [30, -28], 0); piece(seg, [-14, 0], [-14, 30], 0);
        return { r: 40, back: 40, seg: seg, route: [[0, -40], [0, 0], [-40, 0]], lanes: null, pref: null };
    }
    piece(seg, [0, -40], [0, 40], 1); piece(seg, [-40, 0], [40, 0], 1); piece(seg, [0, 0], [-26, -30], 0); piece(seg, [14, 0], [14, 26], 0);
    return { r: 40, back: 40, seg: seg, route: [[0, -40], [0, 0], [40, 0]], lanes: [2 | 1, 1, 1 | 4], pref: [false, false, true] };
}

module.exports = { show, mode, key, draw, demo, DIAG_M, NEAR_M, BIT, along };
