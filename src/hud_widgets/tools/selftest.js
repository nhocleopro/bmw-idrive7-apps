#!/usr/bin/env node
'use strict';
/**
 * selftest.js - exercises the app's own modules on a PC with a stubbed head unit: hud.js started against no
 * cluster-render socket (it must only log), the toast and media, the signs and the navigation card, the phone link, and
 * values.js with a stubbed signal bus feeding real field names. Needs the idrive7-apps kit (tools/kitpath.js).
 * Exit code 0 = all good.
 */
const path = require('path');
const assert = require('assert');
require('./kitpath');
const APP = path.join(__dirname, '..', 'apps', 'hud_widgets');
const { Canvas } = require(path.join(APP, 'kit', 'canvas'));
const Draw = require(path.join(APP, 'draw'));
const Hud = require(path.join(APP, 'hud'));
const spec = require(path.join(APP, 'app.json'));

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log('FAIL ' + m); } };
const settings = (over) => {
    const v = {}; spec.settings.forEach((s) => { v[s.key] = s.default; }); Object.assign(v, over || {});
    const l = [];
    return { get: (k) => v[k], set: (k, x) => { v[k] = x; l.forEach((f) => f(k, x)); }, onChange: (f) => l.push(f) };
};
const log = { info() {}, warn() {}, error(m) { fails++; console.log('ERROR logged: ' + m); } };

// 2. draw.js: every round sign draws, the label picks the pictogram, the toast's two places stay in the picture
{
    const cv = new Canvas(80, 80);
    ['noentry', 'uturn', 'left', 'right', 'straight', 'overtake', 'car', 'ban'].forEach((k) => { cv.clear(); Draw.signIcon(cv, k, 40, 40, 72); let nz = 0; for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i]) nz++; ok(nz > 1000, 'sign ' + k + ' drew: ' + nz); });
    ok(Draw.signKind({ label: 'Cấm rẽ trái' }) === 'left' && Draw.signKind({ label: 'Cấm đi ngược chiều' }) === 'noentry' && Draw.signKind({ label: 'Cấm vượt' }) === 'overtake' && Draw.signKind({}) === 'ban', 'signKind by label');
    ['bottom', 'top', 'auto', undefined].forEach((pos) => { const pl = Draw.toastPlace(pos, 420, 58); ok(pl.x >= 0 && pl.y >= 0 && pl.x + 420 <= Draw.IW && pl.y + 58 <= Draw.IH, 'toast place ' + pos + ': ' + JSON.stringify(pl)); });
    ok(Draw.toastPlace('auto', 420, 58).y === 144 - 58, "the toast stands where 0.6's bottom row put it");
}

// 3. hud.js against no cluster-render: starts, logs, never throws; settings changes apply; status is a string;
//    the settings 0.6 left behind ('toast', 'test') read as On
{
    const s = settings({ hud: 'toast' });
    const ctx = { settings: s, log: log, spec: spec, dataDir: require('os').tmpdir() };
    const hud = Hud.start(ctx, { hidden: () => '' });
    ok(typeof hud.status() === 'string' && !/off/i.test(hud.status()), "'toast' is on: " + hud.status());
    const r = hud.rect(); ok(r.w === Draw.IW && r.h === Draw.IH && r.x === 120 && r.y === 152, 'reference box ' + JSON.stringify(r));
    const tr = hud.toastRect(); ok(tr.x === 120 + 140 && tr.y === 152 + 86 && tr.w === 420, 'toast in the scene ' + JSON.stringify(tr));
    s.set('toastPos', 'top'); ok(hud.toastRect().y === 152, 'toast at the top');
    s.set('hud', 'off'); ok(hud.status() === 'HUD off', 'off'); s.set('hud', 'test'); ok(hud.status() !== 'HUD off', "'test' is on"); s.set('hud', 'on');
    hud.stop();
}

// 3b. the toast and media.js: a change shows, a repeat does not, the first track at start does not, the file source does;
//     Vietnamese titles draw from the app's own atlases; the state machine runs in -> hold -> out -> gone
{
    const Toast = require(path.join(APP, 'toast'));
    const Media = require(path.join(APP, 'media'));
    const s = settings({ toastSeconds: 3 });
    const t = new Toast(s);
    ok(!t.state(), 'no toast at start');
    ok(t.show({ title: 'Nơi Này Có Anh', artist: 'Sơn Tùng M-TP', source: 'test' }), 'show returns true');
    const t0 = t.cur.t0;
    ok(t.state(t0 + 100).stage === 'in' && t.state(t0 + 1000).stage === 'hold', 'in then hold');
    const out = t.state(t0 + Toast.IN_MS + 3000 + 400);
    ok(out && out.stage === 'out' && out.opacity > 0.4 && out.opacity < 0.6, 'fading at half: ' + (out && out.opacity));
    ok(t.state(t0 + Toast.IN_MS + 3000 + Toast.OUT_MS + 10) === null && !t.cur, 'gone after the fade');
    s.set('toast', 'off'); ok(!t.show({ title: 'x' }), 'off: show refused'); s.set('toast', 'on');
    // drawing: Vietnamese and plain, every palette, long titles ellipsized
    const cv = new Canvas(Toast.TW, Toast.TH);
    ['white'].forEach((pal) => {
        Toast.draw(cv, { title: 'Nơi Này Có Anh', artist: 'Sơn Tùng M-TP' }, pal);
        let nz = 0; for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i]) nz++;
        ok(nz > 500, 'Vietnamese toast drew pixels in ' + pal + ': ' + nz);
        Toast.draw(cv, { title: 'A very long title that cannot possibly fit on the glass in one line at all', artist: '' }, pal);
        Toast.draw(cv, { title: 'Chúng Ta Của Hiện Tại — một tiêu đề rất dài để thử dấu ba chấm', artist: 'Sơn Tùng M-TP' }, pal);
    });
    ok(Toast.textWidth(cv, 'Nơi Này Có Anh', 24, 'bold') > Toast.textWidth(cv, 'Nơi', 24, 'bold'), 'Vietnamese width measured');
    // media: a stubbed bus with one candidate, and the file
    const got = [];
    const handlers = {};
    const dir = require('os').tmpdir();
    const spec2 = JSON.parse(JSON.stringify(spec));
    spec2.config.media.candidates = [{ iface: 'test.Media', field: 'nowPlaying', title: 'meta.title', artist: 'meta.artist' }];
    const ctx = { log: log, spec: spec2, dataDir: dir, settings: settings(), signals: { watch: (iface, inst, h) => { handlers[iface] = h; return Promise.resolve({ available: true }); } } };
    try { require('fs').unlinkSync(path.join(dir, 'nowplaying.json')); } catch (e) { /* none */ }
    const m = new Media(ctx);
    m.onChange((it) => got.push(it.title + '|' + it.artist + '|' + it.source));
    ok(handlers['test.Media'] && handlers['test.Media'].nowPlaying, 'candidate watched');
    handlers['test.Media'].nowPlaying({ meta: { title: 'First', artist: 'A' } });
    ok(got.length === 0, 'the first track at start is not a change');
    handlers['test.Media'].nowPlaying({ meta: { title: 'First', artist: 'A' } });
    handlers['test.Media'].nowPlaying({ meta: { title: 'Second', artist: 'B' } });
    handlers['test.Media'].nowPlaying({ meta: { title: '  Second ', artist: 'B' } });
    handlers['test.Media'].nowPlaying({ meta: { title: '', artist: '' } });
    ok(got.length === 1 && got[0] === 'Second|B|Media', 'one change seen: ' + JSON.stringify(got));
    require('fs').writeFileSync(path.join(dir, 'nowplaying.json'), JSON.stringify({ title: 'Từ file', artist: 'SSH' }));
    setTimeout(() => { ok(got.length === 2 && got[1] === 'Từ file|SSH|file', 'the file source: ' + JSON.stringify(got)); }, 1300);
}

