import sys, os
import numpy as np
from PIL import Image, ImageFilter
src, out = sys.argv[1], sys.argv[2]
for n in ['leaf_bop', 'leaf_fig']:
    im = Image.open(os.path.join(src, n + '.png')).convert('RGB')
    a = np.asarray(im).astype(np.float32) / 255
    d = 1 - a.min(2)                     # distance from white
    sat = a.max(2) - a.min(2)
    m = np.clip((np.maximum(d - 0.12, 0) * 6) + sat * 4 - 0.2, 0, 1)
    al = Image.fromarray((m * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.8))
    rgba = im.copy(); rgba.putalpha(al)
    bb = al.point(lambda v: 255 if v > 128 else 0).getbbox()
    rgba = rgba.crop(bb)
    rgba.thumbnail((512, 1024))
    # bleed colour into transparent area to avoid white fringes
    arr = np.asarray(rgba).astype(np.float32)
    col = arr[..., :3][arr[..., 3] > 200].mean(0)
    mask = arr[..., 3:4] / 255
    arr[..., :3] = arr[..., :3] * mask + col * (1 - mask)
    Image.fromarray(arr.astype(np.uint8), 'RGBA').save(os.path.join(out, n + '.png'))
    print(n, rgba.size)
# plaster normal map (wall / ceiling)
rng = np.random.default_rng(3); s = 512
n1 = np.asarray(Image.fromarray((rng.random((s // 4, s // 4)) * 255).astype(np.uint8)).resize((s, s), Image.BICUBIC)).astype(np.float32) / 255
n2 = rng.random((s, s)).astype(np.float32)
g = n1 * 0.7 + np.asarray(Image.fromarray((n2 * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2))).astype(np.float32) / 255 * 0.3
dx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * 1.5
dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * 1.5
nn = np.dstack([-dx, dy, np.ones_like(g) * 0.5]); nn /= np.linalg.norm(nn, axis=2, keepdims=True)
Image.fromarray(((nn * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(out, 'plaster_n.jpg'), quality=88)
print('ok')
