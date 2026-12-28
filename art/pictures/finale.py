# The planet above the shop at night, with the lower edge of its ring: python finale.py BEFORE [OUT]
# The roof used to cut the ring off with a straight line. Now the ring ends above the roof with the edge it has in the picture of
# the opening. That edge is lifted, and both parts are joined where they look most alike, so no drop is bent or cut.
# BEFORE is a folder with finale-wide and finale-tall as they were, best as .png from before they were made small for the page.
# Then the planet lights the night around it: the wall, the edge of the roof, the haze, the wet ground. The photographed sign and
# windows get none of it. finale-lights.webp in BEFORE (or, without one, the one of the page) learns where this light lies, because
# it stays when the lights of the shop are off.
import glob
import os
import sys
import numpy as np
from PIL import Image
import planet
from planet import NIGHT
from retouch import ASSETS, WEIGHT, lin, nd, rise, shape, srgb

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


# The sign and the front below the eaves, in widths of the shop. No light of the planet falls on them.
SIGN = [(-.324, .087), (.355, .059), (.359, .236), (-.322, .257)]
EAVES, KERB, WATER, FOOT = .345, .716, .742, 1.06
MOST = .60     # the brightest amber that finale-lights can hold
SPAN = {'tall': .5, 'wide': .9}   # how far to the side it knows the amber


def cloud(u, v, seed):
    """Soft noise around 0 that never ends, one hill about 1 wide."""
    tile = nd.gaussian_filter(np.random.default_rng(seed).normal(size=(512, 512)), 1.3, mode='wrap')
    return nd.map_coordinates(tile / tile.std(), [np.mod(v * 4, 512), np.mod(u * 4, 512)], order=1, mode='grid-wrap')


def amber(light):
    """Weak light is copper, strong light is gold, as in the whiskey itself. finale-lights.js does the same."""
    gold = rise(.01, .25, light)[..., None]
    return light[..., None] * (np.array([1., .30, .045]) * (1 - gold) + np.array([1., .42, .075]) * gold)


def spill(frame, light):
    """The photograph ends beside the shop. The light of its sign and windows runs on over wall and ground, and gets weaker."""
    h, w = light.shape[:2]
    unit, roof = frame['unit'], frame['roof']
    x, y = place(frame, *np.meshgrid(np.arange(w), np.arange(h)))
    wide = np.zeros_like(light)
    for top, foot, strong in ((.02, EAVES - .015, .5), (EAVES + .012, KERB - .004, .10), (WATER, FOOT, .8)):
        band = np.s_[round(roof + top * unit):round(roof + foot * unit)]
        one = nd.gaussian_filter(np.minimum(light[band], .25), (.012 * unit, .13 * unit, 0), mode='nearest')
        wide[band] = np.maximum(one - NIGHT, 0) * strong * rise(0, .02, y[band] - top)[..., None] * rise(0, .02, foot - y[band])[..., None]
    return wide * (rise(.40, .54, np.abs(x)) * (1 - rise(.62, .84, np.abs(x))))[..., None]


