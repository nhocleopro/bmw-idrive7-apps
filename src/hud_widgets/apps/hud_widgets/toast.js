'use strict';
/**
 * toast.js - a line that shows on the HUD for a moment and goes: the song that just started.
 *
 *   const toast = new Toast(settings);
 *   toast.show({ title, artist, source })   start (or replace) one; ignored while toasts are off
 *   toast.state(now) -> null | { stage: 'in' | 'hold' | 'out', opacity, item, key }
 *   Toast.draw(cv, item, palette)           the picture (TW x TH), on alpha 0
 *
 * Timing (settings): toastSeconds to hold (3 / 4 / 6 / 8), 250 ms slide-in (the renderer animates the
 * layer's translate by itself), 800 ms fade-out in opacity steps. A new song while one shows replaces it.
 * No data source in here: media.js decides what a "new song" is.
 */
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { withAlpha, rgba } = require('./kit/canvas');
const kitFonts = require('./kit/fonts');
const Draw = require('./draw');

/*
 * Vietnamese: the kit's atlases (Ubuntu font) have no Vietnamese letters, so a title with any is drawn
 * from this app's own atlases, fonts/vn-bold.json and vn-label.json (tools/bake_vn.py, same format as
 * the kit's), with the same glyph blit the kit's Canvas uses. Loaded on first use; missing = kit font.
 */
const VN_RE = /[\u00c0-\u00c3\u00c8-\u00ca\u00cc\u00cd\u00d2-\u00d5\u00d9\u00da\u00dd\u00e0-\u00e3\u00e8-\u00ea\u00ec\u00ed\u00f2-\u00f5\u00f9\u00fa\u00fd\u0102\u0103\u0110\u0111\u0128\u0129\u0168\u0169\u01a0\u01a1\u01af\u01b0\u1ea0-\u1ef9]/;
const vnFamilies = {};
let vnStore = null, vnWarned = false;
// the build packs fonts/ into fonts.pack next to the code (kit/tools/pack_data.py); kit/pack.js reads the pack
// on the car and the plain folder on a PC. Reading fonts/<name>.json directly found nothing on the car (0.1.2).
function vnFamily(name) {
    if (vnFamilies[name] !== undefined) return vnFamilies[name];
    let fam = null;
    try {
        if (!vnStore) vnStore = require('./kit/pack').open(path.join(__dirname, 'fonts'));
        const j = vnStore.json(name + '.json');
        if (j && Array.isArray(j.sizes) && j.sizes.length) fam = j.sizes.map((z) => ({ size: z.size, atlasW: z.atlasW, glyphs: z.glyphs, _alpha: z.alpha, alpha: null }));
    } catch (e) { fam = null; }
    if (!fam && !vnWarned && typeof console !== 'undefined') { vnWarned = true; console.warn('toast: Vietnamese atlas ' + name + ' not found (fonts.pack / fonts/): accented letters fall back to the kit font'); }
    vnFamilies[name] = fam;
    return fam;
}
function vnFont(kind, size) {
    const fam = vnFamily(kind === 'bold' ? 'vn-bold' : 'vn-label');
    if (!fam) return null;
    let best = null;
    for (const f of fam) if (f.size >= size && (!best || f.size < best.size)) best = f;
    if (!best) best = fam[fam.length - 1];
    if (!best.alpha) best.alpha = zlib.inflateSync(Buffer.from(best._alpha, 'base64'));
    return best;
}
/** Does the kit's font draw every character of s? */
function kitHas(s, font, size) {
    const f = kitFonts.get(font, size, s);
    if (!f) return false;
    for (const ch of s) if (!f.glyphs[ch.codePointAt(0)]) return false;
    return true;
}
/** cv.text, falling back to the Vietnamese atlases for a string the kit's font can't draw whole. */
/** A page's font has no Vietnamese letters: the preview shows them without their marks ("Quốc lộ" -> "Quoc lo"). */
function plain(s) { return String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd').replace(/Đ/g, 'D'); }
function text(cv, s, x, y, size, c, font) {
    s = String(s);
    if (cv.isPage) return cv.text(plain(s), x, y, size, c, { font: font, literal: true });
    if ( !VN_RE.test(s) || kitHas(s, font, size)) return cv.text(s, x, y, size, c, { font: font, literal: true });
    const f = vnFont(font, size);
    if (!f) return cv.text(s, x, y, size, c, { font: font, literal: true });
    const scale = size / f.size;
    c = rgba(c);                                           // _blit takes the colour as [r, g, b, a]
    let pen = x;
    for (const ch of s) {
        const g = f.glyphs[ch.codePointAt(0)] || f.glyphs[63];
        if (!g) continue;
        if (g[2] && g[3]) cv._blit(f, g[0], g[1], g[2], g[3], pen + g[4] * scale, y + g[5] * scale, scale, c);
        pen += g[6] * scale;
    }
    return pen - x;
}
function textWidth(cv, s, size, font) {
    s = String(s);
    if (cv.isPage) return cv.textWidth(plain(s), size, { font: font, literal: true });
    if ( !VN_RE.test(s) || kitHas(s, font, size)) return cv.textWidth(s, size, { font: font, literal: true });
    const f = vnFont(font, size);
    if (!f) return cv.textWidth(s, size, { font: font, literal: true });
    let w = 0;
    for (const ch of s) { const g = f.glyphs[ch.codePointAt(0)] || f.glyphs[63]; if (g) w += g[6]; }
    return w * size / f.size;
}

const TW = 420, TH = 58;
const IN_MS = 250, OUT_MS = 800;
const isNum = (x) => typeof x === 'number' && isFinite(x);

/** Shorten s to fit width px at size (bold), with an ellipsis. */
function ellipsize(cv, s, size, width, font) {
    s = String(s || '');
    if (textWidth(cv, s, size, font) <= width) return s;
    let lo = 0, hi = s.length;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (textWidth(cv, s.slice(0, mid) + '…', size, font) <= width) lo = mid; else hi = mid - 1; }
    return s.slice(0, Math.max(1, lo)).replace(/\s+$/, '') + '…';
}

