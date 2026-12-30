'use strict';
/**
 * phone.js - the phone link: an iPhone (or anything on the CarPlay Wi-Fi) pushes what the car can't know -
 * speed limit, the next speed camera, a GPS fix - and the widgets show it.
 *
 * Measured on the X3 G01 (docs/PHONE_LINK_FINDINGS.md, 2026-11-10): the head unit is 172.16.222.97 on
 * wlan_bridge (the CarPlay Wi-Fi, 172.16.222.96/27); nft lets the phone in on TCP 9871 / 9874 / 9877 (and
 * UDP 9870 / 9873 / 9876) without any change on the unit; anything else is dropped; the unit can't open a
 * connection to the phone (output chain), so the phone is always the caller. The link only exists while
 * wireless CarPlay is connected.
 *
 *   const phone = new Phone(ctx);           settings: phoneLink off | on, phonePort 9871 | 9874 | 9877
 *   phone.fields() -> { limit, limitGuess, cam: { dist, limit, type }, sign: { type, label, dist }, nav: { type, dir, dist, road, exit, text, left, secs, eta },
 *                       roadSign: { type, group, label, dist, img: { s, z } },
 *                       gps: { lat, lon, speed, heading, at }, phoneAt }
 *                     or {} once the last message is older than STALE_MS (5 s): a stopped app shows nothing
 *   phone.status() -> one line for the page; phone.token -> the 6 characters the phone must send
 *
 * Wire format, TCP, either of:
 *   - one JSON object per line (a long-lived connection: the phone app streams once a second)
 *   - HTTP: POST <anything> with a JSON body, or GET /?t=<token>&limit=60&speed=58&cam_dist=350&cam_limit=60
 *     (Shortcuts "Get Contents of URL" can send both). Answers 200 {"ok":true} / 403 / 400 and closes.
 * Two apps at once (0.7.3): Halo HUD starts by itself with CarPlay, so it streams beside CarPilot (src "carpilot"), and each
 * message used to replace the other's: the guidance went and came every second on the HUD and the cluster (X3, 2026-12-28).
 * Now each sender's last message is kept and, while CarPilot is heard, its fields are the ones shown; the other app only
 * adds what CarPilot has none of (merge()).
 * The code (setting phoneCode, off by default since 0.3.3): the CarPlay Wi-Fi only carries phones paired with
 * the car, so by default any message on it is taken. With "Require the code" on, every message must carry the
 * token: field "t", header X-Token, or query t=. The token is made once and kept in data/phone-token.txt; the
 * page shows it; without it the message is refused. Numbers: limit / speed km/h, cam.dist m, lat / lon degrees, heading degrees.
 *
 * Reading the car's logs from the phone (0.3.3), so a drive needs no ENET cable:
 *   GET /log?t=<token>[&file=app|prev|media|render|waze|voice|bigmap|bimtube][&lines=300][&grep=cruise]  ->  200 text/plain
 * "app" is this app's own log (data/hud_widgets.log, topped up from the rotated .log.1 when short), "prev" the
 * rotated one alone, "media" the CarPlay media link log (data/media.log + .1, mediawatch.js, 0.3.6), "render" /run/cluster-render/status.txt (the slot table), "waze" /run/waze-on-cluster/
 * status.json, "voice" /run/bmw-voice/voice.log + .1 (Trợ lý BMW 1.5.0: what it heard and did, 0.5.4), "bigmap" /dev/shm/map_to/map_to.log + .1
 * (Big Map 0.8.1's sharelog.js: styles, the map coming and going, hold-ups; 0.5.4), "bimtube" /dev/shm/jap_ridetube/bimtube.log
 * + .1 (BimTube 0.7.405's sharelog.js: how long each step of opening a video took; 0.6.2). Only these names: the phone never gives a path. The first line of the answer is a "# ..." header
 * with the app version and the head unit's clock (it runs about a day behind). A file the app's uid can't read
 * answers 200 with "# cannot read ...: EACCES" so the phone shows why.
 *
 * Port 9871 is one BMW's firewall opens for a service we did not see running; the listener binds it only
 * while the setting is on, and gives it up at once when it is turned off.
 */
const fs = require('fs');
const path = require('path');
const { LimitShare } = require('./limitshare');
const os = require('os');
let net = null;
try { net = require('net'); } catch (e) { /* status says so */ }

