# What all scripts of this folder share: pictures in linear light, and masks drawn by hand along the real edges.
import os
import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as nd
from scipy.interpolate import PchipInterpolator

ASSETS = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', 'dist', 'assets')
WEIGHT = np.array([.2126, .7152, .0722])   # how bright red, green and blue look


def lin(a):
    return np.where(a <= .04045, a / 12.92, ((np.maximum(a, 0) + .055) / 1.055) ** 2.4)


def srgb(a):
    return np.where(a <= .0031308, a * 12.92, 1.055 * np.maximum(a, 1e-9) ** (1 / 2.4) - .055)


def rise(a, b, x):
    """0 below a, 1 above b, soft in between."""
    t = np.clip((x - a) / (b - a), 0, 1)
    return t * t * (3 - 2 * t)


def tint(light, stops):
    """Colours a brightness. Stops are (brightness, red, green, blue) as the eye sees them, from 0 to 255."""
    table = np.array(stops, float) / 255
    seen = srgb(np.clip(light, 0, 1))
    return lin(np.stack([np.interp(seen, table[:, 0], table[:, c]) for c in (1, 2, 3)], -1))


def load(name):
    return lin(np.asarray(Image.open(os.path.join(ASSETS, name)).convert('RGB')) / 255.)


def load_clean(name):
    """Compression left faint squares in dark, soft places. In another colour one would see them, so they are smoothed away."""
    seen = srgb(load(name))
    low = blur(seen, 4)
    faint = np.abs(seen - low).max(-1)
    keep = rise(.007, .020, nd.maximum_filter(blur(faint, 1), 3))[..., None]
    return lin(low + (seen - low) * keep)


def save(light, path, quality):
    # A trace of noise keeps dark, soft gradients from showing steps.
    noise = np.random.default_rng(1).uniform(-.5, .5, light.shape)
    pixels = (srgb(np.clip(light, 0, 1)) * 255 + .5 + .5 * noise).clip(0, 255).astype('uint8')
    Image.fromarray(pixels).save(path, quality=quality, method=6)
    print(os.path.basename(path), pixels.shape[1], 'x', pixels.shape[0], os.path.getsize(path), 'bytes')


def shape(size, points, soft=0):
    """A mask from corners in pixels of the picture, with smooth edges."""
    h, w = size
    big = Image.new('L', (w * 4, h * 4), 0)
    ImageDraw.Draw(big).polygon([(x * 4, y * 4) for x, y in points], fill=255)
    mask = np.asarray(big.resize((w, h), Image.BOX)) / 255.
    return nd.gaussian_filter(mask, soft) if soft else mask


def disc(size, x, y, r, soft=1., flat=1.):
    yy, xx = np.mgrid[:size[0], :size[1]]
    return 1 - rise(r - soft, r + soft, np.hypot(xx + .5 - x, (yy + .5 - y) / flat))


def curve(points):
    """A smooth line through (y, x) points: x for every y."""
    y, x = np.array(points, float).T
    return PchipInterpolator(y, x, extrapolate=True)


def blur(a, size):
    return nd.gaussian_filter(a, (size, size, 0) if a.ndim == 3 else size)
