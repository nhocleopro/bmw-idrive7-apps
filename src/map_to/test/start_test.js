'use strict';
/* Started with the car: the kit's real run() without screens (or, second argument "screens", with them as on the X3), the app's real main.js, cluster-render's own service up only
 * later. node start_test.js <host_service>, with KIT_TOOLS = idrive7-apps/kit/tools */
const { spawn } = require('child_process'), assert = require('assert'), fs = require('fs'), path = require('path');
const A = process.env.APP_DIR || path.join(__dirname, '../apps/map_to'), spec = require(path.join(__dirname, '../apps/map_to/app.json'));
const { harness } = require(path.join(process.env.KIT_TOOLS, 'kit_harness.js')), { ClusterRender } = require(A + '/cluster_render_client');
const wait = (ms) => new Promise((r) => setTimeout(r, ms)), T0 = Date.now(), sec = () => ((Date.now() - T0) / 1000).toFixed(1) + ' s';
const h = harness(spec), js = path.join(h.root, 'source/javascript'), sock = process.env.SOCK, guard = path.join(h.dataDir, 'map_guard.json');
fs.readdirSync(A).filter((f) => f !== 'kit').forEach((f) => fs.cpSync(path.join(A, f), path.join(js, f), { recursive: true }));
fs.writeFileSync(path.join(h.dataDir, 'settings.json'), JSON.stringify({ map: 'on' }));
// a car whose speed and revs arrive (the map waits for them), nothing else
fs.writeFileSync(path.join(h.kit, 'signals.js'), "module.exports = { watch: async (iface, inst, hs) => { if (hs.statusCarSpeed2 || hs.statusEngineSpeed2) setInterval(() => { if (hs.statusCarSpeed2) hs.statusCarSpeed2({ speedVehicleCentreOfGravity: 3200 }); if (hs.statusEngineSpeed2) hs.statusEngineSpeed2({ actualValueRPMEngineCrankshaft: 8000 }); }, 300); return { iface }; }, getAll: async () => ({}), set: async () => ({}) };");
const openPage = process.argv[3] === 'screens' ? require('./with_screens')(h) : null;
const until = async (what, fn, s) => { for (let i = 0; i < s * 20; i++) { if (fn()) return; await wait(50); } console.log(h.log().split('\n').slice(-25).join('\n')); throw new Error('timed out: ' + what); };
(async () => {
    const run = () => { const p = spawn(process.execPath, [path.join(js, 'main.js')], { cwd: h.root, stdio: 'inherit' }); p.on('exit', (c, s) => { p.gone = [c, s]; }); return p; };
    let app = run(); await wait(3000);
    const svc = spawn(process.argv[2], [sock], { stdio: ['pipe', 'pipe', 'inherit'] }); await new Promise((r) => svc.stdout.once('data', r));
    let host = {}; const woc = new ClusterRender('waze-on-cluster', sock); woc.on('host', (t, ev) => { if (t === 'map') host = ev; }); woc.connect(); await until('producer', () => woc.ready, 5);
    await wait(12000); assert(!host.into, 'nothing on the cluster while the car starts'); assert(!app.gone, 'the app stays up');
    await until('map on the cluster by itself', () => host.into === 'panel', 15); console.log('map up at ' + sec());
    if (openPage) { assert(/the page waits until it is opened/.test(h.log()) && !/first frame done/.test(h.log()), 'no page yet'); openPage(); await until('the page once opened', () => /first frame done/.test(h.log()), 5); assert(host.into === 'panel'); console.log('page opened'); }
    await until('noted while it is young', () => { try { return JSON.parse(fs.readFileSync(guard)).tries === 1; } catch (e) { return false; } }, 3);
    app.kill('SIGKILL'); await until('killed: map back in its slot', () => !host.into, 5);
    // switched off by the driver: it starts and leaves the cluster alone
    fs.writeFileSync(path.join(h.dataDir, 'settings.json'), JSON.stringify({ map: 'off' }));
    app = run(); await wait(22000); assert(!host.into && !app.gone, 'left off: stays off'); app.kill();
    assert(!/uncaught|background start:|page: |TypeError/.test(h.log()), h.log());
    console.log('PASS start with the car ' + sec()); svc.kill(); process.exit(0);
})().catch((e) => { console.log('FAIL ' + e.stack); process.exit(1); });