const STALE_MS = 5000, CAM_STALE_MS = 15000, RETRY_MS = 10000, MAX_LINE = 16 * 1024;      // a junction of CarPilot (nav.jn) is up to about 11 KB
const LOG_LINES = 300, LOG_MAX_LINES = 5000, LOG_MAX_BYTES = 400 * 1024;
const VOICE_LOG = '/run/bmw-voice/voice.log', BIGMAP_LOG = '/dev/shm/map_to/map_to.log', BIMTUBE_LOG = '/dev/shm/jap_ridetube/bimtube.log';
const SYSTEM_FILES = { render: '/run/cluster-render/status.txt', waze: '/run/waze-on-cluster/status.json' };
const isNum = (x) => typeof x === 'number' && isFinite(x);
const num = (x) => { const n = Number(x); return isFinite(n) && x !== '' && x !== null ? n : null; };

/** The address to listen on: the CarPlay Wi-Fi bridge (wlan_bridge), else any 172.16.222.x, else null. */
function carplayAddress() {
    let ifs = {};
    try { ifs = os.networkInterfaces(); } catch (e) { return null; }
    const pick = (name) => (ifs[name] || []).filter((a) => a.family === 'IPv4' && !a.internal).map((a) => a.address)[0];
    const bridge = pick('wlan_bridge');
    if (bridge) return bridge;
    for (const n of Object.keys(ifs)) { const a = pick(n); if (a && /^172\.16\.222\./.test(a)) return a; }
    return null;
}

/** Parse one message: a JSON line, or an HTTP request (headers + body, or a query string). */
function parseMessage(text) {
    text = String(text || '');
    if (/^(POST|PUT|GET)\s/i.test(text)) {
        const m = /^(\w+)\s+(\S+)[^\r\n]*\r?\n([\s\S]*?)(\r?\n\r?\n([\s\S]*))?$/.exec(text);
        if (!m) return { error: 'bad request' };
        const out = {}, headers = m[3] || '', body = (m[5] || '').trim();
        const tok = /^x-token:\s*(\S+)/im.exec(headers);
        if (tok) out.t = tok[1];
        const q = m[2].indexOf('?');
        out.path = q >= 0 ? m[2].slice(0, q) : m[2];
        if (q >= 0) m[2].slice(q + 1).split('&').forEach((kv) => { const i = kv.indexOf('='); const k = decodeURIComponent(i >= 0 ? kv.slice(0, i) : kv), v = decodeURIComponent(i >= 0 ? kv.slice(i + 1) : '').replace(/\+/g, ' '); out[k] = v; });
        if (body) { try { Object.assign(out, JSON.parse(body)); } catch (e) { return { error: 'bad json body', http: true }; } }
        if (out.cam_dist !== undefined || out.cam_limit !== undefined) { out.cam = { dist: out.cam_dist, limit: out.cam_limit, type: out.cam_type }; }
        out.http = true;
        return out;
    }
    try { return JSON.parse(text); } catch (e) { return { error: 'bad json' }; }
}

/**
 * The junction of the next manoeuvre (CarPilot 0.5.0, navdiagram.js draws it): metres on a plane with the junction at
 * 0,0 and the way the car comes in pointing up (y forward, x right), in decimetres on the wire.
 *   { r: radius m, back: m of route before the junction, seg: [[x1, y1, x2, y2, kind]] (kind 0 minor road, 1 major,
 *     2 roundabout), route: [[x, y]] (the way through it), lanes: [arrow mask], pref: [0/1] }
 * Null when it doesn't read; capped so a bad message can't make the HUD draw for long.
 */
function junction(j) {
    const r = num(j.r), back = num(j.back);
    if (!isNum(r) || r < 10 || r > 200 || !isNum(back) || !Array.isArray(j.route)) return null;
    const pt = (p) => Array.isArray(p) && isNum(p[0]) && isNum(p[1]) ? [p[0] / 10, p[1] / 10] : null;
    const route = j.route.slice(0, 160).map(pt).filter((p, i, a) => p && (i === 0 || !a[i - 1] || p[0] !== a[i - 1][0] || p[1] !== a[i - 1][1]));
    if (route.length < 2) return null;
    const seg = (Array.isArray(j.seg) ? j.seg : []).slice(0, 400).filter((s) => Array.isArray(s) && s.length >= 4 && s.slice(0, 4).every(isNum))
        .map((s) => [s[0] / 10, s[1] / 10, s[2] / 10, s[3] / 10, s[4] === 1 || s[4] === 2 ? s[4] : 0]);
    const o = { r: r, back: back, seg: seg, route: route, lanes: null, pref: null };
    if (Array.isArray(j.lanes) && j.lanes.length >= 1 && j.lanes.length <= 15 && j.lanes.every(isNum) && Array.isArray(j.pref) && j.pref.length === j.lanes.length) {
        o.lanes = j.lanes.map((x) => x & 0xffff); o.pref = j.pref.map((x) => !!x);
        if (!o.pref.some((x) => x)) { o.lanes = null; o.pref = null; }
    }
    return o;
}

