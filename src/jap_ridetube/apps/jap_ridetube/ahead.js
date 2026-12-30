'use strict';
/**
 * ahead.js - which video's streams the service looks up before it is asked to play (its `prefetch`: ~2.5 s a play then
 * skips): the next one in the list, and the first few on a page that stands still, so a finger's tap finds them ready
 * too (the controller resting on a tile has its own, in main.js). Kept few and apart: each one is a request to YouTube,
 * which blocks a connection that asks too much, and work for the car's processor.
 */
const GAP_MS = 4000;         // between two lookups (the service runs one at a time, and warms up for a play after it)
const FRESH_MS = 1200000;    // a lookup is not asked again for this long (the service keeps it 25 minutes)
const STILL_MS = 1500;       // a page unchanged this long is being looked at
const PER_PAGE = 3;          // videos of one page
const MAX = 10, MAX_MS = 600000; // pages' lookups: at most MAX in MAX_MS
const SETTLED_MS = 15000;    // the next video's once this much of the one playing has played (its own start comes first)
const END_MS = 90000;        // ... and again near the end, when that one is old

class Ahead {
    /** ask(id): sends the lookup, false when it could not */
    constructor(ask) { this.ask = ask; this.asked = {}; this.last = -Infinity; this.nextFor = null; this.page = null; this.since = 0; this.count = 0; this.times = []; }
    fresh(id, now) { return this.asked[id] !== undefined && now - this.asked[id] < FRESH_MS; }
    /** asked now (also the controller's rest on a tile, whatever the gap); true when sent */
    look(id, now) {
        if (this.ask(id) === false) return false;
        Object.keys(this.asked).forEach((k) => { if (!this.fresh(k, now)) delete this.asked[k]; });
        this.asked[id] = this.last = now;
        return true;
    }
    /**
     * Twice a second. s: { state, id, elapsed, total: the video playing; next: the id after it, or null;
     * page: ids of the videos in view on a page that shows, else null }. Returns the id asked, or null.
     */
    tick(now, s) {
        const key = s.page ? s.page.join() : null;
        if (key !== this.page) { this.page = key; this.since = now; this.count = 0; }
        if (s.state === 'preparing' || now - this.last < GAP_MS) return null;   // (a play on its way has the car to itself)
        if (s.state === 'playing' && s.next && s.next !== s.id && s.elapsed >= SETTLED_MS && !this.fresh(s.next, now)) {
            const pair = s.id + '>' + s.next;
            if ((this.nextFor !== pair || nearEnd(s)) && this.look(s.next, now)) { this.nextFor = pair; return s.next; }
        }
        if (!s.page || now - this.since < STILL_MS || this.count >= PER_PAGE) return null;
        this.times = this.times.filter((t) => now - t < MAX_MS);
        if (this.times.length >= MAX) return null;
        const id = s.page.slice(0, PER_PAGE).find((x) => x !== s.id && !this.fresh(x, now));
        if (!id || !this.look(id, now)) return null;
        this.count++;
        this.times.push(now);
        return id;
    }
}
const nearEnd = (s) => s.total > 0 && s.total - s.elapsed < END_MS;

module.exports = { Ahead, nearEnd };
