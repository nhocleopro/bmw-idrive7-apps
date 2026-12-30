'use strict';
/**
 * youtube.js - "tìm ... trên YouTube" and "phát ... trên YouTube": a search or a play handed to the BimTube app.
 *
 * parse(text) reads the command from the words as they were heard, nothing guessed: { action: 'search'|'play', query } or null.
 * ask(args) leaves the request where only this service (root) writes and the app may read, then waits a moment for
 * BimTube's answer in its own shared folder:
 *   <run>/youtube.json                  {"id","action","query","at"}
 *   /dev/shm/jap_ridetube/voice.json    {"id","at"}   BimTube took it
 * No answer: BimTube is not running. The request stays two minutes, so opening the app then carries it out.
 *
 * Node 8 (ES2017) compatible.
 */
const fs = require('fs');
const path = require('path');

const SVC = '(?:you\\s*tube|diu\\s*túp|du\\s*túp|iu\\s*túp|bim\\s*tube|bim\\s*túp|bim\\s*tuýp)';
const FIND = 'tìm\\s+kiếm|tìm|kiếm|search';
const PLAY = 'phát|bật|mở|xem|nghe|chiếu|play';
const VERB = '(' + FIND + '|' + PLAY + ')';
const LEAD = '^(?:hãy\\s+|giúp\\s+(?:tôi|anh|em|mình)\\s+|cho\\s+(?:tôi|anh|em|mình)\\s+)?';
const FORMS = [
    // tìm <q> trên YouTube
    { re: new RegExp(LEAD + VERB + '\\s+(.+?)\\s+(?:trên|ở|trong|bằng|qua|từ)\\s+' + SVC + '$', 'i'), verb: 1, q: 2 },
    // (mở) YouTube tìm <q> · tìm trên YouTube <q> · YouTube <q>
    { re: new RegExp(LEAD + '(?:' + VERB + '\\s+)?(?:trên\\s+)?' + SVC + '\\s+(?:' + VERB + '\\s+)?(.+)$', 'i'), verb: 2, verb2: 1, q: 3 },
    // tìm video <q>
    { re: new RegExp(LEAD + VERB + '\\s+(?:video|clip)\\s+(.+)$', 'i'), verb: 1, q: 2 },
];
const Q_MIN = 2, Q_MAX = 100;
const isFind = (v) => new RegExp('^(?:' + FIND + ')$', 'i').test(String(v || '').replace(/\s+/g, ' '));

function parse(rawText) {
    let s = String(rawText || '');
    if (typeof s.normalize === 'function') s = s.normalize('NFC');
    s = s.replace(/["“”'‘’]/g, '').replace(/\s+/g, ' ').replace(/[\s.,!?…]+$/, '').trim();
    if (!s) return null;
    for (let i = 0; i < FORMS.length; i++) {
        const f = FORMS[i], m = f.re.exec(s);
        if (!m) continue;
        const verb = m[f.verb] || (f.verb2 && m[f.verb2]) || '';
        // "mở YouTube tìm X" searches; "YouTube X" with no verb searches too
        const action = f.verb2 ? (m[f.verb] ? (isFind(m[f.verb]) ? 'search' : 'play') : (m[f.verb2] && !isFind(m[f.verb2]) && !/^mở$/i.test(m[f.verb2]) ? 'play' : 'search'))
            : (isFind(verb) ? 'search' : 'play');
        const query = m[f.q].replace(/^(?:video|clip)\s+/i, '').replace(/^[\s,.:;-]+/, '').trim();
        if (query.length < Q_MIN || query.length > Q_MAX) return null;
        return { action: action, query: query };
    }
    return null;
}

const cfg = {
    run: '/run/bmw-voice',
    ack: process.env.BV_YT_ACK || '/dev/shm/jap_ridetube/voice.json',
    waitMs: 1500,
    log: () => {},
};
function configure(o) { Object.assign(cfg, o || {}); }

let seq = 0;
/** The request left for BimTube; { ok, summaryVi } once it answered, or after waitMs without an answer. */
function ask(args) {
    const a = args || {};
    const action = a.action === 'play' ? 'play' : 'search';
    const query = String(a.query || '').replace(/\s+/g, ' ').trim().slice(0, Q_MAX);
    if (query.length < Q_MIN) return Promise.resolve({ ok: false, summaryVi: 'Chưa nghe rõ cần tìm gì trên YouTube.' });
    const id = Date.now().toString(36) + '-' + (++seq);
    const file = path.join(cfg.run, 'youtube.json');
    try {
        fs.writeFileSync(file + '.tmp', JSON.stringify({ id: id, action: action, query: query, at: Date.now() }), { mode: 0o644 });
        fs.renameSync(file + '.tmp', file);
    } catch (e) {
        cfg.log('YouTube request not written: ' + e.message);
        return Promise.resolve({ ok: false, summaryVi: 'Không gửi được lệnh tới BimTube.' });
    }
    const t0 = Date.now();
    const taken = () => { try { return JSON.parse(fs.readFileSync(cfg.ack, 'utf8')).id === id; } catch (e) { return false; } };
    return new Promise((resolve) => {
        const look = () => {
            if (taken()) {
                cfg.log('YouTube ' + action + ' taken by BimTube +' + (Date.now() - t0) + 'ms');
                return resolve({ ok: true, summaryVi: (action === 'play' ? 'Phát trên BimTube: ' : 'Tìm trên BimTube: ') + query });
            }
            if (Date.now() - t0 >= cfg.waitMs) {
                cfg.log('YouTube ' + action + ': no answer from BimTube in ' + cfg.waitMs + 'ms');
                return resolve({ ok: false, summaryVi: 'Hãy mở BimTube để ' + (action === 'play' ? 'phát.' : 'xem kết quả.') });
            }
            return setTimeout(look, 100);
        };
        look();
    });
}

module.exports = { parse, ask, configure, TOOL: 'search_youtube' };
