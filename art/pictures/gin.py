# The whiskey becomes a gin and tonic with a twist of lemon: python gin.py [OUT]
# Whiskey swallows blue and green and lets red through. So red shows what one would see through a clear drink.
import os
import sys
import numpy as np
from retouch import ASSETS, WEIGHT, blur, load_clean, nd, rise, save, shape, tint

photo = load_clean('spirits.webp')
size = photo.shape[:2]

# 1. Masks along the real edges, (x, y) in pixels of the picture
RIM = [(253 + 187.5 * np.cos(t), 239 - 18 * np.sin(t)) for t in np.linspace(0, np.pi, 60)]
glass = shape(size, RIM + [(67, 260), (69, 300), (70.5, 350), (71.5, 400), (72.5, 450), (73, 500), (74, 550), (75, 600), (76, 628), (80, 637), (92, 645),
                           (115, 653), (150, 660), (200, 663), (260, 664), (300, 663), (360, 660), (412, 640), (426, 620), (428, 560), (429.5, 520),
                           (431, 440), (433.5, 400), (436, 350), (438.5, 290), (440, 255)], .7)
SURFACE = [(72, 398), (78, 402), (100, 408), (140, 414), (190, 419), (240, 420.5), (290, 420), (330, 418.5), (370, 415), (400, 410), (420, 405), (433, 399)]
drink = shape(size, SURFACE + [(431, 440), (429.5, 520), (428, 575), (400, 580), (330, 586), (240, 588), (150, 584), (100, 577), (74, 566), (73, 500)], 1.2)

peel = shape(size, [(400, 551), (408, 552), (412, 553), (415, 548), (420, 543), (426, 538.5), (433, 534), (441, 531), (452, 530.5), (462, 531), (470, 533),
                    (478, 536), (487, 541), (496, 548), (508, 557), (508, 631), (498, 640), (488, 648), (478, 654), (468, 658), (455, 661), (440, 663.5),
                    (425, 664), (415, 662), (407, 661), (408, 665), (411, 667.5), (414.5, 668), (415.5, 671), (413, 675), (407, 678.5), (398, 679),
                    (390, 677.5), (380, 675), (370, 671.5), (362, 668.5), (352, 664), (340, 661), (330, 660), (322, 660), (314, 662), (309, 666),
                    (305, 672), (301, 678), (296, 679.5), (291, 676.5), (289.5, 671), (291, 665), (295, 658), (300, 652), (306, 647.5), (314, 644.5),
                    (323, 644), (332, 644.5), (341, 646.5), (348, 648.5), (347.5, 640), (347, 630), (349, 618), (353, 607), (357, 594), (361, 583),
                    (365, 573), (371, 565), (378, 558), (386, 553.5), (393, 551.5)])
peel -= shape(size, [(427, 584), (424, 586), (420, 594), (416, 604), (412, 613), (409, 625), (407, 637), (414, 636.5), (421, 632), (427, 622), (431, 612),
                     (433, 600), (433, 592), (431, 586)])
peel -= shape(size, [(447, 570), (450, 565), (457, 560), (465, 556), (474, 554), (478, 554), (482, 559), (486, 567), (488, 575), (488.5, 585), (487.5, 597),
                     (485, 607), (480, 617), (474, 625), (466, 631), (455, 635), (443, 636), (433, 634), (428, 631), (433, 625), (440, 615), (446, 604),
                     (449, 593), (449, 583)])
peel = nd.gaussian_filter(np.clip(peel, 0, 1), .55)

# 2. The room: the same leather, blue-green instead of brown
bright = photo @ WEIGHT
room = tint(bright, [(0, 4, 7, 9), (38, 12, 24, 28), (76, 27, 56, 62), (115, 55, 98, 103), (153, 104, 148, 148), (204, 182, 208, 202), (255, 240, 250, 246)])

# 3. The glass, the ice and the drink have no colour of their own. Blue shows what they throw back, and that is white light.
# The rest is the room, seen through them, so it takes the colour of the room.
WHITE = np.array([1., .985, .955])
shine = np.maximum(photo[..., 2] - .06 * photo[..., 1], 0)
rest = np.maximum(photo - shine[..., None], 0)
above = .5 * rest @ WEIGHT + .5 * rest[..., 0]
below = rest[..., 0] ** 1.15 * .85
seen = above * (1 - drink) + below * drink
crystal = tint(seen, [(0, 3, 6, 8), (38, 14, 24, 27), (76, 39, 60, 63), (128, 96, 124, 126), (178, 165, 188, 186), (217, 217, 230, 226), (255, 252, 255, 251)])
crystal += shine[..., None] * WHITE

