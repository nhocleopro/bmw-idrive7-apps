'use strict';
/**
 * limitsign.js - the speed limit as a round European sign (red ring, white disc, black number) left of BMW's
 * speed on the HUD, the way cars with BMW's own speed limit info show it. hud.js gives it a small layer of its
 * own, in both "On" and "Song toast only", so it does not depend on the readouts layer or its slots.
 *
 *   const sign = new LimitSign(settings, () => ({ limit, speed }));
 *   sign.state(now) -> null | { limit, over, opacity, key }      null = no sign now
 *   LimitSign.draw(cv, limit, d)                                   the sign, d x d, on alpha 0
 *   LimitSign.rect(settings) -> { x, y, w, h }                     where it goes in the 800 x 480 HUD scene
 *
 * Setting limitSign (On / Off) turns it on and off on its own, apart from the phone link and the readouts.
 * When it shows (setting limitSignMode):
 *   - 'alert' (default): for limitSignSecs after the limit changes, and while the car is over the limit by more
 *     than limitSignOver km/h (blinking), and 3 s after. Any layer on the HUD target puts the KOMBI in its
 *     speech-dialog layout (BMW's speed moves right, the cruise-control readout hides; TESTING.md 2026-11-10,
 *     robertnisipeanu/idrive-apps#142), so a sign that comes and goes costs only those moments.
 *   - 'always': whenever a limit is known, like BMW's own; the speed stays in the moved position and the
 *     cruise-control readout stays hidden while it shows.
 * sign.test(now) (the page's "Test speed limit sign" button): a made-up limit for 20 s, the next of 50 / 60 / 80 /
 * 100 / 120 / 40 at each press, so the sign can be seen parked without the phone.
 * A limit that drops out for a moment (the phone link reconnecting) and comes back the same is not a change.
 *
 * Where: BMW's speed in the moved layout, measured on the X3 G01's test-pattern photo (2026-11-09, a layer was
 * mapped): the "0" at scene x 285..308, baseline y 376.5, 37 px high; "km/h" x 318..346. A three-digit speed
 * reaches about x 240, so the sign's right edge stays at 230; it is centred on the digits' height (y 358).
 * limitSignX / limitSignY move it, limitSignSize sizes it.
 */
const isNum = (x) => typeof x === 'number' && isFinite(x);
const RED = '#ff2a1f', WHITE = '#ffffff', BLACK = '#000000';
const RIGHT_EDGE = 230, MID_Y = 358;
const LOST_MS = 60000, OVER_HOLD_MS = 3000, BLINK_MS = 500, TEST_MS = 20000;
const TEST_LIMITS = [50, 60, 80, 100, 120, 40];

class LimitSign {
    constructor(settings, values) {
        this.settings = settings; this.values = values;
        this.limit = null; this.last = null; this.lostAt = -Infinity; this.changedAt = -Infinity; this.overAt = -Infinity;
        this.testUntil = 0; this.testIdx = -1;
    }
    on() { const v = this.settings.get('limitSign'); return !(v === false || v === 'off' || v === 0); }
    mode() { return !this.on() ? 'off' : this.settings.get('limitSignMode') === 'always' ? 'always' : 'alert'; }
    /** The page's test button: the next made-up limit, for 20 s. Returns it. */
    test(now) { this.testIdx = (this.testIdx + 1) % TEST_LIMITS.length; this.testUntil = now + TEST_MS; return TEST_LIMITS[this.testIdx]; }
    testing(now) { return now < this.testUntil; }
    num(k, d) { const v = Number(this.settings.get(k)); return isFinite(v) ? v : d; }

    state(now) {
        const v = Object.assign({}, this.values() || {});
        if (now < this.testUntil) v.limit = TEST_LIMITS[this.testIdx];
        const limit = isNum(v.limit) && v.limit >= 5 && v.limit <= 150 ? Math.round(v.limit) : null;
        // the change bookkeeping runs in every mode, so turning the sign on later does not show an old "change"
        if (limit === null) {
            if (this.limit !== null) { this.last = this.limit; this.lostAt = now; this.limit = null; }
        } else if (limit !== this.limit) {
            const back = this.limit === null && limit === this.last && now - this.lostAt < LOST_MS;
            this.limit = limit;
            if (!back) this.changedAt = now;
        }
        const mode = this.mode();
        if (mode === 'off' || limit === null) return null;
        // a limit the phone only guesses (limitGuess, CarPilot's inferred value) is shown but never "too fast"
        const over = !v.guess && isNum(v.speed) && v.speed > limit + this.num('limitSignOver', 3);
        if (over) this.overAt = now;
        const show = mode === 'always' || now - this.changedAt < this.num('limitSignSecs', 5) * 1000 || now - this.overAt < OVER_HOLD_MS;
        if (!show) return null;
        return { limit: limit, over: over, opacity: over && Math.floor(now / BLINK_MS) % 2 ? 0.3 : 1, key: String(limit) };
    }
}

/** The sign, d x d: red ring, white disc, the number in black (black is see-through on the HUD: the glass shows through). */
LimitSign.draw = function (cv, limit, d) {
    cv.clear();
    const c = d / 2, r = d / 2 - 1;
    cv.circle(c, c, r, RED);
    cv.circle(c, c, r * 0.76, WHITE);
    const s = String(limit), size = Math.round(d * (s.length >= 3 ? 0.36 : 0.48));
    cv.text(s, c, Math.round(c + size * 0.36), size, BLACK, { font: 'bold', align: 'center', literal: true, spacing: s.length >= 3 ? -1 : 0 });
    return cv;
};

LimitSign.size = function (settings) { const n = Number(settings.get('limitSignSize')); return n >= 36 && n <= 80 ? Math.round(n) : 52; };

LimitSign.rect = function (settings) {
    const d = LimitSign.size(settings), dx = Number(settings.get('limitSignX')) || 0, dy = Number(settings.get('limitSignY')) || 0;
    const x = Math.max(0, Math.min(800 - d, RIGHT_EDGE - d + dx)), y = Math.max(0, Math.min(480 - d, Math.round(MID_Y - d / 2) + dy));
    return { x: x, y: y, w: d, h: d };
};

module.exports = LimitSign;
