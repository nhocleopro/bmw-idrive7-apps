'use strict';
/* Started with the car: the kit's background, no page, no ctx.ui. Also the guard. */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const R = require('../apps/map_to/runtime'), { Guard, LIMIT, GOOD_MS } = require('../apps/map_to/guard'), spec = require('../apps/map_to/app.json');
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bm-')), logs = [], log = {}; ['info', 'warn', 'error'].forEach((k) => { log[k] = (m) => logs.push(k + ' ' + m); });
process.env.MAP_TO_LOG_DIR = path.join(dir, 'shared');
const settings = (over) => { const v = {}, fns = []; spec.settings.forEach((s) => { v[s.key] = s.default; }); Object.assign(v, over); return { get: (k) => v[k], set(k, x) { v[k] = x; fns.forEach((f) => f(k, x)); }, onChange: (f) => fns.push(f) }; };
const watched = {}, bg = (over, more) => Object.assign({ log, settings: settings(over), spec, dataDir: dir, onPanic() {}, signals: { watch: async (i, n, h) => { Object.assign(watched[i] = watched[i] || {}, h); return { iface: i }; } } }, more);
assert.strictEqual(spec.autostart, true); assert(/async background\(bg\)/.test(fs.readFileSync(path.join(__dirname, '../apps/map_to/main.js'), 'utf8')), 'main.js gives the kit a background');
let a = R.create(bg({ map: 'on' })); assert.strictEqual(a.aside(), 'the car is starting'); a.open(); assert.strictEqual(a.aside(), '');
Object.keys(spec.signals).forEach((i) => assert(watched[i], 'background watches ' + i));
a = R.create(bg({ map: 'on' }, { holdMs: 0 })); assert.strictEqual(a.aside(), '', 'runs by itself after the wait');
a = R.create(bg({ map: 'on', auto: 'off' }, { holdMs: 0 })); assert.strictEqual(a.aside(), 'open the app to start'); a.open(); assert.strictEqual(a.aside(), '');
fs.rmSync(path.join(dir, 'map_guard.json'), { force: true });
for (let i = 0; i < LIMIT; i++) { const g = new Guard(dir); assert(!g.tripped()); g.tick(1, 5); g.tick(1, GOOD_MS); }
assert(new Guard(dir).tripped(), 'three runs that never stood a minute');
const s = bg({ map: 'on' }, { holdMs: 0 }), t = R.create(s); assert.strictEqual(s.settings.get('map'), 'off'); assert(t.tripped());
s.settings.set('map', 'on'); assert(!t.tripped() && !new Guard(dir).tripped(), 'switched on by the driver: from the start');
const tries = () => new Guard(dir).tries, fresh = () => { new Guard(dir).clear(); return new Guard(dir); };
let g = fresh(); g.tick(1, 5); assert.strictEqual(tries(), 1); g.tick(0, 5000); g.tick(1, 6000); g.tick(1, GOOD_MS + 100); assert.strictEqual(tries(), 1, 'a restart of the renderer starts the minute again'); g.tick(1, 6000 + GOOD_MS); assert.strictEqual(tries(), 0, 'no phone: our layers alone are proof enough');
g.tick(2, 200000); assert.strictEqual(tries(), 1, 'the phone comes later: the map is on trial'); g.tick(1, 210000); g.tick(1, 200000 + GOOD_MS); assert.strictEqual(tries(), 0, 'the phone left, the cluster is fine'); g.tick(2, 400000); assert.strictEqual(tries(), 0, 'tried once a run');
g = fresh(); g.tick(2, 5); g.stopped(); assert.strictEqual(tries(), 0, 'a short drive ended in good order');
g = fresh(); g.tick(2, 5); g.tick(2, 5 + GOOD_MS); g.bad(); assert.strictEqual(tries(), 1, 'kept off by cluster-render counts');
// held up for longer than a value lives: what came meanwhile is read before the values count as late
const V2 = watched['de.bmw.infotainment.vehicle.Vehicle2'], CDS = watched['de.bmw.infotainment.vehicle.CDS'], BM = require('../apps/map_to/bigmap'), make = BM.create; let seen = null; BM.create = (o) => { seen = o; return make(o); };
fs.rmSync(path.join(dir, 'map_guard.json'), { force: true }); a = R.create(bg({ map: 'on' }, { holdMs: 0 })); BM.create = make;
V2.statusCarSpeed2({ speedVehicleCentreOfGravity: 3200 }); CDS.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 8000 }); assert(seen.look().values.speed !== null);
{ const FL = watched['de.bmw.infotainment.displaydataserver.DisplayDataServer'], plain = { cruiseCtrlSpeedHUD: 80, ldmSymColor: 'LDM_ACTIVE', activeCruiseControl: { symbolACC: 'LDM_CAR_OFF', barsColorACC: 'LDM_OFF', accBarsHUD: 0 }, speed: { kmH: 52 } }, acc = Object.assign({}, plain, { activeCruiseControl: { symbolACC: 'LDM_CAR_ON', accBarsHUD: 3 } });
    for (const [how, a1, a2] of [['auto', '', 'cruise control is on'], ['keep', '', ''], ['aside', 'cruise control is on', 'cruise control is on']]) { const b = bg({ map: 'on', cruise: how }, { holdMs: 0 }); const r = R.create(b); FL.functionalLibraryData(plain); assert.strictEqual(r.aside(), a1, how); FL.functionalLibraryData(acc); assert.strictEqual(r.aside(), a2, how + ' with ACC'); }
    assert(logs.some((l) => /cruise shown: set 80, speedHUD 80, symbol LDM_ACTIVE$/.test(l))); }
const real = Date.now, t0 = real(); Date.now = () => t0 + 2600; assert(seen.look().values.speed !== null && seen.look().values.rpm !== null, 'held up: not late yet'); Date.now = () => t0 + 3100; assert.strictEqual(seen.look().values.speed, null, 'nothing came: late'); Date.now = real;
assert(logs.some((l) => /held up for 2\d\d\d ms/.test(l)));
// the log for the phone: readable by the others, never more than two files
const SL = require('../apps/map_to/sharelog'), ld = path.join(dir, 'shared'), lf = path.join(ld, 'map_to.log');
assert(/ INFO Big Map \d+\.\d+\.\d+: map on/.test(fs.readFileSync(lf, 'utf8')) && /WARN held up for/.test(fs.readFileSync(lf, 'utf8'))); assert.strictEqual(fs.statSync(lf).mode & 0o777, 0o644); assert.strictEqual(fs.statSync(ld).mode & 0o777, 0o755);
const quiet = { info() {}, warn: (m) => logs.push('warn ' + m), error() {} }, tl = SL.tee(quiet, ld); for (let i = 0; i < 5000; i++) tl.info('x'.repeat(100)); assert.deepStrictEqual(fs.readdirSync(ld).sort(), ['map_to.log', 'map_to.log.1']); assert(fs.statSync(lf).size < SL.MAX + 200);
SL.tee(quiet, '/nowhere/at/all').info('x'); assert(logs.some((l) => /log for the phone/.test(l)), 'no folder: said once, goes on');
assert.deepStrictEqual(logs.filter((l) => /^error/.test(l) && !/guard/.test(l)), []); fs.rmSync(dir, { recursive: true });
console.log('PASS started with the car, guard'); process.exit(0);
