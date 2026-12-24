# The red wine becomes a Sauvignon Blanc: python white_wine.py [OUT]
# Red wine hides what is behind it, so nothing in the photograph says how a clear wine would look there. That part is worked
# out with light rays (bowl.py). The window on the glass, the sparks, the glow and the splash are those of the photograph.
import os
import sys
import numpy as np
from bowl import trace, drop
from retouch import ASSETS, WEIGHT, blur, curve, disc, load_clean, nd, rise, save, shape, tint

photo = load_clean('wine.webp')
size = photo.shape[:2]
AXIS, LEVEL = 258., 280.
COUNT = 3   # rays per pixel, along each side

# 1. Masks along the real edges, (x, y) in pixels of the picture
splash = shape(size, [
    (105, 280), (105, 272.5), (120, 271), (130, 263.7), (140, 258.7), (152.5, 252.5), (162.5, 250), (170, 251), (180, 242.5), (190, 237.5), (200, 235),
    (203.7, 228.7), (210, 228.7), (218.7, 232.5), (220, 227.5), (223.7, 224.5), (230, 227.5), (240, 227.5), (250, 221), (258.7, 215), (262.5, 205),
    (268.7, 197.5), (267.5, 188), (281, 181), (290, 186), (298.7, 180), (307.5, 175), (313.7, 166), (316, 157.5), (316, 150), (312.5, 143.7), (311, 137.5),
    (316, 133.7), (321, 136), (323.7, 145), (326, 155), (328.7, 160), (336, 155), (340, 147.5), (342, 140), (345, 133.3), (345, 128.3), (340.8, 120),
    (342, 115), (338.7, 108.3), (339, 104), (340.8, 99.7), (346.7, 98.3), (354, 95), (357.5, 85.8), (362.5, 87.5), (367.5, 85), (370.8, 79), (373.3, 76.3),
    (379, 75.3), (384, 73), (390, 66.7), (394, 63), (392.5, 60), (392, 54), (395, 48.3), (400, 43.7), (399.7, 37.5), (396.7, 32.5), (394.2, 29), (404, 30),
    (406.7, 34), (410, 41), (410.5, 45.8), (412.8, 52.5), (412, 58.3), (409, 64), (404.7, 68), (406.7, 73.3), (407.8, 81.7), (405.8, 90), (401.7, 95.3),
    (395.8, 95.8), (392.5, 100.8), (386.7, 107.5), (381.7, 110.8), (380.8, 116.7), (377.5, 125), (376.7, 131.7), (383, 131), (384, 134), (380, 138.3),
    (376.7, 139.7), (373.3, 145), (367.5, 155), (361, 167.5), (356, 177.5), (351, 187.5), (342.5, 197.5), (338.7, 207.5), (330, 220), (321, 230),
    (310, 238.7), (297.5, 247.5), (287.5, 256), (281, 262.5), (283, 270), (287, 276), (411, 276.5), (411, 281)], .6)
DROPS = [(396.7, 17.7, 12.8), (344.6, 85, 13.5), (311.2, 51, 7.1), (265.6, 79.2, 7.6), (446.5, 46, 6.9), (420.9, 92.7, 6), (390, 127.7, 6.8), (269.7, 175.3, 12.8)]

# 2. The room: velvet as green as a bottle. The velvet is red, so its red says how much light falls on it.
VELVET = [(0, 3, 7, 4), (38, 10, 25, 16), (76, 23, 56, 36), (115, 48, 96, 61), (153, 90, 141, 91), (204, 168, 204, 150), (255, 235, 248, 220)]
WHITE = np.array([1., .985, .95])
shine = np.minimum(photo[..., 1], photo[..., 2])
red = np.maximum(photo[..., 0] - shine, 0)
room = tint(red * .55, VELVET)

# 3. What the wine sees: the wall behind the glass without the glass, larger than the picture, and a soft light on it
# The camera is 2055 pixels away, as high as row 363, and the wall 900 behind the glass. The table begins 330 below the wine.
DISTANCE, HORIZON, BACK, FLOOR, STEP, LEFT, LOW = 2055., 363., 900., -330., 4., -1300., -480.
hidden = shape(size, [(138, 88), (380, 88), (425, 270), (425, 320), (385, 385), (310, 435), (280, 640), (405, 670), (405, 730), (108, 730), (108, 670),
                      (236, 640), (206, 435), (130, 385), (91, 320), (91, 270)], 2)
