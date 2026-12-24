# Lets the next drink of the opening run along the ring, fall into the globe and mix with the one before, and writes
# dist/assets/planet-swirl.webp, which dist/bloom.glsl.js and dist/liquid.js show while one planet turns into the next.
# Python 3.13 with numpy, scipy, numba and pillow, about two minutes: python stir.py
#
# The picture is one page, 1024 wide. From the top:
#   when each drop turns new, from black (at once) to white (last), for both changes
#   what lies under the ring of each planet, and how the ring is cut out. Strips that follow the ring
#   beside them what lies under the hop, the ring without its grapes, and how the hops and grapes are cut out
#   24 moments of the stirring, in four grey tiles each: where every drop came from and where it will end
import pathlib
import numba as nb
import numpy as np
import scipy.fft as fft
from PIL import Image, ImageDraw
from scipy.ndimage import binary_closing, binary_dilation, binary_fill_holes, distance_transform_edt, gaussian_filter, label, map_coordinates

ASSETS = pathlib.Path(__file__).resolve().parents[2] / 'dist/assets'
# Places are measured from the middle of the planet, 1 is its edge, y points up. Middle and radius in the wide pictures, in pixels:
PLANETS = [('hero-wide.webp', 1134.7, 465, 384.6), ('beer-world.webp', 1130.5, 464.3, 382.7), ('wine-world.webp', 1130.3, 468.2, 386.5)]
SIZE, EDGE = 832, 1.04                       # the planets while they are taken apart: pixels, and how far from the middle they go
CELLS, WIDTH, THIN = 256, 2.4, .00035        # the flow: its grid, the width of its box around a glass of radius 1, how thin the liquid is
STEP, STEPS = .0125, 160                     # one stored flow to the next, and the steps in which the new drink spreads
MOMENTS, TILE, DYE, REACH = 24, 128, 512, 1.25   # as dist/bloom.glsl.js expects them


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


# These four are the same in dist/liquid.js and dist/bloom.glsl.js.
def ring(x): return -.13 + .36 * x + .045 * x * x                         # the middle of the ring, where it passes in front
def across(at): return 1.05 - 2.1 * (at - .1) / .32                      # how far the new drink has come on it, from right to left
def sag(at): return .3 * smooth(.08, .36, at) * (1 - smooth(.62, .95, at))   # how deep it hangs into the globe
def hang(x): return np.exp(-((x - .22) / .5)**2) * np.maximum(0, 1 - x * x)


def grid(size, edge=1.):
    line = ((np.arange(size) + .5) / size * 2 - 1) * edge
    return np.meshgrid(line, line)


def look(picture, x, y, edge=1., order=1):
    """What a square picture around the planet shows at these places."""
    size = len(picture)
    places = [((y / edge + 1) * size / 2 - .5).ravel(), ((x / edge + 1) * size / 2 - .5).ravel()]
    colours = picture[..., None] if picture.ndim == 2 else picture
    seen = np.stack([map_coordinates(colours[..., k], places, order=order, mode='nearest').reshape(x.shape) for k in range(colours.shape[-1])], -1)
    return seen[..., 0] if picture.ndim == 2 else seen


# ---------------------------------------------------------------- the pictures, taken apart

X, Y = grid(SIZE, EDGE)
ABOVE = Y - ring(X)
bright = lambda c: np.sqrt(c**2 @ [.3, .59, .11])
path = lambda text: np.array([[float(v) for v in pair.split(',')] for pair in text.split()])

HOP = path('.39,-.495 .435,-.395 .462,-.345 .515,-.312 .58,-.28 .64,-.274 .684,-.286 .672,-.234 .73,-.255 .768,-.29 .773,-.26 .804,-.338 .85,-.312 .9,-.276 .912,-.3 .85,-.358 '
           '.828,-.382 .848,-.43 .848,-.518 .822,-.496 .812,-.54 .774,-.596 .75,-.584 .686,-.636 .64,-.656 .55,-.666 .456,-.654 .408,-.612 .396,-.55')
