"""Packs three pictures of surfaces into the one small texture that the city's walls, roads and pavements share.

  python tools/surfaces/pack.py brick.png asphalt.png concrete.png assets/city/surfaces.webp

Red is brick, green asphalt (the finest, and WebP keeps green best), blue concrete. Every channel is grey around the
middle: js/city-shaders.js multiplies the colour of the material with it, and reads it as height for the relief.
"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter

SIZE = 1024


def grey(path): return np.asarray(Image.open(path).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS), np.float32) / 255


def even(a, sigma, spread):
    """Without the slow changes of light, so that repeats do not show; the middle at .5."""
    a = a - gaussian_filter(a, sigma, mode='wrap'); return np.clip(.5 + a / a.std() * spread, 0, 1)


def seamless(a, edge=.14):
    """Lays the picture, shifted by half, over its own edges: there the shifted one has its unbroken middle."""
    x = np.abs(np.linspace(-1, 1, SIZE)); near = np.clip((np.maximum(x[:, None], x[None]) - (1 - 2 * edge)) / (2 * edge), 0, 1)
    near = near * near * (3 - 2 * near); shifted = np.roll(a, (SIZE // 2, SIZE // 2), (0, 1))
    # the shifted picture has its own seam in a cross through the middle; near the edges that only matters where the cross meets them
    cross = np.clip((.16 - np.minimum(x[:, None], x[None])) / .1, 0, 1); other = np.roll(a[::-1, ::-1], (SIZE // 4, SIZE // 4), (0, 1))
    return a * (1 - near) + (shifted * (1 - cross) + other * cross) * near


def brick(rgb):
    """Bricks keep their shades; the joints, which are bright and grey in the picture, lie deep and dark."""
    red = rgb[..., 0] - rgb[..., 2]; face = np.clip((gaussian_filter(red, 1, mode='wrap') - .10) / .10, 0, 1)
    tone = rgb.mean(2); tone = .62 + (tone - tone[face > .9].mean()) * 1.1
    return np.clip(face * tone + (1 - face) * .22, 0, 1)


if __name__ == '__main__':
    b, a, c, out = sys.argv[1:]
    maps = [brick(grey(b)), even(seamless(grey(a).mean(2)), 60, .15), even(seamless(grey(c).mean(2)), 110, .13)]
    Image.fromarray((np.stack(maps, 2) * 255 + .5).astype(np.uint8)).save(out, quality=72, method=6)
