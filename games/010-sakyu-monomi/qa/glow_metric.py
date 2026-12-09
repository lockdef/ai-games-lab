#!/usr/bin/env python3
"""glow_metric.py - pixel metric for the AI-slop looks a grep cannot see (shader/canvas glow, neon, rainbow).
Gap 2 of de-ai-slop-look-review (written for 010, 2026-12-08). Deps: numpy, Pillow.

Per screenshot it measures
  sat_hist    10-bin saturation histogram (HSV S), share of pixels per bin
  neon_share  share of pixels that are both very saturated and bright (S>=0.70 and V>=0.75)   -> neon / candy colours
  hue_bins    number of 20-degree hue bins holding >=3% of the saturated (S>=0.35, V>=0.25) pixels -> rainbow / hue spread
  hue_spread  circular std-dev of hue over the saturated pixels, degrees
  halo        bright-halo ratio: around bright cores (luma>=0.92, >=0.05% of frame) compare the mean luma of the
              ring 2..8 px out with the ring 10..22 px out; halo = (ring_near - ring_far) / (core - ring_far).
              A hard-edged highlight or text drops straight to the background (halo ~0.0-0.2); bloom / additive glow /
              text-shadow glow falls off gradually (halo >= 0.35).
Pass/fail (defaults, tune with --neon/--hues/--halo): FAIL if neon_share > 0.03, or hue_bins > 6 while neon_share > 0.01
(rainbow), or halo > 0.35 with a core share >= 0.0005. Thresholds were set from the 009 evidence (baseline) and
from synthetic glow tests (--selftest), see the 010 build notes.
usage: glow_metric.py [--json out.json] [--md out.md] [--strict] [--selftest] img1 [img2 ...]
"""
import sys, json, math, argparse
import numpy as np
from PIL import Image, ImageFilter, ImageDraw

def hsv(a):
    r, g, b = a[..., 0], a[..., 1], a[..., 2]
    mx, mn = a.max(-1), a.min(-1); d = mx - mn
    s = np.where(mx > 0, d / np.maximum(mx, 1e-6), 0); v = mx
    h = np.zeros_like(mx); m = d > 1e-6
    rr = (mx == r) & m; gg = (mx == g) & m & ~rr; bb = m & ~rr & ~gg
    h[rr] = ((g - b)[rr] / d[rr]) % 6; h[gg] = (b - r)[gg] / d[gg] + 2; h[bb] = (r - g)[bb] / d[bb] + 4
    return h * 60, s, v

def ring(mask_img, r_in, r_out):
    big = mask_img.filter(ImageFilter.MaxFilter(2 * r_out + 1)); small = mask_img.filter(ImageFilter.MaxFilter(2 * r_in + 1)) if r_in > 0 else mask_img
    return (np.asarray(big) > 0) & ~(np.asarray(small) > 0)

def measure(path, maxw=960):
    im = Image.open(path).convert('RGB')
    if im.width > maxw: im = im.resize((maxw, round(im.height * maxw / im.width)), Image.BILINEAR)
    a = np.asarray(im).astype(np.float32) / 255
    h, s, v = hsv(a)
    luma = 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]
    N = luma.size
    sat_hist = (np.histogram(s, bins=10, range=(0, 1))[0] / N).round(4).tolist()
    neon = float(((s >= 0.70) & (v >= 0.75)).mean())
    satm = (s >= 0.35) & (v >= 0.25)
    if satm.sum() > 50:
        hb = np.histogram(h[satm], bins=18, range=(0, 360))[0] / satm.sum()
        hue_bins = int((hb >= 0.03).sum())
        ang = np.deg2rad(h[satm]); R = math.hypot(np.cos(ang).mean(), np.sin(ang).mean())
        hue_spread = float(np.rad2deg(math.sqrt(max(0.0, -2 * math.log(max(R, 1e-9))))))
    else: hue_bins, hue_spread = 0, 0.0
    core = luma >= 0.92
    # ignore 'cores' that are the game's paper UI colour (#efe6d2 renders as warm off-white, S 0.07-0.12): inside a card
    # the rings are paper too and the ratio measures JPEG grain on paper, not a glow fall-off (010 r1 false FAIL, mobile)
    paper = (s >= 0.065) & (s <= 0.17) & (h >= 30) & (h <= 70)
    core = core & ~paper
    core_share = float(core.mean())
    halo = 0.0
    if core_share >= 0.0005:
        cimg = Image.fromarray((core * 255).astype(np.uint8))
        near, far = ring(cimg, 2, 8), ring(cimg, 10, 22)
        if near.sum() > 20 and far.sum() > 20:
            lc, ln, lf = float(luma[core].mean()), float(luma[near].mean()), float(luma[far].mean())
            halo = max(0.0, (ln - lf) / max(1e-3, lc - lf))
    return {'file': path, 'sat_hist': sat_hist, 'sat_mean': round(float(s.mean()), 4), 'neon_share': round(neon, 4),
            'hue_bins': hue_bins, 'hue_spread_deg': round(hue_spread, 1), 'core_share': round(core_share, 5), 'halo': round(halo, 3)}

