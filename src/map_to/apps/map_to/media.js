'use strict';
/**
 * media.js - what is playing, from whichever source the head unit turns out to offer.
 *
 *   const media = new Media(ctx);  media.onChange((item) => ...)   item = { title, artist, source }
 *
 * The real source is not known yet: CarPlay sends no metadata to the cluster, but the HMI knows the
 * track (it shows it on the centre screen), so it may well be on the SOME/IP bus. Until that is found
 * on a car, this module has three ways in, all read-only:
 *
 *   1. Candidate signals, from app.json config.media.candidates: [{ iface, instance, field, title, artist, album,
 *      lines, keyed }]. title / artist / album name the fields in the event (dotted paths allowed). Two
 *      other shapes, both in the X3's catalog (sigdoc, 2026-11-09):
 *        lines: [{ text, type }, ...]  the HMI's own media state (HmiMediaState.playerMetadata): text lines
 *               each tagged TITLE / ARTIST / ALBUM in a sibling field - the line whose type says TITLE is the
 *               title, and so on. What the centre screen shows, whatever plays (CarPlay, Bluetooth, USB, radio).
 *        keyed: { array, key, value }  a [{ key, value }] list (MediaPlayer.currentItemMetadata, MetadataArray):
 *               the entry whose key is TITLE / ARTIST / ALBUM (enum names, or the numbers 3 / 5 / 7).
 *      Any interface the unit lacks is left out by the installer ("_optional" in app.json "signals"); a
 *      candidate that never answers costs nothing. The first event of each candidate is logged once with
 *      its raw shape (media: first event ...), so the mapping can be checked on the car.
 *   2. A file, data/nowplaying.json: {"title": "...", "artist": "..."} - rewritten by anything on the unit
 *      (an SSH session, a script that reads the HMI), polled every second. For testing the display on the
 *      car before the signal is known.
 *   3. The demo: with the car's demo data on, a new "song" every 25 s.
 *
 * A change = a different title + artist from the last one (empty ones ignored). The first value after a
 * start is not a change (setting toastAtStart: also show the song playing when the app starts).
 */
const fs = require('fs');
const path = require('path');

const DEMO = [['Nơi Này Có Anh', 'Sơn Tùng M-TP'], ['Blinding Lights', 'The Weeknd'], ['Có Chắc Yêu Là Đây', 'Sơn Tùng M-TP'], ['Levitating', 'Dua Lipa'], ['Hẹn Một Mai', 'Bùi Anh Tuấn']];
const get = (o, p) => { if (!o || !p) return undefined; return String(p).split('.').reduce((a, k) => (a == null ? a : a[k]), o); };
// collapse whitespace; drop emoji and other symbols beyond the BMP (no glyph in any of the fonts, would show as '?')
const clean = (s) => (s == null ? '' : String(s).replace(/[\ud800-\udbff][\udc00-\udfff]/g, '').replace(/[\u2600-\u27bf\ufe0f]/g, '').replace(/\s+/g, ' ').trim());
// an item without a title (the HMI's player state lists artist + album only on the X3) waits this long for a
// titled one from another source (MediaPlayer sends the full metadata ~0.5 s later); after a titled source has
// spoken, untitled items are ignored for TITLED_MS (the HMI repeats its lines when it redraws)
const UNTITLED_WAIT_MS = 1500, TITLED_MS = 60000;

class Media {
    /** extra: { 'MediaPlayer/CarPlayMedia': { field: fn }, ... } more fields on a candidate's watch, keyed by the
     *  candidate's name (mediawatch.js): one proxy per interface, as before. */
    constructor(ctx, isDemo, extra) {
        this.ctx = ctx; this.log = ctx.log; this.settings = ctx.settings; this.isDemo = isDemo || (() => false);
        this.listeners = []; this.last = null; this.first = true; this.sourceSeen = {};
        const cfg = (ctx.spec.config && ctx.spec.config.media) || {};
        // 1. candidate signals
        (cfg.candidates || []).forEach((c) => {
            if (!c.iface || !c.field) return;
            const name = c.iface.split('.').pop() + (c.instance ? '/' + c.instance : '');
            let h = {};
            let logged = false;
            h[c.field] = (v) => {
                if (!logged) { logged = true; this.log.info('media: first event from ' + name + '.' + c.field + ': ' + JSON.stringify(v).slice(0, 600)); }
                this._got(Media.extract(v, c), name);
            };
            if (extra && extra[name]) h = require('./mediawatch').merge(h, extra[name]);
            ctx.signals.watch(c.iface, c.instance || '1', h, this.log).then((s) => this.log.info('media ' + name + ' ' + (s.error ? 'error: ' + s.error : 'subscribed')));
        });
        // 2. the file
        this.file = path.join(ctx.dataDir || '.', 'nowplaying.json');
        this.fileM = 0;
        const poll = setInterval(() => this._pollFile(), 1000);
        if (poll.unref) poll.unref();
        // 3. the demo
        this.demoAt = Date.now(); this.demoI = 0;
        const demo = setInterval(() => {
            if (!this.isDemo()) return;
            if (Date.now() - this.demoAt < 25000) return;
            this.demoAt = Date.now(); this.demoI = (this.demoI + 1) % DEMO.length;
            this._got({ title: DEMO[this.demoI][0], artist: DEMO[this.demoI][1] }, 'demo');
        }, 1000);
        if (demo.unref) demo.unref();
    }

