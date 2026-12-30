'use strict';
/**
 * design.js - the look of the cluster when this app draws it: the speed scale on the left, the rev counter on the
 * right, their colours, the dark ground that covers BMW's dials and the veil over the map.
 *
 * Each dial is a circle of radius ~250 open towards the middle, its values running from the foot over the outer side to
 * the top, as BMW's do. The ticks and numbers are baked (tools/bake.html, letters/faces.json); everything that moves is
 * drawn by one shader a side, so a changed value is one number sent. The three "Original" looks follow BMW's own scales
 * instead (bmwcurve.js): same line, same uneven steps, same needle; their colours are their own.
 */
const Curve = require('./bmwcurve');
const Luxury = require('./luxury');
const Extras = require('./extras');
const Geo = require('./geometry');
const DIAL = { size: 540, left: { x: 134, y: 90 }, right: { x: 1246, y: 90 } };      // middles at 404,360 and 1516,360
const MAX_SPEED = 260, MAX_RPM = 7000;

const DIALS = {
    stock: { label: 'Original blue', bmw: 0 },
    plus: { label: 'Original red', bmw: 1 },
    m: { label: 'M', bmw: 2 },
    gemelli: { label: 'Gemelli', bmw: 3, shift: true },
    arc: { label: 'Arc', kind: 0 },
    blade: { label: 'Blade', kind: 1 },
    segments: { label: 'Segments', kind: 2 },
    needle: { label: 'Needle', kind: 3 },
    minimal: { label: 'Minimal', kind: 4 },
    classic: { label: 'Classic', kind: 5 },
    dots: { label: 'Dots', kind: 6 },
    comet: { label: 'Comet', kind: 7 },
};
Object.assign(DIALS, Luxury.LOOKS, Extras.LOOKS);       // after other makes, and seven more: their own shader and colours
/* left and right: the lit part; hex for the app's page */
const THEMES = {
    m: { label: 'Blue and red', left: [0.16, 0.52, 1], right: [1, 0.2, 0.22], hex: ['#2985ff', '#ff3338'] },
    ice: { label: 'Ice', left: [0.45, 0.83, 1], right: [0.45, 0.83, 1], hex: ['#73d4ff', '#73d4ff'] },
    ember: { label: 'Amber', left: [1, 0.55, 0.16], right: [1, 0.55, 0.16], hex: ['#ff8c29', '#ff8c29'] },
    white: { label: 'White', left: [0.9, 0.94, 1], right: [0.9, 0.94, 1], hex: ['#e6f0ff', '#e6f0ff'] },
    violet: { label: 'Violet', left: [0.55, 0.42, 1], right: [1, 0.35, 0.68], hex: ['#8c6bff', '#ff59ad'] },
};
/* the setting "Font": own = each look's own numbers, the values in Barlow; the others stand in for all of them (tools/bake_font.sh).
 * big: only the numbers, the small letters stay Barlow. A song is in Barlow always: it has every Vietnamese letter */
const FONTS = { own: { label: 'own' }, montserrat: { label: 'Montserrat' }, unbounded: { label: 'Unbounded', big: true }, sora: { label: 'Sora' } };
const font = (k) => (FONTS[k] ? k : 'own');
const dial = (k) => DIALS[k] || DIALS.stock, theme = (k) => THEMES[k] || THEMES.m;