RIGHT_HOP = path('.862,.885 .875,.905 .89,.93 .91,.95 .935,.975 .965,.985 .985,.988 1.01,.985 1.028,.975 1.032,1 1.05,.99 1.075,.965 1.082,.94 1.085,.915 1.1,.925 1.125,.94 1.15,.955 1.158,.94 '
                 '1.125,.93 1.095,.91 1.1,.89 1.098,.875 1.115,.855 1.12,.835 1.1,.808 1.08,.806 1.07,.82 1.06,.805 1.03,.805 1,.792 .985,.802 .95,.8 .925,.81 .9,.825 .88,.84 .872,.86')
LEFT_HOP = path('-1.355,.225 -1.33,.24 -1.305,.235 -1.305,.28 -1.285,.3 -1.278,.31 -1.25,.325 -1.245,.31 -1.22,.325 -1.195,.335 -1.19,.33 -1.16,.33 -1.135,.31 -1.12,.285 -1.115,.26 -1.125,.245 '
                '-1.135,.22 -1.15,.2 -1.175,.178 -1.2,.175 -1.22,.162 -1.25,.165 -1.275,.18 -1.28,.15 -1.29,.143 -1.31,.143 -1.315,.16 -1.305,.19 -1.303,.215 -1.32,.22')
STEMS = [path('.305,.088 .325,.14 .345,.175 .375,.21 .41,.25 .45,.275 .49,.287 .53,.293 .58,.298 .604,.307'), path('.378,.15 .372,.205 .385,.225'), path('.6,.275 .603,.3 .612,.322')]
LIGHT = path('-.63,-.763 -.45,-.745 -.26,-.722 -.08,-.7 .1,-.665 .27,-.622 .42,-.577'), path('.8,-.462 .87,-.425 .95,-.375 1.03,-.32')   # the thin line that the hop follows


