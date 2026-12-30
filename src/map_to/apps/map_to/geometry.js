'use strict';
/**
 * geometry.js - where the map and this app's layers go on the 1920x720 cluster.
 *
 * cluster-render's panel is drawn straight over BMW's gauges, into the same picture: BMW's cluster shows where nothing is
 * drawn, but a layer can't take anything away again. (Up to 0.7.0 a layer blended with zero / one_minus_src_alpha was
 * meant to open the map to BMW's dials. On the X3 it painted black: fuel, coolant, clock and temperature were gone. 23 Dec 2026.)
 * So nothing here erases, and what must stay BMW's is simply not drawn on:
 *   - the strip from STRIP_Y down (range, clock, gear letter, temperature). With the gear letter covered the cluster paints a
 *     black box of its own over the right-hand side (seen on the X3 at about 1405-1600 x 335-455; idrive-apps #199,
 *     bimmer-lab/apps #5): every layer goes through clip();
 *   - outside BMW's outer line, where the fuel and coolant gauges are (x up to about 215 on the left): the map ends at MAP.
 */
const PANEL_W = 1920, PANEL_H = 720, STRIP_Y = 646;
/* the lower edge (setting "bottom"): on a G30 BMW's white line (y 648-653) and the foot of its speed limit sign (to about 666)
 * stayed in sight under the map. Read off a photo of 24 Dec 2026 by the app's own two dials, to about 3 px; the clock, the
 * gear letter and the temperature start at about 667 there. */
const LOW_Y = 656, SIGN_FOOT = { x: 466, y: LOW_Y, w: 108, h: 11 };
/* the map's place: clear of the fuel and coolant gauges on the sides, w a multiple of 4 */
const MAP = { x: 216, y: 22, w: 1488, h: STRIP_Y - 22 };
const FULL = { x: 0, y: 0, w: PANEL_W, h: PANEL_H };
/* where BMW's Check Control pop-ups come (idv7lol check_control.js WINDOW, "measured roughly from a photo") */
const CC_RECT = { x: 740, y: 570, w: 580, h: 150 };
/* BMW's own speed limit sign, left of the middle under the speed scale */
const SIGN_RECT = { x: 464, y: 556, w: 108, h: STRIP_Y - 556 };

/** An effect layer's options cut off at the bottom strip; the shader still sees v_uv over its whole, uncut rect. */
function clip(o, bottom) {
    const end = bottom || STRIP_Y;
    if (o.y + o.h <= end) return o;
    const h = end - o.y, k = (h / o.h).toFixed(7);
    return Object.assign({}, o, { h, fs: o.fs.replace(/\bv_uv\b/g, 'uv_all').replace('varying vec2 uv_all;', 'varying vec2 v_uv;\n#define uv_all (v_uv * vec2(1.0, ' + k + '))') });
}

/** The layout the phone draws: the car's arrow and the route kept in the middle, between the two sides' values. */
const layouts = (low) => [{ name: low ? 'wide_low' : 'wide', w: MAP.w, h: low ? LOW_Y - MAP.y : MAP.h, safe: { w: 560, h: 400, x: (MAP.w - 560) / 2, y: 134 } }];

/** The place on the panel. withLayout false (an older renderer, or the layout not taken): the same shape cut out of the
 *  middle of the standard 1088x480 map, so it is never stretched. */
function hostRect(withLayout, appId, low) {
    const h = low ? LOW_Y - MAP.y : MAP.h, r = Object.assign({ target: 'map' }, MAP, { h, card_x: 960, card_top: 112, card_bottom: 584, card_w: 440 });
    if (withLayout) r.layout = appId + '/' + layouts(low)[0].name;
    else { r.src_w = 1088; r.src_h = Math.min(480, Math.round(1088 * h / MAP.w / 2) * 2); r.src_x = 0; r.src_y = (480 - r.src_h) / 2; }
    return r;
}

/* lines every 100 px (thin), every 500 px (thick), the middle yellow: read BMW's places off a photo */
const GRID_FS = `#version 100
precision highp float;
varying vec2 v_uv;
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    vec2 a = abs(p - floor(p / 100.0 + 0.5) * 100.0);
    vec2 b = abs(p - floor(p / 500.0 + 0.5) * 500.0);
    vec4 c = vec4(0.0);
    if (min(a.x, a.y) < 0.8) c = vec4(1.0, 1.0, 1.0, 0.45);
    if (min(b.x, b.y) < 1.8) c = vec4(0.3, 0.9, 1.0, 0.9);
    if (abs(p.x - 960.0) < 1.2 || abs(p.y - 360.0) < 1.2) c = vec4(1.0, 0.85, 0.1, 0.9);
    gl_FragColor = c;
}`;

module.exports = { PANEL_W, PANEL_H, STRIP_Y, LOW_Y, SIGN_FOOT, MAP, FULL, CC_RECT, SIGN_RECT, clip, layouts, hostRect, GRID_FS };
