"""Make transparent broadcast logos from brand/source (sources stay untouched).
Flood-fills the near-white background from the image edges, so the logo's own white outline is kept."""
import sys
from collections import deque
from PIL import Image

def cutout(src, dst, width, tol=34):
    im = Image.open(src).convert('RGBA')
    w, h = im.size
    px = im.load()
    seen = bytearray(w * h)
    q = deque()
    for x in range(w):
        q.append((x, 0)); q.append((x, h - 1))
    for y in range(h):
        q.append((0, y)); q.append((w - 1, y))
    white = lambda p: p[0] > 255 - tol and p[1] > 255 - tol and p[2] > 255 - tol
    while q:
        x, y = q.popleft()
        i = y * w + x
        if seen[i]:
            continue
        seen[i] = 1
        p = px[x, y]
        if not white(p):
            continue
        px[x, y] = (255, 255, 255, 0)
        if x > 0: q.append((x - 1, y))
        if x < w - 1: q.append((x + 1, y))
        if y > 0: q.append((x, y - 1))
        if y < h - 1: q.append((x, y + 1))
    bbox = im.getbbox()
    im = im.crop(bbox)
    r = width / im.size[0]
    im = im.resize((width, round(im.size[1] * r)), Image.LANCZOS)
    im.save(dst, 'WEBP', quality=88, method=6)
    print(dst, im.size)

if __name__ == '__main__':
    cutout('brand/source/tog-logo-3d.webp', 'brand/processed/logo.webp', 640)
