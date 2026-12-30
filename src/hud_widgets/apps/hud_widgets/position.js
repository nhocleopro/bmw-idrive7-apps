'use strict';
/**
 * position.js - does the car give an app its position? A read-only probe of the interfaces the catalog
 * lists (docs/PHONE_LINK_FINDINGS.md section 3), and the fix when one of them answers:
 *
 *   1. de.bmw.infotainment.navigation.positioning.Positioning (Main_Instance): currentLocation
 *      { coordinatesValid, latitude, longitude (Double, degrees), height }, rawPositionData { fixType, heading,
 *      position { latitude, longitude } } - the navigation's own position, the best source if it is sent.
 *      (de.bmw.infotainment.GPSData was probed too until 0.6: on the X3 it carries no value, 2026-11-12.)
 *
 * The first event of each field is logged whole ("position: first <field>: ...") so one drive answers
 * which of them the X3 broadcasts and how fast. Nothing is written anywhere.
 *
 *   const pos = new Position(ctx);   pos.fields() -> { carGps: { lat, lon, heading, fix, at } } or {}
 *   pos.status() -> one line for the page
 */
const POSITIONING = 'de.bmw.infotainment.navigation.positioning.Positioning';
const STALE_MS = 10000;
const isNum = (x) => typeof x === 'number' && isFinite(x);
const enumName = (v) => (v && typeof v === 'object' ? (v.name !== undefined ? v.name : v.value) : v);

class Position {
    constructor(ctx) {
        this.log = ctx.log;
        this.fix = null; this.at = 0; this.seen = {}; this.counts = {}; this.raw = {};
        const sig = ctx.signals;
        if (!sig || !sig.watch) return;
        const first = (field, v) => {
            this.counts[field] = (this.counts[field] || 0) + 1;
            if (this.seen[field]) return;
            this.seen[field] = true;
            let s = ''; try { s = JSON.stringify(v); } catch (e) { s = String(v); }
            this.log.info('position: first ' + field + ': ' + s.slice(0, 600));
        };
        sig.watch(POSITIONING, 'Main_Instance', {
            currentLocation: (v) => {
                first('Positioning.currentLocation', v);
                if (!v) return;
                const valid = v.coordinatesValid === undefined || v.coordinatesValid === true || v.coordinatesValid === 1;
                if (valid && isNum(v.latitude) && isNum(v.longitude) && (v.latitude !== 0 || v.longitude !== 0)) this._set(v.latitude, v.longitude, null, 'Positioning');
            },
            rawPositionData: (v) => {
                first('Positioning.rawPositionData', v);
                if (!v) return;
                const p = v.position || {}, fix = enumName(v.fixType);
                if (isNum(p.latitude) && isNum(p.longitude) && (p.latitude !== 0 || p.longitude !== 0) && !/NO_FIX|^0$/.test(String(fix))) this._set(p.latitude, p.longitude, isNum(v.heading) ? v.heading : null, 'Positioning', String(fix));
            },
        }, this.log).then((s) => this.log.info('position Positioning ' + (s && s.error ? 'error: ' + s.error : 'subscribed')));
    }
    _set(lat, lon, heading, source, fix) {
        const had = !!this.fix;
        this.fix = { lat: lat, lon: lon, heading: heading, fix: fix || '', source: source };
        this.at = Date.now();
        if (!had) this.log.info('position: fix from ' + source + ' ' + lat.toFixed(5) + ', ' + lon.toFixed(5));
    }
    fields() {
        if (!this.fix || Date.now() - this.at > STALE_MS) return {};
        return { carGps: Object.assign({ at: this.at }, this.fix) };
    }
    status() {
        if (this.fix) return 'Car position: ' + this.fix.source + (Date.now() - this.at > STALE_MS ? ' (stale)' : '') + ' ' + this.fix.lat.toFixed(4) + ', ' + this.fix.lon.toFixed(4);
        const seen = Object.keys(this.counts);
        if (!seen.length) return 'Car position: no event yet';
        return 'Car position: events but no fix: ' + seen.map((k) => k.split('.').pop() + ' x' + this.counts[k]).join(', ');
    }
}
module.exports = Position;
