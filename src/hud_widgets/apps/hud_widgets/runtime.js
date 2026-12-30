'use strict';
/**
 * runtime.js - everything that runs with or without the page: the phone link, the car's speed, the media watch, the
 * HUD's layers. main.js starts it as the kit's background when the head unit starts the app with the car (app.json
 * "autostart"), else with the page.
 */
const Values = require('./values');
const Hud = require('./hud');
const Toast = require('./toast');
const Media = require('./media');
const Phone = require('./phone');
const LimitSign = require('./limitsign');
const NavCard = require('./navcard');
const RoadSign = require('./roadsign');
const Position = require('./position');
const MediaWatch = require('./mediawatch');
const CruiseLog = require('./cruiselog');

const HOLD_MS = 20000;
const CARPLAY = 'de.bmw.infotainment.a4a.carplay.CarPlayManager';

/** ctx: { log, settings, signals, spec, dataDir } (the kit's background, or an app's ctx). */
function create(ctx) {
    const { settings, log } = ctx;
    const vals = new Values(ctx);
    // what the phone pushes (speed limit, signs, guidance, its GPS, its audio route); made first: the media link log reads it
    const phone = new Phone(ctx);
    // the CarPlay media link log (data/media.log): its fields ride on media.js's watches and on CarPlayManager's
    const mw = new MediaWatch(ctx, { phone });
    ctx.signals.watch(CARPLAY, 'CarPlayManagerInst1', mw.handlers('cpm'), log).then((s) => log.info('CarPlayManager ' + (s && s.error ? 'error: ' + s.error : 'subscribed')));
    /** why the signs and the card leave the HUD now: '' | 'cruise' (setting hudCruise: the HUD area back to BMW while ACC shows) */
    const hidden = () => (settings.get('hudCruise') === 'release' && !!vals.get().cruise ? 'cruise' : '');

    // the song toast: what is playing, from media.js's sources, shown for a moment by hud.js
    const toast = new Toast(settings);
    // what the car's positioning gives, and the phone's fields, on top of the car's values
    const position = new Position(ctx);
    const values = () => Object.assign(vals.get(), position.fields(), phone.fields());
    // the speed limit as a round sign left of BMW's speed (limitsign.js): the limit from the phone, the car's own speed
    const sign = new LimitSign(settings, () => { const v = values(); return { limit: v.limit != null ? v.limit : null, speed: v.speed, guess: !!v.limitGuess }; });
    // the phone's guidance (CarPilot) as a card right of BMW's speed (navcard.js)
    const navCard = new NavCard(settings, () => phone.fields().nav || null);
    // the next prohibition or mandatory sign, its picture from the phone (roadsign.js)
    const roadSign = new RoadSign(settings, () => phone.fields().roadSign || null);

    const media = new Media(ctx, { 'MediaPlayer/CarPlayMedia': mw.handlers('cp'), 'HmiMediaState/HMI_CID': mw.handlers('hmi') });
    media.onChange((item) => { if (toast.show(item)) log.info('song: ' + item.title + (item.artist ? ' - ' + item.artist : '')); });
    /* Started with the car, nothing goes on the HUD until the head unit has had a while to settle and the car itself has
     * answered. With the page open it starts at once, as it always did. */
    let hud = null;
    const t0 = process.hrtime(), up = () => { const t = process.hrtime(t0); return t[0] * 1000 + t[1] / 1e6; };
    const startHud = (why) => { if (hud) return; log.info('hud: starting (' + why + ')'); hud = Hud.start(ctx, { hidden, toast, sign, navCard, roadSign }); };
    const wait = setInterval(() => {
        if (hud) { clearInterval(wait); return; }
        if (up() >= (ctx.holdMs === undefined ? HOLD_MS : ctx.holdMs) && vals.get().answered) startHud('with the car');
    }, 500);
    // cruise control on and off, and what the HUD shows meanwhile, for Halo HUD's Car log (cruiselog.js)
    const cruiseLog = new CruiseLog(log, () => {
        const v = values();
        return { on: !!v.cruise || CruiseLog.symbolOn(v.cruiseRaw && v.cruiseRaw.symbol), raw: v.cruiseRaw, speed: v.speed, limit: v.limit, hud: hud ? hud.status() : 'HUD: not started', hold: settings.get('hudCruise') === 'release' };
    });
    const cruiseTimer = setInterval(() => cruiseLog.tick(Date.now()), 500);
    if (cruiseTimer.unref) cruiseTimer.unref();
    return {
        vals, values, phone, mw, hidden, toast, position, sign, navCard, roadSign, media,
        /** The page is open: the HUD starts now, whether or not the car answers. */
        open() { startHud('the page is open'); return hud; },
        started: () => !!hud,
    };
}

module.exports = { create, HOLD_MS };