// 5. the page preview: draw.js and toast.js drawn into a record.js Recorder (the app's page) through
//    pageview.js, as on the car (the Store's mgu-render draws no pixel images), then played back to a Canvas
{
    const { Recorder, play } = require(path.join(APP, 'kit', 'record'));
    const { PageView } = require(path.join(APP, 'pageview'));
    const Toast = require(path.join(APP, 'toast'));
    const rec = new Recorder(1920, 720, { textScale: 1 });
    rec.reset();
    Draw.signIcon(new PageView(rec, 40, 60, 1.7, 80, 80), 'left', 40, 40, 72);
    rec.alpha(0.5);
    Toast.draw(new PageView(rec, 40, 500, 1.7, Toast.TW, Toast.TH), { title: 'Plain title', artist: 'Artist' }, 'white');
    Toast.draw(new PageView(rec, 40, 600, 1.7, Toast.TW, Toast.TH), { title: 'Nơi Này Có Anh', artist: 'Sơn Tùng M-TP' }, 'white');
    rec.alpha(1);
    const back = new Canvas(1920, 720);
    play(rec.words(), back);
    let nz = 0; for (let i = 3; i < back.d.length; i += 4) if (back.d[i]) nz++;
    ok(nz > 5000, 'page preview played back to pixels: ' + nz);
    ok(rec.n > 100, 'page preview recorded words: ' + rec.n);
}


// 7. media.js: the three candidate shapes of the X3's catalog -> { title, artist, album }
{
    const Media = require(path.join(APP, 'media'));
    const cands = spec.config.media.candidates;
    const hmi = cands.find((c) => /HmiMediaState/.test(c.iface)), mp = cands.find((c) => /MediaPlayer/.test(c.iface));
    ok(hmi && hmi.lines && mp && mp.keyed, 'app.json has the HmiMediaState and MediaPlayer candidates');
    let r = Media.extract({ sink: 'FRONT', uiType: 'TWO_LINES', firstLineText: 'Nơi Này Có Anh', firstLineType: 'TITLE', secondLineText: 'Sơn Tùng M-TP', secondLineType: 'ARTIST' }, hmi);
    ok(r.title === 'Nơi Này Có Anh' && r.artist === 'Sơn Tùng M-TP', 'HmiMediaState by line type (names): ' + JSON.stringify(r));
    r = Media.extract({ firstLineText: 'The Weeknd', firstLineType: 1, secondLineText: 'Blinding Lights', secondLineType: 3 }, hmi);
    ok(r.title === 'Blinding Lights' && r.artist === 'The Weeknd', 'HmiMediaState by line type (numbers, swapped): ' + JSON.stringify(r));
    r = Media.extract({ firstLineText: 'Untagged', firstLineType: 'UNDEFINED', secondLineText: 'Someone', secondLineType: 0 }, hmi);
    ok(r.title === 'Untagged' && r.artist === 'Someone', 'HmiMediaState untagged falls back to line order: ' + JSON.stringify(r));
    r = Media.extract([{ key: 'ITEM_ID', value: 7 }, { key: 'TITLE', value: 'Levitating' }, { key: 'ARTIST', value: { Utf16D: 'Dua Lipa' } }, { key: 7, value: 'Future Nostalgia' }], mp);
    ok(r.title === 'Levitating' && r.artist === 'Dua Lipa' && r.album === 'Future Nostalgia', 'MediaPlayer keyed array (names, numbers, wrapped union): ' + JSON.stringify(r));
    r = Media.extract({ meta: { title: 'T', artist: 'A' } }, { title: 'meta.title', artist: 'meta.artist' });
    ok(r.title === 'T' && r.artist === 'A', 'plain dotted paths still work');
    ok(Media.extract(null, hmi).title === undefined && Media.extract({}, mp).title === undefined, 'empty events give nothing');
}

// 8. media.js with two live sources as on the X3: the HMI's untitled artist line first, MediaPlayer's full
//    metadata 0.5 s later -> one toast, with the title; an untitled item alone still shows after its wait.
//    (Each Media gets its own handler map: until 0.3.0 they shared one and the final exit at 1.6 s came before
//    these 2.2 s checks ran, so the section never actually asserted.)
{
    const Media = require(path.join(APP, 'media'));
    const dir8 = path.join(require('os').tmpdir(), 'hudw-selftest-8'); require('fs').mkdirSync(dir8, { recursive: true });
    try { require('fs').unlinkSync(path.join(dir8, 'nowplaying.json')); } catch (e) { /* none */ }
    const mk = () => { const h = {}; const ctx = { log: log, spec: spec, dataDir: dir8, settings: settings({ toastAtStart: true }), signals: { watch: (iface, inst, hh) => { h[iface.split('.').pop()] = hh; return Promise.resolve({}); } } }; return { m: new Media(ctx), h: h }; };
    const a = mk(), got = [];
    a.m.onChange((it) => got.push(it.title + '|' + it.artist + '|' + it.source));
    a.h.HmiMediaState.playerMetadata({ firstLineText: 'p h o n g', firstLineType: 'ARTIST', secondLineText: 'Album ko x/đ', secondLineType: 'ALBUM' });
    setTimeout(() => a.h.MediaPlayer.currentItemMetadata([{ key: 'ARTIST', value: { stringValue: 'p h o n g 🌙' } }, { key: 'TITLE', value: { stringValue: 'Không Môn Đăng Hộ Đối' } }]), 300);
    setTimeout(() => a.h.HmiMediaState.playerMetadata({ firstLineText: 'p h o n g', firstLineType: 'ARTIST', secondLineText: 'x', secondLineType: 'ALBUM' }), 900);   // the HMI redraws: ignored
    setTimeout(() => {
        ok(got.length === 1 && got[0] === 'Không Môn Đăng Hộ Đối|p h o n g|MediaPlayer/CarPlayMedia', 'two sources -> one titled toast, emoji dropped: ' + JSON.stringify(got));
    }, 2200);
    const b = mk(), got2 = [];
    b.m.onChange((it) => got2.push(it.title + '|' + it.artist));
    b.h.HmiMediaState.playerMetadata({ firstLineText: 'Radio Artist', firstLineType: 'ARTIST', secondLineText: '', secondLineType: 'UNDEFINED' });
    setTimeout(() => ok(got2.length === 1 && got2[0] === '|Radio Artist', 'untitled alone shows after the wait: ' + JSON.stringify(got2)), 2200);
}

