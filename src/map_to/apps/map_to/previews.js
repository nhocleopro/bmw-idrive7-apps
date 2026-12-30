'use strict';
/**
 * previews.js - the pictures of the cluster styles on the app's page. Made by tools/previews.sh from the app's own layers
 * (tools/sim.js), previews/<style>.json: { w, h, p, z } = 256 colours (RGB) and the deflated rows, base64. Each is unpacked
 * on first use and given to the kit as a picture; the renderer gets it once.
 */
const path = require('path');
const zlib = require('zlib');
const rec = require('./kit/record');
const BASE = 0x424d0000;            // our picture ids ('BM' + n)
const cache = Object.create(null);
let store = null, next = 0;

/** { id, w, h } of a style's picture, or null without one. */
function get(name) {
    if (cache[name] !== undefined) return cache[name];
    let out = null;
    try {
        if (!store) store = require('./kit/pack').open(path.join(__dirname, 'styles'));
        const p = store.json(name + '.json');
        if (p && p.z) {
            const pal = Buffer.from(p.p, 'base64'), ix = zlib.inflateSync(Buffer.from(p.z, 'base64')), u = new Uint32Array(p.w * p.h).fill(0xff000000), lut = new Uint32Array(256);
            for (let i = 0; i < 256; i++) lut[i] = (0xff000000 | (pal[i * 3 + 2] << 16) | (pal[i * 3 + 1] << 8) | pal[i * 3]) >>> 0;
            for (let i = 0; i < ix.length; i++) u[i] = lut[ix[i]];
            const px = Buffer.from(u.buffer);
            const id = BASE + next++;
            rec.setImage(id, p.w, p.h, px);
            out = { id, w: p.w, h: p.h };
        }
    } catch (e) { out = null; }
    cache[name] = out;
    return out;
}
module.exports = { get };
