"""Eight pictures of shops, seen straight on through their windows, as one sheet of two by four for the glass at the street.

  python tools/surfaces/shops.py shop0.png ... shop7.png assets/city/shops.webp

INSIDE cuts away the frame of the window: left, top, right and bottom as parts of the picture. Order: js/city-shaders.js.
"""
import sys
from PIL import Image, ImageEnhance

INSIDE = [(.117, .083, .892, .89), (.133, .065, .887, .89), (.125, .042, .842, .89), (.042, .068, .958, .929),
          (.092, .015, .88, .944), (.183, .095, .847, .884), (.058, .077, .917, .884), (.07, .181, .93, .864)]
LEVEL = [1, .95, 1, 1.15, .62, 1, .66, 1.5]   # the white ones would outshine the street
W, H = 512, 320

if __name__ == '__main__':
    *files, out = sys.argv[1:]
    sheet = Image.new('RGB', (W * 2, H * 4))
    for i, (file, (l, t, r, b)) in enumerate(zip(files, INSIDE, strict=True)):
        im = Image.open(file).convert('RGB'); w, h = im.size
        sheet.paste(ImageEnhance.Brightness(im.crop((int(l * w), int(t * h), int(r * w), int(b * h))).resize((W, H), Image.LANCZOS)).enhance(LEVEL[i]), (W * (i % 2), H * (i // 2)))
    sheet.save(out, quality=74, method=6)