    _pollFile() {
        try {
            const st = fs.statSync(this.file);
            if (st.mtimeMs === this.fileM) return;
            this.fileM = st.mtimeMs;
            const j = JSON.parse(fs.readFileSync(this.file, 'utf8'));
            this._got({ title: j.title, artist: j.artist, album: j.album }, 'file');
        } catch (e) { /* no file, or half-written: next second */ }
    }

    _got(raw, source) {
        const item = { title: clean(raw.title), artist: clean(raw.artist), album: clean(raw.album), source: source };
        if (!item.title && !item.artist) return;
        if (!this.sourceSeen[source]) { this.sourceSeen[source] = true; this.log.info('media: first track from ' + source + ': ' + JSON.stringify(item)); }
        const now = Date.now();
        if (item.title) {
            // a titled item wins: it replaces an untitled one still waiting, and silences untitled ones for a while
            this.titledAt = now;
            if (this.pending) { clearTimeout(this.pending); this.pending = null; }
            this._emit(item);
        } else {
            if (this.titledAt && now - this.titledAt < TITLED_MS && source !== 'file' && source !== 'demo') return;
            if (this.pending) clearTimeout(this.pending);
            this.pending = setTimeout(() => { this.pending = null; this._emit(item); }, UNTITLED_WAIT_MS);
            if (this.pending.unref) this.pending.unref();
        }
    }
    _emit(item) {
        const key = item.title + '\n' + item.artist;
        if (this.last === key) return;
        const wasFirst = this.first; this.first = false; this.last = key;
        if (wasFirst && item.source !== 'file' && item.source !== 'demo' && this.settings.get('toastAtStart') !== true) return;
        this.listeners.forEach((fn) => { try { fn(item); } catch (e) { this.log.warn('media listener: ' + e); } });
    }

    onChange(fn) { this.listeners.push(fn); }
    /** The last track seen, for the page. */
    current() { return this.last ? { title: this.last.split('\n')[0], artist: this.last.split('\n')[1] } : null; }
}

/* The three candidate shapes -> { title, artist, album }. Enum values arrive by name from the kit (TITLE), but
 * a bare number (3) or a {name}/{value} wrapper is read too; a union value may come wrapped the same way. */
const ROLE = { TITLE: 'title', 3: 'title', ARTIST: 'artist', 1: 'artist', 5: 'artist', ALBUM: 'album', 2: 'album', 7: 'album' };
const roleOf = (t, map) => {
    if (t && typeof t === 'object') t = t.name !== undefined ? t.name : t.value;
    if (t === undefined || t === null) return null;
    const m = map || ROLE;
    return m[t] !== undefined ? m[t] : m[String(t).toUpperCase()] !== undefined ? m[String(t).toUpperCase()] : null;
};
const unwrap = (x) => {
    // a union / wrapped scalar: take the first string inside, else a number
    for (let i = 0; i < 3 && x && typeof x === 'object' && !Array.isArray(x); i++) {
        const ks = Object.keys(x);
        const str = ks.find((k) => typeof x[k] === 'string');
        if (str) return x[str];
        if (ks.length) x = x[ks[0]]; else break;
    }
    return x;
};
Media.extract = (v, c) => {
    const out = { title: get(v, c.title), artist: get(v, c.artist), album: get(v, c.album) };
    if (c.lines) {
        // HmiMediaState: { firstLineText, firstLineType, secondLineText, secondLineType, ... }
        // lines: [{ text: 'firstLineText', type: 'firstLineType' }, ...]; the ARTIST line is ARTIST = 1 there, ALBUM = 2, TITLE = 3
        const LINE = { TITLE: 'title', 3: 'title', ARTIST: 'artist', 1: 'artist', ALBUM: 'album', 2: 'album' };
        let typed = false;
        c.lines.forEach((l) => { const ty = get(v, l.type); if (roleOf(ty, LINE) !== null || (ty !== undefined && ty !== null && ty !== 'UNDEFINED' && ty !== 0)) typed = true; const r = roleOf(ty, LINE); const t = get(v, l.text); if (r && t && !out[r]) out[r] = t; });
        // a player that tags nothing at all: first line title, second artist (what the screen shows in that order). Lines
        // that are tagged (ARTIST / ALBUM only, an empty title) are left as they are: an album alone is no track
        if (!typed && !out.title && !out.artist && c.lines.length) { out.title = get(v, c.lines[0].text); if (c.lines[1]) out.artist = get(v, c.lines[1].text); }
    }
    if (c.keyed) {
        // MediaPlayer.currentItemMetadata: [{ key: 'TITLE', value: <union> }, ...] (MetadataArray: TITLE = 3, ARTIST = 5, ALBUM = 7)
        const META = { TITLE: 'title', 3: 'title', ARTIST: 'artist', 5: 'artist', ALBUM_ARTIST: 'artist', 9: 'artist', ALBUM: 'album', 7: 'album' };
        const arr = c.keyed.array ? get(v, c.keyed.array) : v;
        if (Array.isArray(arr)) arr.forEach((e) => { const r = roleOf(get(e, c.keyed.key || 'key'), META); if (r && !out[r]) { const x = unwrap(get(e, c.keyed.value || 'value')); if (typeof x === 'string') out[r] = x; } });
    }
    return out;
};
Media.DEMO = DEMO;
module.exports = Media;
