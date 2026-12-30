'use strict';
/**
 * navcard.js - the next manoeuvre of the phone's guidance (CarPilot on the iPhone, through the phone link) as a card
 * on the HUD: the turn arrow on the left, the distance to it big, the road it leads onto under it. hud.js gives it a
 * small layer of its own, like the speed limit sign (limitsign.js), in both "On" and "Song toast only", so it does
 * not depend on the readouts layer or its slots.
 *
 *   const card = new NavCard(settings, () => nav);          nav = phone.fields().nav (phone.js normalise)
 *   card.state(now) -> null | { nav, key }                    null = no card now
 *   NavCard.draw(cv, nav, w, h, look)                         the card, w x h, on alpha 0; look = NavCard.look(settings)
 *   NavCard.rect(settings) -> { x, y, w, h }                  where it goes in the 800 x 480 HUD scene
 *   NavCard.distText(m) -> '350 m' / '1,2 km'
 *
 * The message's nav (from CarPilot, App/Platform/HudLink.swift; absent while it doesn't guide):
 *   { type: 'turn' | 'continue' | 'roundabout' | 'depart' | 'arrive' | 'stop', dir: 'left' | 'slight left' |
 *     'sharp left' | 'right' | 'slight right' | 'sharp right' | 'straight' | 'uturn' | null, dist: metres to it,
 *     road: the road after it ('' when Apple's words name none), exit: the roundabout's exit (1..9) or null }
 * Traffic drives on the right (Vietnam): a U-turn turns left.
 *
 * Setting navCard (On / Off) turns it on and off. card.test(now) (the page's "Test navigation card"): a made-up
 * guidance for 30 s, a different manoeuvre each press, the distance counting down, so it can be seen parked.
 *
 * The look (the user asked, 2026-11-27, "nhiều style mũi tên"): setting navStyle (STYLES: card, compact, big,
 * outline, bar, plate), navColor (COLORS: white, cyan, green, amber; the distance turns the near colour within 100 m),
 * navCardSize (the unit each style's width and height are measured in, 72 px by default).
 *
 * Where (setting navPos, PLACES): 'right' (the default) is right of BMW's speed in the layout a layer on the HUD target
 * puts the KOMBI in (limitsign.js: the speed's "km/h" ends at scene x ~346, its digits stand on y 376, centred on
 * y 358): the card starts at x 372, centred on the same height; 'above' sits over the speed row, centred; 'top',
 * 'topLeft', 'topRight' along the top of the glass (hud.js GLASS: x 120..800, y 110..410). navCardX / navCardY move
 * it from there.
 */
const Toast = require('./toast');
const NavDiagram = require('./navdiagram');
const isNum = (x) => typeof x === 'number' && isFinite(x);
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const WHITE = '#ffffff', DIM = '#b4bec8', RING_DEFAULT = '#7d8791', CYAN = '#22e0ff', BLACK = '#000000';
/** The arrow's colour (setting navColor); the near colour is what the distance turns within 100 m. */
const COLORS = { white: { c: WHITE, near: CYAN, dim: DIM, ring: RING_DEFAULT }, cyan: { c: CYAN, near: WHITE, dim: '#8fd8e6', ring: '#3a8a99' },
    green: { c: '#3dff8a', near: WHITE, dim: '#9ee6b9', ring: '#2f8a52' }, amber: { c: '#ffc21a', near: WHITE, dim: '#e6c983', ring: '#99761a' } };
