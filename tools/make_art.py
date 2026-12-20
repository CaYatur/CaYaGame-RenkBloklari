#!/usr/bin/env python3
"""Renk Blokları görselleri: simge, kapak, varsayılan avatar ve ekran görüntüleri.
Kullanım: node tools/export_boards.js > /tmp/boards.json && python3 tools/make_art.py /tmp/boards.json
Yalnız Pillow gerekir. Yazı tipi olarak sistemdeki Inter ya da DejaVu kullanılır."""
import json, math, os, random, sys
from PIL import Image, ImageDraw, ImageFilter, ImageFont

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
OUT = os.path.join(ROOT, 'assets')
PAL = {
    1: ('#fca5a5', '#ef4444', '#991b1b'), 2: ('#fef08a', '#facc15', '#a16207'), 4: ('#93c5fd', '#3b82f6', '#1e3a8a'),
    3: ('#fdba74', '#f97316', '#9a3412'), 6: ('#86efac', '#22c55e', '#14532d'), 5: ('#d8b4fe', '#a855f7', '#581c87'),
    7: ('#ffffff', '#eef2f7', '#94a3b8'),
}
THEMES = {
    'atelier': ('#1d1033', '#0a0d14', ['#f97316', '#ef4444', '#a855f7']),
    'glacier': ('#0b2236', '#070c14', ['#38bdf8', '#a5f3fc', '#6366f1']),
    'cavern': ('#0b2321', '#060d0d', ['#2dd4bf', '#22c55e', '#0ea5e9']),
    'tower': ('#1b0d33', '#09070f', ['#a855f7', '#ec4899', '#3b82f6']),
    'endless': ('#200b26', '#0a0812', ['#d946ef', '#6366f1', '#ef4444']),
    'menu': ('#1a0f2e', '#0a0d14', ['#9333ea', '#ef4444', '#3b82f6']),
}
RAINBOW = ['#ef4444', '#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7']


def font(size, bold=True):
    for p in ['/usr/share/fonts/opentype/inter/Inter-Bold.otf' if bold else '/usr/share/fonts/opentype/inter/Inter-Regular.otf',
              '/usr/share/fonts/opentype/inter/InterDisplay-Bold.otf',
              '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf' if bold else '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf']:
        if os.path.exists(p):
            return ImageFont.truetype(p, size)
    return ImageFont.load_default()


def hx(c, a=255):
    c = c.lstrip('#')
    return (int(c[0:2], 16), int(c[2:4], 16), int(c[4:6], 16), a)


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(4))