/** The fields the widgets use, from a message; null where absent or not a number. */
function normalise(m) {
    const o = { limit: num(m.limit), gps: null, cam: null, sign: null, roadSign: null, nav: null };
    if (m.lat !== undefined || m.lon !== undefined) o.gps = { lat: num(m.lat), lon: num(m.lon), speed: num(m.speed), heading: num(m.heading) };
    else if (m.speed !== undefined) o.gps = { lat: null, lon: null, speed: num(m.speed), heading: null };
    if (m.cam && typeof m.cam === 'object') o.cam = { dist: num(m.cam.dist), limit: num(m.cam.limit), type: m.cam.type ? String(m.cam.type).slice(0, 16) : '' };
    if (o.cam && !isNum(o.cam.dist)) o.cam = null;
    // the prohibition sign ahead (HUDLink picks the one for this direction): { type, label, dist m }
    if (m.sign && typeof m.sign === 'object') o.sign = { type: num(m.sign.type), label: m.sign.label ? String(m.sign.label).slice(0, 40) : '', dist: num(m.sign.dist) };
    if (o.sign && !isNum(o.sign.dist)) o.sign = null;
    // the next prohibition or mandatory sign with its picture (Halo HUD 0.3.0): roadsign.js unpacks and draws it
    if (m.roadSign && typeof m.roadSign === 'object') {
        const r = m.roadSign, im = r.img;
        o.roadSign = { type: num(r.type), group: r.group === 'must' ? 'must' : 'ban', label: r.label ? String(r.label).slice(0, 40) : '', dist: num(r.dist),
            img: im && typeof im === 'object' && typeof im.z === 'string' && isNum(im.s) ? { s: im.s, z: im.z } : null };
        if (!isNum(o.roadSign.dist)) o.roadSign = null;
    }
    // the phone's guidance (CarPilot, 0.4.0): the next manoeuvre, navcard.js draws it; absent while it doesn't guide
    if (m.nav && typeof m.nav === 'object') {
        const ex = num(m.nav.exit);
        o.nav = { type: m.nav.type ? String(m.nav.type).slice(0, 16) : '', dir: m.nav.dir ? String(m.nav.dir).slice(0, 16) : null, dist: num(m.nav.dist),
            road: m.nav.road ? String(m.nav.road).slice(0, 60) : '', exit: isNum(ex) && ex >= 1 && ex <= 9 ? Math.round(ex) : null };
        // what Big Map shows beside it on the cluster (0.7.1): the manoeuvre in words, the way and time left, the arrival's clock time
        const left = num(m.nav.left), secs = num(m.nav.secs);
        if (m.nav.text) o.nav.text = String(m.nav.text).slice(0, 90);
        if (isNum(left) && left >= 0) o.nav.left = Math.round(left);
        if (isNum(secs) && secs >= 0) o.nav.secs = Math.round(secs);
        if (/^\d{1,2}:\d\d$/.test(m.nav.eta)) o.nav.eta = m.nav.eta;
        if (!o.nav.type || !isNum(o.nav.dist)) o.nav = null;
        else if (m.nav.jn && typeof m.nav.jn === 'object') o.nav.jn = junction(m.nav.jn);
    }
    // a limit the phone only guesses (CarPilot: inferred, C-004): shown, never warned on
    o.limitGuess = m.limitGuess === true || m.limitGuess === 1;
    return o;
}

/** CarPilot's fields with what only the other app knows: the road sign's picture, and a limit or a position where CarPilot has none. */
function merge(pilot, other) {
    const o = Object.assign({}, pilot);
    if (!o.roadSign) o.roadSign = other.roadSign;
    if (!isNum(o.limit) && isNum(other.limit)) { o.limit = other.limit; o.limitGuess = other.limitGuess; }
    if (!o.gps) o.gps = other.gps;
    return o;
}

function makeToken() {
    const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';          // no 0/O, 1/I
    let t = '';
    for (let i = 0; i < 6; i++) t += abc[Math.floor(Math.random() * abc.length)];
    return t;
}