// 8b. mediawatch.js: the X3's break of 2026-11-12 replayed - CarPlay selected and playing, a titled track (OK), then
//     currentItemMetadata [] while the time still moves -> HEALTH LOST after 5 s with a snapshot in media.log and the
//     app log; a titled track again -> HEALTH OK. Merged handlers call both sides; the radio (another source) is idle,
//     not LOST; the carplay pid and the Wi-Fi phones come from /proc; phone.js serves media.log as file=media.
{
    const fs = require('fs'), os = require('os');
    const MediaWatch = require(path.join(APP, 'mediawatch'));
    const Phone = require(path.join(APP, 'phone'));
    const dir = path.join(os.tmpdir(), 'hudw-selftest-8b'); fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(path.join(dir, 'proc', '812'), { recursive: true });
    fs.writeFileSync(path.join(dir, 'proc', '812', 'comm'), 'carplay\n');
    fs.writeFileSync(path.join(dir, 'arp'), 'IP address       HW type     Flags       HW address            Mask     Device\n172.16.222.105   0x1         0x2         aa:bb:cc:dd:ee:ff     *        wlan_bridge\n');
    // merge: both sides run, a throwing first side does not stop the second
    const seen = [];
    const mg = MediaWatch.merge({ a: (v) => { seen.push('base' + v); throw new Error('x'); } }, { a: (v) => seen.push('extra' + v), b: (v) => seen.push('b' + v) });
    try { mg.a(1); } catch (e) { /* the base's own error still reaches the caller (signals.js logs it) */ }
    mg.b(2);
    ok(seen.join() === 'base1,extra1,b2', 'merge calls both: ' + seen.join());
    ok(MediaWatch.entriesOf({ selectedEntryId: 0, menuEntries: [{ id: 3, name: 'FM', iconKind: 'FM' }, { id: 7, name: 'Leo’s iPhone', iconKind: 'BLUETOOTH', enabled: false }] }) === '3 FM (FM), 7 Leo’s iPhone (BLUETOOTH, off)', 'entriesOf lists every entry');
    ok(MediaWatch.menuOf({ selectedEntryId: 7, menuEntries: [{ id: 3, name: 'FM', iconKind: 'FM' }, { id: 7, name: 'iPhone của Trịnh', iconKind: 'CARPLAY', enabled: true }] }) === 'iPhone của Trịnh (CARPLAY)', 'menuOf picks the selected entry');
    const infos = [];
    const logm = { info: (m) => infos.push(m), warn() {}, error(m) { fails++; console.log('ERROR logged: ' + m); } };
    const phone = { lastAt: Date.now(), audioInfo: () => 'route CarAudio, other app playing' };
    let clk = Date.now();
    const mw = new MediaWatch({ log: logm, dataDir: dir, spec: spec }, { phone: phone, timer: false, clock: () => clk, proc: path.join(dir, 'proc'), arp: path.join(dir, 'arp') });
    const cp = mw.handlers('cp'), hmi = mw.handlers('hmi'), cpm = mw.handlers('cpm');
    const now = clk;
    hmi.menu({ sink: 'FRONT', selectedEntryId: 7, menuEntries: [{ id: 7, name: 'iPhone', iconKind: 'CARPLAY', enabled: true }] });
    cp.playerState('PLAYER_STATE_PLAY');
    cp.playerCapabilities({ play: 'SUPPORTED', pause: 'AVAILABLE', nextItem: 'AVAILABLE', previousItem: 'AVAILABLE', currentItemMetadata: 'AVAILABLE' });
    cp.thirdPartyMode({ isActive: true, playerName: 'YouTube Music' });
    cp.currentItemMetadata([{ key: 'ARTIST', value: { stringValue: 'Hồ Ngọc Hà' } }, { key: 'TITLE', value: { stringValue: 'Cô Đơn Trên Sofa' } }]);
    cp.currentItemTime({ elapsed: 10, total: 200 });
    mw.tick(now);
    ok(mw.health === 'OK', 'titled track: OK (' + mw.health + ')');
    // the break: metadata [] while the time keeps moving
    cp.currentItemMetadata([]);
    cpm.projectedSpeechActive(true); cpm.projectedSpeechActive(false);
    for (let i = 1; i <= 7; i++) { clk = now + i * 1000; cp.currentItemTime({ elapsed: 10 + i, total: 200 }); mw.tick(clk); }
    ok(mw.health === 'LOST' && mw.lostCount === 1, 'metadata [] while playing: LOST after 5 s (' + mw.health + ')');
    ok(/LOST/.test(mw.status()), 'status says LOST: ' + mw.status());
    ok(infos.some((m) => /media-health: HEALTH LOST #1/.test(m) && /YouTube Music/.test(m) && /CarAudio/.test(m) && /pid 812/.test(m)), 'LOST + snapshot in the app log: ' + infos.join(' / ').slice(0, 300));
    cp.currentItemMetadata([{ key: 'TITLE', value: { stringValue: 'Cưới Thôi' } }]);
    clk = now + 9000; mw.tick(clk);
    ok(mw.health === 'OK' && infos.some((m) => /HEALTH OK: a titled track again after/.test(m)), 'title back: OK (' + mw.health + ')');
    const flaps = (fs.readFileSync(path.join(dir, 'media.log'), 'utf8').match(/Z cp\.time (moving|stalled)/g) || []).length;
    ok(flaps === 1, 'a steadily moving time is logged once while it moves, not on every tick: ' + flaps);
    // another source (the radio), no title, nothing playing on CarPlay: idle, not LOST
    hmi.menu({ sink: 'FRONT', selectedEntryId: 3, menuEntries: [{ id: 3, name: 'FM', iconKind: 'FM' }] });
    cp.playerState('PLAYER_STATE_PAUSE'); cp.currentItemMetadata([]);
    for (let i = 10; i <= 30; i++) { clk = now + i * 1000; mw.tick(clk); }
    ok(mw.health === 'idle' && mw.lostCount === 1, 'the radio: idle, not LOST (' + mw.health + ', ' + mw.lostCount + ')');
    const text = fs.readFileSync(path.join(dir, 'media.log'), 'utf8');
    ['START hud_widgets', 'cp.meta [] (empty)', 'cp.caps next=avail prev=avail', 'cp.app YouTube Music', 'cpm.siri ON', 'hmi.source iPhone (CARPLAY)', 'hmi.entries selected 7: 7 iPhone (CARPLAY)', 'unit.carplay pid 812', 'unit.wifi phones 172.16.222.105', 'phone.audio route CarAudio', 'HEALTH LOST #1', '  snapshot {', '  recent changes:', 'HEALTH OK', 'cp.time moving from 11/200', 'cp.time stalled at 17/200'].forEach((s) =>
        ok(text.indexOf(s) >= 0, 'media.log has "' + s + '"'));
    // a carplay restart is logged as such
    fs.renameSync(path.join(dir, 'proc', '812'), path.join(dir, 'proc', '913')); mw.sysAt = 0; clk = now + 40000; mw.tick(clk);
    ok(/carplay RESTARTED/.test(fs.readFileSync(path.join(dir, 'media.log'), 'utf8')), 'carplay restart logged');
    // phone.js: file=media serves it; the audio field is kept and read back
    Phone.carplayAddress = () => null;
    const pctx = { log: log, dataDir: dir, spec: spec, settings: settings({ phoneLink: 'off' }) };
    const ph = new Phone(pctx);
    const r = ph._log(Phone.parseMessage('GET /log?file=media&grep=health HTTP/1.1\r\nHost: hu\r\n\r\n'), 'test');
    ok(r.code === '200 OK' && /file=media/.test(r.body) && /HEALTH LOST #1/.test(r.body), 'GET /log?file=media: ' + r.body.slice(0, 120));
    ok(ph._take(JSON.stringify({ limit: 50, audio: { route: 'CarAudio', other: true } }), 'test').ok && ph.audioInfo() === 'route CarAudio, other app playing', 'phone audio kept: ' + ph.audioInfo());
    ok(/file=bigmap/.test(ph._log(Phone.parseMessage('GET /log?file=bigmap HTTP/1.1\r\n\r\n'), 't').body), 'GET /log?file=bigmap');
    ok(/file=bimtube/.test(ph._log(Phone.parseMessage('GET /log?file=bimtube HTTP/1.1\r\n\r\n'), 't').body), 'GET /log?file=bimtube');
    ok(/file: app \| prev \| media/.test(ph._log(Phone.parseMessage('GET /log?file=/etc/passwd HTTP/1.1\r\n\r\n'), 't').body), 'only named files');
    ph.stop();
}

// 6. the Vietnamese atlases reach toast.js both from the folder (PC) and from fonts.pack (the car: build.py
//    packs every data folder; 0.1.2 read fonts/*.json directly and lost the accents on the car)
{
    const pack = require(path.join(APP, 'kit', 'pack'));
    const folder = pack.open(path.join(APP, 'fonts'));
    ok(!folder.packed && Array.isArray(folder.json('vn-bold.json').sizes) && Array.isArray(folder.json('vn-label.json').sizes), 'atlases read from the fonts/ folder');
    const os = require('os'), cp = require('child_process');
    const tmp = path.join(os.tmpdir(), 'hudw-selftest-fonts');
    const kitTools = path.join(path.dirname(require.resolve(path.join(APP, 'kit', 'pack'))), '..', 'tools', 'pack_data.py');
    const r = cp.spawnSync('python3', [kitTools, path.join(APP, 'fonts'), tmp + '.pack'], { encoding: 'utf8' });
    if (r.status === 0) {
        const packed = pack.open(tmp);
        ok(packed.packed && Array.isArray(packed.json('vn-bold.json').sizes) && packed.json('vn-bold.json').sizes[0].alpha, 'atlases read from fonts.pack (as on the car)');
        try { require('fs').unlinkSync(tmp + '.pack'); } catch (e) { /* fine */ }
    } else console.log('note: pack_data.py not run (' + (r.stderr || r.error || '').toString().trim().split('\n')[0] + '), packed-atlas check skipped');
}

// 10a. roadsign.js: the phone's sign picture (unpacked, a broken one refused), when it shows, where it goes; the message
// stays under phone.js's line limit and an old-style message still reads.
{
    const RoadSign = require(path.join(APP, 'roadsign')), Phone = require(path.join(APP, 'phone')), zlib = require('zlib'), fs = require('fs');
    const S = 72, idx = Buffer.alloc(S * S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const r = Math.hypot(x - 35.5, y - 35.5); idx[y * S + x] = r > 35 ? 0 : r > 26 ? 1 : 2; }
    const pack = (b) => zlib.deflateRawSync(b).toString('base64');
    const z = pack(Buffer.concat([Buffer.from([3, 0, 0, 0, 0, 255, 0, 0, 255, 255, 255, 255, 255]), idx]));
    const msg = (o) => Phone.normalise(Phone.parseMessage(JSON.stringify(Object.assign({ limit: 60 }, o)))).roadSign;
    const got = msg({ roadSign: { type: 8, group: 'ban', label: 'Cấm rẽ trái', dist: 180, img: { s: S, z: z } } });
    ok(got && got.group === 'ban' && got.dist === 180 && got.img && got.img.s === S, 'road sign: read from the message');
    ok(msg({}) === null && msg({ roadSign: { type: 8 } }) === null && msg({ roadSign: { dist: 5, img: 'x' } }).img === null, 'road sign: none, no distance, no picture');
    const pic = RoadSign.unpack(got.img), at = (x, y) => Array.from(pic.d.slice((y * S + x) * 4, (y * S + x) * 4 + 4)).join();
    ok(pic && at(0, 0) === '0,0,0,0' && at(36, 3) === '255,0,0,255' && at(36, 36) === '255,255,255,255', 'road sign: the picture unpacks');
    const bad = [{ s: S, z: 'AAAA' }, { s: S, z: z.slice(0, -40) }, { s: 71, z: z }, { s: 4000, z: z }, { s: S, z: 'A'.repeat(5000) }, { s: S, z: pack(Buffer.concat([Buffer.from([1, 0, 0, 0, 0]), idx])) }, null];
    ok(bad.every((b) => RoadSign.unpack(b) === null), 'road sign: a broken picture is refused, not thrown');

    let v = got; const t = 1000000, sR = settings(), rs = new RoadSign(sR, () => v);
    ok(rs.state(t) && /180 m$/.test(rs.state(t).key), 'road sign: shows with its distance');
    v = Object.assign({}, got, { dist: 301 }); ok(rs.state(t) === null, 'road sign: not from further than 300 m');
    sR.set('roadSignFrom', 600); ok(rs.state(t) !== null, 'road sign: from 600 m when set so');
    sR.set('roadSign', false); ok(rs.state(t) === null, 'road sign: the switch hides it'); sR.set('roadSign', true);
    v = null; ok(rs.state(t) === null, 'road sign: none ahead, none shown');
    ok(rs.test(t).type === 8 && rs.state(t + 10000).sign.dist === 100 && rs.state(t + 20001) === null, 'road sign: the test closes in and ends');

    const LimitSign = require(path.join(APP, 'limitsign')), l = LimitSign.rect(settings());
    const boxes = (o) => RoadSign.rect(settings(o)), hit = (a, b) => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
    const spec10 = JSON.parse(fs.readFileSync(path.join(APP, 'app.json'), 'utf8')), opts = (k) => spec10.settings.filter((s) => s.key === k)[0];
    ok(opts('roadSignPos').options.map((o) => o[0]).join() === Object.keys(RoadSign.PLACES).join(), 'road sign: the settings offer every place');
    Object.keys(RoadSign.PLACES).forEach((pos) => opts('roadSignSize').steps.forEach((size) => ['below', 'right', 'off'].forEach((dist) => {
        const o = { roadSignPos: pos, roadSignSize: size, roadSignDist: dist }, r = boxes(o), name = pos + ' ' + size + ' ' + dist + ' ' + JSON.stringify(r);
        ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 800 && r.y + r.h <= 480, 'road sign in the scene: ' + name);
        if (/^limit/.test(pos) && !(pos === 'limitLeft' && r.x === 0)) ok(!hit(r, l), 'road sign clear of the limit sign: ' + name);
        const cv = RoadSign.draw(new Canvas(r.w, r.h), got, settings(o)); let lit = 0;
        for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i] > 128) lit++;
        ok(lit > size * size * 0.7, 'road sign drawn: ' + name + ' ' + lit);
        RoadSign.TESTS.forEach((s) => RoadSign.draw(new Canvas(r.w, r.h), Object.assign({ dist: 90 }, s), settings(o)));
    })));
    const r0 = boxes({}), r1 = boxes({ roadSignX: 40, roadSignY: -20 }); ok(r1.x === r0.x + 40 && r1.y === r0.y - 20, 'road sign: the offsets move it');
}

