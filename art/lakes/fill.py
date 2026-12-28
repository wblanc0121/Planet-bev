"""Makes the pictures of the store map: the lakes carved into the oak, empty and filled with whiskey, the three lamps that
mark the shops, and the data for the moving water.

    python fill.py [wide] [tall]          needs numpy, scipy, pillow, numba

The board with its grain and its roads comes from an older 3D render. Only its pictures are left, in render/. The lakes and the
lamps of that render are painted over here. shores.json holds the real shores (National Hydrography Dataset, public domain)
in meters on the board: 0, 0 lies in the middle, x goes east, y goes north. The board is seen as a map in kilometers.
"""
import json, sys
from pathlib import Path
import numpy as np
from numba import njit, prange
from PIL import Image, ImageDraw
from scipy import ndimage

here = Path(__file__).parent
assets = here.parent.parent / 'dist' / 'assets'

# How the board lies in each picture: from a place in the picture to kilometers, and where the camera stands.
# The same numbers are in views in lakes-water.js. Pins: foot and middle of the old globe, and its half width, in dots.
views = {
    'wide': dict(size=(2000, 1200), map=[-15.7575, 1.9348, 0, 2.7005, 13.1799, -.2828, 9.1754, -8.0343, -.5657], cam=(-6.645, -22.962, 23.759),
                 pins=[((1330, 937), (1336.7, 887.8), 33.5), ((1305, 323.3), (1310, 274.5), 27), ((1391.7, 355.5), (1397.5, 306.7), 27)]),
    'tall': dict(size=(1170, 1760), map=[-8.7202, .9165, 0, 1.5345, 16.7011, -.4245, 3.1142, -9.5717, -.5538], cam=(-1.127, -15.671, 19.917),
                 pins=[((455.8, 1395.8), (454.2, 1347.5), 38), ((542, 596.7), (540.8, 542), 29), ((635, 637.5), (636.7, 583.7), 29.5)]),
}

# The board seen from straight above, on a net of 8 meters.
mesh, west, south, cols, rows = .008, -15., -9.2, 3420, 2980


def smooth(low, high, x):
    t = np.clip((x - low) / (high - low), 0, 1)
    return t * t * (3 - 2 * t)


def carve():
    """How deep the board is carved at each place, and how far each place lies from the shore."""
    picture = Image.new('L', (cols, rows))
    pen = ImageDraw.Draw(picture)
    for lake in json.loads((here / 'shores.json').read_text()):
        for i, ring in enumerate(lake['rings']):
            pen.polygon([((x / 1000 - west) / mesh, (y / 1000 - south) / mesh) for x, y in ring], fill=0 if i else 255)
    water = np.asarray(picture) > 0
    # No router gets into a canal that is a few meters wide.
    core = ndimage.distance_transform_edt(water) * mesh > .032
    water = ndimage.distance_transform_edt(~core) * mesh < .032
    shore = np.where(water, ndimage.distance_transform_edt(water), -ndimage.distance_transform_edt(~water)) * mesh
    shore = ndimage.gaussian_filter(shore, 1.1)
    inside = np.maximum(shore, 0)
    # A low edge, a flat beach on which the whiskey stays thin and golden, then down to the deep middle.
    bowl = ndimage.gaussian_filter(1 - np.exp(-(inside / .31) ** 1.6), 11) * (1 - np.exp(-inside / .04))
    depth = .085 * (1 - np.exp(-inside / .012)) + .43 * bowl
    return depth.astype(np.float32), shore.astype(np.float32)


@njit(fastmath=True)
def look(net, x, y):
    a, b = (x - west) / mesh, (y - south) / mesh
    if a < 0 or b < 0 or a >= cols - 1 or b >= rows - 1:
        return 0.
    i, j = int(a), int(b)
    a -= i
    b -= j
    return (net[j, i] * (1 - a) + net[j, i + 1] * a) * (1 - b) + (net[j + 1, i] * (1 - a) + net[j + 1, i + 1] * a) * b


@njit(fastmath=True)
def chance(i, j, k):
    n = (i * 374761393 + j * 668265263 + k * 1274126177) & 0xffffffff
    n = ((n ^ (n >> 13)) * 1274126177) & 0xffffffff
    return ((n ^ (n >> 16)) & 0xffff) / 65535.


@njit(fastmath=True)
def noise(x, y, k):
    i, j = int(np.floor(x)), int(np.floor(y))
    a, b = x - i, y - j
    a, b = a * a * (3 - 2 * a), b * b * (3 - 2 * b)
    return (chance(i, j, k) * (1 - a) + chance(i + 1, j, k) * a) * (1 - b) + (chance(i, j + 1, k) * (1 - a) + chance(i + 1, j + 1, k) * a) * b