class Phone {
    constructor(ctx) {
        this.ctx = ctx; this.log = ctx.log; this.settings = ctx.settings;
        this.server = null; this.addr = null; this.port = 0; this.retry = null;
        this.last = null; this.lastAt = 0; this.lastFrom = ''; this.count = 0; this.rejected = 0; this.err = '';
        this.from = { pilot: null, other: null }; this.both = false;      // each sender's last message { o, at }
        this.token = this._token();
        this.share = new LimitShare(this.log);            // the limit, for Big Map on the cluster
        this.settings.onChange((k) => { if (k === 'phoneLink' || k === 'phonePort') this.apply(); });
        this.apply();
    }
    _token() {
        const f = path.join(this.ctx.dataDir || '.', 'phone-token.txt');
        try { const t = fs.readFileSync(f, 'utf8').trim(); if (/^[A-Z2-9]{6}$/.test(t)) return t; } catch (e) { /* none yet */ }
        const t = makeToken();
        try { fs.writeFileSync(f, t + '\n'); } catch (e) { this.log.warn('phone: could not keep the token: ' + e.message); }
        return t;
    }
    on() { return this.settings.get('phoneLink') === 'on'; }
    needCode() { return this.settings.get('phoneCode') === 'on'; }
    codeOk(m) { return !this.needCode() || String(m.t || '').toUpperCase() === this.token; }
    wantPort() { const p = Number(this.settings.get('phonePort')); return [9871, 9874, 9877].indexOf(p) >= 0 ? p : 9871; }

    apply() {
        if (!this.on()) { this.stop(); return; }
        if (!net) { this.err = 'no net module'; return; }
        const addr = Phone.carplayAddress(), port = this.wantPort();
        if (this.server && this.addr === addr && this.port === port) return;
        this.stop();
        if (!addr) { this.err = 'no CarPlay Wi-Fi address yet'; this._retryLater(); return; }
        const srv = net.createServer((sock) => this._conn(sock));
        srv.on('error', (e) => { this.err = e.code === 'EADDRINUSE' ? 'port ' + port + ' is in use' : e.message; this.log.warn('phone: listen ' + addr + ':' + port + ': ' + this.err); try { srv.close(); } catch (x) { /* */ } if (this.server === srv) this.server = null; this._retryLater(); });
        srv.listen(port, addr, () => { this.err = ''; this.log.info('phone: listening on ' + addr + ':' + port + (this.needCode() ? ' (code ' + this.token + ')' : ' (no code needed)')); });
        this.server = srv; this.addr = addr; this.port = port;
    }
    _retryLater() { if (this.retry) return; this.retry = setTimeout(() => { this.retry = null; if (this.on()) this.apply(); }, RETRY_MS); if (this.retry.unref) this.retry.unref(); }
    stop() {
        if (this.retry) { clearTimeout(this.retry); this.retry = null; }
        if (this.server) { try { this.server.close(); } catch (e) { /* */ } this.log.info('phone: closed ' + this.addr + ':' + this.port); }
        this.server = null; this.addr = null; this.port = 0;
        this.share.clear();
    }

    _conn(sock) {
        const from = sock.remoteAddress || '?';
        let buf = '';
        sock.setEncoding('utf8');
        sock.setTimeout(30000, () => sock.destroy());
        const reply = (code, body, type) => { try { sock.end('HTTP/1.1 ' + code + '\r\nContent-Type: ' + (type || 'application/json') + '\r\nConnection: close\r\nContent-Length: ' + Buffer.byteLength(body) + '\r\n\r\n' + body); } catch (e) { /* */ } };
        sock.on('data', (chunk) => {
            buf += chunk;
            if (buf.length > 64 * 1024) { sock.destroy(); return; }
            if (/^(POST|PUT|GET)\s/i.test(buf)) {
                // an HTTP request: wait for the headers, then the body (Content-Length), then answer and close
                const hdrEnd = buf.indexOf('\r\n\r\n') >= 0 ? buf.indexOf('\r\n\r\n') + 4 : buf.indexOf('\n\n') >= 0 ? buf.indexOf('\n\n') + 2 : -1;
                if (hdrEnd < 0) return;
                const cl = /content-length:\s*(\d+)/i.exec(buf.slice(0, hdrEnd));
                if (cl && buf.length - hdrEnd < Number(cl[1])) return;
                if (/^GET\s+\/log(\?|\s)/i.test(buf)) {
                    const l = this._log(parseMessage(buf), from);
                    reply(l.code, l.body, 'text/plain; charset=utf-8');
                    buf = '';
                    return;
                }
                const r = this._take(buf, from);
                reply(r.ok ? '200 OK' : r.code, JSON.stringify(r.ok ? { ok: true } : { ok: false, error: r.error }));
                buf = '';
                return;
            }
            // JSON lines
            let nl;
            while ((nl = buf.indexOf('\n')) >= 0) {
                const line = buf.slice(0, nl).trim(); buf = buf.slice(nl + 1);
                if (!line) continue;
                if (line.length > MAX_LINE) { sock.destroy(); return; }
                const r = this._take(line, from);
                if (!r.ok && r.code === '403 Forbidden') { sock.destroy(); return; }
            }
        });
        sock.on('error', () => { /* the phone went away */ });
    }

