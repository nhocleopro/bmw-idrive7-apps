'use strict';
/**
 * runtime.js - what runs with or without the app's page: the car's signals, the map on the cluster and the values over
 * it. main.js starts it as the kit's background when the head unit starts the app with the car, else with the page.
 */
const BigMap = require('./bigmap');
const Watch = require('./watch');
const Data = require('./cardata');
const Pages = require('./pages');
const Media = require('./media');
const Limit = require('./limit');
const Road = require('./roadsign');
const NavPage = require('./navpage');
const { Guard } = require('./guard');
const ShareLog = require('./sharelog');
const MapLayouts = require('./cluster_map_layouts');

const APP = 'map_to', START_HOLD_MS = 20000, STALL_MS = 700, CATCH_UP_MS = 400;

/** bg: { log, settings, signals, spec, dataDir, onPanic } (the kit's background, or an app's ctx). */
function create(bg) {
    const { settings } = bg, log = ShareLog.tee(bg.log, bg.logDir);
    log.info('Big Map ' + (bg.spec && bg.spec.version) + ': map ' + settings.get('map') + ', style ' + settings.get('dials') + ', bottom ' + settings.get('bottom'));
    const data = new Data.CarData(), car = { cruise: false, assist: false, set: null }, setSpeed = new Watch.SetSpeed(), cc = new Watch.CheckControl();
    // started with the car: the cluster gets a while to settle first
    let stopped = false, opened = false, holdUntil = Date.now() + (bg.holdMs === undefined ? START_HOLD_MS : bg.holdMs);
    const guard = new Guard(bg.dataDir, log);
    let tripped = false, cruiseKey = '', bmwAt = 0;
    if (guard.tripped() && settings.get('map') === 'on') { tripped = true; log.error('guard: ' + guard.tries + ' runs in a row ended badly with the map on: switched off'); settings.set('map', 'off'); }

    bg.signals.watch('de.bmw.infotainment.displaydataserver.DisplayDataServer', '1', {
        functionalLibraryData: (v) => {
            // BMW's own shown speed comes along: beside ours in the log, to compare
            const bmw = v && v.speed && v.speed.kmH, own = data.speedFresh(Date.now()) ? Data.shownSpeed(data.v.speed, settings.get('speedMatch')) : null;
            if (typeof bmw === 'number' && bmw < 1000 && own !== null && own >= 20 && Date.now() - bmwAt > 60000) { bmwAt = Date.now(); log.info('speed: BMW shows ' + bmw + ', this app ' + own + ', true ' + data.v.speed.toFixed(1)); }
            const set = setSpeed.feed(v), assist = Watch.assistOn(v), on = Watch.cruiseOn(v) || !!set, k = JSON.stringify([on, assist, set, v && v.ldmSymColor]);
            if (k === cruiseKey) return;
            cruiseKey = k; car.cruise = on; car.assist = assist; car.set = set;
            log.info('cruise ' + (on ? 'shown' : 'off') + ': set ' + (set ? set.speed + (set.active ? '' : ' standby') : 'none') + ', speedHUD ' + (v && v.cruiseCtrlSpeedHUD) + ', symbol ' + (v && v.ldmSymColor) + (assist ? ', driver assistance' : ''));
            sync();
        },
    }, log).then((s) => log.info('cruise ' + (s.error ? 'error: ' + s.error : 'subscribed')));
    const H = data.handlers();
    H['de.bmw.infotainment.KombiIF'].statusMenuCCMessage = (v) => { const was = cc.open(Date.now()); cc.feed(v, Date.now()); if (cc.open(Date.now()) !== was) { log.info('check control ' + JSON.stringify(cc.ids)); sync(); } };
    const media = new Media(bg, () => false);
    const pagesOn = () => Pages.IDS.filter((id) => settings.get('page_' + id) !== 'off');
    const page = () => (pagesOn().indexOf(settings.get('page')) >= 0 ? settings.get('page') : pagesOn()[0] || 'own');
    // while the phone guides, its next manoeuvre is one more page, before the others; the BC button goes on from it
    let guideAside = false;
    const nextPage = () => {
        if (guide() && !guideAside) { guideAside = true; log.info('right side: ' + page() + ' (guidance put aside)'); return; }
        const was = page(), to = Pages.next(was, pagesOn());
        if (guide() && Pages.IDS.indexOf(to) <= Pages.IDS.indexOf(was)) { guideAside = false; log.info('right side: guidance'); return; }
        settings.set('page', to); log.info('right side: ' + page());
    };
    const bc = new Pages.BcButton(() => { log.info('BC button'); if (isOn() && !aside() && settings.get('bcButton') !== 'off') nextPage(); });
    H['de.bmw.body.Light'] = {
        IndicatorSteeringColumn: (v) => bc.feed('a', v, Date.now()),
        IndicatorSteeringColumnComplete: (v) => bc.feed('b', v, Date.now()),
    };
    let soon = null;
    const changed = () => { if (!soon && isOn()) soon = setTimeout(() => { soon = null; sync(); }, 100); };
    Object.keys(H).forEach((iface) => {
        const h = {};
        Object.keys(H[iface]).forEach((f) => { h[f] = (v) => { H[iface][f](v); changed(); }; });
        const poll = iface.endsWith('.Vehicle2') || iface.endsWith('.CDS') ? { pollMs: Data.SPEED_POLL_MS } : iface.endsWith('.TPMS') ? { pollMs: 10000 } : undefined;
        bg.signals.watch(iface, '1', h, log, poll).then((s) => log.info(iface.split('.').pop() + (s.error ? ' error: ' + s.error : ' subscribed')));
    });

    const isOn = () => settings.get('map') === 'on';
    const givesWay = () => { const s = settings.get('cruise'); return s === 'aside' ? car.cruise : s !== 'keep' && car.assist; };
    const aside = () => (stopped ? 'Stop all' : !opened && settings.get('auto') === 'off' ? 'open the app to start' : Date.now() < holdUntil ? 'the car is starting' : givesWay() ? 'cruise control is on' : map.noWindows() && cc.open(Date.now()) ? 'Check Control message' : '');
    // the speed limit of the phone, as on the HUD (limit.js)
    const feed = new Limit.LimitFeed(bg.limitFile), warner = new Limit.Warner(), mono = () => { const t = process.hrtime(); return t[0] * 1000 + t[1] / 1e6; };
    const fromPhone = () => settings.get('limitSign') !== 'bmw';
    // and its next prohibition or mandatory sign (roadsign.js)
    const signs = new Road.RoadSignFeed(bg.signFile), signsOn = () => settings.get('roadSign') !== 'off', roadSign = () => (signsOn() ? signs.get(mono(), Number(settings.get('roadSignFrom')) || 300) : null);
    // and its guidance: the next manoeuvre on the right (navpage.js)
    const navFeed = new NavPage.NavFeed(bg.navFile), guideOn = () => settings.get('navPage') !== 'off', guide = () => (guideOn() ? navFeed.get(mono()) : null);
    let lastLimit, lastRoad = '', lastGuide = '';
    setInterval(() => {
        if (!isOn() && !opened) return;
        if (guideOn()) {
            navFeed.poll(mono());
            const g = guide(), k = g ? NavPage.brief(g) : '';
            if (!g) guideAside = false;
            if (k !== lastGuide) { lastGuide = k; log.info('guidance from the phone: ' + (g ? k + ' in ' + Math.round(g.dist) + ' m' : 'none')); sync(); }
        }
        if (signsOn()) {
            signs.poll(mono());
            const s = roadSign(), k = s ? s.label : '';
            if (k !== lastRoad) { lastRoad = k; log.info('road sign: ' + (s ? k + ' in ' + Math.round(s.dist) + ' m' : 'none')); }
        }
        if (!fromPhone()) return;
        feed.poll(mono());
        const v = feed.get(mono()), k = v ? v.limit + (v.guess ? ' inferred' : '') : 'none';
        if (k !== lastLimit) { lastLimit = k; log.info('speed limit from the phone: ' + k); sync(); }
    }, 1000);
    // After this process was held up (a page being drawn, a busy head unit) the timers run before the values that came
    // meanwhile are read: they get a moment to be read, or fresh values would count as late and the whole map would go.
    let beat = Date.now(), heldFrom = 0, heldTo = 0;
    const heartbeat = () => { const now = Date.now(), gap = now - beat; beat = now; if (gap > STALL_MS) { heldFrom = now - gap; heldTo = now + CATCH_UP_MS; log.warn('held up for ' + gap + ' ms'); } };
    const asOf = () => { heartbeat(); const now = Date.now(); return now < heldTo ? heldFrom : now; };
    const shownGuide = () => (guideAside ? null : guide());
    const map = BigMap.create({
        appId: APP, log,
        register: MapLayouts.register,
        look: () => ({
            low: settings.get('bottom') === 'low',
            limit: fromPhone() ? feed.get(mono()) : undefined,
            over: fromPhone() ? warner.state(feed.get(mono()), data.speedFresh(Date.now()) ? data.v.speed : null, mono()) : 0,
            road: roadSign(),
            bmwSign: !fromPhone(), cc: cc.open(Date.now()), grid: settings.get('grid') === 'on',
            values: {
                speed: data.speedFresh(asOf()) ? Data.shownSpeed(data.v.speed, settings.get('speedMatch')) : null,
                kmh: data.v.speed, rpm: data.rpmFresh(asOf()) ? data.v.rpm : null,
                cruise: car.set,
                page: shownGuide() ? NavPage.page(shownGuide()) : Pages.make(page(), data.v, { rows: [settings.get('row1'), settings.get('row2'), settings.get('row3')], song: media.current() }),
                dials: settings.get('dials'), theme: settings.get('theme'), font: settings.get('font'), shade: settings.get('shade'),
            },
        }),
    });
    function sync() {
        const on = isOn(), why = aside();
        guard.tick(on && !why ? map.stage() : 0, Date.now());
        if (map.quarantined()) guard.bad();
        try { map.sync(on, why); } catch (e) { log.error('sync: ' + (e && e.stack || e)); }
    }
    settings.onChange((k) => { if (k === 'map') { tripped = false; guard.clear(); } sync(); });
    setInterval(sync, 500);
    setInterval(() => { heartbeat(); try { map.step(); } catch (e) { log.error('step: ' + (e && e.stack || e)); } }, 50);
    if (bg.onPanic) bg.onPanic((on) => { stopped = !!on; sync(); });
    process.on('exit', (code) => { if (!code) guard.stopped(); map.close('exit'); });
    sync();
    return {
        map, data, car, page, pagesOn, nextPage, isOn, aside, sync,
        /** The driver has the page open: no need to wait for the car any more. */
        open() { opened = true; holdUntil = 0; sync(); },
        tripped: () => tripped,
        /** What the right-hand side shows now, for the page's button. */
        rightLabel: () => (shownGuide() ? 'Navigation' : Pages.PAGES[page()].label),
        guideStatus: () => (!guideOn() ? { text: 'Off', tone: '' } : guide() ? { text: NavPage.words(guide()) + ', ' + NavPage.distParts(guide().dist).join(' '), tone: 'ok' } : { text: 'None (CarPilot is not guiding)', tone: 'dim' }),
        limitStatus: () => (fromPhone() ? feed.status(mono()) : { text: 'BMW\'s own', tone: '' }),
    };
}

module.exports = { create, START_HOLD_MS };
