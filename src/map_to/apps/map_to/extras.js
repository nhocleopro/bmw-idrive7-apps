'use strict';
/**
 * extras.js - four looks of this app's own (0.10.0) and three after themes the user picked (0.13.0: Sport, Navi, and one after a Volvo's cluster;
 * drawn new here, nothing of those projects is in it), on luxury.js's frame: the same places, a calm middle for the speed
 * and the page. Curve is no circle: its scale runs along PATHS (tools/bake.html puts the numbers there too),
 * the right side is the left one's mirror.
 * Three more in 0.15.0 (Crystal, Chicane, Drive 8), after themes the user picked: the idea only, no artwork or code of them.
 */
const { HEAD, TAIL } = require('./luxury');
/* half the height, the line's x at the middle (y 0), and how far it leans in per px up or down */
const PATHS = { curve: { h: 212, x: -204, lean: 0.56 }, sport: { h: 208, x: -200, lean: 0.56 }, chicane: { h: 210, x: -197, lean: 0.54 }, drive8: { h: 210, x: -224, lean: 0.60 } };
/* Volvo's arc: degrees from the foot (tools/bake.html has them too); its speed scale is finer from 20 to 180 than at the ends */
const VOLVO = { from: 118, sweep: 124, speeds: [[0, 0], [20, 0.16], [180, 0.84], [260, 1]] };
function volvoAt(kmh) {
    const S = VOLVO.speeds; for (let i = 1; i < S.length; i++) if (kmh <= S[i][0]) return S[i - 1][1] + (S[i][1] - S[i - 1][1]) * (Math.max(0, kmh) - S[i - 1][0]) / (S[i][0] - S[i - 1][0]);
    return 1;
}
const along = (p) => `
    c = vec4(0.0);
    vec2 m = vec2(p.x * u_side, p.y);
    float lean = ${p.lean.toFixed(4)}, H = ${p.h.toFixed(1)}, sl = sqrt(1.0 + lean * lean), pt = 0.5 - m.y / (2.0 * H), py = 1.0 / (2.0 * H);
    float d = (abs(m.y) * lean + ${p.x.toFixed(1)} - m.x) / sl;          // outwards from the line
    float on_path = smoothstep(-py, py, pt) * (1.0 - smoothstep(1.0 - py, 1.0 + py, pt)), plit = on_path * (1.0 - smoothstep(v - py, v + py, pt)), pa = (pt - v) * 2.0 * H, pn = exp(-abs(pt - v) * 14.0);
    float phot = u_red < 1.0 ? smoothstep(u_red - py, u_red + py, pt) * on_path : 0.0;`;