// 10b. limitsign.js: when the sign is due (alert / always / off), a short drop-out of the limit is no change, the
//      over-limit blink, the picture (red ring, white disc, black number) and its place left of BMW's speed
{
    const LimitSign = require(path.join(APP, 'limitsign'));
    const v = { limit: null, speed: 0 };
    const sS = settings();
    const sg = new LimitSign(sS, () => v);
    let t = 1000000;
    ok(sg.state(t) === null, 'sign: no limit, no sign');
    v.limit = 60; const a = sg.state(t);
    ok(a && a.limit === 60 && !a.over && a.opacity === 1, 'sign: a new limit shows (alert is the default): ' + JSON.stringify(a));
    ok(sg.state(t + 4900) !== null && sg.state(t + 5100) === null, 'sign: alert shows limitSignSecs (5 s) after the change');
    v.limit = null; sg.state(t + 6000); v.limit = 60; ok(sg.state(t + 9000) === null, 'sign: the same limit back after a short drop-out is no change');
    v.limit = 80; ok(sg.state(t + 10000) && sg.state(t + 10000).limit === 80, 'sign: a different limit shows again');
    v.speed = 83; ok(sg.state(t + 16000) === null, 'sign: 3 over is not too fast (limitSignOver 3)');
    v.speed = 84; const o1 = sg.state(t + 16000), o2 = sg.state(t + 16500);
    ok(o1 && o1.over && o2 && o2.over && o1.opacity !== o2.opacity, 'sign: too fast shows and blinks: ' + o1.opacity + '/' + o2.opacity);
    v.speed = 70; ok(sg.state(t + 18900) !== null && sg.state(t + 19600) === null, 'sign: stays 3 s after slowing down');
    sS.set('limitSignMode', 'always'); ok(sg.state(t + 30000) && sg.state(t + 30000).limit === 80, 'sign: always');
    sS.set('limitSign', false); v.limit = 50; ok(sg.state(t + 31000) === null && sg.mode() === 'off', 'sign: the on / off switch, whatever the mode');
    sS.set('limitSign', true); sS.set('limitSignMode', 'alert'); ok(sg.state(t + 31100) !== null, 'sign: a change while off still counts when it is turned back on');
    v.limit = null; const tl = sg.test(t + 32000); const ts1 = sg.state(t + 32000);
    ok(tl === 50 && ts1 && ts1.limit === 50 && sg.testing(t + 32000), 'sign: the test button shows a made-up limit with no phone: ' + JSON.stringify(ts1));
    ok(sg.test(t + 33000) === 60 && sg.state(t + 33000).limit === 60, 'sign: the next press, the next limit');
    ok(sg.state(t + 53001) === null && !sg.testing(t + 53001), 'sign: the test ends after 20 s');
    v.limit = 300; ok(sg.state(t + 60000) === null, 'sign: an impossible limit is ignored');
    const r = LimitSign.rect(sS);
    ok(r.w === 52 && r.x + r.w === 230 && Math.abs(r.y + r.h / 2 - 358) <= 1, 'sign rect left of the speed: ' + JSON.stringify(r));
    sS.set('limitSignX', -20); sS.set('limitSignSize', 60);
    const r2 = LimitSign.rect(sS); ok(r2.w === 60 && r2.x + r2.w === 210, 'sign rect moved / sized: ' + JSON.stringify(r2));
    [60, 120].forEach((lim) => {
        const cv = LimitSign.draw(new Canvas(52, 52), lim, 52), px = (x, y) => Array.from(cv.d.slice((y * 52 + x) * 4, (y * 52 + x) * 4 + 4));
        const ring = px(26, 2), disc = px(26, 10), corner = px(1, 1);
        ok(ring[0] > 200 && ring[1] < 80 && ring[3] > 200, 'sign ' + lim + ': red ring ' + ring);
        ok(disc[0] > 240 && disc[1] > 240 && disc[2] > 240, 'sign ' + lim + ': white disc ' + disc);
        ok(corner[3] === 0, 'sign ' + lim + ': outside the circle is see-through');
        let dark = 0; for (let y = 16; y < 36; y++) for (let x = 12; x < 40; x++) { const p = px(x, y); if (p[3] > 200 && p[0] < 60) dark++; }
        ok(dark > 40, 'sign ' + lim + ': a black number in the middle (' + dark + ' px)');
    });
}

