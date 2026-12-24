# The golden beer becomes an oatmeal stout: python stout.py [OUT]
# A stout swallows nearly all light. What is left of the glass are the reflections on it, the drops on its outside,
# and a ruby glow where the way through the drink is short: at both edges and above the stem.
import os
import sys
import numpy as np
from retouch import ASSETS, WEIGHT, blur, curve, disc, load_clean, nd, rise, save, shape

photo = load_clean('craft-beer.webp')
size = photo.shape[:2]
y, x = np.mgrid[:size[0], :size[1]] + .5

# The glass from the rim to the stem, (y, x) along both edges
left = curve([(143, 108), (160, 107), (180, 105), (200, 101), (220, 97.5), (240, 92), (260, 88), (280, 85), (300, 83.5), (320, 82.5), (340, 82.5),
              (360, 86), (380, 91), (400, 99.5), (420, 110), (440, 123), (460, 141), (480, 164.5), (490, 180), (500, 193), (510, 202), (520, 208), (540, 218)])
right = curve([(143, 399.5), (160, 400.5), (180, 402), (200, 405), (220, 409), (240, 413.5), (260, 416.5), (280, 419), (300, 421), (320, 421), (340, 420),
               (360, 417), (380, 410.5), (400, 401.5), (420, 391), (440, 378.5), (460, 362), (480, 337), (490, 322), (500, 312), (510, 305), (520, 299), (540, 292)])
rows = np.arange(143, 541)
outline = [(left(r), r) for r in rows] + [(right(r), r) for r in rows[::-1]]
glass = shape(size, outline, .7)

# 1. Take the picture apart. Beer lets no blue through, so blue is the light that the glass itself throws back: window, drops, rim.
WHITE = np.array([1., .95, .90])
shine = np.maximum(photo[..., 2] - .075 * photo[..., 1], 0) / (WHITE[2] - .075 * WHITE[1])
beer = np.maximum(photo - shine[..., None] * WHITE, 0)
glow = beer[..., 0]

# The outline of the glass is bumpy with drops. Whatever is golden there belongs to the beer.
golden = rise(.2, .5, (beer[..., 0] - beer[..., 1]) / np.maximum(beer[..., 0], 1e-4))
wider = nd.gaussian_filter(nd.grey_dilation(glass, 7), .8)
glass = np.maximum(glass, wider * golden * rise(.01, .05, glow))

# 2. The new drink. How far a place is from the edge of the glass says how much stout the light has to cross.
deep = nd.distance_transform_edt(shape(size, outline) > .5)
taper = rise(455, 500, y)
reach = 3.2 + 3.5 * rise(300, 460, y) * rise(300, 400, x) + 26 * taper
ruby = glow[..., None] ** np.array([1.1, 1.6, 2.]) * np.array([.47, .080, .018]) * np.exp(-deep / reach)[..., None] * (1 - .45 * taper)[..., None]
# The drops on the outside still catch a little light. The bubbles inside are gone, nobody sees into a stout.
wet = np.maximum(glow - blur(glow, 3.), 0)
body = np.array([.0052, .0032, .0024]) + wet[..., None] * np.array([.085, .062, .048])
# Right below the foam the last fine bubbles still rise.
under = np.exp(-np.maximum(y - 222, 0) / 6.) * rise(212, 222, y)
body += (under * (.35 + 1.3 * blur(glow, .7)))[..., None] * np.array([.055, .026, .011])
stout = body + ruby + shine[..., None] * WHITE * .92

# 3. The foam: brown like coffee with milk, and denser than that of the golden beer
head = shape(size, [(107, 146), (107.5, 137), (111, 131), (115, 126), (119, 120), (124, 112), (129, 106), (136, 100), (144, 95), (154, 89), (164, 85),
                    (175, 82.5), (185, 80), (195, 77), (203, 73), (212, 69), (222, 67), (232, 67), (240, 68.5), (247, 71), (255, 74), (262, 73.5), (270, 74),
                    (280, 73), (290, 73), (300, 75), (307, 78), (314, 81.5), (322, 84), (332, 84), (342, 85), (350, 88), (357, 93), (363, 98), (369, 101.5),
                    (377, 106), (384, 111), (390, 117), (394, 124), (397, 130), (400, 137), (400.5, 146)], .5)
# The largest bubbles show the golden beer. Foam from right beside them takes their place.
froth = photo.copy()
for bx, by, r in [(237.5, 172, 11.5), (217, 184, 10), (203.5, 184.5, 9.5), (228, 151, 7), (204, 151, 7), (265, 160, 12), (192, 174, 8)]:
    hole = disc(size, bx, by, r, 1.6)[..., None]
    rest = 1 - disc(size, bx, by, r + 1.5, 1.)[..., None]
    around = blur(froth * rest, 7) / np.maximum(blur(rest * np.ones(3), 7), 1e-4)
    side = np.roll(froth, (-24, -34), (0, 1))
    froth = froth * (1 - hole) + np.maximum(around + side - blur(side, 5), 0) * hole
coarse = blur(froth, 1.1) - blur(froth, 5)
middle = rise(176, 200, x) * (1 - rise(330, 352, x)) * rise(146, 152, y) * (1 - rise(212, 219, y))
froth -= coarse * (.45 * middle)[..., None]
# The window lies on the glass, not in the foam, so it stays white.
window = shape(size, [(149, 145), (181, 145), (178, 180), (173, 221), (142, 221), (146, 180)], 1.6)[..., None] * .17 * WHITE
# From the darkest to the lightest place of the foam: how bright it was, and how much red, green and blue it has now
tone = np.maximum(froth - window, 0) @ WEIGHT
STEPS = [0, .119, .45, .81, 1]
TAN = [[0, .152, .435, .68, .81], [0, .072, .252, .475, .61], [0, .024, .106, .262, .39]]
foam = np.stack([np.interp(tone, STEPS, levels) for levels in TAN], -1) + window

# 4. The foot and the cloth in front of it were lit through the golden beer.
foot = shape(size, [(217, 536), (293, 536), (291, 560), (292, 585), (302, 612), (330, 632), (372, 642), (388, 656), (386, 668), (340, 684), (255, 688),
                    (170, 682), (124, 666), (122, 654), (140, 642), (185, 632), (208, 610), (219, 585), (220, 560)], 1.)
below = photo - beer * (foot * golden)[..., None] * (1 - np.array([.40, .13, .10]))
puddle = np.exp(-((x - 258) / 85) ** 2 - ((y - 697) / 11) ** 2) * (1 - foot)
below *= 1 - puddle[..., None] * np.array([.58, .60, .45])

# 5. Where the foam ends, column by column: blue falls from the foam to the beer.
blue = nd.gaussian_filter(photo[..., 2], (.6, .9))
half = (blue[211:216].mean(0) + blue[228:234].mean(0)) / 2
line = 216 + (blue[216:229] > half).sum(0)
line = nd.gaussian_filter1d(nd.median_filter(line.astype(float), 5), 1.1)
liquid = rise(-1.1, 1.3, y - .5 - line[None])[..., None]
inside = np.where(y < 144, head, glass)[..., None]
new = below * (1 - inside) + (foam * (1 - liquid) + stout * liquid) * inside
out = sys.argv[1] if len(sys.argv) > 1 else ASSETS
save(new, os.path.join(out, 'stout.webp'), 90)
