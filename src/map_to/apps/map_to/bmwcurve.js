'use strict';
/**
 * bmwcurve.js - the outer line of BMW's own scales on the iDrive 7 cluster (left side, panel pixels), read off
 * straight-on pictures of three cars (Nov/Dec 2026: a 530e, a petrol car with the km/h scale, an M car), not off this
 * X3. The right side is its mirror. Both scales have 7 equal steps along it: 0 20 40 60 100 140 200 260 km/h and 0-7.
 * Used by the app (needle), and by tools/bake.html (faces and the field picture).
 */
(function (root) {
    const PTS = [[414, 641], [312, 640], [272, 627], [240, 600], [194, 538], [142, 460], [107, 392], [95, 334], [112, 280], [164, 212], [236, 149], [318, 101], [400, 70], [560, 44], [724, 32]];
    const QUAD = { x: 84, y: 8, w: 704, h: 648 }, SPEEDS = [0, 20, 40, 60, 100, 140, 200, 260], AIM = [560, 366];
    const path = [];
    // Catmull-Rom (centripetal) through the points, then even steps along its length
    for (let i = 0; i < PTS.length - 1; i++) {
        const p0 = PTS[i ? i - 1 : 0], p1 = PTS[i], p2 = PTS[i + 1], p3 = PTS[Math.min(PTS.length - 1, i + 2)], T = (a, b) => Math.max(1e-3, Math.pow(Math.hypot(b[0] - a[0], b[1] - a[1]), 0.5));
        const t0 = 0, t1 = t0 + T(p0, p1), t2 = t1 + T(p1, p2), t3 = t2 + T(p2, p3), L = (a, b, ta, tb, t) => [0, 1].map((k) => (tb - ta < 1e-2 ? b[k] : (a[k] * (tb - t) + b[k] * (t - ta)) / (tb - ta)));
        for (let s = 0; s < 40; s++) { const t = t1 + (t2 - t1) * s / 40, A1 = L(p0, p1, t0, t1, t), A2 = L(p1, p2, t1, t2, t), A3 = L(p2, p3, t2, t3, t), B1 = L(A1, A2, t0, t2, t), B2 = L(A2, A3, t1, t3, t); path.push(L(B1, B2, t1, t2, t)); }
    }
    path.push(PTS[PTS.length - 1]);
    const len = [0];
    for (let i = 1; i < path.length; i++) len.push(len[i - 1] + Math.hypot(path[i][0] - path[i - 1][0], path[i][1] - path[i - 1][1]));
    const LENGTH = len[len.length - 1];
    /** The point at t (0 the foot, 1 the end over the top; past the ends straight on), and the way inwards. */
    function at(t) {
        const s = Math.min(1, Math.max(0, t)) * LENGTH;
        let i = 1; while (i < len.length - 1 && len[i] < s) i++;
        const f = (s - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]), a = path[i - 1], b = path[i], j = Math.max(0, i - 6), k = Math.min(path.length - 1, i + 5);
        const dx = path[k][0] - path[j][0], dy = path[k][1] - path[j][1], n = Math.hypot(dx, dy), over = (t - Math.min(1, Math.max(0, t))) * LENGTH;
        return { x: a[0] + (b[0] - a[0]) * f + dx / n * over, y: a[1] + (b[1] - a[1]) * f + dy / n * over, nx: -dy / n, ny: dx / n };
    }
    /** km/h to the place on the scale. */
    function speedAt(v) { for (let i = 1; i < SPEEDS.length; i++) if (v <= SPEEDS[i]) return (i - 1 + (Math.max(0, v) - SPEEDS[i - 1]) / (SPEEDS[i] - SPEEDS[i - 1])) / 7; return 1; }
    /** The needle at t: from the line towards the middle of the dial, [x0, y0, x1, y1] in QUAD pixels (left side). */
    function needle(t, from, to) {
        const p = at(t), dx = AIM[0] - p.x, dy = AIM[1] - p.y, n = Math.hypot(dx, dy), mix = 0.45, ax = dx / n * mix + p.nx * (1 - mix), ay = dy / n * mix + p.ny * (1 - mix), m = Math.hypot(ax, ay);
        return [p.x + ax / m * from - QUAD.x, p.y + ay / m * from - QUAD.y, p.x + ax / m * to - QUAD.x, p.y + ay / m * to - QUAD.y];
    }
    const api = { PTS, QUAD, SPEEDS, LENGTH, at, speedAt, needle };
    if (typeof module !== 'undefined' && module.exports) module.exports = api; else root.BmwCurve = api;
}(typeof window !== 'undefined' ? window : this));
