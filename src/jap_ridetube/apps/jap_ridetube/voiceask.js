'use strict';
/**
 * voiceask.js - a search or a play asked by voice. The BMW assistant (bmw-voice 1.6.0, a root service) hears "tìm ... trên
 * YouTube" and leaves the request in a file only root writes; this app reads it and answers in its own shared folder, so
 * the assistant can tell the driver whether BimTube took it. Nothing else is taken from that file: a search text or a
 * play of the search's first video, carried out as a tap would be (the parked rule and the screen stay the app's).
 *
 *   /run/bmw-voice/youtube.json        {"id":"..","action":"search"|"play","query":"..","at":<ms>}
 *   /dev/shm/jap_ridetube/voice.json   {"id":"..","at":<ms>}     the last request taken
 *
 * A request is taken once, and only while it is young (MAX_AGE_MS): one made with the app closed is run when the app
 * opens soon after, not days later.
 */
const fs = require('fs'), path = require('path');
const FILE = '/run/bmw-voice/youtube.json', ACK = '/dev/shm/jap_ridetube/voice.json';
const MAX_AGE_MS = 120000, Q_MAX = 100, SIZE_MAX = 2048;

class VoiceAsk {
    /** o: { file, ack, log } (defaults: the car's paths) */
    constructor(o) {
        o = o || {};
        this.file = o.file || process.env.MGU_YT_VOICE_FILE || FILE;
        this.ack = o.ack || process.env.MGU_YT_VOICE_ACK || ACK;
        this.log = o.log || { info() {}, warn() {} };
        this.mtime = 0;
        this.last = null;
        try { this.last = String(JSON.parse(fs.readFileSync(this.ack, 'utf8')).id); } catch (e) { /* none taken yet */ }
    }
    /** twice a second: the request to carry out now ({ action, query }), or null */
    poll(now) {
        let st;
        try { st = fs.statSync(this.file); } catch (e) { return null; }
        const m = st.mtime.getTime();
        if (m === this.mtime || !st.isFile() || st.size > SIZE_MAX) return null;
        this.mtime = m;
        let a;
        try { a = JSON.parse(fs.readFileSync(this.file, 'utf8')); } catch (e) { return null; }
        if (!a || typeof a.id !== 'string' || !/^[\w-]{1,40}$/.test(a.id) || a.id === this.last) return null;
        const q = typeof a.query === 'string' ? a.query.replace(/\s+/g, ' ').trim() : '';
        if ((a.action !== 'search' && a.action !== 'play') || q.length < 2 || q.length > Q_MAX) return null;
        if (!(Math.abs(now - a.at) < MAX_AGE_MS)) return null;
        this.last = a.id;
        try {
            const dir = path.dirname(this.ack);
            if (!fs.existsSync(dir)) fs.mkdirSync(dir);
            fs.writeFileSync(this.ack + '.tmp', JSON.stringify({ id: a.id, at: now }), { mode: 0o644 });
            fs.renameSync(this.ack + '.tmp', this.ack);
        } catch (e) { this.log.warn('voice: no answer written: ' + e.message); }
        return { action: a.action, query: q };
    }
}
module.exports = { VoiceAsk, FILE, ACK, MAX_AGE_MS };