def planet_light(frame, light):
    """What the planet throws on the night below and beside it, one brightness for every pixel."""
    h, w = light.shape[:2]
    unit, roof = frame['unit'], frame['roof']
    x, y = place(frame, *np.meshgrid(np.arange(w), np.arange(h)))
    tall = w < 1500
    # The ends of the picture are night. The ring of the tall picture runs out of it, so its light does not end there.
    ends = np.ones_like(x) if tall else np.exp(-np.abs(x / 1.02) ** 3.2) * (1 - rise(1.2, 1.44, np.abs(x)))
    sky = light[:roof] @ np.array([.8, .2, 0])
    over = nd.gaussian_filter1d(sky[-round(.13 * unit):].mean(0), .07 * unit, mode='nearest')   # the ring above every column
    over = (over / over.max() * .8 + .2)[None] * ends

    # Haze stands on the roof and hangs over its edge, in uneven swathes, least where the sign shines through it.
    swathe = np.clip(1 + .28 * cloud(x * 2.1, y * 7, 1) + .16 * cloud(x * 5, y * 15, 2), .35, 1.8)
    aside = .12 + .88 * rise(.36, .62, np.abs(x))
    haze = np.where(y < 0, np.exp(y / .055), np.exp(-y / .042) * .8 + .2 * np.exp(-y / .12)) * swathe * aside * over * (.020 if tall else .026)

    # The edge of the roof: the light stands on the wet metal, breaks at its joints, and creeps a little down its face.
    along = np.clip(.62 + .30 * cloud(x * 6, 0 * y, 3) + .16 * cloud(x * 34, 0 * y, 4), .1, 1.4)
    joint = 1 - .7 * np.exp(-((np.mod(x + .07, .31) - .155) / .0016) ** 2)
    metal = np.exp(-((y - .0015) / .0016) ** 2) * .26 + np.where((y > 0) & (y < .017), .016 * (1 - y / .026), 0)
    metal = metal * along * joint
    # The wall below it, rough plaster in long boards.
    board = 1 - .30 * np.exp(-((np.mod(y - .035, .0875) - .04375) / .0019) ** 2)
    rough = np.clip(1 + .10 * cloud(x * 60, y * 60, 5) + .14 * cloud(x * 3, y * 9, 6), .4, 1.6)
    wall = (.030 * np.exp(-np.maximum(y - .017, 0) / .05) + .009 * np.exp(-y / .20)) * rough * board
    wall = np.where((y > .017) & (y < EAVES), wall, 0) * (1 - rise(EAVES - .012, EAVES, y))
    # The eaves and the kerb catch a thread of it, also beside the photograph.
    thread = np.exp(-((y - EAVES - .008) / .0035) ** 2) * .012 + np.exp(-((y - KERB - .002) / .0045) ** 2) * .036
    # Beside the shop's front the ground throws a little of it back up at the wall.
    thread += np.where((y > EAVES + .012) & (y < KERB), .0075 * np.exp((y - KERB) / .13), 0) * rough * rise(.47, .58, np.abs(x))
    thread = thread * along + np.where((y > KERB) & (y < WATER), .010, 0) * rough

    # Wet asphalt is a rough mirror: every bright place of the ring stands in it as one long upright streak, as the lamps of the
    # windows do in the photograph. Drops and sparks alone are too small to be seen in it, and nothing burns out.
    down = np.clip((y - WATER) / (FOOT - WATER), 0, 1.5)
    ring = np.minimum(sky[-round(.15 * unit):], .7).mean(0)
    ring = np.maximum(ring, .75 * nd.gaussian_filter1d(ring, .05 * unit, mode='nearest'))   # it does not end at once
    base = nd.gaussian_filter1d(ring, .075 * unit, mode='nearest')
    rays = np.random.default_rng(3)
    uneven = lambda wide: nd.gaussian_filter1d(rays.normal(size=w), wide) * np.sqrt(wide) * 1.9   # soft noise around 0
    knots = np.clip(nd.gaussian_filter1d(ring, .004 * unit, mode='nearest') / np.maximum(base, .004), 0, 1.7) ** 2.4 * np.exp(.5 * uneven(.004 * unit))
    # The streaks tremble on the ripples, which grow towards the eye, and there they run into each other.
    far = .30 / (np.maximum(y, WATER - .01) - .46)
    u, v = x * far * 12, far * 48
    ripple = .62 * cloud(u, v, 7) + .5 * cloud(u * 2.3, v * 2.3, 8) + .28 * cloud(u * 5.1, v * 5.1, 9)
    column = (x + .0034 * ripple * (.18 + 2.6 * down) - frame['left']) * unit - .5
    on = lambda line: np.interp(column, np.arange(w), line)
    near, soon = (on(nd.gaussian_filter1d(knots, wide * unit, mode='nearest')) for wide in (.0017, .012))
    streak = near + (soon - near) * rise(.05, .95, down)
    # The dry places of the photographed ground stay dark, and its ripples break the amber too. Beside it the ground is made up.
    seen = light @ WEIGHT
    own, around = (nd.gaussian_filter(seen, (high * unit, wide * unit), mode='nearest') + .0006 for high, wide in ((.0016, .012), (.030, .016)))
    dry = .25 + .75 * rise(-1.1, .1, cloud(u * .13 + 3, v * .30, 10) + .5 * cloud(u * .45, v * .8, 11))
    made = dry * np.clip(1 + .21 * cloud(u * .9, v * 2.6, 8) + .14 * cloud(u * 2.2, v * 5.4, 9), .1, 2)
    aside = 0 if tall else rise(.36, .47, np.abs(x))
    wet = np.clip(own / around, 0, 1.5) ** 1.6 * (1 - aside) + made * aside
    ground = on(nd.gaussian_filter1d(base, .05 * unit, mode='nearest')) * (.09 + 1.2 * streak) * wet
    ground *= np.exp(-down / (.42 * np.clip(1 + .35 * on(uneven(.012 * unit)), .4, 1.8)))
    ground = MOST * (1 - np.exp(-ground / MOST)) + .0045 * over * np.clip(1 + .4 * ripple, .2, 2) * (1 - .6 * down)
    ground *= np.clip(1 + nd.gaussian_filter(rays.normal(size=x.shape), .6) * .16, .5, 1.5)   # its grain
    shore = WATER + .003 * uneven(.022 * unit)   # the water does not end on one line in front of the kerb
    ground *= rise(-.004, .024, y - shore) * (1 - rise(.84 if tall else .95, 1.10 if tall else 1.06, y))

    below = (metal + wall + thread) * over * 1.25 * (y > 0) + ground * ends
    corners = np.array([((a - frame['left']) * unit, (b - frame['above']) * unit) for a, b in SIGN])
    below *= 1 - shape((h, w), corners, .0015 * unit)
    # The ripples that break the amber break the light of the shop beside its photograph too.
    return haze * (1 - shape((h, w), corners, .012 * unit)) + below, np.where(y > WATER, np.clip(.85 + .35 * ripple, .2, 1.8), rough * board)


