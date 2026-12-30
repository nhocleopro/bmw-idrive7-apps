#!/usr/bin/env python3
"""Bake font atlases for kit/runtime/canvas.js (the head unit has no font
rasteriser available to apps, so glyphs are pre-rendered here at build time).

Output: kit/runtime/fonts/<family>.json  =  {"sizes": [{size, ascent, descent,
atlasW, atlasH, alpha: base64(zlib(8-bit alpha)), glyphs: {code: [x,y,w,h,ox,oy,adv]}}]}
ox/oy = glyph bitmap offset from (pen x, baseline y).

Needs Pillow and the Ubuntu font family (free): Ubuntu 24.04's fonts-ubuntu, or FONTDIR=<dir> with
Ubuntu[wdth,wght].ttf. Without them on this machine, the same environment in Docker:
  docker run --rm -v "$PWD":/w -w /w ubuntu:24.04 sh -c 'apt-get update -qq && apt-get install -y -qq fonts-ubuntu python3-pil >/dev/null && python3 kit/tools/bake_fonts.py'

  python3 kit/tools/bake_fonts.py --cyrillic   # only the Cyrillic companions (<family>_cyr.json), below
  python3 kit/tools/bake_fonts.py --vietnamese # only the Vietnamese companions (<family>_vi.json), below

Cyrillic companions: fonts.js draws a string holding Cyrillic (video titles, channel names) with <family>_cyr,
the same weight, sizes and characters as its family (all of TEXT: a mixed title keeps its é, đ, ł), plus the
Cyrillic letters. They are baked on their own so the main atlases stay as they are: atlases are shared between apps
by family and size, and a rebake with another Pillow or FreeType moves every glyph by a pixel or two. Each has a
cacheKey (its own content's hash).

Vietnamese companions, the same way: <family>_vi draws a string holding a letter only Vietnamese uses (ơ ư ạ ế ...).
"""
import base64, hashlib, json, math, os, sys, zlib
from PIL import Image, ImageChops, ImageDraw, ImageFilter, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'runtime', 'fonts')
FONTDIR = os.environ.get('FONTDIR', '/usr/share/fonts/truetype/ubuntu')

# ASCII, Latin-1 Supplement and Latin Extended-A (é, ß, ł, ...), the common typographic punctuation
# (‘ ’ “ ” – — … •), and the signs the gauges use. A glyph not here is dropped by the drawing code.
TEXT = ''.join(chr(c) for c in range(32, 127)) + ''.join(chr(c) for c in range(0xa0, 0x180)) + '‘’‚“”„‹›–—…•€│↑↓→←✓✕'
DIGITS = '0123456789.,:-+%°/ ' + 'kmhKMHrpmbarpsiVNCFgsxµRPDSWLOT'
GEAR = '0123456789NRPDSM-'

FAMILIES = {
    # family: (file, variation(wdth,wght) or None, [(size, charset)])
    'label': ('Ubuntu[wdth,wght].ttf', (85, 400), [(18, TEXT), (24, TEXT), (32, TEXT), (44, TEXT)]),
    'bold':  ('Ubuntu[wdth,wght].ttf', (85, 700), [(24, TEXT), (32, TEXT), (44, TEXT), (64, TEXT)]),
    'num':   ('Ubuntu[wdth,wght].ttf', (75, 500), [(40, TEXT), (64, DIGITS), (96, DIGITS), (150, DIGITS)]),
    'light': ('Ubuntu[wdth,wght].ttf', (85, 300), [(32, TEXT), (64, TEXT), (110, DIGITS)]),
    'gear':  ('Ubuntu[wdth,wght].ttf', (75, 700), [(200, GEAR), (300, GEAR)]),
}

# Cyrillic: Russian, Ukrainian, Belarusian, Bulgarian, Serbian and Macedonian (U+0400-U+045F), Ґ ґ, and the
# letters Kazakh, Uzbek, Tatar, Bashkir, Kyrgyz and Mongolian add, and № (« » are in TEXT). A companion is its
# family's sizes, each with that size's characters plus these, so a whole mixed title draws from one atlas
# ("Café — Кофе", "Đorđe / Ђорђе") at the size asked: the digit-only sizes (num 64-150, light 110) too (units: км/ч).
CYR_LETTERS = '№' + ''.join(chr(c) for c in list(range(0x400, 0x460)) + [0x490, 0x491, 0x492, 0x493, 0x496, 0x497, 0x49a, 0x49b,
    0x4a2, 0x4a3, 0x4ae, 0x4af, 0x4b0, 0x4b1, 0x4b2, 0x4b3, 0x4b6, 0x4b7, 0x4ba, 0x4bb, 0x4d8, 0x4d9, 0x4e8, 0x4e9])
