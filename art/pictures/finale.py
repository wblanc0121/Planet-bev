# The planet above the shop at night, with the lower edge of its ring: python finale.py BEFORE [OUT]
# The roof used to cut the ring off with a straight line. Now the ring ends above the roof with the edge it has in the picture of
# the opening. That edge is lifted, and both parts are joined where they look most alike, so no drop is bent or cut.
# BEFORE is a folder with finale-wide and finale-tall as they were, best as .png from before they were made small for the page.
import glob
import os
import sys
import numpy as np
from PIL import Image
import planet
from planet import NIGHT
from retouch import ASSETS, WEIGHT, lin, nd, rise, srgb

# Pixels to one width of the shop, the left and the upper edge in such widths, the row of the roof, how many rows above it may change,
# how the planet is turned, its size and height, over how many pixels it and its sparks go dark, where the picture may change from
# side to side. Then the ring, (x, y) in pixels: its lower edge as it is, as it shall be, its upper
# edge. Last a few drops on their way down: where they lie in the wide picture, their radius, where they go, how large.
FRAMES = {
    'wide': dict(unit=800, left=-1.5, above=-.8, roof=640, rows=130, pose=(17.5, .935, -.088), sink=(34, 11), span=(440, 570, 1810, 1940),
                 low=[(540, 628), (590, 635), (650, 647), (730, 653), (840, 660), (960, 664), (1100, 664), (1200, 661), (1300, 658), (1400, 652),
                      (1500, 644), (1560, 638), (1650, 633), (1730, 630), (1790, 618), (1850, 605)],
                 goal=[(540, 622), (590, 619), (650, 621), (730, 625), (840, 620), (960, 624), (1100, 618), (1200, 622), (1300, 613), (1400, 609),
                       (1500, 617), (1560, 616), (1650, 615), (1730, 614), (1790, 609), (1850, 600)],
                 top=[(540, 606), (600, 600), (650, 585), (730, 578), (840, 580), (960, 578), (1100, 570), (1200, 565), (1300, 556), (1400, 560),
                      (1500, 555), (1600, 540), (1700, 560), (1850, 560)],
                 falling=[(747.7, 732, 6, 716, 629, .9), (662.7, 714.3, 6, 903, 633, .8), (694.5, 692.5, 5, 1017, 630, 1), (651.3, 684.7, 8, 1180, 631, .75),
                          (662.7, 714.3, 6, 1489, 630, 1), (694.5, 692.5, 5, 1607, 633, .9)]),
    'tall': dict(unit=1000, left=-.5, above=-.86, roof=860, rows=230, pose=(11., 1.02, -.11), sink=(72, 18), span=(-2, -1, 1001, 1002),
                 low=[(0, 929), (100, 922), (200, 914), (300, 904), (400, 890), (500, 874), (600, 860), (700, 850), (800, 832), (900, 808), (1000, 790)],
                 goal=[(0, 826), (100, 822), (200, 825), (300, 826), (400, 822), (500, 827), (600, 828), (690, 822), (800, 800), (900, 788), (1000, 776)],
                 top=[(0, 800), (100, 796), (200, 790), (300, 775), (400, 765), (500, 735), (600, 715), (700, 700), (800, 705), (900, 680), (1000, 660)],
                 falling=[(651.3, 684.7, 8, 118, 842, 1), (694.5, 692.5, 5, 171, 853, .9), (662.7, 714.3, 6, 372, 848, 1.5), (747.7, 732, 6, 561, 839, 1),
                          (694.5, 692.5, 5, 604, 852, 1.1), (651.3, 684.7, 8, 876, 838, 1.3)]),
}
random = np.random.default_rng(7)


def line(points, x):
    return nd.gaussian_filter1d(np.interp(x, *np.array(points, float).T), 14, mode='nearest')


def seam(cost, low, high):
    """The way from left to right, between two lines, on which the pictures differ least."""
    h, w = cost.shape
    y = np.arange(h)[:, None]
    cost = np.where((y < low) | (y > high), 1e3, cost)
    best, back = cost.copy(), np.zeros((h, w), int)
    steps = np.array([-2, -1, 0, 1, 2])
    for x in range(1, w):
        ways = np.stack([np.pad(best[:, x - 1], 2, constant_values=1e9)[2 + s:2 + s + h] + (0, .01, .03)[abs(s)] for s in steps])
        pick = ways.argmin(0)
        best[:, x] += ways.min(0)
        back[:, x] = steps[pick]
    way = np.zeros(w, int)
    way[-1] = best[:, -1].argmin()
    for x in range(w - 1, 0, -1): way[x - 1] = np.clip(way[x] + back[way[x], x], 0, h - 1)
    return way


def place(frame, x, y):
    return frame['left'] + (x + .5) / frame['unit'], frame['above'] + (y + .5) / frame['unit']


