"""Camera finish for a render: lens bloom, gentle contrast, vignette, fine grain.  python grade.py in.png out.(png|jpg)"""
import sys
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, zoom

im = np.asarray(Image.open(sys.argv[1]).convert('RGB'), np.float32) / 255
h, w, _ = im.shape
k = 4
small = im[:h // k * k, :w // k * k].reshape(h // k, k, w // k, k, 3).mean((1, 3))
hot = small * np.clip((small.max(2, keepdims=True) - .72) / .28, 0, 1)
glow = sum(g * np.stack([gaussian_filter(hot[..., c], w / k * s) for c in range(3)], 2) for s, g in ((.0018, .30), (.007, .22), (.025, .16)))
glow = np.stack([zoom(glow[..., c], (h / glow.shape[0], w / glow.shape[1]), order=1) for c in range(3)], 2)
im = 1 - (1 - np.clip(im, 0, 1)) * (1 - np.clip(glow, 0, 1))
im = im + .10 * (im * im * (3 - 2 * im) - im)
y, x = np.mgrid[-1:1:h * 1j, -1:1:w * 1j]
im *= (1 - .16 * np.clip((x * x + y * y) / 2, 0, 1) ** 1.5)[..., None]
im += np.random.default_rng(1).normal(0, .0045, (h, w, 1))
Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8)).save(sys.argv[2], quality=94, subsampling=0)
