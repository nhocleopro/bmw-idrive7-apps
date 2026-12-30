'use strict';
/* The road sign ahead, end to end on the PC: HUD Widgets' real phone link takes the message as Halo HUD sends it, passes the
 * sign on, this app reads it. road_signs.json: pictures made by Halo HUD's own code. HUDW = hud-widgets/apps/hud_widgets */
const assert = require('assert'), fs = require('fs'), os = require('os'), path = require('path'), zlib = require('zlib');
const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'road-')), 'share'); process.env.HUDW_SHARE_DIR = dir;
const { RoadSignFeed, unpack, distText, TEXT_H, STALE_MS } = require('../apps/map_to/roadsign'), { LimitFeed } = require('../apps/map_to/limit'), D = require('../apps/map_to/design'), G = require('../apps/map_to/geometry'), R = require('../apps/map_to/readouts');
const Phone = require(path.join(process.env.HUDW || path.join(__dirname, '../../hud-widgets/apps/hud_widgets'), 'phone.js')), S = require('./road_signs.json');
const log = { info() {}, warn(m) { throw new Error(m); }, error(m) { throw new Error(m); } }, set = { phoneLink: 'off' };
const ph = new Phone({ log, dataDir: path.dirname(dir), spec: { id: 'hud_widgets', version: '0' }, settings: { get: (k) => set[k], onChange() {} } });
const file = path.join(dir, 'sign.json'), f = new RoadSignFeed(file), lim = new LimitFeed(path.join(dir, 'limit.json')), send = (o) => assert(ph._take(JSON.stringify(o), 'test').ok);
f.poll(0); assert.strictEqual(f.get(0, 300), null);
let t = 1000; send({ limit: 60, lat: 21.5, lon: 105.8, roadSign: S[0] }); f.poll(t); lim.poll(t); assert.strictEqual(f.get(t, 300), null, 'a file already there may be old');
S.forEach((s) => { t += 1000; send({ limit: 60, lat: 21.5, lon: 105.8, roadSign: s }); f.poll(t); lim.poll(t); const g = f.get(t, 300); assert(g && g.label === s.label && g.dist === 180 && g.pic.px.length === 72 * 72 * 4, s.label); assert(lim.get(t).limit === 60, 'the limit beside it'); assert(fs.statSync(path.join(dir, 'limit.json')).size < 500, 'Big Map up to 0.10 still reads the limit'); });
assert(!/21\.5|105\.8/.test(fs.readFileSync(file, 'utf8')), 'no position in the file'); assert.strictEqual(fs.statSync(file).mode & 0o777, 0o644);
const p1 = f.get(t, 300).pic; t += 1000; send({ roadSign: Object.assign({}, S[S.length - 1], { dist: 90 }) }); f.poll(t); assert(f.get(t, 300).pic === p1 && f.get(t, 300).dist === 90, 'the same picture is unpacked once');
assert.strictEqual(f.get(t, 80), null, 'farther than wanted'); assert.strictEqual(f.get(t + STALE_MS + 1, 300), null, 'the phone went quiet');
t += 1000; send({ limit: 60 }); f.poll(t); assert.strictEqual(f.get(t, 300), null, 'none ahead');
const px = p1.px; for (let i = 0; i < px.length; i += 4) assert(px[i] <= px[i + 3] && px[i + 1] <= px[i + 3] && px[i + 2] <= px[i + 3], 'premultiplied');
const enc = (b) => ({ s: 16, z: zlib.deflateRawSync(b).toString('base64') });
[null, {}, { s: 72, z: 'x' }, { s: 8, z: S[0].img.z }, { s: 71, z: S[0].img.z }, enc(Buffer.alloc(4)), enc(Buffer.concat([Buffer.from([1, 0, 0, 0, 0]), Buffer.alloc(256, 3)])), enc(Buffer.alloc(5e5))].forEach((b, i) => assert.strictEqual(unpack(b), null, 'broken picture ' + i));
fs.writeFileSync(file, '{"v":1,'); f.poll(t += 1000); assert.strictEqual(f.get(t, 300), null, 'broken file');
send({ roadSign: S[0] }); ph.stop(); assert(!fs.existsSync(file), 'link turned off');
// its place: clear of the speed limit sign, of BMW's bottom strip and of the Check Control window
const w = R.fonts('big').fill.measure(distText(500), TEXT_H, 0).width, [x, y] = D.ROAD_SIGN; assert(x - 47 >= D.SIGN[0] + 48, 'beside the limit'); assert(y + 48 <= G.STRIP_Y); assert(x + 48 + w <= G.CC_RECT.x, 'ends at ' + (x + 48 + w)); assert.strictEqual(distText(184), '180 m'); assert('0123456789 m'.split('').every((c) => R.fonts('big').fill.glyphs.has(c.charCodeAt(0))));
console.log('PASS road signs from the phone'); process.exit(0);