    /** One message in: check the token, keep the fields. */
    _take(text, from) {
        const m = parseMessage(text);
        if (m.error) { this.rejected++; return { ok: false, code: '400 Bad Request', error: m.error }; }
        if (!this.codeOk(m)) {
            this.rejected++;
            if (this.rejected <= 3 || this.rejected % 100 === 0) this.log.warn('phone: message from ' + from + ' without the right code (' + this.rejected + ' rejected)');
            return { ok: false, code: '403 Forbidden', error: 'code' };
        }
        let o = normalise(m);
        const now = Date.now();
        if (!this.last) this.log.info('phone: first message from ' + from + ': ' + JSON.stringify(o).slice(0, 400));
        // when it came and how fast the car went: navcard.js moves the car on the junction between messages
        if (o.nav) { o.nav.at = now; o.nav.kmh = o.gps && isNum(o.gps.speed) ? o.gps.speed : null; }
        // two senders: CarPilot's fields first, whichever message came last
        this.from[m.src === 'carpilot' ? 'pilot' : 'other'] = { o: o, at: now };
        const heard = (f) => !!f && now - f.at <= STALE_MS, both = heard(this.from.pilot) && heard(this.from.other);
        if (both !== this.both) { this.both = both; this.log.info('phone: ' + (both ? 'CarPilot and Halo HUD both send: CarPilot first' : 'one app sends again')); }
        if (both) o = merge(this.from.pilot.o, this.from.other.o);
        // a camera or a limit stays until replaced or stale; a message without them clears the limit (none on this road)
        this.last = { limit: o.limit, gps: o.gps || (this.last && this.last.gps), cam: o.cam, camAt: o.cam ? now : (this.last ? this.last.camAt : 0), gpsAt: o.gps ? now : (this.last ? this.last.gpsAt : 0), sign: o.sign, signAt: o.sign ? now : (this.last ? this.last.signAt : 0), roadSign: o.roadSign, nav: o.nav, limitGuess: o.limitGuess };
        if (!o.cam && this.last.camAt && now - this.last.camAt < CAM_STALE_MS && m.cam === undefined) this.last.cam = null;   // explicit: no camera field = no camera
        this.lastAt = now; this.lastFrom = from; this.count++;
        this.share.write(o.limit, o.limitGuess, o.roadSign, o.nav);
        // HUD Link 0.2 (mediawatch.js): the phone's own audio view, { route: 'CarAudio', other: true } - logged on change there
        if (m.audio && typeof m.audio === 'object') this.audio = { route: String(m.audio.route || '').slice(0, 60), other: !!m.audio.other, at: now };
        return { ok: true };
    }

    /** The phone's audio view as one line ('route CarAudio, other app playing'), '' when none or stale. */
    audioInfo() {
        if (!this.audio || Date.now() - this.audio.at > STALE_MS) return '';
        return 'route ' + (this.audio.route || '-') + ', ' + (this.audio.other ? 'other app playing' : 'no other app playing');
    }