before, out = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ASSETS
layers = planet.cut_out()
for name, frame in FRAMES.items():
    picture = np.asarray(Image.open(sorted(glob.glob(os.path.join(before, f'finale-{name}.*')))[0]).convert('RGB'))
    roof, rows, unit = frame['roof'], frame['rows'], frame['unit']
    w, first, k = picture.shape[1], roof - rows, unit / 800
    x, y = np.arange(w), np.arange(rows)[:, None]
    goal, top = line(frame['goal'], x) - first, line(frame['top'], x) - first
    lift = np.maximum(line(frame['low'], x) - line(frame['goal'], x), 0)

    # 1. The same ring, lifted, and the way on which it joins the one of the picture
    X, Y = place(frame, *np.meshgrid(x, np.arange(first, roof)))
    old, new = lin(picture[first:roof] / 255.), planet.ring(layers, X, Y + lift / unit, *frame['pose'])
    a, b = srgb(np.clip(old, 0, 1)), srgb(np.clip(new, 0, 1))
    steep = np.abs(nd.sobel(a.sum(-1), 0) - nd.sobel(b.sum(-1), 0))
    way = seam(nd.gaussian_filter(((a - b) ** 2).sum(-1), 1.2) + .02 * steep, top + 8, np.maximum(goal - 10, top + 11))
    # Beside the ring everything stays as it was.
    left0, left1, right0, right1 = frame['span']
    beside = rise(left0, left1, x) * (1 - rise(right0, right1, x))
    join = (rise(-3, 3, y - way) * beside)[..., None]
    light = np.minimum(old * (1 - join) + new * join, 1)

    # 2. Below the ring the planet sinks into the night behind the roof. Its sparks last, and weak light is red, as in more whiskey.
    left = rows - y - .5   # to the roof
    calm = nd.percentile_filter(light @ WEIGHT, 30, size=(1, round(17 * k)))
    calm = np.minimum(1, calm / np.maximum(light @ WEIGHT, 1e-6))
    body, sparks = frame['sink']
    dim = calm * (.05 + .95 * rise(1, body, left)) + (1 - calm) * (.10 + .90 * rise(0, sparks, left))
    below = (rise(goal - 3 * k, goal + 5 * k, y) * beside)[..., None]
    light = light * (1 - below) + (NIGHT + np.maximum(light - NIGHT, 0) * dim[..., None] ** np.array([1., 1.5, 2.3])) * below

    # 3. A few drops of the same splash fall towards the roof.
    for from_x, from_y, r, to_x, to_y, size in frame['falling']:
        n = round((r + 3) * size)
        gy, gx = np.mgrid[-n:n + 1, -n:n + 1]
        gx, gy = (gx + round(to_x) - to_x) / size, (gy + round(to_y) - to_y) / size
        drop = planet.ring(layers, *place(FRAMES['wide'], from_x - .5 + gx, from_y - .5 + gy), *FRAMES['wide']['pose'])
        drop = np.maximum(drop - np.percentile(drop, 12, axis=(0, 1)), 0) * np.array([1.25, .82, .45])
        box = np.s_[round(to_y) - first - n:round(to_y) - first + n + 1, round(to_x) - n:round(to_x) + n + 1]
        some = (1 - rise(r + .2, r + 2.2, np.hypot(gx, gy)))[:light[box].shape[0], :, None]
        light[box] = light[box] * (1 - .35 * some) + drop[:some.shape[0]] * some

    result = picture.copy()
    result[first:roof] = (srgb(np.clip(light, 0, 1)) * 255 + .5).astype('uint8')

    # 4. The edge of the roof is wet metal and catches some of the light above it, here more, there less.
    wall = nd.gaussian_filter1d(lin(picture[roof + 5:roof + 6] / 255.), 2 * k, axis=1)
    above = nd.gaussian_filter1d(light[-round(60 * k):].mean(0), 26 * k, axis=0)
    wave = sum(share * nd.gaussian_filter1d(random.normal(size=w), wide * k) * np.sqrt(wide * k) for share, wide in ((1.9, 45), (.67, 5)))
    t = np.arange(5)[:, None, None] + .5
    rim = np.exp(-((t - .7 * k) / (.75 * k)) ** 2) * .85 + np.exp(-t / (2.6 * k)) * .10
    edge = wall + above * np.clip(.5 + .32 * wave, .12, 1.2)[:, None] * rim
    edge = lin(picture[roof:roof + 5] / 255.) * (1 - beside[:, None]) + edge * beside[:, None]
    result[roof:roof + 5] = (srgb(np.clip(edge, 0, 1)) * 255 + .5).astype('uint8')
    path = os.path.join(out, f'finale-{name}.webp')
    Image.fromarray(result).save(path, quality=78, method=6)
    print(os.path.basename(path), os.path.getsize(path), 'bytes, lifted by up to', round(lift.max()), 'pixels')