/** The styles (setting navStyle) and their shape: width and height in units of the size setting. */
const STYLES = {
    card: { w: 3.5, h: 1, name: 'Card: arrow, distance, road' },
    compact: { w: 2.5, h: 1, name: 'Compact: arrow and distance' },
    big: { w: 1.5, h: 1.5, name: 'Big arrow, distance under it' },
    outline: { w: 3.5, h: 1, name: 'Outline arrow, distance, road' },
    bar: { w: 3.5, h: 1.12, name: 'Card with a countdown bar' },
    plate: { w: 3.5, h: 1, name: 'Arrow on a dim plate' },
};
/** Where the card goes (setting navPos): its anchor in the 800 x 480 scene, before navCardX / navCardY. */
const PLACES = {
    right: { name: 'Right of BMW\'s speed' },
    above: { name: 'Above the speed row, centred' },
    top: { name: 'Top of the glass, centred' },
    topLeft: { name: 'Top left of the glass' },
    topRight: { name: 'Top right of the glass' },
};
const LEFT_EDGE = 372, MID_Y = 358, GLASS_TOP = 122, GLASS_BOTTOM = 404;     // hud.js GLASS (y 110..410) less a margin
const TEST_MS = 30000;
const TESTS = [
    { type: 'turn', dir: 'left', road: 'Phố Bà Triệu', from: 420, jn: 'left' },
    { type: 'turn', dir: 'right', road: 'Đường Lê Duẩn', from: 300, jn: 'cross' },
    { type: 'roundabout', dir: 'sharp left', exit: 3, road: 'Hoàng Văn Thụ', from: 650, jn: 'round' },
    { type: 'turn', dir: 'slight right', road: 'Cao tốc Hà Nội - Thái Nguyên', from: 1800, jn: 'fork' },
    { type: 'turn', dir: 'uturn', road: '', from: 250 },
    { type: 'arrive', dir: null, road: 'Hồ Gươm', from: 180 },
];

/** The distance as the card says it: 10 m steps under 300 m, 50 m steps to 1 km, then 0.1 km (Vietnamese comma), whole km from 10. */
function distText(m) {
    if (!isNum(m) || m < 0) return '';
    if (m < 300) return Math.max(0, Math.round(m / 10) * 10) + ' m';
    if (m < 950) return Math.round(m / 50) * 50 + ' m';
    if (m < 9950) return (Math.round(m / 100) / 10).toFixed(1).replace('.', ',') + ' km';
    return Math.round(m / 1000) + ' km';
}

class NavCard {
    constructor(settings, nav) {
        this.settings = settings; this.nav = nav;
        this.testUntil = 0; this.testIdx = -1; this.testAt = 0;
    }
    on() { const v = this.settings.get('navCard'); return !(v === false || v === 'off' || v === 0); }
    diagramOn() { const v = this.settings.get('navDiagram'); return !(v === false || v === 'off' || v === 0); }
    /** The page's test button: the next made-up manoeuvre, for 30 s. Returns it. */
    test(now) { this.testIdx = (this.testIdx + 1) % TESTS.length; this.testAt = now; this.testUntil = now + TEST_MS; return TESTS[this.testIdx]; }
    testing(now) { return now < this.testUntil; }

    state(now) {
        if (!this.on()) return null;
        let n = null;
        if (now < this.testUntil) {
            const t = TESTS[this.testIdx];
            n = { type: t.type, dir: t.dir, road: t.road, exit: t.exit || null, dist: Math.max(0, t.from * (1 - (now - this.testAt) / TEST_MS)), jn: t.jn ? NavDiagram.demo(t.jn) : null };
        } else n = this.nav ? this.nav() : null;
        if (!n || !isNum(n.dist) || n.dist < 0 || n.dist > 99000 || !n.type) return null;
        // between the phone's messages (one a second) the car goes on at its speed, so the diagram's car moves smoothly
        if (isNum(n.at) && isNum(n.kmh) && n.kmh > 0) n = Object.assign({}, n, { dist: Math.max(0, n.dist - n.kmh / 3.6 * clamp(now - n.at, 0, 1500) / 1000) });
        const look = NavCard.look(this.settings);
        if (this.diagramOn() && NavDiagram.show(n)) return { nav: n, look: look, diagram: true, key: NavDiagram.key(n) + '#' + look.color };
        const d = distText(n.dist);
        // the bar style redraws per 10 m (its bar moves); the others when the shown words change
        const bar = look.style === 'bar' && n.dist < 300 ? '|' + Math.round(n.dist / 10) : '';
        return { nav: n, look: look, key: [n.type, n.dir || '', n.exit || '', d, n.road || ''].join('|') + '#' + look.style + look.color + bar };
    }
}

/* ---------------- the arrow ---------------- */