const DIAL_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_face;
uniform float u_value;
uniform float u_kind;
uniform float u_side;
uniform float u_red;
uniform vec3 u_colour;
const float A0 = 1.3613568, SW = 3.8746309;
float line(float d, float half_w) { return 1.0 - smoothstep(half_w - 0.7, half_w + 0.7, abs(d)); }
void over(inout vec4 c, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); c = vec4(rgb * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
void main() {
    vec2 p = (v_uv - 0.5) * 540.0;
    p.x *= u_side;
    float r = length(p), an = atan(p.y, p.x);
    if (an < 0.0) an += 6.2831853;
    float t = (an - A0) / SW, px = 1.0 / (SW * max(r, 60.0));
    float in_scale = smoothstep(-px, px, t) * (1.0 - smoothstep(1.0 - px, 1.0 + px, t));
    float v = clamp(u_value, 0.0, 1.0);
    float lit = in_scale * (1.0 - smoothstep(v - px, v + px, t));
    float hot = u_red < 1.0 ? smoothstep(u_red - 0.004, u_red + 0.004, t) : 0.0;
    float over_red = u_red < 1.0 ? smoothstep(u_red - 0.03, u_red, v) : 0.0;
    vec3 red = vec3(1.0, 0.16, 0.12), white = vec3(0.95, 0.97, 1.0);
    vec3 own = mix(u_colour, red, max(hot, over_red * 0.85));
    float along = clamp(t / max(v, 0.001), 0.0, 1.0);
    float ahead = (t - v) * SW * r;
    float face = texture2D(u_face, v_uv).r;
    vec4 c = vec4(0.0);
    float near = exp(-abs(t - v) * 16.0);
    if (u_kind < 0.5) {
        float d = r - 247.0;
        over(c, own, lit * exp(-abs(d) * 0.085) * (0.10 + 0.34 * along));
        over(c, mix(white, red, hot), in_scale * line(d, 3.0) * (0.17 + 0.35 * hot));
        over(c, mix(own * 0.75, mix(own, white, 0.35), along * along), lit * line(d, 4.2));
        float k = length(vec2(ahead, d));
        over(c, own, in_scale * exp(-k * 0.13) * 0.75);
        over(c, white, line(ahead, 2.0) * line(d, 12.0));
        over(c, mix(white, red, hot), face * (0.52 + 0.48 * max(near, lit * 0.35)));
    } else if (u_kind < 1.5) {
        float w = mix(7.0, 42.0, smoothstep(0.0, 0.9, t)), outer = 260.0, d = r - (outer - w * 0.5);
        float body = in_scale * line(d, w * 0.5), depth = clamp((r - (outer - w)) / w, 0.0, 1.0);
        over(c, mix(vec3(0.5, 0.6, 0.75), red, hot), body * (0.10 + 0.10 * depth + 0.16 * hot));
        over(c, own, lit * exp(-max(outer - w - r, 0.0) * 0.05) * step(r, outer) * 0.22 * along);
        over(c, mix(own * 0.45, mix(own, white, 0.25 * along), depth), body * lit * (0.55 + 0.45 * along));
        over(c, white, body * lit * exp(ahead * 0.045) * 0.85);
        over(c, white, in_scale * line(r - outer, 0.9) * (0.35 + 0.5 * lit));
        over(c, mix(white, red, hot), face * (0.5 + 0.5 * near));
    } else if (u_kind < 2.5) {
        float n = 52.0, id = floor(t * n), f = fract(t * n), centre = (id + 0.5) / n;
        float gap = line((f - 0.5) * SW * r / n, SW * r / n * 0.5 - 1.9), w = 13.0 + 7.0 * centre, d = r - (258.0 - w);
        float seg = in_scale * gap * line(d, w), on = step(centre, v + 0.5 / n);
        float seg_red = u_red < 1.0 ? step(u_red, centre) : 0.0;
        vec3 col = mix(mix(u_colour * 0.8, mix(u_colour, white, 0.5), smoothstep(0.25, 0.9, centre)), red, max(seg_red, over_red * 0.85));
        over(c, mix(vec3(0.55, 0.63, 0.75), red, seg_red), seg * (0.12 + 0.14 * seg_red));
        over(c, col, on * in_scale * exp(-max(abs(d) - w, 0.0) * 0.12) * 0.26);
        over(c, mix(col, white, 0.45 * step(v - 1.0 / n, centre)), seg * on);
        over(c, mix(white, red, hot), face * (0.5 + 0.5 * near));
    } else if (u_kind < 3.5) {
        over(c, own, lit * smoothstep(120.0, 256.0, r) * step(r, 256.0) * exp(ahead * 0.011) * 0.42);
        over(c, white, line(r - 259.0, 1.3) * smoothstep(-0.03, 0.03, t) * (1.0 - smoothstep(0.97, 1.03, t)) * 0.75);
        over(c, red, in_scale * hot * line(r - 253.0, 4.0) * 0.95);
        over(c, mix(white, red, hot), face * 0.95);
        float w = mix(6.5, 2.2, smoothstep(220.0, 256.0, r));
        float reach = smoothstep(219.0, 222.0, r) * (1.0 - smoothstep(251.0, 254.0, r));
        float same = step(abs(t - v), 0.25);
        over(c, vec3(1.0, 0.25, 0.1), same * reach * exp(-abs(ahead) * 0.16) * 0.55);
        over(c, vec3(1.0, 0.42, 0.25), same * reach * line(ahead, w));
    } else if (u_kind > 6.5) {
        float d = r - 240.0, w = 20.0 * along + 2.0;
        over(c, vec3(0.6, 0.68, 0.8), in_scale * line(d, 20.0) * 0.075);
        over(c, own, lit * line(d, w) * along * along * 0.9);
        over(c, white, lit * line(d, w) * exp(ahead * 0.03) * 0.75);
        float k = length(vec2(ahead, d * 0.55));
        over(c, mix(own, white, 0.3), in_scale * exp(-k * 0.07) * 0.55);
        over(c, white, line(ahead, 1.8) * line(d, 20.0) * in_scale);
        over(c, red, in_scale * hot * line(r - 262.5, 1.6));
        over(c, mix(white, red, hot), face * (0.5 + 0.5 * near));
    } else if (u_kind > 5.5) {
        float n = 60.0, id = floor(t * n), centre = (id + 0.5) / n, a = A0 + SW * centre, big = 4.2 + 2.2 * centre;
        vec2 q = p - vec2(cos(a), sin(a)) * 246.0;
        float k = length(q), dot = (1.0 - smoothstep(big - 0.7, big + 0.7, k)) * in_scale, on = step(centre, v + 0.5 / n), rd = u_red < 1.0 ? step(u_red, centre) : 0.0;
        vec3 col = mix(mix(u_colour * 0.7, mix(u_colour, white, 0.55), centre / max(v, 0.05) * 0.8), red, max(rd, over_red * 0.85));
        over(c, mix(vec3(0.6, 0.68, 0.8), red, rd), dot * (0.2 + 0.2 * rd));
        over(c, col, on * in_scale * exp(-max(k - big, 0.0) * 0.3) * 0.32);
        over(c, col, dot * on);
        over(c, white, dot * on * step(v - 1.0 / n, centre));
        over(c, mix(white, red, hot), face * (0.5 + 0.5 * near));
    } else if (u_kind > 4.5) {
        vec3 amber = vec3(1.0, 0.47, 0.13);
        float sheen = 0.5 + 0.5 * sin(an * 2.0 - 0.7);
        over(c, mix(vec3(0.34, 0.37, 0.42), vec3(0.93, 0.95, 0.98), sheen), line(r - 262.0, 3.4) * 0.92);
        over(c, vec3(0.02), line(r - 256.5, 1.6) * 0.8);
        over(c, red, in_scale * hot * line(r - 247.0, 5.0) * 0.85);
        float same = step(abs(t - v), 0.25), reach = smoothstep(150.0, 156.0, r) * (1.0 - smoothstep(243.0, 246.0, r));
        over(c, vec3(0.0), same * reach * line(ahead - 4.0, 4.5) * 0.45);
        over(c, vec3(1.0, 0.26, 0.12), same * reach * line(ahead, mix(4.0, 1.5, smoothstep(156.0, 244.0, r))));
        over(c, mix(amber, vec3(1.0, 0.25, 0.16), hot), face * 0.97);
    } else {
        float d = r - 250.0;
        over(c, mix(white, red, hot), in_scale * line(d, 0.9) * (0.38 + 0.5 * hot));
        over(c, own, lit * exp(-abs(d) * 0.16) * 0.38 * along);
        over(c, mix(own, white, 0.45), lit * line(d, 2.0) * (0.35 + 0.65 * along));
        float k = length(vec2(ahead, d));
        over(c, own, exp(-k * 0.09) * 0.7 * step(abs(t - v), 0.25));
        over(c, white, (1.0 - smoothstep(6.3, 7.7, k)) * step(abs(t - v), 0.25));
        over(c, mix(white, red, hot), face * (0.34 + 0.66 * near));
    }
    if (u_side > 0.0) c *= smoothstep(48.0, 54.0, length(p - vec2(114.0, 238.0)));   // the speed limit sign
    gl_FragColor = c;
}`;

/* BMW's own scales, redrawn (bmwcurve.js): u_field says where a pixel is along and across the scale (r coarse, g fine: a
 * triangle wave, 16 to the length; b inwards from the line), u_face the ticks and numbers. One quad a side. */
const FIELD_GLSL = `
uniform sampler2D u_field;
vec4 field(vec2 uv) { return texture2D(u_field, uv); }
float place(vec4 f) {
    float x = f.r * 16.0, k = floor(x), best = 9.0, n = 0.0;
    for (int i = -1; i <= 1; i++) { float j = k + float(i), v = j + (mod(j, 2.0) < 0.5 ? f.g : 1.0 - f.g), e = abs(v - x); if (e < best) { best = e; n = v; } }
    return n / 16.0 * 1.1 - 0.05;
}`;
const BMW_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_face;${FIELD_GLSL}
uniform vec4 u_needle;
uniform float u_value;
uniform float u_kind;
uniform float u_side;
uniform float u_red;
uniform float u_glass;
float line(float d, float half_w) { return 1.0 - smoothstep(half_w - 0.8, half_w + 0.8, abs(d)); }
void over(inout vec4 c, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); c = vec4(rgb * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
void main() {
    vec2 uv = vec2(u_side > 0.0 ? v_uv.x : 1.0 - v_uv.x, v_uv.y), p = uv * vec2(704.0, 648.0);
    vec4 f = field(uv);
    float t = place(f), d = f.b * 80.0 - 20.0, L = 1242.0, v = clamp(u_value, 0.0, 1.0), px = 1.0 / L;
    float in_scale = smoothstep(-px, px, t) * (1.0 - smoothstep(1.0 - px, 1.0 + px, t)), lit = in_scale * (1.0 - smoothstep(v - px, v + px, t));
    float near = exp(-abs(t - v) * 22.0), face = texture2D(u_face, v_uv).r, ahead = (t - v) * L;
    float hot = u_red < 1.0 ? smoothstep(u_red - 0.001, u_red + 0.001, t) * in_scale : 0.0;
    float bar = u_red < 1.0 ? hot * max(step(u_red + 0.065, t), step(0.34, fract((t - u_red) * 46.0))) : 0.0;
    vec3 white = vec3(0.93, 0.95, 0.98), red = vec3(0.93, 0.07, 0.07);
    vec4 c = vec4(0.0);
    vec2 a = u_needle.xy, b = u_needle.zw, ba = b - a, pa = p - a;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0), nd = length(pa - ba * h);
    if (u_kind < 0.5) {
        vec3 cy = vec3(0.36, 0.78, 0.98);
        over(c, vec3(0.012, 0.02, 0.032), in_scale * line(d - 24.0, 23.0) * mix(0.9, 0.5, u_glass));
        over(c, cy, in_scale * smoothstep(-19.0, -9.0, d) * exp(-abs(d - 1.0) * 0.16) * (0.10 + 0.45 * lit));
        over(c, mix(vec3(0.5, 0.56, 0.63), mix(cy, white, 0.35), lit), in_scale * line(d - 2.5, 3.0) * mix(0.75, 1.0, lit));
        over(c, cy, in_scale * exp(-max(d - 46.0, 0.0) * 0.16) * step(45.0, d) * (0.05 + 0.30 * lit) * step(d, 59.0));
        over(c, mix(cy * 0.45, mix(cy, white, 0.2), lit), in_scale * line(d - 46.0, 1.5) * mix(0.55, 0.95, lit));
        over(c, red, bar * line(d - 12.0, 4.0));
        over(c, mix(white * mix(0.72, 0.9, u_glass), white, max(near, 0.35 * lit)), face);
        over(c, vec3(0.0), (1.0 - smoothstep(4.0, 11.0, nd)) * 0.55);
        over(c, vec3(1.0), 1.0 - smoothstep(mix(3.6, 2.4, h) - 0.8, mix(3.6, 2.4, h) + 0.8, nd));
    } else if (u_kind < 1.5) {
        vec3 hotc = vec3(1.0, 0.2, 0.07);
        over(c, vec3(0.018, 0.012, 0.012), in_scale * line(d - 24.0, 23.0) * mix(0.92, 0.52, u_glass));
        over(c, hotc, lit * smoothstep(10.0, 45.0, d) * step(d, 45.5) * (0.16 + 0.42 * exp(ahead * 0.004)));
        over(c, hotc, lit * step(45.0, d) * exp(-(d - 45.0) * 0.17) * 0.36 * step(d, 59.0));
        over(c, mix(vec3(0.35, 0.3, 0.3), mix(hotc, white, 0.25), lit), in_scale * line(d - 45.5, 1.5) * mix(0.45, 0.95, lit));
        over(c, white, in_scale * smoothstep(-19.0, -9.0, d) * exp(-abs(d) * 0.22) * 0.16);
        over(c, white, in_scale * line(d - 2.2, 2.4));
        over(c, red, bar * line(d - 12.5, 4.2));
        over(c, mix(white * mix(0.74, 0.9, u_glass), white, max(near, 0.35 * lit)), face);
        over(c, vec3(1.0, 0.3, 0.05), exp(-nd * 0.17) * 0.5);
        over(c, vec3(1.0, 0.44, 0.14), 1.0 - smoothstep(mix(3.8, 2.2, h) - 0.8, mix(3.8, 2.2, h) + 0.8, nd));
    } else if (u_kind > 2.5) {
        // two arcs round the map: a fine line, light rising behind a short red bar
        vec3 blue = vec3(0.10, 0.42, 1.0), ice = vec3(0.66, 0.86, 1.0);
        float in_band = smoothstep(-0.8, 0.8, d), same = step(abs(ahead), 60.0);
        over(c, vec3(0.010, 0.020, 0.040), in_scale * in_band * smoothstep(58.0, 18.0, d) * mix(0.9, 0.55, u_glass));
        over(c, blue, lit * in_band * smoothstep(57.0, 2.0, d) * (0.30 + 0.45 * exp(ahead * 0.005)));
        over(c, ice, lit * in_band * smoothstep(48.0, 0.0, d) * exp(ahead * 0.022) * 0.62);
        over(c, red, hot * in_band * smoothstep(52.0, 0.0, d) * 0.78);
        over(c, mix(blue, red, hot), in_scale * smoothstep(-19.0, -8.0, d) * exp(-abs(d - 1.0) * 0.17) * 0.50);
        over(c, white, in_scale * line(d - 1.8, 1.9));
        over(c, white, face);
        over(c, vec3(1.0, 0.08, 0.06), same * in_band * step(d, 50.0) * exp(-abs(ahead) * 0.16) * 0.55);
        over(c, vec3(1.0, 0.20, 0.15), same * line(ahead, 2.9) * in_band * (1.0 - smoothstep(43.0, 45.0, d)));
    } else {
        over(c, vec3(0.006, 0.007, 0.009), in_scale * line(d - 24.0, 24.0) * mix(0.96, 0.6, u_glass));
        over(c, white, in_scale * (line(d - 1.4, 1.5) + line(d - 9.4, 1.3) * 0.85));
        over(c, vec3(0.95, 0.06, 0.05), lit * smoothstep(48.0, 14.0, d) * step(10.8, d) * exp(ahead * 0.012) * 0.75);
        over(c, red, bar * line(d - 17.0, 4.6));
        over(c, white, face);
        over(c, vec3(1.0, 0.05, 0.03), exp(-nd * 0.12) * 0.55);
        over(c, vec3(1.0, 0.17, 0.12), 1.0 - smoothstep(mix(5.0, 2.4, h) - 0.8, mix(5.0, 2.4, h) + 0.8, nd));
    }
    gl_FragColor = c;
}`;

/* The map behind the dials, inside BMW's outer line. Two layers and no erasing (geometry.js): a dark ground under the map,
 * as wide as BMW's line, so BMW's dials never show through; and a veil over it that keeps the scales and the values
 * readable, lets the map run out into the ground at its sides, and is black where the map's corners reach past the line. */
const SHAPE_GLSL = `
uniform sampler2D u_field;
uniform vec2 u_end;            // where the bottom starts to fade, and from where down the outline goes straight on
float shape(vec2 p) {
    float lx = 960.0 - abs(p.x - 960.0);
    vec2 uv = (vec2(lx, min(p.y, u_end.y)) - vec2(84.0, 8.0)) / vec2(704.0, 648.0);
    float ends = smoothstep(24.0, 34.0, p.y) * (1.0 - smoothstep(u_end.x, u_end.x + 10.0, p.y));
    return uv.x >= 1.0 ? ends : (uv.x > 0.0 && uv.y > 0.0 && uv.y < 1.0) ? texture2D(u_field, uv).a * ends : 0.0;
}`;
const GROUND_FS = `#version 100
precision highp float;
varying vec2 v_uv;${SHAPE_GLSL}
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    float r = length((p - vec2(960.0, 330.0)) / vec2(900.0, 380.0));
    gl_FragColor = vec4(mix(vec3(0.045, 0.06, 0.085), vec3(0.012, 0.016, 0.024), clamp(r, 0.0, 1.0)), shape(p));
}`;
const VEIL_FS = `#version 100
precision highp float;
varying vec2 v_uv;${SHAPE_GLSL}
uniform float u_shape;
uniform float u_shade;          // setting "shade": 0 light, the map well seen beside the values, 1 strong, for a light map
void main() {
    vec2 p = v_uv * vec2(1920.0, 720.0);
    float ax = abs(p.x - 960.0), lx = 960.0 - ax, y = p.y - 360.0, a = 0.0;
    vec2 w;
    if (u_shape < 0.5) {
        float r = length(vec2(ax - 556.0, y));
        a = mix(0.36, 0.74, u_shade) * (1.0 - smoothstep(mix(150.0, 215.0, u_shade), 330.0, r));
        a = max(a, mix(0.36, 0.5, u_shade) * smoothstep(mix(600.0, 560.0, u_shade), 710.0, ax));
    } else {
        // darker towards BMW's line, so the numbers stand on something, clear by the middle
        vec2 q = vec2(max(lx - 430.0, 0.0) * 0.55 - max(430.0 - lx, 0.0), y + 12.0) / vec2(355.0, 322.0);
        a = 0.88 * smoothstep(mix(0.46, 0.40, u_shade), mix(0.86, 0.80, u_shade), length(q)) * (1.0 - smoothstep(520.0, 800.0, lx));
        w = vec2(lx - 500.0, y - 14.0) / vec2(178.0, 146.0);
        a = max(a, mix(0.36, 0.74, u_shade) * (1.0 - smoothstep(0.25, 1.25, length(w))));
    }
    a = max(a, max(0.78 * (1.0 - smoothstep(50.0, 168.0, p.y)), 0.82 * smoothstep(500.0, 632.0, p.y)));
    float in_line = shape(p), side = ${Geo.MAP.w / 2}.0 - ax;          // side: how far inside the map's edge
    a = max(a, 1.0 - smoothstep(0.0, 120.0, side)) * in_line;
    if (side > 0.0 && p.y > ${Geo.MAP.y}.0) a = max(a, 1.0 - in_line);
    gl_FragColor = vec4(vec3(0.008, 0.012, 0.02) * in_line, a);
}`;
/* over the foot of BMW's own sign, where the map ends lower (geometry.js SIGN_FOOT) */
const FOOT_FS = `#version 100
precision mediump float;
varying vec2 v_uv;
void main() { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); }`;
/* the speed limit sign's middle: at BMW's own place, a little higher so it ends above the bottom strip */
const SIGN = [518, 598], ROAD_SIGN = [616, 598];       // and the road sign ahead right of it, its distance beside it (to x 740: BMW's Check Control starts there)

/* the M badge at the top in the middle, where BMW's own is under the map: only with the looks after BMW's scales. Size and
 * place read off a photo of the X3 (23 Dec 2026), to about 3 px. */
const BADGE = { x: 960 - 60, y: 93 - 30, w: 120, h: 60 };
const BADGE_FS = `#version 100
precision highp float;
varying vec2 v_uv;
void over(inout vec4 c, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); c = vec4(rgb * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
void edge(vec2 p, vec2 a, vec2 b, inout float d, inout float s) {
    vec2 e = b - a, w = p - a, q = w - e * clamp(dot(w, e) / dot(e, e), 0.0, 1.0);
    d = min(d, dot(q, q));
    bool up = p.y >= a.y, down = p.y < b.y, side = e.x * w.y > e.y * w.x;
    if ((up && down && side) || (!up && !down && !side)) s = -s;
}
float stripe(float x, float from, float to) { return smoothstep(from - 0.6, from + 0.6, x) * (1.0 - smoothstep(to - 0.6, to + 0.6, x)); }
void main() {
    vec2 p = v_uv * vec2(120.0, 60.0) - vec2(17.5, 16.0);        // the badge is 85 x 28
    float d = 1e6, s = 1.0, x = p.x - (28.0 - p.y) * 0.475;
    float rows = smoothstep(-0.6, 0.6, p.y) * (1.0 - smoothstep(27.4, 28.6, p.y));
    edge(p, vec2(38.4, 28.0), vec2(49.4, 28.0), d, s);
    edge(p, vec2(52.0, 0.0), vec2(38.4, 28.0), d, s);
    edge(p, vec2(65.0, 0.0), vec2(52.0, 0.0), d, s);
    edge(p, vec2(65.8, 11.5), vec2(65.0, 0.0), d, s);
    edge(p, vec2(74.0, 0.0), vec2(65.8, 11.5), d, s);
    edge(p, vec2(85.0, 0.0), vec2(74.0, 0.0), d, s);
    edge(p, vec2(84.2, 28.0), vec2(85.0, 0.0), d, s);
    edge(p, vec2(74.0, 28.0), vec2(84.2, 28.0), d, s);
    edge(p, vec2(74.3, 12.5), vec2(74.0, 28.0), d, s);
    edge(p, vec2(68.0, 28.0), vec2(74.3, 12.5), d, s);
    edge(p, vec2(62.6, 28.0), vec2(68.0, 28.0), d, s);
    edge(p, vec2(56.0, 13.5), vec2(62.6, 28.0), d, s);
    edge(p, vec2(49.4, 28.0), vec2(56.0, 13.5), d, s);
    float m = 1.0 - smoothstep(-0.6, 0.6, s * sqrt(d));
    float shine = 1.0 - 0.28 * smoothstep(12.0, 15.0, p.y);
    vec2 q = max(abs(p - vec2(42.5, 14.0)) - vec2(38.0, 9.0), 0.0);
    vec4 c = vec4(0.0);
    over(c, vec3(0.008, 0.012, 0.02), 0.72 * (1.0 - smoothstep(2.0, 16.0, length(q))));      // a soft dark ground: the map runs under it
    over(c, vec3(0.20, 0.55, 0.93) * shine, rows * stripe(x, 0.0, 12.4));
    over(c, vec3(0.10, 0.20, 0.50) * shine, rows * stripe(x, 12.4, 24.6));
    over(c, vec3(0.93, 0.10, 0.16) * shine, rows * stripe(x, 24.6, 36.8));
    over(c, vec3(0.96, 0.96, 0.95) * shine, m);
    gl_FragColor = c;
}`;

/* Gemelli's nine shift lights, at the top in the middle; u_n: how many are lit */
const SHIFT = { x: 960 - 190, y: 56, w: 380, h: 40 };
const SHIFT_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform float u_n;
void main() {
    vec2 p = (v_uv - 0.5) * vec2(380.0, 40.0);
    float id = clamp(floor(p.x / 38.0 + 4.5), 0.0, 8.0), x = p.x - (id - 4.0) * 38.0 + p.y * 0.35;
    float box = max(abs(x) - 14.5, abs(p.y) - 5.5), on = step(id + 0.5, u_n), fillin = 1.0 - smoothstep(-0.7, 0.7, box);
    vec3 col = id < 2.5 ? vec3(0.20, 0.90, 0.42) : id < 5.5 ? vec3(1.0, 0.74, 0.14) : vec3(1.0, 0.14, 0.12);
    float glow = exp(-max(box, 0.0) * 0.30) * on * 0.45, a = max(fillin * mix(0.62, 1.0, on), glow);
    vec3 c = mix(col * 0.22 + 0.05, mix(col, vec3(1.0), 0.25 * fillin), on);
    gl_FragColor = vec4(c * a, a);
}`;

/* the tyre page: a car from above between its four pressures; u_low: a wheel (front left, front right, rear left, rear right) low on air */
const CAR_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform vec4 u_low;
float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }
void main() {
    vec2 p = (v_uv - 0.5) * vec2(64.0, 140.0);
    float body = box(p, vec2(20.0, 58.0), 14.0), edge = 1.0 - smoothstep(0.7, 2.0, abs(body));
    float glass = min(box(p - vec2(0.0, -18.0), vec2(14.5, 8.0), 5.0), box(p - vec2(0.0, 34.0), vec2(13.5, 6.0), 4.0));
    vec2 w = vec2(abs(p.x) - 23.0, abs(p.y) - 34.0);
    float wheel = 1.0 - smoothstep(-0.7, 0.7, box(w, vec2(4.5, 11.5), 3.0));
    float low = p.y < 0.0 ? (p.x < 0.0 ? u_low.x : u_low.y) : (p.x < 0.0 ? u_low.z : u_low.w);
    vec4 c = vec4(0.05, 0.065, 0.09, 0.78 * (1.0 - smoothstep(-0.7, 0.7, body)));
    c = mix(c, vec4(0.62, 0.70, 0.80, 0.55), 1.0 - smoothstep(-0.7, 0.7, glass));
    c = mix(c, vec4(0.78, 0.84, 0.92, 1.0), edge);
    gl_FragColor = mix(c, vec4(mix(vec3(0.93, 0.96, 1.0), vec3(1.0, 0.27, 0.22), low), 1.0), wheel);
}`;

/* the G-force page: a ring, a cross and the dot (u_g: sideways, along; 1 = the ring, 1 g) */
const G_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform vec2 u_g;
uniform vec4 u_colour;
void main() {
    vec2 p = (v_uv - 0.5) * 200.0;
    float r = length(p);
    float ring = max(1.0 - smoothstep(0.8, 2.0, abs(r - 88.0)), 0.5 * (1.0 - smoothstep(0.5, 1.6, abs(r - 44.0))));
    float cross_ = (min(abs(p.x), abs(p.y)) < 0.8 && r < 88.0) ? 0.28 : 0.0;
    vec4 c = vec4(0.9, 0.94, 1.0, max(ring * 0.8, cross_));
    vec2 g = u_g * min(1.0, 1.0 / max(length(u_g), 0.001)) * 88.0;
    float k = length(p - g);
    c = mix(c, vec4(u_colour.rgb, 0.6), exp(-max(k - 8.0, 0.0) * 0.16) * 0.8);
    gl_FragColor = mix(c, vec4(1.0), 1.0 - smoothstep(7.0, 8.6, k));
}`;

module.exports = { DIAL, MAX_SPEED, MAX_RPM, DIALS, THEMES, FONTS, font, dial, theme, Curve, DIAL_FS, BMW_FS, GROUND_FS, VEIL_FS, FOOT_FS, SIGN, ROAD_SIGN, BADGE, BADGE_FS, SHIFT, SHIFT_FS, CAR_FS, G_FS };
