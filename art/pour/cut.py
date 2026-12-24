# Cuts the photograph of the pour (dist/assets/order-pour.webp) into what dist/flight.js needs to fly a camera through it:
#   order-pour-close.webp    the stream, the ice and the glass from close up, three times larger, for phones twice as large
#   order-pour-behind.webp   the bar and the shelves without the glass, the stream and the bottle
#   order-pour-maps.webp     in gray: the cut, where and how far the whiskey runs, and where the glass is empty
# Python 3.13 with numpy, scipy, pillow and ncnn: python cut.py MODEL, about ten minutes, nearly all of it for enlarging.
# MODEL is realesrgan-x4plus (.param and .bin, without the ending) from realesrgan-ncnn-vulkan-20220424-ubuntu.zip,
# https://github.com/xinntao/Real-ESRGAN/releases/tag/v0.2.5.0, BSD licence. It draws the fine lines that enlarging alone blurs.
# With the enlarged picture as a second argument it is made only once.
import pathlib
import sys

import numpy as np
from PIL import Image, ImageDraw
from scipy import ndimage as ndi

ASSETS = pathlib.Path(__file__).resolve().parents[2] / 'dist/assets'
WIDE, HIGH = 1900, 828
WINDOW = (420, 0, 540, 740)          # what the close-up shows: left, top, width, height, as in dist/flight.js
RUN = 48.                            # the longest way the whiskey runs during one turn, as in dist/flight.js

# Where things lie in the photograph, in its own points, traced by hand.
STREAM_LEFT = [(712, 62), (690, 100), (676, 130), (667, 170), (661, 200), (654, 232), (645, 265), (638, 300), (631, 335), (622, 370), (614, 410), (606, 450), (598, 492)]
STREAM_RIGHT = [(756, 100), (744, 116), (735, 135), (722, 170), (708, 205), (699, 235), (688, 262), (681, 290), (672, 330), (662, 370), (653, 400), (645, 440), (636, 480), (634, 500)]
BOTTLE = [(702, 0), (705, 30), (712, 62), (700, 84), (690, 100), (756, 102), (790, 102), (850, 92), (904, 79), (930, 88), (958, 106), (992, 114), (1024, 109), (1042, 92), (1078, 78), (1112, 58), (1162, 36), (1228, 12), (1246, 0)]
SURFACE = [(478, 476), (500, 456), (540, 440), (580, 446), (600, 492), (634, 502), (700, 498), (740, 480), (780, 459), (830, 446), (888, 428)]
FLOOR = [(892, 575), (862, 600), (780, 614), (690, 621), (600, 617), (530, 604), (486, 585)]
ICE = [(600, 496), (612, 346), (660, 325), (718, 309), (884, 355), (880, 440)]
MIDDLE, HALF = 684., 248.            # of the glass

y, x = np.mgrid[0:HIGH, 0:WIDE] + .5
soft = ndi.gaussian_filter
smooth = lambda t: np.clip(t, 0, 1) ** 2 * (3 - 2 * np.clip(t, 0, 1))
left = lambda rows: np.interp(rows, *zip(*[(b, a) for a, b in STREAM_LEFT]))
right = lambda rows: np.interp(rows, *zip(*[(b, a) for a, b in STREAM_RIGHT]))


def area(corners):
    image = Image.new('L', (WIDE * 2, HIGH * 2), 0)
    ImageDraw.Draw(image).polygon([(a * 2, b * 2) for a, b in corners], fill=255)
    return np.asarray(image.resize((WIDE, HIGH), Image.BOX)).astype(float) / 255


def glass_sides(rows):
    down = np.clip((rows - 250) / 440, 0, 1)
    return MIDDLE - HALF + 9 * down, MIDDLE + HALF - 10 * down


def enlarge(photo, model):
    """Four times larger, in tiles that overlap."""
    import ncnn
    net = ncnn.Net()
    net.load_param(model + '.param')
    net.load_model(model + '.bin')
    tile, edge = 128, 12
    source = np.pad(photo.astype('f4') / 255, ((edge, edge), (edge, edge), (0, 0)), 'reflect')
    large = np.zeros((HIGH * 4, WIDE * 4, 3), 'f4')
    for top in range(0, HIGH, tile):
        for begin in range(0, WIDE, tile):
            wide, high = min(tile, WIDE - begin), min(tile, HIGH - top)
            part = net.create_extractor()
            part.input('data', ncnn.Mat(source[top:top + high + 2 * edge, begin:begin + wide + 2 * edge].transpose(2, 0, 1).copy()))
            found = np.array(part.extract('output')[1]).transpose(1, 2, 0)
            large[top * 4:(top + high) * 4, begin * 4:(begin + wide) * 4] = found[edge * 4:(edge + high) * 4, edge * 4:(edge + wide) * 4]
    return (np.clip(large, 0, 1) * 255 + .5).astype('uint8')


