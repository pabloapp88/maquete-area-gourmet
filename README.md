# Maquete da área gourmet

Maquete 3D interativa da reforma da área gourmet (Picos-PI), com acabamentos, sol real, render por quadro, modo Andar e modo Editar.

- Site: pasta `docs/` (publicada pelo GitHub Pages).
- Código da maquete: `build/src/maquete.js` (three.js). Para gerar `docs/maquete.js`:
  `cd build && npm install && npx esbuild src/maquete.js --bundle --format=esm --minify --outfile=../docs/maquete.js`
- Texturas procedurais: `build/maketex.py`, `build/leaftex.py`, `build/rooftex.py`.
