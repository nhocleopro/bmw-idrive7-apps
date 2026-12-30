'use strict';
/**
 * limitshare.js - the phone's speed limit for other apps on the head unit (Big Map draws it on the cluster): only one
 * app can hold the phone link's port, so this one passes the limit on in /dev/shm/hud-widgets/limit.json
 *   { v: 1, n, limit: km/h | null, guess: bool }
 * and (0.6.1) the prohibition or mandatory sign ahead in sign.json, a file of its own: Big Map up to 0.10 takes no longer limit.json
 *   { v: 1, n, sign: { type, group: 'ban' | 'must', label, dist m, img: { s, z } | null } | null }       img: roadsign.js
 * and (0.7.1) the phone's guidance in nav.json, for Big Map's right-hand side: the next manoeuvre without its junction
 *   { v: 1, n, nav: { type, dir, dist m, road, exit, text, left m, secs, eta 'HH:MM', kmh } | null }
 * Written whole (a temp file renamed over it) at every message of the phone, about once a second; n counts up, so a
 * reader knows the phone is still there without comparing clocks (the head unit's jumps). No position, nothing else of
 * the phone's. Taken away when the link is turned off. On tmpfs: no flash is worn, a restart clears it.
 */
const fs = require('fs');
const path = require('path');
const DIR = '/dev/shm/hud-widgets';

class LimitShare {
    constructor(log, dir) { this.log = log; this.dir = dir || process.env.HUDW_SHARE_DIR || DIR; this.file = path.join(this.dir, 'limit.json'); this.signFile = path.join(this.dir, 'sign.json'); this.navFile = path.join(this.dir, 'nav.json'); this.n = 0; this.warned = false; }
    /** sign: phone.js's roadSign, or null; nav: its nav, or null. */
    write(limit, guess, sign, nav) {
        const ok = typeof limit === 'number' && isFinite(limit) && limit >= 5 && limit <= 150, n = ++this.n;
        const a = this._put(this.file, { v: 1, n, limit: ok ? Math.round(limit) : null, guess: ok && !!guess }), b = this._put(this.signFile, { v: 1, n, sign: sign || null });
        const g = nav ? { type: nav.type, dir: nav.dir, dist: nav.dist, road: nav.road, exit: nav.exit, text: nav.text, left: nav.left, secs: nav.secs, eta: nav.eta, kmh: nav.kmh } : null;
        return this._put(this.navFile, { v: 1, n, nav: g }) && a && b;
    }
    _put(file, o) {
        const tmp = file + '.tmp';
        try {
            if (!fs.existsSync(this.dir)) fs.mkdirSync(this.dir);
            fs.chmodSync(this.dir, 0o755);
            fs.writeFileSync(tmp, JSON.stringify(o));
            fs.chmodSync(tmp, 0o644);
            fs.renameSync(tmp, file);
            return true;
        } catch (e) { if (!this.warned && this.log) this.log.warn('limit for other apps: ' + e.message); this.warned = true; return false; }
    }
    clear() { [this.file, this.signFile, this.navFile].forEach((f) => { try { fs.unlinkSync(f); } catch (e) { /* none */ } }); }
}
module.exports = { LimitShare, DIR };
