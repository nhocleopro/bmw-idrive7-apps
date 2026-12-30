'use strict';
/**
 * values.js - the little of the car this app reads, read-only: its speed (the speed limit sign's "too fast"), whether
 * cruise control shows on the HUD (the signs then leave the HUD area to BMW, setting hudCruise), and BMW's own HUD
 * settings, logged when they change.
 *
 *   const vals = new Values(ctx);   vals.get() -> { speed: km/h | undefined, cruise: bool | undefined, answered: bool }
 *
 * Only what the car broadcasts on SOME/IP; nothing is written, no diagnostic request is made. No readouts any more
 * (0.7.0): the rev, temperature, tyre, fuel and unit watches went with them, and so did the kit's demo drive, which
 * ran 20 times a second whether or not it was shown.
 */
const isNum = (x) => typeof x === 'number' && isFinite(x);
const SPEED = { factor: 0.015625, invalid: 65535 };                     // Vehicle2.statusCarSpeed2, as M Vitals scales it
const SPEED_STALE_MS = 5000;

class Values {
    constructor(ctx) {
        this.log = ctx.log;
        this.x = {}; this.speedAt = 0; this.answered = false;
        const sub = (what) => (s) => this.log.info(what + ' ' + (s && s.error ? 'error: ' + s.error : 'subscribed'));
        const sc = (ctx.spec.config && ctx.spec.config.scaling && ctx.spec.config.scaling.speed) || SPEED;
        ctx.signals.watch('de.bmw.infotainment.vehicle.Vehicle2', '1', {
            statusCarSpeed2: (v) => {
                const raw = v && v.speedVehicleCentreOfGravity;
                if (!isNum(raw)) return;
                if (!this.answered) { this.answered = true; this.log.info('live car data'); }
                if (raw === sc.invalid) { delete this.x.speed; return; }
                this.x.speed = raw * sc.factor + (sc.offset || 0); this.speedAt = Date.now();
            },
        }, this.log).then(sub('speed'));
        // cruise control as the HUD shows it (DisplayDataServer.functionalLibraryData): logged on change
        ctx.signals.watch('de.bmw.infotainment.displaydataserver.DisplayDataServer', '1', {
            functionalLibraryData: (v) => {
                if (!v) return;
                const acc = v.activeCruiseControl || {};
                const sym = acc.symbolACC, bars = acc.barsColorACC, sp = v.cruiseCtrlSpeedHUD, lim = v.statusLimiter;
                // shown when the ACC symbol or bars are on, a set speed is valid (65535 = none), or the limiter is active
                const on = !!(sym && sym !== 'LDM_CAR_OFF' && sym !== 0) || !!(bars && bars !== 'LDM_OFF' && bars !== 0) || !!(acc.accBarsHUD > 0)
                    || (isNum(sp) && sp > 0 && sp < 65535) || !!(lim && lim !== 'STATUS_INACTIVE' && lim !== 0);
                const key = JSON.stringify([sym, bars, acc.accBarsHUD, v.cruiseCtrlSpeedHUD, v.statusLimiter]);
                if (key !== this.cruiseKey) { this.cruiseKey = key; this.log.info('cruise: acc ' + JSON.stringify(acc) + ' speedHUD ' + JSON.stringify(v.cruiseCtrlSpeedHUD) + ' limiter ' + JSON.stringify(v.statusLimiter) + ' -> ' + (on ? 'shown' : 'off')); }
                this.x.cruise = on;
                // what cruiselog.js writes when cruise control goes on or off: the set speed, its symbol, the speed BMW shows
                this.x.cruiseRaw = { set: isNum(sp) && sp > 0 && sp < 65535 ? sp : null, symbol: v.ldmSymColor, bmw: v.speed && isNum(v.speed.kmH) ? v.speed.kmH : null };
            },
        }, this.log).then(sub('cruise'));
        // BMW's own HUD settings (Head-Up Display > Displayed information): logged raw on every change
        ctx.signals.watch('de.bmw.infotainment.KombiIF', '1', {
            statusHUDSelection: (v) => { const j = JSON.stringify(v); if (j !== this.rawHudSel) { this.rawHudSel = j; this.log.info('bmw hud: selection ' + j); } },
            configurationHUD: (v) => { const j = JSON.stringify(v); if (j !== this.rawHudConf) { this.rawHudConf = j; this.log.info('bmw hud: configuration ' + j); } },
        }, this.log).then(sub('bmw hud'));
    }

    get() {
        const o = { answered: this.answered, cruise: this.x.cruise, cruiseRaw: this.x.cruiseRaw };
        if (isNum(this.x.speed) && Date.now() - this.speedAt <= SPEED_STALE_MS) o.speed = this.x.speed;
        return o;
    }
}

module.exports = Values;
