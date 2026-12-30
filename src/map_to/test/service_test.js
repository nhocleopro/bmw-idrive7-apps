'use strict';
/* Big Map against cluster-render's own host-side service (test/host_service): node service_test.js <host_service> <ClusterRender client> */
const { spawn } = require('child_process'), assert = require('assert'), path = require('path');
const A = process.env.APP_DIR || path.join(__dirname, '../apps/map_to');
const BigMap = require(A + '/bigmap'), G = require(A + '/geometry'), { ClusterRender } = require(A + '/cluster_render_client');
const sock = '/tmp/bm-' + process.pid + '.sock', svc = spawn(process.argv[2], [sock], { stdio: ['pipe', 'pipe', 'inherit'] });
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), logs = [];
const until = async (what, fn) => { for (let i = 0; i < 80; i++) { if (fn()) return; await wait(50); } console.log(logs.join('\n')); throw new Error('timed out: ' + what); };
const log = {}; ['info', 'warn', 'error'].forEach((k) => { log[k] = (m) => logs.push(k + ' ' + m); });
(async () => {
    await new Promise((r) => svc.stdout.once('data', r));
    let host = {}, lost = 0;
    const woc = new ClusterRender('waze-on-cluster', sock);
    woc.on('host', (t, ev) => { if (t !== 'map') return; if (host.into && !ev.into) lost++; host = ev; });
    woc.connect(); await until('producer ready', () => woc.ready);
    const P = require(A + '/pages'), Des = require(A + '/design'), Lim = require(A + '/limit'), car = { stage: 'D', gear: 4, range: 410, oil: 96, avgFuel: 7.4, avgSpeed: 46, tripKm: 128, tripMin: 125, tyres: [2.4, 2.4, 2.5, 2.5], tyreTemps: [31, 32, 34, 33], torque: 315, rpm: 4300, boost: 0.8, gLat: 0.3, gLong: -0.2 };
    const page = (id) => P.make(id, car, { rows: ['gear', 'range', 'oil'], song: { title: 'N\u01a1i N\u00e0y C\u00f3 Anh', artist: 'S\u01a1n T\u00f9ng M-TP' } });
    const look = { cc: false, grid: false, limit: null, over: 0, bmwSign: false, values: { speed: 78, kmh: 78, rpm: 4300, page: page('own'), dials: 'stock', theme: 'm' } };
    let reg = null, t = 1;
    const bm = BigMap.create({ appId: 'map_to', log, look: () => look, socket: sock, register: (id, l, cb) => { reg = l; setTimeout(() => cb(null), 20); } });
    // the two things that went wrong on the X3: nothing of ours in BMW's bottom strip, nothing that erases
    const drawn = () => Array.from(bm._cr().layers.values()).filter((l) => l.opts.target === 'panel' && l.opts.y !== undefined);
    const clean = (what) => drawn().forEach((l) => { assert(l.opts.y + l.opts.h <= (look.low ? G.SIGN_FOOT.y + G.SIGN_FOOT.h : G.STRIP_Y), what + ': a layer down to ' + (l.opts.y + l.opts.h)); assert(!l.opts.blend_src && !l.opts.blend_dst, what + ': a layer that erases'); });
    const go = () => { bm.sync(true, '', t++); bm.step(); clean(look.values.dials); }, till = (what, fn) => until(what, () => { go(); return fn(); });
    bm.sync(false, '', 0); await wait(200);
    assert(!host.into, 'off: map not hosted'); assert.strictEqual(reg, null, 'off: nothing registered');
    await till('hosted', () => host.into === 'panel' && (host.layout === 'map_to/wide' || !bm._cr().hostLayout));
    assert.deepStrictEqual([host.x, host.y, host.w, host.h], [216, 22, 1488, 624]);
    await till('live', () => bm.status(true, '').tone === 'ok');
    const fx = (f) => drawn().find((l) => l.kind === 'effect' && l.opts.fs === G.clip(Object.assign({ fs: f }, G.FULL), look.low ? G.LOW_Y : 0).fs), on = (f) => !!fx(f) && fx(f).opts.visible !== false, covered = () => on(Des.GROUND_FS) && on(Des.VEIL_FS);
    assert(covered());
    look.cc = true; look.grid = true; go(); await wait(200); assert.strictEqual(bm._cr().cutouts.size, bm._cr().cuts ? 1 : 1, 'a window to the Check Control pop-up'); look.cc = false; look.grid = false; go(); assert.strictEqual(bm._cr().cutouts.size, 0);
    bm.sync(true, 'cruise control is on', t++); await until('stepped aside', () => !host.into);
    await till('back', () => host.into === 'panel');
    svc.stdin.write('steal panel\n'); await until('BMW takes the panel: map back in its slot', () => !host.into);
    svc.stdin.write('free panel\n'); await till('back after BMW', () => host.into === 'panel');
    // the speed or the revs late: ground, veil, dials and the big map go together, the usual map is back
    for (const k of ['speed', 'rpm']) { const was = look.values[k]; look.values[k] = null; go(); assert(!covered(), k + ' late: BMW back at once'); await until(k + ' late: usual map', () => !host.into); assert.strictEqual(bm.stage(), 0); look.values[k] = was; await till(k + ' again', () => covered() && host.into === 'panel' && bm.stage() === 2); }
    // the phone's speed limit
    const sg = () => drawn().filter((l) => l.kind === 'effect' && l.opts.x === Des.SIGN[0] - 75 && l.opts.w === 150);
    assert.strictEqual(sg().length, 0, 'no limit yet: no sign');
    for (const l of [60, 120, 50]) { look.limit = { limit: l }; look.over = l === 50 ? 1 : 0; go(); await wait(60); assert(sg().length === 1 && sg()[0].opts.visible === true, 'sign ' + l); }
    look.limit = null; go(); assert.strictEqual(sg()[0].opts.visible, false, 'phone quiet: no sign');
    look.limit = undefined; look.bmwSign = true; go(); assert.strictEqual(sg().length, 0); assert.strictEqual(bm._cr().cutouts.size, 1, 'a window to BMW\'s sign'); look.bmwSign = false; look.limit = { limit: 80 }; go(); assert.strictEqual(bm._cr().cutouts.size, 0);
    // the road sign ahead beside it: comes, changes, goes; stays through all that follows
    const Road = require(A + '/roadsign'), RS = require('./road_signs.json').map((s) => ({ label: s.label, dist: s.dist, id: s.label, pic: Road.unpack(s.img) })), rd = () => drawn().filter((l) => l.kind === 'effect' && /u_pic/.test(l.opts.fs)), txt = () => drawn().filter((l) => l.kind === 'text' && l.opts.x === Des.ROAD_SIGN[0] + 48);
    assert.strictEqual(rd().length + txt().length, 0, 'no road sign yet');
    for (const s of RS) { look.road = s; go(); await wait(40); assert(rd().length === 1 && txt()[0].opts.visible === true, s.label); }
    const many = bm._cr().layers.size; look.road = null; go(); assert(rd().length === 0 && txt()[0].opts.visible === false, 'passed: gone'); assert.strictEqual(bm._cr().layers.size, many - 2); look.road = RS[0]; go();
    const dials = (d) => { const L = Des.dial(d), f = L.bmw !== undefined ? Des.BMW_FS : L.fs || Des.DIAL_FS; return drawn().filter((l) => l.kind === 'effect' && l.opts.z === 13 && l.opts.fs === G.clip({ y: l.opts.w === 704 ? 8 : 90, h: l.opts.w === 704 ? 648 : 540, fs: f }).fs && (L.lux || Number(l.uniforms['0:u_kind'].v) === (L.bmw !== undefined ? L.bmw : L.kind))).length; };
    const badge = () => drawn().filter((l) => l.kind === 'effect' && l.opts.fs === Des.BADGE_FS && l.opts.visible === true).length;
    const lights = () => drawn().filter((l) => l.kind === 'effect' && l.opts.fs === Des.SHIFT_FS && l.opts.visible === true).length;
    // the phone's guidance on the right: the renderer shows its tile, nothing refused, and it goes with the page
    const Nav = require(A + '/navpage'), tile = () => Array.from(bm._cr().layers.entries()).filter((e) => e[1].kind === 'effect' && e[1].opts.fs === Nav.TILE_FS).map((e) => e[0]), seen = {}; bm._cr().on('layer', (ref, state, why) => { seen[ref] = state + (why ? ' ' + why : ''); });
    for (const [d, m] of [['stock', { type: 'continue', dir: 'straight', dist: 350, text: '\u0110i ti\u1ebfp theo H\u1ea7m chui Trung H\u00f2a', left: 9100, secs: 2640, eta: '17:53' }], ['porsche', { type: 'roundabout', dir: 'left', exit: 2, dist: 1240, road: 'L\u00ea Du\u1ea9n' }], ['volvo', { type: 'arrive', dist: 40, left: 40, secs: 10, eta: '9:05' }]]) {
        look.values = { speed: 78, kmh: 78, rpm: 4300, page: Nav.page(Nav.NavFeed.read(m)), dials: d, theme: 'm' };
        await till('guidance on ' + d, () => !bm.changing() && tile().length === 1 && seen[tile()[0]] === 'shown' && host.into === 'panel' && bm.status(true, '').tone === 'ok');
        assert(covered(), 'the ground stays with the guidance'); const real = Array.from(bm._cr().layers.values()).filter((l) => l.kind === 'effect' || l.kind === 'text').length; assert(real <= 56, d + ': ' + real + ' layers with the guidance (64 at most, the signs need 5)');
    }
    // cruise control's set speed under the speed, beside the guidance: the map stays, it comes, changes, waits and goes
    const pill = () => Array.from(bm._cr().layers.entries()).filter((e) => e[1].kind === 'effect' && e[1].opts.fs === require(A + '/readouts').PILL_FS).map((e) => e[0]), wasLost = lost;
    for (const [d, c] of [['volvo', { speed: 80, active: true }], ['volvo', { speed: 85, active: false }], ['stock', { speed: 120, active: true }]]) {
        look.values = Object.assign({}, look.values, { dials: d, cruise: c });
        await till('set speed on ' + d, () => !bm.changing() && pill().length === 1 && seen[pill()[0]] === 'shown' && covered());
        const real = Array.from(bm._cr().layers.values()).filter((l) => l.kind === 'effect' || l.kind === 'text').length; assert(real <= 56, d + ': ' + real + ' layers with the set speed');
    }
    look.values.page = page('own'); await till('set speed, no guidance', () => tile().length === 0 && pill().length === 1); look.values.cruise = null; await till('cruise control off', () => pill().length === 0); assert.strictEqual(lost, wasLost, 'the map was never let go for cruise control');
    assert(!Object.keys(seen).some((r) => /error/.test(seen[r])), 'a layer refused: ' + JSON.stringify(seen)); look.values.page = page('own'); await till('guidance gone', () => tile().length === 0);
    // every style with every page, one after another on one connection
    const [sh, of] = (process.env.SHARD || '0/1').split('/').map(Number);        // SHARD=0/3: a third of the looks, for running side by side
    let n = 0; const counts = []; await wait(300); lost = 0;
    for (const d of Object.keys(Des.DIALS).filter((k, i) => i % of === sh)) for (const id of P.IDS) {
        look.values = { speed: 78 + n % 9, kmh: 78, rpm: 4300, page: page(id), dials: d, theme: Object.keys(Des.THEMES)[n++ % 5] };
        await till(d + ' ' + id, () => { assert(covered(), 'the ground stays'); return !bm.changing() && dials(d) === 2 && host.into === 'panel' && bm.status(true, '').tone === 'ok'; });
        if (id === P.IDS[P.IDS.length - 1]) { const k = Des.dial(d), m = k.bmw !== undefined && !k.shift; assert.strictEqual(badge(), m ? 1 : 0, d + ': the M badge with BMW\'s own looks only'); assert.strictEqual(lights(), k.shift ? 1 : 0, d + ': shift lights'); counts.push(bm._cr().layers.size - badge() - lights()); }
    }
    assert(new Set(counts.slice(2)).size <= 1 && counts[2] < 60, 'nothing left behind by a style: ' + counts);
    // pressed on and on: the last one stands, the old dials until then
    const names = Object.keys(Des.DIALS); for (const d of names.slice(0, 9)) { look.values.dials = d; go(); assert(covered()); await wait(15); }
    await till('the last one pressed', () => !bm.changing() && dials(names[8]) === 2);
    // there and back before it came; colours alone send no picture
    look.values.dials = 'audi'; go(); look.values.dials = names[8]; go(); assert(!bm.changing() && dials(names[8]) === 2 && dials('audi') === 0);
    look.values.dials = 'arc'; await till('arc', () => !bm.changing() && dials('arc') === 2);
    const before = Array.from(bm._cr().layers.keys()).join(); look.values.theme = look.values.theme === 'ice' ? 'ember' : 'ice'; go(); assert.strictEqual(Array.from(bm._cr().layers.keys()).join(), before, 'other colours: the same layers');
    assert.strictEqual(lost, 0, 'the map was never let go for another style');
    // another font: numbers and letters change, the map and the ground stay; pressed on and on, the last one stands; nothing left behind
    const size = () => bm._cr().layers.size, F = Object.keys(Des.FONTS);
    for (const dl of ['arc', 'stock', 'porsche']) for (const f of F.slice(1).concat('own')) {
        look.values = Object.assign({}, look.values, { dials: dl, font: f, page: page('media') });        // with the song and the sign: every font there is
        await till(dl + ' in ' + f, () => { assert(covered(), 'the ground stays for another font'); return !bm.changing() && dials(dl) === 2 && bm.settled(); });
    }
    look.values = Object.assign({}, look.values, { dials: 'arc' }); await till('arc again', () => !bm.changing() && dials('arc') === 2 && bm.settled()); const was = size();
    for (const f of F.concat(F)) { look.values = Object.assign({}, look.values, { font: f }); go(); assert(covered()); await wait(15); }
    await till('the last font', () => !bm.changing() && bm.settled()); look.values = Object.assign({}, look.values, { font: 'own' }); await till('own font', () => !bm.changing() && bm.settled());
    assert.strictEqual(size(), was, 'nothing left behind by a font'); assert.strictEqual(lost, 0, 'the map was never let go for another font');
    look.values.shade = 'strong'; go(); assert.strictEqual(Number(fx(Des.VEIL_FS).uniforms['0:u_shade'].v), 1); look.values.shade = 'light'; go(); assert.strictEqual(Number(fx(Des.VEIL_FS).uniforms['0:u_shade'].v), 0);
    // the lower edge (G30), and back
    look.low = true; await till('lower', () => host.into === 'panel' && host.h === 634 && covered()); assert(drawn().some((l) => l.opts.y === G.SIGN_FOOT.y && l.opts.h === G.SIGN_FOOT.h)); assert.strictEqual(reg[0].name, 'wide_low');
    look.low = false; await till('standard', () => host.into === 'panel' && host.h === 624 && covered()); assert(!drawn().some((l) => l.opts.y === G.SIGN_FOOT.y)); await wait(60); assert.strictEqual(reg[0].name, 'wide');
    bm.sync(false, '', t++); await until('off', () => !host.into);
    const bad = logs.filter((l) => /refused|error/i.test(l)); assert.deepStrictEqual(bad, [], 'nothing refused');
    G.layouts().forEach((l) => assert(l.w % 4 === 0 && l.h % 2 === 0 && l.safe.x + l.safe.w <= l.w && l.safe.y + l.safe.h <= l.h));
    console.log('PASS\n' + logs.join('\n')); svc.kill(); process.exit(0);
})().catch((e) => { console.error('FAIL', e); svc.kill(); process.exit(1); });
