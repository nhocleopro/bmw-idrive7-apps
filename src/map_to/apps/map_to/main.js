'use strict';
/**
 * Big Map (trial) - the phone's map (Maps on cluster) across the instrument cluster, behind dials this app draws.
 * Off after the install: nothing touches the cluster until the switch on this page is pressed.
 * Needs cluster-render and Maps on cluster (robertnisipeanu/idrive-apps); sharp from 0.10.0 / 0.18.0 on.
 */
const mgu = require('./kit/mgu');
const { withAlpha } = require('./kit/canvas');
const Gauges = require('./kit/gauges');
const Runtime = require('./runtime');
const WhenOpened = require('./whenopened');
const Design = require('./design');
const Pages = require('./pages');
const Previews = require('./previews');

const PW = 1600, PH = 520, COLS = 3;
const TONES = { ok: '#2fd27a', warn: '#ffb020' };

mgu.run({
    // started with the car (app.json "autostart"): no page, only the map
    async background(bg) { return Runtime.create(bg); },
    start: (ctx) => WhenOpened.run(ctx, page),
});

async function page(ctx) {
    const { ui, settings, log } = ctx;
    const rt = ctx.background || Runtime.create(ctx), { map, page, nextPage, isOn, aside } = rt;
    rt.open();
    const step = (k, list) => settings.set(k, list[(list.indexOf(settings.get(k)) + 1) % list.length]);
    const styles = Object.keys(Design.DIALS), chosen = () => (Design.DIALS[settings.get('dials')] ? settings.get('dials') : 'stock');
    const toggle = () => settings.set('map', isOn() ? 'off' : 'on'), nextStyle = () => step('dials', styles), nextFont = () => step('font', Object.keys(Design.FONTS)), nextColours = () => step('theme', Object.keys(Design.THEMES));
    ui.onClick('BTN_MAP', toggle);
    ui.onClick('BTN_DIALS', nextStyle);
    ui.onClick('BTN_PAGE', nextPage);
    // where the kit runs the screen these stand on the page itself
    ['BTN_MAP', 'BTN_DIALS', 'BTN_PAGE'].forEach((b) => { if (ctx.hideButton) ctx.hideButton(b); });

    function render() {
        const t = ctx.theme(), cv = ctx.canvas(PW, PH).clear(t.bg), bottom = Gauges.pageBottom(cv), top = Gauges.TOP + 10;
        const cur = chosen(), look = Design.dial(cur), x0 = 24, w = 800, h = 300;
        // left: the chosen style's picture, and what is going on
        const pic = Previews.get(cur);
        cv.roundRect(x0, top, w, h, 12, '#000000');
        if (pic && cv.image) cv.image(pic.id, x0, top, w, h);
        else cv.text(look.label, x0 + w / 2, top + h / 2 + 12, 40, t.text, { align: 'center', font: 'bold' });
        const st = rt.tripped() ? { text: 'Switched off: it ended badly 3 times', tone: 'warn' } : map.status(isOn(), aside()), lim = rt.limitStatus(), ls = map.layoutStatus();
        let y = top + h + 34;
        [['Big map', st], ['Speed limit', lim], ['Guidance', rt.guideStatus()], ['Map picture', ls]].forEach((q) => { cv.text(q[0], x0 + 4, y, 20, t.dim, { font: 'bold' }); cv.text(q[1].text, x0 + 150, y, 20, TONES[q[1].tone] || t.text, { font: 'bold' }); y += 30; });
        // as wide as their longest label needs: the kit doesn't shrink one
        const bx = [0, 134, 390, 584].map((x) => x0 + x), bw = [126, 248, 186, 216], by = bottom - 54;
        Gauges.button(cv, t, bx[0], by, bw[0], 46, isOn() ? 'Big map: on' : 'Big map: off', toggle, { key: 'map', primary: isOn() });
        Gauges.button(cv, t, bx[1], by, bw[1], 46, 'Right: ' + rt.rightLabel(), nextPage, { key: 'page' });
        Gauges.button(cv, t, bx[2], by, bw[2], 46, 'Font: ' + Design.FONTS[Design.font(settings.get('font'))].label, nextFont, { key: 'font' });
        if (look.kind !== undefined && !look.lux) Gauges.button(cv, t, bx[3], by, bw[3], 46, 'Colour: ' + Design.theme(settings.get('theme')).label, nextColours, { key: 'colours' });
        // right: every style, a press takes it at once
        const gx = x0 + w + 24, gw = PW - gx - 24, rows = Math.ceil(styles.length / COLS), cw = (gw - (COLS - 1) * 8) / COLS, ch = Math.min(64, (bottom - top - 40 - (rows - 1) * 8) / rows);
        cv.text('Cluster style', gx + 2, top + 22, 24, t.text, { font: 'bold' });
        styles.forEach((k, i) => {
            const sx = gx + (i % COLS) * (cw + 8), yy = top + 36 + Math.floor(i / COLS) * (ch + 8), on = k === cur, label = Design.DIALS[k].label.replace(/ style$/, '');
            if (Gauges.button(cv, t, sx, yy, cw, ch, label, () => settings.set('dials', k), { key: 'style:' + k, primary: on })) return;
            cv.roundRect(sx, yy, cw, ch, 10, on ? t.sel || t.accent : withAlpha('#ffffff', 0.08));
            cv.text(label, sx + cw / 2, yy + ch / 2 + 7, 20, t.text, { align: 'center', font: 'bold' });
        });
        Gauges.frame(cv, t, ['Big Map'], 0, []);
        return ui.image('MAIN_GFX', cv);
    }
    ctx.loop('MAIN', 4, render);
    render().then(() => log.info('first frame done')).catch((e) => log.warn('first render: ' + e));
}
