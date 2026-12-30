'use strict';
/**
 * luxury.js - dials after the instruments of other makes, drawn new for this cluster: BMW's two places, BMW's speed limit
 * sign left free, 260 km/h and 7000 rpm. No logos, no pictures or fonts of those makes. Each look is one shader, its own
 * bezel, face and hand; the ticks and numbers are baked (tools/bake.html). Unlike the app's other round dials both
 * scales run clockwise over 270 degrees, from the lower left to the lower right, round a middle (HUB) kept calm for
 * the speed and the page.
 */
const HEAD = `#version 100
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_face;
uniform float u_value;
uniform float u_side;
uniform float u_red;
uniform float u_glass;
const float A0 = 2.3561945, SW = 4.7123890, HUB = 158.0;
float line(float d, float half_w) { return 1.0 - smoothstep(half_w - 0.7, half_w + 0.7, abs(d)); }
float inside(float d) { return 1.0 - smoothstep(-0.8, 0.8, d); }
void over(inout vec4 c, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); c = vec4(rgb * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
/* a straight hand from r0 to r1, half width w0 to w1; q: along and across it */
float hand(vec2 q, float r0, float r1, float w0, float w1) {
    float w = mix(w0, w1, clamp((q.x - r0) / (r1 - r0), 0.0, 1.0));
    return (1.0 - smoothstep(w - 0.7, w + 0.7, abs(q.y))) * smoothstep(r0 - 0.7, r0 + 0.7, q.x) * (1.0 - smoothstep(r1 - 0.7, r1 + 0.7, q.x));
}
/* turned metal: light from above, a weaker one from below */
float metal(float an) { float a = sin(an), b = cos(an * 2.0 + 0.6); return clamp(0.42 - 0.36 * a + 0.22 * b * b * b, 0.06, 1.0); }
void main() {
    vec2 p = (v_uv - 0.5) * 540.0;
    float r = length(p), an = atan(p.y, p.x), t = mod(an - A0 + 12.5663706, 6.2831853) / SW, px = 1.0 / (SW * max(r, 60.0));
    float v = clamp(u_value, 0.0, 1.0), na = A0 + SW * v;
    float in_scale = smoothstep(-px, px, t) * (1.0 - smoothstep(1.0 - px, 1.0 + px, t)), lit = in_scale * (1.0 - smoothstep(v - px, v + px, t));
    float hot = u_red < 1.0 ? smoothstep(u_red - px, u_red + px, t) * in_scale : 0.0, ahead = (t - v) * SW * r;
    float near = exp(-abs(t - v) * 18.0), face = texture2D(u_face, v_uv).r, body = mix(1.0, 0.86, u_glass);
    vec2 dir = vec2(cos(na), sin(na)), q = vec2(dot(p, dir), dot(p, vec2(-dir.y, dir.x))), s = p - vec2(3.0, 6.0), qs = vec2(dot(s, dir), dot(s, vec2(-dir.y, dir.x)));
    vec3 white = vec3(0.95, 0.97, 1.0), black = vec3(0.0);
    vec4 c = vec4(0.0);
    over(c, black, (1.0 - smoothstep(258.0, 270.0, r)) * 0.7);
`;
const TAIL = `
    if (u_side > 0.0) c *= smoothstep(48.0, 54.0, length(p - vec2(114.0, 238.0)));   // the speed limit sign
    gl_FragColor = c;
}`;