def judge(m, t):
    why = []
    if m['neon_share'] > t.neon: why.append(f"neon {m['neon_share']:.3f}>{t.neon}")
    if m['hue_bins'] > t.hues and m['neon_share'] > 0.01: why.append(f"rainbow hue_bins {m['hue_bins']}>{t.hues}")
    if m['halo'] > t.halo and m['core_share'] >= 0.0005: why.append(f"halo {m['halo']:.2f}>{t.halo}")
    m['pass'] = not why; m['why'] = why; return m

def selftest(tmp='/tmp/glow_selftest'):
    import os; os.makedirs(tmp, exist_ok=True); out = []
    base = Image.new('RGB', (640, 360), (60, 52, 44)); d = ImageDraw.Draw(base)
    hard = base.copy(); ImageDraw.Draw(hard).ellipse((280, 140, 360, 220), fill=(255, 250, 240)); hard.save(f'{tmp}/hard.png'); out.append(f'{tmp}/hard.png')
    glow = base.copy(); g = Image.new('RGB', glow.size, (0, 0, 0)); ImageDraw.Draw(g).ellipse((280, 140, 360, 220), fill=(255, 250, 240))
    g = g.filter(ImageFilter.GaussianBlur(18)); glow = Image.fromarray(np.clip(np.asarray(glow, np.float32) + np.asarray(g, np.float32) * 1.6, 0, 255).astype(np.uint8))
    ImageDraw.Draw(glow).ellipse((300, 160, 340, 200), fill=(255, 255, 255)); glow.save(f'{tmp}/glow.png'); out.append(f'{tmp}/glow.png')
    rb = Image.new('RGB', (640, 360)); px = rb.load()
    for x in range(640):
        import colorsys; c = colorsys.hsv_to_rgb(x / 640, 0.9, 0.95)
        for y in range(360): px[x, y] = tuple(int(255 * k) for k in c)
    rb.save(f'{tmp}/rainbow.png'); out.append(f'{tmp}/rainbow.png'); return out

if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('imgs', nargs='*'); ap.add_argument('--json'); ap.add_argument('--md'); ap.add_argument('--strict', action='store_true')
    ap.add_argument('--neon', type=float, default=0.03); ap.add_argument('--hues', type=int, default=6); ap.add_argument('--halo', type=float, default=0.35); ap.add_argument('--selftest', action='store_true')
    t = ap.parse_args(); imgs = t.imgs + (selftest() if t.selftest else [])
    res = [judge(measure(p), t) for p in imgs]
    rows = ['| file | sat_mean | neon_share | hue_bins | hue_spread° | core_share | halo | verdict |', '|---|---|---|---|---|---|---|---|']
    for m in res:
        rows.append(f"| {m['file'].split('/')[-1]} | {m['sat_mean']} | {m['neon_share']} | {m['hue_bins']} | {m['hue_spread_deg']} | {m['core_share']} | {m['halo']} | {'PASS' if m['pass'] else 'FAIL: ' + '; '.join(m['why'])} |")
    print('\n'.join(rows)); fails = sum(not m['pass'] for m in res); print(f'{len(res)} images, {fails} fail')
    if t.json: json.dump({'thresholds': {'neon': t.neon, 'hues': t.hues, 'halo': t.halo}, 'results': res}, open(t.json, 'w'), indent=1)
    if t.md: open(t.md, 'w').write('\n'.join(rows) + f'\n\n{len(res)} images, {fails} fail\n')
    sys.exit(1 if (t.strict and fails) else 0)
