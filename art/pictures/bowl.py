# Sends light rays through a glass of wine, so that one sees through the drink what a photographer would see: the room behind it,
# upside down, dark at the edges and bright where the light gathers. Lengths are in pixels of the picture, y points up,
# z towards the camera. The origin lies on the axis of the glass, level with the wine.
import math
import numpy as np
from numba import njit, prange

GLASS, WINE = 1.52, 1.345
INDEX = (1., GLASS, WINE, 1.)   # air, glass, wine, the air above the wine


@njit
def look(table, step, left, low, x, y, c):
    """One colour of the wall at one place."""
    h, w = table.shape[0], table.shape[1]
    u, v = min(max((x - left) / step, 0.), w - 1.001), min(max((y - low) / step, 0.), h - 1.001)
    i, j = int(u), int(v)
    a, b = u - i, v - j
    return (table[j, i, c] * (1 - a) + table[j, i + 1, c] * a) * (1 - b) + (table[j + 1, i, c] * (1 - a) + table[j + 1, i + 1, c] * a) * b


@njit
def width(profile, y):
    """Half the width of the glass at this height. The profile begins 20 pixels above the wine and holds a value for every pixel."""
    d, n = 20. - y, profile.shape[0]
    if d <= 0: return profile[0]
    if d >= n - 1: return profile[n - 1]
    i = int(d)
    return profile[i] + (profile[i + 1] - profile[i]) * (d - i)


@njit
def medium(x, y, z, outer, inner):
    r = math.sqrt(x * x + z * z)
    if r >= width(outer, y): return 0
    if r >= width(inner, y): return 1
    return 2 if y < 0 else 3


@njit
def bend(dx, dy, dz, nx, ny, nz, ratio):
    """The direction behind a surface and the share of light that comes through. Below 0 all of it is thrown back."""
    c = -(dx * nx + dy * ny + dz * nz)
    k = 1 - ratio * ratio * (1 - c * c)
    if k <= 0: return dx + 2 * c * nx, dy + 2 * c * ny, dz + 2 * c * nz, -1.
    t = math.sqrt(k)
    a, b, m = (ratio * c - t) / (ratio * c + t), (c - ratio * t) / (c + ratio * t), ratio * c - t
    return ratio * dx + m * nx, ratio * dy + m * ny, ratio * dz + m * nz, 1 - (a * a + b * b) / 2


@njit
def ray(px, py, eye_y, distance, outer, inner):
    """Follows one ray. Gives back where it leaves the glass, its direction, the light that is left, its way through the wine."""
    dx, dy, dz = px, py - eye_y, -distance
    one = math.sqrt(dx * dx + dy * dy + dz * dz)
    dx, dy, dz = dx / one, dy / one, dz / one
    x, y, z = dx * (distance - 175), eye_y + dy * (distance - 175), distance + dz * (distance - 175)
    now, light, path, wet = 0, 1., 0., False
    for turn in range(16):
        far, here = 0., now
        while far < 600:
            far += 1.
            here = medium(x + dx * far, y + dy * far, z + dz * far, outer, inner)
            if here != now: break
        if here == now: break
        a, b = far - 1., far
        for _ in range(14):
            m = (a + b) / 2
            if medium(x + dx * m, y + dy * m, z + dz * m, outer, inner) == now: a = m
            else: b = m
        qx, qy, qz = x + dx * b, y + dy * b, z + dz * b
        here = medium(qx, qy, qz, outer, inner)
        if turn == 0 and qy >= 0: break      # the empty glass above the wine
        if now == 2: path += b
        if now + here == 5: nx, ny, nz = 0., 1., 0.
        else:
            side = outer if now == 0 or here == 0 else inner
            r = math.sqrt(qx * qx + qz * qz) + 1e-9
            slope = (width(side, qy + .8) - width(side, qy - .8)) / 1.6
            one = math.sqrt(1 + slope * slope)
            nx, ny, nz = qx / r / one, -slope / one, qz / r / one
        if dx * nx + dy * ny + dz * nz > 0: nx, ny, nz = -nx, -ny, -nz
        dx, dy, dz, through = bend(dx, dy, dz, nx, ny, nz, INDEX[now] / INDEX[here])
        one = math.sqrt(dx * dx + dy * dy + dz * dz)
        dx, dy, dz = dx / one, dy / one, dz / one
        off = .01 if through < 0 else -.01   # just off the surface, on the side where the ray goes on
        x, y, z = qx + nx * off, qy + ny * off, qz + nz * off
        if through >= 0: light, now = light * through, here
        if now == 2: wet = True
        if now == 0 or now == 3: break
    return x, y, z, dx, dy, dz, light, path, wet


@njit(parallel=True)
def trace(columns, lines, count, axis, level, horizon, distance, outer, inner, wall, step, left, low, back, floor, ground, swallow):
    """What one sees through every pixel, and how much of the pixel is wine."""
    h, w = len(lines), len(columns)
    seen, share = np.zeros((h, w, 3)), np.zeros((h, w))
    for row in prange(h):
        for col in range(w):
            for s in range(count * count):
                px = columns[col] + (s % count + .5) / count - axis
                py = level - lines[row] - (s // count + .5) / count
                x, y, z, dx, dy, dz, light, path, wet = ray(px, py, level - horizon, distance, outer, inner)
                if not wet: continue
                share[row, col] += 1
                t = (-back - z) / dz if dz < -1e-3 else -1.
                for c in range(3):
                    # Out into the room: the wall behind, the table below, or the dark on the side of the camera
                    if t > 0 and y + dy * t > floor: v = look(wall, step, left, low, x + dx * t, y + dy * t, c)
                    elif dy < 0: v = ground[c] * (1. if t > 0 else .5)
                    else: v = ground[c] * .25
                    seen[row, col, c] += v * light * math.exp(-swallow[c] * path)
            for c in range(3): seen[row, col, c] /= max(share[row, col], 1.)
            share[row, col] /= count * count
    return seen, share


@njit
def drop(n, count, cx, cy, r, x0, y0, wall, step, left, low, back, floor, ground, swallow):
    """A falling drop, a ball of wine, on n by n pixels. Its middle is at cx, cy there, and at x0, y0 in the room."""
    seen = np.zeros((n, n, 3))
    for row in range(n * count):
        for col in range(n * count):
            x, y = ((col + .5) / count - cx) / r, (cy - (row + .5) / count) / r
            if x * x + y * y > .998: continue
            z = math.sqrt(1 - x * x - y * y)
            dx, dy, dz, one = bend(0., 0., -1., x, y, z, 1 / WINE)
            far = -2 * (dx * x + dy * y + dz * z)
            mx, my, mz = x + dx * far, y + dy * far, z + dz * far
            dx, dy, dz, two = bend(dx, dy, dz, -mx, -my, -mz, WINE)
            t = back / -dz if dz < -1e-3 else -1.
            for c in range(3):
                v = look(wall, step, left, low, x0 + dx * t, y0 + dy * t, c) if t > 0 and y0 + dy * t > floor else ground[c]
                seen[row // count, col // count, c] += v * one * max(two, 0.) * math.exp(-swallow[c] * far * r) / (count * count)
    return seen
