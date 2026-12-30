'use strict';
// Where the idrive7-apps kit runtime is on this PC: IDRIVE7_APPS, or a checkout next to this repo.
const fs = require('fs');
const path = require('path');
const candidates = [process.env.IDRIVE7_APPS, path.join(__dirname, '..', '..', 'idrive7-apps'), path.join(__dirname, '..', 'vendor', 'idrive7-apps')].filter(Boolean);
const root = candidates.find((p) => fs.existsSync(path.join(p, 'kit', 'runtime', 'canvas.js')));
if (!root) {
    console.error('idrive7-apps not found. Clone https://github.com/cauliflowermossgrape/idrive7-apps next to this repo, or set IDRIVE7_APPS=/path/to/it');
    process.exit(2);
}
// the app requires './kit/...': give it the runtime under that name
const link = path.join(__dirname, '..', 'apps', 'hud_widgets', 'kit');
try { if (!fs.existsSync(link)) fs.symlinkSync(path.join(root, 'kit', 'runtime'), link, 'dir'); } catch (e) { /* read-only checkout: the kit is copied at build */ }
module.exports = { runtime: path.join(root, 'kit', 'runtime'), root: root };