def near_line(x, y, points):
    """How far it is from here to a line with corners."""
    best = np.full(x.shape, 9.)
    for (x0, y0), (x1, y1) in zip(points, points[1:]):
        t = np.clip(((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / ((x1 - x0)**2 + (y1 - y0)**2), 0, 1)
        best = np.minimum(best, np.hypot(x - x0 - t * (x1 - x0), y - y0 - t * (y1 - y0)))
    return best


def cut_out(box, wide, high, outline=(), balls=(), lines=()):
    """The shape of a hop or of grapes in its box (left, low, width, height): white where it is."""
    fine = 4
    x, y = np.meshgrid(box[0] + (np.arange(wide * fine) + .5) / wide / fine * box[2], box[1] + (np.arange(high * fine) + .5) / high / fine * box[3])
    shape = Image.new('L', (wide * fine, high * fine))
    if len(outline):
        ImageDraw.Draw(shape).polygon([((a - box[0]) / box[2] * wide * fine, (b - box[1]) / box[3] * high * fine) for a, b in outline], fill=1)
    shape = np.asarray(shape).astype(float)
    for a, b, r in balls:
        shape = np.maximum(shape, np.hypot(x - a, y - b) < r)
    for points, width in lines:
        shape = np.maximum(shape, near_line(x, y, points) < width)
    return gaussian_filter(shape, 2.5).reshape(high, fine, wide, fine).mean((1, 3))


@nb.njit(parallel=True, fastmath=True)
def relax(u, change, hole, times):
    high, wide, colours = u.shape
    for _ in range(times):
        for odd in (0, 1):
            for i in nb.prange(1, high - 1):
                for j in range(1 + (i + odd) % 2, wide - 1, 2):
                    if hole[i, j]:
                        for c in range(colours):
                            u[i, j, c] += 1.96 * ((u[i - 1, j, c] + u[i + 1, j, c] + u[i, j - 1, c] + u[i, j + 1, c] - change[i, j, c]) * .25 - u[i, j, c])


def fill(picture, hole, sources, shares):
    """Closes a hole with the texture of other places. Only their steps from pixel to pixel are taken over, so no seam shows."""
    picture, sources = np.log(picture + .05), [np.log(source + .05) for source in sources]
    hole[[0, -1]] = hole[:, [0, -1]] = False
    right, up, change = np.zeros_like(picture), np.zeros_like(picture), np.zeros_like(picture)
    for source, share in zip(sources, shares):
        right[:, :-1] += (.5 * (share[:, 1:] + share[:, :-1]))[..., None] * np.diff(source, axis=1)
        up[:-1] += (.5 * (share[1:] + share[:-1]))[..., None] * np.diff(source, axis=0)
    change[:, 1:] += np.diff(right, axis=1)
    change[1:] += np.diff(up, axis=0)
    u = np.where(hole[..., None], sum(source * share[..., None] for source, share in zip(sources, shares)), picture).astype(np.float64)
    relax(u, change.astype(np.float64), hole, 1200)
    return np.clip(np.exp(u) - .05, 0, 1).astype(np.float32)


def photo(planet, x, y):
    name, cx, cy, radius = PLANETS[planet]
    colours = np.asarray(Image.open(ASSETS / name).convert('RGB')).astype(np.float32) / 255
    return np.stack([map_coordinates(colours[..., k], [(cy - y * radius).ravel(), (cx + x * radius).ravel()], order=1, mode='nearest').reshape(x.shape) for k in range(3)], -1)


def without_ring(planet, hop, grapes):
    """The planet as it is behind its ring, its hop and its grapes: the liquid above and below closes over them."""
    hole = (ABOVE > -.175 - .03 * np.maximum(X, 0)) & (ABOVE < .235 + .05 * np.exp(-((X - .13) / .12)**2))
    upper = smooth(0, .06, ABOVE)

    def beyond(up, side, along):
        """The liquid above or below. Where the planet ends before that, the liquid farther along its edge."""
        c, s = np.cos(along), np.sin(along) * np.sign(X)
        room = .97 * np.sqrt(np.maximum(0, 1 - np.minimum(np.abs(X + side), 1)**2)) - np.abs(Y + up)
        return [photo(planet, X + side, Y + up), photo(planet, X * c - Y * s, X * s + Y * c)], smooth(0, .12, room)

    if planet == 1:   # the hop hangs below the ring there
        upper = upper + (1 - upper) * smooth(-.05, .3, X) * hole
    (sources, room_up), (lower, room_down) = beyond(.44 if planet == 1 else .39, .03, .55), beyond(-.35, -.03, -.55)
    sources += lower
    shares = [upper * room_up, upper * (1 - room_up), (1 - upper) * room_down, (1 - upper) * (1 - room_down)]
    if planet == 1:
        around = binary_dilation(hop, iterations=7)
        light = (near_line(X, Y, LIGHT[0]) < .03) | (near_line(X, Y, LIGHT[1]) < .045)
        hole |= around | light
        away = gaussian_filter(binary_dilation(around, iterations=4).astype(np.float32), 2) * (ABOVE < -.1)
        thin = gaussian_filter(light.astype(np.float32), 1) * (1 - away)
        shares = [share * (1 - away) * (1 - thin) for share in shares] + [away, thin]
        # What closes over the hop comes from the left, but without the line of light that runs there as well.
        line = smooth(.055, .025, near_line(X - .5, Y - .02, LIGHT[0]))[..., None]
        sources += [photo(1, X - .5, Y - .02) * (1 - line) + photo(1, X - .5, Y + .09) * line, photo(1, X, Y + .1)]
    if planet == 2:
        hole |= binary_dilation(grapes, iterations=5)
    return fill(photo(planet, X, Y), hole, sources, shares)


def without_grapes(grapes):
    """Whiskey and wine were made from one picture. The whiskey, coloured like the wine, shows the ring without its grapes."""
    hole, whiskey, wine = binary_dilation(grapes, iterations=5), photo(0, X, Y), photo(2, X, Y)
    near = (np.abs(ABOVE) < .2) & (np.abs(X) < .95) & ~binary_dilation(hole, iterations=6)
    colours = wine[near][np.argsort(bright(wine[near]))]
    ramp = np.stack([gaussian_filter(colours[:, k], len(colours) / 200, mode='nearest') for k in range(3)], -1)
    place = np.searchsorted(np.sort(bright(whiskey[near])), bright(whiskey).ravel()) / near.sum() * (len(colours) - 1)
    red = np.stack([np.interp(place, np.arange(len(colours)), ramp[:, k]) for k in range(3)], -1).reshape(whiskey.shape).astype(np.float32)
    return fill(wine, hole, [red], [np.ones_like(X)])


# The ring, traced by hand on a strip that follows it: steps of .002 from its left end, and down from .28 above its middle.
TOP = {0: path('0,90 20,85 40,80 60,64 78,57 84,60 90,80 110,84 130,82 150,76 160,64 170,54 178,53 186,60 192,74 215,78 235,84 255,80 280,84 300,87 330,84 345,80 362,72 372,58 385,56 398,62 405,74 425,81 '
               '460,82 472,72 476,60 484,60 492,72 505,70 520,63 540,46 553,40 556,26 565,23 578,26 588,32 594,46 600,57 620,67 640,63 652,63 660,69 675,77 692,73 702,73 715,77 730,85 760,91 785,89 795,79 '
               '808,75 816,87 850,91 870,85 890,65 900,64 906,77 930,83 960,83 975,73 980,45 990,39 1002,45 1008,61 1020,71 1040,73'),
       2: path('0,90 30,86 50,80 62,68 72,66 75,58 82,58 88,70 92,82 105,86 125,84 145,84 158,78 168,66 180,58 190,54 198,58 202,74 225,84 240,86 265,80 285,84 305,88 330,87 350,80 370,72 378,60 392,60 404,68 '
               '412,80 440,85 470,78 478,64 488,60 495,70 505,78 520,75 535,64 550,54 560,47 568,40 582,40 585,50 592,63 605,69 630,67 652,66 662,73 690,74 705,76 730,84 760,90 785,89 795,77 803,71 815,81 '
               '822,91 850,95 870,89 885,75 897,67 906,75 912,89 935,89 942,77 950,85 965,79 978,71 985,51 998,49 1006,63 1015,75 1030,73 1040,71')}
LOW = [path('0,201 100,204 240,207 400,210 520,212 660,216 760,218 900,218 1040,217'), path('0,187 60,193 200,199 400,205 520,208 700,213 900,216 1040,215'),
       path('0,193 100,197 240,203 400,208 520,212 660,218 760,222 900,220 1040,219')]
DROPS = [[(473, 42, 11), (712, 229, 17), (812, 237, 14), (842, 229, 17), (1011, 227, 19)], [],
         [(201, 37, 14), (479, 41, 11), (576, 36, 15), (712, 230, 17), (820, 238, 13), (847, 226, 15), (1002, 223, 14)]]


def ring_shape(planet):
    right, down = np.meshgrid(np.arange(1040) + .5, 260 - np.arange(260) - .5)
    x, above = right * .002 - 1.04, .28 - down * .002
    if planet == 1:   # white foam has nearly as much blue as red
        colours = photo(1, x, ring(x) + above)
        shape = (colours[..., 2] / np.maximum(colours[..., 0], .05) > .42) & (bright(colours) > .35) & (above > 0) & (above < .2) | (above < .02)
        shape &= ~((right > 905) & (above > .135))      # the light at the edge of the planet is not foam
        parts, _ = label(binary_closing(shape, iterations=2))
        shape = binary_fill_holes(parts == parts[120, 520])
    else:
        shape = down > np.interp(right, *TOP[planet].T)
    shape &= down < np.interp(right, *LOW[planet].T)
    for a, b, r in DROPS[planet]:
        shape |= np.hypot(right - a, down - b) < r
    return np.clip((gaussian_filter(shape.astype(np.float32), 1.) - .3) / .45, 0, 1)


# ---------------------------------------------------------------- the flow

def stir(forces, unrest, seed=23, rest=(.6, .95, 12.), cells=CELLS):
    """Navier-Stokes in a box, worked out in waves, from rest to rest. The wall of the glass stops whatever flows into it.
    forces: ('stream', x, y above the ring, width, height, right, up, how strong, when) or ('turn', x, y, size, how strong, when)
    when: it begins, is at its full strength, begins to end, has ended"""
    dx = WIDTH / cells
    x = (np.arange(cells) - cells / 2) * dx
    X, Y = np.meshgrid(x, x)
    k = 2 * np.pi * fft.fftfreq(cells, dx)
    KX, KY = np.meshgrid(2 * np.pi * fft.rfftfreq(cells, dx), k)
    K2 = KX**2 + KY**2
    inverse = np.where(K2 > 0, 1 / np.where(K2 > 0, K2, 1), 0)
    keep = (np.abs(KX) < k.max() * 2 / 3) & (np.abs(KY) < k.max() * 2 / 3)
    waves = lambda a: fft.rfft2(a, workers=2)
    field = lambda a: fft.irfft2(a, s=(cells, cells), workers=2)
    far = np.hypot(X, Y)
    wall, free = .5 * (1 + np.tanh((far - 1) / (1.2 * dx))), .5 * (1 - np.tanh((far - .88) / .05))

    def closed(u, v):   # as much flows into every place as out of it
        away = (KX * u + KY * v) * inverse
        return u - KX * away, v - KY * away

    def turning(spin):
        spin = waves(spin * free)
        return 1j * KY * spin * inverse * keep, -1j * KX * spin * inverse * keep

    rough, small = fft.rfft2(np.random.default_rng(seed).standard_normal((256, 256))), np.zeros((cells, cells // 2 + 1), complex)
    for i in range(-60, 61):   # a little unrest, the same on every grid
        small[i, :60] = rough[i, :60]
    small = field(small * np.exp(-((np.sqrt(K2) - 16) / 5)**2))
    pushes = [(*turning(5 * small / small.std() * unrest[0]), unrest[1])]
    for kind, *how, when in forces:
        if kind == 'stream':
            cx, cy, wide, high, right, up, strong = how
            here = np.exp(-((X - cx) / wide)**2 - ((Y - ring(cx) - cy) / high)**2) * strong * free
            pushes.append((*closed(waves(here * right) * keep, waves(here * up) * keep), when))
        else:
            cx, cy, size, strong = how
            pushes.append((*turning(2 * strong * np.exp(-((X - cx)**2 + (Y - cy)**2) / size**2)), when))

    def push(u, v, t):
        spin, a, b = field(1j * KX * v - 1j * KY * u), field(u), field(v)
        to_u, to_v = waves(b * spin) * keep, waves(-a * spin) * keep
        for push_u, push_v, (t0, t1, t2, t3) in pushes:
            now = smooth(t0, t1, t) * (1 - smooth(t2, t3, t))
            if now:
                to_u, to_v = to_u + now * push_u, to_v + now * push_v
        return to_u, to_v, a, b

    u = v = np.zeros((cells, cells // 2 + 1), complex)
    t, flows = 0, []
    while True:
        if t >= len(flows) * STEP - 1e-9:
            flows.append(np.stack([field(u), field(v)]).astype(np.float32))
            if len(flows) * STEP > 1 + STEP / 2:
                return np.stack(flows)
        a, b, now_u, now_v = push(u, v, t)
        dt = min(.5 * dx / max(np.abs(now_u).max(), np.abs(now_v).max(), .5), len(flows) * STEP - t + 1e-12)
        fade = np.exp(-(THIN * K2 + rest[2] * smooth(rest[0], rest[1], t)) * dt / 2)
        a, b, _, _ = push(*closed((u + .5 * dt * a) * fade, (v + .5 * dt * b) * fade), t + dt / 2)
        stop = 1 + dt / 1e-4 * wall
        u, v = field(u * fade**2 + dt * a * fade) / stop, field(v * fade**2 + dt * b * fade) / stop
        u, v = closed(waves(u) * keep, waves(v) * keep)
        t += dt


@nb.njit(fastmath=True, inline='always')
def speed(flows, at, x, y):
    n = flows.shape[2]
    fx, fy, k = min(max((x / WIDTH + .5) * n, 0.), n - 1.01), min(max((y / WIDTH + .5) * n, 0.), n - 1.01), int(at)
    i, j = int(fx), int(fy)
    a, b, w, u, v = fx - i, fy - j, at - k, 0., 0.
    for later, share in ((0, 1 - w), (1, w)):
        for up, high in ((0, 1 - b), (1, b)):
            for right, wide in ((0, 1 - a), (1, a)):
                u += share * high * wide * flows[k + later, 0, j + up, i + right]
                v += share * high * wide * flows[k + later, 1, j + up, i + right]
    return u, v


@nb.njit(parallel=True, fastmath=True)
def carry(places, flows, start, end, step):
    """Where drops that are at these places at one time are at another, earlier or later."""
    last, n = flows.shape[0] - 1 - 1e-6, max(1, int(np.ceil(abs(end - start) / step)))
    h, out = (end - start) / n, places.copy()
    for c in nb.prange(len(places)):
        x, y = places[c]
        for s in range(n):
            u, v = speed(flows, min(max((start + h * s) / STEP, 0.), last), x, y)
            u, v = speed(flows, min(max((start + h * (s + .5)) / STEP, 0.), last), x + .5 * h * u, y + .5 * h * v)
            x += h * u
            y += h * v
        out[c] = x, y
    return out


def glass(size, edge=1., inside=.997):
    """The cells of a tile. Those outside of the glass stand for the nearest drop at its wall."""
    x, y = grid(size, edge)
    pull = np.minimum(1, inside / np.maximum(np.hypot(x, y), 1e-6))
    return x, y, np.stack([x * pull, y * pull], -1).reshape(-1, 2)


at = lambda picture, places, order=1: look(picture, places[:, 0], places[:, 1], order=order)


def swell(x, y):
    """From the flat glass to the ball, whose edge shows more of the liquid in less room: the sine of a quarter turn."""
    r = np.maximum(np.hypot(x, y), 1e-9)
    k = np.sin(np.minimum(r, 1) * np.pi / 2) / r
    return x * k, y * k


# ---------------------------------------------------------------- the colours

def arrival(flows):
    """When each drop turns new, by the place that it has at the beginning. The new drink comes off the ring wherever the ring
    already carries it, goes along with the flow, spreads, and wins."""
    x, y, places = glass(DYE)
    bx, by = swell(x, y)
    new, drops, before = np.zeros((DYE, DYE)), places.copy(), np.zeros(DYE * DYE)
    turns = np.full(DYE * DYE, 1.02)
    for k in range(STEPS):
        start, end = k / STEPS, (k + 1) / STEPS
        new = np.clip(at(new, carry(places, flows, end, start, .004), 3).reshape(DYE, DYE), 0, 1)
        new = gaussian_filter(new, np.sqrt(2 * (3e-6 + 1.7e-4 * smooth(.25, .75, end))) * DYE / 2, mode='nearest')
        new += (.05 + 1.2 * smooth(.2, .7, end)) * new * (1 - new) * (new - .28)
        off = by - ring(bx) + sag(end) * hang(bx)
        feeds = np.exp(-(off / .045)**2) * smooth(-.06, .06, bx - across(end)) * (np.hypot(x, y) < .995)
        new = np.clip(np.maximum(new, feeds), 0, 1)
        drops = np.clip(carry(drops, flows, start, end, .004), -1, 1)
        now = at(new, drops)
        hit = (turns > 1.01) & (now >= .5)
        turns[hit] = (k + np.clip((.5 - before[hit]) / np.maximum(now[hit] - before[hit], 1e-4), 0, 1)) / STEPS
        before = now
    return turns.reshape(DYE, DYE)


def threads(seed, size=768):
    """Ink that has been stirred for a while beforehand: threads from thick to thin, without large patches, around 0."""
    rng = np.random.default_rng(seed)
    spoons = [('turn', rng.uniform(-.65, .65), rng.uniform(-.65, .65), rng.uniform(.14, .26), rng.choice([-1, 1]) * rng.uniform(7, 13), (0., .02, .35, .6)) for _ in range(9)]
    flows = stir(spoons, (1.2, (0., .02, .3, .5)), seed, (.9, 1., 2.), 192)
    x, y, places = glass(size)
    grains = [gaussian_filter(rng.standard_normal((size, size)), size / 8 / fine) for fine in (3.2, 9, 20)]
    ink = sum(share * grain / grain.std() for share, grain in zip((1, .5, .22), grains))
    for k in range(24):
        ink = at(ink, np.clip(carry(places, flows, (k + 1) / 24, k / 24, .004), -.997, .997)).reshape(size, size)
    live, even = np.hypot(x, y) < 1, np.zeros((size, size))
    even[live] = np.argsort(np.argsort(ink[live])) / (live.sum() - 1) - .5
    fine = even - .85 * gaussian_filter(even, size / 14) / np.maximum(gaussian_filter(live.astype(float), size / 14), .3)
    return fine * live * even[live].std() / fine[live].std()


def fingers(seed, count=15):
    """The first threads: thin, at full strength, off the ring where the new drink has just passed. When each place is reached."""
    rng, (x, y, _) = np.random.default_rng(seed), glass(DYE)
    bx, by = swell(x, y)
    turns, along = np.full(x.shape, 9.), np.linspace(0, 1, 90)**1.3
    for i in range(count):
        begin, way = .86 - 1.66 * (i + rng.uniform(.1, .9)) / count, rng.choice([-1, 1])
        long, wide = rng.uniform(.38, .78), rng.uniform(.011, .019)
        lean, bend, phase = rng.uniform(-.5, .5), rng.uniform(.015, .04), rng.uniform(0, 6)
        for s in along:
            here = begin + way * lean * long * s + bend * np.sin(7 * s + phase) * s, ring(begin) + way * (.05 + long * s)
            if np.hypot(*here) < .84:
                turns = np.minimum(turns, .1 + .32 * (1.05 - begin) / 2.1 + .005 + .12 * s + np.hypot(bx - here[0], by - here[1]) / (wide * (1.15 - s)) * .035)
    return turns


def dyes(flows):
    x, y, places = glass(DYE)
    r = np.hypot(x, y)
    live = r < .995

    def spread(turns):   # so much of the planet is new at each moment
        even = np.ones_like(turns)
        rank = np.argsort(np.argsort(turns[live], kind='stable')) / (live.sum() - 1)
        even[live] = np.interp(rank, [0, .001, .005, .035, .10, .20, .34, .50, .68, .82, .92, .98, 1], [0, .06, .1, .2, .3, .4, .5, .6, .7, .78, .85, .9, .92])
        return even

    turns = arrival(flows)
    late = turns > 1.01   # what the front has not reached comes last, the farthest at the very end
    base = spread(gaussian_filter(np.where(late, 1 + .5 * distance_transform_edt(late) * 2 / DYE, turns), 1.2))
    slow = np.where(base > .55, .55 + (base - .55) * .6, base)
    ink = {seed: at(threads(seed), places).reshape(DYE, DYE) for seed in (5, 7, 11)}
    both = []
    for thick, thin, seed in ((5, 11, 4), (11, 7, 9)):
        # The front frays into threads, and the threads into finer ones, but not at the edge of the planet, which gives the light.
        frayed = spread(slow + smooth(.22, .6, base) * (1 - smooth(.7, .96, r)) * (.33 * ink[thick] + .2 * ink[thin]))
        frayed = np.minimum(frayed, fingers(seed))
        # Nothing is new in the globe before the front on the ring has passed there.
        frayed = np.maximum(frayed, np.minimum(.1 + .32 * (1.05 - swell(x, y)[0]) / 2.1 + .015, .45))
        frayed = at(frayed, glass(DYE, 1., .985)[2]).reshape(DYE, DYE)
        # The last threads break before they are as thin as a hair: pale hairlines would look like scratches on the planet.
        both.append(gaussian_filter(frayed, .5) + smooth(.5, .66, gaussian_filter(frayed, 2)) * (gaussian_filter(frayed, 2.6) - gaussian_filter(frayed, .5)))
    return both


# ---------------------------------------------------------------- the page

early, late = (0., .03, .2, .5), (.12, .3, .55, .75)
flows = stir([('stream', .24, .02, .15, .14, -.5, -1., 17., early), ('stream', -.26, .02, .14, .14, .5, 1., 15., early),
              ('stream', .66, .02, .11, .12, 0., 1., 9., early), ('turn', 0., 0., .6, -4., late)], (.6, (0., .05, .5, .7)))

# Where every drop came from and where it will end, at each moment. It grows with the way, so it is stored as a share of the way:
# small numbers, and none at all at rest.
_, _, places = glass(TILE, 1 / .985, .998)
way = np.linspace(0, 1, MOMENTS)
came = [(carry(places, flows, w, 0., .002) - places) / max(w, 1 / (MOMENTS - 1)) for w in way]
goes = [(carry(places, flows, w, 1., .002) - places) / max(1 - w, 1 / (MOMENTS - 1)) for w in way]
came[0], goes[-1] = came[1] / 2, goes[-2] / 2

STRIPS, TILES = DYE + 6 * 160, 12 * TILE
page = np.full((STRIPS + TILES, 1024, 3), .5)


def put(top, left, part):   # y points up in all parts
    part = part if part.ndim == 3 else np.repeat(part[..., None], 3, -1)
    page[top:top + part.shape[0], left:left + part.shape[1]] = part[::-1]


for i, turns in enumerate(dyes(flows)):
    put(0, i * DYE, turns)
hop = Image.new('L', (SIZE, SIZE))
ImageDraw.Draw(hop).polygon([((a / EDGE + 1) / 2 * SIZE, (b / EDGE + 1) / 2 * SIZE) for a, b in HOP], fill=1)
hop = np.asarray(hop) > 0
grapes = (np.hypot(X - .251, Y + .002) < .112) | (np.hypot(X - .416, Y - .072) < .098) | np.any([near_line(X, Y, stem) < .0125 for stem in STEMS], 0)
bare = [without_ring(planet, hop, grapes) for planet in range(3)]
x, above = np.meshgrid(((np.arange(640) + .5) / 320 - 1) * EDGE, -.24 + (np.arange(160) + .5) / 160 * .52)
for i in range(3):
    put(DYE + 160 * i, 0, look(bare[i], x, ring(x) + above, EDGE))
    put(DYE + 160 * (i + 3), 0, map_coordinates(ring_shape(i), [(above + .24) / .002 - .5, (x + EDGE) / .002 - .5], order=1))


def box(left, low, wide, high, columns, rows):
    return np.meshgrid(left + (np.arange(columns) + .5) / columns * wide, low + (np.arange(rows) + .5) / rows * high)


# The boxes and their places on the page are also in `floating` in dist/liquid.js and in `bare` and `rings` in dist/bloom.glsl.js.
put(512, 640, look(bare[1], *box(.3, -.72, .68, .5, 204, 150), EDGE))
put(512, 844, look(without_grapes(grapes), *box(.08, -.14, .6, .5, 180, 150), EDGE))
put(662, 640, cut_out((.3, -.72, .68, .5), 204, 150, HOP))
put(662, 844, cut_out((.08, -.14, .6, .5), 180, 150, balls=[(.251, -.002, .11), (.416, .072, .096)], lines=[(STEMS[0], .011), (STEMS[1], .011), (STEMS[2], .01)]))
put(812, 640, cut_out((.85, .77, .32, .25), 128, 100, RIGHT_HOP))
put(812, 768, cut_out((-1.37, .13, .28, .22), 128, 100, LEFT_HOP))
put(912, 640, cut_out((.82, .66, .23, .22), 128, 80, balls=[(.9645, .7395, .0695)],
                      lines=[(path('.93,.795 .922,.82 .91,.838 .885,.846 .862,.842 .848,.855 .842,.862'), .006), (path('.848,.85 .85,.832'), .006)]))
put(912, 768, cut_out((-1.335, -.47, .29, .26), 128, 80, balls=[(-1.23, -.366, .0945)],
                      lines=[(path('-1.195,-.285 -1.185,-.265 -1.165,-.245 -1.135,-.236 -1.105,-.242 -1.085,-.248 -1.07,-.24 -1.063,-.227'), .006), (path('-1.085,-.25 -1.09,-.272'), .006)]))
tiles = [.5 + part.reshape(TILE, TILE) / REACH / 2 for a, b in zip(came, goes) for part in (a[:, 0], a[:, 1], b[:, 0], b[:, 1])]
for i, tile in enumerate(tiles):
    put(STRIPS + i // 8 * TILE, i % 8 * TILE, tile)
Image.fromarray((np.clip(page, 0, 1) * 255 + .5).astype(np.uint8)).save(ASSETS / 'planet-swirl.webp', quality=91, method=6)
print('page', page.shape[1::-1], 'reach', REACH)