/** Which arrow a manoeuvre gets: 'straight' | 'left' | 'right' | 'slight left' | … | 'uturn' | 'roundabout' | 'arrive'. */
function arrowKind(n) {
    const type = String(n.type || ''), dir = String(n.dir || '');
    if (type === 'arrive' || type === 'stop') return 'arrive';
    if (type === 'roundabout') return 'roundabout';
    if (/^(u-?turn)$/.test(dir)) return 'uturn';
    if (/^(sharp |slight )?(left|right)$/.test(dir)) return dir;
    return 'straight';
}
/** The exit's angle on a roundabout (degrees clockwise from straight up), from its direction words. */
function exitAngle(dir) {
    switch (String(dir || '')) {
        case 'sharp right': return 135;
        case 'right': return 90;
        case 'slight right': return 45;
        case 'slight left': return -45;
        case 'left': return -90;
        case 'sharp left': return -135;
        case 'uturn': return 180;
        default: return 0;
    }
}

/** An arrowhead at (x, y) pointing along angle a (radians, 0 = up, clockwise), size s. */
function head(cv, x, y, a, s, c) {
    const dx = Math.sin(a), dy = -Math.cos(a);       // forward
    const px = -dy, py = dx;                          // to the right of forward
    // a quad with its back edge's middle as the fourth corner (pageview.js draws quads, not triangles)
    cv.quad([[x + dx * s, y + dy * s], [x + px * s * 0.95 - dx * s * 0.15, y + py * s * 0.95 - dy * s * 0.15],
        [x - dx * s * 0.15, y - dy * s * 0.15], [x - px * s * 0.95 - dx * s * 0.15, y - py * s * 0.95 - dy * s * 0.15]], c);
}
/** A thick line through pts with round joins (polyline of round-capped segments, discs at the joints). */
function road(cv, pts, w, c) {
    for (let i = 1; i < pts.length; i++) cv.line(pts[i - 1][0], pts[i - 1][1], pts[i][0], pts[i][1], w, c);
    for (let i = 1; i < pts.length - 1; i++) cv.circle(pts[i][0], pts[i][1], w / 2, c);
}

/** The arrow for nav in the box (x, y, s, s). */
function arrow(cv, n, x, y, s, c, o) {
    o = o || {};
    const k = arrowKind(n), w = Math.max(3, Math.round(s * 0.13 * (o.wk || 1))), hs = s * 0.2 * (o.hk || 1);
    const RING = o.ring || RING_DEFAULT;
    const cx = x + s / 2, bottom = y + s * 0.94, mid = y + s * 0.5;
    if (k === 'arrive') {
        // a map pin: a round head over a point, the hole see-through
        const r = s * 0.26, hy = y + s * 0.36;
        cv.quad([[cx - r * 0.86, hy + r * 0.5], [cx, hy + r * 0.5], [cx + r * 0.86, hy + r * 0.5], [cx, y + s * 0.94]], c);
        cv.circle(cx, hy, r, c);
        cv.circle(cx, hy, r * 0.42, '#000000');
        return;
    }
    if (k === 'roundabout') {
        const r = s * 0.22, ry = y + s * 0.46;
        cv.arc(cx, ry, r - w * 0.5, r + w * 0.5, 0, 360, RING);
        road(cv, [[cx, bottom], [cx, ry + r]], w, c);
        const deg = n.dir === 'uturn' ? -160 : exitAngle(n.dir);         // a U-turn leaves beside the entry, on its left
        const a = deg * Math.PI / 180, ex = cx + Math.sin(a) * r, ey = ry - Math.cos(a) * r;
        // the way round, counter-clockwise (right-hand traffic) from the entry to the exit
        const a0 = 180;
        let a1 = deg; if (a1 >= a0) a1 -= 360;    // going down in angle = counter-clockwise on screen
        const arcPts = [];
        for (let t = a0; t >= a1; t -= 10) { const rad = t * Math.PI / 180; arcPts.push([cx + Math.sin(rad) * r, ry - Math.cos(rad) * r]); }
        arcPts.push([ex, ey]);
        road(cv, arcPts, w, c);
        const len = s * 0.15, tx = ex + Math.sin(a) * len, ty = ey - Math.cos(a) * len;
        road(cv, [[ex, ey], [tx, ty]], w, c);
        head(cv, tx, ty, a, hs, c);
        return;
    }
    if (k === 'uturn') {
        const rx = cx + s * 0.14, lx = cx - s * 0.2, top = y + s * 0.3;
        const pts = [[rx, bottom], [rx, top]];
        for (let t = 0; t <= 180; t += 15) { const rad = t * Math.PI / 180; pts.push([(rx + lx) / 2 + Math.cos(rad) * (rx - lx) / 2, top - Math.sin(rad) * (rx - lx) / 2]); }
        pts.push([lx, y + s * 0.62]);
        road(cv, pts, w, c);
        head(cv, lx, y + s * 0.62 + hs * 0.6, Math.PI, hs, c);
        return;
    }
    if (k === 'straight') {
        road(cv, [[cx, bottom], [cx, y + s * 0.2]], w, c);
        head(cv, cx, y + s * 0.06 + hs * 0.2, 0, hs, c);
        return;
    }
    // turns: up to the junction, then off at the turn's angle
    const sign = /right/.test(k) ? 1 : -1;
    const deg = /slight/.test(k) ? 45 : /sharp/.test(k) ? 135 : 90;
    const a = sign * deg * Math.PI / 180;
    const jy = /sharp/.test(k) ? y + s * 0.38 : mid, jx = cx - sign * s * 0.12;
    const len = deg === 90 ? s * 0.3 : s * 0.34;
    const tx = jx + Math.sin(a) * len, ty = jy - Math.cos(a) * len;
    road(cv, [[jx, bottom], [jx, jy], [tx, ty]], w, c);
    head(cv, tx + Math.sin(a) * hs * 0.2, ty - Math.cos(a) * hs * 0.2, a, hs, c);
}

