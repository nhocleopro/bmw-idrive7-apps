'use strict';
/**
 * live-ws.js - one push-to-talk command over the Gemini Live API: a minimal WebSocket client (Node 8 has none, and the
 * unit's DNS needs our own lookup) and the transcription session on top of it.
 *
 * The audio is sent while the driver is still talking, so when they stop only the last few hundred milliseconds are
 * left to transcribe. The session is a transcriber, not a conversation: the command is worked out from the text on the
 * car. Any failure is reported once through onEvent and the caller falls back to sending the whole clip.
 *
 * Protocol: https://ai.google.dev/gemini-api/docs/live-api/live-transcribe (manual activity detection: our own
 * end-of-speech detector decides, not the server's).
 */
const crypto = require('crypto');
const http = require('http');
const https = require('https');

const LIVE_HOST = 'generativelanguage.googleapis.com';
const LIVE_PATH = '/ws/google.ai.generativelanguage.v1beta.GenerativeService.BidiGenerateContent';
const LIVE_MODEL = 'gemini-transcribe-live-1';
const MAX_MESSAGE = 1024 * 1024;

const VOCABULARY = [
    'điều hoà', 'máy lạnh', 'nhiệt độ', 'độ C', 'quạt gió', 'mức gió', 'MAX AC', 'lấy gió trong', 'lấy gió ngoài',
    'sưởi ghế', 'làm mát ghế', 'massage ghế', 'ghế tài', 'ghế phụ', 'vô lăng', 'sưởi vô lăng',
    'sấy kính trước', 'sấy kính sau', 'hạ kính', 'đóng kính', 'hé kính', 'cửa sổ trời', 'rèm trần', 'rèm che nắng',
    'đèn viền', 'đèn nội thất', 'đèn trần', 'đèn đọc sách', 'độ sáng', 'màu cam', 'màu đồng', 'màu trắng', 'màu tím',
    'xanh dương', 'xanh lá', 'xanh băng', 'âm lượng', 'tắt tiếng', 'chuyển bài', 'bài tiếp theo', 'bài trước',
    'tạm dừng nhạc', 'phát nhạc', 'chế độ Sport', 'chế độ Comfort', 'chế độ Eco Pro', 'van bô', 'camera 360',
    'áp suất lốp', 'dầu máy', 'nước mát', 'ắc quy', 'còn bao nhiêu xăng', 'tình trạng xe',
    'YouTube', 'BimTube', 'tìm video', 'phát video', 'trên YouTube',
    'khoá cửa', 'mở chốt cửa', 'mở cốp', 'gập gương', 'mở gương', 'chế độ thư giãn', 'Hey BMW',
];

/** Client side of RFC 6455: text out (masked), text or binary in (joined when fragmented), ping answered. */
function connectWebSocket(opts, on) {
    let sock = null, buf = Buffer.alloc(0), parts = [], partsLen = 0, over = false;
    const finish = (why, code) => {
        if (over) return;
        over = true;
        clearTimeout(timer);
        try { if (sock) sock.destroy(); else req.abort(); } catch (e) {}
        on.close(why, code || 0);
    };
    const key = crypto.randomBytes(16).toString('base64');
    const base = opts.baseUrl ? /^http:\/\/([^:/]+):(\d+)/.exec(opts.baseUrl) : null;
    const headers = {
        Host: opts.host, Connection: 'Upgrade', Upgrade: 'websocket',
        'Sec-WebSocket-Version': '13', 'Sec-WebSocket-Key': key, 'User-Agent': 'bmw-voice/1.1',
    };
    const req = base
        ? http.request({ host: base[1], port: Number(base[2]), path: opts.path, headers })
        : https.request({
            host: opts.host, servername: opts.host, family: 4, autoSelectFamily: false,
            path: opts.path, headers, lookup: opts.lookup, agent: false,
        });
    const timer = setTimeout(() => finish('connect timeout'), opts.connectTimeoutMs || 6000);

    const writeFrame = (op, payload) => {
        if (over || !sock) return;
        const n = payload.length;
        const head = n < 126 ? Buffer.alloc(6) : (n < 65536 ? Buffer.alloc(8) : Buffer.alloc(14));
        head[0] = 0x80 | op;
        if (n < 126) head[1] = 0x80 | n;
        else if (n < 65536) { head[1] = 0x80 | 126; head.writeUInt16BE(n, 2); }
        else { head[1] = 0x80 | 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(n, 6); }
        const mask = crypto.randomBytes(4);
        mask.copy(head, head.length - 4);
        const body = Buffer.allocUnsafe(n);
        for (let i = 0; i < n; i++) body[i] = payload[i] ^ mask[i & 3];
        sock.write(Buffer.concat([head, body]));
    };

    const onData = (d) => {
        buf = buf.length ? Buffer.concat([buf, d]) : d;
        while (!over && buf.length >= 2) {
            const fin = !!(buf[0] & 0x80), op = buf[0] & 0x0f;
            let n = buf[1] & 0x7f, at = 2;
            if (buf[1] & 0x80) return finish('masked frame from server');
            if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); at = 4; }
            else if (n === 127) {
                if (buf.length < 10) return;
                if (buf.readUInt32BE(2)) return finish('message too large');
                n = buf.readUInt32BE(6); at = 10;
            }
            if (n + partsLen > MAX_MESSAGE) return finish('message too large');
            if (buf.length < at + n) return;
            const body = buf.slice(at, at + n);
            buf = buf.slice(at + n);
            if (op === 8) {
                const code = n >= 2 ? body.readUInt16BE(0) : 1005;
                return finish('closed ' + code + ' ' + body.slice(2).toString('utf8').slice(0, 200), code);
            }
            if (op === 9) { writeFrame(10, body); continue; }
            if (op === 10) continue;
            parts.push(body);
            partsLen += n;
            if (fin) {
                const text = Buffer.concat(parts).toString('utf8');
                parts = [];
                partsLen = 0;
                on.message(text);
            }
        }
    };

    req.on('upgrade', (res, s, first) => {
        if (over) { s.destroy(); return; }
        const want = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
        sock = s;
        if (res.headers['sec-websocket-accept'] !== want) return finish('bad websocket handshake');
        clearTimeout(timer);
        s.setNoDelay(true);
        s.on('data', onData);
        s.on('error', (e) => finish(e.message));
        s.on('close', () => finish('connection lost'));
        on.open();
        if (first && first.length) onData(first);
    });
    req.on('response', (res) => { res.resume(); finish('HTTP ' + res.statusCode, res.statusCode); });
    req.on('error', (e) => finish((e.code ? e.code + ' ' : '') + e.message));
    req.end();

    return {
        sendJson: (o) => writeFrame(1, Buffer.from(JSON.stringify(o), 'utf8')),
        close: () => {
            if (!sock || over) return finish('done', 1000);
            writeFrame(8, Buffer.from([0x03, 0xe8]));
            const s = sock;
            sock = { destroy: () => s.end() }; // let the close frame out
            setTimeout(() => s.destroy(), 1000).unref();
            finish('done', 1000);
        },
    };
}