hidden = np.maximum(hidden, nd.gaussian_filter(splash, 8) > .02)
for dx, dy, r in DROPS: hidden = np.maximum(hidden, disc(size, dx, dy, r + 8, 4))
hidden = hidden[..., None]
around = lambda a: blur(a, 14) + .05 * blur(a, 40) + .002 * blur(a, 110)   # the closest that is seen, and where there is none, the farther
fill = around(room * (1 - hidden)) / around((1 - hidden) * np.ones(3))
plain = blur((room * (1 - hidden) + fill * hidden)[:612], 3)
wx, wy = np.meshgrid(LEFT + STEP * np.arange(650), LOW + STEP * np.arange(480))
shrink = DISTANCE / (DISTANCE + BACK)
at = [HORIZON - (wy + HORIZON - LEVEL) * shrink, AXIS + wx * shrink]
wall = np.stack([nd.map_coordinates(plain[..., c], at, order=1, mode='mirror') for c in range(3)], -1)
folds = wall @ WEIGHT
wall *= (4.5 * np.clip(folds / folds.mean(), .45, 3))[..., None]
wall = wall * .6 + .4 * (wall @ WEIGHT)[..., None] * np.array([.92, 1., .72])   # seen through straw, green is less green
dull = wall.copy()
# Two soft lamps behind the glass, outside the picture: a large one at the upper left, a narrow one at the right
for left, height, across, up, soft, power in ((-430, 570, 380, 300, 190, 1.7), (760, 300, 110, 330, 100, .6)):
    wall += power * ((1 - rise(across - soft, across + soft, abs(wx - left))) * (1 - rise(up - soft, up + soft, abs(wy - height))))[..., None] * np.array([1., .99, .92])
wall += .035 * np.array([.88, 1., .60])
ground = room[640:720, 100:400].mean((0, 1)) * .5

# 4. The wine in the glass. Half the width of the glass outside and of the wine inside, (y, px)
outer = curve([(255, 149.5), (270, 152), (280, 153), (292, 153), (305, 152.3), (320, 149.3), (335, 141.7), (347, 132.3), (362, 118), (377, 99.5), (391, 77.5),
               (406, 56), (418, 38.5), (424, 31), (432, 24), (445, 16), (460, 12), (480, 10)])
inner = curve([(255, 147.5), (270, 150), (280, 151), (292, 150.9), (305, 150), (320, 146.8), (335, 139), (347, 129.2), (362, 114.5), (377, 95.4), (391, 72),
               (400, 52), (406, 32), (409, 17), (410.5, 6), (411.5, 0)])
down = np.arange(LEVEL - 20, LEVEL + 190)
outside = nd.gaussian_filter1d(np.maximum(outer(np.minimum(down, 480)), 10.), 9, mode='nearest')
inside = nd.gaussian_filter1d(np.where(down < 411.5, inner(np.minimum(down, 411.5)), 0.), 9, mode='nearest')
SWALLOW = np.array([.010, .012, .125]) / 29.   # what a pixel of this wine takes from red, green and blue; 29 pixels are a centimetre
columns, lines = np.arange(98, 418), np.arange(262, 422)
seen, share = trace(columns.astype(float), lines.astype(float), COUNT, AXIS, LEVEL, HORIZON, DISTANCE, outside, inside, wall, STEP, LEFT, LOW, BACK,
                    FLOOR, ground, SWALLOW)
wine, wet = np.zeros_like(photo), np.zeros(size)
wine[262:422, 98:418], wet[262:422, 98:418] = seen, share
# What lies behind the glass is a little out of focus.
wine = blur(wine * wet[..., None], .6) / np.maximum(blur(wet, .6), .02)[..., None]

# 5. What the photograph itself has: the window on the glass, sparks, bubbles, and the light that gathers at the lower right
GOLD = [(0, 0, 0, 0), (40, 22, 29, 15), (80, 78, 87, 50), (120, 146, 148, 94), (160, 203, 200, 142), (200, 239, 233, 184), (255, 255, 253, 231)]
sparks = tint(np.maximum(red - .012, 0) * 1.25, GOLD)
grain = 1 + np.random.default_rng(3).normal(0, .022, size)   # as fine as in the photograph
wine = wine * grain[..., None] + sparks

# 6. The splash: thin wine, so the room shows through it, and its folds are bright
sheet = tint(red ** 1.45 * 3.2 + .006, GOLD) + 1.5 * fill
new = room + shine[..., None] * WHITE
new = new * (1 - wet[..., None]) + (wine + shine[..., None] * WHITE) * wet[..., None]
new = new * (1 - splash[..., None]) + (sheet + shine[..., None] * WHITE) * splash[..., None]

# 7. Every drop is a small lens of its own.
dark = dull + .06 * (wall - dull)
for dx, dy, r in DROPS:
    left, top, n = int(dx - r) - 1, int(dy - r) - 1, int(2 * r) + 4
    ball = drop(n, 4, dx - left, dy - top, r, dx - AXIS, LEVEL - dy, dark, STEP, LEFT, LOW, BACK, FLOOR, ground, SWALLOW)
    box = np.s_[top:top + n, left:left + n]
    part = disc(size, dx, dy, r, .7)[box][..., None]
    new[box] = new[box] * (1 - part) + (ball + tint(red[box] ** 1.7 * 2.6, GOLD) + shine[box][..., None] * WHITE) * part

out = sys.argv[1] if len(sys.argv) > 1 else ASSETS
save(new, os.path.join(out, 'white-wine.webp'), 95)
