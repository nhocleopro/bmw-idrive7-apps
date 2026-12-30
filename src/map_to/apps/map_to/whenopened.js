'use strict';
/**
 * whenopened.js - run(ctx, page): the app's page, once the driver has it open. A head unit that starts the app with the
 * car may give it its screens too (the X3 does: start reason AUTOSTART, seen 23 Dec 2026), so impl.start alone does not
 * mean the page is open: then page() waits for the page to be shown the first time (as the kit's Redline does), and only
 * the background runs. Opened from its tile: at once.
 */
const PAGE = 'MAIN';
function run(ctx, page) {
    const { ui, log } = ctx;
    const withCar = !!ctx.app && String(ctx.app.startReason) === 'AUTOSTART';
    if (!withCar || (ui.isVisible && ui.isVisible(PAGE))) return page(ctx);
    log.info('started with the car: the page waits until it is opened');
    let done = false;
    ui.onVisible((name, on) => {
        if (done || !on || name !== PAGE) return;
        done = true;
        log.info('the page is opened');
        Promise.resolve().then(() => page(ctx)).catch((e) => log.error('page: ' + (e && e.stack || e)));
    });
    return null;
}
module.exports = { run };
