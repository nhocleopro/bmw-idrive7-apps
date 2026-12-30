'use strict';
/* The kit harness's SDK stand-in with screens, as the X3 gives them to an app it starts with the car (start reason
 * AUTOSTART). giveScreens(harness) -> open(): the driver opens the page. */
const fs = require('fs'), path = require('path');
module.exports = function giveScreens(h) {
    const f = path.join(h.root, 'node_modules/oap-sdk/index.js'), flag = path.join(h.root, 'opened');
    fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace('this.rhmiApplication = null; this.startReason = "TEST";', 'this.rhmiApplication = screens(); this.startReason = "AUTOSTART";') + `
function answers(e, own) { return new Proxy(e, { get: (t, k) => (k in own ? own[k] : k in t ? t[k] : typeof k === 'symbol' || k === 'then' ? undefined : () => Promise.resolve(1)) }); }
function screens() {
    const comps = {}, comp = (n) => (/ID8/.test(n) ? undefined : comps[n] || (comps[n] = answers(new EventEmitter(), { getId: () => n.length + 100, name: n })));
    const t = setInterval(() => { if (require('fs').existsSync(${JSON.stringify(flag)})) { clearInterval(t); require('fs').unlinkSync(${JSON.stringify(flag)}); comp('MAIN').emit('visible', { visible: true }); } }, 100);
    return answers(new EventEmitter(), { getByName: comp, getResourceBundle: () => answers(new EventEmitter(), { createResourceHandles: (l) => Promise.resolve([].concat(l).map((x, i) => i + 1)) }) });
}
`);
    fs.mkdirSync(path.join(h.root, 'rhmiData/resources'), { recursive: true });
    return () => fs.writeFileSync(flag, '');
};
