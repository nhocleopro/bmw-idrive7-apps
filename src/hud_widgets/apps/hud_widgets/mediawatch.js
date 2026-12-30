'use strict';
/**
 * mediawatch.js - a log of the CarPlay media link, to catch the moment it breaks.
 *
 * What it chases (X3 G01, 2026-11-12): now and then the iPhone keeps playing through the car but stops telling it
 * what plays - MediaPlayer/CarPlayMedia.currentItemMetadata goes [] and the centre screen shows "Nghệ sĩ không xác
 * định / Album ko x/đ" - and the steering-wheel next / previous buttons do nothing until CarPlay reconnects. Why it
 * breaks is not known yet. This module writes, read-only, everything the bus says about that link to its own file,
 * data/media.log (phone.js GET /log?file=media, HUD Link "Media health"), and marks the breaks:
 *
 *   <time> HEALTH LOST   CarPlay sends no track although CarPlay is in use, for LOST_MS; with a snapshot
 *   <time> HEALTH OK     a titled track again, with how long it was lost and a snapshot
 *
 * The same two lines go to the app's own log too ("media-health: ..."). Between them, every change of:
 *
 *   MediaPlayer/CarPlayMedia  currentItemMetadata (keys + title), playerState, playerCapabilities (next / previous
 *                             SUPPORTED, AVAILABLE or NOT_SUPPORTED), thirdPartyMode (the player app's name),
 *                             deviceInfo, currentItemTime (only "moving" / "stalled", not every second)
 *   HmiMediaState/HMI_CID     playerMetadata (the centre screen's lines), menu (the source selected, and every entry: 0.3.9), trackProgress
 *                             ("moving" / "stalled")
 *   CarPlayManager            projectedSpeechActive (Siri), projectedTelephonyActive (a call), projectedGuidanceActive
 *   the unit                  the carplay process (a new pid = it restarted), the phones on the CarPlay Wi-Fi
 *                             (/proc/net/arp on 172.16.222.x)
 *   the phone link            HUD Link's own view: its audio route and whether another app plays (phone.js "audio")
 *
 * No proxy of its own: media.js and nav.js already watch these interfaces, and merge the handlers below into their
 * watches (MediaWatch.merge), so the bus sees no more subscribers than before. Never writes to the bus.
 *
 *   const mw = new MediaWatch(ctx, { phone });   mw.handlers('cp' | 'hmi' | 'cpm') -> { field: fn }
 *   mw.status() -> one line;  mw.tick(now) runs every second (exposed for the selftest)
 */
const fs = require('fs');
const path = require('path');

const LOST_MS = 5000;              // no titled CarPlay track this long while CarPlay is in use = lost
const MOVING_MS = 6000;            // a progress counter that changed within this is "moving" (CarPlay may notify only every few s)
const SYS_MS = 10000;              // the unit's side (carplay pid, Wi-Fi neighbours) is looked at this often
const MAX_BYTES = 512 * 1024;      // media.log rotates to media.log.1 past this
const RING = 40;                   // recent changes kept for the LOST snapshot
const PROC = '/proc', ARP = '/proc/net/arp';