// 10c. navcard.js: the phone's next manoeuvre as a card right of BMW's speed: the distance words, when it shows (on /
//      off, no guidance, the test), every arrow drawn lit, and phone.js taking the message's nav and limitGuess
{
    const NavCard = require(path.join(APP, 'navcard'));
    const Phone = require(path.join(APP, 'phone'));
    ok(NavCard.distText(43) === '40 m' && NavCard.distText(287) === '290 m' && NavCard.distText(612) === '600 m' && NavCard.distText(960) === '1,0 km' &&
        NavCard.distText(1830) === '1,8 km' && NavCard.distText(12500) === '13 km', 'nav: distance words');
    let nav = null;
    const sN = settings();
    const nc = new NavCard(sN, () => nav);
    let t = 2000000;
    ok(nc.state(t) === null, 'nav: no guidance, no card');
    nav = { type: 'turn', dir: 'left', dist: 420, road: 'Phố Huế', exit: null };
    const a = nc.state(t); ok(a && a.key === 'turn|left||400 m|Phố Huế#cardwhite', 'nav: a manoeuvre shows: ' + (a && a.key));
    nav.dist = 418; ok(nc.state(t).key === a.key, 'nav: a few metres closer, the same picture (no redraw)');
    sN.set('navCard', false); ok(nc.state(t) === null, 'nav: the switch hides it'); sN.set('navCard', true);
    nav = null; const tt = nc.test(t); ok(tt && nc.state(t + 1000) && nc.testing(t + 1000), 'nav: the test card shows with no phone');
    ok(nc.state(t + 31000) === null, 'nav: the test ends after 30 s');
    const r = NavCard.rect(sN); ok(r.x === 372 && r.h === 72 && r.w === 252 && Math.abs(r.y + r.h / 2 - 358) <= 1, 'nav rect right of the speed: ' + JSON.stringify(r));
    const kinds = {};
    NavCard.TESTS.concat([{ type: 'turn', dir: 'sharp right' }, { type: 'turn', dir: 'slight left' }, { type: 'continue', dir: 'straight' }, { type: 'roundabout', dir: 'uturn', exit: 4 }]).forEach((n) => {
        const cv = NavCard.draw(new Canvas(r.w, r.h), Object.assign({ dist: 150 }, n), r.w, r.h);
        let lit = 0; for (let y = 0; y < r.h; y++) for (let x = 0; x < r.h; x++) { const i = (y * r.w + x) * 4; if (cv.d[i + 3] > 200 && cv.d[i] > 200) lit++; }
        kinds[NavCard.arrowKind(n)] = 1;
        ok(lit > 150, 'nav: the ' + n.type + ' ' + (n.dir || '') + ' arrow is drawn (' + lit + ' px)');
    });
    // every style x colour draws a lit arrow; every place keeps every style inside the glass (hud.js GLASS: x 120..800, y 110..410)
    Object.keys(NavCard.STYLES).forEach((style) => Object.keys(NavCard.COLORS).forEach((color) => {
        const sS2 = settings({ navStyle: style, navColor: color }), rr = NavCard.rect(sS2);
        const cv = NavCard.draw(new Canvas(rr.w, rr.h), { type: 'roundabout', dir: 'left', exit: 3, dist: 80, road: 'Quốc lộ 3' }, rr.w, rr.h, NavCard.look(sS2));
        let lit = 0; for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i] > 200 && (cv.d[i - 3] > 150 || cv.d[i - 2] > 150)) lit++;
        ok(lit > 300, 'nav style ' + style + ' / ' + color + ' draws (' + lit + ' px)');
        Object.keys(NavCard.PLACES).forEach((pos) => {
            const r3 = NavCard.rect(settings({ navStyle: style, navPos: pos }));
            ok(r3.x >= 120 && r3.y >= 110 && r3.x + r3.w <= 800 && r3.y + r3.h <= 410, 'nav ' + style + ' at ' + pos + ' inside the glass: ' + JSON.stringify(r3));
        });
    }));
    const sOut = settings({ navStyle: 'outline' }); nav = { type: 'turn', dir: 'right', dist: 500, road: '' };
    const ko = new NavCard(sOut, () => nav).state(t); ok(ko && /#outlinewhite$/.test(ko.key), 'nav: the look is in the key (a style change redraws)');
    ok(Object.keys(kinds).length >= 8, 'nav: arrow kinds ' + Object.keys(kinds).join(', '));
    const m = Phone.normalise(Phone.parseMessage(JSON.stringify({ limit: 60, limitGuess: true, nav: { type: 'roundabout', dir: 'right', dist: 230, road: 'QL.3', exit: 2 } })));
    ok(m.nav && m.nav.exit === 2 && m.nav.dist === 230 && m.limitGuess === true, 'nav: phone.js takes nav and limitGuess: ' + JSON.stringify(m));
    ok(Phone.normalise(Phone.parseMessage(JSON.stringify({ limit: 60 }))).nav === null, 'nav: a message without nav clears it');
    ok(Phone.normalise(Phone.parseMessage(JSON.stringify({ nav: { type: 'turn' } }))).nav === null, 'nav: no distance, no card');
    const LimitSign = require(path.join(APP, 'limitsign'));
    const lv = { limit: 50, speed: 70, guess: true }, lsg = new LimitSign(settings(), () => lv);
    const g = lsg.state(t); ok(g && !g.over, 'sign: a guessed limit shows but is never too fast');
}

