# Makes the whiskey that falls through the stream of the pour (dist/assets/order-stream.webp) out of the stream in the photograph.
# The stream is laid out straight: across from its left edge to its right one, and down by the time the whiskey needs to get
# there. Falling is then one even step for all of it, and what falls grows longer by itself, as a real thread of whiskey does.
# It begins with the photograph as it is, so that nothing jumps when the whiskey starts to run. What follows are pieces of the
# same stream, turned, mirrored and bent, sewn together where they differ least, until the end meets the beginning.
# Python 3 with numpy and pillow: python stream.py. FALL, the light in `unlit` and what it prints are in dist/orbit.js, too.
import pathlib

import numpy as np
from PIL import Image

ASSETS = pathlib.Path(__file__).resolve().parents[2] / 'dist/assets'
LEFT, TIMES = 420, 3                 # where order-pour-close.webp begins in the photograph, and how much larger it is
# In points of the photograph, traced by hand, as in cut.py.
STREAM_LEFT = [(712, 62), (690, 100), (676, 130), (667, 170), (661, 200), (654, 232), (645, 265), (638, 300), (631, 335), (622, 370), (614, 410), (606, 450), (598, 492)]
STREAM_RIGHT = [(756, 100), (744, 116), (735, 135), (722, 170), (708, 205), (699, 235), (688, 262), (681, 290), (672, 330), (662, 370), (653, 400), (645, 440), (636, 480), (634, 500)]
FALL = 80., 105., 73.66              # from this height on, with this speed, and how much faster it gets, in points and seconds
GLOW = np.array([.36, .145, .004]) * 255    # the light of the ice and of the drink shines through the stream in its lower part
RATE = 500                           # rows for a second, while it is sewn
WIDE, HIGH = 128, 4096

when = lambda y: (np.sqrt(np.maximum(FALL[1] ** 2 + 2 * FALL[2] * (y - FALL[0]), 1)) - FALL[1]) / FALL[2]
where = lambda t: FALL[0] + FALL[1] * t + FALL[2] * t * t / 2
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
row = lambda seconds: int(round(seconds * RATE))
ACROSS = (np.arange(WIDE) + .5) / WIDE


def look(image, x, y):
    x, y = np.clip(x - .5, 0, image.shape[1] - 1.001), np.clip(y - .5, 0, image.shape[0] - 1.001)
    i, j = x.astype(int), y.astype(int)
    a, b = (x - i)[..., None], (y - j)[..., None]
    return (image[j, i] * (1 - a) + image[j, i + 1] * a) * (1 - b) + (image[j + 1, i] * (1 - a) + image[j + 1, i + 1] * a) * b


def close_over(image, first, last, share, aside=0):
    """What lies in front of the stream or behind it does not fall with it. From above and below the whiskey closes over it: what
    ends there runs on a little, drawn out long, and passes into what begins on the other side, so many columns aside."""
    first, last = row(when(first)), row(when(last))
    step, across = np.mgrid[0:last - first + 1, 0:WIDE].astype(float)
    way = step / (last - first)
    above = look(image, across + .5 - aside * way, first - .3 * step + .5)
    below = look(image, across + .5 + aside * (1 - way), last + .3 * step[::-1] + .5)
    mix = smooth(way)[..., None]
    image[first:last + 1] = image[first:last + 1] * (1 - share) + (above * (1 - mix) + below * mix) * share


def unlit(image, y):
    """Takes the light that belongs to a height out of the whiskey. orbit.js gives it the light of the height where it is. A little
    of it stays, or the dark places would be black holes."""
    low = (smooth((y - 360) / 90) * 4 * (ACROSS - ACROSS ** 2))[..., None]     # the stream is round, so its edges stay dark
    free = np.maximum(image - low * GLOW, 0) / (1 - low * GLOW / 255)
    return free + .33 * low * GLOW * (1 - free / 255)


