'use strict';
/**
 * HUD Widgets - what the car alone cannot show, on the head-up display, for a moment when it matters:
 *
 *   - the speed limit as a round sign (when it changes, and while too fast), the next prohibition or mandatory sign,
 *     and the phone's turn-by-turn card, all from the phone link (phone.js): an iPhone on the CarPlay Wi-Fi;
 *   - the song that just started.
 *
 * In the background it also passes the phone's limit and sign on to Big Map (limitshare.js) and serves the car's logs
 * to the phone. Nothing stands on the glass: the readouts (rpm, tyres, oil...) of 0.1 - 0.6 went in 0.7.0.
 *
 * Reads the car's broadcasts only (values.js); draws through cluster-render (hud.js); never writes to any control
 * unit. Requires cluster-render (robertnisipeanu/idrive-apps) on the head unit.
 */
const mgu = require('./kit/mgu');
const { withAlpha } = require('./kit/canvas');
const { PageView } = require('./pageview');
const G = require('./kit/gauges');
const Draw = require('./draw');
const Toast = require('./toast');
const Media = require('./media');
const Runtime = require('./runtime');
const WhenOpened = require('./whenopened');
const LimitSign = require('./limitsign');
const NavCard = require('./navcard');
const RoadSign = require('./roadsign');

const PW = 1600, PH = 520;                     // the page

mgu.run({
    // started with the car (app.json "autostart"): no page, only the HUD and the phone link
    async background(bg) {
        if (bg.settings.get('autoStart') !== 'off') return Runtime.create(bg);
        bg.log.info('start with the car is off: idle until the app is opened');
        setInterval(() => {}, 3600000);              // stay up: an autostart app that ends is started again at once
        return null;
    },
    start: (ctx) => WhenOpened.run(ctx, page),
});