def place(frame, x, y):
    return frame['left'] + (x + .5) / frame['unit'], frame['above'] + (y + .5) / frame['unit']


before, out = sys.argv[1], sys.argv[2] if len(sys.argv) > 2 else ASSETS
layers, fields = planet.cut_out(), []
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

    # 5. The light of the planet on everything around it. A trace of noise keeps the soft parts from showing steps.
    light = lin(result / 255.)
    glow, grain = planet_light(frame, light)
    more = amber(glow) + (0 if name == 'tall' else spill(frame, light) * grain[..., None])
    seen = srgb(np.clip(light + more, 0, 1)) * 255
    lies = rise(.0002, .002, more.max(-1))[..., None]
    result = np.where(lies > 0, seen + .5 * np.random.default_rng(1).uniform(-1, 1, seen.shape) * lies + .5, result).clip(0, 255).astype('uint8')
    path = os.path.join(out, f'finale-{name}.webp')
    Image.fromarray(result).save(path, quality=78, method=6)
    print(os.path.basename(path), os.path.getsize(path), 'bytes, lifted by up to', round(lift.max()), 'pixels')
    # The same light for finale-lights.js, from the roof to the foot of its canvas
    left, right = [round((side * SPAN[name] - frame['left']) * unit) for side in (-1, 1)]
    known = Image.fromarray(np.clip(glow[roof:round(roof + FOOT * unit), left:right], 0, MOST).astype('f4'))
    fields.append(srgb(np.asarray(known.resize((256, 543), Image.BOX)) / MOST))

# The last of the eight fields of finale-lights was empty. Its left half is for the tall picture, its right half for the wide one.
path = (glob.glob(os.path.join(before, 'finale-lights.*')) or [os.path.join(ASSETS, 'finale-lights.webp')])[0]
shares = np.array(Image.open(path).convert('L'))
shares[543:, 1536:] = np.concatenate(fields[::-1], 1).clip(0, 1) * 255 + .5
path = os.path.join(out, 'finale-lights.webp')
Image.fromarray(shares).convert('RGB').save(path, quality=70, method=6)
print(os.path.basename(path), os.path.getsize(path), 'bytes')
