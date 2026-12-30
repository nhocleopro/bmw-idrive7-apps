'use strict';
const assert = require('assert'), D = require('../apps/map_to/cardata');
let t = 1000; const c = new D.CarData(), h = c.handlers(() => t), V = 'de.bmw.infotainment.vehicle.Vehicle2';
assert(!c.speedFresh(t), 'nothing yet');
h[V].statusCarSpeed2({ speedVehicleCentreOfGravity: 78 * 64 }); assert.strictEqual(c.v.speed, 78); assert(c.speedFresh(t + 1999)); assert(!c.speedFresh(t + 2000));
t = 9000; h[V].statusCarSpeed2({ speedVehicleCentreOfGravity: 65535 }); assert(!c.speedFresh(t), 'no value does not count');
h[V].statusCarSpeed2({ speedVehicleCentreOfGravity: 0 }); assert(c.speedFresh(t) && D.shownSpeed(c.v.speed, 'bmw') === 0);
assert.strictEqual(D.shownSpeed(100, 'bmw'), 103); assert.strictEqual(D.shownSpeed(100, 'true'), 100); assert.strictEqual(D.shownSpeed(undefined, 'bmw'), null);
const G = h['de.bmw.infrastructure.VehicleInformation'], P = require('../apps/map_to/pages'), row = (id) => { const x = P.VALUES[id] && P.VALUES[id].get(c.v); return { text: x ? x.v + (x.u ? ' ' + x.u : '') : '', tone: x ? x.tone : '' }; };
G.statusGearboxDrive({ statusActualGearDrive: 'G4', statusActualStageDrive: 'D' }); assert.strictEqual(row('gear').text, 'D4');
h['de.bmw.infotainment.misc.MDrive'].dataDisplayGearbox({ displayProgramGearbox: 2 }); assert.strictEqual(row('gear').text, 'S4');
G.DataPowerTrain2({ statusGearSelectionDrive: 3 }); assert.strictEqual(row('gear').text, 'P'); G.DataPowerTrain2({ statusGearSelectionDrive: '_6' }); assert.strictEqual(row('gear').text, 'S6');
h['de.bmw.infotainment.vehicle.CDS'].statusEngineTemperature({ temperatureEngineDrive: 138, temperatureEngineOilDrive: 255 }); assert.strictEqual(row('coolant').text, '90 \u00b0C'); assert.strictEqual(row('oil').text, '');
h['de.bmw.infotainment.KombiIF'].statusRangeTankStatus({ range: 45, fluidLevelFuelTank: 255 }); assert.deepStrictEqual(row('range'), { text: '45 km', tone: 'crit' }); assert.strictEqual(row('fuel').text, '');
h['de.bmw.infotainment.vehicle.TPMS'].statusTyrePressure({ actualValuePressureTyreFLH: 24, actualValuePressureTyreFRH: 350, actualValuePressureTyreRLH: 2500, actualValuePressureTyreRRH: 65535 }); { const q = P.make('tyres', c.v); assert.deepStrictEqual(q.wheels.map((x) => x.v), ['2.4', '2.4', '2.5', '--']); assert.strictEqual(q.hero, undefined, 'four wheels and nothing on top'); assert.deepStrictEqual(P.make('tyres', { tyres: [2.4, 1.7, null, 2.4] }).wheels.map((x) => x.tone), ['', 'crit', '', '']); assert.strictEqual(P.make('tyres', {}).wheels, undefined); }
h['de.bmw.infotainment.vehicle.TPMS'].statusTyreTemperature({ actualValueTemperatureTyreFLH: 71, actualValueTemperatureTyreFRH: 28, actualValueTemperatureTyreRLH: 65535 }); assert.deepStrictEqual(P.make('tyres', c.v).wheels.map((x) => x.temp), ['31\u00b0C', '-12\u00b0C', '', ''], 'degrees + 40; none sent: nothing drawn');
assert.deepStrictEqual(P.make('tyres', { tyres: [2.4, 2.4, 2.5, 2.5] }).wheels.map((x) => x.temp), ['', '', '', '']);
assert.strictEqual(row('off').text, ''); assert.strictEqual(row(undefined).text, '');
const K = 'de.bmw.infotainment.KombiIF', page = (id) => { const x = P.make(id, c.v, { rows: [] }); return [x.hero].concat(x.items).map((r) => (r ? (r.label ? r.label + ' ' : '') + r.v + (r.u ? ' ' + r.u : '') : '')); };
h[K].statusBordcomputerAverage({ consumptionAverage1BC1: 74, statusUnitOfMeasurementConsumptionBC: 1, speedAverage1BC1: 463 });
h[K].statusBordcomputerTravelData({ wayPassed: 128, rideDurationHours: 2, rideDurationMinutes: 5 });
assert.deepStrictEqual(page('trip'), ['7.4 l/100', 'Average 46 km/h', 'Trip 128 km']);
h[K].statusBordcomputerTravelData({ wayPassed: 65533, rideDurationHours: 65535, rideDurationMinutes: 255 }); assert.strictEqual(page('trip')[2], '', '65533 km is no value');
h[K].statusBordcomputerAverage({ consumptionAverage1BC1: 100, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_KM_S_L', speedAverage1BC1: 4095 }); assert.deepStrictEqual(page('trip').slice(0, 2), ['10.0 l/100', '']);
h[K].statusBordcomputerAverage({ consumptionAverage1BC1: 74, statusUnitOfMeasurementConsumptionBC: 'VERBRAUCH_IN_L_S_100KM' }); assert.strictEqual(page('trip')[0], '7.4 l/100');
h['de.bmw.infotainment.drivingexcitement.FES'].statusActualValueTorque2({ actualValueTorqueCrankshaft: 2677 }); h['de.bmw.infotainment.vehicle.CDS'].statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 17200 }); assert.deepStrictEqual(page('sport').slice(0, 2), ['142 kW', 'Torque 315 Nm']);
assert.strictEqual(P.make('gforce', c.v, {}).g, null); h['de.bmw.infotainment.vehicle.CDS2'].statusLateralAccelerationMassCenter({ lateralAccelerationCentreOfGravity: 32500 }); h['de.bmw.infotainment.vehicle.CDS2'].statusLongitudinalAccelerationMassCenter({ longitudinalAccelerationCentreOfGravity: 32500 }); assert.deepStrictEqual(P.make('gforce', c.v, {}).g, [0, 0]);
assert.strictEqual(P.next('own', P.IDS), 'trip'); assert.strictEqual(P.next('gforce', P.IDS), 'own'); assert.strictEqual(P.next('own', ['own', 'media']), 'media'); assert.strictEqual(P.next('own', ['own']), 'own'); assert.strictEqual(P.next('own', []), 'own');
let presses = 0; const b = new P.BcButton(() => presses++), f = (k, x, at) => b.feed(k, { operationColumnStalks: x }, at);
f('a', 0, 0); f('b', 0, 0); f('a', 64, 1000); f('b', 64, 1005); f('a', 0, 1200); f('b', 0, 1205); assert.strictEqual(presses, 1, 'one press, two fields');
f('a', 4, 3000); f('a', 1, 3100); f('a', 0, 3200); assert.strictEqual(presses, 1, 'flash and indicators do not count');
f('a', 64, 5000); f('a', 0, 8000); assert.strictEqual(presses, 1, 'held: BMW resets its trip'); f('a', 255, 9000); f('a', 65, 9100); f('a', 1, 9300); assert.strictEqual(presses, 2, 'with the indicator on');
const r0 = c.rpmAt; assert(c.rpmFresh(r0 + 1999) && !c.rpmFresh(r0 + 2000));
const R = require('../apps/map_to/readouts'), FONTS = Object.keys(require('../apps/map_to/design').FONTS);
FONTS.forEach((font) => '0123456789-.DSMPRN'.split('').forEach((x) => assert(R.fonts('big', font).fill.glyphs.get(x.charCodeAt(0)), font + ' ' + x)));
const wide = { stage: 'D', gear: 8, program: 'S', range: 1010, oil: 126, coolant: 113, outside: -12, avgFuel: 11.4, avgSpeed: 128, tripKm: 1280, tripMin: 725, tyres: [2.4, 2.4, 2.5, 2.5], tyreTemps: [131, -12, 100, 99], torque: 660, rpm: 6900, boost: 1.2, fuel: 65 };
FONTS.forEach((font) => ['dials', 'screen', 'inner', 'pane'].forEach((place) => P.IDS.forEach((id) => [['gear', 'range', 'oil'], ['range', 'coolant', 'outside'], ['oil', 'boost', 'fuel']].forEach((rows) => {
    const L = R.layout(place, P.make(id, wide, { rows, song: { title: 'M\u1ed9t b\u00e0i h\u00e1t c\u00f3 t\u00ean r\u1ea5t r\u1ea5t d\u00e0i kh\u00f4ng v\u1eeba', artist: '\u0110\u01b0\u1eddng \u1ebf' } }), font), f = (l) => R.fonts(l.font, font).fill;
    L.forEach((l) => { assert(f(l).measure(l.text, l.h, 0).width <= l.w + 1, font + ' ' + place + ' ' + id + ': ' + l.text); Array.from(l.text).forEach((x) => assert(f(l).glyphs.get(x.codePointAt(0)), 'letter ' + x)); });
    if (id === 'tyres') { assert.deepStrictEqual(L.filter((l) => /^(value|label)/.test(l.slot)).map((l) => [l.slot, l.text, l.align]), [['value0', '131\u00b0C', 'right'], ['label0', '-12\u00b0C', 'left'], ['value1', '100\u00b0C', 'right'], ['label1', '99\u00b0C', 'left']], 'the other pages\' lines, aligned as there'); return; }
    for (let i = 0; i < 2; i++) { const a = L.find((l) => l.slot === 'label' + i), b = L.find((l) => l.slot === 'value' + i); if (a && b) assert(a.x + f(a).measure(a.text, a.h, 0).width + 8 <= b.x + b.w - f(b).measure(b.text, b.h, 0).width, font + ' ' + place + ' ' + id + ' touches: ' + a.text + ' ' + b.text); }
}))));
console.log('PASS values, pages, BC button, layout');
/* BMW's own uneven scale, and the needle on it */
const C = require('../apps/map_to/bmwcurve');
C.SPEEDS.forEach((s, i) => assert(Math.abs(C.speedAt(s) - i / 7) < 1e-9, 'scale ' + s)); assert(Math.abs(C.speedAt(80) - 3.5 / 7) < 1e-9); assert.strictEqual(C.speedAt(300), 1); assert.strictEqual(C.speedAt(-5), 0);
let last = -1; for (let s = 0; s <= 260; s++) { const t = C.speedAt(s); assert(t > last); last = t; const n = C.needle(t, 6, 150); assert(n.every((x) => isFinite(x) && x > -20 && x < 724), 'needle ' + s + ' ' + n); assert(Math.abs(Math.hypot(n[2] - n[0], n[3] - n[1]) - 144) < 0.5); }
{ const X = require('../apps/map_to/extras'); let w = -1; for (let s = 0; s <= 260; s++) { const t = X.volvoAt(s); assert(t > w && t <= 1); w = t; } assert.strictEqual(X.volvoAt(100), 0.5); assert.strictEqual(X.volvoAt(300), 1); assert.strictEqual(X.volvoAt(-3), 0); }
console.log('PASS BMW scale');