CYRILLIC = ['label', 'bold', 'num', 'light']     # the families with a <family>_cyr companion (not gear: digits only)

# Vietnamese: ASCII, Latin-1, the punctuation of TEXT, the four Latin Extended-A pairs it uses (ă đ ĩ ũ), ơ ư, the
# precomposed letters with a tone or a dot (U+1EA0-U+1EF9). The rest of Latin Extended-A is left out to keep the
# atlases as short as the main ones: a Polish or Czech letter in a Vietnamese title draws as its base letter. Only the
# sizes that carry text: a digit-only size (num 64-150, light 110) never draws a Vietnamese word.
VI_TEXT = ''.join(c for c in TEXT if not 0x100 <= ord(c) < 0x180) + 'ĂăĐđĨĩŨũƠơƯư' + ''.join(chr(c) for c in range(0x1ea0, 0x1efa))
VIETNAMESE = ['label', 'bold', 'num', 'light']
# Ubuntu has no letter with a hook above (ả ẩ ẳ ẻ ể ỉ ỏ ổ ở ủ ử ỷ): bake() draws the hook itself, on the letter without
# its tone, where the font puts the acute: {letter: (without the tone, with the acute)}
HOOKED = {h: (b, a) for h, b, a in zip('ẢảẨẩẲẳẺẻỂểỈỉỎỏỔổỞởỦủỬửỶỷ', 'AaÂâĂăEeÊêIıOoÔôƠơUuƯưYy', 'ÁáẤấẮắÉéẾếÍíÓóỐốỚớÚúỨứÝý')}
HOOK_SS = 8                                      # the hook is drawn this many times larger, then reduced


def load(fname, var, size):
    f = ImageFont.truetype(os.path.join(FONTDIR, fname), size)
    if var:
        try:
            f.set_variation_by_axes(list(var))
        except Exception as e:  # static font
            print('  (no variations:', e, ')')
    return f


def mask(font, ch):
    """ch on a canvas of 3 x 3 em, the pen at (1 em, 2 em)."""
    em = font.size
    im = Image.new('L', (3 * em, 3 * em), 0)
    ImageDraw.Draw(im).text((em, 2 * em), ch, font=font, fill=255, anchor='ls')
    return im


def hooked(font, big, ch):
    """(image, bbox, advance) of a letter with a hook above; big = the font at HOOK_SS times the size."""
    base, acute = HOOKED[ch]
    k, em = HOOK_SS, font.size
    # the acute: what the accented letter has and the plain one lacks (anti-aliased edges left out)
    only = ImageChops.subtract(mask(big, acute), mask(big, base)).point(lambda v: 255 if v > 128 else 0)
    ax0, ay0, ax1, ay1 = only.filter(ImageFilter.MinFilter(5)).getbbox()
    stem = mask(big, 'I').getbbox()                # the ink alone (getbbox counts the side bearing)
    stroke = (stem[2] - stem[0]) * 0.8
    h = max((ay1 - ay0) * 1.1, stroke * 3)
    w = max(h * 0.66, stroke * 2.5)
    cx, bottom = (ax0 + ax1) / 2, ay1
    pts = []                                       # a question mark's curve without its dot
    r = w / 2 - stroke / 2
    top = bottom - h + stroke / 2
    for i in range(41):                            # from the left end over the top to the lower right
        a = math.radians(195 + i * (225 / 40))
        pts.append((cx + r * math.cos(a), top + r + r * math.sin(a)))
    pts.append((cx, bottom - stroke / 2))
    big_im = Image.new('L', (3 * em * k, 3 * em * k), 0)
    d = ImageDraw.Draw(big_im)
    d.line(pts, fill=255, width=round(stroke), joint='curve')
    for x, y in (pts[0], pts[-1]):
        d.ellipse((x - stroke / 2, y - stroke / 2, x + stroke / 2, y + stroke / 2), fill=255)
    im = ImageChops.lighter(mask(font, base), big_im.resize((3 * em, 3 * em), Image.BOX))
    x0, y0, x1, y1 = im.getbbox()
    return im.crop((x0, y0, x1, y1)), (x0 - em, y0 - 2 * em, x1 - em, y1 - 2 * em), font.getlength(base)