# 4. Tonic: fine bubbles rise in strings, cling to the ice and gather below the surface
random = np.random.default_rng(12)
top = lambda at: np.interp(at, *np.array(SURFACE).T)
bubbles = []
for start in (112, 149, 228, 263, 348, 392):
    at, height, phase = start, 572., random.uniform(0, 6)
    while height > top(at) + 5:
        way = (572 - height) / 150
        bubbles.append((at + 1.6 * np.sin(height * .05 + phase) + random.normal(0, .5), height, .7 + .95 * way * random.uniform(.8, 1.2), .95))
        height -= random.uniform(3.5, 6) + 5 * way
for _ in range(230):
    at = random.uniform(80, 426)
    bubbles.append((at, random.uniform(top(at) + 5, 570), .55 + .33 * random.exponential(), .8))
for _ in range(80):   # on the ice
    bubbles.append((random.uniform(152, 384), random.uniform(424, 498), .65 + .35 * random.exponential(), .95))
for _ in range(150):   # below the surface
    at = random.choice([random.uniform(76, 160), random.uniform(330, 430), random.uniform(76, 430)])
    bubbles.append((at, top(at) + 3 + random.exponential(2.6), .7 + .5 * random.exponential(), 1.))
FINE = 6
ring, core = np.zeros((size[0] * FINE, size[1] * FINE)), np.zeros((size[0] * FINE, size[1] * FINE))
for bx, by, r, light in bubbles:
    r = min(r, 2.1)
    n = int((r + 1) * FINE)
    cy, cx = int(by * FINE), int(bx * FINE)
    gy, gx = np.mgrid[-n:n + 1, -n:n + 1] / FINE
    far = np.hypot(gx, gy) / r
    # Light from the upper right: it glints there, and comes out again at the lower left.
    side = (gx - gy) / np.maximum(np.hypot(gx, gy), 1e-6) / 1.414
    edge = np.exp(-((far - .80) / .17) ** 2) * (.30 + .70 * side ** 2) + 1.4 * np.exp(-(((gx / r - .42) ** 2 + (gy / r + .42) ** 2) / .035))
    box = np.s_[cy - n:cy + n + 1, cx - n:cx + n + 1]
    ring[box] = np.maximum(ring[box], edge * light)
    core[box] = np.maximum(core[box], (far < .95) * light)
ring, core = [a.reshape(size[0], FINE, size[1], FINE).mean((1, 3)) for a in (ring, core)]
lit = blur(crystal, 5) * .9 + np.array([.075, .10, .10])
crystal = crystal * (1 - .30 * core)[..., None] + (ring * 2.7)[..., None] * lit

# 5. The peel. Its cut edge and its inside are nearly white.
CREAM = np.array([1., .96, .86])
gloss = np.maximum(photo[..., 2] - .02 * photo[..., 1], 0) / CREAM[2]
zest = np.maximum(photo - gloss[..., None] * CREAM, 0)[..., 0]
lemon = zest[..., None] ** np.array([1., 1.14, 1.35]) * np.array([1.0, .70, .030])
pith = shape(size, [(413, 553), (420, 544), (426, 539.5), (433, 535), (441, 532), (452, 531.5), (462, 532), (470, 535), (477, 540), (483, 547), (488, 556),
                    (491, 565), (493, 578), (492.5, 592), (490, 605), (486, 617), (480, 628), (472, 638), (462, 647), (450, 654), (438, 658.5), (425, 660),
                    (414, 658.5), (406.5, 655), (406, 638), (414, 637), (421, 633), (428, 631), (433, 634), (443, 636), (455, 635), (466, 631), (474, 625),
                    (480, 617), (485, 607), (487.5, 597), (488.5, 585), (488, 575), (486, 567), (482, 559), (476, 550), (468, 543), (456, 540), (444, 540),
                    (434, 543), (424, 548), (418, 553)], .8)[..., None]
lemon = lemon * (1 - pith) + (lemon * .35 + zest[..., None] ** 1.05 * np.array([.62, .56, .33])) * pith + gloss[..., None] * CREAM
# The cut glass beside it shows its yellow.
near = nd.gaussian_filter(peel, 26) * (1 - peel) * glass * rise(.10, .45, seen)
crystal *= 1 - np.clip(near * 3, 0, .9)[..., None] * (1 - np.array([1., .83, .22]))

new = room * (1 - glass[..., None]) + crystal * glass[..., None]
new = new * (1 - peel[..., None]) + lemon * peel[..., None]
out = sys.argv[1] if len(sys.argv) > 1 else ASSETS
save(new, os.path.join(out, 'gin.webp'), 90)
