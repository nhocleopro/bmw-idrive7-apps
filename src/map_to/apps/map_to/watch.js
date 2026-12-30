'use strict';
/**
 * watch.js - cruise control (its set speed, and when the big map gives way to BMW's driving view) and Check Control pop-ups.
 * Reads broadcasts only.
 */
const isNum = (v) => typeof v === 'number' && isFinite(v);

/** Cruise control or the limiter shown (as hud_widgets values.js, seen on the X3 2026-11). */
function cruiseOn(v) {
    if (!v) return false;
    const acc = v.activeCruiseControl || {};
    const sym = acc.symbolACC, bars = acc.barsColorACC, sp = v.cruiseCtrlSpeedHUD, lim = v.statusLimiter;
    return !!(sym && sym !== 'LDM_CAR_OFF') || !!(bars && bars !== 'LDM_OFF') || acc.accBarsHUD > 0 ||
        (isNum(sp) && sp > 0 && sp < 65535) || !!(lim && lim !== 'STATUS_INACTIVE');
}

/** Driver assistance with a picture of its own (ACC: the car ahead, the gap; the car steering, hands asked for): BMW's view matters then. The X3 has plain cruise control. */
function assistOn(v) {
    const acc = (v && v.activeCruiseControl) || {}, sym = acc.symbolACC, bars = acc.barsColorACC, tja = (v && v.trafficJamAssist) || {};
    return !!(sym && sym !== 'LDM_CAR_OFF') || !!(bars && bars !== 'LDM_OFF') || acc.accBarsHUD > 0 ||
        /_(GREEN|YELLOW|RED)$/.test(String(tja.steeringWheel)) || tja.ldmHandsSymbol === 'LDM_HANDS_ON';
}

/**
 * The set speed, for the pill under our speed: { speed, active } or null. The car may send the number for a while only
 * (6 to 32 s on the X3, 2026-11): as long as ldmSymColor says cruise control is on, the last one stands.
 */
const SYM = { LDM_OFF: 0, LDM_ACTIVE: 1, LDM_UEBERTRETEN: 2, LDM_STANDBY: 3, LDM_CRITICAL: 4, LDM_BRAKE_ONLY: 5 };
class SetSpeed {
    constructor() { this.last = null; }
    feed(v) {
        const sp = v && v.cruiseCtrlSpeedHUD, raw = v && v.ldmSymColor, sym = isNum(raw) ? raw : SYM[raw];
        if (isNum(sp) && sp > 0 && sp < 400) this.last = sp;
        else if (!(sym >= 1 && sym <= 5)) this.last = null;
        return this.last === null ? null : { speed: Math.round(this.last), active: sym !== 3 };
    }
}

/** The Check Control numbers listed: 0 none, 65534 / 65535 no value (KombiIF statusMenuCCMessage). */
function listed(msg) {
    return [1, 2, 3].map((i) => (msg ? msg['numberCheckControlMessage' + i] : 0)).filter((n) => isNum(n) && n > 0 && n < 65534);
}

/** Open from a new message until it leaves the list, CC_MAX_MS at most (some stay listed after their pop-up). */
const CC_MAX_MS = 15000;
class CheckControl {
    constructor() { this.ids = null; this.until = 0; this.fresh = []; }
    feed(msg, now) {
        const ids = listed(msg), first = this.ids === null;
        const fresh = first ? [] : ids.filter((n) => this.ids.indexOf(n) < 0);
        this.ids = ids;
        if (fresh.length) { this.fresh = fresh; this.until = now + CC_MAX_MS; }
        else if (!this.fresh.some((n) => ids.indexOf(n) >= 0)) this.until = 0;
    }
    open(now) { return now < this.until; }
}

module.exports = { cruiseOn, assistOn, SetSpeed, listed, CheckControl, CC_MAX_MS };
