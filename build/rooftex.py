import sys, os
import numpy as np
from PIL import Image
out = sys.argv[1]; rng = np.random.default_rng(11)
s = 1024; cols, rows = 6, 4      # textura cobre 1,0 m x 0,8 m aprox. (canal ~16 cm, fiada ~20 cm)
img = np.zeros((s, s, 3), np.float32); hgt = np.zeros((s, s), np.float32)
x = np.arange(s); y = np.arange(s)
cw, rh = s / cols, s / rows
for r in range(rows):
    for c in range(cols):
        base = np.array([0.66, 0.33, 0.20]) * rng.uniform(0.82, 1.12) + rng.normal(0, 0.03, 3)
        x0, x1 = int(c * cw), int((c + 1) * cw); y0, y1 = int(r * rh), int((r + 1) * rh)
        u = (x[x0:x1] - x0) / cw
        prof = np.sin(u * np.pi) ** 0.8          # canal arredondado
        v = (y[y0:y1] - y0) / rh
        lap = np.clip((1 - v) * 4, 0, 1)         # sombra da sobreposição
        hh = prof[None, :] * 0.8 + v[:, None] * 0.2
        shade = (0.55 + 0.45 * prof[None, :]) * (0.75 + 0.25 * (1 - lap[:, None] * 0.0)) * (0.7 + 0.3 * np.clip(v[:, None] * 3, 0, 1))
        img[y0:y1, x0:x1] = base * shade[..., None]
        hgt[y0:y1, x0:x1] = hh
noise = rng.normal(0, 0.025, (s, s, 1)); img = np.clip(img + noise, 0, 1)
Image.fromarray((img * 255).astype(np.uint8)).save(os.path.join(out, 'roof.jpg'), quality=85)
dx = (np.roll(hgt, -1, 1) - np.roll(hgt, 1, 1)) * 8; dy = (np.roll(hgt, -1, 0) - np.roll(hgt, 1, 0)) * 8
n = np.dstack([-dx, dy, np.ones_like(hgt)]); n /= np.linalg.norm(n, axis=2, keepdims=True)
Image.fromarray(((n * 0.5 + 0.5) * 255).astype(np.uint8)).save(os.path.join(out, 'roof_n.jpg'), quality=88)
print('ok')
