'use strict';
/**
 * bigmap.js - the big map on the cluster through cluster-render: this app's dials and values (readouts.js), the
 * host of the map behind them and, for measuring, the grid. Nothing is drawn, asked for or held on the panel while the map is off or steps aside: the
 * connection is closed then, so the map goes back to its usual place by itself (also when this app dies).
 */
const G = require('./geometry');
const Design = require('./design');
const { ClusterRender } = require('./cluster_render_client');
const { Readouts, fonts } = require('./readouts');
const Limit = require('./limit');
const Road = require('./roadsign');

const REGISTER_RETRY_MS = 60000;

/**
 * o: { appId, log, look() -> {cc, grid, limit, over, road, bmwSign, low, values: {speed, kmh, rpm, page, dials, theme}}, register(owner, layouts, cb), socket? }
 */
function create(o) {
    const log = o.log;
    let cr = null, grid = 0, want = false, ready = false, lastErr = '', noCuts = false;
    let low = false, foot = 0, registered = false, registering = false, registerErr = '', nextRegister = 0;
    let hosting = '', hostKey = '', gridOn = false, windows = '', intoPanel = false, quarantine = '', out = null, sign = null, road = null, digits = null;

    function register(now) {
        if (registered || registering || now < nextRegister) return;
        registering = true;
        nextRegister = now + REGISTER_RETRY_MS;
        const asked = low;
        o.register(o.appId, G.layouts(asked), (err) => {
            registering = false;
            if (asked !== low) { nextRegister = 0; return; }
            const e = err ? String(err.message || err) : '';
            if (!err) { registered = true; log.info('map layouts registered: the phone gets them at its next connection'); }
            else if (e !== registerErr) log.warn('map layouts not taken: ' + e);
            registerErr = e;
            update();
        });
    }

    /** What this renderer lacks for the big map ('' nothing). */
    function lacks() {
        if (!cr || !ready) return '';
        if (!cr.hostLayers) return 'cluster-render is too old (no hosting from layers)';
        if (!cr.renderState || !cr.texts) return 'cluster-render is too old (0.8.11 or newer needed)';
        if (String(cr.targets).indexOf('panel:1920x720') < 0) return 'this cluster has no 1920x720 panel';
        return '';
    }

    function open() {
        if (cr) return;
        cr = new ClusterRender(o.appId, o.socket);
        cr.on('ready', () => {
            ready = true; noCuts = !cr.cuts;
            log.info('connected to cluster-render (' + cr.backend + ', ' + cr.targets + ', layouts ' + (cr.hostLayout ? 'yes' : 'no') + ')');
            update();
        });
        cr.on('disconnected', () => { ready = false; hosting = ''; intoPanel = false; if (out) out.state = {}; log.warn('cluster-render went away, reconnecting'); });
        cr.on('refused', (op, ref, reason) => { lastErr = op + ': ' + reason; log.warn('refused ' + lastErr); });
        cr.on('quarantine', (why) => { quarantine = why || ''; if (why) log.error('kept off the cluster by cluster-render: ' + why); });
        cr.on('layer', (ref, state) => { if (out) { out.onLayer(ref, state); update(); } });
        cr.on('hosting', (target, ev) => {
            const s = ev.state === 'live' ? 'live' : 'waiting: ' + (ev.reason || '');
            if (s !== hosting) { hosting = s; log.info('hosting ' + s); }
        });
        cr.on('host', (target, ev) => { if (target === 'map') intoPanel = ev.into === 'panel'; });
        cr.connect();
    }

    function close(why) {
        if (!cr) return;
        cr.unhost('map'); cut('');
        cr.removeAllListeners();
        cr.on('error', () => {});
        cr.close();
        cr = null; out = null; sign = null; road = null; digits = null; foot = 0; grid = 0; ready = false; hosting = ''; hostKey = ''; windows = ''; gridOn = false; intoPanel = false; quarantine = ''; lastErr = '';
        log.info('big map off (' + why + ')');
    }

    /** Windows through our layers to BMW's own: 'cc' its Check Control pop-up, 'sign' its speed limit sign. */
    function cut(w) {
        if (w === windows || !cr) return;
        windows = w;
        cr.cutout('panel', /cc/.test(w) ? G.CC_RECT : null, 0);
        cr.cutout('panel', /sign/.test(w) ? Object.assign({}, G.SIGN_RECT, { h: (low ? G.LOW_Y : G.STRIP_Y) - G.SIGN_RECT.y }) : null, 1);
    }

    /** The two signs' digits: one font for both. */
    function signFont() { if (!digits) { const fill = fonts('big').fill; digits = { fill, ref: fill.asset(cr, 'panel') }; } return digits; }

    function update() {
        if (!want || !cr || !ready || lacks()) return;
        const look = o.look(), vals = look.values;
        if (out && out.low !== low) { out.drop(); out = null; }
        if (!out) out = new Readouts(cr, { dials: vals.dials, theme: vals.theme, font: vals.font, low });
        else if (out.want(vals.dials, vals.theme, vals.font)) log.info('style ' + out.set.name + ', font ' + out.set.font + ' after ' + out.took + ' ms');
        out.show(vals);
        // the map comes once our dials stand, and goes with them when the speed or the revs are late: BMW's cluster is back then
        const up = out.up();
        if (up) {
            const h = G.hostRect(cr.hostLayout && registered, o.appId, low), hk = JSON.stringify(h);
            if (hk !== hostKey) { hostKey = hk; cr.host('panel', h); log.info('map asked for at ' + h.x + ',' + h.y + ' ' + h.w + 'x' + h.h + (h.layout ? ' as ' + h.layout : ' cut from 1088x480')); }
        } else if (hostKey) { hostKey = ''; hosting = ''; intoPanel = false; cr.unhost('map'); log.info((['speed', 'rpm'].filter((k) => vals[k] === null).join(' and ') || 'our dials') + ' not there: BMW\'s cluster and the usual map'); }
        cut((look.cc ? 'cc' : '') + (look.bmwSign && up ? 'sign' : ''));
        if (look.limit !== undefined) {
            if (look.limit && !sign) sign = new Limit.LimitSign(cr, signFont());
            if (sign) sign.show(up ? look.limit : null, look.over || 0);
        } else if (sign) { sign.drop(); sign = null; }
        if (look.road && !road) road = new Road.RoadSignLayer(cr, signFont());
        if (road) road.show(up ? look.road : null);
        // BMW's own sign reaches a little lower than the map: its foot goes with the rest of it
        const cover = low && up && !look.bmwSign;
        if (cover !== !!foot) { if (foot) { cr.drop(foot); foot = 0; } else foot = cr.effect(Object.assign({ target: 'panel', klass: 'content', z: 12, fs: Design.FOOT_FS }, G.SIGN_FOOT)); }
        if (!!look.grid !== gridOn) {
            gridOn = !!look.grid;
            if (gridOn) {
                grid = cr.effect(G.clip(Object.assign({ target: 'panel', klass: 'overlay', z: 20, fs: G.GRID_FS }, G.FULL)));
            } else { cr.drop(grid); grid = 0; }
        }
    }

    return {
        /** on: the driver's switch. why: the reason to step aside now ('' none). */
        sync(on, why, now) {
            want = on && !why;
            const l = !!o.look().low;
            if (l !== low) { low = l; registered = false; nextRegister = 0; windows = '?'; }
            if (on) register(now === undefined ? Date.now() : now);
            if (want) { open(); update(); } else close(why || 'switched off');
        },
        /** The hands of our dials, ~20 times a second. */
        step() { if (out && cr && ready) out.step(); },
        close,
        /** A new style is on its way to the cluster. */
        /** The letters of a font before are all gone. */
        settled: () => !!(out && out.settled()),
        changing: () => !!(out && out.changing()),
        /** 0 nothing of ours on the cluster, 1 our layers, 2 the phone's map too */
        stage: () => (!cr || !ready || !out || !out.up() || quarantine ? 0 : hosting === 'live' ? 2 : 1),
        quarantined: () => !!quarantine,
        /** This renderer can't open a window to BMW's Check Control pop-up: the map steps aside for one instead. */
        noWindows: () => noCuts,
        _cr: () => cr,                                   // tests
        /** One line for the page: what is on the cluster, or why not. tone: ok | warn | dim */
        status(on, why) {
            if (!on) return { text: 'Off: BMW\'s cluster with the usual map', tone: 'dim' };
            if (why) return { text: 'Stepped aside: ' + why, tone: 'dim' };
            if (!cr || !ready) return { text: 'Waiting for cluster-render', tone: 'warn' };
            if (lacks()) return { text: lacks(), tone: 'warn' };
            if (quarantine) return { text: 'Kept off by cluster-render: ' + quarantine, tone: 'warn' };
            if (!out || !out.up()) return { text: 'Waiting for the speed and revs', tone: 'dim' };
            if (hosting !== 'live') return { text: 'Map place ' + (hosting || 'asked for') + (lastErr ? ' (' + lastErr + ')' : ''), tone: 'warn' };
            return { text: intoPanel ? 'Big map place is live' : 'Place live, no map yet', tone: 'ok' };
        },
        layoutStatus() {
            if (registered) return { text: 'Registered: sharp once the phone connects again', tone: 'ok' };
            return { text: registerErr ? 'Not taken: ' + registerErr : 'Not registered yet', tone: registerErr ? 'warn' : 'dim' };
        },
    };
}

module.exports = { create };