// 10d. navdiagram.js: the junction of the next manoeuvre in its last 400 m (CarPilot's nav.jn): phone.js reads it
//      (decimetres, caps, junk refused), which picture (B cross, C roundabout, E lanes), the card's state and place,
//      every made-up junction drawn with the way lit, the car moving it, and the small card further out
{
    const NavCard = require(path.join(APP, 'navcard'));
    const ND = NavCard.Diagram;
    const Phone = require(path.join(APP, 'phone'));
    const wire = { r: 40, back: 40, seg: [[0, -400, 0, 400, 1], [-400, 0, 400, 0, 1], [0, 0, -200, -250, 0], 'x', [1, 2]], route: [[0, -400], [0, 0], [400, 0]], lanes: [3, 1, 5], pref: [0, 0, 1] };
    const pm = Phone.normalise(Phone.parseMessage(JSON.stringify({ nav: { type: 'turn', dir: 'right', dist: 120, jn: wire } })));
    const j = pm.nav && pm.nav.jn;
    ok(j && j.r === 40 && j.seg.length === 3 && j.seg[0][1] === -40 && j.route[2][0] === 40 && j.lanes.length === 3 && j.pref[2] === true, 'diagram: phone.js reads the junction in metres: ' + JSON.stringify(j).slice(0, 160));
    ok(Phone.normalise({ nav: { type: 'turn', dist: 50, jn: { r: 40, back: 40, route: [[0, 0]] } } }).nav.jn === null, 'diagram: a route of one point is refused');
    ok(Phone.normalise({ nav: { type: 'turn', dist: 50, jn: { r: 40, back: 40, route: [[0, 0], [0, 10]], lanes: [1, 1], pref: [0, 0] } } }).nav.jn.lanes === null, 'diagram: lanes with none to take are dropped');
    const big = { r: 40, back: 40, route: [[0, 0], [0, 10]], seg: Array.from({ length: 2000 }, () => [0, 0, 10, 10, 0]) };
    ok(Phone.normalise({ nav: { type: 'turn', dist: 50, jn: big } }).nav.jn.seg.length === 400, 'diagram: road pieces capped at 400');
    const n0 = { type: 'turn', dir: 'right', dist: 250, road: 'Lê Duẩn', jn: ND.demo('cross') };
    ok(ND.show(n0) && ND.mode(n0) === 'cross', 'diagram: a turn within 400 m with a junction is B');
    ok(!ND.show(Object.assign({}, n0, { dist: 420 })) && !ND.show(Object.assign({}, n0, { jn: null })) && !ND.show(Object.assign({}, n0, { type: 'arrive' })), 'diagram: not further out, not without a junction, not for an arrival');
    ok(ND.mode({ type: 'roundabout', dir: 'left', exit: 3, dist: 100, jn: ND.demo('round') }) === 'round', 'diagram: a roundabout is C');
    ok(ND.mode({ type: 'turn', dir: 'slight right', dist: 100, jn: ND.demo('fork') }) === 'lanes', 'diagram: bearing off with lanes known is E');
    ok(ND.mode({ type: 'turn', dir: 'slight right', dist: 100, jn: ND.demo('left') }) === 'cross', 'diagram: bearing off without lanes stays B');
    const sD = settings(); let nav = n0;
    const card = new NavCard(sD, () => nav), t = 3000000;
    const st = card.state(t); ok(st && st.diagram && /^jn\|cross/.test(st.key), 'diagram: the card state says diagram: ' + (st && st.key));
    nav = Object.assign({}, n0, { dist: 240 }); ok(card.state(t).key !== st.key, 'diagram: the car 10 m on redraws it');
    nav = Object.assign({}, n0, { dist: 900 }); const far = card.state(t); ok(far && !far.diagram, 'diagram: at 900 m the small card');
    nav = Object.assign({}, n0, { dist: 300, at: t - 1000, kmh: 36 }); ok(Math.abs(card.state(t).nav.dist - 290) < 0.5, 'diagram: between messages the car goes on at its speed');
    sD.set('navDiagram', false); nav = n0; ok(!card.state(t).diagram, 'diagram: the switch keeps the small card'); sD.set('navDiagram', true);
    const r = NavCard.rect(sD, st); ok(r.x >= 120 && r.y >= 110 && r.x + r.w <= 800 && r.y + r.h <= 410 && r.x > 346, 'diagram: in the glass, right of BMW\'s speed: ' + JSON.stringify(r));
    ok(r.w === 300, 'diagram: 300 px wide by default');
    [240, 520].forEach((w) => { const rr = NavCard.rect(settings({ navDiagSize: w }), st); ok(rr.w === w && rr.y + rr.h <= 410, 'diagram: ' + w + ' px wide fits: ' + JSON.stringify(rr)); });
    [['cross', { type: 'turn', dir: 'right' }], ['left', { type: 'turn', dir: 'left' }], ['round', { type: 'roundabout', dir: 'sharp left', exit: 3 }], ['fork', { type: 'turn', dir: 'slight right' }]].forEach(([k, n]) => {
        [250, 60].forEach((d) => {
            const nn = Object.assign({ dist: d, road: 'Hoàng Văn Thụ', jn: ND.demo(k) }, n);
            const cv = NavCard.draw(new Canvas(r.w, r.h), nn, r.w, r.h, NavCard.look(sD), true);
            let lit = 0; for (let i = 3; i < cv.d.length; i += 4) if (cv.d[i] > 200 && cv.d[i - 1] > 200 && cv.d[i - 3] < 80) lit++;     // cyan: the way
            ok(lit > 400, 'diagram: ' + k + ' at ' + d + ' m draws the way (' + lit + ' px)');
        });
    });
}

