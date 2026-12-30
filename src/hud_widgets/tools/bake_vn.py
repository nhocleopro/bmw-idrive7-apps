#!/usr/bin/env python3
"""Bake the Vietnamese font atlases the toast uses (apps/hud_widgets/fonts/vn-bold.json, vn-label.json).

The kit's own atlases (Ubuntu font, Latin only) have none of the Vietnamese letters, so a song title
such as "Nơi Này Có Anh" would show as "N?i N?y C? Anh". toast.js draws a string with these atlases
when the kit's font lacks a character in it. Same format as kit/tools/bake_fonts.py (idrive7-apps, MIT),
whose bake() this reuses.

  python3 tools/bake_vn.py [--bold FONT.ttf] [--regular FONT.ttf] [--kit /path/to/idrive7-apps]

Best match to the kit: the Ubuntu font (free, https://design.ubuntu.com/font), e.g.
  --bold Ubuntu-B.ttf --regular Ubuntu-R.ttf
Without it: DejaVu Sans (on most Linux) or Poppins, both with full Vietnamese coverage.
"""
import argparse, importlib.util, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, '..', 'apps', 'hud_widgets', 'fonts')
VN = 'ăâđêôơưĂÂĐÊÔƠƯáàảãạấầẩẫậắằẳẵặéèẻẽẹếềểễệíìỉĩịóòỏõọốồổỗộớờởỡợúùủũụứừửữựýỳỷỹỵÁÀẢÃẠẤẦẨẪẬẮẰẲẴẶÉÈẺẼẸẾỀỂỄỆÍÌỈĨỊÓÒỎÕỌỐỒỔỖỘỚỜỞỠỢÚÙỦŨỤỨỪỬỮỰÝỲỶỸỴ'

def find_kit(p):
    for c in [p, os.environ.get('IDRIVE7_APPS'), os.path.join(HERE, '..', '..', 'idrive7-apps')]:
        if c and os.path.exists(os.path.join(c, 'kit', 'tools', 'bake_fonts.py')): return c
    sys.exit('idrive7-apps not found (--kit or IDRIVE7_APPS)')

def first(*paths):
    for p in paths:
        if p and os.path.exists(p): return p
    return None

def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--bold'); ap.add_argument('--regular'); ap.add_argument('--kit')
    a = ap.parse_args()
    kit = find_kit(a.kit)
    spec = importlib.util.spec_from_file_location('bake_fonts', os.path.join(kit, 'kit', 'tools', 'bake_fonts.py'))
    bf = importlib.util.module_from_spec(spec); spec.loader.exec_module(bf)
    bold = first(a.bold, '/usr/share/fonts/truetype/ubuntu/Ubuntu-B.ttf', '/Library/Fonts/Ubuntu-B.ttf', os.path.expanduser('~/Library/Fonts/Ubuntu-B.ttf'),
                 '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf', '/usr/share/fonts/truetype/google-fonts/Poppins-SemiBold.ttf', '/usr/share/fonts/truetype/google-fonts/Poppins-Bold.ttf')
    regular = first(a.regular, '/usr/share/fonts/truetype/ubuntu/Ubuntu-R.ttf', '/Library/Fonts/Ubuntu-R.ttf', os.path.expanduser('~/Library/Fonts/Ubuntu-R.ttf'),
                    '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf', '/usr/share/fonts/truetype/google-fonts/Poppins-Regular.ttf')
    if not bold or not regular: sys.exit('no font with Vietnamese letters found: give --bold / --regular')
    bf.FONTDIR = '/'                                   # absolute paths below
    charset = bf.TEXT + VN
    os.makedirs(OUT, exist_ok=True)
    for fam, path, sizes in [('vn-bold', bold, [24, 32]), ('vn-label', regular, [16, 18, 24])]:
        data = {'family': fam, 'source': os.path.basename(path), 'sizes': [bf.bake(path, None, s, charset) for s in sizes]}
        p = os.path.join(OUT, fam + '.json')
        json.dump(data, open(p, 'w', encoding='utf-8', newline='\n'), separators=(',', ':'))
        print(f'{fam} from {os.path.basename(path)}: {sizes} -> {os.path.getsize(p) // 1024} KiB')

if __name__ == '__main__':
    main()
