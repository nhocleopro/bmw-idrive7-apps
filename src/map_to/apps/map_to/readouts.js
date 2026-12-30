'use strict';
/**
 * readouts.js - what this app draws over the map: the speed, the right-hand page and its own two
 * dials, on a dark ground of their own. Letters are text layers (the renderer keeps the glyphs), dials one effect layer a side: a changed value is
 * a message of about 100 bytes.
 */
const path = require('path');
const zlib = require('zlib');
const Design = require('./design');
const { clip, FULL, STRIP_Y, LOW_Y } = require('./geometry');
const { Font, Text } = require('./cluster_render_text');
const Nav = require('./navpage');

const WHITE = [1, 1, 1, 1], GREY = [0.66, 0.73, 0.82, 1], SHADOW = [0, 0, 0, 0.9], TONE = { warn: [1, 0.72, 0.2, 1], crit: [1, 0.32, 0.27, 1] };
const BASIC = ' 0123456789.,-/:()ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz\u00b0';

/* where things go: cx the middle of a side, y from the dial's middle */
const PLACES = {
    screen: { left: { cx: 500, cy: 372 }, right: { cx: 1420, cy: 356 }, big: 158, mid: 374 },
    dials: { left: { cx: 404, cy: 352 }, right: { cx: 1516, cy: 352 }, big: 172, mid: 360 },
    inner: { left: { cx: 456, cy: 354 }, right: { cx: 1464, cy: 338 }, big: 140, rows: 220, song: 236, hero: 220, speed: 226, mid: 354 },     // extras.js sport: the bent band reaches further in
    pane: { left: { cx: 392, cy: 354 }, right: { cx: 1528, cy: 351 }, big: 144, rows: 220, song: 250, hero: 226, speed: 222, mid: 352, nav: [-100, 64] },     // extras.js volvo's black pane
    lux: { left: { cx: 404, cy: 354 }, right: { cx: 1516, cy: 338 }, big: 158, rows: 220, song: 284, hero: 242, speed: 262, mid: 354, nav: [-96, 62, 204] },     // inside luxury.js's HUB
};
PLACES.card = Object.assign({}, PLACES.dials, { nav: [-100, 64] });       // extras.js navi: a card behind the page

let store = null;
const asset = (name) => { if (!store) store = require('./kit/pack').open(path.join(__dirname, 'letters')); return store.json(name + '.json'); };
const inflate = (d) => (d ? zlib.inflateSync(Buffer.from(d, 'base64')) : Buffer.alloc(0));
const cache = {};
/** { fill, soft }: a baked font and its soft shadow. name big | text; song: every letter, with the Vietnamese ones.
 *  type: the setting "Font" (design.js FONTS), Barlow without one and for a song. */
function fonts(name, type) {
    const own = name === 'song' || !type || type === 'own' || (name === 'text' && !!Design.FONTS[type].big), key = (own ? '' : type + ' ') + name;
    if (cache[key]) return cache[key];
    const f = asset((own ? 'letters' : type) + '_' + (name === 'big' ? 'big' : 'text')), pick = name === 'text' ? BASIC : null, fill = [], soft = [];
    f.glyphs.forEach((g) => {
        if (pick && pick.indexOf(String.fromCodePoint(g.c)) < 0) return;
        fill.push({ code: g.c, w: g.f.w, h: g.f.h, left: g.l, top: g.t, advance: g.a, pixels: inflate(g.f.d) });
        soft.push({ code: g.c, w: g.s.w, h: g.s.h, left: g.s.w ? g.l - f.pad : 0, top: g.s.w ? g.t - f.pad : 0, advance: g.a, pixels: inflate(g.s.d) });
    });
    return (cache[key] = { fill: Font.fromGlyphs(f.line, fill), soft: Font.fromGlyphs(f.line, soft) });
}
const face = (style, side, type) => inflate(asset(!type || type === 'own' ? 'faces' : type + '_faces')[style][side]);

/** text cut to fit w at line height h, with dots. */
function fit(font, text, w, h) {
    let s = String(text).normalize('NFC');
    if (font.measure(s, h, 0).width <= w) return s;
    while (s && font.measure(s + '...', h, 0).width > w) s = s.slice(0, -1);
    return s.trim() + '...';
}

/* the tyres' temperatures stand in the lines other pages have (kept, empty, by _put), aligned the same way: four of their own
 * would be 8 more of the 64 layers the renderer gives one app */