def vgrad(w, h, stops):
    """Dikey renk geçişi: stops = [(konum, renk), ...]"""
    img = Image.new('RGBA', (w, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        for i in range(len(stops) - 1):
            if stops[i][0] <= t <= stops[i + 1][0]:
                k = (t - stops[i][0]) / max(1e-6, stops[i + 1][0] - stops[i][0])
                col = lerp(hx(stops[i][1]), hx(stops[i + 1][1]), k)
                break
        for x in range(w):
            px[x, y] = col
    return img


def rmask(w, h, r):
    m = Image.new('L', (w, h), 0)
    ImageDraw.Draw(m).rounded_rectangle([0, 0, w - 1, h - 1], r, fill=255)
    return m


def background(w, h, theme, seed=1):
    top, bottom, blobs = THEMES.get(theme, THEMES['menu'])
    img = vgrad(w, h, [(0, top), (1, bottom)])
    rnd = random.Random(seed)
    glow = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    g = ImageDraw.Draw(glow)
    for i in range(5):
        cx, cy, r = rnd.random() * w, rnd.random() * h, (0.25 + rnd.random() * 0.25) * max(w, h)
        g.ellipse([cx - r, cy - r, cx + r, cy + r], fill=hx(blobs[i % 3], 60))
    glow = glow.filter(ImageFilter.GaussianBlur(max(w, h) * 0.12))
    return Image.alpha_composite(img, glow)


def on(img, fn):
    """Yarı saydam çizimleri katman üzerinden harmanlayarak uygular."""
    lay = Image.new('RGBA', img.size, (0, 0, 0, 0))
    fn(ImageDraw.Draw(lay), lay)
    img.alpha_composite(lay)


def tile_of(s):
    pad = int(s * 0.25)
    n = int(s) + pad * 2
    return Image.new('RGBA', (n, n), (0, 0, 0, 0)), pad


def put(base, tile, x, y, pad):
    base.alpha_composite(tile, (int(x) - pad, int(y) - pad))


def shadow_shape(tile, shape_fn, blur, alpha=120):
    sh = Image.new('RGBA', tile.size, (0, 0, 0, 0))
    shape_fn(ImageDraw.Draw(sh), (0, 0, 0, alpha))
    tile.alpha_composite(sh.filter(ImageFilter.GaussianBlur(blur)))


def block(base, x, y, s, c, special=None, ice=0):
    t, pad = tile_of(s)
    m = s * 0.06
    px, py, ss, r = int(pad + m), int(pad + m), int(s - 2 * m), int(s * 0.22)
    shadow_shape(t, lambda d, f: d.rounded_rectangle([px, py + ss * 0.05, px + ss, py + ss * 1.05], r, fill=f), s * 0.08)
    hi, mid, lo = PAL[c]
    if c == 7:
        hi, mid, lo = '#ffffff', '#e5e9f0', '#8a99b0'
    g = vgrad(ss, ss, [(0, hi), (0.45, mid), (1, lo)])
    body = Image.new('RGBA', t.size, (0, 0, 0, 0))
    body.paste(g, (px, py), rmask(ss, ss, r))
    t.alpha_composite(body)
    if c == 7:
        sheen = Image.new('RGBA', t.size, (0, 0, 0, 0))
        sd = ImageDraw.Draw(sheen)
        cols = ['#fca5a5', '#fde68a', '#93c5fd', '#d8b4fe']
        for i, col in enumerate(cols):
            sd.polygon([(px + i * ss / 4, py + ss), (px + (i + 1) * ss / 4, py + ss), (px + ss, py + ss - (i + 1) * ss / 4 * 2), (px + ss, py + ss - i * ss / 4 * 2)], fill=hx(col, 120))
        sheen = sheen.filter(ImageFilter.GaussianBlur(ss * 0.12))
        mk = Image.new('L', t.size, 0); mk.paste(rmask(ss, ss, r), (px, py))
        clip = Image.new('RGBA', t.size, (0, 0, 0, 0)); clip.paste(sheen, (0, 0), mk)
        t.alpha_composite(clip)
    hw, hh = int(ss * 0.8), int(ss * 0.42)
    hl = Image.new('RGBA', (hw, hh), (255, 255, 255, 0))
    am = Image.new('L', (hw, hh), 0)
    ad = am.load()
    for yy in range(hh):
        v = int(150 * (1 - yy / hh))
        for xx in range(hw):
            ad[xx, yy] = v
    am = Image.composite(am, Image.new('L', (hw, hh), 0), rmask(hw, hh, int(r * 0.8)))
    hl.putalpha(am)
    t.alpha_composite(hl, (int(px + ss * 0.1), int(py + ss * 0.06)))
    on(t, lambda d, l: d.rounded_rectangle([px, py, px + ss, py + ss], r, outline=(255, 255, 255, 60), width=max(1, int(s * 0.025))))
    cx, cy = px + ss / 2, py + ss / 2
    if special in ('h', 'v'):
        def fx(d, l):
            if special == 'h':
                d.rectangle([px + ss * 0.2, cy - ss * 0.06, px + ss * 0.8, cy + ss * 0.06], fill=(255, 255, 255, 170))
            else:
                d.rectangle([cx - ss * 0.06, py + ss * 0.2, cx + ss * 0.06, py + ss * 0.8], fill=(255, 255, 255, 170))
        on(t, fx)
        def ar(d, l):
            for k in (-1, 1):
                if special == 'h':
                    pts = [(cx + k * ss * 0.42, cy), (cx + k * ss * 0.22, cy - ss * 0.16), (cx + k * ss * 0.22, cy + ss * 0.16)]
                else:
                    pts = [(cx, cy + k * ss * 0.42), (cx - ss * 0.16, cy + k * ss * 0.22), (cx + ss * 0.16, cy + k * ss * 0.22)]
                d.polygon(pts, fill=(255, 255, 255, 240))
        on(t, ar)
    elif special == 'b':
        on(t, lambda d, l: d.ellipse([cx - ss * 0.26, cy - ss * 0.26, cx + ss * 0.26, cy + ss * 0.26], fill=(15, 23, 42, 150)))
        def bomb(d, l):
            d.ellipse([cx - ss * 0.32, cy - ss * 0.32, cx + ss * 0.32, cy + ss * 0.32], outline=(255, 255, 255, 235), width=max(2, int(ss * 0.06)))
            for i in range(4):
                a = i * math.pi / 2 + 0.5
                ex, ey = cx + math.cos(a) * ss * 0.16, cy + math.sin(a) * ss * 0.16
                d.ellipse([ex - ss * 0.045, ey - ss * 0.045, ex + ss * 0.045, ey + ss * 0.045], fill=hx('#fff7ad'))
        on(t, bomb)
    if ice:
        on(t, lambda d, l: d.rounded_rectangle([px - ss * 0.03, py - ss * 0.03, px + ss * 1.03, py + ss * 1.03], r, fill=(200, 240, 255, 150 if ice > 1 else 105)))
        def frost(d, l):
            d.rounded_rectangle([px - ss * 0.03, py - ss * 0.03, px + ss * 1.03, py + ss * 1.03], r, outline=(255, 255, 255, 225), width=max(1, int(ss * 0.035)))
            d.line([(px + ss * 0.18, py + ss * 0.3), (px + ss * 0.38, py + ss * 0.14)], fill=(255, 255, 255, 210), width=max(1, int(ss * 0.03)))
            d.line([(px + ss * 0.2, py + ss * 0.5), (px + ss * 0.55, py + ss * 0.18)], fill=(255, 255, 255, 210), width=max(1, int(ss * 0.03)))
            if ice > 1:
                fx2, fy, rad = px + ss * 0.68, py + ss * 0.68, ss * 0.17
                for i in range(3):
                    a = i * math.pi / 3
                    d.line([(fx2 - math.cos(a) * rad, fy - math.sin(a) * rad), (fx2 + math.cos(a) * rad, fy + math.sin(a) * rad)], fill=(255, 255, 255, 235), width=max(1, int(ss * 0.035)))
        on(t, frost)
    put(base, t, x, y, pad)


def stone(base, x, y, s, hp):
    t, pad = tile_of(s)
    m = s * 0.06
    px, py, ss = pad + m, pad + m, s - 2 * m
    pts = [(0.08, 0.2), (0.3, 0.04), (0.7, 0.06), (0.94, 0.24), (0.96, 0.72), (0.74, 0.96), (0.24, 0.94), (0.04, 0.7)]
    poly = [(px + a * ss, py + b * ss) for a, b in pts]
    shadow_shape(t, lambda d, f: d.polygon([(a, b + ss * 0.05) for a, b in poly], fill=f), s * 0.08)
    top, bot = ('#8b8f99', '#3f434c') if hp > 1 else ('#a8a29e', '#57534e')
    g = vgrad(int(ss) + 1, int(ss) + 1, [(0, top), (1, bot)])
    mask = Image.new('L', t.size, 0)
    ImageDraw.Draw(mask).polygon(poly, fill=255)
    layer = Image.new('RGBA', t.size, (0, 0, 0, 0)); layer.paste(g, (int(px), int(py)))
    body = Image.new('RGBA', t.size, (0, 0, 0, 0)); body.paste(layer, (0, 0), mask)
    t.alpha_composite(body)
    def det(d, l):
        d.polygon(poly, outline=(255, 255, 255, 50))
        d.ellipse([px + ss * 0.18, py + ss * 0.2, px + ss * 0.54, py + ss * 0.36], fill=(255, 255, 255, 30))
        if hp > 1:
            for a, b in [(0.25, 0.3), (0.75, 0.3), (0.25, 0.72), (0.75, 0.72)]:
                d.ellipse([px + a * ss - ss * 0.05, py + b * ss - ss * 0.05, px + a * ss + ss * 0.05, py + b * ss + ss * 0.05], fill=(15, 23, 42, 160))
            d.rounded_rectangle([px + ss * 0.16, py + ss * 0.18, px + ss * 0.84, py + ss * 0.84], int(ss * 0.1), outline=(15, 23, 42, 120), width=max(1, int(ss * 0.05)))
        else:
            d.line([(px + ss * 0.5, py + ss * 0.08), (px + ss * 0.45, py + ss * 0.4), (px + ss * 0.62, py + ss * 0.55), (px + ss * 0.55, py + ss * 0.9)], fill=(15, 23, 42, 150), width=max(1, int(ss * 0.035)))
    on(t, det)
    put(base, t, x, y, pad)


def gem(base, x, y, s):
    t, pad = tile_of(s)
    m = s * 0.06
    cx, cy, ss = pad + s / 2, pad + s / 2, s - 2 * m
    poly = [(cx + math.cos(math.pi / 6 + i * math.pi / 3) * ss * 0.44, cy + math.sin(math.pi / 6 + i * math.pi / 3) * ss * 0.44) for i in range(6)]
    shadow_shape(t, lambda d, f: d.polygon(poly, fill=hx('#2dd4bf', 170)), s * 0.15)
    g = vgrad(int(ss) + 2, int(ss) + 2, [(0, '#99f6e4'), (0.5, '#14b8a6'), (1, '#0f766e')])
    mask = Image.new('L', t.size, 0); ImageDraw.Draw(mask).polygon(poly, fill=255)
    layer = Image.new('RGBA', t.size, (0, 0, 0, 0)); layer.paste(g, (int(cx - ss / 2), int(cy - ss / 2)))
    body = Image.new('RGBA', t.size, (0, 0, 0, 0)); body.paste(layer, (0, 0), mask)
    t.alpha_composite(body)
    def det(d, l):
        d.polygon([(cx, cy - ss * 0.44), (cx + ss * 0.38, cy - ss * 0.22), (cx, cy), (cx - ss * 0.38, cy - ss * 0.22)], fill=(255, 255, 255, 110))
        for a, b in [(0, 0.44), (-0.38, 0.22), (0.38, 0.22)]:
            d.line([(cx, cy), (cx + a * ss, cy + b * ss)], fill=(255, 255, 255, 120), width=max(1, int(ss * 0.025)))
    on(t, det)
    put(base, t, x, y, pad)


def prism(base, x, y, s, rot=0.3):
    t, pad = tile_of(s)
    cx, cy, ss = pad + s / 2, pad + s / 2, s * 0.88
    poly = [(cx, cy - ss * 0.48), (cx + ss * 0.44, cy), (cx, cy + ss * 0.48), (cx - ss * 0.44, cy)]
    shadow_shape(t, lambda d, f: d.polygon(poly, fill=(255, 255, 255, 170)), s * 0.18)
    layer = Image.new('RGBA', t.size, (0, 0, 0, 0))
    ld = ImageDraw.Draw(layer)
    n = 36
    for i in range(n):
        a0, a1 = rot + i * 2 * math.pi / n, rot + (i + 1) * 2 * math.pi / n
        ld.polygon([(cx, cy), (cx + math.cos(a0) * s, cy + math.sin(a0) * s), (cx + math.cos(a1) * s, cy + math.sin(a1) * s)], fill=hx(RAINBOW[int(i / n * 6) % 6]))
    layer = layer.filter(ImageFilter.GaussianBlur(s * 0.04))
    mask = Image.new('L', t.size, 0); ImageDraw.Draw(mask).polygon(poly, fill=255)
    body = Image.new('RGBA', t.size, (0, 0, 0, 0)); body.paste(layer, (0, 0), mask)
    t.alpha_composite(body)
    def det(d, l):
        d.polygon([(cx, cy - ss * 0.48), (cx + ss * 0.2, cy - ss * 0.04), (cx - ss * 0.2, cy - ss * 0.04)], fill=(255, 255, 255, 150))
        d.polygon(poly, outline=(255, 255, 255, 220))
    on(t, det)
    put(base, t, x, y, pad)


def piece(base, cell, x, y, s):
    if not cell:
        return
    k = cell.get('k')
    if k == 'x':
        stone(base, x, y, s, cell.get('hp', 1))
    elif k == 'g':
        gem(base, x, y, s)
    elif k == 'p':
        prism(base, x, y, s)
    else:
        block(base, x, y, s, cell.get('c') or 7, cell.get('s'), cell.get('ice', 0))


def board(base, b, ox, oy, cs):
    w, h = b['w'], b['h']
    panel = Image.new('RGBA', base.size, (0, 0, 0, 0))
    pd = ImageDraw.Draw(panel)
    for i in range(w * h):
        if b['holes'][i]:
            continue
        x, y = ox + (i % w) * cs, oy + (i // w) * cs
        pd.rounded_rectangle([x - 3, y - 3, x + cs + 3, y + cs + 3], int(cs * 0.28), fill=(10, 13, 20, 150))
    base.alpha_composite(panel)
    def cells(d, l):
        for i in range(w * h):
            if b['holes'][i]:
                continue
            x, y = ox + (i % w) * cs, oy + (i // w) * cs
            d.rounded_rectangle([x + 2, y + 2, x + cs - 2, y + cs - 2], int(cs * 0.2), fill=(255, 255, 255, 12 if (i % w + i // w) % 2 else 19))
    on(base, cells)
    for i, c in enumerate(b['cells']):
        if c:
            piece(base, c, ox + (i % w) * cs, oy + (i // w) * cs, cs)


def glass(base, box, r, alpha=184):
    x0, y0, x1, y1 = [int(v) for v in box]
    crop = base.crop((x0, y0, x1, y1)).filter(ImageFilter.GaussianBlur(10))
    tint = Image.new('RGBA', crop.size, (14, 19, 28, alpha))
    crop = Image.alpha_composite(crop, tint)
    base.paste(crop, (x0, y0), rmask(x1 - x0, y1 - y0, r))
    on(base, lambda d, l: d.rounded_rectangle([x0, y0, x1, y1], r, outline=(255, 255, 255, 26), width=2))


def screenshot(b, lang, path, W=720, H=1280):
    S = 2
    img = background(W * S, H * S, b['theme'], seed=len(b['cells']))
    tr = lang == 'tr'
    title = b['title'] if tr else b['titleEn']
    sub = b['sub'] if tr else b['subEn']
    pad = 24 * S
    # üst çubuk
    glass(img, (pad, 34 * S, pad + 88 * S, 34 * S + 88 * S), 44 * S)
    d = ImageDraw.Draw(img)
    d.rounded_rectangle([pad + 30 * S, 34 * S + 26 * S, pad + 38 * S, 34 * S + 62 * S], 3 * S, fill=(232, 236, 243, 255))
    d.rounded_rectangle([pad + 50 * S, 34 * S + 26 * S, pad + 58 * S, 34 * S + 62 * S], 3 * S, fill=(232, 236, 243, 255))
    d.text((pad + 108 * S, 40 * S), title, font=font(36 * S), fill=(232, 236, 243, 255))
    if sub:
        d.text((pad + 108 * S, 84 * S), sub, font=font(24 * S, False), fill=(154, 166, 184, 255))
    mx = W * S - pad - 140 * S
    glass(img, (mx, 30 * S, W * S - pad, 130 * S), 30 * S)
    d = ImageDraw.Draw(img)
    mv = '∞' if b['moves'] is None else str(b['moves'])
    f = font(52 * S)
    tw = d.textlength(mv, font=f)
    d.text((mx + (140 * S - tw) / 2, 36 * S), mv, font=f, fill=(232, 236, 243, 255))
    lab = 'HAMLE' if tr else 'MOVES'
    f2 = font(18 * S)
    d.text((mx + (140 * S - d.textlength(lab, font=f2)) / 2, 100 * S), lab, font=f2, fill=(154, 166, 184, 255))
    # puan ve hedefler
    y2 = 152 * S
    glass(img, (pad, y2, pad + 240 * S, y2 + 92 * S), 28 * S)
    d = ImageDraw.Draw(img)
    d.text((pad + 20 * S, y2 + 14 * S), 'PUAN' if tr else 'SCORE', font=font(18 * S), fill=(154, 166, 184, 255))
    sc = '{:,}'.format(b['score']).replace(',', '.' if tr else ',')
    f3 = font(34 * S)
    d.text((pad + 220 * S - d.textlength(sc, font=f3), y2 + 6 * S), sc, font=f3, fill=(232, 236, 243, 255))
    by = y2 + 62 * S
    stars = b.get('stars')
    if not stars:
        by = -1000 * S
    on(img, lambda dd, l: dd.rounded_rectangle([pad + 20 * S, by, pad + 220 * S, by + 12 * S], 6 * S, fill=(255, 255, 255, 22)))
    stars = stars or [0, 0, 0]
    frac = 0.4 if not stars[1] else min(1, 0.66 * b['score'] / max(1, stars[1]))
    fill = Image.new('RGBA', (max(2, int(200 * S * frac)), 12 * S))
    fd = ImageDraw.Draw(fill)
    for xx in range(fill.size[0]):
        t = xx / max(1, fill.size[0] - 1)
        fd.line([(xx, 0), (xx, 12 * S)], fill=lerp(hx('#a855f7'), hx('#fde047'), t))
    img.paste(fill, (pad + 20 * S, by), rmask(fill.size[0], fill.size[1], 6 * S))
    d = ImageDraw.Draw(img)
    for k, pos in enumerate([0.33, 0.66, 0.97]):
        lit = frac >= pos - 0.01
        on(img, lambda dd, l, pos=pos, lit=lit: dd.text((pad + 20 * S + 200 * S * pos - 10 * S, by - 14 * S), '★', font=font(26 * S), fill=hx('#fde047') if lit else (255, 255, 255, 70)))
    gx = W * S - pad
    for g in reversed(b['goals']):
        if g['type'] == 'score':
            continue
        txt = str(max(0, g['need'] - g['have']))
        wchip = 70 * S + d.textlength(txt, font=font(26 * S))
        glass(img, (gx - wchip, y2 + 14 * S, gx, y2 + 78 * S), 32 * S)
        icon = 40 * S
        ix, iy = gx - wchip + 12 * S, y2 + 26 * S
        if g['type'] == 'ice':
            block(img, ix, iy, icon, 4, None, 1)
        elif g['type'] == 'stones':
            stone(img, ix, iy, icon, 1)
        elif g['type'] == 'gems':
            gem(img, ix, iy, icon)
        elif g['type'] == 'color':
            block(img, ix, iy, icon, g['color'])
        d = ImageDraw.Draw(img)
        d.text((ix + icon + 10 * S, y2 + 28 * S), txt, font=font(26 * S), fill=(232, 236, 243, 255))
        gx -= wchip + 12 * S
    # tahta
    top, bottom = 270 * S, H * S - 150 * S
    cs = min((W * S - 2 * pad) / b['w'], (bottom - top) / b['h'])
    ox = (W * S - cs * b['w']) / 2
    oy = top + ((bottom - top) - cs * b['h']) / 2
    board(img, b, ox, oy, cs)
    if b.get('sel'):
        a, c = b['sel']
        d = ImageDraw.Draw(img)
        x, y = ox + (a % b['w']) * cs, oy + (a // b['w']) * cs
        d.rounded_rectangle([x + 2, y + 2, x + cs - 2, y + cs - 2], int(cs * 0.25), outline=(255, 255, 255, 245), width=3 * S)
        ca, cb = b['cells'][a], b['cells'][c]
        if ca and cb and ca.get('c') and cb.get('c'):
            mix = ca['c'] | cb['c']
            nx, ny = ox + (c % b['w']) * cs + cs * 0.8, oy + (c // b['w']) * cs + cs * 0.2
            rr = cs * 0.17
            d.ellipse([nx - rr, ny - rr, nx + rr, ny + rr], fill=hx(PAL[mix][1]), outline=(255, 255, 255, 255), width=2 * S)
    # alt çubuk
    hb = H * S - 110 * S
    glass(img, (pad, hb, pad + 180 * S, hb + 70 * S), 35 * S)
    d = ImageDraw.Draw(img)
    d.text((pad + 62 * S, hb + 16 * S), 'İpucu' if tr else 'Hint', font=font(28 * S), fill=(232, 236, 243, 255))
    d.ellipse([pad + 22 * S, hb + 20 * S, pad + 50 * S, hb + 48 * S], fill=hx('#fde047'))
    img = img.resize((W, H), Image.LANCZOS)
    img.convert('RGB').save(path, optimize=True)


def icon(path, size=512):
    S = 2
    n = size * S
    img = background(n, n, 'menu', seed=7)
    mask = rmask(n, n, int(n * 0.22))
    s = n * 0.27
    gap = n * 0.02
    x0 = (n - (3 * s + 2 * gap)) / 2
    layout = [[1, 3, 2], [5, 'p', 6], [4, 7, 2]]
    for r in range(3):
        for c in range(3):
            v = layout[r][c]
            x, y = x0 + c * (s + gap), x0 + r * (s + gap)
            if v == 'p':
                prism(img, x, y, s, rot=0.2)
            else:
                block(img, x, y, s, v, 'b' if (r, c) == (2, 0) else None)
    out = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    out.paste(img, (0, 0), mask)
    out = out.resize((size, size), Image.LANCZOS)
    out.save(path, optimize=True)
    return out


def cover(path, lang='tr', W=1200, H=630):
    S = 2
    img = background(W * S, H * S, 'menu', seed=3)
    # sağda eğik blok kümesi
    rnd = random.Random(11)
    layer = Image.new('RGBA', (900 * S, 900 * S), (0, 0, 0, 0))
    cs = 96 * S
    grid = [
        [0, 1, 3, 2, 0, 0],
        [4, 1, 3, 2, 6, 0],
        [5, 5, 7, 6, 6, 4],
        [5, 'p', 7, 4, 1, 3],
        [0, 4, 2, 3, 1, 0],
        [0, 0, 6, 5, 0, 0],
    ]
    for r, row in enumerate(grid):
        for c, v in enumerate(row):
            if not v:
                continue
            x, y = 90 * S + c * cs, 90 * S + r * cs
            if v == 'p':
                prism(layer, x, y, cs)
            else:
                block(layer, x, y, cs, v, 'h' if (r, c) == (1, 4) else ('b' if (r, c) == (4, 1) else None), 1 if (r, c) == (2, 5) else 0)
    layer = layer.rotate(-12, resample=Image.BICUBIC, expand=False)
    img.alpha_composite(layer, (W * S - 760 * S, -150 * S))
    shade = Image.new('RGBA', img.size, (0, 0, 0, 0))
    sd = ImageDraw.Draw(shade)
    for xx in range(0, 760 * S, 4):
        sd.rectangle([xx, 0, xx + 4, H * S], fill=(12, 8, 24, int(210 * max(0, 1 - xx / (760 * S)) ** 0.8)))
    img.alpha_composite(shade)
    # parçacıklar
    d = ImageDraw.Draw(img)
    for i in range(70):
        x, y = rnd.uniform(640, 1200) * S, rnd.uniform(0, 630) * S
        r = rnd.uniform(3, 9) * S
        d.rounded_rectangle([x - r, y - r, x + r, y + r * 0.7], int(r * 0.3), fill=hx(rnd.choice(RAINBOW + ['#ffffff']), 200))
    # metin
    title = 'Renk Blokları' if lang == 'tr' else 'Color Blocks'
    tag = 'Renkleri karıştır, zincirleri başlat.' if lang == 'tr' else 'Mix the colors, start the chains.'
    f = font(104 * S)
    tw = int(ImageDraw.Draw(img).textlength(title, font=f))
    th = 130 * S
    grad = Image.new('RGBA', (tw + 20 * S, th))
    gd = ImageDraw.Draw(grad)
    stops = ['#f97316', '#facc15', '#22c55e', '#3b82f6', '#a855f7']
    for xx in range(grad.size[0]):
        t = xx / grad.size[0] * (len(stops) - 1)
        i = min(len(stops) - 2, int(t))
        gd.line([(xx, 0), (xx, th)], fill=lerp(hx(stops[i]), hx(stops[i + 1]), t - i))
    tm = Image.new('L', grad.size, 0)
    ImageDraw.Draw(tm).text((0, 0), title, font=f, fill=255)
    shadow = Image.new('RGBA', img.size, (0, 0, 0, 0))
    ImageDraw.Draw(shadow).text((72 * S, 228 * S), title, font=f, fill=(147, 51, 234, 170))
    img.alpha_composite(shadow.filter(ImageFilter.GaussianBlur(24 * S)))
    img.paste(grad, (68 * S, 220 * S), tm)
    d = ImageDraw.Draw(img)
    d.text((72 * S, 360 * S), tag, font=font(38 * S, False), fill=(226, 232, 240, 255))
    pills = ['40 seviye', 'Günlük bulmaca', 'Çevrimiçi yarış'] if lang == 'tr' else ['40 levels', 'Daily puzzle', 'Online race']
    px = 72 * S
    for p in pills:
        pw = d.textlength(p, font=font(26 * S)) + 40 * S
        glass(img, (px, 440 * S, px + pw, 492 * S), 26 * S)
        d = ImageDraw.Draw(img)
        d.text((px + 20 * S, 450 * S), p, font=font(26 * S), fill=(232, 236, 243, 255))
        px += pw + 14 * S
    d.text((72 * S, 560 * S), 'game.cayadev.com', font=font(24 * S), fill=(154, 166, 184, 255))
    img.resize((W, H), Image.LANCZOS).convert('RGB').save(path, optimize=True)


def avatar(path, size=256):
    S = 2
    n = size * S
    img = Image.new('RGBA', (n, n), (0, 0, 0, 0))
    bg = vgrad(n, n, [(0, '#2a1650'), (1, '#111827')])
    img.paste(bg, (0, 0), rmask(n, n, n // 2))
    s = n * 0.3
    block(img, n * 0.18, n * 0.2, s, 1)
    block(img, n * 0.52, n * 0.2, s, 2)
    block(img, n * 0.35, n * 0.5, s, 4)
    mask = Image.new('L', (n, n), 0); ImageDraw.Draw(mask).ellipse([0, 0, n, n], fill=255)
    out = Image.new('RGBA', (n, n), (0, 0, 0, 0)); out.paste(img, (0, 0), mask)
    out.resize((size, size), Image.LANCZOS).save(path, optimize=True)


def main():
    data = json.load(open(sys.argv[1])) if len(sys.argv) > 1 else None
    os.makedirs(OUT, exist_ok=True)
    ic = icon(os.path.join(OUT, 'icon.png'))
    ic.resize((64, 64), Image.LANCZOS).save(os.path.join(OUT, 'icon-64.png'))
    ic.resize((192, 192), Image.LANCZOS).save(os.path.join(OUT, 'icon-192.png'))
    cover(os.path.join(OUT, 'cover.png'), 'tr')
    cover(os.path.join(OUT, 'cover-en.png'), 'en')
    avatar(os.path.join(OUT, 'avatar.png'))
    if data:
        for k, b in enumerate(data['boards'][:3]):
            screenshot(b, 'tr', os.path.join(OUT, 'screenshot-%d.png' % (k + 1)))
        screenshot(data['boards'][3], 'en', os.path.join(OUT, 'screenshot-en.png'))
    print('ok')


if __name__ == '__main__':
    main()