const LOOKS = {
    // a bent blade a side, as the newer BMWs have: open to the map, light running up it
    curve: { label: 'Curve', path: 'curve', accent: [0.36, 0.62, 1], hex: '#5c9eff', fs: along(PATHS.curve) + `
    vec3 lo = u_side > 0.0 ? vec3(0.10, 0.30, 0.95) : vec3(0.42, 0.10, 0.80), hi = u_side > 0.0 ? vec3(0.35, 0.85, 1.0) : vec3(1.0, 0.25, 0.42);
    float k = clamp(pt / max(v, 0.02), 0.0, 1.0), w = mix(9.0, 17.0, pt), e = d + w; vec3 own = mix(lo, hi, k * k);
    over(c, black, on_path * smoothstep(-150.0, 10.0, d) * (1.0 - smoothstep(0.0, 60.0, d)) * 0.28);
    over(c, mix(vec3(0.20, 0.24, 0.32), vec3(0.55, 0.07, 0.10), phot), on_path * line(e, w) * 0.62);
    over(c, own, plit * smoothstep(-120.0, -2.0 * w, d) * step(d, -2.0 * w) * 0.34 * k);
    over(c, own * mix(0.55, 1.0, smoothstep(-2.0 * w, 0.0, d)), plit * line(e, w));
    over(c, white, plit * line(e, w) * exp(pa * 0.06) * 0.8);
    over(c, white, on_path * line(d - 3.5, 1.1) * (0.30 + 0.65 * plit));
    over(c, white, line(pa, 1.8) * on_path * line(e - 2.0, w + 5.0));
    over(c, mix(white, vec3(1.0, 0.35, 0.35), phot), face * (0.70 + 0.30 * pn));` },

    // the Sport view: a blue bracket for the speed, a red one for the revs, open towards the middle
    sport: { label: 'Sport', path: 'sport', place: 'inner', accent: [0.30, 0.62, 1], hex: '#4c9eff', fs: along(PATHS.sport) + `
    bool left = u_side > 0.0;
    vec3 deep = left ? vec3(0.05, 0.15, 0.62) : vec3(0.46, 0.03, 0.07), pale = left ? vec3(0.62, 0.88, 1.0) : vec3(1.0, 0.60, 0.58), own = left ? vec3(0.13, 0.42, 1.0) : vec3(1.0, 0.13, 0.17);
    float e = d + 21.0, k = clamp(pt / max(v, 0.02), 0.0, 1.0), run = 1.0 - smoothstep(20.0, 215.0, m.x), end = ${(PATHS.sport.x + PATHS.sport.h * PATHS.sport.lean).toFixed(1)};
    over(c, black, on_path * smoothstep(-130.0, -30.0, d) * (1.0 - smoothstep(4.0, 62.0, d)) * 0.36);
    over(c, deep, on_path * line(e, 19.0) * 0.80);
    over(c, vec3(1.0, 0.75, 0.10), phot * line(e, 19.0) * step(0.5, fract(pt * 60.0)) * 0.55);
    over(c, mix(own, pale, k * k * 0.75), plit * line(e, 19.0));
    over(c, white, plit * line(e, 19.0) * exp(pa * 0.10) * 0.55);
    over(c, white, line(pa, 1.9) * on_path * line(e, 19.0));
    over(c, own, on_path * exp(-abs(d) * 0.12) * 0.30);
    over(c, mix(own, pale, 0.35), on_path * (line(d, 1.5) + line(d + 48.0, 1.2) * 0.85));
    over(c, mix(own, pale, 0.35), step(end, m.x) * run * (line(abs(m.y) - H, 1.6) + step(end + 26.0, m.x) * line(abs(m.y) - H + 9.0, 1.0) * 0.7));
    over(c, mix(white, pale, 0.45 * (1.0 - pn)), face);` },

    // after a Volvo with Google's system (the user's photo, 25 Dec 2026): the map from side to side, a slim grey arc filling
    // with light, marks and numbers outside it, the figures in a black pane with round corners
    volvo: { label: 'Volvo style', place: 'pane', at: volvoAt, accent: [0.86, 0.93, 1], hex: '#dbedff', fs: `
    c = vec4(0.0);
    const float B0 = ${(VOLVO.from * Math.PI / 180).toFixed(7)}, BW = ${(VOLVO.sweep * Math.PI / 180).toFixed(7)};
    vec2 m = vec2(p.x * u_side, p.y); float ma = atan(m.y, m.x); if (ma < 0.0) ma += 6.2831853;
    float nt = (ma - B0) / BW, np = 1.0 / (BW * max(r, 60.0)), arc = smoothstep(-np, np, nt) * (1.0 - smoothstep(1.0 - np, 1.0 + np, nt)), alit = arc * (1.0 - smoothstep(v - np, v + np, nt)), aa = (nt - v) * BW * r;
    float d = r - 200.0, red_ = u_red < 1.0 ? smoothstep(u_red - np, u_red + np, nt) * arc : 0.0, wide = smoothstep(-0.10, 0.02, nt) * (1.0 - smoothstep(0.98, 1.10, nt));
    vec3 ice = vec3(0.86, 0.93, 1.0);
    over(c, black, wide * smoothstep(196.0, 206.0, r) * (1.0 - smoothstep(236.0, 270.0, r)) * 0.62);
    // the pane: from the arc towards the middle of the cluster
    vec2 q2 = abs(m - vec2(-60.0, 0.0)) - vec2(182.0, 114.0) + 24.0; float pane = length(max(q2, 0.0)) + min(max(q2.x, q2.y), 0.0) - 24.0;
    float in_arc = m.x < 0.0 ? inside(r - 196.0) : 1.0;
    over(c, vec3(0.010, 0.012, 0.018), inside(pane) * in_arc * mix(1.0, 0.50, u_glass));
    over(c, mix(vec3(0.33, 0.35, 0.40), vec3(0.62, 0.12, 0.12), red_), arc * line(d, 4.2) * 0.95);
    over(c, ice, alit * exp(-abs(d) * 0.13) * (0.10 + 0.34 * exp(aa * 0.010)));
    over(c, mix(mix(ice * 0.86, white, exp(aa * 0.03)), vec3(1.0, 0.30, 0.26), red_), alit * line(d, 4.2));
    over(c, white, step(abs(nt - v), 0.2) * line(aa, 1.8) * smoothstep(186.0, 188.0, r) * (1.0 - smoothstep(212.0, 214.0, r)));
    over(c, mix(white, vec3(1.0, 0.34, 0.30), red_), face * (0.80 + 0.20 * exp(-abs(nt - v) * 12.0)));` },

    // a glowing red arc a side, a plain card behind the page
    navi: { label: 'Navi', place: 'card', accent: [1, 0.22, 0.2], hex: '#ff3833', fs: `
    c = vec4(0.0);
    vec2 m = vec2(p.x * u_side, p.y); float ma = atan(m.y, m.x); if (ma < 0.0) ma += 6.2831853;
    float nt = (ma - 1.3613568) / 3.8746309, np = 1.0 / (3.8746309 * max(r, 60.0)), on_arc = smoothstep(-np, np, nt) * (1.0 - smoothstep(1.0 - np, 1.0 + np, nt)), alit = on_arc * (1.0 - smoothstep(v - np, v + np, nt)), aa = (nt - v) * 3.8746309 * r;
    vec3 glow = vec3(1.0, 0.09, 0.08); float d = r - 238.0, band = smoothstep(170.0, 238.0, r) * inside(d);
    over(c, black, (1.0 - smoothstep(236.0, 266.0, r)) * smoothstep(150.0, -130.0, m.x) * 0.60);
    if (u_side < 0.0) { vec2 b = abs(p - vec2(0.0, -4.0)) - vec2(116.0, 98.0); float card = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 18.0;
        over(c, mix(vec3(0.135, 0.142, 0.160), vec3(0.085, 0.090, 0.102), clamp(p.y / 230.0 + 0.5, 0.0, 1.0)), inside(card) * mix(1.0, 0.80, u_glass)); over(c, vec3(0.42, 0.45, 0.50), line(card, 0.9) * 0.45); }
    over(c, glow, on_arc * band * 0.10);
    over(c, glow, alit * band * band * (0.40 + 0.55 * exp(aa * 0.006)));
    over(c, glow, alit * line(d + 3.0, 3.4));
    over(c, vec3(1.0, 0.80, 0.76), alit * band * exp(aa * 0.05) * 0.85);
    over(c, glow, alit * step(0.0, d) * exp(-d * 0.14) * 0.42);
    over(c, white, on_arc * line(r - 250.0, 1.1) * 0.72);
    over(c, mix(white, vec3(1.0, 0.35, 0.30), u_red < 1.0 ? smoothstep(u_red - np, u_red + np, nt) : 0.0), face * (0.72 + 0.28 * exp(-abs(nt - v) * 14.0)));` },

    // a ring of cut glass a side, light filling it stone by stone; the revs run from blue into red
    crystal: { label: 'Crystal', accent: [0.34, 0.68, 1], hex: '#57adff', fs: `
    const float R0 = 201.0, R1 = 255.0, N = 60.0;
    float id = floor(t * N), f = fract(t * N) - 0.5, mid = (id + 0.5) / N, h = (r - R0) / (R1 - R0), arc = SW * r / N;
    float stone = in_scale * inside(abs(f) * arc - arc * 0.5 + 1.3) * inside(abs(r - (R0 + R1) * 0.5) - (R1 - R0) * 0.5), on = step(mid, v + 0.5 / N), spark = fract(sin(id * 12.9898 + 4.1) * 437.585);
    // five planes to a stone: the table on top, the foot, two flanks and a cut across them
    float cut = h > 0.78 ? 1.0 : h < 0.20 ? 0.34 : (f * 2.0 + (h - 0.5) * 1.1 > 0.0 ? 0.52 : 0.80) + 0.16 * spark; cut *= 0.86 + 0.28 * h;
    float warm = u_side < 0.0 ? smoothstep(0.66, 0.93, mid) : 0.0, k = clamp(mid / max(v, 0.04), 0.0, 1.0);
    vec3 cold = mix(vec3(0.04, 0.30, 0.95), vec3(0.42, 0.78, 1.0), k * k), own = mix(cold, vec3(1.0, 0.13, 0.16), warm);
    over(c, mix(vec3(0.030, 0.038, 0.055), vec3(0.008, 0.010, 0.016), smoothstep(HUB, 255.0, r)), inside(r - 259.0) * body);
    over(c, mix(vec3(0.36, 0.44, 0.56), vec3(0.62, 0.16, 0.20), warm) * cut, stone * 0.62);
    over(c, own, on * in_scale * (exp(-max(R0 - r, 0.0) * 0.07) * step(r, R0) + exp(-max(r - R1, 0.0) * 0.16) * step(R1, r)) * 0.38);
    over(c, own * (0.30 + 0.85 * cut), stone * on);
    over(c, white, stone * on * (0.75 * exp((mid - v) * 26.0) * cut + 0.55 * step(0.78, h) * line(h - 0.89, 0.02)));
    over(c, white, stone * step(0.72, spark) * exp(-length(vec2(f * arc + 3.0, (h - 0.62) * 54.0)) * 0.42) * (0.35 + 0.6 * on));
    over(c, vec3(0.74, 0.80, 0.88) * (0.25 + 0.85 * metal(an)), line(r - 259.5, 2.0));
    over(c, vec3(0.50, 0.58, 0.70) * (0.25 + 0.6 * metal(-an)), line(r - R0 + 3.0, 1.0));
    over(c, white, hand(q, R0 - 6.0, 262.0, 2.6, 2.0)); over(c, mix(own, white, 0.4), exp(-abs(q.y) * 0.17) * smoothstep(R0 - 12.0, R0, q.x) * (1.0 - smoothstep(250.0, 266.0, q.x)) * 0.45);
    over(c, mix(white, vec3(1.0, 0.42, 0.42), hot), face * (0.84 + 0.16 * near));
    over(c, vec3(0.010, 0.014, 0.024), inside(r - HUB) * mix(1.0, 0.82, u_glass));
    over(c, vec3(0.16, 0.50, 1.0), exp(-abs(r - HUB) * 0.14) * 0.40);
    over(c, vec3(0.45, 0.76, 1.0), line(r - HUB, 1.6));` },

    // a racing dash: a blue bracket and a red one in bold lines, a wide band between, leaning colour panes behind the figures
    chicane: { label: 'Chicane', path: 'chicane', place: 'inner', accent: [0.05, 0.52, 1], hex: '#0d85ff', fs: along(PATHS.chicane) + `
    bool left = u_side > 0.0;
    vec3 own = left ? vec3(0.02, 0.50, 1.0) : vec3(1.0, 0.05, 0.12), deep = left ? vec3(0.004, 0.13, 0.36) : vec3(0.34, 0.008, 0.045), paneA = left ? vec3(0.0, 0.30, 0.94) : vec3(0.62, 0.02, 0.09), paneB = left ? vec3(0.0, 0.16, 0.62) : vec3(0.36, 0.01, 0.06);
    float e = d + 31.0, band = on_path * line(e, 20.0), end = ${(PATHS.chicane.x + PATHS.chicane.h * PATHS.chicane.lean).toFixed(1)}, ay = abs(m.y);
    over(c, black, on_path * smoothstep(-130.0, -30.0, d) * (1.0 - smoothstep(4.0, 64.0, d)) * 0.40);
    // the pane: its near side follows the bracket, its far side leans; a cut runs across it
    float far = m.x - 197.0 + 0.18 * m.y, pane = max(d + 62.0, max(ay - 150.0, far)), slash = m.x + 0.18 * m.y;
    over(c, mix(paneB, paneA, clamp(0.55 - m.y / 330.0, 0.0, 1.0)), inside(pane) * mix(0.95, 0.70, u_glass));
    over(c, paneA * 1.25, inside(pane) * inside(abs(slash - 172.0) - 11.0) * 0.55);
    over(c, black, inside(pane) * line(m.y - 0.55 * m.x + 128.0, 1.0) * 0.40);
    float strip = inside(ay - 150.0);
    over(c, vec3(0.16, 0.66, 1.0), strip * line(far - 11.0, 4.5) * 0.95); over(c, vec3(0.04, 0.14, 0.56), strip * line(far - 22.0, 4.5) * 0.95); over(c, vec3(0.94, 0.05, 0.12), strip * line(far - 33.0, 4.5) * 0.95);
    over(c, deep, band * 0.88);
    over(c, vec3(1.0, 0.74, 0.10), phot * band * step(0.5, fract(pt * 60.0)) * 0.55);
    over(c, mix(own * 0.72, own, clamp(pt / max(v, 0.02), 0.0, 1.0)), plit * band);
    over(c, white, plit * band * exp(pa * 0.11) * 0.45);
    over(c, white, line(pa, 2.4) * band);
    over(c, own, on_path * exp(-abs(d) * 0.13) * 0.34);
    over(c, own, on_path * line(d, 3.2)); over(c, own, on_path * line(d + 55.0, 1.1) * 0.75);
    float top = step(m.y, 0.0), reach = mix(150.0, 112.0, top) - 0.18 * m.y;
    over(c, own, step(end - 1.0, m.x) * inside(m.x - reach) * line(ay - H, 3.6));
    over(c, own, step(end + 30.0, m.x) * inside(m.x - reach + 34.0) * line(ay - H + 11.0, 1.1) * 0.8);
    over(c, mix(white, own, 0.22 * (1.0 - pn)), face);` },

    // the quiet view of the newer BMWs: platinum brackets, a faceted ribbon that fills with warm light, numbers inside it
    drive8: { label: 'Drive 8', path: 'drive8', place: 'inner', accent: [1, 0.80, 0.55], hex: '#ffcc8c', fs: along(PATHS.drive8) + `
    vec3 silver = vec3(0.80, 0.86, 0.93), gold = vec3(1.0, 0.83, 0.58), rose = vec3(0.70, 0.36, 0.25);
    float e = d + 25.0, band = on_path * line(e, 22.0), k = clamp(pt / max(v, 0.02), 0.0, 1.0), ay = abs(m.y), end = ${(PATHS.drive8.x + PATHS.drive8.h * PATHS.drive8.lean).toFixed(1)};
    over(c, black, on_path * smoothstep(-150.0, -40.0, d) * (1.0 - smoothstep(0.0, 56.0, d)) * 0.38);
    // the pane behind the figures: night blue, a warm glow at its foot
    float pane = max(d + 54.0, ay - 198.0), out_ = 1.0 - smoothstep(60.0, 250.0 - 0.35 * ay, m.x);
    over(c, mix(vec3(0.030, 0.050, 0.085), vec3(0.012, 0.018, 0.030), clamp(m.y / 392.0 + 0.5, 0.0, 1.0)), inside(pane) * out_ * mix(0.95, 0.74, u_glass));
    over(c, vec3(0.95, 0.52, 0.32), inside(pane) * exp(-length((m - vec2(-70.0, 190.0)) / vec2(1.25, 1.0)) * 0.018) * 0.42);
    // the ribbon: cut into triangles, each a little lighter or darker
    vec2 g = vec2(m.x + m.y * 0.57735, m.y * 1.1547) / 25.0, gi = floor(g), gf = fract(g); float half_ = step(1.0, gf.x + gf.y), tone = fract(sin(dot(gi, vec2(12.9898, 7.233)) + half_ * 3.7) * 437.585);
    float seam = min(min(gf.x, gf.y), abs(gf.x + gf.y - 1.0)) * 21.0, edge = 1.0 - smoothstep(0.3, 1.5, seam);
    over(c, mix(vec3(0.085, 0.110, 0.150), vec3(0.23, 0.27, 0.33), tone * (0.35 + 0.65 * pt)), band * 0.90);
    over(c, silver, band * edge * (0.10 + 0.22 * pt));
    over(c, vec3(0.62, 0.05, 0.06), phot * band * 0.70);
    over(c, mix(rose, gold, k * k) * (0.88 + 0.20 * tone), plit * band * mix(0.86, 1.0, k));
    over(c, vec3(1.0, 0.97, 0.90), plit * band * exp(pa * 0.045) * 0.80);
    over(c, gold, plit * smoothstep(-130.0, -47.0, d) * step(d, -47.0) * 0.20 * k);
    over(c, white, line(pa, 1.8) * on_path * line(e, 24.0));
    float sheen = 0.45 + 0.55 * abs(sin(pt * 5.2 + 0.7));
    over(c, silver * sheen, on_path * line(d, 2.1)); over(c, silver, on_path * line(d + 49.0, 0.8) * 0.45);
    float run = 1.0 - smoothstep(-20.0, 190.0, m.x);
    over(c, silver, step(end - 1.0, m.x) * run * line(ay - H, 1.5) * 0.9);
    over(c, mix(white, gold, 0.5 * pn), face * (0.76 + 0.24 * max(pn, plit)));` },

    // a square cockpit instrument: screws, matt black, bold white print, coloured ranges, an arrow of a hand
    aviator: { label: 'Aviator', accent: [1, 0.78, 0.2], hex: '#ffc733', fs: `
    vec2 a = abs(p), b = a - vec2(184.0); float box = length(max(b, 0.0)) + min(max(b.x, b.y), 0.0) - 50.0;          // ends at 234: BMW's AUTO H lamp is just outside
    c = vec4(0.0); over(c, black, (1.0 - smoothstep(0.0, 13.0, box)) * 0.7);
    over(c, mix(vec3(0.125, 0.132, 0.140), vec3(0.055, 0.058, 0.062), clamp(p.y / 512.0 + 0.5, 0.0, 1.0)), inside(box));
    over(c, vec3(0.36, 0.38, 0.40), line(box + 1.6, 1.0) * (0.25 + metal(an)));
    vec2 sc = a - vec2(200.0); float sr = length(sc), slot = abs(dot(sc, vec2(0.80, 0.60)));
    over(c, vec3(0.30, 0.31, 0.32) * (0.55 + 0.6 * clamp(-sc.y / 14.0 + 0.5, 0.0, 1.0)), inside(sr - 12.0));
    over(c, vec3(0.02), inside(sr - 11.0) * line(slot, 1.8) + line(sr - 12.5, 1.0) * 0.8);
    over(c, vec3(0.010, 0.011, 0.012), inside(r - 229.0));
    over(c, vec3(0.42, 0.44, 0.46) * (0.15 + metal(-an)), line(r - 229.0, 1.8));
    vec3 range = t < 0.46 ? vec3(0.16, 0.72, 0.30) : vec3(1.0, 0.74, 0.10); range = mix(range, vec3(0.93, 0.10, 0.08), u_side > 0.0 ? smoothstep(0.768, 0.770, t) : hot);
    over(c, range, in_scale * line(r - 223.5, 3.4) * 0.92);
    over(c, white, face);
    over(c, black, hand(qs, 128.0, 216.0, 8.0, 8.0) * 0.45);
    over(c, white, hand(q, 128.0, 188.0, 5.2, 5.2)); over(c, white, hand(q, 187.0, 219.0, 10.5, 0.4));
    over(c, vec3(0.017, 0.018, 0.020), inside(r - HUB)); over(c, vec3(0.30, 0.32, 0.34), line(r - HUB, 1.0) * 0.8);` },

    // two tubes of light, cyan running into magenta
    neon: { label: 'Neon', accent: [1, 0.25, 0.78], hex: '#ff40c7', fs: `
    vec3 cy = vec3(0.10, 0.90, 1.0), mg = vec3(1.0, 0.14, 0.72), tube = mix(cy, mg, smoothstep(0.05, 0.85, t)), own = mix(tube, vec3(1.0, 0.16, 0.14), hot);
    float d = r - 244.0, e = r - 172.0, air = 1.0 - smoothstep(250.0, 268.0, r);
    over(c, mix(vec3(0.050, 0.014, 0.085), vec3(0.012, 0.006, 0.030), smoothstep(60.0, 250.0, r)), inside(r - 256.0) * mix(1.0, 0.80, u_glass));
    over(c, own, in_scale * exp(-abs(d) * 0.20) * 0.14 * air);
    over(c, own, in_scale * line(d, 1.6) * 0.45);
    over(c, own, lit * exp(-abs(d) * 0.055) * 0.62 * air);
    over(c, own, lit * line(d, 5.0)); over(c, white, lit * line(d, 2.0) * 0.92);
    over(c, mix(mg, cy, smoothstep(0.05, 0.85, t)), in_scale * (exp(-abs(e) * 0.12) * 0.30 + line(e, 1.5) * 0.8));
    float k = length(vec2(ahead, d));
    over(c, mix(own, white, 0.4), exp(-k * 0.075) * in_scale * 0.8 * air); over(c, white, inside(k - 7.5) * step(abs(t - v), 0.2));
    over(c, mix(white, own, 0.25 * (1.0 - near)), face * (0.80 + 0.20 * near));` },

    // a wristwatch: brushed silver, dark print, blued steel hands
    chrono: { label: 'Chrono', accent: [0.45, 0.66, 1], hex: '#73a8ff', fs: `
    float m = metal(an), ray = 0.5 + 0.5 * cos(an * 2.0 + 0.9), grain = 0.5 + 0.5 * sin(an * 420.0);
    over(c, vec3(0.86, 0.88, 0.90) * mix(m, 1.0 - m * 0.75, smoothstep(251.0, 260.0, r)), inside(r - 263.0));
    over(c, vec3(0.03), line(r - 250.0, 1.6) * 0.9);
    over(c, vec3(0.70, 0.72, 0.745) * (0.60 + 0.34 * ray * ray + 0.05 * grain) * mix(1.0, 0.86, smoothstep(215.0, 249.0, r)), inside(r - 248.5));
    over(c, vec3(0.80, 0.06, 0.07), hot * line(r - 240.5, 5.5));
    over(c, vec3(0.025, 0.030, 0.045), face);
    over(c, black, hand(qs, 128.0, 240.0, 5.5, 2.5) * 0.35);
    over(c, mix(vec3(0.03, 0.12, 0.42), vec3(0.16, 0.38, 0.86), step(0.0, q.y)), hand(q, 128.0, 242.0, 6.6, 1.2));
    over(c, black, (1.0 - smoothstep(0.0, 9.0, r - HUB)) * step(HUB, r) * 0.45);
    over(c, vec3(0.022, 0.030, 0.050) * (0.8 + 0.4 * ray), inside(r - HUB));
    over(c, vec3(0.88, 0.90, 0.92) * (0.2 + m), line(r - HUB, 2.2));` },
};
Object.keys(LOOKS).forEach((k) => { LOOKS[k].lux = true; LOOKS[k].kind = 8; LOOKS[k].fs = HEAD + LOOKS[k].fs + TAIL; });
module.exports = { LOOKS, PATHS, VOLVO, volvoAt };
