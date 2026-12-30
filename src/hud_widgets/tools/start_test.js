'use strict';
/* Started with the car: the kit's real run() without screens, the app's real main.js, cluster-render's own service.
 *   KIT_TOOLS=<idrive7-apps>/kit/tools node start_test.js <host_service> <case> [screens]   (screens: the head unit gives the app its screens too, as the X3 does)
 * cases: silent (no car answers: nothing may go on the HUD), car (the car answers: the HUD comes by
 * itself, the phone's limit reaches the HUD and the shared file), off (setting "Start with the car" Off) */
const { spawn } = require('child_process'), assert = require('assert'), fs = require('fs'), path = require('path'), net = require('net');
const A = process.env.APP_DIR || path.join(__dirname, '../apps/hud_widgets'), spec = JSON.parse(fs.readFileSync(path.join(A, 'app.json'))), kase = process.argv[3];
const { harness } = require(path.join(process.env.KIT_TOOLS, 'kit_harness.js')), wait = (ms) => new Promise((r) => setTimeout(r, ms)), T0 = Date.now(), sec = () => ((Date.now() - T0) / 1000).toFixed(1) + ' s';
const h = harness(spec), js = path.join(h.root, 'source/javascript'), share = path.join(h.root, 'share');
fs.readdirSync(A).filter((f) => f !== 'kit').forEach((f) => fs.cpSync(path.join(A, f), path.join(js, f), { recursive: true }));
fs.writeFileSync(path.join(h.dataDir, 'settings.json'), JSON.stringify({ phoneLink: 'on', limitSign: true, limitSignMode: 'always', autoStart: kase === 'off' ? 'off' : 'on', hudCruise: 'release' }));
// stand-ins: the CarPlay Wi-Fi's address, and a car whose speed arrives
fs.writeFileSync(path.join(h.root, 'pre.js'), "const os = require('os'); os.networkInterfaces = () => ({ wlan_bridge: [{ family: 'IPv4', internal: false, address: '127.0.0.1' }] });");
if (kase !== 'silent') fs.writeFileSync(path.join(h.kit, 'signals.js'), "module.exports = { watch: async (iface, inst, hs) => { if (/Vehicle2$/.test(iface)) setInterval(() => { if (hs.statusCarSpeed2) hs.statusCarSpeed2({ speedVehicleCentreOfGravity: 50 / 0.015625 }); }, 100); if (/DisplayDataServer$/.test(iface)) setInterval(() => { const on = require('fs').existsSync(process.env.HUDW_SHARE_DIR + '/cruise'); if (hs.functionalLibraryData) hs.functionalLibraryData({ activeCruiseControl: { symbolACC: 'LDM_CAR_OFF', barsColorACC: 'LDM_OFF', accBarsHUD: 0 }, cruiseCtrlSpeedHUD: on ? 51 : 65535, statusLimiter: 'STATUS_INACTIVE' }); }, 100); return {}; } };");
const openPage = process.argv[4] === 'screens' ? require('./with_screens')(h) : null;
const until = async (what, fn, s) => { for (let i = 0; i < s * 20; i++) { if (fn()) return; await wait(50); } console.log(h.log().split('\n').slice(-25).join('\n')); throw new Error('timed out: ' + what); };
(async () => {
    const svc = spawn(process.argv[2], [process.env.SOCK], { stdio: ['pipe', 'pipe', 'inherit'] }); await new Promise((r) => svc.stdout.once('data', r));
    const app = spawn(process.execPath, ['-r', path.join(h.root, 'pre.js'), path.join(js, 'main.js')], { cwd: h.root, stdio: 'inherit', env: Object.assign({}, process.env, { HUDW_SHARE_DIR: share }) }); app.on('exit', (c) => { app.gone = true; });
    if (kase === 'car') {
        await until('phone link up at once', () => /phone: listening/.test(h.log()), 5);
        const s = net.connect(9871, '127.0.0.1'); s.on('error', () => {}); setInterval(() => s.write(JSON.stringify({ limit: 60, speed: 50 }) + '\n'), 1000);
        await until('limit for Big Map', () => fs.existsSync(path.join(share, 'limit.json')) && fs.existsSync(path.join(share, 'sign.json')), 5);
        await wait(9000); assert(!/hud: starting/.test(h.log()), 'nothing on the HUD while the car starts');
        await until('HUD by itself', () => /hud: starting \(with the car\)/.test(h.log()) && /hud: connected to cluster-render/.test(h.log()), 15); const at = sec();
        await until('on and the sign', () => /hud: on \(/.test(h.log()) && /hud: limit sign 60/.test(h.log()), 8); console.log('HUD at ' + at);
        // cruise control on, as on the X3 (a set speed only), with "hold the signs back" saved by an older version
        fs.writeFileSync(path.join(share, 'cruise'), ''); await until('cruise seen', () => /speedHUD 51 .*-> shown/.test(h.log()), 5); await wait(4000);
        assert(!/limit sign gone/.test(h.log()), 'the limit sign stays with cruise control on'); const saved = JSON.parse(fs.readFileSync(path.join(h.dataDir, 'settings.json'))); assert(saved.hudCruise === 'show' && saved.limitSignMode === 'always', 'only hudCruise went back to its default'); assert(/cruise ON: set 51.*limit 60 \| HUD/.test(h.log()) && /cruise on for 3 s: .*limit sign/.test(h.log()), 'cruise in the log'); fs.unlinkSync(path.join(share, 'cruise')); await until('cruise off in the log', () => /cruise OFF after/.test(h.log()), 6); console.log(h.log().split('\n').filter((l) => /cruise (ON|OFF|on|HUD)/.test(l)).join('\n')); console.log('sign stays with cruise on');
        assert(!/refused/.test(h.log()), 'nothing refused');
    } else {
        await wait(30000); assert(!/hud: starting|hud: on \(/.test(h.log()), kase + ': nothing on the HUD');
        if (kase === 'off') assert(!/phone: listening/.test(h.log()), 'off: nothing runs'); else assert(/phone: listening/.test(h.log()), 'the phone link is up');
    }
    if (openPage) { assert(/the page waits until it is opened/.test(h.log()) && !/first frame done/.test(h.log()), 'no page yet'); openPage(); await until('the page once opened', () => /first frame done/.test(h.log()) && /hud: starting/.test(h.log()), 5); console.log('page opened'); }
    assert(!app.gone, 'stays up'); assert(!/uncaught|background start:|is not defined|TypeError/.test(h.log()), h.log());
    console.log('PASS ' + kase + ' ' + sec()); app.kill(); svc.kill(); process.exit(0);
})().catch((e) => { console.log('FAIL ' + kase + ' ' + e.stack); process.exit(1); });