const en = (v) => { if (v && typeof v === 'object' && !Array.isArray(v)) v = v.name !== undefined ? v.name : v.value; return v === undefined || v === null ? '' : String(v); };
const short = (s, n) => { s = s == null ? '' : String(s).replace(/\s+/g, ' ').trim(); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
const str = (x) => { for (let i = 0; i < 3 && x && typeof x === 'object' && !Array.isArray(x); i++) { const ks = Object.keys(x); const k = ks.find((q) => typeof x[q] === 'string'); if (k) return x[k]; if (!ks.length) break; x = x[ks[0]]; } return typeof x === 'string' || typeof x === 'number' ? String(x) : ''; };
const META_ROLE = { TITLE: 'title', 3: 'title', ARTIST: 'artist', 5: 'artist', ALBUM: 'album', 7: 'album' };

/** MetadataArray -> { keys: 'ARTIST,TITLE,...', title, artist, album } */
function metaOf(v) {
    const out = { keys: '', title: '', artist: '', album: '' };
    if (!Array.isArray(v)) return out;
    out.keys = v.map((e) => en(e && e.key)).join(',');
    v.forEach((e) => { const r = META_ROLE[en(e && e.key)]; if (r && !out[r]) out[r] = str(e.value); });
    return out;
}

/** HmiMediaState.menu -> the selected entry, 'name (ICON)' */
function menuOf(v) {
    if (!v || typeof v !== 'object') return '';
    const sel = v.selectedEntryId;
    let list = v.menuEntries;
    if (list && !Array.isArray(list)) list = [list];
    const e = (list || []).find((x) => x && String(x.id) === String(sel));
    return e ? short(e.name, 40) + ' (' + en(e.iconKind) + (e.enabled === false ? ', disabled' : '') + ')' : 'id ' + sel + ' (' + (list || []).length + ' entries)';
}

/** HmiMediaState.menu -> every entry, 'id name (ICON)' joined: what the third entry that flashes up when CarPlay drops is
 *  (X3 2026-11-14: 'id 0 (2 entries)' -> '(3 entries)' -> '(2 entries)' around each drop) */
function entriesOf(v) {
    if (!v || typeof v !== 'object') return '';
    let list = v.menuEntries;
    if (list && !Array.isArray(list)) list = [list];
    return (list || []).map((e) => (e ? str(e.id) + ' ' + short(e.name, 30) + ' (' + en(e.iconKind) + (e.enabled === false ? ', off' : '') + ')' : '?')).join(', ') || 'none';
}

/** fields of both handler sets; a field in both calls both */
function merge(a, b) {
    const out = Object.assign({}, a || {});
    Object.keys(b || {}).forEach((f) => {
        const x = out[f], y = b[f];
        out[f] = x ? (v) => { try { x(v); } finally { y(v); } } : y;
    });
    return out;
}

class MediaWatch {
    constructor(ctx, opts) {
        this.ctx = ctx; this.log = ctx.log; this.opts = opts || {};
        this.phone = this.opts.phone || null;
        this.clock = this.opts.clock || Date.now;     // the selftest replays a break on its own clock
        this.file = path.join(ctx.dataDir || '.', 'media.log');
        this.proc = this.opts.proc || PROC; this.arp = this.opts.arp || ARP;
        this.last = {};                 // kind -> compact text last logged
        this.v = { meta: metaOf(null), metaAt: 0, titledAt: 0, state: '', caps: '', app: '', device: '', deviceType: '', hmiLine: '', hmiSource: '',
            siri: false, call: false, guidance: false, cpTime: null, hmiProg: null, carplayPid: '', carplaySince: '', wifi: '', phoneAudio: '' };
        this.ring = [];
        this.health = 'unknown'; this.healthAt = this.clock(); this.lostCount = 0;
        this.sysAt = 0;
        this.write('START hud_widgets ' + ((ctx.spec && ctx.spec.version) || '?') + ' media watch (LOST after ' + LOST_MS / 1000 + ' s without a titled CarPlay track while CarPlay is in use)');
        if (this.opts.timer !== false) {
            const t = setInterval(() => this.tick(this.clock()), 1000);
            if (t.unref) t.unref();
        }
    }

    /* ---------- the handlers merged into media.js / nav.js watches ---------- */
    handlers(which) {
        const v = this.v;
        if (which === 'cp') return {
            currentItemMetadata: (x) => { const m = metaOf(x); v.meta = m; v.metaAt = this.clock(); if (m.title) v.titledAt = v.metaAt;
                this.change('cp.meta', m.keys ? '[' + m.keys + '] ' + (m.title ? "'" + short(m.title, 50) + "'" : 'NO TITLE') + (m.artist ? " - '" + short(m.artist, 30) + "'" : '') : '[] (empty)'); },
            playerState: (x) => { v.state = en(x).replace(/^PLAYER_STATE_/, ''); this.change('cp.state', v.state); },
            playerCapabilities: (x) => { const c = x || {}; const s = (k) => en(c[k]).replace('NOT_SUPPORTED', 'NO').replace('SUPPORTED', 'yes').replace('AVAILABLE', 'avail') || '?';
                v.caps = 'next=' + s('nextItem') + ' prev=' + s('previousItem') + ' play=' + s('play') + ' pause=' + s('pause') + ' meta=' + s('currentItemMetadata'); this.change('cp.caps', v.caps); },
            thirdPartyMode: (x) => { v.app = x && x.isActive ? short(x.playerName, 40) || '(active, no name)' : 'off' + (x && x.playerName ? ' (' + short(x.playerName, 30) + ')' : ''); this.change('cp.app', v.app); },
            deviceInfo: (x) => { const d = x || {}; v.deviceType = en(d.type); v.device = short(d.name, 30) + ' type=' + v.deviceType + ' status=' + d.status + ' dev=' + d.deviceId + ' src=' + str(d.sourceId); this.change('cp.device', v.device); },
            currentItemTime: (x) => this.progress('cpTime', 'cp.time', x && x.elapsed, x && x.total),
        };
        if (which === 'hmi') return {
            playerMetadata: (x) => { const d = x || {}; v.hmiLine = short(d.firstLineText, 40) + ' / ' + short(d.secondLineText, 40) + ' [' + en(d.firstLineType) + '/' + en(d.secondLineType) + ' entry ' + str(d.menuEntry) + ']'; this.change('hmi.line', v.hmiLine); },
            menu: (x) => { v.hmiSource = menuOf(x); this.change('hmi.source', v.hmiSource); this.change('hmi.entries', 'selected ' + str(x && x.selectedEntryId) + ': ' + entriesOf(x)); },
            trackProgress: (x) => this.progress('hmiProg', 'hmi.progress', x && x.elapsed, x && x.total, x && x.hasProgress),
        };
        if (which === 'cpm') return {
            projectedSpeechActive: (x) => { v.siri = !!x; this.change('cpm.siri', v.siri ? 'ON' : 'off'); },
            projectedTelephonyActive: (x) => { v.call = !!x; this.change('cpm.call', v.call ? 'ON' : 'off'); },
            projectedGuidanceActive: (x) => { v.guidance = !!x; this.change('cpm.guidance', v.guidance ? 'ON' : 'off'); },
        };
        return {};
    }

    /** a progress counter: logged only when it starts or stops moving, or jumps back (a new track / a skip) */
    progress(key, kind, elapsed, total, has) {
        const now = this.clock(), e = Number(str(elapsed)), t = Number(str(total));
        if (!isFinite(e)) return;
        const p = this.v[key];
        if (!p) { this.v[key] = { e: e, t: t, at: now, moving: false }; this.change(kind, 'at ' + e + '/' + t + (has === false ? ' (no progress)' : '')); return; }
        if (e !== p.e) {
            if (e < p.e - 2) this.change(kind, 'jumped back ' + p.e + ' -> ' + e + '/' + t, true);
            p.e = e; p.t = t; p.at = now;
            if (!p.moving) { p.moving = true; this.change(kind, 'moving from ' + e + '/' + t); }
        }
    }

    /* ---------- once a second: progress stalls, the health, the unit's side ---------- */
    tick(now) {
        ['cpTime', 'hmiProg'].forEach((k) => { const p = this.v[k]; if (p && p.moving && now - p.at > MOVING_MS) { p.moving = false; this.change(k === 'cpTime' ? 'cp.time' : 'hmi.progress', 'stalled at ' + p.e + '/' + p.t); } });
        if (this.phone && this.phone.audioInfo) { const a = this.phone.audioInfo(); this.v.phoneAudio = a; if (a) this.change('phone.audio', a); }
        if (now - this.sysAt >= SYS_MS) { this.sysAt = now; this.system(); }
        const v = this.v, titled = !!v.meta.title;
        const moving = (v.cpTime && v.cpTime.moving) || (v.hmiProg && v.hmiProg.moving);
        // CarPlay in use: the source selected on the centre screen is CarPlay, or CarPlay's player plays / its time moves
        // (deviceInfo alone is not enough: the phone stays connected while the radio plays)
        const inUse = /CARPLAY/.test(v.hmiSource) || v.state === 'PLAY' || !!(v.cpTime && v.cpTime.moving);
        if (titled) this.untitledSince = 0; else if (!this.untitledSince) this.untitledSince = now;
        // OK: a titled track. LOST: none for LOST_MS while CarPlay is in use (stays LOST until a title comes back).
        // idle: no title and nothing says CarPlay is in use (no phone, or another source).
        const next = titled ? 'OK' : this.health === 'LOST' ? 'LOST' : inUse && now - this.untitledSince >= LOST_MS ? 'LOST' : inUse ? this.health : 'idle';
        if (next === this.health) return;
        const was = this.health, since = this.healthAt;
        this.health = next; this.healthAt = now;
        if (next === 'LOST') {
            this.lostCount++;
            const line = 'HEALTH LOST #' + this.lostCount + ': CarPlay sends no track for ' + Math.round((now - this.untitledSince) / 1000) + ' s while CarPlay is in use';
            this.write(line); this.write('  snapshot ' + this.snapshot(now));
            this.write('  recent changes:'); this.ring.forEach((l) => this.write('    ' + l));
            this.log.info('media-health: ' + line + ' | ' + this.snapshot(now));
        } else if (was === 'LOST') {
            const line = 'HEALTH OK: a titled track again after ' + Math.round((now - since) / 1000) + ' s lost';
            this.write(line); this.write('  snapshot ' + this.snapshot(now));
            this.log.info('media-health: ' + line + ' | ' + this.snapshot(now));
        } else this.write('health ' + was + ' -> ' + next);
    }

    /** the carplay process and the phones on the CarPlay Wi-Fi */
    system() {
        let pid = '';
        try {
            for (const d of fs.readdirSync(this.proc)) {
                if (!/^\d+$/.test(d)) continue;
                try { if (fs.readFileSync(path.join(this.proc, d, 'comm'), 'utf8').trim() === 'carplay') { pid = d; break; } } catch (e) { /* gone */ }
            }
        } catch (e) { pid = '?'; }
        if (pid !== this.v.carplayPid) {
            this.v.carplaySince = new Date().toISOString();
            this.change('unit.carplay', pid ? 'pid ' + pid + (this.v.carplayPid && this.v.carplayPid !== '?' ? ' (was ' + this.v.carplayPid + ': carplay RESTARTED)' : '') : 'NOT RUNNING', !!this.v.carplayPid);
            this.v.carplayPid = pid;
        }
        let wifi = '?';
        try {
            wifi = fs.readFileSync(this.arp, 'utf8').split('\n').slice(1).map((l) => l.trim().split(/\s+/))
                .filter((c) => /^172\.16\.222\./.test(c[0]) && c[2] === '0x2').map((c) => c[0]).sort().join(' ') || 'none';
        } catch (e) { /* unreadable: '?' */ }
        this.v.wifi = wifi;
        this.change('unit.wifi', 'phones ' + wifi);
    }

    /* ---------- the log ---------- */
    change(kind, text, always) {
        if (!always && this.last[kind] === text) return;
        this.last[kind] = text;
        const line = kind + ' ' + text;
        this.ring.push(new Date().toISOString().slice(11, 23) + ' ' + line);
        if (this.ring.length > RING) this.ring.shift();
        this.write(line);
    }
    write(line) {
        try {
            try { if (fs.statSync(this.file).size > MAX_BYTES) fs.renameSync(this.file, this.file + '.1'); } catch (e) { /* no file yet */ }
            fs.appendFileSync(this.file, new Date().toISOString() + ' ' + line + '\n');
        } catch (e) { if (!this.writeWarned) { this.writeWarned = true; this.log.warn('media watch: cannot write ' + this.file + ': ' + e.message); } }
    }
    snapshot(now) {
        const v = this.v, p = (x) => (x ? (x.moving ? 'moving' : 'stalled') + ' ' + x.e + '/' + x.t : '-');
        const s = {
            meta: v.meta.keys ? '[' + v.meta.keys + ']' + (v.meta.title ? " '" + short(v.meta.title, 40) + "'" : '') : '[]',
            lastTitledAgo: v.titledAt ? Math.round((now - v.titledAt) / 1000) + 's' : 'never',
            state: v.state || '-', caps: v.caps || '-', app: v.app || '-', device: v.device || '-',
            hmiSource: v.hmiSource || '-', hmiLine: v.hmiLine || '-', cpTime: p(v.cpTime), hmiProgress: p(v.hmiProg),
            siri: v.siri, call: v.call, guidance: v.guidance,
            carplay: v.carplayPid ? 'pid ' + v.carplayPid + ' since ' + v.carplaySince : '-', wifiPhones: v.wifi || '-',
            phoneLink: this.phone && this.phone.lastAt ? Math.round((now - this.phone.lastAt) / 1000) + 's ago' : 'none', phoneAudio: v.phoneAudio || '-',
        };
        return JSON.stringify(s);
    }
    status() {
        const s = Math.round((this.clock() - this.healthAt) / 1000);
        return this.health === 'LOST' ? 'CarPlay media link LOST ' + s + ' s (reconnect CarPlay)' : 'CarPlay media link ' + this.health + (this.lostCount ? ', lost ' + this.lostCount + 'x since start' : '');
    }
}

MediaWatch.merge = merge; MediaWatch.metaOf = metaOf; MediaWatch.menuOf = menuOf; MediaWatch.entriesOf = entriesOf; MediaWatch.LOST_MS = LOST_MS;
module.exports = MediaWatch;
