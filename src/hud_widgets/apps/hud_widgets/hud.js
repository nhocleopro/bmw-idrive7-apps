'use strict';
/**
 * hud.js - what this app puts on the head-up display, through cluster-render (robertnisipeanu/idrive-apps,
 * native/cluster-render): small image layers on its 'hud' target, an 800 x 480 scene the KOMBI lays over BMW's own
 * HUD content (speed, limit sign and guidance keep their own slots). Nothing stands on the glass: each layer is made
 * when it has something to say and dropped when it is over, so the HUD area is BMW's the rest of the time.
 *
 *   - the song toast (toast.js, src.toast): shown once per song, faded out in opacity steps, dropped when done;
 *   - the speed limit sign (limitsign.js, src.sign): left of BMW's speed, made when the sign is due, its pixels sent
 *     again only when the limit changes, the blink done with opacity;
 *   - the navigation card (navcard.js, src.navCard: the phone's guidance): its pixels sent again only when what it
 *     says changes, dropped when guidance ends;
 *   - the road sign (roadsign.js, src.roadSign: the phone's next prohibition or mandatory sign), the same way.
 *
 * Dark pixels are see-through: drawn on alpha 0, lit parts at full brightness. cluster-render gives way to BMW's HUD
 * pop-ups by itself; while the target is parked, waiting, unavailable or disabled by its mapping guard nothing is
 * drawn. Never throws: an uncaught error exits the app, and MainApp wipes an app's data on its first crash and
 * uninstalls it on the second.
 *
 * Until 0.6 there was also a standing layer of readouts (rpm, tyres, oil...) with layouts, styles and a rev graph, and a
 * test pattern; they went in 0.7.0. What was "Song toast only" is now simply "On".
 *
 *   const hud = Hud.start(ctx, { hidden() -> '' | 'cruise', toast, sign, navCard, roadSign });
 *   hud.status()  -> a line for the page;  hud.rect() -> the reference box in the scene;  hud.toastRect();  hud.stop()
 */
const { Canvas } = require('./kit/canvas');
const Draw = require('./draw');
const Toast = require('./toast');
const LimitSign = require('./limitsign');
const NavCard = require('./navcard');
const RoadSign = require('./roadsign');
let ClusterRender = null;
try { ClusterRender = require('./cluster_render_client').ClusterRender; } catch (e) { /* logged at start */ }

const SCENE_W = 800, SCENE_H = 480;
const IW = Draw.IW, IH = Draw.IH;
// The reference box in the scene, measured on an X3 G01 (test pattern photo, 2026-11-09): BMW's speed digits stand on
// scene y ~376, which is y ~225 of this box. The toast is placed in it; the page draws the glass from it.
const BASE_X = (SCENE_W - IW) / 2, BASE_Y = 152;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const asBuffer = (u8) => Buffer.from(u8.buffer, u8.byteOffset, u8.length);