/** A small note glyph (two beamed quavers), drawn with rectangles and circles: no icon font needed. */
function note(cv, x, y, c) {
    cv.circle(x + 6, y + 22, 6, c); cv.circle(x + 24, y + 19, 6, c);
    cv.fillRect(x + 10, y + 2, 3, 20, c); cv.fillRect(x + 28, y, 3, 19, c);
    cv.quad([[x + 10, y + 2], [x + 31, y], [x + 31, y + 6], [x + 10, y + 8]], c);
}

class Toast {
    constructor(settings) { this.settings = settings; this.cur = null; this.n = 0; }
    enabled() { return this.settings.get('toast') !== 'off'; }
    holdMs() { const v = Number(this.settings.get('toastSeconds')); return (isFinite(v) && v > 0 ? v : 4) * 1000; }

    show(item) {
        if (!this.enabled() || !item || !(item.title || item.artist)) return false;
        this.n++;
        this.cur = { item: { title: String(item.title || ''), artist: String(item.artist || ''), source: item.source || '' }, t0: Date.now(), key: this.n };
        return true;
    }
    clear() { this.cur = null; }

    /** What to show now, or null once it has gone. */
    state(now) {
        if (!this.cur) return null;
        const age = (now || Date.now()) - this.cur.t0, hold = this.holdMs();
        if (age < IN_MS) return { stage: 'in', opacity: 1, item: this.cur.item, key: this.cur.key };
        if (age < IN_MS + hold) return { stage: 'hold', opacity: 1, item: this.cur.item, key: this.cur.key };
        if (age < IN_MS + hold + OUT_MS) return { stage: 'out', opacity: Math.max(0, 1 - (age - IN_MS - hold) / OUT_MS), item: this.cur.item, key: this.cur.key };
        this.cur = null;
        return null;
    }

    /** The picture: note, title (bold) over artist (small), in the palette's colours, on alpha 0. */
    static draw(cv, item, paletteName) {
        const p = Draw.PALETTES[paletteName] || Draw.PALETTES.white;
        cv.clear();
        // a faint rule under it, as the HMI separates its own pop-ups
        cv.fillRect(0, TH - 2, TW, 1, withAlpha(p.value, 0.25));
        note(cv, 4, 10, p.value);
        const x = 48, w = TW - x - 4;
        if (item.artist) {
            text(cv, ellipsize(cv, item.title, 24, w, 'bold'), x, 26, 24, p.value, 'bold');
            text(cv, ellipsize(cv, item.artist, 16, w, 'label'), x, 48, 16, p.label, 'label');
        } else {
            text(cv, ellipsize(cv, item.title, 26, w, 'bold'), x, 38, 26, p.value, 'bold');
        }
        return cv;
    }
}

Toast.TW = TW; Toast.TH = TH; Toast.IN_MS = IN_MS; Toast.OUT_MS = OUT_MS; Toast.text = text; Toast.textWidth = textWidth;
module.exports = Toast;