async function page(ctx) {
    const { ui, settings, log } = ctx;
    const rt = ctx.background || Runtime.create(ctx);
    const { vals, hidden, toast, phone, mw, position, sign, navCard, roadSign, media } = rt;
    const hud = rt.open();

    ui.onClick('BTN_HUD', () => settings.set('hud', settings.get('hud') === 'off' ? 'on' : 'off'));
    let sample = 0;
    ui.onClick('BTN_LIMIT', () => {
        if (!sign.on()) { log.info('limit sign: test pressed, but the sign is off (Settings > Speed limit sign)'); return; }
        log.info('limit sign: test ' + sign.test(Date.now()) + ' km/h for 20 s');
    });
    ui.onClick('BTN_NAV', () => {
        if (!navCard.on()) { log.info('navigation card: test pressed, but the card is off (Settings > Navigation card)'); return; }
        const t = navCard.test(Date.now());
        log.info('navigation card: test ' + t.type + (t.dir ? ' ' + t.dir : '') + ' for 30 s');
    });
    ui.onClick('BTN_ROAD', () => {
        if (!roadSign.on()) { log.info('road sign: test pressed, but it is off (Settings > Road signs)'); return; }
        log.info('road sign: test ' + roadSign.test(Date.now()).label + ' for 20 s');
    });
    ui.onClick('BTN_TOAST', () => { const d = Media.DEMO[sample++ % Media.DEMO.length]; toast.show({ title: d[0], artist: d[1], source: 'button' }); });

    /* ---------- the page: the glass as it is now, and what the app is doing ---------- */
    let previewWarned = false;
    function render() {
        const t = ctx.theme(), d = vals.get(), now = Date.now();
        const cv = ctx.canvas(PW, PH).clear(t.bg);
        const bottom = G.pageBottom(cv);
        // left: the glass, a dark rounded "windscreen" with BMW's own speed mocked where it stands
        const gx = 24, gy = G.TOP + 8, gw = 1140, gh = bottom - gy - 8;
        cv.roundRect(gx, gy, gw, gh, 18, '#05070b');
        cv.strokeRoundRect(gx, gy, gw, gh, 18, 2, withAlpha('#ffffff', 0.08));
        // the page is a record.js Recorder; the Store's mgu-render draws no pixel images, so each picture is drawn into the
        // page as vectors (pageview.js), scaled ks and placed where it sits on the glass (r: hud.js's reference box)
        const r = hud.rect(), ks = Math.min(1.7, (gh - 24) / Draw.IH);
        const vx = gx + Math.round((gw - r.w * ks) / 2), vy = gy + 16;
        const at = (q) => [vx + Math.round((q.x - r.x) * ks), vy + Math.round((q.y - r.y) * ks)];
        const off = settings.get('hud') === 'off' || !!hidden();
        try {
            const ts = toast.state(now);
            if (ts && settings.get('hud') !== 'off') {
                const tr = hud.toastRect(), p = at(tr);
                if (ts.opacity < 1) cv.alpha(ts.opacity);
                Toast.draw(new PageView(cv, p[0], p[1], ks, Toast.TW, Toast.TH), ts.item);
                if (ts.opacity < 1) cv.alpha(1);
            }
            const ls = off ? null : sign.state(now);
            if (ls) {
                const sr = LimitSign.rect(settings), p = at(sr);
                if (ls.opacity < 1) cv.alpha(ls.opacity);
                LimitSign.draw(new PageView(cv, p[0], p[1], ks, sr.w, sr.h), ls.limit, sr.w);
                if (ls.opacity < 1) cv.alpha(1);
            }
            // a simple pictogram here: a page draws no pixels
            const rs = off ? null : roadSign.state(now);
            if (rs) { const rr = RoadSign.rect(settings), p = at(rr); RoadSign.draw(new PageView(cv, p[0], p[1], ks, rr.w, rr.h), rs.sign, settings); }
            const ns = off ? null : navCard.state(now);
            if (ns) { const nr = NavCard.rect(settings, ns), p = at(nr); NavCard.draw(new PageView(cv, p[0], p[1], ks, nr.w, nr.h), ns.nav, nr.w, nr.h, ns.look, ns.diagram); }
        } catch (e) { if (!previewWarned) { previewWarned = true; log.warn('page preview: ' + (e && e.stack || e)); } }
        // BMW's own speed where it sits on the glass: on the X3 G01 (2026-11-09 photos) the digits end at x ~188 of the
        // reference box and stand on y ~225, km/h to their right
        const sy = vy + Math.round(225 * ks), sx = vx + Math.round(188 * ks);
        cv.text(G.isNum(d.speed) ? String(Math.round(d.speed)) : '--', sx, sy, Math.round(40 * ks), withAlpha('#ffffff', 0.55), { font: 'bold', align: 'right' });
        cv.text('km/h', sx + 10, sy, Math.round(14 * ks), withAlpha('#ffffff', 0.35), { font: 'bold' });
        cv.text("BMW's own speed", gx + 16, sy, 16, t.dim);

        // right: what the app is doing
        const rx = gx + gw + 28, rw = PW - rx - 24;
        G.panel(cv, t, rx, G.TOP + 8, rw, bottom - G.TOP - 16, null);
        const OK = '#2fd27a';
        let y = G.TOP + 44;
        const line = (text, col, bold) => { cv.text(text, rx + 20, y, bold ? 20 : 18, col || t.dim, bold ? { font: 'bold' } : undefined); y += bold ? 36 : 30; };
        const rule = () => { cv.fillRect(rx + 20, y - 18, rw - 40, 1, withAlpha(t.tick, 0.6)); y += 10; };
        const st = hud.status();
        line(st, /missing|disabled|not started|unavailable/.test(st) ? t.warn : /showing/.test(st) ? OK : t.dim, true);
        line(d.answered ? 'The car answers' : 'No answer from the car yet');
        if (d.cruise) line('Cruise control on the HUD' + (hidden() ? ' (signs and card held back)' : ''));
        rule();
        const ps = phone.status();
        line(ps, /last message/.test(ps) ? OK : /in use|no net|no CarPlay/.test(ps) ? t.warn : t.dim);
        if (settings.get('phoneLink') === 'on') line(position.status());
        rule();
        {
            const ls = sign.state(now), m = sign.mode();
            line(m === 'off' ? 'Speed limit sign off' : 'Speed limit sign: ' + (m === 'always' ? 'always' : 'on change / too fast') +
                (ls ? ' - showing ' + ls.limit + (ls.over ? ' (too fast)' : '') : sign.limit !== null ? ' - limit ' + sign.limit + ', not shown now' : ' - no limit known') + (sign.testing(now) ? ' (test)' : ''),
            ls ? (ls.over ? t.warn : OK) : t.dim);
            const rs = roadSign.state(now);
            line(!roadSign.on() ? 'Road signs off' : rs ? 'Road sign: ' + rs.sign.label + ', ' + Math.round(rs.sign.dist) + ' m' + (roadSign.testing(now) ? ' (test)' : '') : 'Road signs: none near', rs ? OK : t.dim);
            const ns = navCard.state(now);
            line(!navCard.on() ? 'Navigation card off' : ns ? 'Navigation card: ' + ns.key.split('#')[0].split('|').filter((x) => x).join(' ') + (navCard.testing(now) ? ' (test)' : '') : 'Navigation card: no guidance from the phone', ns ? OK : t.dim);
        }
        rule();
        const song = media.current(), ms = mw.status();
        if (/LOST/.test(ms)) line(ms, t.warn, true);                    // the media link is down: say so instead of the last song
        else line(settings.get('toast') === 'off' ? 'Song toast off' : song ? 'Last song: ' + song.title + (song.artist ? ' - ' + song.artist : '') : 'Song toast: waiting for a track');
        G.frame(cv, t, ['HUD'], 0, []);
        return ui.image('MAIN_GFX', cv);
    }
    ctx.loop('MAIN', 2, render);
    render().then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + e));
}
