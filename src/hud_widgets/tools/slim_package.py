#!/usr/bin/env python3
"""Take out of a built package what HUD Widgets never shows: the kit's other languages and their fonts.

  tools/slim_package.py dist/hud_widgets@<version>.tgz        rewritten in place, plain GNU tar headers

A missing font family falls back to "label" (kit/runtime/fonts.js family()); kit/locales is not read at run time
(build.py writes kit/locale.json for the build's language).
"""
import io, os, sys, tarfile

DROP = ('package/javascript/kit/locales/', 'package/javascript/kit/fonts/cjk.json', 'package/javascript/kit/fonts/korean.json',
        'package/javascript/kit/fonts/cyrillic.json', 'package/javascript/kit/fonts/gear.json',
        'package/javascript/kit/fonts/OFL-NotoSansSC.txt')


def main(path):
    before = os.path.getsize(path)
    buf, dropped = io.BytesIO(), 0
    with tarfile.open(path) as src, tarfile.open(fileobj=buf, mode='w:gz', format=tarfile.GNU_FORMAT) as out:
        for m in src.getmembers():
            if any(m.name == d or m.name.startswith(d) or m.name + '/' == d for d in DROP):
                dropped += 1
                continue
            m.pax_headers = {}
            out.addfile(m, src.extractfile(m) if m.isfile() else None)
    with open(path, 'wb') as f:
        f.write(buf.getvalue())
    print('%s: %d files out, %d -> %d bytes' % (os.path.basename(path), dropped, before, os.path.getsize(path)))


if __name__ == '__main__':
    main(sys.argv[1])
