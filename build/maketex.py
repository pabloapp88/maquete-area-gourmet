import sys, os
import numpy as np
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
os.makedirs(out, exist_ok=True)
rng = np.random.default_rng(7)

def load(n, s=1024):
    return np.asarray(Image.open(os.path.join(src, n)).convert('RGB').resize((s, s), Image.LANCZOS)).astype(np.float32) / 255

def seamless(a):
    h, w, _ = a.shape
    b = np.roll(a, (h // 2, w // 2), (0, 1))
    y = np.abs(np.linspace(-1, 1, h))[:, None]
    x = np.abs(np.linspace(-1, 1, w))[None, :]
    m = np.clip(np.maximum(x, y) * 1.6 - 0.6, 0, 1)[..., None]  # 1 near edges -> use b
    return a * (1 - m) + b * m

def save(a, n, q=86):
    Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).save(os.path.join(out, n), quality=q)

def normal(a, strength=2.0, blur=1):
    g = a.mean(2) if a.ndim == 3 else a
    g = np.asarray(Image.fromarray((g * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(blur))).astype(np.float32) / 255
    dx = (np.roll(g, -1, 1) - np.roll(g, 1, 1)) * strength
    dy = (np.roll(g, -1, 0) - np.roll(g, 1, 0)) * strength
    n = np.dstack([-dx, dy, np.ones_like(g) * 0.5])
    n /= np.linalg.norm(n, axis=2, keepdims=True)
    return n * 0.5 + 0.5

# wood, stone, concrete: seamless + normals
wood = seamless(load('wood.png')); save(wood, 'wood.jpg')
stone = seamless(load('stone.png')); save(stone, 'stone.jpg'); save(normal(stone, 6, 1.5), 'stone_n.jpg')
conc = seamless(load('concrete.png')); save(conc, 'concrete.jpg')

# porcelain 80x80: one tile with grout border
p = seamless(load('porc.png'))
p = p * 0.9 + 0.08
g = 5
p[:g, :] = p[-g:, :] = 0.62
p[:, :g] = p[:, -g:] = 0.62
save(p, 'porc.jpg')

# rattan with alpha from brightness of holes
r = Image.open(os.path.join(src, 'rattan.png')).convert('RGB').resize((512, 512), Image.LANCZOS)
ra = np.asarray(r).astype(np.float32) / 255
lum = ra.mean(2)
alpha = np.clip((0.93 - lum) * 12, 0, 1)
rgba = np.dstack([ra, alpha])
Image.fromarray((rgba * 255).astype(np.uint8), 'RGBA').save(os.path.join(out, 'rattan.png'))

# granite: black with speckles, procedural
s = 1024
base = np.full((s, s), 0.055, np.float32)
noise = rng.random((s, s)).astype(np.float32)
blob = np.asarray(Image.fromarray((rng.random((s // 8, s // 8)) * 255).astype(np.uint8)).resize((s, s), Image.BICUBIC)).astype(np.float32) / 255
base += (blob - 0.5) * 0.04
spk = (noise > 0.985) * rng.uniform(0.25, 0.6, (s, s))
spk2 = np.asarray(Image.fromarray((spk * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(0.7))).astype(np.float32) / 255
grain = (noise > 0.94) * 0.05
gr = np.clip(base + spk2 * 1.6 + grain, 0, 1)
save(np.dstack([gr, gr, gr * 1.03]), 'granite.jpg')

# 10x30 wall tiles (vertical stack), three colors: texture covers 0.6m x 0.6m => 6 x 2 tiles
for name, col in [('tile_off', (0.93, 0.91, 0.86)), ('tile_salvia', (0.60, 0.65, 0.56)), ('tile_terra', (0.72, 0.42, 0.30))]:
    t = np.ones((1024, 1024, 3), np.float32) * np.array(col, np.float32)
    var = np.asarray(Image.fromarray((rng.random((64, 64)) * 255).astype(np.uint8)).resize((1024, 1024), Image.BICUBIC)).astype(np.float32) / 255
    t *= (0.96 + var[..., None] * 0.08)
    tw, th = 1024 // 6, 1024 // 2
    for i in range(6):
        for j in range(2):
            t[j * th:(j + 1) * th, i * tw:(i + 1) * tw] *= rng.uniform(0.97, 1.03)
    for i in range(7):
        x = min(i * tw, 1023); t[:, max(0, x - 3):x + 3] = 0.8 * np.array(col) + 0.15
    for j in range(3):
        y = min(j * th, 1023); t[max(0, y - 3):y + 3, :] = 0.8 * np.array(col) + 0.15
    save(t, name + '.jpg')
print('ok', sorted(os.listdir(out)))