/** Shorten s to fit width px (Vietnamese-aware, toast.js's text helpers), with an ellipsis. */
function fit(cv, s, size, width, font) {
    s = String(s || '');
    if (Toast.textWidth(cv, s, size, font) <= width) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (Toast.textWidth(cv, s.slice(0, m) + '…', size, font) <= width) lo = m; else hi = m - 1; }
    return s.slice(0, Math.max(1, lo)).replace(/\s+$/, '') + '…';
}

/** The look from the settings: { style, color }. */
NavCard.look = function (settings) {
    const st = settings.get('navStyle'), co = settings.get('navColor');
    return { style: STYLES[st] ? st : 'card', color: COLORS[co] ? co : 'white' };
};

/** The card, w x h, in look (default: the card style, white); dark = see-through on the HUD. */
NavCard.draw = function (cv, nav, w, h, look, diagram) {
    cv.clear();
    look = look || { style: 'card', color: 'white' };
    const P = COLORS[look.color] || COLORS.white, style = look.style;
    // the junction (navdiagram.js): the way in the arrow's colour, cyan when the arrow is white
    if (diagram) return NavDiagram.draw(cv, nav, w, h, { c: WHITE, near: P.near === WHITE ? P.c : P.near, dim: DIM, route: look.color === 'white' ? CYAN : P.c });
    const near = isNum(nav.dist) && nav.dist <= 100, distCol = near ? P.near : P.c;
    const roadText = nav.road ? String(nav.road) : arrowKind(nav) === 'arrive' ? 'Đến nơi' : '';
    const exitNo = (ax, ay, as) => {
        if (arrowKind(nav) !== 'roundabout' || !nav.exit) return;
        const r = as * 0.22, ry = ay + as * 0.46;
        cv.text(String(nav.exit), ax + as / 2, Math.round(ry + r * 0.42), Math.round(r * 1.1), P.c, { font: 'bold', align: 'center', literal: true });
    };
    if (style === 'big') {
        // the arrow fills the top, the distance centred under it
        const as = Math.round(Math.min(w * 0.8, h * 0.72)) - 4, ax = Math.round((w - as) / 2);
        arrow(cv, nav, ax, 2, as, P.c, { ring: P.ring, wk: 1.1 });
        exitNo(ax, 2, as);
        const size = Math.round(h * 0.22);
        Toast.text(cv, distText(nav.dist), Math.round(w / 2 - Toast.textWidth(cv, distText(nav.dist), size, 'bold') / 2), h - Math.round(h * 0.05), size, distCol, 'bold');
        return cv;
    }
    const rowH = style === 'bar' ? Math.round(h / 1.12) : h;
    const pad = Math.round(rowH * 0.06), as = rowH - pad * 2;
    if (style === 'plate') {
        // a dim plate behind it all: brighter than the glass, darker than the arrow
        cv.roundRect(0, 0, w, h, Math.round(h * 0.22), withA(P.c, 0.22));
    }
    if (style === 'outline') {
        arrow(cv, nav, pad, pad, as, P.c, { ring: P.ring, wk: 1.45, hk: 1.15 });
        arrow(cv, nav, pad, pad, as, BLACK, { ring: BLACK, wk: 0.6, hk: 0.6 });
    } else arrow(cv, nav, pad, pad, as, P.c, { ring: P.ring });
    exitNo(pad, pad, as);
    const tx = pad + as + Math.round(rowH * 0.16), tw = w - tx - pad;
    const big = Math.round(rowH * 0.46), small = Math.round(rowH * 0.24);
    const showRoad = style !== 'compact' && roadText;
    const dy = showRoad ? Math.round(rowH * 0.5) : Math.round(rowH * 0.66);
    Toast.text(cv, distText(nav.dist), tx, dy, big, distCol, 'bold');
    if (showRoad) Toast.text(cv, fit(cv, roadText, small, tw, 'bold'), tx, Math.round(rowH * 0.86), small, P.dim, 'bold');
    if (style === 'bar') {
        // the bar empties over the last 300 m, under the whole card
        const by = h - Math.max(4, Math.round(h * 0.06)), bh = Math.max(3, Math.round(h * 0.05)), f = clamp(1 - (nav.dist || 0) / 300, 0, 1);
        cv.roundRect(pad, by, w - pad * 2, bh, 1, withA(P.c, 0.25));
        if (nav.dist < 300) cv.roundRect(pad, by, Math.max(bh, Math.round((w - pad * 2) * (1 - f))), bh, 1, distCol);
    }
    return cv;
};
/** c at alpha a over black (the HUD shows brightness, so a dimmer colour; pageview.js takes plain colours). */
function withA(c, a) {
    const m = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(c);
    if (!m) return c;
    const ch = (i) => ('0' + Math.round(parseInt(m[i], 16) * a).toString(16)).slice(-2);
    return '#' + ch(1) + ch(2) + ch(3);
}