def close_up(large):
    x0, y0, wide, high = WINDOW
    image = large[y0 * 4:(y0 + high) * 4, x0 * 4:(x0 + wide) * 4].astype('f4').copy()
    # The whiskey once more without the rim in front of it: what lies above and below the rim, turned over along the stream.
    # It goes to a dark corner, 210 points to the left and 190 up, a little larger than dist/flight.js reads it.
    top, bottom, begin, end, above, below = 217, 251, 634, 722, 226.5, 240.5
    b, a = np.mgrid[top * 4:bottom * 4, begin * 4:end * 4].astype(float)
    b, a = (b + .5) / 4, (a + .5) / 4
    share = (a - left(b)) / (right(b) - left(b))

    def look(rows):
        across = left(rows) + share * (right(rows) - left(rows))
        return np.stack([ndi.map_coordinates(image[..., c], [(rows - y0) * 4 - .5, (across - x0) * 4 - .5], order=1, mode='nearest') for c in range(3)], -1)
    inside = (b > above) & (b < below)
    mix = smooth((b - above) / (below - above))[..., None]
    clean = np.where(inside[..., None], look(np.where(inside, 2 * above - b, b)) * (1 - mix) + look(np.where(inside, 2 * below - b, b)) * mix, look(b))
    row, column = (top - 190 - y0) * 4, (begin - 210 - x0) * 4
    image[row:row + clean.shape[0], column:column + clean.shape[1]] = clean
    image = Image.fromarray(np.clip(image + .5, 0, 255).astype('uint8'))
    for name, times in (('order-pour-close', 3), ('order-pour-close-small', 2)):
        image.resize((wide * times, high * times), Image.LANCZOS).save(ASSETS / f'{name}.webp', quality=74, method=6)


def cut_out():
    stream, bottle = area(STREAM_LEFT + STREAM_RIGHT[::-1]), area(BOTTLE)
    begin, end = glass_sides(y)
    bend = lambda half: np.sqrt(np.clip(1 - ((x - MIDDLE) / half) ** 2, 0, 1))
    glass = ((x > begin) & (x < end) & (y > 230 + 17 * (1 - bend(HALF))) & (y < 688 + 38 * bend(HALF - 10))).astype(float)
    return stream, bottle, glass