// 11. phone.js and position.js: messages parsed (JSON line, HTTP POST, GET query), the code checked, fields go
//     stale, a real listener on 127.0.0.1 takes both wire forms; the position probe's fix
{
    const Phone = require(path.join(APP, 'phone'));
    const Position = require(path.join(APP, 'position'));
    const tok = 'ABC234';
    const good = Phone.parseMessage(JSON.stringify({ t: tok, limit: 60, speed: 58, cam: { dist: 350, limit: 60 } }));
    ok(good.limit === 60 && good.cam.dist === 350, 'JSON line parsed');
    const post = Phone.parseMessage('POST /hud HTTP/1.1\r\nHost: x\r\nX-Token: ' + tok + '\r\nContent-Length: 12\r\n\r\n{"limit":80}');
    ok(post.http && post.t === tok && post.limit === 80, 'HTTP POST parsed: ' + JSON.stringify(post));
    const getq = Phone.parseMessage('GET /?t=' + tok + '&limit=50&speed=47&cam_dist=120&cam_limit=50 HTTP/1.1\r\nHost: x\r\n\r\n');
    ok(getq.t === tok && Number(getq.limit) === 50 && Number(getq.cam.dist) === 120, 'GET query parsed');
    ok(Phone.parseMessage('nonsense').error, 'bad text rejected');
    const n = Phone.normalise({ limit: '60', speed: '58.4', lat: '21.03', lon: '105.83', cam: { dist: '350', limit: '60', type: 'speed' } });
    ok(n.limit === 60 && n.gps.speed === 58.4 && n.cam.dist === 350 && n.cam.type === 'speed', 'normalised: ' + JSON.stringify(n));
    // LIMIT / CAMERA readouts
    // the listener, for real, on the loopback
    const dir = require('os').tmpdir();
    try { require('fs').unlinkSync(path.join(dir, 'phone-token.txt')); } catch (e) { /* */ }
    Phone.carplayAddress = () => '127.0.0.1';
    // no code needed by default (0.3.3): a message and a log request without one are taken; with phoneCode on they are not
    {
        const s0 = settings({ phoneLink: 'off' });
        const p0 = new Phone({ log: log, settings: s0, dataDir: dir, spec: spec });
        ok(p0._take(JSON.stringify({ limit: 70 }), 'test').ok && p0.fields().limit === 70, 'no code needed by default: message taken');
        ok(p0._log(Phone.parseMessage('GET /log HTTP/1.1\r\nHost: hu\r\n\r\n'), 'test').code === '200 OK', 'no code needed by default: log given');
        s0.set('phoneCode', 'on');
        ok(!p0._take(JSON.stringify({ limit: 90 }), 'test').ok && p0.fields().limit === 70, 'phoneCode on: message without the code refused');
        ok(p0._take(JSON.stringify({ t: p0.token, limit: 90 }), 'test').ok, 'phoneCode on: message with the code taken');
        ok(!/code/.test(new Phone({ log: log, settings: settings({ phoneLink: 'off' }), dataDir: dir, spec: spec }).status()), 'status');
    }
    const sP = settings({ phoneLink: 'on', phonePort: '9877', phoneCode: 'on' });
    {
        // CarPilot and Halo HUD at once (X3, 2026-12-28: the guidance came and went every second)
        const p2 = new Phone({ log: log, settings: settings({ phoneLink: 'off' }), dataDir: dir, spec: spec });
        const pilot = (o) => p2._take(JSON.stringify(Object.assign({ src: 'carpilot', limit: 60, nav: { type: 'turn', dir: 'right', dist: 200 } }, o)), 'test');
        const halo = (o) => p2._take(JSON.stringify(Object.assign({ limit: 50, roadSign: { type: 1, group: 'ban', label: 'x', dist: 90 } }, o)), 'test');
        const written = []; p2.share.write = (limit, guess, sign, nav) => { written.push([limit, !!sign, !!nav].join()); return true; };
        for (let i = 0; i < 3; i++) { pilot(); halo(); const f = p2.fields(); ok(f.nav && f.nav.dist === 200 && f.limit === 60 && f.roadSign, 'two apps: guidance and limit from CarPilot, the sign from Halo HUD'); }
        ok(written.slice(1).every((x) => x === '60,true,true'), 'two apps: Big Map gets the same after every message: ' + written.join(' '));
        pilot({ limit: undefined }); ok(p2.fields().limit === 50, 'two apps: Halo HUD\'s limit where CarPilot has none');
        pilot({ nav: undefined }); halo(); ok(!p2.fields().nav, 'two apps: guidance over, the card goes');
        pilot(); p2.from.pilot.at -= Phone.STALE_MS + 1; halo(); ok(!p2.fields().nav && p2.fields().limit === 50, 'two apps: CarPilot silent, Halo HUD alone');
    }
    const ph = new Phone({ log: log, settings: sP, dataDir: dir, spec: spec });
    ok(/^[A-Z2-9]{6}$/.test(ph.token), 'token made: ' + ph.token);
    const net = require('net');
    setTimeout(() => {
        ok(ph.server && ph.port === 9877, 'listening: ' + ph.status());
        // a JSON line with a wrong code: dropped; then the right one
        const c = net.connect(9877, '127.0.0.1', () => {
            c.write(JSON.stringify({ t: 'WRONG1', limit: 99 }) + '\n');
        });
        c.on('close', () => {
            ok(!ph.last, 'wrong code: nothing taken, connection dropped');
            const c2 = net.connect(9877, '127.0.0.1', () => c2.write(JSON.stringify({ t: ph.token.toLowerCase(), limit: 60, speed: 58, cam: { dist: 400, limit: 60 } }) + '\n'));
            setTimeout(() => {
                const f = ph.fields();
                ok(f.limit === 60 && f.cam && f.cam.dist === 400 && f.gps && f.gps.speed === 58, 'JSON line taken (code case-insensitive): ' + JSON.stringify(f));
                c2.end();
                // an HTTP POST on a fresh connection, then a GET with the query form
                const body = JSON.stringify({ t: ph.token, limit: 80 });
                const c3 = net.connect(9877, '127.0.0.1', () => c3.write('POST /hud HTTP/1.1\r\nHost: hu\r\nContent-Type: application/json\r\nContent-Length: ' + body.length + '\r\n\r\n' + body));
                let resp = '';
                c3.on('data', (d) => { resp += d; });
                c3.on('close', () => {
                    ok(/^HTTP\/1.1 200/.test(resp) && /"ok":true/.test(resp), 'HTTP POST answered 200: ' + resp.split('\r\n')[0]);
                    const f2 = ph.fields();
                    ok(f2.limit === 80 && !f2.cam, 'POST took the limit; no cam field in it -> camera cleared: ' + JSON.stringify(f2));
                    const c4 = net.connect(9877, '127.0.0.1', () => c4.write('GET /?t=' + ph.token + '&limit=50&speed=49 HTTP/1.1\r\nHost: hu\r\n\r\n'));
                    let r4 = '';
                    c4.on('data', (d) => { r4 += d; });
                    c4.on('close', () => {
                        ok(/200/.test(r4) && ph.fields().limit === 50, 'GET query taken: ' + ph.fields().limit);
                        // GET /log over the socket: text/plain, the header line first
                        const c6 = net.connect(9877, '127.0.0.1', () => c6.write('GET /log?t=' + ph.token + '&lines=5 HTTP/1.1\r\nHost: hu\r\n\r\n'));
                        let r6 = '';
                        c6.on('data', (d) => { r6 += d; });
                        c6.on('close', () => { ok(/^HTTP\/1.1 200 OK/.test(r6) && /text\/plain/.test(r6) && /\r\n\r\n# hud_widgets /.test(r6) && ph.fields().limit === 50, 'GET /log over HTTP: ' + r6.split('\r\n')[0]); });
                        const c5 = net.connect(9877, '127.0.0.1', () => c5.write('GET /?t=NOPE00&limit=5 HTTP/1.1\r\nHost: hu\r\n\r\n'));
                        let r5 = '';
                        c5.on('data', (d) => { r5 += d; });
                        c5.on('close', () => {
                            ok(/403/.test(r5) && ph.fields().limit === 50, 'wrong code over HTTP: 403, nothing taken');
                            // GET /log: the tail of the app's log (current + rotated), grep, the code, only named files
                            const fsx = require('fs'), lg = path.join(dir, spec.id + '.log');
                            fsx.writeFileSync(lg + '.1', 'old 1\nold 2 cruise: a\n');
                            fsx.writeFileSync(lg, 'new 1\nnew 2 cruise: b\nnew 3\n');
                            const L = (q) => ph._log(Phone.parseMessage('GET /log?' + q + ' HTTP/1.1\r\nHost: hu\r\n\r\n'), 'test');
                            const la = L('t=' + ph.token).body.split('\n');
                            ok(/^# hud_widgets \S+ head-unit time .* file=app lines=5$/.test(la[0]) && la[1] === 'old 1' && la[5] === 'new 3', 'log: rotated + current, oldest first: ' + JSON.stringify(la));
                            ok(L('t=' + ph.token + '&lines=2').body.split('\n').slice(1, 3).join('|') === 'new 2 cruise: b|new 3', 'log: lines=2 is the last two');
                            ok(L('t=' + ph.token + '&grep=CRUISE').body.split('\n').slice(1, 3).join('|') === 'old 2 cruise: a|new 2 cruise: b', 'log: grep, case-insensitive');
                            ok(L('t=' + ph.token + '&file=prev').body.split('\n').length === 4, 'log: prev is the rotated file alone');
                            ok(L('t=NOPE00').code === '403 Forbidden' && !/new 1/.test(L('t=NOPE00').body), 'log: wrong code is 403 with no log in it');
                            ok(L('t=' + ph.token + '&file=../../etc/passwd').code === '400 Bad Request', 'log: only named files');
                            const lr = L('t=' + ph.token + '&file=render');
                            ok(lr.code === '200 OK' && /# cannot read \/run\/cluster-render\/status.txt: ENOENT/.test(lr.body), 'log: an unreadable system file says why: ' + lr.body.split('\n')[1]);
                            fsx.unlinkSync(lg); fsx.unlinkSync(lg + '.1');
                            // staleness: pretend the last message is old
                            ph.lastAt -= Phone.STALE_MS + 1;
                            ok(Object.keys(ph.fields()).length === 0, 'stale after ' + Phone.STALE_MS + ' ms: nothing shown');
                            sP.set('phoneLink', 'off');
                            ok(!ph.server, 'off: listener closed');
                            // the position probe
                            const handlers = {};
                            const pos = new Position({ log: log, signals: { watch: (iface, inst, h) => { handlers[iface + '/' + inst] = h; return Promise.resolve({}); } } });
                            ok(handlers['de.bmw.infotainment.navigation.positioning.Positioning/Main_Instance'], 'position watches by catalog instance name');
                            ok(/no event yet/.test(pos.status()), 'position: no event yet');
                            handlers['de.bmw.infotainment.navigation.positioning.Positioning/Main_Instance'].currentLocation({ coordinatesValid: false, latitude: 0, longitude: 0 });
                            ok(!pos.fields().carGps && /no fix/.test(pos.status()), 'invalid coordinates: no fix');
                            handlers['de.bmw.infotainment.navigation.positioning.Positioning/Main_Instance'].rawPositionData({ fixType: 'FIX_3D', heading: 95.5, position: { latitude: 21.0278, longitude: 105.8342 } });
                            const cg = pos.fields().carGps;
                            ok(cg && Math.abs(cg.lat - 21.0278) < 1e-9 && cg.heading === 95.5 && cg.fix === 'FIX_3D', 'fix from rawPositionData: ' + JSON.stringify(cg));
                        });
                    });
                });
            }, 150);
        });
    }, 150);
}

// 3z. a car that saved "hold the signs back" gets the default back once (the kit's "reset"; start_test.js does it with the kit's real settings)
{
    const it = spec.settings.find((x) => x.key === 'hudCruise');
    ok(it.default === 'show' && it.reset >= 1, 'hudCruise: the signs stay with cruise control on, on every car');
}

// 3y. cruiselog.js: on, settled, set speed changed, the HUD changed, off (a drop-out of a moment is not off)
{
    const CruiseLog = require(path.join(APP, 'cruiselog')), out = [];
    const st = { on: false, raw: { set: null, symbol: 0, bmw: 52 }, speed: 50.4, limit: 60, hud: 'HUD on: limit sign showing' };
    const c = new CruiseLog({ info: (m) => out.push(m) }, () => st);
    ok(CruiseLog.symbolOn(1) && CruiseLog.symbolOn('LDM_STANDBY') && !CruiseLog.symbolOn(0) && !CruiseLog.symbolOn('LDM_OFF') && !CruiseLog.symbolOn(undefined) && !CruiseLog.symbolOn(255), 'cruise symbol');
    let t = 1000; const run = (ms) => { for (const e = t + ms; t < e; t += 500) c.tick(t); };
    run(5000); ok(out.length === 0, 'cruise log: nothing while off');
    st.on = true; st.raw = { set: 51, symbol: 1, bmw: 52 }; run(1000);
    ok(out.length === 1 && out[0] === 'cruise ON: set 51, symbol 1, speed 50, BMW shows 52, limit 60 | HUD on: limit sign showing', 'cruise log on: ' + out[0]);
    run(4000); ok(out.length === 2 && /^cruise on for 3 s: /.test(out[1]), 'cruise log settled: ' + out[1]);
    st.raw = { set: null, symbol: 1, bmw: 52 }; st.on = false; run(1000); st.on = true; run(1000); ok(out.length === 2, 'a drop-out of 1 s: no line');
    st.raw = { set: 61, symbol: 1, bmw: 52 }; run(500); ok(/^cruise set speed 51 -> 61: /.test(out[2]), 'cruise log set speed: ' + out[2]);
    st.hud = 'HUD on: nothing to show now'; run(1000); ok(out.length === 4 && /^cruise HUD changed: .*nothing to show/.test(out[3]), 'cruise log: ' + out[3]);
    run(60000); ok(out.length === 6, 'every 30 s: ' + out.length);
    st.on = false; st.raw = { set: null, symbol: 0, bmw: 52 }; run(5000); ok(out.length === 7 && /^cruise OFF after \d+ s: set 61 \(last\)/.test(out[6]), 'cruise log off: ' + out[6]);
}

// 4. values.js with a stubbed signal bus: feed the real field names, read the values back
{
    const handlers = {};
    const ctx = {
        log: log, spec: spec, dataDir: require('os').tmpdir(),
        settings: settings(),
        signals: { watch: (iface, inst, h) => { handlers[iface] = Object.assign(handlers[iface] || {}, h); return Promise.resolve({ available: true }); } },
    };
    const Values = require(path.join(APP, 'values'));
    const vals = new Values(ctx);
    setTimeout(() => {
        const fire = (iface, field, v) => { ok(handlers[iface] && handlers[iface][field], 'watch ' + iface + '.' + field); if (handlers[iface] && handlers[iface][field]) handlers[iface][field](v); };
        ok(!vals.get().answered && vals.get().speed === undefined, 'nothing before the car answers');
        ok(Object.keys(handlers).length === 3, 'three interfaces watched: ' + Object.keys(handlers).map((k) => k.split('.').pop()).join(', '));
        fire('de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: 68 / 0.015625 });
        let v = vals.get();
        ok(v.answered && v.speed === 68, 'speed ' + v.speed);
        fire('de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: 65535 });
        ok(vals.get().answered && vals.get().speed === undefined, 'an invalid speed is no speed');
        fire('de.bmw.infotainment.vehicle.Vehicle2', 'statusCarSpeed2', { speedVehicleCentreOfGravity: 50 / 0.015625 });
        vals.speedAt -= 6000; ok(vals.get().speed === undefined, 'a speed 6 s old is not shown');
        fire('de.bmw.infotainment.displaydataserver.DisplayDataServer', 'functionalLibraryData', { activeCruiseControl: { symbolACC: 'LDM_CAR_OFF' }, cruiseCtrlSpeedHUD: 65535 });
        ok(vals.get().cruise === false, 'cruise off');
        fire('de.bmw.infotainment.displaydataserver.DisplayDataServer', 'functionalLibraryData', { activeCruiseControl: { symbolACC: 'LDM_CAR_OFF' }, cruiseCtrlSpeedHUD: 80 });
        ok(vals.get().cruise === true, 'cruise shown with a set speed');
        fire('de.bmw.infotainment.KombiIF', 'statusHUDSelection', { a: 1 });
        // every signal the code watches is declared in app.json (BMW's ACL is generated from it), and nothing more of the car
        Object.keys(handlers).forEach((i) => Object.keys(handlers[i]).forEach((f) => ok(spec.signals[i] && spec.signals[i][f], 'app.json declares ' + i.split('.').pop() + '.' + f)));
        console.log(fails ? fails + ' FAILED' : 'all good: draw, hud, toast, media, signs, navigation card, phone link and values ok');
        process.exitCode = fails ? 1 : 0;
        process.exit(fails ? 1 : 0);
    }, 2600);
}