@njit(fastmath=True)
def oak(x, y, z):
    """Fresh oak, cut open: growth rings that bend with the depth of the cut, dark pores, fine fibers."""
    y = y + .10 * x + .9 * (noise(x * .16, y * .30, 1) - .5) + .16 * (noise(x * .6, y * 1.3, 2) - .5) + .025 * (noise(x * 2.2, y * 5., 3) - .5)
    r = np.sqrt((y + 14.) ** 2 * .22 + (z * .7 + 6.) ** 2) / .105
    ring = int(np.floor(r))
    t = r - ring
    late = min(max((t - .30) / .55, 0.), 1.)
    late = late * late * (1 - min(max((t - .90) / .10, 0.), 1.)) * (.55 + .75 * chance(ring, 7, 4))
    fiber = noise(x * 5., r * 9., 5) - .5
    pore = noise(x * 7., r * 16., 6) * (1. if t < .34 else .45)
    pore = min(max((pore - .60) / .16, 0.), 1.)
    tone = noise(x * .35, y * .9, 8) - .5
    light = (1 - .62 * late) * (1 + .20 * fiber + .22 * tone) * (1 - .46 * pore)
    return .47 * light, .287 * light ** 1.13, .140 * light ** 1.30


@njit(fastmath=True)
def lit(depth, x, y, z, nx, ny, nz, lx, ly, lz, wide):
    """How much of a light arrives at a place in the carving, compared with the flat board. wide: how soft its shadow is."""
    facing = nx * lx + ny * ly + nz * lz
    if facing <= 0:
        return 0.
    flat = np.sqrt(lx * lx + ly * ly) + 1e-6
    ux, uy, rise = lx / flat, ly / flat, lz / flat
    free, way = 1., .012
    while way < 1.7:
        above = z + way * rise                       # z is below 0 in the carving
        if above > 0:
            break
        gap = above + look(depth, x + ux * way, y + uy * way)
        free = min(free, .5 + gap / (way * wide))
        if free <= 0:
            return 0.
        way *= 1.16
    return min(facing / lz, 2.6) * free