const LOOKS = {
    // fine white scale, thin aluminium ring, a red hand coming out of a ring that glows red behind it
    audi: { label: 'Audi style', accent: [0.95, 0.08, 0.14], hex: '#f01c2c', fs: `
    vec3 red = vec3(0.95, 0.06, 0.12);
    over(c, mix(vec3(0.030, 0.034, 0.042), vec3(0.006, 0.007, 0.010), smoothstep(HUB, 250.0, r)), inside(r - 256.0) * body);
    over(c, vec3(0.62, 0.66, 0.72) * (0.35 + metal(an)), line(r - 258.5, 2.6));
    over(c, black, line(r - 254.0, 1.4) * 0.8);
    over(c, red, lit * step(HUB, r) * exp(-(r - HUB) * 0.040) * (0.16 + 0.62 * exp(ahead * 0.006)));
    over(c, red, hot * line(r - 247.0, 4.0));
    over(c, mix(white, vec3(1.0, 0.42, 0.42), hot * step(r, 225.0)), face * (0.86 + 0.14 * near));
    over(c, vec3(0.012, 0.014, 0.018), inside(r - HUB) * mix(1.0, 0.8, u_glass));
    over(c, vec3(0.5, 0.54, 0.6) * (0.3 + 0.8 * metal(an)), line(r - HUB, 1.3));
    over(c, red, lit * line(r - HUB, 1.8));
    over(c, black, hand(qs, HUB, 240.0, 4.0, 3.0) * 0.5);
    over(c, red, exp(-abs(q.y) * 0.16) * smoothstep(HUB, HUB + 8.0, q.x) * (1.0 - smoothstep(225.0, 246.0, q.x)) * 0.35);
    over(c, mix(red, vec3(1.0, 0.32, 0.34), line(q.y, 0.8)), hand(q, HUB, 242.0, 4.6, 2.0));` },

    // no hand: a red band filling round a honeycomb face
    audi_rs: { label: 'Audi RS style', accent: [1, 0.1, 0.12], hex: '#ff1a1f', fs: `
    vec3 red = vec3(1.0, 0.05, 0.08);
    vec2 h = p / 13.0, a = mod(h, vec2(1.0, 1.7320508)) - vec2(0.5, 0.8660254), b = mod(h - vec2(0.5, 0.8660254), vec2(1.0, 1.7320508)) - vec2(0.5, 0.8660254), g = dot(a, a) < dot(b, b) ? a : b;
    g = abs(g);
    float comb = smoothstep(0.40, 0.47, max(g.x, dot(g, vec2(0.5, 0.8660254)))), d = r - 231.0;
    over(c, vec3(0.010, 0.010, 0.013), inside(r - 256.0) * body);
    over(c, mix(vec3(0.10, 0.10, 0.115), red * 0.55, lit * exp(ahead * 0.004)), comb * inside(r - 208.0) * smoothstep(HUB - 4.0, 205.0, r) * 0.9);
    over(c, vec3(0.16, 0.16, 0.18), in_scale * line(d, 14.0) * 0.75);
    float seg = step(0.12, fract(t * 26.0));
    over(c, mix(red * 0.42, red, smoothstep(-14.0, 14.0, d)) * (0.55 + 0.45 * exp(ahead * 0.005)), lit * line(d, 14.0));
    over(c, vec3(1.0, 0.62, 0.55), lit * line(d, 14.0) * exp(ahead * 0.09));
    over(c, red, lit * exp(-max(abs(d) - 14.0, 0.0) * 0.16) * step(14.0, abs(d)) * 0.38);
    over(c, black, in_scale * line(d, 14.5) * (1.0 - seg) * 0.55);
    over(c, white, line(ahead, 2.2) * line(d, 17.0) * in_scale);
    over(c, red, hot * line(r - 250.5, 2.2));
    over(c, vec3(0.5, 0.52, 0.56) * (0.25 + metal(an)), line(r - 258.5, 2.2));
    over(c, white, face * (0.82 + 0.18 * near));` },

    // deep black, heavy ticks and numbers, a broad orange-red hand from a black cap with a satin edge
    porsche: { label: 'Porsche style', accent: [1, 0.24, 0.08], hex: '#ff3d14', fs: `
    vec3 red = vec3(1.0, 0.20, 0.05);
    over(c, vec3(0.007, 0.007, 0.008), inside(r - 256.0) * mix(1.0, 0.9, u_glass));
    over(c, vec3(0.30, 0.31, 0.33) * (0.3 + 1.1 * metal(an)), line(r - 258.0, 4.0));
    over(c, vec3(0.85, 0.87, 0.9) * metal(an), line(r - 261.0, 1.0));
    over(c, red, hot * line(r - 249.0, 4.2));
    over(c, white, face);
    over(c, black, hand(qs, 120.0, 238.0, 7.4, 5.0) * 0.6);
    over(c, red, hand(q, 120.0, 238.0, 6.2, 3.6));
    over(c, vec3(1.0, 0.55, 0.38), hand(q, 120.0, 234.0, 0.9, 0.7) * 0.7);
    float cap = r - HUB;
    over(c, black, (1.0 - smoothstep(0.0, 12.0, cap)) * step(0.0, cap) * 0.7);
    over(c, mix(vec3(0.050, 0.052, 0.056), vec3(0.016, 0.017, 0.019), clamp(p.y / 300.0 + 0.5, 0.0, 1.0)), inside(cap));
    over(c, vec3(0.72, 0.74, 0.77) * (0.2 + metal(an)), line(cap + 2.0, 1.7));` },

    // the early 911: soft green print on matt black, a slim white hand, polished chrome
    porsche_classic: { label: 'Porsche Classic style', accent: [0.66, 0.86, 0.42], hex: '#a8db6b', fs: `
    vec3 green = vec3(0.67, 0.87, 0.43);
    over(c, mix(vec3(0.036, 0.040, 0.035), vec3(0.016, 0.018, 0.016), smoothstep(120.0, 250.0, r)), inside(r - 252.0) * mix(1.0, 0.92, u_glass));
    float m = metal(an);
    over(c, vec3(0.93, 0.95, 0.97) * mix(m, 1.0 - m * 0.8, smoothstep(254.0, 262.0, r)), line(r - 257.5, 5.5));
    over(c, black, line(r - 251.5, 1.6) * 0.85);
    over(c, vec3(0.95, 0.20, 0.10), hot * line(r - 241.0, 5.5) * 0.95);
    over(c, green * 0.9, face * (0.94 + 0.06 * near));
    over(c, green, face * 0.25);
    over(c, black, hand(qs, 100.0, 238.0, 4.5, 3.0) * 0.55);
    over(c, vec3(0.97, 0.96, 0.92), hand(q, 100.0, 240.0, 5.6, 1.3));
    over(c, black, (1.0 - smoothstep(0.0, 9.0, r - HUB)) * step(HUB, r) * 0.6);
    over(c, vec3(0.026, 0.029, 0.026), inside(r - HUB));
    over(c, green, line(r - HUB + 4.0, 0.8) * 0.45);` },

    // a turbine: fine radial lines, silver tube, cold light trailing the hand
    mercedes: { label: 'Mercedes style', accent: [0.42, 0.78, 1], hex: '#6bc7ff', fs: `
    vec3 cold = vec3(0.30, 0.68, 1.0), warm = vec3(1.0, 0.30, 0.26), own = mix(cold, warm, hot);
    over(c, mix(vec3(0.030, 0.045, 0.072), vec3(0.006, 0.010, 0.018), smoothstep(HUB, 252.0, r)), inside(r - 252.0) * body);
    float fan = 0.5 + 0.5 * sin(an * 150.0 + r * 0.045), ring = smoothstep(HUB, HUB + 10.0, r) * (1.0 - smoothstep(236.0, 250.0, r));
    over(c, vec3(0.42, 0.55, 0.72), fan * fan * ring * (0.07 + 0.10 * lit));
    over(c, own, lit * ring * (0.06 + 0.60 * exp(ahead * 0.0085)) * smoothstep(HUB, 246.0, r));
    over(c, vec3(0.80, 0.84, 0.90) * (0.25 + metal(an)), line(r - 256.0, 4.0));
    over(c, vec3(0.95, 0.97, 1.0) * metal(an), line(r - 261.0, 0.9));
    over(c, own, lit * line(r - 249.5, 1.8));
    over(c, warm, hot * line(r - 249.5, 2.0));
    over(c, white, face * (0.80 + 0.20 * near));
    over(c, vec3(0.010, 0.016, 0.027), inside(r - HUB) * mix(1.0, 0.8, u_glass));
    over(c, vec3(0.70, 0.76, 0.84) * (0.2 + metal(an)), line(r - HUB, 1.2));
    over(c, own, exp(-abs(q.y) * 0.12) * smoothstep(HUB, 200.0, q.x) * (1.0 - smoothstep(244.0, 254.0, q.x)) * 0.55);
    over(c, white, hand(q, HUB, 250.0, 1.8, 3.0));` },

    // the yellow rev counter; the speed on carbon beside it
    ferrari: { label: 'Ferrari style', accent: [1, 0.8, 0.05], hex: '#ffcc0d', fs: `
    float yellow = step(u_side, 0.0);
    vec2 w = p / 9.0; float twill = mod(floor(w.x) + floor(w.y), 2.0), weave = twill < 0.5 ? fract(w.x) : fract(w.y);
    vec3 carbon = vec3(0.022) + 0.040 * (0.5 + 0.5 * sin(weave * 3.14159)) * (0.5 + 0.5 * twill), sun = mix(vec3(1.0, 0.83, 0.04), vec3(0.93, 0.66, 0.0), smoothstep(HUB, 252.0, r)) * (0.93 + 0.10 * metal(an));
    over(c, mix(carbon, sun, yellow), inside(r - 252.0) * mix(body + 0.06, 1.0, yellow));
    over(c, vec3(0.10, 0.10, 0.11) * (0.5 + 1.4 * metal(an)), line(r - 256.5, 5.0));
    over(c, vec3(0.75, 0.77, 0.8) * metal(an), line(r - 261.0, 0.9));
    over(c, vec3(0.85, 0.02, 0.03), hot * line(r - 238.0, 12.0));
    over(c, mix(white, mix(vec3(0.03), white, hot * step(226.0, r)), yellow), face);
    over(c, black, hand(qs, 120.0, 240.0, 5.5, 3.5) * 0.45);
    over(c, vec3(0.90, 0.03, 0.04), hand(q, 120.0, 242.0, 6.4, 2.4));
    over(c, vec3(1.0, 0.45, 0.40), hand(q, 120.0, 238.0, 0.8, 0.6) * mix(0.8, 0.35, yellow));
    over(c, black, (1.0 - smoothstep(0.0, 11.0, r - HUB)) * step(HUB, r) * 0.55);
    over(c, vec3(0.014, 0.014, 0.016), inside(r - HUB));
    over(c, mix(vec3(0.6, 0.62, 0.65) * (0.25 + metal(an)), vec3(1.0, 0.80, 0.05) * 0.8, 0.0), line(r - HUB + 2.0, 1.6));` },

    // knurled bezel, dark green face with a turned middle, cream print, a cream hand with an orange tip
    bentley: { label: 'Bentley style', accent: [0.93, 0.86, 0.70], hex: '#eddbb3', fs: `
    vec3 cream = vec3(0.95, 0.90, 0.78);
    float m = metal(an), k1 = sin(an * 96.0 + r * 0.42), k2 = sin(an * 96.0 - r * 0.42), knurl = clamp(0.35 + 0.65 * k1 * k2, 0.0, 1.0);
    over(c, mix(vec3(0.030, 0.150, 0.105), vec3(0.012, 0.070, 0.050), smoothstep(150.0, 246.0, r)), inside(r - 246.0) * mix(1.0, 0.92, u_glass));
    over(c, vec3(0.90, 0.90, 0.88) * (0.18 + 1.0 * m) * (0.30 + 0.85 * knurl), line(r - 254.5, 6.5));
    over(c, vec3(0.95, 0.95, 0.93) * (0.2 + m), max(line(r - 262.0, 1.2), line(r - 247.0, 1.2)));
    over(c, cream, in_scale * line(r - 222.0, 0.7) * 0.7);
    over(c, vec3(0.86, 0.26, 0.10), hot * line(r - 231.0, 7.5) * 0.9);
    over(c, cream, face * 0.96);
    float turned = 0.5 + 0.5 * sin(r * 1.5), fanned = pow(abs(cos(an * 2.0 - 0.5)), 6.0);
    over(c, black, (1.0 - smoothstep(0.0, 8.0, r - HUB)) * step(HUB, r) * 0.5);
    over(c, vec3(0.010, 0.052, 0.038) * (0.70 + 0.35 * turned + 0.7 * fanned), inside(r - HUB));
    over(c, vec3(0.90, 0.88, 0.82) * (0.2 + m), line(r - HUB, 1.6));
    over(c, black, hand(qs, HUB + 2.0, 240.0, 4.0, 2.4) * 0.5);
    over(c, mix(cream, vec3(1.0, 0.42, 0.10), smoothstep(212.0, 214.0, q.x)), hand(q, HUB + 2.0, 240.0, 4.6, 1.5));` },

    // a hexagon: slanted cells filling round it, green to yellow to red
    lamborghini: { label: 'Lamborghini style', accent: [0.72, 0.95, 0.10], hex: '#b8f21a', fs: `
    vec2 e = abs(p);
    float hx = max(e.y, dot(e, vec2(0.8660254, 0.5))), d = hx - 209.0; c = vec4(0.0); over(c, black, (1.0 - smoothstep(224.0, 240.0, hx)) * 0.7);
    float id = floor(t * 52.0 + d * 0.012), mid = (id + 0.5) / 52.0;
    float gap = step(0.16, fract(t * 52.0 + d * 0.012)), cells = in_scale * gap * line(d, 13.0), on = step(mid, v + 0.006), rd = u_red < 1.0 ? step(u_red, mid) : 0.0;
    vec3 lime = vec3(0.62, 0.93, 0.05), col = mix(mix(lime, vec3(1.0, 0.86, 0.05), smoothstep(0.30, 0.72, mid)), vec3(1.0, 0.12, 0.06), max(rd, smoothstep(0.72, 0.95, mid)));
    over(c, mix(vec3(0.034, 0.037, 0.042), vec3(0.008, 0.009, 0.010), smoothstep(100.0, 225.0, hx)), inside(hx - 226.0) * mix(1.0, 0.88, u_glass));
    over(c, vec3(0.30, 0.32, 0.35) * (0.35 + metal(an)), line(hx - 226.5, 2.4));
    over(c, lime, line(hx - 192.0, 0.8) * 0.45);
    over(c, mix(vec3(0.22, 0.24, 0.27), vec3(0.45, 0.08, 0.06), rd), cells * 0.55);
    over(c, col, on * in_scale * exp(-max(abs(d) - 13.0, 0.0) * 0.15) * step(13.0, abs(d)) * 0.30);
    over(c, col, cells * on * (0.72 + 0.28 * smoothstep(-13.0, 13.0, d)));
    over(c, white, cells * on * step(v - 0.016, mid) * 0.75);
    over(c, white, face * (0.80 + 0.20 * near));` },
};
Object.keys(LOOKS).forEach((k) => { LOOKS[k].lux = true; LOOKS[k].kind = 8; LOOKS[k].fs = HEAD + LOOKS[k].fs + TAIL; });
module.exports = { LOOKS, HEAD, TAIL };
