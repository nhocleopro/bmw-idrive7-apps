'use strict';
/**
 * roadsign.js - the next prohibition or mandatory sign ahead, right of the speed limit sign on the cluster. The phone (Halo
 * HUD 0.3.0) picks the sign and draws its picture, HUD Widgets (0.6.1) passes it on in a small file (its limitshare.js):
 *   { v: 1, n, sign: { type, group, label, dist m, img: { s, z } } | null }
 * img.z: base64 of a raw deflate: the number of colours k (1..64), k x RGBA (straight alpha), then s x s colour indexes.
 * A sign whose picture doesn't read is not shown: there is nothing here to draw in its place.
 */
const fs = require('fs');
const zlib = require('zlib');
const Design = require('./design');
const { clip } = require('./geometry');
const { Text } = require('./cluster_render_text');
const FILE = '/dev/shm/hud-widgets/sign.json', STALE_MS = 6000, MAX_SIDE = 128, MAX_Z = 3600;
const num = (x) => typeof x === 'number' && isFinite(x);

/** The picture as { s, px: RGBA, premultiplied }, or null. */
function unpack(img) {
    if (!img || typeof img.z !== 'string' || !num(img.s) || img.s < 16 || img.s > MAX_SIDE || img.s % 1 || img.z.length > MAX_Z) return null;
    try {
        const count = img.s * img.s, raw = zlib.inflateRawSync(Buffer.from(img.z, 'base64'), { maxOutputLength: 1 + 256 + MAX_SIDE * MAX_SIDE }), k = raw[0], at = 1 + k * 4;
        if (k < 1 || k > 64 || raw.length !== at + count) return null;
        const px = Buffer.alloc(count * 4);
        for (let i = 0; i < count; i++) {
            const c = raw[at + i], a = raw[4 + c * 4];
            if (c >= k) return null;
            for (let j = 0; j < 3; j++) px[i * 4 + j] = Math.round(raw[1 + c * 4 + j] * a / 255);
            px[i * 4 + 3] = a;
        }
        return { s: img.s, px };
    } catch (e) { return null; }
}

class RoadSignFeed {
    constructor(file) { this.file = file || process.env.MAPTO_SIGN_FILE || FILE; this.n = null; this.at = -Infinity; this.v = null; this.z = ''; this.pic = null; }
    /** Reads the file; now: a clock that never jumps (ms). */
    poll(now) {
        let m = null;
        try { const s = fs.readFileSync(this.file, 'utf8'); if (s.length < 6000) m = JSON.parse(s); } catch (e) { /* HUD Widgets not there or older, or its link off */ }
        if (!m || typeof m !== 'object' || !num(m.n)) { this.n = null; this.v = null; this.at = -Infinity; return; }
        // as limit.js: the first read may be an old file
        if (this.n !== null && m.n !== this.n) { this.at = now; this.v = this._sign(m.sign); }
        this.n = m.n;
    }
    _sign(s) {
        if (!s || typeof s !== 'object' || !num(s.dist) || s.dist < 0 || !s.img) return null;
        const z = s.img.s + ':' + s.img.z;
        if (z !== this.z) { this.z = z; this.pic = unpack(s.img); }       // the phone repeats it every second
        return this.pic ? { label: String(s.label || '').slice(0, 40), dist: s.dist, id: z, pic: this.pic } : null;
    }
    /** { label, dist, id, pic } within `from` metres, or null. */
    get(now, from) { return now - this.at <= STALE_MS && this.v && this.v.dist <= from ? this.v : null; }
}

/** 10 m steps, as on the head-up display. */
const distText = (m) => Math.max(0, Math.round(m / 10) * 10) + ' m';

const SIDE = 100, D = 84, TEXT_H = 38;        // the layer, the sign in it, the distance's line
const ROAD_FS = `#version 100
precision highp float;
varying vec2 v_uv;
uniform sampler2D u_pic;
vec4 at(vec2 p) {
    vec2 q = (p - ${((SIDE - D) / 2).toFixed(1)}) / ${D}.0;
    vec2 in_ = step(vec2(0.0), q) * step(q, vec2(1.0));
    return texture2D(u_pic, q) * in_.x * in_.y;
}
void main() {
    vec2 p = v_uv * ${SIDE}.0;
    vec4 c = at(p);
    // a dark rim in the sign's own shape, as the speed limit sign has: the map runs under it
    float rim = 0.0;
    for (int i = 0; i < 12; i++) { float a = float(i) * 0.5235988; rim = max(rim, max(at(p + 5.0 * vec2(cos(a), sin(a))).a, at(p + 2.5 * vec2(cos(a), sin(a))).a)); }
    gl_FragColor = c + vec4(0.01, 0.01, 0.01, 1.0) * rim * (1.0 - c.a);
}`;

class RoadSignLayer {
    /** font: { fill, ref }: the signs' digits (readouts.js fonts('big')), already on the cluster. */
    constructor(cr, font) {
        const [x, y] = Design.ROAD_SIGN;
        this.cr = cr; this.font = font; this.x = x; this.y = y; this.id = ''; this.pic = 0; this.old = 0; this.ref = 0; this.said = ''; this.on = false;
        this.text = new Text(cr, font.fill, font.ref, { target: 'panel', klass: 'content', z: 17, x: x + 48, y: Math.round(y - TEXT_H / 2), w: 110, h: TEXT_H, align: 'left', maxGlyphs: 8, color: [1, 1, 1, 1], visible: false });
    }
    /** v: RoadSignFeed's, or null. */
    show(v) {
        if (v && v.id !== this.id) {
            this._dropPic();
            this.id = v.id;
            this.pic = this.cr.asset({ target: 'panel', format: 'rgba8', w: v.pic.s, h: v.pic.s, sampling: 'bilinear' });
            this.cr.pixels(this.pic, null, v.pic.px);
            this.ref = this.cr.effect(clip({ target: 'panel', klass: 'content', z: 16, x: this.x - SIDE / 2, y: this.y - SIDE / 2, w: SIDE, h: SIDE, blend: 'premultiplied', fs: ROAD_FS, visible: true }));
            this.cr.bind(this.ref, 'u_pic', this.pic);
        } else if (!v && this.id) this._dropPic();
        const t = v ? distText(v.dist) : '';
        if (t && t !== this.said) { this.said = t; this.text.set(t); }
        if (!!v !== this.on) { this.on = !!v; this.cr.set(this.text.ref, { visible: this.on }); }
    }
    _dropPic() { if (this.ref) this.cr.drop(this.ref); if (this.pic) this.cr.drop(this.pic); this.ref = this.pic = 0; this.id = ''; }
    drop() { this._dropPic(); this.text.drop(); }
}
module.exports = { RoadSignFeed, RoadSignLayer, unpack, distText, TEXT_H, ROAD_FS, FILE, STALE_MS };