function start(ctx, src) {
    const settings = ctx.settings, log = ctx.log;
    let cr = null, lastTarget = '', target = null, lastErr = 0, on = false;
    let tLayer = 0, tKey = 0, tOpacity = -1, tTimer = null;              // the song toast's layer
    let sLayer = 0, sKey = '', sOpacity = -1, sRect = '', sShown = 0;    // the speed limit sign's layer
    let nLayer = 0, nKey = '', nRect = '', nShown = 0;                    // the navigation card's layer
    let rLayer = 0, rKey = '', rRect = '', rWhat = '', rShown = 0;         // the road sign's layer

    const safe = (name, fn) => function () {
        try { return fn.apply(null, arguments); } catch (e) {
            if (Date.now() - lastErr > 10000) { lastErr = Date.now(); log.error('hud ' + name + ': ' + (e && e.stack || e)); }
        }
    };
    // 'toast' and 'test' are settings kept from 0.6 and before: both mean On now
    const mode = () => (settings.get('hud') === 'off' ? 'off' : 'on');
    const rect = () => ({ x: BASE_X, y: BASE_Y, w: IW, h: IH });

    const connect = safe('connect', () => {
        if (cr) return;
        if (!ClusterRender) { log.warn('hud: cluster_render_client.js is missing from the app'); return; }
        cr = new ClusterRender('hud_widgets');
        cr.on('ready', safe('ready', () => log.info('hud: connected to cluster-render (' + cr.backend + ', targets ' + cr.targets + ')')));
        cr.on('disconnected', safe('disconnected', () => log.warn('hud: cluster-render went away, reconnecting')));
        cr.on('target', safe('target', (name, state, holder, reason, guideDisabled, disabled) => {
            if (name !== 'hud') return;
            const s = disabled ? 'disabled by the mapping guard (as root: cluster-render guard-reset)' : state + (holder ? ' behind ' + holder : '') + (reason ? ' (' + reason + ')' : '');
            target = { state: state, holder: holder, disabled: disabled };
            if (s !== lastTarget) { lastTarget = s; log.info('hud: target ' + s); }
        }));
        cr.on('refused', safe('refused', (op, ref, reason) => log.warn('hud: refused ' + op + ' ' + ref + ': ' + reason)));
        cr.connect();
        log.info('hud: connecting to cluster-render');
    });
    const dropToast = () => { if (cr && tLayer) cr.drop(tLayer); tLayer = 0; tKey = 0; tOpacity = -1; };
    const dropSign = () => { if (cr && sLayer) cr.drop(sLayer); sLayer = 0; sKey = ''; sOpacity = -1; sRect = ''; };
    const dropNav = () => { if (cr && nLayer) cr.drop(nLayer); nLayer = 0; nKey = ''; nRect = ''; };
    const dropRoad = () => { if (cr && rLayer) cr.drop(rLayer); rLayer = 0; rKey = ''; rRect = ''; rWhat = ''; };
    const disconnect = safe('disconnect', () => {
        if (tTimer) clearInterval(tTimer); tTimer = null; on = false;
        dropRoad(); dropNav(); dropSign(); dropToast();
        if (cr) { cr.removeAllListeners(); cr.close(); cr = null; log.info('hud: off'); }
        lastTarget = ''; target = null;
    });

    /* not drawn while the HUD can't show it; drawn in every other state (idle / acquiring must draw: the
     * target is only asked for once a layer has content) */
    const paused = () => !!target && (target.disabled || target.state === 'parked' || target.state === 'waiting' || target.state === 'unavailable');

    /** Where the toast goes in the scene (draw.js toastPlace). */
    function toastRect() {
        const pl = Draw.toastPlace(settings.get('toastPos'), Toast.TW, Toast.TH);
        return { x: clamp(BASE_X + pl.x, 0, SCENE_W - Toast.TW), y: clamp(BASE_Y + pl.y, 0, SCENE_H - Toast.TH), w: Toast.TW, h: Toast.TH };
    }
    const toastTick = safe('toast', () => {
        const toast = src.toast;
        if (!toast || !cr || !cr.ready || !on) { if (tLayer) dropToast(); if (toast && !cr) toast.clear(); return; }
        // a paused target (parked, waiting, slot locked) keeps the toast's layer: it simply does not show. Dropping it made the
        // next tick make it again while the KOMBI flipped locked / idle every 100 ms (14 layers in 3 s on the X3, 2026-11-12)
        if (paused()) return;
        const st = toast.state(Date.now());
        if (!st) { if (tLayer) dropToast(); return; }
        if (!tLayer || st.key !== tKey) {
            if (tLayer) dropToast();
            const r = toastRect();
            tLayer = cr.image({ target: 'hud', klass: 'overlay', z: 20, x: r.x, y: r.y, w: r.w, h: r.h, fps: 2 });
            if (!tLayer) { log.warn('hud: toast layer refused'); toast.clear(); return; }
            const cv = new Canvas(Toast.TW, Toast.TH);
            Toast.draw(cv, st.item);
            cr.pixels(tLayer, null, asBuffer(cv.d));
            // no slide-in: the renderer's translate animation jumped at its start and replayed on each opacity set
            // (X3, 2026-11-10); the toast appears in place and fades out
            tKey = st.key; tOpacity = 1;
            log.info('hud: toast "' + st.item.title + '"' + (st.item.artist ? ' - ' + st.item.artist : '') + ' (' + st.item.source + ')');
        }
        // the fade: opacity in steps of 0.1 (each a tiny set message, no pixels)
        const o = Math.round(st.opacity * 10) / 10;
        if (o !== tOpacity) { tOpacity = o; cr.set(tLayer, { opacity: o }); }
    });

    /* The speed limit sign: due or not is limitsign.js's call; here only the layer. Not while the HUD is off, nor while cruise control is handed the HUD area (setting hudCruise). */
    const signTick = safe('sign', () => {
        const sign = src.sign, m = mode();
        const due = sign ? sign.state(Date.now()) : null;                       // asked every tick: it keeps track of limit changes
        const st = due && cr && cr.ready && m === 'on' && !(src.hidden && src.hidden() === 'cruise') ? due : null;
        if (!st) { if (sLayer) { dropSign(); log.info('hud: limit sign gone (' + Math.round((Date.now() - sShown) / 1000) + ' s)'); } return; }
        if (paused()) return;                                                   // as the toast: the layer stays, it just does not show
        const r = LimitSign.rect(settings), rk = [r.x, r.y, r.w].join(',');
        if (sLayer && rk !== sRect) dropSign();                                 // moved or resized in the settings: made again
        if (!sLayer) {
            sLayer = cr.image({ target: 'hud', klass: 'overlay', z: 15, x: r.x, y: r.y, w: r.w, h: r.h, fps: 2 });
            if (!sLayer) { log.warn('hud: limit sign layer refused'); return; }
            sRect = rk; sShown = Date.now();
            log.info('hud: limit sign ' + st.limit + (st.over ? ' (over)' : '') + ' at ' + r.x + ',' + r.y + ' ' + r.w + 'x' + r.h);
        }
        if (st.key !== sKey) {
            const cv = new Canvas(r.w, r.h);
            LimitSign.draw(cv, st.limit, r.w);
            cr.pixels(sLayer, null, asBuffer(cv.d));
            if (sKey) log.info('hud: limit sign ' + st.limit);
            sKey = st.key; sOpacity = -1;
        }
        if (st.opacity !== sOpacity) { sOpacity = st.opacity; cr.set(sLayer, { opacity: st.opacity }); }
    });
    const sTimer = setInterval(signTick, 100);
    if (sTimer.unref) sTimer.unref();

    /* The navigation card: as the limit sign, a layer of its own while the phone guides (navcard.js decides). */
    const navTick = safe('nav', () => {
        const card = src.navCard, m = mode();
        const due = card ? card.state(Date.now()) : null;
        const st = due && cr && cr.ready && m === 'on' && !(src.hidden && src.hidden() === 'cruise') ? due : null;
        if (!st) { if (nLayer) { dropNav(); log.info('hud: navigation card gone (' + Math.round((Date.now() - nShown) / 1000) + ' s)'); } return; }
        if (paused()) return;
        const r = NavCard.rect(settings, st), rk = [r.x, r.y, r.w, r.h].join(',');
        if (nLayer && rk !== nRect) dropNav();
        if (!nLayer) {
            nLayer = cr.image({ target: 'hud', klass: 'overlay', z: 16, x: r.x, y: r.y, w: r.w, h: r.h, fps: st.diagram ? 8 : 4 });     // the junction's car moves: more frames
            if (!nLayer) { log.warn('hud: navigation card layer refused'); return; }
            nRect = rk; nShown = Date.now();
            log.info('hud: navigation card at ' + r.x + ',' + r.y + ' ' + r.w + 'x' + r.h);
        }
        if (st.key !== nKey) {
            const cv = new Canvas(r.w, r.h);
            NavCard.draw(cv, st.nav, r.w, r.h, st.look, st.diagram);
            cr.pixels(nLayer, null, asBuffer(cv.d));
            // the log gets a line when the manoeuvre changes, not at every distance step
            const what = st.key.split('#')[0].split('|'), was = nKey.split('#')[0].split('|');
            if (st.diagram) { if (what.slice(0, 5).join('|') !== was.slice(0, 5).join('|')) log.info('hud: junction ' + what[1] + ' (' + what[2] + ' ' + what[3] + (what[4] ? ' exit ' + what[4] : '') + ') ' + st.nav.jn.seg.length + ' road pieces' + (st.nav.jn.lanes ? ', ' + st.nav.jn.lanes.length + ' lanes' : '')); }
            else if (what[0] !== was[0] || what[1] !== was[1] || what[4] !== was[4]) log.info('hud: navigation ' + what[0] + (what[1] ? ' ' + what[1] : '') + (what[2] ? ' exit ' + what[2] : '') + ' in ' + what[3] + (what[4] ? ' onto ' + what[4] : ''));
            nKey = st.key;
        }
    });
    const nTimer = setInterval(navTick, 200);
    if (nTimer.unref) nTimer.unref();

    /* The road sign: as the limit sign, a layer of its own while a sign is near (roadsign.js decides). */
    const roadTick = safe('road sign', () => {
        const rs = src.roadSign, m = mode();
        const due = rs ? rs.state(Date.now()) : null;
        const st = due && cr && cr.ready && m === 'on' && !(src.hidden && src.hidden() === 'cruise') ? due : null;
        if (!st) { if (rLayer) { dropRoad(); log.info('hud: road sign gone (' + Math.round((Date.now() - rShown) / 1000) + ' s)'); } return; }
        if (paused()) return;
        const r = RoadSign.rect(settings), rk = [r.x, r.y, r.w, r.h, settings.get('roadSignDist')].join(',');
        if (rLayer && rk !== rRect) dropRoad();                                 // moved or resized in the settings: made again
        if (!rLayer) {
            rLayer = cr.image({ target: 'hud', klass: 'overlay', z: 14, x: r.x, y: r.y, w: r.w, h: r.h, fps: 4 });
            if (!rLayer) { log.warn('hud: road sign layer refused'); return; }
            rRect = rk; rShown = Date.now();
        }
        if (st.key !== rKey) {
            const cv = new Canvas(r.w, r.h);
            RoadSign.draw(cv, st.sign, settings);
            cr.pixels(rLayer, null, asBuffer(cv.d));
            rKey = st.key;
            // a line when the sign changes, not at every distance step
            const what = st.sign.type + ' ' + st.sign.label;
            if (what !== rWhat) { rWhat = what; log.info('hud: road sign ' + what + ' in ' + Math.round(st.sign.dist) + ' m at ' + r.x + ',' + r.y + (st.sign.img ? RoadSign.unpack(st.sign.img) ? '' : ' (picture does not read)' : ' (no picture)')); }
        }
    });
    const rTimer = setInterval(roadTick, 200);
    if (rTimer.unref) rTimer.unref();

    const apply = safe('apply', () => {
        if (mode() === 'off') { disconnect(); return; }
        connect();
        if (!cr || on) return;
        on = true;
        tTimer = setInterval(toastTick, 100);
        log.info('hud: on (the song, the signs and the navigation card show when they have something to say)');
    });
    settings.onChange(safe('setting', (key) => { if (key === 'hud') apply(); }));
    apply();

    /** One line for the page: what the HUD is doing. */
    function status() {
        if (mode() === 'off') return 'HUD off';
        if (!ClusterRender) return 'HUD: cluster_render_client.js missing';
        if (!cr || !cr.ready) return 'HUD: connecting to cluster-render' + (cr ? '' : ' (not started)');
        if (target && target.disabled) return 'HUD: disabled by the mapping guard (cluster-render guard-reset)';
        const showing = [tLayer && 'song', sLayer && 'limit sign', nLayer && 'navigation card', rLayer && 'road sign'].filter((x) => x);
        if (showing.length && target && target.state && target.state !== 'shown') return 'HUD: ' + target.state + (target.holder ? ' behind ' + target.holder : '');
        return 'HUD on: ' + (showing.length ? showing.join(', ') + ' showing' : 'nothing to show now');
    }

    return { stop: disconnect, status: status, rect: rect, toastRect: toastRect };
}

module.exports = { start, SCENE_W, SCENE_H };