/**
 * spec: { apiKey, baseUrl?, lookup? }. Events: {ev:'ready'}, {ev:'interim', text}, {ev:'final', text},
 * {ev:'error', error, code}. Exactly one 'final' or 'error' ends the session, unless close() came first.
 */
function openTranscription(spec, onEvent) {
    let ready = false, ended = false, over = false, settle = null;
    let text = '';
    const queue = [];
    const done = (ev) => {
        if (over) return;
        over = true;
        clearTimeout(settle);
        ws.close();
        if (ev) onEvent(ev);
    };
    const send = (input) => {
        if (over) return;
        const m = { realtimeInput: input };
        if (ready) ws.sendJson(m); else queue.push(m);
    };
    const ws = connectWebSocket({
        host: LIVE_HOST,
        path: LIVE_PATH + '?key=' + encodeURIComponent(spec.apiKey),
        baseUrl: spec.baseUrl,
        lookup: spec.lookup,
    }, {
        open: () => ws.sendJson({
            setup: {
                model: 'models/' + LIVE_MODEL,
                generationConfig: { responseModalities: ['TEXT'] },
                realtimeInputConfig: { automaticActivityDetection: { disabled: true } },
                inputAudioTranscription: { languageCodes: ['vi-VN'], customVocabulary: VOCABULARY },
            },
        }),
        message: (raw) => {
            let m;
            try { m = JSON.parse(raw); } catch (e) { return; }
            if (m.setupComplete && !ready) {
                ready = true;
                onEvent({ ev: 'ready' });
                queue.splice(0).forEach((q) => ws.sendJson(q));
                return;
            }
            const c = m.serverContent;
            if (!c) return;
            if (c.interimInputTranscription && c.interimInputTranscription.text && !over) {
                onEvent({ ev: 'interim', text: (text + ' ' + c.interimInputTranscription.text).trim() });
            }
            if (c.inputTranscription && c.inputTranscription.text) {
                text = (text + ' ' + c.inputTranscription.text).replace(/\s+/g, ' ').trim();
            }
            if (!ended) return;
            if (c.turnComplete || c.generationComplete) return done({ ev: 'final', text });
            // Not every answer is documented to carry turnComplete: text followed by silence is final too
            if (text) {
                clearTimeout(settle);
                settle = setTimeout(() => done({ ev: 'final', text }), 250);
            }
        },
        close: (why, code) => {
            if (over) return;
            over = true;
            clearTimeout(settle);
            onEvent(ended && text ? { ev: 'final', text } : { ev: 'error', error: why, code });
        },
    });
    send({ activityStart: {} });
    return {
        audio: (pcmBase64) => send({ audio: { data: pcmBase64, mimeType: 'audio/pcm;rate=16000' } }),
        end: () => {
            if (ended) return;
            send({ activityEnd: {} });
            ended = true;
            if (text) settle = setTimeout(() => done({ ev: 'final', text }), 400);
        },
        close: () => done(null),
    };
}

module.exports = { openTranscription, LIVE_MODEL, VOCABULARY };
