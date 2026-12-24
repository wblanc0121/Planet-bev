# Stirs two liquids in a round glass and writes dist/assets/planet-swirl.webp, which the opening shows while one planet turns
# into the next. Python 3.13 with numpy, scipy, numba and pillow, about two minutes: python stir.py
# The two numbers it prints at the end belong into `glass` in dist/bloom.glsl.js.
import pathlib
import numba as nb
import numpy as np
import scipy.fft as fft
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

ASSETS = pathlib.Path(__file__).resolve().parents[2] / 'dist/assets'
CELLS, WIDTH, THIN = 384, 2.4, .00035        # the flow: its grid, the width of its box around a glass of radius 1, how thin the liquid is
STEP, START, END = .0125, 1.65, 2.35         # seconds from one stored flow to the next, and the part of the stirring that one sees
MOMENTS, TILE, DYE, REACH = 24, 128, 512, .7  # as dist/bloom.glsl.js expects them
# Eddies that a spoon has left behind: place, size, and how fast the middle turns. They merge into one broad swirl.
EDDIES = [(.02, .1, .46, 6.8), (.52, .2, .12, 8), (-.5, .05, .13, 8), (.1, -.55, .13, 7), (-.2, .66, .12, 7), (.55, -.45, .11, -5), (-.6, -.45, .11, -5)]