def straight(photo):
    y = where((np.arange(row(when(500.))) + .5) / RATE)[:, None]
    begin, end = [np.interp(y, [b for _, b in side], [a for a, _ in side]) for side in (STREAM_LEFT, STREAM_RIGHT)]
    x = begin + (end - begin) * (.05 + .9 * ACROSS)
    image = look(photo, (x - LEFT) * TIMES, y * TIMES * np.ones(WIDE))
    # The rim, with its red gleam at the left edge, and the ice.
    close_over(image, 212., 250., 1 - smooth((ACROSS - .22) / .1)[None, :, None])
    close_over(image, 228., 244., 1., 13)
    close_over(image, 316., 357., smooth((ACROSS - .3) / .06)[None, :, None])
    return unlit(image, y)


def bent(piece, length, seed):
    """Another length, and pushed a little to and fro, so that nobody recognizes it."""
    chance = np.random.default_rng(seed)
    high, wide = piece.shape[:2]
    down, across = np.mgrid[0:row(length), 0:wide].astype(float)
    share = down / row(length)
    wave = lambda size, times: size * np.sin(2 * np.pi * (times * share + chance.random()) + chance.uniform(-.8, .8) * across / wide)
    return look(piece, across + .5 + (wave(.09 * wide, 1.3) + wave(.05 * wide, 2.9)) * np.sin(np.pi * (across + .5) / wide), (share + wave(.025, 1.7) + wave(.012, 3.6)) * high + .5)


def sew(above, below, overlap):
    """Joins two pieces along the line where they look most alike."""
    n = row(overlap)
    a, b = above[-n:], below[:n]
    cost = np.abs(a - b).sum(-1) + .5 * np.abs(np.arange(n) / n - .5)[:, None]
    total, steps = cost.copy(), range(-3, 4)
    for column in range(1, WIDE):
        total[:, column] += np.min([np.roll(np.pad(total[:, column - 1], 4, constant_values=1e9), s)[4:-4] for s in steps], 0)
    line = np.zeros(WIDE)
    line[-1] = at = int(total[:, -1].argmin())
    for column in range(WIDE - 2, -1, -1):
        near = range(max(0, at - 3), min(n, at + 4))
        line[column] = at = min(near, key=lambda k: total[k, column])
    mix = smooth((np.arange(n)[:, None] - line) / 26 + .5)[..., None]
    return np.concatenate([above[:-n], a * (1 - mix) + b * mix, below[n:]])


if __name__ == '__main__':
    stream = straight(np.asarray(Image.open(ASSETS / 'order-pour-close.webp').convert('RGB')).astype(float))
    first, last = when(112.), when(494.)
    whole = stream[row(first):row(last)]
    turned, upright, half = whole[::-1, ::-1], whole[::-1], len(whole) // 2
    pieces = [(turned, 2.05), (whole[half:, ::-1], 1.3), (upright, 1.85), (whole[:half], 1.15), (turned[:half, ::-1], 1.2), (turned[half - 90:], 1.35)]
    strip, overlap = whole, .24
    for seed, (piece, length) in enumerate(pieces):
        strip = sew(strip, bent(piece, length, seed + 3), overlap)
    # The end meets the beginning.
    n = row(overlap)
    strip = np.concatenate([sew(strip[-n - 9:], strip[:n + 9], overlap)[9:-9], strip[n:-n]])
    print(f'seconds until it repeats, for dist/orbit.js: {len(strip) / RATE:.3f}, and how many until it begins: {first:.3f}')
    # Whiskey is amber where it is dark and turns gold and white only where it is bright. What was closed over is held to that, too.
    red, green, blue = np.moveaxis(strip / 255, -1, 0)
    green = np.minimum(green, red * (.36 + .22 * red + .4 * red ** 6))
    strip = np.stack([red, green, np.minimum(blue, green * (.15 + .2 * green + .6 * green ** 4))], -1) * 255
    # As high as a picture for the graphics chip may be. It goes round without a seam.
    at = (np.arange(HIGH) + .5) / HIGH * len(strip) - .5
    low, share = np.floor(at).astype(int), (at % 1)[:, None, None]
    strip = strip[low % len(strip)] * (1 - share) + strip[(low + 1) % len(strip)] * share
    Image.fromarray((np.clip(strip, 0, 255) + .5).astype('uint8')).save(ASSETS / 'order-stream.webp', quality=80, method=6)