@njit(parallel=True, fastmath=True)
def carving(depth, shore, inverse, cam, W, H, fine, share, lamps, near):
    """The empty lakes as the camera sees them: how bright they are beside the flat board, how much of each dot they cover, and
    how far down the dot lies."""
    bright, cover, down = np.zeros((H, W), np.float32), np.zeros((H, W), np.float32), np.zeros((H, W), np.float32)
    for row in prange(H):
        for col in range(W):
            if not near[row, col]:
                continue
            s0, s1, s2 = share[row, col, 0], share[row, col, 1], share[row, col, 2]
            for k in range(fine * fine):
                u, v = (col + (k % fine + .5) / fine) / W, (row + (k // fine + .5) / fine) / H
                q = inverse[2, 0] * u + inverse[2, 1] * v + inverse[2, 2]
                x, y = (inverse[0, 0] * u + inverse[0, 1] * v + inverse[0, 2]) / q, (inverse[1, 0] * u + inverse[1, 1] * v + inverse[1, 2]) / q
                if look(shore, x, y) <= 0:
                    continue
                # Down along the line of sight until it meets the wood.
                gx, gy = (x - cam[0]) / cam[2], (y - cam[1]) / cam[2]
                z = 0.
                while z < .6 and look(depth, x + gx * z, y + gy * z) > z:
                    z += .010
                low = max(z - .010, 0.)
                for _ in range(5):
                    middle = (low + z) / 2
                    if look(depth, x + gx * middle, y + gy * middle) > middle:
                        low = middle
                    else:
                        z = middle
                x, y = x + gx * z, y + gy * z
                step = .010
                nx, ny = (look(depth, x + step, y) - look(depth, x - step, y)) / step / 2, (look(depth, x, y + step) - look(depth, x, y - step)) / step / 2
                size = np.sqrt(nx * nx + ny * ny + 1)
                nx, ny, nz = nx / size, ny / size, 1 / size
                # The lights of the bar come from the back on the left. The lamps of the shops stand low: the
                # wall on their side lies in its own shadow, the one across the lake catches their light.
                sun = .90 * lit(depth, x, y, -z, nx, ny, nz, -.36, .52, .775, .8) + .10 * lit(depth, x, y, -z, nx, ny, nz, .55, -.25, .797, .9)
                shops = 0.
                rest = 1.
                for i, part in ((0, s0), (1, s1), (2, s2)):
                    if part < .02:
                        continue
                    lx, ly, lz = lamps[i, 0] - x, lamps[i, 1] - y, 1.5 + z
                    far = np.sqrt(lx * lx + ly * ly + lz * lz)
                    shops += part * lit(depth, x, y, -z, nx, ny, nz, lx / far, ly / far, max(lz / far, .28), 1.)
                    rest -= part
                # Little of the light that comes from everywhere gets down to the foot of the wall.
                air = 0.
                for i in range(8):
                    ax, ay = np.cos(i * .785 + .3), np.sin(i * .785 + .3)
                    top = 0.
                    for way in (.02, .05, .11, .22):
                        top = max(top, (z - look(depth, x + ax * way, y + ay * way)) / way)
                    air += 1 - top / np.sqrt(1 + top * top)
                air /= 8
                light = (.80 * (max(rest, .30) * sun + shops) + .20 * air) * (.30 + .70 * air)
                bright[row, col] += min(light, 1.7) * (.42 + .74 * oak(x, y, -z)[0] / .35)
                cover[row, col] += 1
                down[row, col] += z
            if cover[row, col]:
                bright[row, col] /= cover[row, col]
                down[row, col] /= cover[row, col]
                cover[row, col] /= fine * fine
    return bright, cover, down


def open_picture(path):
    return np.asarray(Image.open(path).convert('RGB')).astype(np.float32) / 255


@njit(parallel=True)
def grain(x, y):
    """The grain of the dark board, for the places that are painted over."""
    out = np.zeros(x.shape, np.float32)
    for i in prange(x.shape[0]):
        for j in range(x.shape[1]):
            a, b = x[i, j], y[i, j]
            b = b + .10 * a + .5 * noise(a * .4, b * .7, 11)
            out[i, j] = .65 * noise(a * .8, b * 9., 12) + .35 * noise(a * 2., b * 21., 13)
    return out


def paint_over(picture, good):
    """Fills the places that are not good from the good ones around them, as sharp as the distance allows."""
    out, ready = np.where(good[..., None], picture, 0), good.copy()
    for sigma in (1.2, 2.5, 5, 10, 20, 40, 40, 40):
        weight = ndimage.gaussian_filter(ready.astype(np.float32), sigma)
        full = np.stack([ndimage.gaussian_filter(out[..., i], sigma) for i in range(3)], -1)
        more = ~ready & (weight > .08)
        out[more] = (full / np.maximum(weight, 1e-6)[..., None])[more]
        ready |= more
    return out


def ground(W, H, inverse, net):
    """Which place of the board each dot of the picture shows, and what the net says there."""
    u, v = np.meshgrid((np.arange(W) + .5) / W, (np.arange(H) + .5) / H)
    q = inverse[2, 0] * u + inverse[2, 1] * v + inverse[2, 2]
    x, y = (inverse[0, 0] * u + inverse[0, 1] * v + inverse[0, 2]) / q, (inverse[1, 0] * u + inverse[1, 1] * v + inverse[1, 2]) / q
    return x, y, ndimage.map_coordinates(net, [(y - south) / mesh, (x - west) / mesh], order=1, mode='nearest')


def place(point, view):
    """Where a point above the board lies in the picture, in dots, and how many dots a kilometer has there."""
    cam, forward, size = np.array(view['cam']), np.linalg.inv(np.array(view['map']).reshape(3, 3).T), view['size']
    x, y, z = point
    k = cam[2] / (cam[2] - z)
    def dot(px, py):
        q = forward @ [cam[0] + (px - cam[0]) * k, cam[1] + (py - cam[1]) * k, 1]
        return q[:2] / q[2] * size
    middle = dot(x, y)
    return middle, np.hypot(*(dot(x + .1, y) - middle)) * 10


def prepare(name, shore):
    """The board without its old lakes and lamps, and how it is lit."""
    view = views[name]
    (W, H), inverse = view['size'], np.array(view['map']).reshape(3, 3).T
    board = open_picture(here / 'render' / f'{name}.webp')
    x, y, off = ground(W, H, inverse, shore)
    # The old lakes with the dark line around them, the old lamps and the brass roads do not show how the wood is lit.
    good = off < -.075
    old = Image.new('L', (W, H))
    pen = ImageDraw.Draw(old)
    for (foot, globe, half) in view['pins']:
        pen.ellipse([globe[0] - half - 3, globe[1] - half - 3, globe[0] + half + 3, globe[1] + half + 3], fill=255)
        pen.ellipse([foot[0] - half * .42, foot[1] - half * .34, foot[0] + half * .42, foot[1] + half * .30], fill=255)
        pen.line([tuple(foot), tuple(globe)], fill=255, width=5)
        turn = Image.new('L', (W, H))
        ImageDraw.Draw(turn).ellipse([globe[0] - half * 1.92, globe[1] - half * .74, globe[0] + half * 1.92, globe[1] + half * .74], fill=255)
        old.paste(255, mask=turn.rotate(17, center=tuple(globe)))
    strip = open_picture(here / 'render' / f'{name}-data.webp')[..., 0]
    part = strip.shape[1] // 5
    lakes = np.asarray(Image.fromarray(strip[:, :part]).resize((W, H), Image.BICUBIC))
    r, g, b = np.moveaxis(board ** 2, -1, 0)
    brass = (g > r * .27 + .004) & (b < r * .2)
    good &= (np.asarray(old) == 0) & ~ndimage.binary_dilation(lakes > .02, iterations=6)
    # Around the old lakes also everything that is far darker than the wood there, such as the ends of small canals.
    plain = good & ~ndimage.binary_dilation(brass, iterations=1)
    around = ndimage.gaussian_filter(paint_over(board ** 2, plain)[..., 0], 8)
    dark = ndimage.binary_dilation((r < around * .40) & ndimage.binary_dilation(lakes > .02, iterations=26), iterations=2)
    good, plain = good & ~dark, plain & ~dark
    wood = paint_over(board, plain) * (.80 + .40 * grain(x, y))[..., None]
    # The brass of a road beside a lake stays. It is yellow, the light on the edge of the old lakes was white.
    beside = ndimage.binary_propagation(brass, mask=(g > r * .20 + .002) & (b < r * .2))
    beside &= (off < -.014) & ~ndimage.binary_dilation(lakes > .35, iterations=2) & (np.asarray(old) == 0)
    spots, _ = ndimage.label(beside, np.ones((3, 3)))
    beside = ndimage.binary_closing(beside & (np.bincount(spots.ravel())[spots] > 70), iterations=3)
    bright = np.where((good | beside)[..., None], board, wood) ** 2
    # How brightly the board is lit at each place, read from its plain wood.
    stain = ndimage.gaussian_filter(paint_over(board ** 2, plain), (13, 13, 0))
    glow = stain[..., 0]
    e = 5.2 * (glow / .13) ** .50 * smooth(.0004, .02, glow)
    # The share of each lamp, without the old lakes in it.
    small = np.asarray(Image.fromarray(np.uint8(good * 255)).resize((part, strip.shape[0]), Image.BOX)) > 250
    share = paint_over(np.stack([strip[:, part * i:part * (i + 1)] for i in (2, 3, 4)], -1), small)
    wide_share = np.stack([np.asarray(Image.fromarray(ndimage.gaussian_filter(share[..., i], 3)).resize((W, H), Image.BICUBIC)) for i in range(3)], -1)
    lamps = np.array([(*(on_board(foot, view)), .775) for foot, _, _ in view['pins']])
    return dict(bright=bright, stain=stain, light=e.astype(np.float32), share=share, wide_share=wide_share.astype(np.float32), off=off, x=x, y=y, lamps=lamps)


def on_board(dot, view):
    """The other way round, for a point on the board itself."""
    q = np.array(view['map']).reshape(3, 3).T @ [dot[0] / view['size'][0], dot[1] / view['size'][1], 1]
    return q[0] / q[2], q[1] / q[2]


# The surface of the whiskey. Everything from here to pour() is written down again in lakes-water.js, in the same words:
# the still picture has to be exactly the first drawing of the moving water.
def dice():
    y, x = np.mgrid[-64:64, -64:64].astype(float)
    a, b = np.fmod(x * .1031 + 64, 1), np.fmod(y * .1030 + 64, 1)
    total = a * (b + 33.33) + b * (a + 33.33)
    high = np.floor(np.fmod((a + b + total * 2) * (a + total), 1) * 255 + .5) / 255
    return np.roll(high, (-64, -64), (0, 1))


def swell(x, y, heights=dice()):
    i, j = np.floor(x).astype(int), np.floor(y).astype(int)
    a, b = x - i, y - j
    u, v = a ** 3 * (a * (a * 6 - 15) + 10), b ** 3 * (b * (b * 6 - 15) + 10)
    du, dv = 30 * a * a * (a * (a - 2) + 1), 30 * b * b * (b * (b - 2) + 1)
    p, q, r, s = (heights[(j + m) & 127, (i + n) & 127] for m, n in ((0, 0), (0, 1), (1, 0), (1, 1)))
    kx, ky, kz = q - p, r - p, p - q - r + s
    return p + kx * u + ky * v + kz * u * v, du * (kx + kz * v), dv * (ky + kz * u)


def waves(x, y):
    a, ax, ay = swell(x * 1.1, y * 1.1)
    b, bx, by = swell((.8 * x - .6 * y) * 2.3 + ax * .35, (.6 * x + .8 * y) * 2.3 + ay * .35)
    return ax * .034 + bx * .018, ay * .034 + by * .018, a, b


# The lights of the bar above the board, on the large lakes and beside their names: where on the board the whiskey mirrors each
# of them, half its size, how strong it is.
lights = [(2.6, -3.95, 1.1, .16, .65), (2.9, -7, 1.2, .16, .5), (-4.1, -5.2, 1.1, .16, .5), (-5.3, 2.15, .8, .16, .4)]
roof = 14.
level = .042        # how far the whiskey stands below the edge of the board, in kilometers
tint = np.array([.70, 1.38, 3.6])
calm = .14         # how much of the waves the mirrored lights show
deepest = .08       # the share of light that is left at the deepest place
bend = (.030, .020)        # how far the waves shift the wood below them, in parts of the picture


def overhead(cam):
    """The same lights, where they hang."""
    return np.array([(x + (x - cam[0]) / cam[2] * roof, y + (y - cam[1]) / cam[2] * roof, *rest) for x, y, *rest in lights])


@njit(fastmath=True)
def seen(x, y, dx, dy, dz, lamps, hung):
    """What the whiskey mirrors at one place: the lamps of the shops, the lights of the bar, the dim room behind them."""
    if dz <= .02:
        return .04
    total = .10 * (1 - dz) + .02
    for i in range(3):
        lx, ly, lz = lamps[i, 0] - x, lamps[i, 1] - y, lamps[i, 2]
        far = np.sqrt(lx * lx + ly * ly + lz * lz)
        toward = (dx * lx + dy * ly + dz * lz) / far
        size = .33 / far
        miss = np.sqrt(max(1 - toward * toward, 0.)) if toward > 0 else 1.
        total += 6. * min(max((size - miss) / (.25 * size) + 1, 0.), 1.) + .5 * max(1 - miss / (size * 4), 0.) ** 2
    mx, my = x + dx / dz * roof, y + dy / dz * roof
    for i in range(len(hung)):
        a, b = (mx - hung[i, 0]) / (hung[i, 2] * 1.5), (my - hung[i, 1]) / (hung[i, 3] * 4)
        total += 5. * hung[i, 4] * max(1 - a * a - b * b, 0.)
    return total


@njit(parallel=True, fastmath=True)
def shine(depth, shore, inverse, cam, W, H, fine, lamps, hung, near, light, toward):
    """What does not move on the whiskey: where it climbs the wood a little at the shore, it catches every light in the room."""
    out = np.zeros((H, W), np.float32)
    for row in prange(H):
        for col in range(W):
            if not near[row, col]:
                continue
            for k in range(fine * fine):
                u, v = (col + (k % fine + .5) / fine) / W, (row + (k // fine + .5) / fine) / H
                q = inverse[2, 0] * u + inverse[2, 1] * v + inverse[2, 2]
                x, y = (inverse[0, 0] * u + inverse[0, 1] * v + inverse[0, 2]) / q, (inverse[1, 0] * u + inverse[1, 1] * v + inverse[1, 2]) / q
                if look(shore, x, y) <= 0:
                    continue
                gx, gy = (x - cam[0]) / cam[2], (y - cam[1]) / cam[2]
                if look(depth, x + gx * level * .5, y + gy * level * .5) < level * .5 or look(depth, x + gx * level, y + gy * level) < level:
                    continue
                x, y = x + gx * level, y + gy * level
                off = max(look(shore, x, y) - .008, 0.)
                step = .008
                sx, sy = (look(shore, x + step, y) - look(shore, x - step, y)) / step / 2, (look(shore, x, y + step) - look(shore, x, y - step)) / step / 2
                lean = .75 * np.exp(-off / .011)
                size = np.sqrt(1 + lean * lean * (sx * sx + sy * sy))
                nx, ny, nz = lean * sx / size, lean * sy / size, 1 / size
                size = np.sqrt((cam[0] - x) ** 2 + (cam[1] - y) ** 2 + cam[2] ** 2)
                ex, ey, ez = (cam[0] - x) / size, (cam[1] - y) / size, cam[2] / size
                facing = max(ex * nx + ey * ny + ez * nz, .02)
                mirror = .03 + .97 * (1 - facing) ** 5
                full = seen(x, y, 2 * facing * nx - ex, 2 * facing * ny - ey, 2 * facing * nz - ez, lamps, hung)
                out[row, col] += mirror * full * (1.5 if lean > .06 else 0.) + .05 * lean ** 3
                # Across the lake from the lamp that is one thin bright line.
                out[row, col] += 1.5 * np.exp(-(off / .017) ** 2) * (.10 + max(toward[row, col], 0.) ** 2)
                # Behind that edge the light gathers on the bottom, in a line along the shore. It comes from the back on the
                # left, so the line is brightest at the shores on the right and in front.
                out[row, col] += .10 * np.exp(-((off - .050) / .020) ** 2) * (.12 + .88 * max(sy * .83 - sx * .55, 0.) ** 1.5)
            out[row, col] *= min(light[row, col] * .26, 1.) / (fine * fine)
    return out


def pour(wood, code, glint, x, y, v, cam, lamps):
    """The whiskey over the empty lakes, as light. wood gives their picture, shifted a little to the right and down. code says
    how deep the whiskey is, 0 where there is none, and glint how much light comes back out of it. v runs down the picture, from 0 to 1."""
    ax, ay, high, small = waves(x, y)
    clear = 1 - np.clip((code - .12) / .88, 0, 1) * (1 - deepest)          # how much light is left on the way down and up
    wood = wood(ax * (1 - clear), ay * (1 - clear))
    light = wood * (1 + (high + small - 1.) * 2.4 * (1 - clear) * clear)[..., None] * clear[..., None] ** tint
    size = np.sqrt((cam[0] - x) ** 2 + (cam[1] - y) ** 2 + cam[2] ** 2)
    ex, ey, ez = (cam[0] - x) / size, (cam[1] - y) / size, cam[2] / size
    # What it mirrors bends far less than the wood below it, or the lights would curl up into thin white loops.
    up = 1 / np.sqrt((ax * ax + ay * ay) * calm ** 2 + 1)
    nx, ny, nz = -ax * calm * up, -ay * calm * up, up
    facing = ex * nx + ey * ny + ez * nz
    rx, ry, rz = 2 * facing * nx - ex, 2 * facing * ny - ey, 2 * facing * nz - ez
    mx, my = x + rx / rz * roof, y + ry / rz * roof
    total = 0
    for px, py, wide, tall, strong in overhead(cam):
        away = ((mx - px) / wide) ** 2 + ((my - py) / tall) ** 2
        total = total + strong * np.maximum(1 - away, 0) ** 3
    total *= 1 - smooth(.90, .975, v)          # the picture ends in the dark
    mirror = .035 + .9 * (1 - np.maximum(facing, 0)) ** 5
    edge = glint[..., None] ** 2
    # A lamp of the shops lies on it as a long warm path that comes toward the camera.
    path = 0
    for px, py in lamps:
        path = path + 1 / (1 + ((x + rx / rz * .775 + ax * 5 - px) / .30) ** 2 + ((y + ry / rz * .775 + ay * 5 - py) / .95) ** 2) ** 2
    light = light + (path * (.08 + 1.4 * high * small))[..., None] * [1., .36, .04]
    total = (total * mirror * 32.)[..., None]
    # The waves gather the light on the wood in soft bright lines that come and go along their way.
    net = np.maximum(1 - np.abs(2 * small - 1), 0) ** 8 * smooth(.35, .85, high)
    net = (.88 + .75 * net)[..., None]
    light = light + total * ([1., .42, .07] + total * [0., .34, .22]) + edge * ([1., .04, 0.] + edge * [0., .50, 0.]) * net
    light = light + smooth(.83, 1, glint)[..., None] * [.25, .35, .32]
    wet = smooth(0, .12, code)[..., None]
    return wood * (1 - wet) + light * wet


def deep(down, cover):
    """The code for the depth: how much light the whiskey swallows on its way down to the wood and up to the camera."""
    way = 2.3 * np.maximum(down - level, 0) + .05
    clear = np.exp(-way / .20)
    return np.where(cover > .02, .12 + .88 * np.clip((1 - clear) / (1 - deepest), 0, 1), 0)


def unit(*v):
    return np.array(v) / np.linalg.norm(v)


def facing(shore, base):
    """How far the wood at a shore looks toward the light: 1 across the lake from the nearest lamp, -1 at the shore on its side."""
    x, y, share = base['x'], base['y'], base['wide_share']
    at = [(y - south) / mesh, (x - west) / mesh]
    soft = ndimage.gaussian_filter(shore, 5)
    gy, gx = (ndimage.map_coordinates(one, at, order=1, mode='nearest') / mesh for one in np.gradient(soft))
    rest = np.maximum(1 - share.sum(-1), .15)
    dx, dy = -.57 * rest, .82 * rest
    for i, (px, py, _) in enumerate(base['lamps']):
        far = np.hypot(px - x, py - y) + .1
        dx, dy = dx + share[..., i] * (px - x) / far, dy + share[..., i] * (py - y) / far
    return np.clip((gx * dx + gy * dy) / np.maximum(np.hypot(dx, dy), .2), -1, 1)


def amber(lit_up, down, cover, base, toward):
    """The light that comes back out of the whiskey: lost where it is deep, golden where it is thin, and gathered at the shore that
    looks toward the lamp."""
    way = 2.3 * np.maximum(down - level, 0)
    off = np.maximum(base['off'], 0)
    # The liquid spreads the light. The ragged shadows of the shore stay on the empty wood.
    lit_up = .25 * lit_up + .75 * ndimage.gaussian_filter(lit_up * cover, 4) / np.maximum(ndimage.gaussian_filter(cover, 4), .05)
    thin = np.exp(-way / .27)
    gathered = 1.5 * np.maximum(toward, 0) ** 1.5 * np.exp(-off / .13)
    light = .45 * base['light'] * lit_up * (.07 + .93 * thin) * (.45 + gathered)
    # The whiskey stands below the edge of the board, so the shore on the side of the lamp throws its shadow on it.
    light *= 1 - .65 * np.sqrt(np.clip(-toward, 0, 1)) * np.exp(-(off / .07) ** 2)
    return light / (1 + .75 * light) * smooth(0, .5, cover)


def lamp(picture, foot, view):
    """One shop: a planet of milky glass with a light in it, a ring and a stand of brass. Drawn into the picture, which is
    linear light. Returns how much of each dot it covers."""
    W, H = view['size']
    cam, inverse = np.array(view['cam']), np.array(view['map']).reshape(3, 3).T
    middle, half = np.array([*foot, .775]), .335
    dot, scale = place(middle, view)
    reach, fine = scale * half, 4
    left, top = int(dot[0] - reach * 2.3), int(dot[1] - reach * 1.7)
    wide, tall = int(reach * 4.6), int(reach * 4.2)
    u, v = np.meshgrid((left + (np.arange(wide * fine) + .5) / fine) / W, (top + (np.arange(tall * fine) + .5) / fine) / H)
    q = inverse[2, 0] * u + inverse[2, 1] * v + inverse[2, 2]
    below = np.stack([(inverse[0, 0] * u + inverse[0, 1] * v + inverse[0, 2]) / q, (inverse[1, 0] * u + inverse[1, 1] * v + inverse[1, 2]) / q, 0 * u], -1)
    ray = below - cam
    ray /= np.linalg.norm(ray, axis=-1, keepdims=True)
    ahead = unit(middle[0] - cam[0], middle[1] - cam[1], 0)
    right = np.array([ahead[1], -ahead[0], 0])
    axis = unit(*(ahead * .34 - right * .27 + np.array([0, 0, .94])))
    color, cover, near = np.zeros(ray.shape), np.zeros(u.shape), np.full(u.shape, 1e9)
    brass = np.array([1., .53, .13])

    def put(where, far, paint):
        where = where & (far < near)
        color[where], cover[where], near[where] = (paint * np.ones(3))[where] if np.ndim(paint) == 3 else paint, 1, far[where]

    # The foot: a flat round plate with a bevel, lit from the lamp above it.
    for height, size, tone in ((.012, .150, .16), (.045, .128, .42), (.060, .070, .75)):
        far = (height - cam[2]) / ray[..., 2]
        spot = cam + ray * far[..., None] - [*foot, height]
        away = np.hypot(spot[..., 0], spot[..., 1]) / size
        shade = tone * (.55 + .75 * smooth(.2, 1., (spot @ (-right * .8 - ahead * .6)) / size)) + .55 * smooth(.80, .94, away) * smooth(1.02, .95, away)
        put(away < 1, far, shade[..., None] * brass)
    # The rod.
    line = cam - [*foot, 0]
    flat = np.hypot(ray[..., 0], ray[..., 1])
    far = -(line[0] * ray[..., 0] + line[1] * ray[..., 1]) / flat ** 2
    beside = (line[0] * ray[..., 1] - line[1] * ray[..., 0]) / flat / .024
    height = cam[2] + ray[..., 2] * far
    shade = .18 + .9 * np.exp(-((beside + .35) / .30) ** 2) + .25 * smooth(.2, .45, height)
    put((np.abs(beside) < 1) & (height > .05) & (height < .5), far, shade[..., None] * brass)
    # The globe: its middle is the brightest, and toward its edge the light has a longer way through the glass and turns amber.
    # Its bands are those of a planet.
    back = cam - middle
    b, c = ray @ back, back @ back - half * half
    root = b * b - c
    far = -b - np.sqrt(np.maximum(root, 0))
    skin = (cam + ray * far[..., None] - middle) / half
    facing = np.clip(-(skin * ray).sum(-1), 0, 1)
    up, side = skin @ axis, skin @ right
    wave = up * 7.5 + .55 * np.sin(side * 5 + up * 9) + .35 * np.sin(side * 11 - up * 6 + 2)
    band = .5 + .5 * np.sin(wave) * np.sqrt(np.clip(1 - up * up, 0, 1))
    glass = (.36 + .84 * facing ** 1.2)[..., None] ** np.array([.42, 1.35, 3.]) * [1.08, 1., .84] * (1 - band[..., None] * np.array([.06, .22, .46]))
    # Where the ring passes in front of it, it keeps some of the light.
    glass *= (1 - .32 * np.exp(-((up + .06) / .09) ** 2))[..., None] ** np.array([.6, 1., 1.3])
    put(root > 0, far, glass)
    # The ring: turned brass with fine grooves. In front of the globe it stands dark against the light.
    far = ((middle - cam) @ axis) / (ray @ axis)
    spot = (cam + ray * far[..., None] - middle) / half
    away = np.linalg.norm(spot, axis=-1)
    turn = np.arctan2(spot @ np.cross(axis, right), spot @ right)
    groove = .5 + .5 * np.sin(away * 34)
    gleam = np.exp(-((np.mod(turn - 2.45 + np.pi, 2 * np.pi) - np.pi) / .42) ** 2) + .7 * np.exp(-((np.mod(turn + .75 + np.pi, 2 * np.pi) - np.pi) / .34) ** 2)
    shade = (.20 + .12 * groove + .85 * gleam) * (1.75 / away) ** 1.2 + .55 * smooth(1.40, 1.32, away) + .45 * smooth(1.80, 1.86, away)
    put((away > 1.32) & (away < 1.88), far, shade[..., None] * brass)

    def shrink(a):
        return a.reshape(tall, fine, wide, fine, -1).mean((1, 3))
    color, cover = shrink(color), shrink(cover)[..., 0]
    box = picture[top:top + tall, left:left + wide]
    box *= 1 - cover[..., None]
    box += color
    whole = np.zeros((H, W), np.float32)
    whole[top:top + tall, left:left + wide] = cover
    return whole


def glow(picture, foot, view):
    """The light of a lamp in the air around it."""
    W, H = view['size']
    dot, scale = place((*foot, .775), view)
    v, u = np.mgrid[0:H, 0:W]
    away = np.hypot(u + .5 - dot[0], v + .5 - dot[1]) / (scale * .335)
    picture += (.30 * np.exp(-np.maximum(away - .9, 0) * 1.5) + .10 * np.exp(-np.maximum(away - .9, 0) * .55))[..., None] * [1., .52, .16]


def stand(picture, foot, base):
    """The shadow under a lamp: dark where its foot touches the wood, and very soft where the globe stands in the light of the bar."""
    x, y = base['x'] - foot[0], base['y'] - foot[1]
    touch = np.exp(-np.maximum(np.hypot(x - .015, y + .025) - .145, 0) / .055)
    globe = np.exp(-((x - .33) ** 2 + (y + .47) ** 2) / .16)
    picture *= ((1 - .80 * touch) * (1 - .22 * globe))[..., None]


def order(name, shore, x, y):
    """When the whiskey reaches each place: Cass Lake first, then the lakes around it, each from its middle to its shore."""
    lakes, count = ndimage.label(shore > 0)
    lake = ndimage.map_coordinates(lakes, [(y - south) / mesh, (x - west) / mesh], order=0, mode='nearest')
    off = ndimage.map_coordinates(shore, [(y - south) / mesh, (x - west) / mesh], order=1, mode='nearest')
    middles = np.array(ndimage.center_of_mass(shore > 0, lakes, np.arange(1, count + 1)))
    widest = np.array(ndimage.maximum(shore, lakes, np.arange(1, count + 1)))
    cass = middles[int(np.argmin(np.hypot(west + middles[:, 1] * mesh - 1.45, south + middles[:, 0] * mesh + 4.57)))]
    far = np.hypot(*(middles - cass).T) * mesh
    start, span = np.append(0, .04 + .56 * np.clip(far / 15, 0, 1)), np.append(1, .16 + .24 * np.clip(widest / .8, 0, 1))
    when = start[lake] + span[lake] * (1 - np.clip(off / np.append(1, widest)[lake], 0, 1))
    # Beside the lakes counts what the nearest one says, so that nothing blends at the shore.
    nearest = ndimage.distance_transform_edt(lake == 0, return_distances=False, return_indices=True)
    return np.clip(when, 0, 1)[tuple(nearest)]


def scaled(picture, size):
    return np.asarray(Image.fromarray(np.asarray(picture, np.float32)).resize(size, Image.BOX if size[0] < picture.shape[1] else Image.BILINEAR))


def save(light, path, **how):
    Image.fromarray(np.uint8(np.clip(light, 0, 1) * 255 + .5)).convert('RGB').save(path, 'WEBP', method=6, **how)


def make(name, depth, shore, fine=3):
    """Writes the three pictures of one view. fine: how many rays a dot gets across and down."""
    view, base = views[name], prepare(name, shore)
    (W, H), inverse, cam = view['size'], np.array(view['map']).reshape(3, 3).T, np.array(view['cam'])
    near = base['off'] > -.03
    lit_up, cover, down = carving(depth, shore, inverse, cam, W, H, fine, base['wide_share'], base['lamps'], near)
    toward = facing(shore, base)
    # The hollows have the stain of the board. Its edge is broken all around: that narrow slope catches the light like the wall below
    # it, less where the board is bright already, or a red seam would run round the lakes beside the lamps. The brass of a road stays
    # as it is.
    edge = np.exp(-(np.minimum(base['off'] + .004, 0) / .012) ** 2) * (base['off'] < .01)
    edge *= 1 - smooth(.16, .24, base['bright'][..., 1] / np.maximum(base['bright'][..., 0], 1e-4))
    board = base['bright'] * (1 + edge * np.where(toward > 0, 1.5 / (1 + 6 * base['bright'][..., 0]), .75) * toward)[..., None]
    dry = board * (1 - cover[..., None]) + base['stain'] * (.80 * lit_up * cover)[..., None]
    glint = shine(depth, shore, inverse, cam, W, H, fine, base['lamps'], overhead(cam), near, base['light'], toward)
    glint = np.sqrt(np.clip(np.minimum(amber(lit_up, down, cover, base, toward), .68) + glint, 0, 1))
    code = deep(down, cover) * smooth(0, .5, cover)
    for foot in base['lamps'][:, :2]:
        stand(dry, foot, base)
        glow(dry, foot, view)
    for foot in base['lamps'][:, :2]:
        free = 1 - ndimage.maximum_filter(lamp(dry, foot, view), 5)
        code, glint = code * free, glint * free
    save(np.sqrt(np.clip(dry, 0, 1)), assets / f'lakes-{name}-dry.webp', quality=82)

    # The data picture, from top to bottom: how deep the whiskey is, how much light comes back out of it, and at half their
    # size when it arrives and the share of each lamp in the light.
    wide, tall = (W + 2) // 4 * 2, H // 2
    small = [scaled(part, (wide // 2, tall // 2)) for part in
             (order(name, shore, base['x'], base['y']), *np.moveaxis(base['share'], -1, 0))]
    # A little softer first, or the thin bright line at a slanting shore would break up into beads at half its size.
    data = np.vstack([scaled(code, (wide, tall)), scaled(ndimage.gaussian_filter(glint, .9), (wide, tall)), np.hstack(small[:2]), np.hstack(small[2:])])
    save(data, assets / f'lakes-{name}-data.webp', quality=80)

    # The full lakes, made of the two pictures as they were just saved, the way the page makes them.
    empty, data = open_picture(assets / f'lakes-{name}-dry.webp'), open_picture(assets / f'lakes-{name}-data.webp')[..., 0]
    v, u = np.mgrid[0:H, 0:W].astype(float)
    def wood(right, lower):
        at = [v + lower * bend[1] * H, u + right * bend[0] * W]
        return np.stack([ndimage.map_coordinates(empty[..., i], at, order=1, mode='nearest') for i in range(3)], -1) ** 2
    full = pour(wood, scaled(data[:tall], (W, H)), scaled(data[tall:tall * 2], (W, H)), base['x'], base['y'], (v + .5) / H, cam, base['lamps'][:, :2])
    save(np.sqrt(np.clip(full, 0, 1)), assets / f'lakes-{name}.webp', quality=85)


if __name__ == '__main__':
    carved = carve()
    for one in sys.argv[1:] or views:
        make(one, *carved)
        print(one, {file.name: file.stat().st_size for file in sorted(assets.glob(f'lakes-{one}*.webp'))})