def stir():
    """Navier-Stokes in a box, worked out in waves. The wall of the glass stops whatever flows into it."""
    dx = WIDTH / CELLS
    x = (np.arange(CELLS) - CELLS / 2) * dx
    X, Y = np.meshgrid(x, x)
    k = 2 * np.pi * fft.fftfreq(CELLS, dx)
    KX, KY = np.meshgrid(2 * np.pi * fft.rfftfreq(CELLS, dx), k)
    K2 = KX**2 + KY**2
    inverse = np.where(K2 > 0, 1 / np.where(K2 > 0, K2, 1), 0)
    keep = (np.abs(KX) < k.max() * 2 / 3) & (np.abs(KY) < k.max() * 2 / 3)
    waves = lambda a: fft.rfft2(a, workers=2)
    field = lambda a: fft.irfft2(a, s=(CELLS, CELLS), workers=2)
    wall = .5 * (1 + np.tanh((np.hypot(X, Y) - 1) / (1.2 * dx)))

    def closed(u, v):   # as much flows into every place as out of it
        away = (KX * u + KY * v) * inverse
        return u - KX * away, v - KY * away

    def push(u, v):
        spin, a, b = field(1j * KX * v - 1j * KY * u), field(u), field(v)
        return waves(b * spin) * keep, waves(-a * spin) * keep, a, b

    spin = sum(2 * turn * np.exp(-((X - cx)**2 + (Y - cy)**2) / size**2) for cx, cy, size, turn in EDDIES)
    rough = fft.rfft2(np.random.default_rng(23).standard_normal((256, 256)))   # a little unrest, the same on every grid
    unrest = np.zeros((CELLS, CELLS // 2 + 1), complex)
    for i in range(-60, 61):
        unrest[i, :60] = rough[i, :60]
    unrest = field(unrest * np.exp(-((np.sqrt(K2) - 16) / 5)**2))
    spin = waves((spin + 5 * unrest / unrest.std()) * .5 * (1 - np.tanh((np.hypot(X, Y) - .86) / .05)))
    u, v = 1j * KY * spin * inverse * keep, -1j * KX * spin * inverse * keep
    for _ in range(40):
        u, v = closed(waves(field(u) * (1 - .5 * wall)) * keep, waves(field(v) * (1 - .5 * wall)) * keep)

    t, flows = 0, []
    while True:
        if t >= len(flows) * STEP - 1e-9:
            flows.append(np.stack([field(u), field(v)]).astype(np.float32))
            if len(flows) * STEP > END + STEP / 2:
                return np.stack(flows)
        a, b, now_u, now_v = push(u, v)
        dt = min(.5 * dx / max(np.abs(now_u).max(), np.abs(now_v).max(), .5), len(flows) * STEP - t + 1e-12)
        fade = np.exp(-THIN * K2 * dt / 2)
        a, b, _, _ = push(*closed((u + .5 * dt * a) * fade, (v + .5 * dt * b) * fade))
        stop = 1 + dt / 1e-4 * wall
        u, v = (field(u * fade**2 + dt * a * fade) / stop, field(v * fade**2 + dt * b * fade) / stop)
        u, v = closed(waves(u) * keep, waves(v) * keep)
        t += dt


@nb.njit(fastmath=True, inline='always')
def speed(flows, at, x, y):
    n = flows.shape[2]
    fx, fy, k = (x / WIDTH + .5) * n, (y / WIDTH + .5) * n, int(at)
    i, j = int(np.floor(fx)), int(np.floor(fy))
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


def disc(n, margin=1., inside=.996):
    """The cells of a tile. Those outside of the glass stand for the nearest drop at its wall."""
    g = ((np.arange(n) + .5) / n * 2 - 1) / margin
    X, Y = np.meshgrid(g, g)
    pull = np.minimum(1, inside / np.maximum(np.hypot(X, Y), 1e-6))
    return X, Y, np.stack([X * pull, Y * pull], -1).reshape(-1, 2)


def look(picture, places):
    n = len(picture)
    return map_coordinates(picture, ((places[:, ::-1] + 1) * n / 2 - .5).T, order=3, mode='nearest').reshape(n, n)


def colour(flows, dye):
    """Lets a dye drift with the liquid until the change begins. On the way it bleeds a little, as real ones do."""
    X, Y, places = disc(DYE)
    ink = dye(X, Y)
    for n in range(round(START / STEP)):
        ink = look(ink, np.clip(carry(places, flows, (n + 1) * STEP, n * STEP, STEP / 3), -.996, .996))
        for axis in (0, 1):
            ink += .045 * (np.roll(ink, 1, axis) + np.roll(ink, -1, axis) - 2 * ink)
    # Then every shade gets the same share of the planet, so that the new colour spreads evenly with the scroll.
    r, live = np.hypot(X, Y), np.hypot(X, Y) < .99
    seen = (np.sin(np.pi * np.minimum(r, 1)) / np.maximum(r, 1e-3))[live]
    order = np.argsort(ink[live])
    even, rank = np.zeros_like(ink), np.empty(order.size)
    rank[order] = np.cumsum(seen[order]) / seen.sum()
    even[live] = rank
    return gaussian_filter(look(even, disc(DYE, inside=.985)[2]), .6)


def light(name, cx, cy, radius):
    """How bright each part of a planet is in its picture, without the ring, the hop and everything small."""
    grey = np.asarray(Image.open(ASSETS / name).convert('RGB')) / 255
    grey = gaussian_filter(np.sqrt(grey**2 @ [.25, .65, .1]), 4)
    X, Y, places = disc(TILE, .985, .995)
    r = np.hypot(*places.T)
    x, y = (places.T * np.sin(r * np.pi / 2) / np.maximum(r, 1e-3))
    seen = map_coordinates(grey, [cy - y * radius, cx + x * radius], order=1).reshape(TILE, TILE)
    free = ((np.abs(y + .13 - .36 * x - .045 * x * x) > .19) & (np.hypot(x - .63, y + .46) > .3)).reshape(TILE, TILE) & (np.hypot(X, Y) < 1)
    return gaussian_filter(seen * free, 8) / (gaussian_filter(free.astype(float), 8) + 1e-6)


flows = stir()
drops = [(-.45, .5, .3, 1), (.3, .1, .22, 1), (.1, -.55, .3, 1), (.62, .48, .2, .9), (-.62, -.25, .22, .9), (-.1, .25, .14, .8), (.55, -.45, .15, .9), (-.3, -.75, .16, .9)]
dyes = [colour(flows, lambda x, y: 2 * sum(a * np.exp(-((x - cx)**2 + (y - cy)**2) / s**2) for cx, cy, s, a in drops)),
        colour(flows, lambda x, y: np.sin(6 * y + 1.6 * np.sin(2.6 * x + .5)) + .35 * np.sin(11 * x + 3 * y))]

# Where every drop came from and where it will end, at each moment. The even part of the turn is a formula in the shader, and
# what is left grows with the way, so it is stored as a share of the way: small numbers, and none at all at rest.
X, Y, places = disc(TILE, .985, .995)
r, way, whole = np.hypot(*places.T), np.linspace(0, 1, MOMENTS), places[:, 0] + 1j * places[:, 1]
came = [carry(places, flows, START + w * (END - START), START, .004) @ [1, 1j] for w in way]
goes = [carry(places, flows, START + w * (END - START), END, .004) @ [1, 1j] for w in way]
shape, ring = (1 - r * r)**2 * (1 + 2 * r * r), np.minimum((r * 12).astype(int), 11)
angle = np.unwrap([[np.angle((m * whole.conj())[(ring == i) & (np.hypot(X, Y).ravel() < 1)].sum()) for i in range(12)] for m in came], axis=0)[-1]
middle = (np.arange(12) + .5) / 12
curve = (1 - middle**2)**2 * (1 + 2 * middle**2)
TURN = (angle * curve * middle).sum() / (curve**2 * middle).sum()
came = [(m - whole * np.exp(1j * TURN * w * shape)) / max(w, 1 / (MOMENTS - 1)) for m, w in zip(came, way)]
goes = [(m - whole * np.exp(1j * TURN * (w - 1) * shape)) / max(1 - w, 1 / (MOMENTS - 1)) for m, w in zip(goes, way)]
came[0], goes[-1] = came[1], goes[-2]

tiles = [.5 + part.reshape(TILE, TILE) / REACH / 2 for a, b in zip(came, goes) for part in (a.real, a.imag, b.real, b.imag)]
tiles += [light('hero-wide.webp', 1134.7, 465, 384.6), light('beer-world.webp', 1130.5, 464.3, 382.7), light('wine-world.webp', 1130.3, 468.2, 386.5)]
page = np.full((DYE + 13 * TILE, 8 * TILE), .5)
page[:DYE] = np.concatenate(dyes, 1)[::-1]
for i, tile in enumerate(tiles):
    top, left = DYE + i // 8 * TILE, i % 8 * TILE
    page[top:top + TILE, left:left + TILE] = tile[::-1]
Image.fromarray((np.clip(page, 0, 1) * 255 + .5).astype(np.uint8)).convert('RGB').save(ASSETS / 'planet-swirl.webp', quality=91, method=6)
print(f'reach {REACH}, turn {TURN:.4f}')
