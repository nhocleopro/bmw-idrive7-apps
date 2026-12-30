'use strict';
/**
 * limit.js - the speed limit the phone sends (Halo HUD or CarPilot), as on the head-up display. The phone talks to HUD
 * Widgets, which passes the limit on in a small file (its limitshare.js); LimitFeed reads it. LimitSign draws it on the
 * cluster where BMW's own sign is (design.js SIGN); with no limit from the phone there is none.
 */
const fs = require('fs');
const Design = require('./design');
const { clip } = require('./geometry');
const { Text } = require('./cluster_render_text');
const FILE = '/dev/shm/hud-widgets/limit.json', STALE_MS = 6000, OVER = 3, OVER_HOLD_MS = 3000, BLINK_MS = 500;

class LimitFeed {
    constructor(file) { this.file = file || process.env.MAPTO_LIMIT_FILE || FILE; this.n = null; this.at = -Infinity; this.seen = false; this.v = null; }
    /** Reads the file; now: a clock that never jumps (ms). */
    poll(now) {
        let m = null;
        try { const s = fs.readFileSync(this.file, 'utf8'); if (s.length < 500) m = JSON.parse(s); } catch (e) { /* HUD Widgets not there, or its link off */ }
        if (!m || typeof m !== 'object' || typeof m.n !== 'number') { this.v = null; this.at = -Infinity; this.seen = false; this.n = null; return; }
        this.seen = true;
        // the first read may be an old file: only a count that moves says the phone is there
        if (this.n !== null && m.n !== this.n) { this.at = now; this.v = typeof m.limit === 'number' && m.limit >= 5 && m.limit <= 150 ? { limit: Math.round(m.limit), guess: !!m.guess } : null; }
        this.n = m.n;
    }
    live(now) { return now - this.at <= STALE_MS; }
    /** { limit, guess } or null. */
    get(now) { return this.live(now) ? this.v : null; }
    status(now) {
        if (!this.seen) return { text: 'None (HUD Widgets: phone link off?)', tone: 'dim' };
        if (!this.live(now)) return { text: 'None (waiting for the phone)', tone: 'dim' };
        return this.v ? { text: this.v.limit + ' km/h from the phone' + (this.v.guess ? ' (inferred)' : ''), tone: 'ok' } : { text: 'None known on this road', tone: 'dim' };
    }
}

/** Too fast: more than 3 km/h over, held 3 s, blinking, as the HUD's sign does; never on an inferred limit. */
class Warner {
    constructor() { this.at = -Infinity; this.limit = null; }
    /** 0 fine, 1 too fast, 2 too fast (the other half of the blink) */
    state(v, kmh, now) {
        if (!v || v.guess) { this.at = -Infinity; return 0; }
        if (v.limit !== this.limit) { this.limit = v.limit; this.at = -Infinity; }
        if (typeof kmh === 'number' && kmh > v.limit + OVER) this.at = now;
        return now - this.at < OVER_HOLD_MS ? 1 + Math.floor(now / BLINK_MS) % 2 : 0;
    }
}

const SIZE = 150, R = 41;      // its dark rim (R + 7) ends at the bottom strip, geometry.js STRIP_Y
const SIGN_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform float u_over;
void over(inout vec4 c, vec3 rgb, float a) { a = clamp(a, 0.0, 1.0); c = vec4(rgb * a + c.rgb * (1.0 - a), a + c.a * (1.0 - a)); }
float disc(float r, float at) { return 1.0 - smoothstep(at - 0.8, at + 0.8, r); }
void main() {
    float r = length((v_uv - 0.5) * ${SIZE}.0);
    vec4 c = vec4(0.0);
    over(c, vec3(1.0, 0.10, 0.08), u_over * exp(-max(r - ${R}.0, 0.0) * 0.11) * (1.0 - smoothstep(62.0, 74.0, r)));
    over(c, vec3(0.01), disc(r, 48.0) * (1.0 - 0.7 * u_over));
    over(c, vec3(0.01), disc(r, 44.0));
    over(c, mix(vec3(0.84, 0.05, 0.08), vec3(1.0, 0.16, 0.12), u_over), disc(r, ${R}.0));
    over(c, vec3(0.97), disc(r, ${R}.0 * 0.79));
    gl_FragColor = c;
}`;

class LimitSign {
    /** font: { fill, ref }: readouts.js fonts('big').fill and its asset, shared with the road sign (one app gets 8 fonts). */
    constructor(cr, font) {
        const [x, y] = Design.SIGN;
        this.cr = cr; this.x = x; this.y = y; this.key = ''; this.on = false; this.text = null;
        this.fill = font.fill;
        this.ref = cr.effect(clip({ target: 'panel', klass: 'content', z: 16, x: x - SIZE / 2, y: y - SIZE / 2, w: SIZE, h: SIZE, blend: 'premultiplied', fs: SIGN_FS, visible: false }));
        this.font = font.ref;
        this.over = -1;
    }
    /** v: { limit } or null; state: Warner's. */
    show(v, state) {
        const on = !!v, key = v ? String(v.limit) : '';
        if (key && key !== this.key) {
            const h = key.length > 2 ? 53 : 68;
            if (this.text && this.h !== h) { this.text.drop(); this.text = null; }
            // the letters stand a little above the middle of their line (caps from 0.2 to 0.76 of it)
            if (!this.text) { this.h = h; this.text = new Text(this.cr, this.fill, this.font, { target: 'panel', klass: 'content', z: 17, x: this.x - 50, y: Math.round(this.y - h * 0.5), w: 100, h, align: 'center', maxGlyphs: 4, color: [0.02, 0.02, 0.03, 1] }); }
            this.text.set(key);
        }
        if (key) this.key = key;
        const o = state === 1 ? 1 : state === 2 ? 0.25 : 0;
        if (o !== this.over) { this.over = o; this.cr.uniform(this.ref, 'u_over', [o]); }
        if (on !== this.on || (this.text && this.shownText !== this.text)) { this.on = on; this.shownText = this.text; this.cr.set(this.ref, { visible: on }); if (this.text) this.cr.set(this.text.ref, { visible: on }); }
    }
    drop() { if (this.text) this.text.drop(); this.cr.drop(this.ref); this.text = null; }
}
module.exports = { LimitFeed, LimitSign, Warner, SIGN_FS, FILE, STALE_MS };
