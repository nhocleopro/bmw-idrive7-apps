'use strict';
/*
 * pageview.js - draw.js's HUD picture (and the song toast) straight into the app's page.
 *
 * The page is a record.js Recorder, drawn by the renderer (mgu-render, mgu-renderd) or in software. The
 * Store's mgu-render/1 draws no pixel images (kit renderd.js: "pixel images need the upstream dialect"), so
 * the preview cannot go up as a bitmap: this wraps the Recorder with the canvas.js drawing API draw.js and
 * toast.js use (text, fillRect, roundRect, strokeRoundRect, circle, arc, quad, textWidth), scaled by k and
 * moved to (ox, oy), and they draw their vectors into the page. clear() is a no-op (the page is already
 * drawn), _blit() too: the Vietnamese glyph atlas toast.js blits is pixels, so on the page a title the
 * kit's font cannot draw stays empty (the HUD itself is unaffected: it is drawn on a real Canvas).
 */
class PageView {
    constructor(cv, ox, oy, k, w, h) { this.cv = cv; this.ox = ox; this.oy = oy; this.k = k; this.w = w; this.h = h; }
    clear() { return this; }
    fillRect(x, y, w, h, c) { const k = this.k; this.cv.fillRect(this.ox + x * k, this.oy + y * k, w * k, h * k, c); return this; }
    roundRect(x, y, w, h, r, c) { const k = this.k; this.cv.roundRect(this.ox + x * k, this.oy + y * k, w * k, h * k, r * k, c); return this; }
    strokeRoundRect(x, y, w, h, r, width, c) { const k = this.k; this.cv.strokeRoundRect(this.ox + x * k, this.oy + y * k, w * k, h * k, r * k, width * k, c); return this; }
    circle(cx, cy, r, c) { return this.arc(cx, cy, 0, r, 0, 360, c); }
    arc(cx, cy, r0, r1, a0, a1, c, opts) { const k = this.k; this.cv.arc(this.ox + cx * k, this.oy + cy * k, r0 * k, r1 * k, a0, a1, c, opts); return this; }
    quad(pts, c) { const k = this.k; this.cv.quad(pts.map((p) => [this.ox + p[0] * k, this.oy + p[1] * k]), c); return this; }
    line(xa, ya, xb, yb, width, c) { const k = this.k; this.cv.line(this.ox + xa * k, this.oy + ya * k, this.ox + xb * k, this.oy + yb * k, width * k, c); return this; }
    _opts(opts) {
        // literal: the Recorder would otherwise pass the string through the kit's translation table
        const o = Object.assign({ literal: true }, opts || {});
        if (o.spacing) o.spacing *= this.k;
        return o;
    }
    text(str, x, y, size, c, opts) { const k = this.k; return this.cv.text(str, this.ox + x * k, this.oy + y * k, size * k, c, this._opts(opts)) / k; }
    textWidth(str, size, opts) { return this.cv.textWidth(str, size * this.k, this._opts(opts)) / this.k; }
    _blit() { }
    /** toast.js / navcard.js: a page draws Vietnamese with its own text (the HUD's atlases blit pixels, which a page can't). */
    get isPage() { return true; }
}
module.exports = { PageView };