def bake(fname, var, size, charset):
    font = load(fname, var, size)
    big = load(fname, var, size * HOOK_SS) if any(ch in HOOKED for ch in charset) else None
    ascent, descent = font.getmetrics()
    glyphs, imgs = {}, []
    for ch in dict.fromkeys(charset):
        if ch in HOOKED:
            im, bbox, adv = hooked(font, big, ch)
            imgs.append((ch, im, bbox, adv))
            continue
        try:
            bbox = font.getbbox(ch, anchor='ls')       # relative to baseline
        except Exception:
            continue
        adv = font.getlength(ch)
        w, h = max(0, bbox[2] - bbox[0]), max(0, bbox[3] - bbox[1])
        if w and h:
            im = Image.new('L', (w, h), 0)
            ImageDraw.Draw(im).text((-bbox[0], -bbox[1]), ch, font=font, fill=255, anchor='ls')
        else:
            im = None
        imgs.append((ch, im, bbox, adv))
    # shelf-pack
    W = 1024
    x = y = rowh = 0
    place = {}
    for ch, im, bbox, adv in imgs:
        if im is None:
            place[ch] = (0, 0, 0, 0)
            continue
        if x + im.width > W:
            x, y, rowh = 0, y + rowh + 1, 0
        place[ch] = (x, y, im.width, im.height)
        x += im.width + 1
        rowh = max(rowh, im.height)
    H = y + rowh + 1
    atlas = Image.new('L', (W, H), 0)
    for ch, im, bbox, adv in imgs:
        px, py, pw, ph = place[ch]
        if im is not None:
            atlas.paste(im, (px, py))
        glyphs[ord(ch)] = [px, py, pw, ph, bbox[0], bbox[1], round(adv, 2)]
    return {'size': size, 'ascent': ascent, 'descent': descent, 'atlasW': W, 'atlasH': H,
            'alpha': base64.b64encode(zlib.compress(atlas.tobytes(), 9)).decode(), 'glyphs': glyphs}


def bake_companion(name, fname, var, sizes):
    baked = [bake(fname, var, s, cs) for s, cs in sizes]
    tall = [b['size'] for b in baked if b['atlasH'] > 2048]
    if tall:
        raise SystemExit(f'{name}: the {tall} px atlas is over 2048 px tall')
    key = hashlib.sha256(json.dumps(baked, separators=(',', ':')).encode()).hexdigest()[:16]
    data = {'family': name, 'source': fname, 'cacheKey': key, 'sizes': baked}
    p = os.path.join(OUT, name + '.json')
    json.dump(data, open(p, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
    print(f'{name}: {[s for s, _ in sizes]} -> {os.path.getsize(p) // 1024} KiB, {[b["atlasH"] for b in baked]} px tall')


def bake_cyrillic():
    for base in CYRILLIC:
        fname, var, sizes = FAMILIES[base]
        bake_companion(base + '_cyr', fname, var, [(s, cs + CYR_LETTERS) for s, cs in sizes])


def bake_vietnamese():
    for base in VIETNAMESE:
        fname, var, sizes = FAMILIES[base]
        # a font without a letter bakes its "missing" box without a word: refuse it
        font = load(fname, var, 32)
        box = bytes(font.getmask('\U0010fffd'))
        lost = [c for c in VI_TEXT if (0x100 <= ord(c) < 0x2000) and c not in HOOKED and bytes(font.getmask(c)) == box]
        if lost:
            raise SystemExit(f'{fname} lacks {"".join(lost)}')
        bake_companion(base + '_vi', fname, var, [(s, VI_TEXT) for s, cs in sizes if cs is TEXT])


def main():
    os.makedirs(OUT, exist_ok=True)
    if '--cyrillic' in sys.argv[1:]:
        return bake_cyrillic()
    if '--vietnamese' in sys.argv[1:]:
        return bake_vietnamese()
    for fam, (fname, var, sizes) in FAMILIES.items():
        data = {'family': fam, 'source': fname, 'sizes': [bake(fname, var, s, cs) for s, cs in sizes]}
        p = os.path.join(OUT, fam + '.json')
        json.dump(data, open(p, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
        print(f'{fam}: {[s for s, _ in sizes]} -> {os.path.getsize(p) // 1024} KiB')


if __name__ == '__main__':
    main()
