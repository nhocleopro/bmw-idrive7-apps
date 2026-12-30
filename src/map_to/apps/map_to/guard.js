'use strict';
/**
 * guard.js - the app starts with the car, so a map that brings the cluster or the head unit down would do it at every
 * start. Each run that puts the map on the cluster is noted in the data folder and struck out once cluster-render
 * has stayed up with it for a minute, or the head unit stopped the app in good order. Three runs in a row that did neither: the map is
 * switched off, and stays off until the driver switches it on.
 */
const fs = require('fs');
const path = require('path');
const LIMIT = 3, GOOD_MS = 60000;

class Guard {
    constructor(dataDir, log) {
        this.file = dataDir ? path.join(dataDir, 'map_guard.json') : ''; this.log = log;
        this.tries = 0; this.armed = false; this.good = false; this.since = 0; this.best = 0;
        try { const n = JSON.parse(fs.readFileSync(this.file, 'utf8')).tries; if (n > 0 && n < 100) this.tries = Math.floor(n); } catch (e) { /* none yet */ }
    }
    _save() { if (!this.file) return; try { fs.writeFileSync(this.file + '.tmp', JSON.stringify({ tries: this.tries })); fs.renameSync(this.file + '.tmp', this.file); } catch (e) { /* not writable */ } }
    tripped() { return !this.armed && this.tries >= LIMIT; }
    /**
     * stage: 0 nothing of ours on the cluster, 1 our layers (no phone yet), 2 the phone's map too. Each stage reached for
     * the first time in a run is on trial until cluster-render has stayed up for a minute with us.
     */
    tick(stage, now) {
        if (stage > this.best) {
            this.best = stage; this.since = now;
            if (!this.armed || this.good) { this.armed = true; this.good = false; this.tries++; this._save(); }
        }
        if (!this.armed || this.good) return;
        if (!stage) { this.since = 0; return; }
        if (!this.since) this.since = now;
        if (now - this.since >= GOOD_MS) { this.good = true; this.tries = 0; this._save(); if (this.log) this.log.info('guard: a minute on the cluster without trouble'); }
    }
    /** The app is stopped in good order, or the driver switched the map off or on: this run is no failure. */
    clear() { this.tries = 0; this.armed = false; this.since = 0; this.best = 0; this.good = false; this._save(); }
    stopped() { if (this.armed && !this.good) { this.tries = Math.max(0, this.tries - 1); this.good = true; this._save(); } }
    /** cluster-render took the map away because the cluster kept restarting with it: this run failed, whatever comes. */
    bad() { this.good = true; if (this.armed && !this.tries) { this.tries = 1; this._save(); } }
}
module.exports = { Guard, LIMIT, GOOD_MS };
