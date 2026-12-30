'use strict';
/**
 * sharelog.js - this app's log once more where another app may read it: /dev/shm/map_to/map_to.log, which HUD Widgets hands
 * to the phone (GET /log?file=bigmap, Halo HUD's Car log). An app's own data folder is closed to the others. On tmpfs: no
 * flash is worn; a restart of the head unit clears it. Two files of up to MAX bytes. A log that can't be written is no
 * reason to stop: it is said once, in the app's own log.
 */
const fs = require('fs'), path = require('path');
const DIR = '/dev/shm/map_to', MAX = 192 * 1024;

/** log: { info, warn, error }. The same, each line also in the shared file. */
function tee(log, dir) {
    const at = dir || process.env.MAP_TO_LOG_DIR || DIR, file = path.join(at, 'map_to.log');
    let size = -1, off = false;
    function write(level, msg) {
        if (off) return;
        try {
            if (size < 0) {
                if (!fs.existsSync(at)) fs.mkdirSync(at);
                fs.chmodSync(at, 0o755);
                size = fs.existsSync(file) ? fs.statSync(file).size : 0;
            }
            if (size > MAX) { fs.renameSync(file, file + '.1'); size = 0; }
            const line = new Date().toISOString() + ' ' + level + ' ' + msg + '\n', fresh = size === 0;
            fs.appendFileSync(file, line);
            if (fresh) fs.chmodSync(file, 0o644);
            size += Buffer.byteLength(line);
        } catch (e) { off = true; log.warn('log for the phone: ' + e.message); }
    }
    const out = Object.create(log);
    ['info', 'warn', 'error'].forEach((k) => { out[k] = (m) => { log[k](m); write(k.toUpperCase(), String(m)); }; });
    return out;
}
module.exports = { tee, DIR, MAX };
