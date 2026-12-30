'use strict';
/**
 * pages.js - what the right-hand side can show, after BMW's own on-board computer pages. A page is
 * { hero: { v, u, tone }, items: [{ label, v, u, tone }] x 2 } - one large value and two lines - or { song: { title, artist } }
 * or { g: [sideways, along] } or { wheels: [{ v, tone, temp }] x 4, unit } (front left, front right, rear left, rear right). A value the car does not send is left out (null).
 */
const isNum = (v) => typeof v === 'number' && isFinite(v);
const hm = (m) => Math.floor(m / 60) + ':' + (m % 60 < 10 ? '0' : '') + (m % 60);
const val = (x, v, u, tone) => (isNum(x) ? { v: String(v), u: u || '', tone: tone || '' } : null);
const p1 = (p) => (isNum(p) ? p.toFixed(1) : '--');
const deg = (x) => Math.round(x);

/* every value "My values" can show; label: what stands before it on a line */
const VALUES = {
    gear: { label: 'Gear', get: (v) => { const t = v.stage && v.stage !== 'D' ? v.stage : v.gear ? (v.program || 'D') + v.gear : v.stage || ''; return t ? { v: t, u: '', tone: '' } : null; } },
    range: { label: 'Range', get: (v) => val(v.range, Math.round(v.range), 'km', v.range < 50 ? 'crit' : v.range < 100 ? 'warn' : '') },
    fuel: { label: 'Fuel', get: (v) => val(v.fuel, Math.round(v.fuel), 'L', v.fuel < 7 ? 'crit' : v.fuel < 12 ? 'warn' : '') },
    oil: { label: 'Oil', get: (v) => val(v.oil, deg(v.oil), '\u00b0C', v.oil > 125 ? 'crit' : v.oil > 115 ? 'warn' : '') },
    coolant: { label: 'Coolant', get: (v) => val(v.coolant, deg(v.coolant), '\u00b0C', v.coolant > 112 ? 'crit' : v.coolant > 105 ? 'warn' : '') },
    outside: { label: 'Outside', get: (v) => val(v.outside, deg(v.outside), '\u00b0C') },
    boost: { label: 'Boost', get: (v) => val(v.boost, isNum(v.boost) ? v.boost.toFixed(1) : '', 'bar') },
};
const item = (id, v) => { const x = VALUES[id], r = x && x.get(v); return r ? Object.assign({ label: x.label }, r) : null; };
const line = (label, r) => (r ? Object.assign({ label }, r) : null);

const PAGES = {
    own: { label: 'My values', make: (v, o) => { const r = o.rows || []; return { hero: item(r[0], v), items: [item(r[1], v), item(r[2], v)] }; } },
    trip: { label: 'Trip', make: (v) => ({ hero: val(v.avgFuel, isNum(v.avgFuel) ? v.avgFuel.toFixed(1) : '', 'l/100'),
        items: [line('Average', val(v.avgSpeed, Math.round(v.avgSpeed), 'km/h')), isNum(v.tripKm) ? line('Trip', val(v.tripKm, Math.round(v.tripKm), 'km')) : line('Time', val(v.tripMin, isNum(v.tripMin) ? hm(v.tripMin) : '', 'h'))] }) },
    media: { label: 'Now playing', make: (v, o) => ({ song: o.song && (o.song.title || o.song.artist) ? { title: o.song.title || '', artist: o.song.artist || '' } : null, items: [] }) },
    tyres: { label: 'Tyres', make: (v) => {
        const t = v.tyres, c = v.tyreTemps || [], any = !!t && t.some(isNum); if (!any) return { hero: null, items: [] };
        // only the four wheels, each at its own corner of the car (the user's wish: no largest or smallest of them on top)
        return { wheels: [0, 1, 2, 3].map((i) => ({ v: p1(t[i]), tone: isNum(t[i]) && t[i] < 1.8 ? 'crit' : '', temp: isNum(c[i]) ? deg(c[i]) + '\u00b0C' : '' })), unit: 'bar', items: [] };
    } },
    sport: { label: 'Power and torque', make: (v) => ({ hero: isNum(v.torque) && isNum(v.rpm) ? { v: String(Math.round(Math.max(0, v.torque) * v.rpm / 9549)), u: 'kW', tone: '' } : null,
        items: [line('Torque', val(v.torque, Math.round(Math.max(0, v.torque)), 'Nm')), item('boost', v)] }) },
    gforce: { label: 'G-force', make: (v) => ({ g: isNum(v.gLat) && isNum(v.gLong) ? [v.gLat, v.gLong] : null, items: [] }) },
};
const IDS = Object.keys(PAGES);
const make = (id, v, o) => (PAGES[id] || PAGES.own).make(v, o || {});
/** The page after id among those switched on (id itself when it is the only one). */
function next(id, on) {
    const list = IDS.filter((k) => on.indexOf(k) >= 0);
    if (!list.length) return id;
    const i = IDS.indexOf(id);
    return list.find((k) => IDS.indexOf(k) > i) || list[0];
}

/** The BC button on the end of the indicator stalk (Light.IndicatorSteeringColumn, bit 0x40 as Cockpit+ found it on a
 *  KOMBI4): a short press. Held longer it resets BMW's trip, so that is not ours. The car sends it in two fields. */
class BcButton {
    constructor(onPress) { this.onPress = onPress; this.down = {}; this.last = -Infinity; }
    feed(field, msg, now) {
        const raw = msg && msg.operationColumnStalks;
        if (!isNum(raw) || raw >= 255) return;
        if ((raw & 0x40) !== 0) { if (this.down[field] === undefined) this.down[field] = -Infinity; else if (this.down[field] === null) this.down[field] = now; return; }
        const at = this.down[field];
        this.down[field] = null;
        if (isNum(at) && now - at <= 1200 && now - this.last > 650) { this.last = now; this.onPress(); }
    }
}

module.exports = { PAGES, IDS, VALUES, make, next, BcButton };