const TEMP_SLOTS = ['value0', 'label0', 'value1', 'label1'];
/** The lines of a page, laid out: [{ slot, font, text, x, y, w, h, align, tone | colour }] (y: the line's top). */
function layout(place, page, type) {
    const P = PLACES[place], cx = P.right.cx, cy = P.right.cy, out = [], big = fonts('big', type).fill, text = fonts('text', type).fill;
    if (page.nav) return navLines(P, page.nav, type);
    if (page.song) {
        const f = fonts('song').fill, w = P.song || 330;
        out.push({ slot: 'title', font: 'song', text: fit(f, page.song.title, w, 52), x: cx - w / 2, y: cy - 58, w, h: 52, align: 'center' });
        out.push({ slot: 'artist', font: 'song', text: fit(f, page.song.artist, w, 42), x: cx - w / 2, y: cy + 4, w, h: 42, align: 'center', colour: GREY });
        return out;
    }
    if (page.wheels) {
        // round the car drawn in the middle (design.js CAR_FS): each pressure with its temperature under it, level with its wheel without one
        const warm = page.wheels.some((q) => q.temp);
        page.wheels.forEach((q, i) => {
            const x = cx + (i % 2 ? 46 : -136), y = P.mid + (warm ? (i > 1 ? 7 : -81) : (i > 1 ? 9 : -57)), align = i % 2 ? 'left' : 'right';
            out.push({ slot: 'wheel' + i, font: 'text', text: q.v, x, y, w: 90, h: 50, align, tone: q.tone });
            if (q.temp) out.push({ slot: TEMP_SLOTS[i], font: 'text', text: q.temp, x, y: y + 43, w: 90, h: 29, align, colour: GREY });
        });
        out.push({ slot: 'wheelUnit', font: 'text', text: page.unit, x: cx - 40, y: P.mid + 55, w: 80, h: 28, align: 'center', colour: GREY });
        return out;
    }
    if (page.hero) {
        const uh = 44, letters = Array.from(page.hero.v).every((c) => big.glyphs.has(c.codePointAt(0))), f = letters ? big : text;
        const uw = page.hero.u ? text.measure(page.hero.u, uh, 0).width + 10 : 0, room = (P.hero || 330) - uw, h = Math.floor(128 * Math.min(1, room / f.measure(page.hero.v, 128, 0).width)), vw = f.measure(page.hero.v, h, 0).width, x = Math.round(cx - (vw + uw) / 2);
        out.push({ slot: 'hero', font: letters ? 'big' : 'text', text: page.hero.v, x, y: Math.round(cy - 108 + (128 - h) * 0.77), w: Math.ceil(vw) + 2, h, align: 'left', tone: page.hero.tone });
        if (page.hero.u) out.push({ slot: 'heroUnit', font: 'text', text: page.hero.u, x: Math.round(x + vw + 10), y: cy - 108 + 70, w: Math.ceil(uw) + 4, h: uh, align: 'left', colour: GREY });
    }
    (page.items || []).forEach((it, i) => {
        if (!it) return;
        const w = P.rows || 226, y = cy + 28 + i * 45, h = 43;
        out.push({ slot: 'label' + i, font: 'text', text: it.label, x: cx - w / 2, y: y + 5, w: 112, h: 36, align: 'left', colour: GREY });
        out.push({ slot: 'value' + i, font: 'text', text: it.v + (it.u ? ' ' + it.u : ''), x: cx + w / 2 - 170, y, w: 170, h, align: 'right', tone: it.tone });
    });
    return out;
}
/** text on at most two lines of width w at height h; the second cut with dots. */
function wrap(font, text, w, h) {
    const words = String(text).normalize('NFC').split(' ').filter((x) => x);
    let first = '', i = 0;
    for (; i < words.length; i++) { const t = first ? first + ' ' + words[i] : words[i]; if (first && font.measure(t, h, 0).width > w) break; first = t; }
    const rest = words.slice(i).join(' ');
    return rest ? [fit(font, first, w, h), fit(font, rest, w, h)] : [fit(font, first, w, h)];
}
/** The guidance page (navpage.js page()): the arrow's tile and the distance, the words, then minutes, way left, arrival.
 *  The tile is no line of letters: { slot: 'navArrow', x, y, w, h } says where show() puts it. */