NavCard.size = function (settings) { const n = Number(settings.get('navCardSize')); return n >= 48 && n <= 120 ? Math.round(n) : 72; };

/** Where the junction goes (st.diagram): the glass's top right, clear of BMW's speed; navDiagSize wide, 0.55 of that high. */
NavCard.diagramRect = function (settings) {
    const n = Number(settings.get('navDiagSize')), w = n >= 240 && n <= 520 ? Math.round(n) : 300, h = Math.round(w * 0.55);
    const dx = Number(settings.get('navDiagX')) || 0, dy = Number(settings.get('navDiagY')) || 0;
    return { x: clamp(Math.round(790 - w + dx), 0, 800 - w), y: clamp(Math.round(GLASS_TOP - 6 + dy), 0, 480 - h), w: w, h: h };
};

NavCard.rect = function (settings, st) {
    if (st && st.diagram) return NavCard.diagramRect(settings);
    const u = NavCard.size(settings), S = STYLES[NavCard.look(settings).style];
    const w = Math.round(u * S.w), h = Math.round(u * S.h);
    const pos = PLACES[settings.get('navPos')] ? settings.get('navPos') : 'right';
    let x, y;
    if (pos === 'above') { x = 400 - w / 2; y = 300 - h; }
    else if (pos === 'top') { x = 400 - w / 2; y = GLASS_TOP; }
    else if (pos === 'topLeft') { x = 130; y = GLASS_TOP; }
    else if (pos === 'topRight') { x = 670 - w; y = GLASS_TOP; }
    else { x = LEFT_EDGE; y = Math.min(MID_Y - h / 2, GLASS_BOTTOM - h); }     // a tall style stays above the glass's bottom
    const dx = Number(settings.get('navCardX')) || 0, dy = Number(settings.get('navCardY')) || 0;
    return { x: clamp(Math.round(x + dx), 0, 800 - w), y: clamp(Math.round(y + dy), 0, 480 - h), w: w, h: h };
};

NavCard.STYLES = STYLES;
NavCard.COLORS = COLORS;
NavCard.PLACES = PLACES;
NavCard.distText = distText;
NavCard.arrowKind = arrowKind;
NavCard.TESTS = TESTS;
NavCard.Diagram = NavDiagram;
module.exports = NavCard;
