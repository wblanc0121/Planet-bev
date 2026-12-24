# The whiskey planet of the opening, lifted out of its picture and turned for the night above the shop.
# The ring leaves the picture of the opening on the right, so its left end, mirrored, closes it there.
import numpy as np
from PIL import Image
from retouch import WEIGHT, lin, load, nd, rise

CX, CY, RADIUS = 1134., 469., 385.5   # the planet in hero-wide.webp
RING = np.arctan2(-203., 607.)        # the direction of its ring
NIGHT = lin(np.array([11, 8, 7]) / 255.)
MORE = 220                            # pixels added on the right for the end of the ring


def sample(layers, u, v):
    return np.stack([nd.map_coordinates(layers[..., c], [v, u], order=1, mode='constant') for c in range(layers.shape[-1])], -1)


def cut_out():
    """Four layers: the liquid without the haze behind it, how much it hides, the picture itself, the disc of the planet."""
    hero = load('hero-wide.webp')
    h, w = hero.shape[:2]
    y, x = np.mgrid[:h, :w + MORE].astype(float)
    picture = np.concatenate([hero, np.repeat(hero[:, -1:], MORE, 1)], 1)
    small = np.stack([nd.zoom(picture[..., c], .25, order=1) for c in range(3)], -1)
    haze = np.stack([nd.percentile_filter(small[..., c], 22, size=(17, 17)) for c in range(3)], -1)
    haze = nd.gaussian_filter(haze, (7, 7, 0))
    haze = np.stack([np.asarray(Image.fromarray(haze[..., c].astype('f4')).resize((w + MORE, h), Image.BICUBIC)) for c in range(3)], -1)
    bright = picture @ WEIGHT
    liquid = picture * (np.maximum(bright - 1.05 * (haze @ WEIGHT), 0) / np.maximum(bright, 1e-5))[..., None]
    # Close to the ring the haze cannot be told from the liquid, so the picture stays as it is.
    keep = rise(.02, .08, nd.gaussian_filter(np.maximum(picture - haze, 0).max(-1), 5))[..., None]
    liquid = np.dstack([liquid * (1 - keep) + picture * keep, keep])
    c, s = np.cos(RING), np.sin(RING)
    along, across = c * (x - CX) + s * (y - CY), c * (y - CY) - s * (x - CX)
    left = np.zeros_like(liquid)
    left[:, :w] = liquid[:, :w]
    mirrored = sample(left, CX - c * along - s * across, CY - s * along + c * across) * rise(1596, 1664, x)[..., None]
    mirrored[..., :3] *= 1.06
    liquid = np.maximum(liquid * (1 - rise(w - 46, w - 6, x))[..., None], mirrored)
    disc = 1 - rise(RADIUS - 1.2, RADIUS + .6, np.hypot(x - CX, y - CY))
    return np.dstack([liquid, picture, disc])


def ring(layers, X, Y, turned, size, height):
    """Light at X, Y, in widths of the shop from the middle of its roof, close to the ring in front of the planet."""
    scale, t = 2 * RADIUS / size, np.deg2rad(turned)
    dy = Y - height
    u = CX + scale * (np.cos(t) * X + np.sin(t) * dy)
    v = CY + scale * (np.cos(t) * dy - np.sin(t) * X)
    at = np.maximum(sample(layers, u, v), 0)
    liquid, hides, picture, disc = at[..., :3], at[..., 3:4], at[..., 4:7], at[..., 7:8]
    far = np.hypot(X, dy) / size * 2
    n = np.cos(RING) * (v - CY) - np.sin(RING) * (u - CX)
    front = rise(-78, -22, n) * (1 - rise(88, 120, n))
    picture = picture * (1 - .73 * (1 - rise(.80, 1., far)) * (1 - np.maximum(.75 * rise(-.36, -.10, Y), front)))[..., None]
    turn = np.degrees(np.arctan2(-dy, X))
    edge = np.exp(-((far - .992) / .006) ** 2) * (.25 + .75 * rise(-70, 40, 90 - np.abs(turn - 62)))
    picture = picture + (edge * (1 - front))[..., None] * np.array([.55, .27, .10]) * .55
    # The air around the planet glows, and a little light stands on the roof.
    out = np.maximum(far - 1, 0) * size / 2
    air = (.125 * np.exp(-out / .040) + .046 * np.exp(-out / .12) + .0065 * np.exp(-out / .30)) * (.42 + .58 * rise(150, 10, np.abs(turn - 18)))
    glow = np.exp(-(X / .62) ** 2) * np.exp(-np.abs(Y) / .13) * .050
    behind = NIGHT + air[..., None] * np.array([1., .44, .13]) + glow[..., None] * np.array([1., .46, .15])
    hides = hides * np.maximum(front, rise(1.03, 1.14, far))[..., None]
    return behind * (1 - disc) * (1 - .94 * np.clip(hides, 0, 1)) + liquid * (1 - disc) + picture * disc