    /** GET /log: the tail of one of the named files, as text. Same code as every message. */
    _log(m, from) {
        if (m.error) { this.rejected++; return { code: '400 Bad Request', body: m.error + '\n' }; }
        if (!this.codeOk(m)) {
            this.rejected++;
            if (this.rejected <= 3 || this.rejected % 100 === 0) this.log.warn('phone: log request from ' + from + ' without the right code (' + this.rejected + ' rejected)');
            return { code: '403 Forbidden', body: 'code\n' };
        }
        const which = String(m.file || 'app').toLowerCase();
        const id = (this.ctx.spec && this.ctx.spec.id) || 'hud_widgets', ver = (this.ctx.spec && this.ctx.spec.version) || '?';
        const appLog = path.join(this.ctx.dataDir || '.', id + '.log'), mediaLog = path.join(this.ctx.dataDir || '.', 'media.log');
        let files;
        if (which === 'app') files = [appLog + '.1', appLog];              // older first
        else if (which === 'prev') files = [appLog + '.1'];
        else if (which === 'media') files = [mediaLog + '.1', mediaLog];   // mediawatch.js, the CarPlay media link (0.3.6)
        else if (which === 'voice') files = [VOICE_LOG + '.1', VOICE_LOG];
        else if (which === 'bigmap') files = [BIGMAP_LOG + '.1', BIGMAP_LOG];
        else if (which === 'bimtube') files = [BIMTUBE_LOG + '.1', BIMTUBE_LOG];
        else if (SYSTEM_FILES[which]) files = [SYSTEM_FILES[which]];
        else return { code: '400 Bad Request', body: 'file: app | prev | media | render | waze | voice | bigmap | bimtube\n' };
        const want = Math.max(1, Math.min(LOG_MAX_LINES, Math.round(num(m.lines) || LOG_LINES)));
        const grep = String(m.grep || '').slice(0, 64).toLowerCase();
        let lines = [], notes = [];
        // newest file first; stop reading older ones once there are enough lines
        for (let i = files.length - 1; i >= 0 && lines.length < want; i--) {
            let text;
            try { text = fs.readFileSync(files[i], 'utf8'); }
            catch (e) { if (i === files.length - 1 || e.code !== 'ENOENT') notes.push('# cannot read ' + files[i] + ': ' + (e.code || e.message)); continue; }
            let part = text.split(/\r?\n/);
            if (part.length && part[part.length - 1] === '') part.pop();
            if (grep) part = part.filter((l) => l.toLowerCase().indexOf(grep) >= 0);
            lines = part.concat(lines);
        }
        if (lines.length > want) lines = lines.slice(lines.length - want);
        let body = lines.join('\n');
        while (Buffer.byteLength(body) > LOG_MAX_BYTES && lines.length > 1) { lines = lines.slice(Math.ceil(lines.length / 4)); body = lines.join('\n'); notes.push('# cut to the last ' + lines.length + ' lines (size)'); }
        this.logReads = (this.logReads || 0) + 1;
        if (this.logReads === 1) this.log.info('phone: first log request from ' + from + ' (' + which + ', ' + want + ' lines' + (grep ? ', grep ' + grep : '') + ')');
        const head = '# ' + id + ' ' + ver + ' head-unit time ' + new Date().toISOString() + ' file=' + which + ' lines=' + lines.length + (grep ? ' grep=' + grep : '');
        return { code: '200 OK', body: [head].concat(notes).join('\n') + '\n' + body + (body ? '\n' : '') };
    }

    /** What the widgets get now (nothing once the phone has gone quiet). */
    fields() {
        const now = Date.now();
        if (!this.last || now - this.lastAt > STALE_MS) return {};
        const o = { limit: this.last.limit, phoneAt: this.lastAt };
        if (this.last.limitGuess && isNum(this.last.limit)) o.limitGuess = true;
        if (this.last.nav) o.nav = this.last.nav;
        if (this.last.roadSign) o.roadSign = this.last.roadSign;
        if (this.last.gps && now - this.last.gpsAt <= STALE_MS) o.gps = this.last.gps;
        if (this.last.cam && now - this.last.camAt <= CAM_STALE_MS) o.cam = this.last.cam;
        if (this.last.sign && now - this.last.signAt <= CAM_STALE_MS) o.sign = this.last.sign;
        return o;
    }

    status() {
        if (!this.on()) return 'Phone link off';
        if (!net) return 'Phone link: no net module in this runtime';
        const code = this.needCode() ? ' code ' + this.token : '';
        if (!this.server) return 'Phone link: ' + (this.err || 'starting') + code;
        const age = this.lastAt ? Math.round((Date.now() - this.lastAt) / 1000) : null;
        return 'Phone link: ' + this.addr + ':' + this.port + code + (age === null ? ' - waiting for the phone' : ' - last message ' + age + ' s ago from ' + this.lastFrom.replace(/^::ffff:/, '') + (this.rejected ? ', ' + this.rejected + ' rejected' : ''));
    }
}

Phone.parseMessage = parseMessage; Phone.normalise = normalise; Phone.carplayAddress = carplayAddress; Phone.STALE_MS = STALE_MS;
module.exports = Phone;