def bar_behind(photo, stream, bottle, glass):
    """What the glass and the bottle hide is filled from both sides, row by row, with what lies beside them, turned over."""
    whole = np.maximum(np.maximum(stream, bottle), glass)
    blur = np.clip(soft(ndi.maximum_filter(whole, 17), 5), 0, 1)[..., None]
    filled, columns = photo.astype(float).copy(), np.arange(WIDE)

    def fill(row, begin, end, first, share):
        def turned(edge):
            at = np.abs(2 * edge - columns - .5)
            return filled_from[row][np.clip(np.where(at > WIDE - 1, 2 * (WIDE - 1) - at, at).astype(int), 0, WIDE - 1)]
        mix = smooth(((columns - begin) / (end - begin) - first) / share)[:, None]
        inside = (columns > begin) & (columns < end)
        filled[row, inside] = (turned(begin) * (1 - mix) + turned(end) * mix)[inside]
    filled_from = photo.astype(float)
    begin, end = glass_sides(y)
    for row in range(218, 745):
        fill(row, begin[row, 0] - 16, end[row, 0] + 16, .22, .56)
    above = np.maximum(stream, bottle) > .02
    for row in range(218):
        at = np.flatnonzero(above[row])
        fill(row, at[0] - 14., at[-1] + 15., .3, .5)
    even = np.stack([ndi.gaussian_filter1d(filled[..., c], 9., axis=0) for c in range(3)], -1)
    filled = np.where((y < 278)[..., None], even * blur + filled * (1 - blur), filled)
    filled = filled * (1 - blur) + np.stack([soft(filled[..., c], 3.2) for c in range(3)], -1) * blur
    Image.fromarray(np.clip(filled, 0, 255).astype('uint8')).resize((WIDE // 2, HIGH // 2), Image.LANCZOS).save(ASSETS / 'order-pour-behind.webp', quality=78, method=6)


def maps(stream, bottle, glass):
    cut = np.clip(soft(ndi.maximum_filter(np.maximum(np.maximum(stream, bottle), glass), 5), 1.6), 0, 1)
    whiskey = area(SURFACE + FLOOR)

    # In the stream it runs along both edges. A little beside the stream the way is still the same, only the mask ends at its edge.
    inner = area([(a + 1, b) for a, b in STREAM_LEFT] + [(a - 1, b) for a, b in STREAM_RIGHT[::-1]])
    falls = np.clip(soft(inner, 1.1), 0, 1) * np.clip((y - 72) / 30, 0, 1) * np.clip((500 - y) / 16, 0, 1)
    rows = np.arange(HIGH) + .5
    lean = [ndi.gaussian_filter1d(np.gradient(edge(rows)), 11, mode='nearest')[:, None] for edge in (left, right)]
    share = np.clip((x - left(rows)[:, None]) / (right(rows) - left(rows))[:, None], -.2, 1.2)
    slope = lean[0] * (1 - share) + lean[1] * share
    fall = np.stack([slope, np.ones_like(slope)]) * RUN / np.hypot(slope, 1)
    beside = np.clip(soft(ndi.maximum_filter(stream, 41), 9) * 1.5, 0, 1) * (1 - smooth((y - 478) / 44))

    # In the glass it turns in eddies around the place where the stream hits.
    drink = np.clip(soft(whiskey, 5) * 2 - 1, 0, 1)
    turn = sum(power * np.exp(-((x - a) ** 2 + ((y - b) * 1.35) ** 2) / (2 * size * size)) for a, b, size, power in [
        (560, 535, 46, -1), (690, 552, 52, 1), (812, 530, 48, -.8), (520, 480, 26, .6), (760, 590, 34, .5), (870, 500, 30, .5)])
    chance = soft(np.random.default_rng(4).standard_normal((HIGH, WIDE)), 21)
    turn = turn + .3 * chance / np.abs(chance[440:640, 480:900]).max()
    swirl = np.stack([np.gradient(turn, axis=0), -np.gradient(turn, axis=1)])
    swirl = np.clip(swirl / np.percentile(np.hypot(*swirl)[whiskey > .5], 92) * 9, -16, 16)
    swirl[1] += 15 * np.exp(-(((x - 616) / 22) ** 2 + ((y - 522) / 34) ** 2))
    way = fall * beside + swirl * (1 - beside)
    way *= np.clip(soft(ndi.maximum_filter(np.maximum(drink, stream), 61), 14), 0, 1)
    runs = np.clip(np.maximum(falls, drink * np.clip((y - 440) / 20, 0, 1)), 0, 1)

    # Through the empty part of the glass one sees the bar.
    full = np.maximum(np.maximum(area(ICE), whiskey), stream)
    empty = glass * (1 - np.clip(soft(full, 4) * 2.2, 0, 1)) * np.clip((y - 250) / 14, 0, 1) * np.clip((505 - y) / 40, 0, 1)
    empty = soft(np.where((y >= 236) & (y < 266), glass * (1 - np.clip(soft(stream, 2) * 3, 0, 1)), empty), 2)

    small = lambda part, times: np.asarray(Image.fromarray((part * 255).astype('f4')).resize((WIDE // times, HIGH // times), Image.BOX))
    sheet = np.zeros((1242, 950), 'f4')
    sheet[:414], sheet[414:828] = small(cut, 2), small(runs, 2)
    sheet[828:1035, :475], sheet[828:1035, 475:] = [small(np.clip(part / RUN * .5 + .5, 0, 1), 4) for part in way]
    sheet[1035:, :475] = small(empty, 4)
    Image.fromarray(np.clip(sheet + .5, 0, 255).astype('uint8')).save(ASSETS / 'order-pour-maps.webp', quality=92, method=6)


if __name__ == '__main__':
    photograph = np.asarray(Image.open(ASSETS / 'order-pour.webp').convert('RGB'))
    if len(sys.argv) > 2 and pathlib.Path(sys.argv[2]).exists():
        enlarged = np.asarray(Image.open(sys.argv[2]).convert('RGB'))
    else:
        enlarged = enlarge(photograph, sys.argv[1])
        if len(sys.argv) > 2:
            Image.fromarray(enlarged).save(sys.argv[2])
    close_up(enlarged)
    parts = cut_out()
    bar_behind(photograph, *parts)
    maps(*parts)
