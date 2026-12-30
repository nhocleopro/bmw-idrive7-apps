'use strict';
/* The phone's speed limit, end to end on the PC: HUD Widgets' real phone link takes the message as Halo HUD sends it, passes
 * it on, and this app reads it. HUDW = hud-widgets/apps/hud_widgets */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path');
const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lim-')), 'share'); process.env.HUDW_SHARE_DIR = dir;
const { LimitFeed, Warner, STALE_MS } = require('../apps/map_to/limit'), spec = require('../apps/map_to/app.json');
const Phone = require(path.join(process.env.HUDW || path.join(__dirname, '../../hud-widgets/apps/hud_widgets'), 'phone.js'));
const log = { info() {}, warn(m) { throw new Error(m); }, error(m) { throw new Error(m); } }, fns = [], set = { phoneLink: 'off' };
const ph = new Phone({ log, dataDir: path.dirname(dir), spec: { id: 'hud_widgets', version: '0' }, settings: { get: (k) => set[k], onChange: (f) => fns.push(f) } });
const file = path.join(dir, 'limit.json'), f = new LimitFeed(file), send = (o) => assert(ph._take(JSON.stringify(o), 'test').ok);
f.poll(0); assert.strictEqual(f.get(0), null); assert(/phone link off/.test(f.status(0).text));
send({ limit: 60, speed: 58, gps: { lat: 10.1, lon: 106.2 } }); f.poll(1000); assert.strictEqual(f.get(1000), null, 'a file already there may be old');
send({ limit: 60 }); f.poll(2000); assert.deepStrictEqual(f.get(2000), { limit: 60, guess: false }); assert.strictEqual(f.status(2000).tone, 'ok');
assert(!/lat|10\.1/.test(fs.readFileSync(file, 'utf8')), 'no position in the file'); assert.strictEqual(fs.statSync(file).mode & 0o777, 0o644); assert.strictEqual(fs.statSync(dir).mode & 0o777, 0o755);
send({ limit: 80, limitGuess: true }); f.poll(3000); assert.deepStrictEqual(f.get(3000), { limit: 80, guess: true });
send({ speed: 40 }); f.poll(4000); assert.strictEqual(f.get(4000), null, 'none on this road'); assert(/None known/.test(f.status(4000).text));
send({ limit: 50 }); f.poll(5000); f.poll(5000 + STALE_MS - 1); assert(f.get(5000 + STALE_MS - 1)); f.poll(5001 + STALE_MS); assert.strictEqual(f.get(5001 + STALE_MS), null, 'the phone went quiet');
fs.writeFileSync(file, '{"v":1,"n":'); f.poll(20000); assert.strictEqual(f.get(20000), null, 'broken file'); 
send({ limit: 70 }); f.poll(21000); send({ limit: 70 }); f.poll(22000); assert(f.get(22000)); ph.stop(); f.poll(23000); assert.strictEqual(f.get(23000), null, 'link turned off'); assert(!fs.existsSync(file));
const w = new Warner(), L = { limit: 60 }; assert.strictEqual(w.state(L, 63, 0), 0); assert(w.state(L, 64, 100) > 0); assert(w.state(L, 58, 2900) > 0, 'held 3 s'); assert.strictEqual(w.state(L, 58, 3200), 0);
assert.strictEqual(w.state({ limit: 60, guess: true }, 90, 4000), 0, 'never on an inferred limit'); assert.strictEqual(w.state(L, null, 9000), 0); w.state(L, 90, 10000); assert.strictEqual(w.state({ limit: 100 }, 90, 10100), 0, 'a new limit starts afresh');
assert.strictEqual(spec.settings.find((s) => s.key === 'limitSign').default, 'phone');
console.log('PASS speed limit from the phone'); process.exit(0);
