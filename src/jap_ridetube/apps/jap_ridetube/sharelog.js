'use strict';
/**
 * sharelog.js - this app's log once more where another app may read it: /dev/shm/jap_ridetube/bimtube.log, which HUD Widgets
 * hands to the phone (GET /log?file=bimtube, Halo HUD's Car log). An app's own data folder is closed to the others. On tmpfs:
 * no flash is worn; a restart of the head unit clears it. Two files of up to MAX bytes. A log that can't be written is no
 * reason to stop: it is said once, in the app's own log.
 *
 * Timer: how long each step of opening a video took, one line a play:
 *   open <id>: 6.4 s to the picture | service 0.3 | lookup 2.6 | sound fetched 0.8 | picture fetched 1.5 | player 0.9 | picture 0.3 | looked up 14 s before
 * from what the service tells (its state and pct: 0 until the streams are found, 70 once there is sound enough to start,
 * then the picture's share) and the picture reaching the screen. A service that tells its own steps (0.5.1501) adds:
 *   | inside: stop 0.1, history 0.0, link made ahead 0.2, index 0.5, sound 0.9, ready 1.4
 * stop and history (YouTube's position) before the fetch; the rest counted from the fetch's start, not one after another.
 */
const fs = require('fs'), path = require('path');
const DIR = '/dev/shm/jap_ridetube', MAX = 192 * 1024;

/** log: { info, warn, error(msg, err) }. The same, each line also in the shared file. */
function tee(log, dir) {
    const at = dir || process.env.MGU_YT_LOG_DIR || DIR, file = path.join(at, 'bimtube.log');
    let size = -1, off = false;
    function write(level, msg) {
        if (off) return;
        try {
            if (size < 0) {
                if (!fs.existsSync(at)) fs.mkdirSync(at);
                fs.chmodSync(at, 0o755);
                size = fs.existsSync(file) ? fs.statSync(file).size : 0;
            }
            if (size > MAX) { fs.renameSync(file, file + '.1'); size = 0; }
            const line = new Date().toISOString() + ' ' + level + ' ' + msg + '\n', fresh = size === 0;
            fs.appendFileSync(file, line);
            if (fresh) fs.chmodSync(file, 0o644);
            size += Buffer.byteLength(line);
        } catch (e) { off = true; log.warn('log for the phone: ' + e.message); }
    }
    const out = Object.create(log);
    ['info', 'warn', 'error'].forEach((k) => {
        out[k] = function (m, e) { log[k].apply(log, arguments); write(k.toUpperCase(), String(m) + (e ? ' ' + (e.stack || e.message || e) : '')); };
    });
    return out;
}

const STEPS = [['asked', 'service'], ['found', 'lookup'], ['sound', 'sound fetched'], ['fetched', 'picture fetched'], ['playing', 'player'], ['picture', 'picture']];
const sec = (ms) => (ms / 1000).toFixed(1);

/** the service's `steps` event as words */
function inside(m) {
    const out = [], add = (name, v) => { if (typeof v === 'number' && isFinite(v)) out.push(name + ' ' + sec(v)); };
    add('stop', m.stop);
    add('history', m.history);
    if (m.wait >= 50) add('waited for the lookup', m.wait);
    add(m.reused ? 'link made ahead' : 'link looked up', m.lookup);
    add('index', m.index);
    add('sound', m.sound);
    add('ready', m.ready);
    if (m.warm === false) out.push('cold fetcher');
    return out.join(', ');
}

class Timer {
    /** say(line) */
    constructor(say) { this.say = say; this.p = null; }
    /** a play asked: ahead: ms since its streams were looked up ahead, or null */
    start(id, now, ahead) {
        this.end(now, 'replaced');
        this.p = { id, t0: now, ahead: ahead === undefined ? null : ahead, at: {}, retries: 0 };
    }
    /** a service event */
    msg(m, now) {
        const p = this.p;
        if (!p || (m.id !== undefined && m.id !== p.id)) return;
        if (m.ev === 'retry') { p.retries++; return; }
        if (m.ev === 'steps') { p.inside = inside(m); return; }
        if (m.ev !== 'state') return;
        if (m.state === 'preparing') {
            this._mark('asked', now);
            if (m.pct > 0) this._mark('found', now);
            if (m.pct >= 70) this._mark('sound', now);
            p.last = now;                                    // the last share told: what is left of the way is the player's
        } else if (m.state === 'playing') {
            if (p.at.asked !== undefined) this._mark('fetched', p.last); else p.stored = true;   // (no preparing: the video is on the car)
            this._mark('playing', now);
        } else if (m.state === 'error') this.end(now, 'failed');
        else if (m.state === 'idle' && p.at.asked !== undefined) this.end(now, 'stopped');   // (idle before: the last video's stop)
    }
    /** the picture is on the screen, or (hidden) the player shows none: the sound is all there is to wait for */
    picture(now) { if (this.p && this.p.at.playing !== undefined) { this._mark('picture', now); this.end(now); } }
    soundOnly(now) { if (this.p && this.p.at.playing !== undefined) this.end(now, null, 'the sound (no picture shown)'); }
    _mark(k, now) { if (this.p.at[k] === undefined) this.p.at[k] = now; }
    end(now, why, what) {
        const p = this.p;
        if (!p) return;
        this.p = null;
        const parts = [];
        let t = p.t0;
        STEPS.forEach((s) => { const a = p.at[s[0]]; if (a === undefined) return; parts.push(s[1] + ' ' + sec(a - t)); t = a; });
        this.say('open ' + p.id + ': ' + (why ? why + ' after ' + sec(now - p.t0) + ' s' : sec(t - p.t0) + ' s to ' + (what || 'the picture')) +
            (parts.length ? ' | ' + parts.join(' | ') : '') + (p.stored ? ' | already on the car' : '') +
            (p.ahead === null ? ' | not looked up before' : ' | looked up ' + Math.round(p.ahead / 1000) + ' s before') +
            (p.retries ? ' | ' + p.retries + ' retries' : '') + (p.inside ? ' | inside: ' + p.inside : ''));
    }
}
module.exports = { tee, Timer, DIR, MAX };