function navLines(P, nav, type) {
    const cx = P.right.cx, cy = P.right.cy, out = [], big = fonts('big', type).fill, text = fonts('text', type).fill, song = fonts('song').fill;
    const tune = P.nav || [], A = tune[1] || Nav.TILE, W = tune[2] || P.hero || 330, k = A / Nav.TILE, gap = Math.round(14 * k), uh = Math.round(44 * k), top = cy + (tune[0] || -122), base = top + A - Math.round(6 * k);         // the digits stand on the tile's foot
    const letters = Array.from(nav.dist).every((c) => big.glyphs.has(c.codePointAt(0))), f = letters ? big : text, full = Math.round((letters ? 104 : 92) * k);
    const uw = text.measure(nav.unit, uh, 0).width + 8, h = Math.floor(full * Math.min(1, (W - A - gap - uw) / f.measure(nav.dist, full, 0).width)), vw = f.measure(nav.dist, h, 0).width;
    const x = Math.round(cx - (A + gap + vw + uw) / 2);
    out.push({ slot: 'navArrow', x, y: top, w: A, h: A });
    out.push({ slot: 'navDist', font: letters ? 'big' : 'text', text: nav.dist, x: x + A + gap, y: Math.round(base - h * 0.77), w: Math.ceil(vw) + 2, h, align: 'left' });
    out.push({ slot: 'navUnit', font: 'text', text: nav.unit, x: Math.round(x + A + gap + vw + 8), y: Math.round(base - uh * 0.77), w: Math.ceil(uw) + 4, h: uh, align: 'left', colour: GREY });
    const tw = P.song || 330, th = 38, rows = wrap(song, nav.text, tw, th);
    rows.forEach((t, i) => out.push({ slot: 'navText' + i, font: 'song', text: t, x: cx - tw / 2, y: cy - 34 + (rows.length > 1 ? i * 36 : 18), w: tw, h: th, align: 'center' }));
    // the three figures: one size for all, each as wide as it needs, the room left over shared between them
    const n = nav.stats.length, room = Math.max(W, P.rows || 226), VH = 44, LH = 27, ws = nav.stats.map((q) => Math.max(text.measure(q.v, VH, 0).width, song.measure(q.label, LH, 0).width));
    const sum = ws.reduce((a, b) => a + b, 0), z = Math.min(1, (room - 14 * (n - 1)) / Math.max(sum, 1)), gap3 = n > 1 ? Math.min(40, (room - sum * z) / (n - 1)) : 0;
    let sx = cx - (sum * z + gap3 * (n - 1)) / 2;
    nav.stats.forEach((q, i) => {
        const w = Math.ceil(ws[i] * z) + 8, vh = Math.floor(VH * z), lh = Math.floor(LH * z), x3 = Math.round(sx - 4);
        out.push({ slot: 'navValue' + i, font: 'text', text: q.v, x: x3, y: Math.round(cy + 50 + (VH - vh) * 0.77), w, h: vh, align: 'center' });
        out.push({ slot: 'navLabel' + i, font: 'song', text: q.label, x: x3, y: Math.round(cy + 90 + (LH - lh) * 0.77), w, h: lh, align: 'center', colour: GREY });
        sx += ws[i] * z + gap3;
    });
    return out;
}
/* The set speed of cruise control: a dark pill under the speed, its symbol and number green while it drives, grey while it waits. */
const PILL = { w: 124, h: 44 }, SET_ON = [0.36, 0.9, 0.45, 1], SET_WAIT = [0.7, 0.74, 0.8, 1];
const PILL_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform vec4 u_tone;
void main() {
    vec2 p = (v_uv - 0.5) * vec2(${PILL.w}.0, ${PILL.h}.0);
    float d = length(vec2(max(abs(p.x) - 40.0, 0.0), p.y)) - 20.0;
    vec4 c = vec4(vec3(0.02, 0.03, 0.04), 0.78) * (1.0 - smoothstep(-0.7, 0.7, d));
    c = mix(c, vec4(u_tone.rgb, 1.0), 0.55 * (1.0 - smoothstep(0.4, 1.4, abs(d + 1.2))));
    // a small speedometer open at the foot, its hand, and the mark of the set speed outside it
    vec2 q = p - vec2(-36.0, 3.0);
    float r = length(q), a = 1.0 - smoothstep(0.7, 1.7, abs(r - 11.0));
    a *= 1.0 - smoothstep(5.0, 6.0, q.y);
    vec2 n = vec2(0.64, -0.77);
    float t = clamp(dot(q, n), 0.0, 7.0);
    a = max(a, 1.0 - smoothstep(0.9, 1.9, length(q - n * t)));
    vec2 m = vec2(dot(q, n) - 13.5, dot(q, vec2(-n.y, n.x)));
    a = max(a, (1.0 - smoothstep(-0.5, 0.5, abs(m.y) - m.x * 0.8)) * (1.0 - smoothstep(5.0, 6.0, m.x)));
    c = mix(c, vec4(u_tone.rgb, 1.0), a);
    gl_FragColor = c;
}`;
/** Where the pill goes, and its number's line. */
function setLine(place, type, set) {
    const L = PLACES[place].left, y = Math.round(L.cy + speedSize(place, type) * 0.27) + 46;
    return { slot: 'cruise', font: 'text', text: String(set.speed), x: L.cx - 18, y: y + 3, w: 70, h: 38, align: 'center', colour: set.active ? SET_ON : SET_WAIT, bare: true, pill: { x: L.cx - PILL.w / 2, y } };
}
/** The speed as large as three digits allow: the size must not change on the way to 100. */
const speedSize = (place, type) => { const P = PLACES[place]; return Math.floor(P.big * Math.min(1, (P.speed || 300) / fonts('big', type).fill.measure('288', P.big, 0).width)); };
/** The speed's lines. */
function speedLines(place, speed, type) {
    if (speed === null) return [];
    const L = PLACES[place].left, h = speedSize(place, type);
    return [{ slot: 'speed', font: 'big', text: String(speed), x: L.cx - 170, y: Math.round(L.cy - h * 0.6), w: 340, h, align: 'center' },
        { slot: 'speedUnit', font: 'text', text: 'km/h', x: L.cx - 80, y: Math.round(L.cy + h * 0.27), w: 160, h: 42, align: 'center', colour: GREY }];
}

const NONE = { ref: 0, set() {}, drop() {} };     // the shadow of a line without one
const PENDING_MS = 6000;       // a new look that never comes up is put on anyway: then all of it goes, as at a start

/**
 * What stays for as long as the big map is on: the ground, the veil, the letters. Only the two dials differ by look: the
 * new ones are made over the old, which go once the new are really on the cluster, so the map is never let go for it.
 */
class Readouts {
    /** key: { dials, theme, low, font } (low: geometry.js LOW_Y; font: design.js FONTS) */
    constructor(cr, key) {
        this.cr = cr; this.low = !!key.low; this.state = {}; this.lines = {}; this.fontRefs = {}; this.g = 0; this.gKey = ''; this.badge = 0; this.top = ''; this.lights = -1; this.pic = ''; this.shade = -1; this.old = null; this.lineType = ''; this.arrow = 0; this.arrowKey = ''; this.pill = 0; this.pillKey = '';
        this.faces = {}; this.cover = []; this.coverOn = false; this.fill = [0, 0]; this.v = null; this.pending = null; this.took = 0;
        this._base();
        this._use(this._make(key.dials, key.theme, Design.font(key.font)));
    }

    _base() {
        const cr = this.cr, Q = Design.Curve.QUAD, low = this.low, bottom = low ? LOW_Y : STRIP_Y;
        this.field = cr.asset({ target: 'panel', format: 'rgba8', w: Q.w / 2, h: Q.h / 2, sampling: 'bilinear' });
        cr.pixels(this.field, null, inflate(asset('field').px));
        const all = Object.assign({ target: 'panel', klass: 'content', visible: false }, FULL);
        // exclusive: the hosted map is drawn just over the ground (PROTOCOL.md "Stacking")
        this.cover = [cr.effect(clip(Object.assign({}, all, { z: 5, exclusive: true, fs: Design.GROUND_FS }), bottom)), cr.effect(clip(Object.assign({}, all, { z: 11, fs: Design.VEIL_FS }), bottom))];
        this.cover.forEach((r) => { cr.bind(r, 'u_field', this.field); cr.uniform(r, 'u_end', low ? [LOW_Y, 634] : [638, 656]); });
    }

    /** A look's ticks and numbers, side by side. The look before is kept too: back to it nothing is sent. */
    _face(look, type, w, h) {
        const name = look + ' ' + type;
        if (this.faces[name]) return this.faces[name];
        Object.keys(this.faces).forEach((k) => { if (!this.set || k !== this.set.name + ' ' + this.set.font) { this.faces[k].forEach((t) => this.cr.drop(t)); delete this.faces[k]; } });
        return (this.faces[name] = ['speed', 'revs'].map((side) => {
            const tex = this.cr.asset({ target: 'panel', format: 'r8', w, h, sampling: 'bilinear' });
            this.cr.pixels(tex, null, face(look, side, type));
            return tex;
        }));
    }

    /** The two dials of a look, their hands where the values are now. */
    _make(name, themeName, type) {
        const cr = this.cr, look = Design.dial(name), stock = look.bmw !== undefined, Q = Design.Curve.QUAD, D = Design.DIAL;
        const w = stock ? Q.w : D.size, h = stock ? Q.h : D.size, at2 = stock ? [{ x: Q.x, y: Q.y }, { x: 1920 - Q.x - Q.w, y: Q.y }] : [D.left, D.right];
        const set = { name, font: type, look, stock, w, h, since: Date.now(), visible: true, sent: [-1, -1], goal: [0, 0], place: stock ? 'screen' : look.place || (look.lux ? 'lux' : 'dials') };
        this._goal(set); set.now = set.goal.slice();
        const texs = this._face(name, type, w, h);
        set.refs = [0, 1].map((i) => {
            const at = at2[i], ref = cr.effect(clip({ target: 'panel', klass: 'content', z: 13, x: at.x, y: at.y, w, h, blend: 'premultiplied', fs: stock ? Design.BMW_FS : look.fs || Design.DIAL_FS }));
            cr.bind(ref, 'u_face', texs[i]);
            if (stock) { cr.bind(ref, 'u_field', this.field); cr.uniform(ref, 'u_glass', [1]); }
            if (look.lux) cr.uniform(ref, 'u_glass', [1]); else cr.uniform(ref, 'u_kind', [stock ? look.bmw : look.kind]);
            cr.uniform(ref, 'u_side', [i ? -1 : 1]); cr.uniform(ref, 'u_red', [i ? (stock ? 6 / 7 : 0.93) : 2]);
            return ref;
        });
        this._colour(set, themeName);
        this._hands(set);
        return set;
    }
    _colour(set, themeName) {
        set.themeName = themeName;
        set.theme = set.look.lux ? { left: set.look.accent, right: set.look.accent } : Design.theme(themeName);
        if (!set.stock && !set.look.lux) set.refs.forEach((ref, i) => this.cr.uniform(ref, 'u_colour', i ? set.theme.right : set.theme.left));
    }
    _use(set) {
        const old = this.set;
        this.set = set; this.type = set.font; this.pending = null; this.place = set.place; this.took = old ? Date.now() - set.since : 0;
        this.cr.uniform(this.cover[1], 'u_shape', [set.stock ? 1 : 0]);
        if (this.g) { this.cr.drop(this.g); this.g = 0; this.gKey = ''; }
        if (old) old.refs.forEach((r) => this._forget(r));
        // BMW's M badge is under the map: drawn again, with BMW's own scales only
        // (Gemelli has its shift lights there instead)
        const top = !set.stock ? '' : set.look.shift ? 'shift' : 'badge';
        if (top !== this.top) {
            if (this.badge) { this._forget(this.badge); this.badge = 0; }
            this.top = top; this.lights = -1;
            if (top) this.badge = this.cr.effect(Object.assign({ target: 'panel', klass: 'content', z: 14, blend: 'premultiplied', fs: top === 'shift' ? Design.SHIFT_FS : Design.BADGE_FS, visible: this.coverOn }, top === 'shift' ? Design.SHIFT : Design.BADGE));
        }
        this._shift();
    }
    /** The nine shift lights, from 4500 to 6500 rpm. */
    _shift() {
        if (this.top !== 'shift') return;
        const n = Math.max(0, Math.min(9, Math.ceil((((this.v || {}).rpm || 0) - 4500) / 250) + 1));
        if (n !== this.lights) { this.lights = n; this.cr.uniform(this.badge, 'u_n', [n]); }
    }
    _forget(ref) { this.cr.drop(ref); delete this.state[ref]; }

    /** The look wanted now. One new look at a time: pressed on meanwhile, only the last one follows it. True: just put on. */
    want(name, themeName, wanted) {
        const p = this.pending, type = Design.font(wanted), now = name === this.set.name && type === this.set.font;
        if (p) {
            if (now) { p.refs.forEach((r) => this._forget(r)); this.pending = null; } else {
                const there = p.refs.every((r) => this.state[r] === 'shown'), never = p.refs.some((r) => this.state[r] === 'error') || Date.now() - p.since > PENDING_MS;
                if (there || never || !this.coverOn) { this._use(p); if (themeName !== p.themeName) this._colour(p, themeName); return true; }
                return false;
            }
        }
        if (!now) {
            const next = this._make(name, themeName, type);
            if (this.coverOn) this.pending = next; else { this._use(next); return true; }        // nothing of ours up yet: no need to wait
        } else if (themeName !== this.set.themeName) {
            this._colour(this.set, themeName);
            if (this.g && this.pic === 'g') this.cr.uniform(this.g, 'u_colour', this.set.theme.right.concat([1]));
        }
        return false;
    }
    /** A new look is on its way. */
    changing() { return !!this.pending; }
    settled() { return !this.pending && !this.old && this.lineType === this.type; }

    _line(l) {
        const f = fonts(l.font, this.type), id = l.font;
        let F = this.fontRefs[id];
        if (!F) F = this.fontRefs[id] = { fill: f.fill.asset(this.cr, 'panel'), soft: f.soft.asset(this.cr, 'panel') };
        const o = { target: 'panel', klass: 'content', align: l.align, maxGlyphs: l.font === 'song' ? 64 : 16, x: l.x, y: l.y, w: l.w, h: l.h }, col = TONE[l.tone] || l.colour || WHITE;
        // the shadow's rect reaches past the letters, or it would be cut at the line's edge; same scale, same places
        const soft = l.bare ? NONE : new Text(this.cr, f.soft, F.soft, Object.assign({ z: 14 }, o, { color: SHADOW })), fill = new Text(this.cr, f.fill, F.fill, Object.assign({ z: 15 }, o, { color: col }));
        soft.set(l.text); fill.set(l.text);
        return { l, soft, fill, key: [l.font, l.x, l.y, l.w, l.h, l.align].join(), text: l.text, col: col.join() };
    }
    _put(list) {
        const seen = {};
        if (this.lineType !== this.type) this._otherFont();
        list.forEach((l) => {
            if (!l.text) return;
            seen[l.slot] = 1;
            let c = this.lines[l.slot];
            const key = [l.font, l.x, l.y, l.w, l.h, l.align].join();
            if (c && c.l.font !== l.font) { this._dropLine(c); c = null; }
            if (!c) { this.lines[l.slot] = this._line(l); return; }
            if (c.key !== key) { c.key = key; [c.soft, c.fill].forEach((t) => t.ref && this.cr.set(t.ref, { x: l.x, y: l.y, w: l.w, h: l.h })); }
            if (c.text !== l.text) { c.text = l.text; c.soft.set(l.text); c.fill.set(l.text); }
            const col = TONE[l.tone] || l.colour || WHITE;
            if (c.col !== col.join()) { c.col = col.join(); c.fill.color(col); }
        });
        // a page's lines stay, empty, for when it comes back; but the guidance's and the others' never stand together: the
        // renderer gives one app 64 layers
        // (and with the set speed's own two no empty ones are kept)
        const setting = list.some((l) => l.slot === 'cruise'), guiding = list.some((l) => l.slot === 'navArrow');
        Object.keys(this.lines).forEach((k) => {
            const c = this.lines[k];
            if (seen[k]) return;
            if (guiding || /^(nav|cruise)/.test(k) || (setting && !c.text)) { this._dropLine(c); delete this.lines[k]; } else if (c.text) { c.text = ''; c.soft.set(''); c.fill.set(''); }
        });
        if (this.old) {
            const c = this.lines.speed;
            if (!c || !c.text || this.state[c.fill.ref] === 'shown' || Date.now() > this.old.until) this._gone(); else if (this.old.text !== c.text) { this.old.text = c.text; this.old.fill.set(c.text); }
        }
    }
    /** The letters change to another font. The renderer takes 8 fonts from one app and a whole set is 6, the limit sign has
     *  one: so only the old speed stays, without its shadow, until the new one is on the cluster. Without a speed the map would go. */
    _otherFont() {
        const c = this.lines.speed, F = this.fontRefs.big;
        if (c && c.text && this.state[c.fill.ref] === 'shown') { this._gone(); delete this.lines.speed; c.soft.drop(); delete this.state[c.soft.ref]; this.old = { fill: c.fill, text: c.text, asset: F.fill }; }
        if (this.old) this.old.until = Date.now() + PENDING_MS / 2;
        Object.keys(this.lines).forEach((k) => { if (this.lines[k].l.font !== 'song') { this._dropLine(this.lines[k]); delete this.lines[k]; } });
        ['big', 'text'].forEach((k) => { const f = this.fontRefs[k]; if (!f) return; this.cr.drop(f.soft); if (!this.old || this.old.asset !== f.fill) this.cr.drop(f.fill); delete this.fontRefs[k]; });
        this.lineType = this.type;
    }
    _dropLine(c) { c.soft.drop(); c.fill.drop(); delete this.state[c.fill.ref]; delete this.state[c.soft.ref]; }
    /** The speed in the font before, if it still stands. */
    _gone() { if (this.old) { this.old.fill.drop(); delete this.state[this.old.fill.ref]; this.cr.drop(this.old.asset); this.old = null; } }

    /** v: { speed: number as shown or null, kmh, rpm: number or null, cruise: { speed, active } or null, page (pages.js make()), shade: light | strong } */
    show(v) {
        // our own dials stand or fall together: one value missing and BMW's come back
        this.whole = v.speed !== null && v.rpm !== null;
        const shade = v.shade === 'strong' ? 1 : 0;
        if (shade !== this.shade) { this.shade = shade; this.cr.uniform(this.cover[1], 'u_shade', [shade]); }
        const page = v.page || {}, live = this.whole;
        const lines = live ? speedLines(this.place, v.speed, this.type).concat(v.cruise ? setLine(this.place, this.type, v.cruise) : [], layout(this.place, page, this.type)) : [];
        this._put(lines); this._pill(lines.find((l) => l.slot === 'cruise'));
        this.v = v; this._goal(this.set); if (this.pending) this._goal(this.pending);
        const pic = !live ? '' : page.nav ? 'nav' : page.g ? 'g' : page.wheels ? 'car' : '';
        if (this.g && pic !== this.pic) { this.cr.drop(this.g); this.g = 0; this.gKey = ''; }
        if (this.arrow && pic !== 'nav') { this.cr.drop(this.arrow); this.arrow = 0; this.arrowKey = ''; }
        this.pic = pic; this._shift();
        if (pic === 'nav') {
            const at = lines.find((l) => l.slot === 'navArrow'), where = [at.x, at.y].join(), key = page.nav.arrow + page.nav.deg;
            if (!this.arrow) this.arrow = this.cr.asset({ target: 'panel', format: 'r8', w: Nav.ARROW, h: Nav.ARROW, sampling: 'bilinear' });
            if (key !== this.arrowKey) { this.arrowKey = key; this.cr.pixels(this.arrow, null, Nav.arrowPixels(page.nav.arrow, page.nav.deg)); }
            if (!this.g) { this.g = this.cr.effect({ target: 'panel', klass: 'content', z: 15, x: at.x, y: at.y, w: at.w, h: at.h, fs: Nav.TILE_FS }); this.cr.bind(this.g, 'u_arrow', this.arrow); this.gKey = where; }
            if (where !== this.gKey) { this.gKey = where; this.cr.set(this.g, { x: at.x, y: at.y }); }
        } else if (pic === 'g') {
            const R = PLACES[this.place].right;
            if (!this.g) { this.g = this.cr.effect({ target: 'panel', klass: 'content', z: 15, x: R.cx - 100, y: R.cy - 92, w: 200, h: 200, fs: Design.G_FS }); this.cr.uniform(this.g, 'u_colour', this.set.theme.right.concat([1])); }
            // the dot goes where the body is pushed: braking up, accelerating down
            const k = [Math.round(page.g[0] * 50) / 50, Math.round(page.g[1] * 50) / 50].join();
            if (k !== this.gKey) { this.gKey = k; this.cr.uniform(this.g, 'u_g', k.split(',').map(Number)); }
        } else if (pic === 'car') {
            const P = PLACES[this.place], k = page.wheels.map((q) => (q.tone === 'crit' ? 1 : 0));
            if (!this.g) this.g = this.cr.effect({ target: 'panel', klass: 'content', z: 14, x: P.right.cx - 23, y: P.mid - 50, w: 46, h: 100, fs: Design.CAR_FS });
            if (k.join() !== this.gKey) { this.gKey = k.join(); this.cr.uniform(this.g, 'u_low', k); }
        }
        this._cover();
    }
    /** The set speed's pill, there only while there is one. */
    _pill(l) {
        if (!l) { if (this.pill) { this._forget(this.pill); this.pill = 0; this.pillKey = ''; } return; }
        const key = [l.pill.x, l.pill.y, l.colour].join();
        if (key === this.pillKey) return;
        if (!this.pill) this.pill = this.cr.effect({ target: 'panel', klass: 'content', z: 14, x: l.pill.x, y: l.pill.y, w: PILL.w, h: PILL.h, fs: PILL_FS });
        else this.cr.set(this.pill, l.pill);
        this.cr.uniform(this.pill, 'u_tone', l.colour); this.pillKey = key;
    }
    _goal(set) {
        const v = this.v || {}, k = v.kmh || 0;
        set.goal = [set.stock ? Design.Curve.speedAt(k) : set.look.at ? set.look.at(k) : k / Design.MAX_SPEED, (v.rpm || 0) / Design.MAX_RPM].map((x) => Math.min(1, Math.max(0, x)));
    }
    /** Our cover goes on only while our dials and speed are really on the cluster. */
    _cover() {
        const on = this.whole && this._up('speed') && this.set.refs.every((r) => this.state[r] === 'shown'), vis = !!this.whole;
        if (on !== this.coverOn) { this.coverOn = on; this.cover.concat(this.badge || []).forEach((r) => this.cr.set(r, { visible: on })); }
        [this.set, this.pending].forEach((s) => { if (s && vis !== s.visible) { s.visible = vis; s.refs.forEach((r) => this.cr.set(r, { visible: vis })); } });
    }
    /** Moves the hands towards their values, called ~20 times a second; sends only what moved. */
    step() {
        [this.set, this.pending].forEach((s) => {
            if (!s || !s.visible) return;
            s.now = s.now.map((n, i) => { const x = n + (s.goal[i] - n) * 0.38; return Math.abs(s.goal[i] - x) < 0.0004 ? s.goal[i] : x; });
            this._hands(s);
        });
    }
    _hands(s) {
        s.refs.forEach((ref, i) => {
            const x = s.now[i];
            if (Math.abs(x - s.sent[i]) < 0.0005 && !(x === s.goal[i] && s.sent[i] !== x)) return;
            s.sent[i] = x;
            this.cr.uniform(ref, 'u_value', [Math.round(x * 1e4) / 1e4]);
            if (s.stock) this.cr.uniform(ref, 'u_needle', Design.Curve.needle(x, 6, s.name === 'm' ? 118 : 150).map((n) => Math.round(n * 10) / 10));
        });
    }

    onLayer(ref, state) { this.state[ref] = state; }
    _up(slot) { const c = this.lines[slot]; return !!(c && c.text && ((slot === 'speed' && this.old) || this.state[c.fill.ref] === 'shown')); }
    /** Our dials, speed and ground are really on the cluster: only then may the map come. */
    up() { return this.coverOn; }

    drop() {
        this._gone();
        Object.keys(this.lines).forEach((k) => this._dropLine(this.lines[k]));
        [this.set, this.pending].forEach((s) => { if (s) s.refs.forEach((x) => this.cr.drop(x)); });
        Object.keys(this.faces).forEach((k) => this.faces[k].forEach((t) => this.cr.drop(t)));
        this.cover.forEach((x) => this.cr.drop(x));
        this.cr.drop(this.field);
        if (this.g) this.cr.drop(this.g);
        if (this.arrow) this.cr.drop(this.arrow);
        this._pill(null);
        if (this.badge) this.cr.drop(this.badge);
        Object.keys(this.fontRefs).forEach((k) => { this.cr.drop(this.fontRefs[k].fill); this.cr.drop(this.fontRefs[k].soft); });
        this.lines = {}; this.fontRefs = {}; this.faces = {}; this.pending = null; this.g = 0; this.arrow = 0; this.arrowKey = ''; this.badge = 0; this.top = ''; this.cover = []; this.coverOn = false;
    }
}

module.exports = { PILL, PILL_FS, Readouts, fonts, face, fit, wrap, layout, speedLines, PLACES };
