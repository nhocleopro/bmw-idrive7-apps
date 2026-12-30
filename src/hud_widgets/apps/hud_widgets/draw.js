'use strict';
/**
 * draw.js - what the pictures on the glass share: the picture's reference box (the signs and the toast are placed
 * against it and against BMW's own speed), the colours, the round prohibition signs drawn from a label when the phone
 * sent no picture, and where the song toast goes. The readouts, their layouts, styles and the rev graph went in 0.7.0.
 */
const IW = 560, IH = 250;
// white on the glass: value the bright text, label the dimmer line under it
const PALETTES = { white: { value: '#ffffff', label: '#c9ced8' } };

/* ---------------- the prohibition sign (widget 'sign') ---------------- */
// A round road sign drawn whatever the chosen style, with the distance counting down beside it. White disc,
// red ring, a black pictogram picked by kind (widgets.js signKind), the red prohibition slash on the "action"
// signs. On the glass black reads as the see-through dark, the way the speed-limit sign (limitsign.js) does.
const SIGN_RED = '#ff2a2a', SIGN_WHITE = '#ffffff', SIGN_BLACK = '#0b0b0b';
const SLASH_KINDS = { left: 1, right: 1, uturn: 1, straight: 1, overtake: 1, ban: 1 };

/** A straight arrow (shaft + chevron head) from (x0,y0) to (x1,y1). */
function arrow(cv, x0, y0, x1, y1, head, lw, c) {
    cv.line(x0, y0, x1, y1, lw, c);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    cv.line(x1, y1, x1 + Math.cos(ang + Math.PI * 0.78) * head, y1 + Math.sin(ang + Math.PI * 0.78) * head, lw, c);
    cv.line(x1, y1, x1 + Math.cos(ang - Math.PI * 0.78) * head, y1 + Math.sin(ang - Math.PI * 0.78) * head, lw, c);
}

/** The black pictogram inside the ring (a = half extent, lw = stroke). */
function signSymbol(cv, kind, cx, cy, a, lw) {
    const c = SIGN_BLACK, hd = a * 0.5;
    if (kind === 'left') arrow(cv, cx + a * 0.6, cy, cx - a * 0.6, cy, hd, lw, c);
    else if (kind === 'right') arrow(cv, cx - a * 0.6, cy, cx + a * 0.6, cy, hd, lw, c);
    else if (kind === 'straight') arrow(cv, cx, cy + a * 0.7, cx, cy - a * 0.7, hd, lw, c);
    else if (kind === 'uturn') {
        const r = a * 0.42;
        cv.arc(cx, cy - a * 0.05, r - lw / 2, r + lw / 2, 270, 450, c);      // the top arch
        cv.line(cx - r, cy - a * 0.05, cx - r, cy + a * 0.5, lw, c);         // left leg
        arrow(cv, cx + r, cy - a * 0.05, cx + r, cy + a * 0.6, a * 0.42, lw, c);  // right leg, arrow down
    } else if (kind === 'car') {
        const w = a * 1.15, h = a * 0.5, by = cy - h * 0.1;
        cv.roundRect(cx - w / 2, by, w, h, Math.round(h * 0.35), c);          // body
        cv.roundRect(cx - w * 0.26, by - h * 0.7, w * 0.52, h * 0.8, 2, c);   // cabin
        const wr = Math.max(2, a * 0.15);
        cv.circle(cx - w * 0.28, by + h, wr, c); cv.circle(cx + w * 0.28, by + h, wr, c);
    } else if (kind === 'overtake') {
        cv.roundRect(cx - a * 0.72, cy - a * 0.38, a * 0.56, a * 0.76, 3, SIGN_RED);   // the car you may not pass
        cv.roundRect(cx + a * 0.16, cy - a * 0.38, a * 0.56, a * 0.76, 3, c);
    }
    // 'ban': the slash alone
}

/** The round sign, d px across, centred on (cx, cy). */
function signIcon(cv, kind, cx, cy, d) {
    const R = d / 2, ring = Math.max(3, Math.round(R * 0.18));
    if (kind === 'noentry') {                                    // solid red disc, white bar (no entry / wrong way)
        cv.circle(cx, cy, R, SIGN_RED);
        cv.roundRect(cx - R * 0.56, cy - R * 0.16, R * 1.12, R * 0.32, 2, SIGN_WHITE);
        return;
    }
    cv.circle(cx, cy, R, SIGN_WHITE);
    cv.arc(cx, cy, R - ring, R, 0, 360, SIGN_RED);
    signSymbol(cv, kind, cx, cy, R * 0.62, Math.max(2, Math.round(R * 0.15)));
    if (SLASH_KINDS[kind]) { const s = R * 0.70; cv.line(cx - s, cy - s, cx + s, cy + s, ring, SIGN_RED); }
}

/** Which round-sign pictogram a prohibition sign gets, from its Vietnamese label (signIcon draws it). */
function signKind(s) {
    const L = (s && s.label ? String(s.label) : '').toLowerCase();
    if (L.indexOf('ngược chiều') >= 0 || L.indexOf('đi ngược') >= 0) return 'noentry';
    if (L.indexOf('quay đầu') >= 0) return 'uturn';
    if (L.indexOf('rẽ trái') >= 0) return 'left';
    if (L.indexOf('rẽ phải') >= 0) return 'right';
    if (L.indexOf('đi thẳng') >= 0) return 'straight';
    if (L.indexOf('vượt') >= 0) return 'overtake';
    if (L.indexOf('ô tô') >= 0) return 'car';
    return 'ban';                                                // cấm dừng/đỗ, cấm còi… — the red ring + slash
}

/**
 * Where the song toast (toast.js, tw x th) goes in the picture: 'bottom' (the default, and what 'auto' was on the
 * bottom-row layout) above BMW's speed row, right-aligned, where it has stood on the X3 since 0.3; 'top' the top
 * of the glass, centred.
 */
function toastPlace(pos, tw, th) {
    return pos === 'top' ? { x: Math.round((IW - tw) / 2), y: 0 } : { x: IW - tw, y: 144 - th };
}

module.exports = { signIcon, signKind, toastPlace, IW, IH, PALETTES };
