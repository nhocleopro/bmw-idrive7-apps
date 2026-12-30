'use strict';
/**
 * cruiselog.js - cruise control in the app's log, to read after a drive in Halo HUD (Car log > HUD Widgets, filter "cruise"):
 * a line when it goes on, 3 s later (the HUD has settled), every 30 s while it is on, when what the HUD shows changes, and
 * when it goes off. Each says the set speed, the speeds, the limit, and what the HUD shows.
 *
 *   const c = new CruiseLog(log, () => ({ on, raw: { set, symbol, bmw }, speed, limit, hud: 'HUD on: ...', hold }));
 *   c.tick(Date.now());     // twice a second
 */
const SETTLE_MS = 3000, EVERY_MS = 30000, OFF_MS = 1500;   // OFF_MS: BMW's record may drop out for a moment
const n = (x) => (typeof x === 'number' && isFinite(x) ? String(Math.round(x)) : '-');

class CruiseLog {
    /** ldmSymColor says cruise control is on or waiting: the X3 may take the set speed away while it still drives. */
    static symbolOn(s) { return typeof s === 'number' ? s >= 1 && s <= 5 : typeof s === 'string' && s !== '' && !/OFF$/.test(s); }
    constructor(log, get) { this.log = log; this.get = get; this.since = 0; this.next = 0; this.gone = 0; this.set = null; this.hud = ''; }
    line(what, s) {
        const r = s.raw || {};
        this.hud = s.hud;
        this.log.info('cruise ' + what + ': set ' + n(r.set === null || r.set === undefined ? this.set : r.set) + (r.set ? '' : ' (last)') + ', symbol ' + (r.symbol === undefined ? '-' : r.symbol)
            + ', speed ' + n(s.speed) + ', BMW shows ' + n(r.bmw) + ', limit ' + n(s.limit) + ' | ' + s.hud + (s.hold ? ' (setting: signs held back)' : ''));
    }
    tick(now) {
        const s = this.get();
        if (!s.on) {
            if (!this.since) return;
            if (!this.gone) { this.gone = now; return; }
            if (now - this.gone < OFF_MS) return;
            this.line('OFF after ' + Math.round((this.gone - this.since) / 1000) + ' s', s);
            this.since = 0; this.gone = 0; this.set = null;
            return;
        }
        this.gone = 0;
        const set = s.raw && s.raw.set, was = this.set;
        if (set) this.set = set;
        if (!this.since) { this.since = now; this.next = now + SETTLE_MS; this.line('ON', s); return; }
        if (set && was && set !== was) { this.line('set speed ' + was + ' -> ' + set, s); return; }
        if (now >= this.next) { this.next = now + EVERY_MS; this.line('on for ' + Math.round((now - this.since) / 1000) + ' s', s); return; }
        if (s.hud !== this.hud) this.line('HUD changed', s);
    }
}

module.exports = CruiseLog;
