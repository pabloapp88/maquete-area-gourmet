import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { RoundedBoxGeometry } from 'three/examples/jsm/geometries/RoundedBoxGeometry.js';
import { WebGLPathTracer } from 'three-gpu-pathtracer';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

// ---------- medidas (m) a partir da planta: x = largura, z = profundidade, y = altura
const W = 6.55, D = 3.75, H = 2.70, LOTW = 9.70, PATIO = 8.23, T = 0.15;   // PATIO: fundo da casa principal (quintal até aqui)
// corredores laterais de 1,00 m ao lado da casa principal; portão P01 1,00 × 2,10 no muro da churrasqueira
// lote 10,00 × 30,00 m (medidas externas dos muros): gourmet + quintal 8,23 | casa 15,50 | área da frente 5,97 (prancha 09)
const COR = 1.0, HD = 15.5, FY = 5.97, PG0 = D + 1.0, PG1 = D + 2.0;
const LOW = matchMedia('(pointer: coarse)').matches || Math.min(screen.width, screen.height) < 700;

export function start(el, ui) {
	const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
	renderer.setPixelRatio(Math.min(devicePixelRatio, LOW ? 1.25 : 2));
	renderer.toneMapping = THREE.ACESFilmicToneMapping;
	renderer.toneMappingExposure = 1.0;
	renderer.shadowMap.enabled = true;
	renderer.shadowMap.type = THREE.PCFSoftShadowMap;
	renderer.shadowMap.autoUpdate = false;   // sombras só são recalculadas quando algo muda (sol, luzes, itens), não a cada giro de câmera
	let shadowDirty = true;
	el.appendChild(renderer.domElement);

	const scene = new THREE.Scene();
	const camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
	const controls = new OrbitControls(camera, renderer.domElement);
	controls.enableDamping = true; controls.dampingFactor = 0.12; controls.rotateSpeed = 0.6; controls.zoomSpeed = 0.8; controls.zoomToCursor = true; controls.screenSpacePanning = true;
	controls.maxPolarAngle = Math.PI * 0.495;
	controls.minDistance = 0.5;
	controls.maxDistance = 25;

	// ---------- texturas
	const loader = new THREE.TextureLoader();
	const tex = (n, rep = 1, srgb = true) => {
		const t = loader.load('tex/' + n, () => { dirty(); });
		t.wrapS = t.wrapT = THREE.RepeatWrapping;
		t.anisotropy = LOW ? 4 : 8;
		if (srgb) t.colorSpace = THREE.SRGBColorSpace;
		t.repeat.set(rep, rep);
		return t;
	};
	const T_ = {
		wood: tex('wood.jpg'), stone: tex('stone.jpg'), stoneN: tex('stone_n.jpg', 1, false),
		porc: tex('porc.jpg'), granite: tex('granite.jpg'), bahia: tex('bahia.jpg'), conc: tex('concrete.jpg'),
		rattan: tex('rattan.png'),
		tile_off: tex('tile_off.jpg'), tile_salvia: tex('tile_salvia.jpg'), tile_terra: tex('tile_terra.jpg'),
		leafB: tex('leaf_bop.png'), leafF: tex('leaf_fig.png'), plaster: tex('plaster_n.jpg', 1, false)
	};
	for (const t of [T_.leafB, T_.leafF]) { t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping; }
	const PN = new THREE.Vector2(0.25, 0.25);

	// ---------- materiais
	const std = (o) => new THREE.MeshStandardMaterial(o);
	const phys = (o) => new THREE.MeshPhysicalMaterial(o);
	const M = {
		porc: phys({ map: T_.porc, roughness: 0.28, clearcoat: 0.25, clearcoatRoughness: 0.2 }),
		conc: std({ map: T_.conc, roughness: 0.9 }),
		white: std({ color: 0xeef0ee, roughness: 0.92, normalMap: T_.plaster, normalScale: PN }),
		ceil: std({ color: 0xf7f7f5, roughness: 0.95, normalMap: T_.plaster, normalScale: PN }),
		bala: std({ color: 0xe5d8c4, roughness: 0.92, normalMap: T_.plaster, normalScale: PN }),
		leafB: std({ map: T_.leafB, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55 }),
		leafF: phys({ map: T_.leafF, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.35, clearcoat: 0.3 }),
		ceramic: std({ color: 0xf2efe8, roughness: 0.35 }),
		bottle: phys({ color: 0x5a6b2a, roughness: 0.1, transmission: 0.6, thickness: 0.02 }),
		book1: std({ color: 0x2f4a5a, roughness: 0.8 }), book2: std({ color: 0xc9b79a, roughness: 0.8 }),
		linen: std({ color: 0xbfae94, roughness: 1 }),
		stone: std({ map: T_.stone, normalMap: T_.stoneN, normalScale: new THREE.Vector2(1.2, 1.2), roughness: 0.85 }),
		bahia: phys({ map: T_.bahia, roughness: 0.4, clearcoat: 0.2, clearcoatRoughness: 0.4 }),   // granito bege bahia escovado
		granite: phys({ map: T_.granite, roughness: 0.35, clearcoat: 0.3, clearcoatRoughness: 0.35 }),
		freijo: std({ map: T_.wood, roughness: 0.55 }),
		cab: std({ color: 0xd9d2c5, roughness: 0.75 }),
		tile: phys({ map: T_.tile_off, roughness: 0.25, clearcoat: 0.6, clearcoatRoughness: 0.1 }),
		steel: std({ color: 0xc8c8c8, metalness: 1, roughness: 0.28 }),
		black: std({ color: 0x151515, roughness: 0.45, metalness: 0.3 }),
		glass: phys({ color: 0x111111, roughness: 0.05, metalness: 0, clearcoat: 1 }),
		soot: std({ color: 0x0c0b0a, roughness: 1 }),
		tableWood: std({ map: T_.wood, color: 0xd9b48a, roughness: 0.5 }),
		chairWood: std({ map: T_.wood, color: 0xa8794f, roughness: 0.55 }),
		rattan: std({ map: T_.rattan, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.8 }),
		fabric: std({ color: 0xe3dccf, roughness: 1 }),
		fabric2: std({ color: 0xcfc6b6, roughness: 1 }),
		door: std({ color: 0xf4f4f2, roughness: 0.6 }),
		pot: std({ color: 0xa9a6a0, roughness: 0.95 }),
		soil: std({ color: 0x3b2a1e, roughness: 1 }),
		leaf: std({ color: 0x3f6b2c, roughness: 0.55, side: THREE.DoubleSide }),
		leaf2: std({ color: 0x55803a, roughness: 0.5, side: THREE.DoubleSide }),
		stem: std({ color: 0x5b6b3a, roughness: 0.7 }),
		trunk: std({ color: 0x6b4a33, roughness: 0.9 }),
		grass: std({ color: 0x5e7a3c, roughness: 1 }),
		led: std({ color: 0xffffff, emissive: 0xffc98a, emissiveIntensity: 0 }),
		lamp: std({ color: 0x1a1a1a, map: T_.rattan, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.9 }),
		bulb: std({ color: 0xffffff, emissive: 0xffc27a, emissiveIntensity: 0 })
	};

	// ---------- mapeamento de UV em escala real (caixa)
	function boxUV(geo, s = 1) {
		const p = geo.attributes.position, n = geo.attributes.normal, uv = geo.attributes.uv;
		for (let i = 0; i < p.count; i++) {
			const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
			const ax = Math.abs(n.getX(i)), ay = Math.abs(n.getY(i)), az = Math.abs(n.getZ(i));
			if (ay >= ax && ay >= az) uv.setXY(i, x / s, z / s);
			else if (ax >= az) uv.setXY(i, z / s, y / s);
			else uv.setXY(i, x / s, y / s);
		}
		uv.needsUpdate = true;
		return geo;
	}
	const root = new THREE.Group(); scene.add(root);
	const cutaway = []; // some ao ativar "corte"
	// caixa por limites (x0,x1,y0,y1,z0,z1)
	function box(x0, x1, y0, y1, z0, z1, mat, s = 1, parent = root) {
		const g = boxUV(new THREE.BoxGeometry(x1 - x0, y1 - y0, z1 - z0), s);
		g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
		const m = new THREE.Mesh(g, mat);
		m.castShadow = m.receiveShadow = true;
		parent.add(m);
		return m;
	}
	function rbox(w, h, d, r, mat, x, y, z, parent = root) {
		const m = new THREE.Mesh(new RoundedBoxGeometry(w, h, d, 3, r), mat);
		m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
	}
	function cyl(r0, r1, h, mat, x, y, z, seg = 24, parent = root) {
		const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, h, seg), mat);
		m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; parent.add(m); return m;
	}

	const houseG = new THREE.Group(); houseG.visible = false; root.add(houseG);   // casa principal, corredores e muros do fundo: ocultos por padrão
	// ---------- pisos
	// porcelanato 80x80: uma textura = uma placa
	const fl = box(0, W, -0.02, 0, 0, D, M.porc, 0.8);
	box(0, LOTW, -0.03, -0.01, D, PATIO, M.conc, 2);
	box(0, COR, -0.03, -0.01, PATIO, PATIO + HD, M.conc, 2, houseG);                 // corredor esquerdo 1,00 m
	box(LOTW - COR, LOTW, -0.03, -0.01, PATIO, PATIO + HD - 5.2, M.conc, 2, houseG);       // corredor direito 1,00 m
	const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), M.grass);
	ground.rotation.x = -Math.PI / 2; ground.position.y = -0.04; ground.receiveShadow = true; root.add(ground);
	// faixas de grama no quintal
	for (const z of [4.9, 5.9]) box(0, LOTW, -0.012, -0.004, z, z + 0.08, M.grass);

	// ---------- paredes
	box(-T, LOTW + T, 0, H, -T, 0, M.white);                  // fundo
	box(-T, 0, 0, H, 0, D + 0.5, M.white);                    // esquerda (gourmet)
	box(-T, 0, 0, 2.2, D + 0.5, PG0, M.bala);                 // muro esquerdo, com vão do portão
	box(-T, 0, 0, 2.2, PG1, PATIO, M.bala); box(-T, 0, 0, 2.2, PATIO, PATIO + HD + FY, M.bala, 1, houseG);
	box(-T, 0, 2.12, 2.2, PG0, PG1, M.bala);
	box(LOTW, LOTW + T, 0, 2.2, D, PATIO, M.bala); box(LOTW, LOTW + T, 0, 2.2, PATIO, PATIO + HD + FY, M.bala, 1, houseG);        // muro direito
	// portão P01: porta de giro de alumínio, folha com venezianas horizontais, dobradiça no lado da gourmet
	const gateFrame = std({ color: 0xf2f2f0, roughness: 0.35, metalness: 0.4 });
	const slat = std({ color: 0x2b2d30, roughness: 0.4, metalness: 0.6 });
	box(-T, 0, 2.1, 2.14, PG0, PG1, gateFrame);                                          // batentes
	box(-T, 0, 0, 2.14, PG0, PG0 + 0.04, gateFrame); box(-T, 0, 0, 2.14, PG1 - 0.04, PG1, gateFrame);
	const gate = new THREE.Group(); gate.position.set(-0.03, 0, PG0 + 0.045); root.add(gate);
	const GW = PG1 - PG0 - 0.09;
	box(0, 0.06, 0.02, 2.09, -0.025, 0.025, gateFrame, 1, gate); box(GW - 0.06, GW, 0.02, 2.09, -0.025, 0.025, gateFrame, 1, gate);
	box(0.06, GW - 0.06, 0.02, 0.12, -0.025, 0.025, gateFrame, 1, gate); box(0.06, GW - 0.06, 1.99, 2.09, -0.025, 0.025, gateFrame, 1, gate);
	for (let y = 0.15; y < 1.96; y += 0.055) box(0.06, GW - 0.06, y, y + 0.035, -0.012, 0.012, slat, 1, gate);
	for (const zz of [1, -1]) { box(GW - 0.16, GW - 0.08, 1.0, 1.02, zz * 0.025, zz * 0.055, M.black, 1, gate); box(GW - 0.1, GW - 0.08, 0.98, 1.04, zz * 0.025, zz * 0.045, M.black, 1, gate); }
	const gateSt = { want: 0, v: 0 };
	const setGateAng = () => { gate.rotation.y = -Math.PI / 2 + gateSt.v * 1.45; };
	setGateAng();
	box(-T, 0, -0.02, 0, PG0, PG1, M.black);                                             // soleira
	// ---------- anexo (planta baixa 04/19): lavabo 1,44 × 1,65 e depósito 1,40 × 1,65 ao fundo, lavanderia 3,00 × 1,80 à frente
	const AX = W, AI = W + T, XD = 8.15, XD1 = 8.27, ZL = 1.65, ZL1 = 1.80, XR = LOTW, ZF = D - T;
	box(AI, XR, -0.02, 0, 0, ZF, M.porc, 0.8);                                                   // piso do anexo
	// parede da gourmet com a porta do lavabo (P02 0,70 × 2,10, junto ao fundo)
	const LD0 = 0.05, LD1 = 0.75;
	box(AX, AI, 0, H, LD1, D, M.white); box(AX, AI, 2.1, H, 0, LD1, M.white);
	// parede direita (divisa) com as portas do depósito e da lavanderia
	const DD0 = 0.9, DD1 = 1.6, LV0 = 2.75, LV1 = 3.45;
	box(XR, XR + T, 0, H, 0, D, M.white);                                             // divisa: sem portas
	const FD0 = 8.6, FD1 = 9.3, DP0 = 8.85, DP1 = 9.55;   // porta da lavanderia (frente) e do depósito (pela lavanderia)
	// frente do anexo com a janela J01 (1,20 × 1,10, peitoril 1,00)
	const J0 = 7.2, J1 = 8.4;
	box(AI, J0, 0, H, ZF, D, M.white); box(J1, FD0, 0, H, ZF, D, M.white); box(FD1, XR, 0, H, ZF, D, M.white); box(FD0, FD1, 2.1, H, ZF, D, M.white); box(J0, J1, 0, 1.0, ZF, D, M.white); box(J0, J1, 2.1, H, ZF, D, M.white);
	const jGlass = phys({ color: 0xcfe3ea, roughness: 0.05, transparent: true, opacity: 0.25 });
	box(J0, J1, 1.0, 2.1, D - 0.07, D - 0.06, jGlass).castShadow = false;
	for (const [a, b, c, d] of [[J0, J1, 1.0, 1.03], [J0, J1, 2.07, 2.1], [J0, J0 + 0.03, 1.0, 2.1], [J1 - 0.03, J1, 1.0, 2.1], [7.785, 7.815, 1.0, 2.1]]) box(a, b, c, d, D - 0.09, D - 0.04, M.black);
	// paredes internas
	box(XD, XD1, 0, H, 0, ZL, M.white);                       // lavabo | depósito
	box(AI, DP0, 0, H, ZL, ZL1, M.white); box(DP1, XR, 0, H, ZL, ZL1, M.white); box(DP0, DP1, 2.1, H, ZL, ZL1, M.white);   // fundo | lavanderia
	cutaway.push(box(AX, XR + T, H - 0.01, H + 0.1, 0, D, M.ceil));
	// alizares das portas
	const ali = (x0, x1, z0, z1) => { box(x0, x1, 2.1, 2.16, z0 - 0.06, z1 + 0.06, M.door); box(x0, x1, 0, 2.16, z0 - 0.06, z0, M.door); box(x0, x1, 0, 2.16, z1, z1 + 0.06, M.door); };
	ali(AX - 0.015, AI + 0.015, LD0, LD1); 
	// folhas das portas, entreabertas para dentro
	function doorLeaf(x, z, ry) {
		const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; root.add(g);
		box(0, 0.7, 0, 2.1, -0.018, 0.018, M.door, 1, g);
		box(0.58, 0.66, 1.0, 1.02, 0.018, 0.045, M.black, 1, g); box(0.58, 0.66, 1.0, 1.02, -0.045, -0.018, M.black, 1, g);
	}
	doorLeaf(AI, LD0, -Math.PI / 2 + 1.25);
	doorLeaf(FD1, ZF, Math.PI - 1.2);                     // lavanderia, abre para dentro
	doorLeaf(DP0, ZL1, -1.2);                             // depósito, abre para a lavanderia
	const aliX = (x0, x1, z0, z1) => { box(x0 - 0.06, x1 + 0.06, 2.1, 2.16, z0, z1, M.door); box(x0 - 0.06, x0, 0, 2.16, z0, z1, M.door); box(x1, x1 + 0.06, 0, 2.16, z0, z1, M.door); };
	aliX(FD0, FD1, ZF - 0.015, D + 0.015); aliX(DP0, DP1, ZL - 0.015, ZL1 + 0.015);

	// ---- LAVABO (folha 03/19): parede de fundo em revestimento bege 10×30 vertical, bancada de freijó, cuba branca de apoio, espelho redondo
	const lavTile = phys({ map: tex('tile_bege.jpg'), roughness: 0.25, clearcoat: 0.5, clearcoatRoughness: 0.15 });
	box(XD - 0.007, XD, 0, H - 0.01, 0, ZL, lavTile, 0.6);
	box(XD - 0.45, XD, 0.66, 0.86, 0.05, 0.85, M.bahia, 0.5);                                   // bancada maciça bege bahia 0,80 × 0,45 × 0,20
	rbox(0.36, 0.13, 0.36, 0.03, M.ceramic, XD - 0.24, 0.925, 0.45);                           // cuba retangular
	box(XD - 0.38, XD - 0.1, 0.97, 0.99, 0.31, 0.59, M.soot);
	box(XD - 0.2, XD - 0.007, 1.1, 1.125, 0.44, 0.46, M.black);                                // torneira de parede
	box(XD - 0.025, XD - 0.007, 1.07, 1.16, 0.425, 0.475, M.black);
	const mirror = new THREE.Mesh(new THREE.CircleGeometry(0.3, 48), phys({ color: 0xdfe3e6, metalness: 1, roughness: 0.03 }));
	mirror.rotation.y = -Math.PI / 2; mirror.position.set(XD - 0.012, 1.55, 0.45); root.add(mirror);
	cyl(0.035, 0.035, 0.14, M.ceramic, XD - 0.38, 0.93, 0.17, 16); cyl(0.06, 0.06, 0.015, M.ceramic, XD - 0.38, 0.865, 0.17, 20);
	const toilet = new THREE.Group(); toilet.position.set(XD - 0.007, 0, 1.25); toilet.rotation.y = Math.PI / 2; root.add(toilet);
	rbox(0.36, 0.38, 0.17, 0.04, M.ceramic, 0, 0.6, -0.1, toilet);
	const tBowl = new THREE.Mesh(new THREE.CylinderGeometry(0.19, 0.14, 0.4, 32), M.ceramic); tBowl.scale.z = 1.35; tBowl.position.set(0, 0.2, -0.38); tBowl.castShadow = true; toilet.add(tBowl);
	const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 32), M.ceramic); seat.scale.z = 1.35; seat.position.set(0, 0.415, -0.38); toilet.add(seat);
	const glassSh = phys({ color: 0xe3f0ec, roughness: 0.05, transparent: true, opacity: 0.55 });
	for (const y of [1.45, 1.75]) box(XD - 0.167, XD - 0.007, y, y + 0.02, 0.95, 1.61, M.cab);
	box(AI + 0.3, AI + 1.1, 1.6, 1.62, 0.003, 0.163, M.cab);
	cyl(0.05, 0.045, 0.14, M.ceramic, AI + 0.5, 1.69, 0.08, 16); cyl(0.035, 0.035, 0.18, std({ color: 0x8a6a4a, roughness: 0.6 }), AI + 0.8, 1.71, 0.08, 12);
	cyl(0.03, 0.03, 0.1, M.soot, XD - 0.08, 1.52, 1.2, 12); cyl(0.03, 0.03, 0.08, std({ color: 0x9a6a45, roughness: 0.4 }), XD - 0.08, 1.51, 1.32, 12);
	cyl(0.04, 0.035, 0.14, M.ceramic, XD - 0.08, 1.84, 1.35, 16);
	cyl(0.055, 0.055, 0.1, M.ceramic, XD - 0.55, 0.7, ZL - 0.06, 16).rotation.x = Math.PI / 2;     // papeleira

	// ---- DEPÓSITO: estante metálica com caixas no fundo
	const steelSh = std({ color: 0x8d9094, roughness: 0.5, metalness: 0.6 });
	for (const y of [0.3, 0.75, 1.2, 1.65]) box(XD1 + 0.1, XR - 0.1, y, y + 0.02, 0.05, 0.45, steelSh);
	for (const [x, y, c] of [[8.5, 0.32, 0xc7a77a], [9.0, 0.32, 0x6d7e8c], [8.6, 0.77, 0xc7a77a], [9.1, 1.22, 0xe0ddd5], [8.5, 1.22, 0x6d7e8c]]) box(x, x + 0.4, y, y + 0.3, 0.08, 0.42, std({ color: c, roughness: 0.9 }));

	// ---- LAVANDERIA (folha 03/19): revestimento bege no fundo, armário com tampo de madeira e cuba, máquina, prateleira com varal
	box(AI, DP0 - 0.07, 0, H - 0.01, ZL1, ZL1 + 0.007, lavTile, 0.6);
	const C0 = AI + 0.05, C1 = AI + 1.45;
	box(C0, C1, 0.16, 0.86, ZL1, ZL1 + 0.56, M.cab);
	for (let i = 0; i < 3; i++) box(C0 + 0.025 + i * 0.45, C0 + 0.025 + (i + 1) * 0.45 - 0.005, 0.17, 0.85, ZL1 + 0.56, ZL1 + 0.578, M.cab);
	box(C0, C1, 0, 0.16, ZL1, ZL1 + 0.5, M.soot);
	box(C0, C1, 0.86, 0.9, ZL1, ZL1 + 0.6, M.bahia, 0.5);
	box(C0, C1, 0.9, 1.02, ZL1 + 0.007, ZL1 + 0.027, M.bahia, 0.5);                       // frontão 0,12
	box(C0 + 0.25, C0 + 0.7, 0.901, 0.903, ZL1 + 0.1, ZL1 + 0.48, M.steel);
	box(C0 + 0.27, C0 + 0.68, 0.72, 0.902, ZL1 + 0.12, ZL1 + 0.46, M.soot);
	cyl(0.012, 0.012, 0.25, M.steel, C0 + 0.47, 1.02, ZL1 + 0.04, 8);
	const wm = new THREE.Group(); wm.position.set(C1 + 0.4, 0, ZL1 + 0.36); root.add(wm);
	rbox(0.6, 0.95, 0.64, 0.04, std({ color: 0xf4f4f4, roughness: 0.35 }), 0, 0.475, 0, wm);
	rbox(0.54, 0.02, 0.42, 0.01, phys({ color: 0x6f7780, roughness: 0.1, transparent: true, opacity: 0.8 }), 0, 0.955, 0.06, wm);
	rbox(0.6, 0.12, 0.08, 0.02, std({ color: 0xe8e8e8, roughness: 0.4 }), 0, 1.0, -0.28, wm);
	box(C0, C0 + 2.18, 1.75, 1.78, ZL1, ZL1 + 0.35, M.freijo, 0.8);                          // prateleira de freijó 2,18 × 0,35
	cyl(0.008, 0.008, 1.3, M.steel, C0 + 0.75, 1.62, ZL1 + 0.2, 8).rotation.z = Math.PI / 2;  // varal
	for (const [i, c] of [[0, 0xffffff], [1, 0x8a6a55], [2, 0xd9d3c7]]) {
		const x = C0 + 0.35 + i * 0.25;
		box(x, x + 0.2, 1.08, 1.6, ZL1 + 0.19, ZL1 + 0.21, std({ color: c, roughness: 1, side: THREE.DoubleSide }));
		box(x + 0.02, x + 0.18, 1.6, 1.61, ZL1 + 0.195, ZL1 + 0.205, M.black);
	}
	for (const [x, c] of [[C1 - 0.05, 0x9cc3e8], [C1 + 0.2, 0xeeeeee], [C1 + 0.42, 0xeeeeee]]) cyl(0.08, 0.08, 0.22, phys({ color: c, roughness: 0.1, transparent: true, opacity: 0.6 }), x, 1.9, ZL1 + 0.17, 20);
	cyl(0.08, 0.06, 0.12, M.ceramic, C0 + 0.2, 1.85, ZL1 + 0.16, 20);

	// luzes internas (plafons), acesas com as luzes do projeto
	const roomLights = [];
	for (const [x, z] of [[(AI + XD) / 2, 0.82], [(XD1 + XR) / 2, 0.82], [(AI + XR) / 2, 2.7]]) {
		const pl = new THREE.PointLight(0xffd9a8, 0, 5, 2); pl.position.set(x, H - 0.15, z); root.add(pl); roomLights.push(pl);
		const pm = box(x - 0.12, x + 0.12, H - 0.025, H - 0.012, z - 0.12, z + 0.12, M.led); pm.castShadow = false; cutaway.push(pm);
	}

	// ---------- tela retrátil + projetor no teto (parede do lavabo, lado da gourmet)
	const SCX = AX - 0.02, SCZ = 2.2, SCW = 2.4, SCH = 1.38, SCY = H - 0.14;
	cutaway.push(box(SCX - 0.12, AX, SCY, SCY + 0.1, SCZ - SCW / 2 - 0.08, SCZ + SCW / 2 + 0.08, M.white));      // caixa da tela
	const cv = document.createElement('canvas'); cv.width = 1280; cv.height = 720; const g2 = cv.getContext('2d');
	const sky = g2.createLinearGradient(0, 0, 0, 720); sky.addColorStop(0, '#1d2b53'); sky.addColorStop(0.55, '#e0785a'); sky.addColorStop(1, '#f6c27a');
	g2.fillStyle = sky; g2.fillRect(0, 0, 1280, 720);
	g2.fillStyle = '#fde3a7'; g2.beginPath(); g2.arc(860, 470, 90, 0, 7); g2.fill();
	g2.fillStyle = '#3b2a3f'; g2.beginPath(); g2.moveTo(0, 560); for (let x = 0; x <= 1280; x += 80) g2.lineTo(x, 520 - 60 * Math.sin(x / 170) - 30 * Math.sin(x / 61)); g2.lineTo(1280, 720); g2.lineTo(0, 720); g2.fill();
	g2.fillStyle = '#1c1420'; g2.fillRect(0, 640, 1280, 80);
	g2.fillStyle = '#ffffffdd'; g2.font = '600 46px sans-serif'; g2.fillText('Sessão de cinema · área gourmet', 70, 110);
	g2.fillStyle = '#ffffff88'; g2.fillRect(70, 670, 1140, 6); g2.fillStyle = '#fff'; g2.fillRect(70, 670, 420, 6);
	const projTex = new THREE.CanvasTexture(cv); projTex.colorSpace = THREE.SRGBColorSpace;
	const scrMat = std({ color: 0xf1f1ef, roughness: 0.95, emissive: 0xffffff, emissiveMap: projTex, emissiveIntensity: 0 });
	const scrGeo = new THREE.PlaneGeometry(SCW, 1); scrGeo.translate(0, -0.5, 0);
	const screenM = new THREE.Mesh(scrGeo, scrMat); screenM.rotation.y = -Math.PI / 2; screenM.position.set(SCX - 0.06, SCY, SCZ); screenM.receiveShadow = true; root.add(screenM);
	const scrBar = new THREE.Mesh(new THREE.BoxGeometry(SCW + 0.04, 0.025, 0.025), M.black); scrBar.rotation.y = -Math.PI / 2; root.add(scrBar);
	// projetor preso no teto, apontado para a tela
	const PJX = 2.0, PJY = H - 0.22;
	rbox(0.26, 0.09, 0.3, 0.02, std({ color: 0xf2f2f2, roughness: 0.4 }), PJX, PJY, SCZ);
	box(PJX - 0.015, PJX + 0.015, PJY + 0.04, H, SCZ - 0.015, SCZ + 0.015, M.black);
	const lens = cyl(0.035, 0.035, 0.03, M.black, PJX + 0.13, PJY, SCZ + 0.07, 20); lens.rotation.z = Math.PI / 2;
	const lensGlow = cyl(0.025, 0.025, 0.032, std({ color: 0x222222, emissive: 0xbfd8ff, emissiveIntensity: 0 }), PJX + 0.135, PJY, SCZ + 0.07, 20); lensGlow.rotation.z = Math.PI / 2;
	const pjLight = new THREE.SpotLight(0xfff4e6, 0, 7, 0.24, 0.4, 1.5); pjLight.position.set(PJX + 0.15, PJY, SCZ + 0.07); pjLight.target.position.set(SCX, SCY - SCH / 2, SCZ); root.add(pjLight, pjLight.target);
	const proj = { want: 0, v: 0 };
	function applyProj() {
		const drop = 0.03 + (SCH - 0.03) * proj.v;
		screenM.scale.y = drop; scrBar.position.set(SCX - 0.06, SCY - drop, SCZ);
		const lit = proj.want && proj.v >= 1 ? 1 : 0;
		scrMat.emissiveIntensity = lit * 1.15; lensGlow.material.emissiveIntensity = lit * 3; pjLight.intensity = lit * 6;
	}
	function stepProj() {
		const now = performance.now(), dt = Math.min(0.5, (now - (proj.t || now)) / 1000); proj.t = now;
		if (proj.v === proj.want) return;
		proj.v = proj.want ? Math.min(1, proj.v + Math.max(dt, 0.016) / 1.6) : Math.max(0, proj.v - Math.max(dt, 0.016) / 1.2);
		applyProj(); need = true; shadowDirty = true;
		if (proj.v === proj.want && pt && rtOn && pt.scene) { pt.updateLights(); pt.updateMaterials(); }
	}
	applyProj();

	const QF = PATIO + HD + FY, QF1 = QF + T, HF = 2.84;       // muro da frente (fachada da rua): face da rua em QF1 = 29,85

	// ---------- fachada (foto da frente): grafiato cinza, porcelanato amadeirado, portão e porta pretos, nº 88
	const FM = {
		graf: std({ color: 0xb9b6b0, roughness: 1, normalMap: T_.plaster, normalScale: new THREE.Vector2(1.1, 1.1) }),
		grafBase: std({ color: 0xcac7c1, roughness: 1, normalMap: T_.plaster, normalScale: new THREE.Vector2(0.6, 0.6) }),
		wood: std({ map: T_.wood, color: 0x8a7766, roughness: 0.55 }),
		walk: std({ color: 0xb3ada3, roughness: 1, normalMap: T_.plaster, normalScale: new THREE.Vector2(0.5, 0.5) }),
		metal: std({ color: 0x1e2226, roughness: 0.42, metalness: 0.55 }),
		white: std({ color: 0xf3f3f1, roughness: 0.85 }),
		street: std({ color: 0x7a6f64, roughness: 1, normalMap: T_.plaster, normalScale: new THREE.Vector2(0.4, 0.4) })
	};
	const F = houseG;
	// trechos de parede (x0, x1, y0, y1) na espessura da fachada
	const wall = (x0, x1, y0, y1, mat = FM.graf, z0 = QF, z1 = QF1) => box(x0, x1, y0, y1, z0, z1, mat, 1, F);
	wall(-T, 0.17, 0, HF, FM.white, QF, QF1 + 0.03);                    // pilarete branco da esquerda
	wall(0.17, 1.42, 0.46, HF); wall(0.17, 1.42, 0, 0.46, FM.grafBase, QF, QF1 + 0.01);
	wall(1.42, 3.03, 0, 3.05, FM.wood, QF, QF1 + 0.04);               // painel amadeirado, sobe acima da platibanda
	wall(3.03, 4.25, 0.46, HF); wall(3.03, 4.25, 0, 0.46, FM.grafBase, QF, QF1 + 0.01);
	wall(4.25, 7.2, 2.26, HF);                                         // verga do portão
	wall(7.2, 7.84, 0, HF);
	wall(7.84, 8.75, 2.26, 2.35);                                      // verga da porta
	wall(8.75, 9.4, 0, 2.35, FM.wood, QF, QF1 + 0.04);                 // faixa amadeirada da direita
	wall(9.4, LOTW + T, 0, 2.5, FM.white, QF, QF1 + 0.03);                 // pilarete branco da direita
	box(-T - 0.02, 7.84, HF - 0.12, HF + 0.02, QF - 0.05, QF1 + 0.06, FM.white, 1, F);   // rufo/pingadeira branca da platibanda
	box(7.2, LOTW + T + 0.02, 2.35, 2.5, QF - 0.05, QF1 + 0.45, FM.white, 1, F);                 // marquise da entrada social
	// portão basculante/de correr preto 2,95 × 2,26: venezianas no alto e três chapas
	box(4.25, 7.2, 0, 2.26, QF + 0.02, QF + 0.05, M.soot, 1, F);
	for (let i = 0; i < 3; i++) box(4.27, 7.18, 0.02 + i * 0.63, 0.02 + (i + 1) * 0.63 - 0.012, QF + 0.05, QF + 0.09, FM.metal, 1, F);
	for (let i = 0; i < 6; i++) box(4.27, 7.18, 1.92 + i * 0.055, 1.92 + i * 0.055 + 0.03, QF + 0.06, QF + 0.09, FM.metal, 1, F);
	// porta social preta 0,91 × 2,26 com puxador vertical e veneziana no alto
	box(7.84, 8.75, 0, 2.26, QF + 0.02, QF + 0.05, M.soot, 1, F);
	box(7.86, 8.73, 0.01, 1.9, QF + 0.05, QF + 0.09, FM.metal, 1, F);
	for (let i = 0; i < 6; i++) box(7.86, 8.73, 1.92 + i * 0.055, 1.92 + i * 0.055 + 0.03, QF + 0.06, QF + 0.09, FM.metal, 1, F);
	cyl(0.012, 0.012, 0.6, M.steel, 7.98, 1.15, QF + 0.14, 10, F);
	for (const y of [0.88, 1.42]) box(7.97, 7.99, y - 0.01, y + 0.01, QF + 0.09, QF + 0.14, M.steel, 1, F);
	// número 88, interfone e caixa do medidor
	{
		const c = document.createElement('canvas'); c.width = 256; c.height = 160; const g = c.getContext('2d');
		g.clearRect(0, 0, 256, 160); g.fillStyle = '#1b1b1b'; g.font = 'bold 120px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('88', 128, 85);
		const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
		const n = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.16), std({ map: t, transparent: true, roughness: 0.5 })); n.position.set(7.52, 2.02, QF1 + 0.005); F.add(n);
	}
	box(7.44, 7.6, 1.45, 1.6, QF1, QF1 + 0.03, std({ color: 0xf0f0f0, roughness: 0.4 }), 1, F);
	box(7.3, 7.66, 1.2, 1.32, QF1, QF1 + 0.02, M.soot, 1, F);
	box(0.27, 0.7, 0.14, 0.46, QF1 + 0.01, QF1 + 0.06, FM.white, 1, F); box(0.32, 0.65, 0.2, 0.4, QF1 + 0.06, QF1 + 0.07, M.soot, 1, F);
	// arandelas pretas sob a platibanda e duas no painel amadeirado
	const sconce = (x, y, z) => { box(x - 0.04, x + 0.04, y - 0.06, y + 0.06, z, z + 0.06, M.black, 1, F); const b = box(x - 0.025, x + 0.025, y - 0.075, y - 0.06, z + 0.01, z + 0.05, M.bulb, 1, F); b.castShadow = false; };
	for (const x of [0.7, 1.6, 2.6, 3.6, 4.6, 5.4, 6.2, 6.9]) sconce(x, HF - 0.2, QF1 + 0.04);
	for (const x of [1.95, 2.5]) sconce(x, 1.4, QF1 + 0.04);
	// calçada com rampa da garagem, meio-fio e rua de terra batida
	const ZS = QF1, ZC = QF1 + 1.3;
	box(-3, 4.1, 0, 0.14, ZS, ZC, FM.walk, 2, F); box(7.35, LOTW + 1.2, 0, 0.14, ZS, ZC, FM.walk, 2, F);
	{
		// rampa da garagem: desce da soleira (0,14) até a rua
		const len = ZC - ZS + 0.08, g = new THREE.PlaneGeometry(3.25, len, 1, 4); g.rotateX(-Math.PI / 2);
		const ps = g.attributes.position; for (let i = 0; i < ps.count; i++) ps.setY(i, 0.14 * (0.5 - ps.getZ(i) / len)); g.computeVertexNormals();
		const m = new THREE.Mesh(g, FM.walk); m.position.set(5.725, 0, ZS + len / 2); m.receiveShadow = true; F.add(m);
	}
	box(-3, LOTW + 1.2, -0.04, 0.14, ZC, ZC + 0.08, FM.walk, 1, F);                // meio-fio
	box(-12, LOTW + 12, -0.05, -0.02, ZC + 0.08, ZC + 8, FM.street, 3, F);       // rua
	// poste de concreto à esquerda (como na foto)
	cyl(0.1, 0.14, 8, std({ color: 0xc9c7c2, roughness: 0.9 }), -1.3, 4, ZC - 0.25, 12, F);

	// ---------- teto, viga e cobertura
	const ceil = box(0, W, H, H + 0.08, 0, D + 0.5, M.ceil); cutaway.push(ceil);
	const beam = box(0, W, H - 0.3, H, D - 0.15, D, M.white); cutaway.push(beam);
	// telhado cerâmico 30% (planta de cobertura): 9,70 m, caindo para o quintal
	const roofTex = tex('roof.jpg'), roofN = tex('roof_n.jpg', 1, false);
	const roofM = std({ map: roofTex, normalMap: roofN, roughness: 0.85 });
	const rz0 = -0.35, rz1 = D + 0.5 + 0.3, yLow = H + 0.12, slope = 0.30;
	const run = rz1 - rz0, rise = run * slope, len = Math.hypot(run, rise);
	const rg = new THREE.BoxGeometry(LOTW + 0.7, 0.05, len);
	{ const uv = rg.attributes.uv, pp = rg.attributes.position; for (let i = 0; i < pp.count; i++) uv.setXY(i, (pp.getX(i) + 5) / 1.0, (pp.getZ(i) + 5) / 0.8); }
	const roof = new THREE.Mesh(rg, roofM);
	roof.position.set(LOTW / 2, yLow + rise / 2 + 0.03, (rz0 + rz1) / 2); roof.rotation.x = -Math.atan(slope) * -1;
	roof.rotation.x = Math.atan(slope); roof.castShadow = roof.receiveShadow = true; root.add(roof); cutaway.push(roof);
	// testeira e oitões (paredes subindo até o telhado)
	cutaway.push(box(-0.35, LOTW + 0.35, yLow - 0.2, yLow, rz1 - 0.04, rz1, M.white));
	const gable = new THREE.Shape(); gable.moveTo(0, H); gable.lineTo(D + 0.5, H); gable.lineTo(D + 0.5, yLow + (rz1 - D - 0.5) * slope * 0); gable.lineTo(0, yLow + (rz1 - 0) * slope); gable.lineTo(0, H);
	for (const gx of [-T, LOTW]) {
		const gg = new THREE.ExtrudeGeometry(gable, { depth: T, bevelEnabled: false });
		const gm = new THREE.Mesh(gg, M.white); gm.rotation.y = -Math.PI / 2; gm.position.set(gx + T, 0, 0); gm.castShadow = gm.receiveShadow = true; root.add(gm); cutaway.push(gm);
	}
	cutaway.push(box(-T, LOTW + T, H, yLow + (rz1) * slope, -T, 0, M.white));

	// ---------- casa principal 15,50 m (entre os corredores de 1,00 m), telhado cerâmico em duas águas escondido pela platibanda
	const QH = PATIO + HD, X0 = COR, X1 = LOTW - COR, XC = (X0 + X1) / 2, HE = 3.3;   // QH = frente da casa
	const GZ = QH - 5.2, GX0 = 4.56;                                                     // garagem coberta: 5,20 m de fundo
	box(X0, X1, 0, HE, PATIO, GZ, M.white, 1, houseG);
	box(X0, GX0, 0, HE, GZ, QH, M.white, 1, houseG);                                    // quarto da frente (janela), com o corredor esquerdo ao lado
	box(LOTW, LOTW + T, 2.2, HE, GZ, QH, M.bala, 1, houseG);                             // garagem vai até o muro direito: muro sobe até a laje
	box(GX0, LOTW, 2.94, HE, GZ, QH, M.ceil, 1, houseG);                                 // laje da garagem
	box(4.2, 5.4, 0, 2.2, PATIO - 0.02, PATIO, M.door, 1, houseG);                       // porta para o quintal
	// platibanda branca da frente
	box(X0, LOTW, HE, 4.54, QH - 0.15, QH, M.white, 1, houseG);
	box(X0 - 0.05, LOTW + 0.05, 4.54, 4.6, QH - 0.2, QH + 0.03, M.white, 1, houseG);
	// telhado: duas águas de 30%, cumeeira no meio, caindo para os corredores
	{
		const ov = 0.4, run = XC - X0 + ov, rise = run * 0.3, len = Math.hypot(run, rise), zl = QH - 0.15 - (PATIO - ov);
		for (const s of [-1, 1]) {
			const g = new THREE.BoxGeometry(len, 0.05, zl);
			const uv = g.attributes.uv, pp = g.attributes.position; for (let i = 0; i < pp.count; i++) uv.setXY(i, (pp.getZ(i) + 20) / 1.0, (pp.getX(i) + 5) / 0.8);
			const m = new THREE.Mesh(g, roofM); m.rotation.z = -s * Math.atan(0.3);
			m.position.set(XC + s * run / 2, HE - ov * 0.3 + rise / 2 + 0.03, (PATIO - ov + QH - 0.15) / 2); m.castShadow = m.receiveShadow = true; houseG.add(m);
		}
		const cume = box(XC - 0.1, XC + 0.1, HE - ov * 0.3 + rise, HE - ov * 0.3 + rise + 0.08, PATIO - ov, QH - 0.15, roofM, 1, houseG);
		// oitão do fundo (lado do quintal)
		const sh = new THREE.Shape(); sh.moveTo(X0, HE); sh.lineTo(X1, HE); sh.lineTo(XC, HE + (XC - X0) * 0.3); sh.lineTo(X0, HE);
		const og = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: T, bevelEnabled: false }), M.white); og.position.z = PATIO; og.castShadow = og.receiveShadow = true; houseG.add(og);
	}
	const named = n => { const g = new THREE.Group(); g.userData.name = n; houseG.add(g); return g; };
	// frente da casa (fachada interna, pranchas 08 a 11): cada peça é um grupo, para remover, mover, girar ou pintar no Editar
	const gJan = named('Janela do quarto');
	box(1.35, 2.15, 0.4, 2.2, QH - 0.02, QH + 0.03, M.black, 1, gJan);
	box(1.39, 2.11, 0.44, 2.16, QH + 0.03, QH + 0.035, M.glass, 1, gJan);
	box(1.39, 2.11, 1.29, 1.31, QH + 0.03, QH + 0.04, M.black, 1, gJan); box(1.74, 1.76, 0.44, 2.16, QH + 0.03, QH + 0.04, M.black, 1, gJan);
	const gAra = named('Arandelas');
	for (const x of [2.95, 3.65]) { box(x - 0.05, x + 0.05, 1.62, 1.8, QH, QH + 0.1, M.black, 1, gAra); const b = box(x - 0.03, x + 0.03, 1.6, 1.62, QH + 0.02, QH + 0.08, M.bulb, 1, gAra); b.castShadow = false; }
	// garagem: piso de porcelanato, fundo em bala de coco com porta e duas janelas estreitas, viga revestida em Pratic Stone 3035 com LED
	box(GX0, LOTW, 0, 0.012, GZ, QH, M.porc, 0.8, houseG);
	box(GX0, X1, 0, 2.94, GZ, GZ + 0.02, M.bala, 1, houseG);
	const gGra = named('Grade do corredor');
	// entrada do corredor direito no fundo da garagem: vão de 1,00 m com grade branca (como na foto)
	box(X1, LOTW, 2.2, 2.94, GZ - 0.15, GZ, M.bala, 1, gGra);
	{ const gw = std({ color: 0xf2f2f0, roughness: 0.4, metalness: 0.3 });
	  box(X1 + 0.03, LOTW - 0.03, 0.02, 0.06, GZ - 0.06, GZ - 0.02, gw, 1, gGra); box(X1 + 0.03, LOTW - 0.03, 2.1, 2.14, GZ - 0.06, GZ - 0.02, gw, 1, gGra);
	  for (let x = X1 + 0.05; x < LOTW - 0.04; x += 0.12) box(x, x + 0.02, 0.06, 2.1, GZ - 0.05, GZ - 0.03, gw, 1, gGra); }
	const gPor = named('Porta da casa (garagem)');
	box(5.3, 6.2, 0, 2.1, GZ + 0.02, GZ + 0.06, M.door, 1, gPor);
	box(5.4, 6.1, 0.9, 1.9, GZ + 0.06, GZ + 0.065, M.glass, 1, gPor);
	box(6.02, 6.12, 1.0, 1.03, GZ + 0.06, GZ + 0.1, M.black, 1, gPor);
	const gJe = named('Janelas estreitas');
	for (const x of [6.6, 7.1]) { box(x, x + 0.28, 0.9, 2.1, GZ + 0.02, GZ + 0.05, M.black, 1, gJe); box(x + 0.03, x + 0.25, 0.93, 2.07, GZ + 0.05, GZ + 0.055, M.glass, 1, gJe); }
	box(GX0 - 0.15, LOTW, 2.94, 3.44, QH - 0.3, QH + 0.05, M.stone, 0.6, houseG);        // viga de pedra da garagem, até o muro
	box(LOTW - 0.3, LOTW, 0, 3.44, QH - 0.3, QH + 0.05, M.stone, 0.6, houseG);           // pilar de pedra junto ao muro direito
	{ const l = box(GX0, LOTW - 0.32, 2.925, 2.94, QH - 0.05, QH - 0.02, M.led, 1, houseG); l.castShadow = false; }
	const gPer = named('Pergolado');
	// pergolado amadeirado 3,71 × 2,00, altura 3,29, réguas 0,11 a cada 0,15
	{
		const px0 = 0.2, px1 = px0 + 3.71, pz1 = QH + 2.0, py = 3.29, pw = std({ map: T_.wood, color: 0x8a6a50, roughness: 0.6 });
		for (const x of [px0, px1 - 0.11]) box(x, x + 0.11, 0, py - 0.11, pz1 - 0.11, pz1, pw, 1, gPer);   // pilares
		box(px0, px1, py - 0.22, py - 0.11, pz1 - 0.11, pz1, pw, 1, gPer);                                 // viga da frente
		box(px0, px1, py - 0.22, py - 0.11, QH, QH + 0.11, pw, 1, gPer);                                   // viga junto à casa
		for (let x = px0; x < px1 - 0.05; x += 0.26) box(x, x + 0.11, py - 0.11, py, QH - 0.05, pz1 + 0.12, pw, 1, gPer);
		// buganvília por cima
		const flo = [std({ color: 0xd8409a, roughness: 0.8 }), std({ color: 0x3f7a35, roughness: 0.9 }), std({ color: 0xe66ab4, roughness: 0.8 })];
		for (let i = 0; i < 140; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.035 + (i % 3) * 0.015, 1), flo[i % 3]); m.position.set(px0 + 0.1 + ((i * 0.618) % 1) * 3.5, py + 0.02 + (i % 4) * 0.025, QH + 0.05 + ((i * 0.377) % 1) * (i % 5 ? 1.2 : 2.05)); m.castShadow = true; gPer.add(m); }
	}
	// área da frente: piso de concreto com juntas de grama (0,97 + 1,25…) e planta à esquerda
	box(0, LOTW, -0.03, -0.005, QH, QF, M.conc, 2, houseG);
	for (let d = 0.97; d < QF - QH - 0.5; d += 1.25) box(0, LOTW, -0.008, -0.002, QF - d - 0.05, QF - d, M.grass, 1, houseG);
	{ const g = named('Planta'), n = root.children.length; birdOfParadise(0.55, QF - 0.7, 0.9); for (const c of root.children.slice(n)) g.add(c); }
	for (const g of houseG.children) if (g.userData.name) g.traverse(o => { if (o.isMesh && o.material === M.glass) o.userData.keepColor = true; });
	// rodapé de porcelanato 7 cm
	box(0.001, 0.012, 0, 0.07, 3.65, D + 0.5, M.porc, 0.8);
	box(0, W, 0, 0.07, 0.001, 0.012, M.porc, 0.8);
	box(W - 0.012, W, 0, 0.07, 1.2, D, M.porc, 0.8);
	// tomadas e interruptor
	const plate = std({ color: 0xf5f5f3, roughness: 0.4 });
	for (const z of [0.4, 2.45]) box(0, 0.012, 1.12, 1.2, z, z + 0.12, plate);
	box(W - 0.012, W, 1.05, 1.17, 1.25, 1.33, plate);
	box(0, 0.012, 0.3, 0.38, 3.75, 3.87, plate);
	// cuba de apoio externa (granito bege, parede direita do quintal)
	const bege = std({ color: 0xcdb48e, roughness: 0.4 });
	box(LOTW - 0.45, LOTW, 0.85, 0.88, 4.6, 5.4, bege, 0.6);
	box(LOTW - 0.4, LOTW - 0.1, 0.88, 0.98, 4.85, 5.15, M.ceramic);
	cyl(0.012, 0.012, 0.2, M.black, LOTW - 0.03, 1.15, 5.0, 8).rotation.z = Math.PI / 2;

	// ---------- iluminação embutida
	const leds = [];
	function ledStrip(x0, x1, z0, z1) { const m = box(x0, x1, H - 0.012, H - 0.002, z0, z1, M.led); m.castShadow = false; leds.push(m); cutaway.push(m); }
	ledStrip(2.0, 4.6, 1.25, 1.29); ledStrip(2.0, 4.6, 3.0, 3.04); ledStrip(2.0, 2.04, 1.25, 3.04); ledStrip(4.56, 4.6, 1.25, 3.04);
	for (const x of [1.4, 3.3, 5.2]) { const m = box(x - 0.1, x + 0.1, H - 0.012, H - 0.002, 3.35, 3.55, M.led); m.castShadow = false; cutaway.push(m); }

	// ---------- bancada (parede esquerda): 2,67 x 0,60 granito preto São Gabriel
	const bz0 = 0.13, bz1 = 2.80, bd = 0.61;
	// armário inferior (MDF) com portas
	box(0, bd - 0.04, 0.16, 0.86, bz0, bz0 + 2.01, M.cab);
	for (let i = 0; i < 4; i++) {
		const z = bz0 + i * 0.5;
		box(bd - 0.04, bd - 0.02, 0.17, 0.855, z + 0.004, z + 0.5 - 0.004, M.cab, 1);
	}
	box(0, bd - 0.08, 0, 0.16, bz0, bz1, M.black);                // rodapé recuado
	// adega
	box(0, bd - 0.04, 0.16, 0.86, bz0 + 2.02, bz1, M.black);
	box(bd - 0.04, bd - 0.02, 0.2, 0.82, bz0 + 2.05, bz1 - 0.03, M.glass);
	// tampo
	box(0, bd, 0.86, 0.90, bz0, bz1, M.granite, 0.6);
	box(0, 0.02, 0.90, 1.00, bz0, bz1, M.granite, 0.6);            // frontão
	// cuba de embutir
	box(0.12, 0.50, 0.901, 0.903, bz0 + 1.25, bz0 + 1.75, M.steel);   // área molhada: 1,00 a 2,00 m
	box(0.14, 0.48, 0.70, 0.902, bz0 + 1.27, bz0 + 1.73, M.soot);
	// torneira gourmet preta
	cyl(0.018, 0.022, 0.35, M.black, 0.07, 1.07, bz0 + 1.5);
	const spout = new THREE.Mesh(new THREE.TorusGeometry(0.11, 0.013, 12, 24, Math.PI), M.black);
	spout.position.set(0.18, 1.24, bz0 + 1.5); spout.castShadow = true; root.add(spout);
	// revestimento 10x30 (a definir) da parede molhada
	const tile = box(0, 0.006, 0.90, 1.58, bz0, bz1, M.tile, 0.6);
	// prateleira freijó 2,67 x 0,35 com LED
	box(0, 0.35, 1.58, 1.61, bz0, bz1, M.freijo, 0.8);
	const shelfLed = box(0.32, 0.33, 1.575, 1.58, bz0 + 0.05, bz1 - 0.05, M.led); shelfLed.castShadow = false;
	box(0, 0.006, 1.61, H, bz0, bz1, M.white);
	// quadros na prateleira
	function frame(z, w, h, cols) {
		const c = document.createElement('canvas'); c.width = 256; c.height = 320; const g = c.getContext('2d');
		g.fillStyle = '#f5f1e8'; g.fillRect(0, 0, 256, 320);
		g.fillStyle = cols[0]; g.beginPath(); g.arc(120, 150, 70, 0, 7); g.fill();
		g.fillStyle = cols[1]; g.beginPath(); g.ellipse(170, 220, 50, 30, 0.6, 0, 7); g.fill();
		const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace;
		const f = box(0.04, 0.06, 1.61, 1.61 + h, z, z + w, M.black);
		f.rotation.z = 0;
		const art = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.04, h - 0.04), std({ map: t, roughness: 0.8 }));
		art.rotation.y = Math.PI / 2; art.position.set(0.061, 1.61 + h / 2, z + w / 2); root.add(art);
	}
	frame(0.5, 0.32, 0.4, ['#f2c230', '#5a8a3a']);
	frame(0.86, 0.25, 0.3, ['#2f5fa8', '#e07a3a']);
	cyl(0.05, 0.04, 0.12, std({ color: 0xffffff, roughness: 0.4 }), 0.18, 1.67, 1.9);

	// ---------- churrasqueira revestida em pedra (Pratic Stone 3037)
	const cz0 = 2.85, cz1 = 3.65, cd = 0.70;
	const bbq = new THREE.Group(); root.add(bbq);
	box(0, cd, 0, 0.9, cz0, cz1, M.stone, 0.6, bbq);
	box(0, cd, 1.5, H, cz0, cz1, M.stone, 0.6, bbq);
	box(0, cd, 0.9, 1.5, cz0, cz0 + 0.1, M.stone, 0.6, bbq);
	box(0, cd, 0.9, 1.5, cz1 - 0.1, cz1, M.stone, 0.6, bbq);
	box(0, 0.25, 0.9, 1.5, cz0 + 0.1, cz1 - 0.1, M.soot, 1, bbq);
	box(0.25, cd - 0.05, 0.9, 0.92, cz0 + 0.1, cz1 - 0.1, M.soot, 1, bbq);
	// moldura metálica e grelhas
	box(cd - 0.02, cd + 0.01, 0.9, 1.5, cz0 + 0.08, cz0 + 0.1, M.black, 1, bbq);
	box(cd - 0.02, cd + 0.01, 0.9, 1.5, cz1 - 0.1, cz1 - 0.08, M.black, 1, bbq);
	box(cd - 0.02, cd + 0.01, 1.48, 1.5, cz0 + 0.08, cz1 - 0.08, M.black, 1, bbq);
	for (const y of [1.08, 1.28]) for (let i = 0; i < 9; i++) box(0.3, cd - 0.05, y, y + 0.01, cz0 + 0.14 + i * 0.065, cz0 + 0.15 + i * 0.065, M.steel, 1, bbq);

	// ---------- mesa de jantar e cadeiras
	const tx = 3.25, tz = 2.15, tl = 1.85, tw = 0.9;
	rbox(tl, 0.045, tw, 0.012, M.tableWood, tx, 0.7375, tz);
	box(tx - tl / 2 + 0.08, tx + tl / 2 - 0.08, 0.63, 0.715, tz - tw / 2 + 0.08, tz - tw / 2 + 0.11, M.tableWood, 1.2);
	box(tx - tl / 2 + 0.08, tx + tl / 2 - 0.08, 0.63, 0.715, tz + tw / 2 - 0.11, tz + tw / 2 - 0.08, M.tableWood, 1.2);
	for (const sx of [-1, 1]) for (const sz of [-1, 1]) rbox(0.085, 0.715, 0.085, 0.01, M.tableWood, tx + sx * (tl / 2 - 0.1), 0.3575, tz + sz * (tw / 2 - 0.1));
	// objetos sobre a mesa: centro de linho, fruteira e vaso
	box(tx - 0.7, tx + 0.7, 0.76, 0.762, tz - 0.17, tz + 0.17, M.linen);
	const bowl = new THREE.Mesh(new THREE.SphereGeometry(0.14, 32, 16, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), M.ceramic);
	bowl.scale.y = 0.5; bowl.position.set(tx - 0.25, 0.832, tz); bowl.rotation.x = Math.PI; bowl.castShadow = true; root.add(bowl);
	const fruitM = [std({ color: 0xe8a33a, roughness: 0.4 }), std({ color: 0xb8352a, roughness: 0.35 }), std({ color: 0x8bb03a, roughness: 0.4 })];
	for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.038, 16, 12), fruitM[i % 3]); f.position.set(tx - 0.25 + Math.cos(i * 1.1) * 0.06, 0.8 + (i > 3 ? 0.04 : 0), tz + Math.sin(i * 1.1) * 0.06); f.castShadow = true; root.add(f); }
	cyl(0.05, 0.06, 0.22, M.ceramic, tx + 0.3, 0.872, tz);
	for (let i = 0; i < 3; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.12, 0.3), M.leafB); l.position.set(tx + 0.3, 1.1, tz); l.rotation.set(0, i * 1.0, (i - 1) * 0.35); root.add(l); }

	function chair(x, z, rotY) {
		const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = rotY; root.add(g);
		const w = 0.46, d = 0.46;
		for (const sx of [-1, 1]) {
			// pernas da frente levemente afiladas, de trás subindo até o encosto
			const fl = cyl(0.016, 0.02, 0.44, M.chairWood, sx * (w / 2 - 0.02), 0.22, d / 2 - 0.03, 10, g);
			const bl = new THREE.Mesh(new RoundedBoxGeometry(0.035, 0.9, 0.035, 2, 0.008), M.chairWood);
			bl.position.set(sx * (w / 2 - 0.02), 0.45, -d / 2 + 0.03); bl.rotation.x = -0.06; bl.castShadow = true; g.add(bl);
			box(sx * (w / 2 - 0.02) - 0.012, sx * (w / 2 - 0.02) + 0.012, 0.15, 0.17, -d / 2 + 0.03, d / 2 - 0.03, M.chairWood, 1, g);
		}
		rbox(w, 0.035, d, 0.008, M.chairWood, 0, 0.43, 0, g);
		rbox(w - 0.03, 0.055, d - 0.03, 0.025, M.fabric, 0, 0.475, 0.005, g);
		rbox(w, 0.04, 0.025, 0.008, M.chairWood, 0, 0.87, -d / 2 + 0.005, g);
		rbox(w, 0.03, 0.025, 0.008, M.chairWood, 0, 0.58, -d / 2 + 0.018, g);
		const p = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.05, 0.26), M.rattan);
		p.position.set(0, 0.725, -d / 2 + 0.012); p.rotation.x = -0.06; p.castShadow = true; g.add(p);
	}
	M.rattan.map.repeat.set(3, 2);
	for (const dx of [-0.62, 0, 0.62]) { chair(tx + dx, tz - tw / 2 - 0.16, 0); chair(tx + dx, tz + tw / 2 + 0.16, Math.PI); }

	// poltronas de madeira com almofadas (encostadas à parede do fundo)
	function armchair(x, z, ry) {
		const g = new THREE.Group(); g.position.set(x, 0, z); g.rotation.y = ry; root.add(g);
		for (const sx of [-1, 1]) {
			for (const sz of [-1, 1]) {
				const l = cyl(0.018, 0.024, 0.58, M.chairWood, sx * 0.33, 0.29, sz * 0.28, 10, g);
				l.rotation.z = sx * 0.06;
			}
			rbox(0.055, 0.035, 0.7, 0.012, M.chairWood, sx * 0.34, 0.6, 0.0, g);
		}
		rbox(0.66, 0.04, 0.6, 0.01, M.chairWood, 0, 0.27, 0, g);
		rbox(0.6, 0.13, 0.58, 0.05, M.fabric2, 0, 0.355, 0.02, g);
		const b = rbox(0.6, 0.4, 0.12, 0.05, M.fabric2, 0, 0.6, -0.25, g); b.rotation.x = -0.2;
		const bb = rbox(0.6, 0.35, 0.03, 0.01, M.chairWood, 0, 0.6, -0.31, g); bb.rotation.x = -0.2;
		const pil = rbox(0.34, 0.3, 0.1, 0.05, M.linen, 0.08, 0.56, -0.15, g); pil.rotation.set(-0.25, 0.15, 0.08);
	}
	armchair(3.95, 0.42, 0.12); armchair(4.85, 0.42, -0.12);
	cyl(0.2, 0.2, 0.02, M.chairWood, 4.4, 0.45, 0.35); cyl(0.015, 0.015, 0.44, M.black, 4.4, 0.22, 0.35, 8);
	const mug = cyl(0.035, 0.03, 0.08, M.ceramic, 4.45, 0.5, 0.33);

	// ---------- objetos na bancada e na prateleira
	rbox(0.3, 0.02, 0.4, 0.008, M.chairWood, 0.32, 0.912, 2.45);
	cyl(0.035, 0.035, 0.25, M.bottle, 0.15, 1.025, 1.92, 16);
	cyl(0.012, 0.012, 0.05, M.black, 0.15, 1.17, 1.92, 8);
	cyl(0.06, 0.05, 0.15, M.ceramic, 0.18, 0.975, 0.45, 20);
	cyl(0.045, 0.045, 0.2, M.steel, 0.15, 1.0, 2.55, 20);
	for (let i = 0; i < 4; i++) box(0.05, 0.27, 1.611, 1.64 + (i % 2) * 0.01, 2.2 + i * 0.03, 2.225 + i * 0.03, i % 2 ? M.book1 : M.book2);
	cyl(0.06, 0.05, 0.1, M.ceramic, 0.18, 1.66, 2.5);
	for (let i = 0; i < 7; i++) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.06, 0.22), M.leafB); l.position.set(0.18 + Math.cos(i) * 0.05, 1.78, 2.5 + Math.sin(i) * 0.05); l.rotation.set(Math.sin(i) * 0.7, i, Math.cos(i) * 0.7); root.add(l); }

	// ---------- plantas com folhas reais (ave-do-paraíso e figueira-lira) em vasos de concreto
	function bentLeaf(w, h, mat, bend = 0.25, curl = 0.12) {
		const g = new THREE.PlaneGeometry(w, h, 6, 12); g.translate(0, h / 2, 0);
		const p = g.attributes.position;
		for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i) / h; p.setZ(i, bend * h * y * y - curl * Math.abs(x) / w * h * 0.5); }
		g.computeVertexNormals();
		const m = new THREE.Mesh(g, mat); m.castShadow = true; return m;
	}
	function pot(x, z, r, h) {
		const pts = [new THREE.Vector2(0, 0), new THREE.Vector2(r * 0.7, 0), new THREE.Vector2(r * 0.98, h * 0.45), new THREE.Vector2(r, h * 0.7), new THREE.Vector2(r * 0.9, h), new THREE.Vector2(r * 0.84, h * 0.97)];
		const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 48), M.pot); m.position.set(x, 0, z); m.castShadow = m.receiveShadow = true; root.add(m);
		cyl(r * 0.85, r * 0.85, 0.02, M.soil, x, h - 0.04, z, 32);
	}
	function birdOfParadise(x, z, s = 1) {
		pot(x, z, 0.3, 0.48);
		for (let i = 0; i < 13; i++) {
			const a = i * 2.39996, tilt = 0.06 + (i % 4) * 0.07, hgt = (0.8 + (i % 5) * 0.2) * s;
			const st = cyl(0.012, 0.018, hgt, M.stem, 0, 0, 0, 6);
			st.position.set(x + Math.cos(a) * 0.07, 0.46 + hgt / 2, z + Math.sin(a) * 0.07); st.rotation.set(Math.sin(a) * tilt, 0, -Math.cos(a) * tilt);
			const tip = new THREE.Vector3(0, hgt / 2, 0).applyEuler(st.rotation).add(st.position);
			const lf = bentLeaf(0.36 * s, 0.95 * s, M.leafB, 0.18, 0.1);
			lf.position.copy(tip); lf.rotation.set(0, a + Math.PI / 2, 0); lf.rotateX(-(0.15 + tilt * 1.5));
			root.add(lf);
		}
	}
	function fiddleLeaf(x, z, s = 1) {
		pot(x, z, 0.27, 0.44);
		const tr = cyl(0.022, 0.034, 1.5 * s, M.trunk, x, 0.44 + 0.75 * s, z, 8);
		for (let i = 0; i < 34; i++) {
			const t = i / 34, y = 0.44 + (0.55 + t * 0.95) * s, a = i * 2.39996;
			const lf = bentLeaf(0.24 * s, 0.32 * s, M.leafF, 0.25, 0.25);
			lf.position.set(x + Math.cos(a) * 0.03, y, z + Math.sin(a) * 0.03);
			lf.rotation.set(0, -a + Math.PI / 2, 0); lf.rotateX(0.7 + (i % 3) * 0.2);
			root.add(lf);
		}
	}
	
	// vasos com espada-de-são-jorge no quintal
	function snake(x, z) { pot(x, z, 0.2, 0.4); for (let i = 0; i < 9; i++) { const l = bentLeaf(0.07, 0.6 + (i % 3) * 0.15, M.leafB, 0.05, 0.3); l.position.set(x + Math.cos(i * 2.4) * 0.07, 0.38, z + Math.sin(i * 2.4) * 0.07); l.rotation.set(Math.sin(i) * 0.15, i * 2.4, Math.cos(i) * 0.15); root.add(l); } }

	// ---------- pendente de fibra sobre a mesa
	const addLights = [], addGlows = [];
	const TEMP = { quente: 0xffb46b, neutra: 0xfff0dd, fria: 0xd6e4ff };   // 2700 K, 4000 K, 6000 K
	let houseTemp = 'quente'; try { houseTemp = localStorage.getItem('maquete-temp') || 'quente'; } catch (e) {}
	const pend = new THREE.Group(); root.add(pend); cutaway.push(pend);
	const shade = new THREE.Mesh(new THREE.SphereGeometry(0.25, 40, 24), M.lamp); shade.position.set(tx, 1.75, tz); shade.castShadow = true; pend.add(shade);
	M.lamp.map = T_.rattan.clone(); M.lamp.map.repeat.set(6, 3); M.lamp.map.wrapS = M.lamp.map.wrapT = THREE.RepeatWrapping;
	const bulb = new THREE.Mesh(new THREE.SphereGeometry(0.05, 16, 12), M.bulb); bulb.position.copy(shade.position); pend.add(bulb);
	cyl(0.004, 0.004, H - 2.0, M.black, tx, (H + 2.0) / 2, tz, 8, pend);
	const pLight = new THREE.PointLight(0xffc27a, 0, 6, 2); pLight.position.copy(shade.position); pLight.castShadow = !LOW; pLight.shadow.mapSize.set(512, 512); pend.add(pLight);


	// ---------- luz e céu
	const sun = new THREE.DirectionalLight(0xffffff, 3);
	sun.castShadow = true; sun.shadow.mapSize.set(LOW ? 1536 : 2048, LOW ? 1536 : 2048);
	const sc = sun.shadow.camera; sc.left = -12; sc.right = 12; sc.top = 12; sc.bottom = -12; sc.near = 1; sc.far = 50;
	sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02; sun.shadow.radius = 4;
	sun.target.position.set(LOTW / 2, 0, 3.6);
	scene.add(sun, sun.target);

	function skyTexture(top, horizon, groundC, glowDir, glowC) {
		const w = 512, h = 256, data = new Float32Array(w * h * 4);
		const a = new THREE.Color(top), b = new THREE.Color(horizon), g = new THREE.Color(groundC), gc = new THREE.Color(glowC);
		const dir = new THREE.Vector3(); const c = new THREE.Color();
		for (let j = 0; j < h; j++) {
			const el = (j / (h - 1) - 0.5) * Math.PI;
			for (let i = 0; i < w; i++) {
				const az = (i / w) * Math.PI * 2;
				dir.set(Math.cos(el) * Math.sin(az), Math.sin(el), Math.cos(el) * Math.cos(az));
				if (el >= 0) c.copy(b).lerp(a, Math.pow(el / (Math.PI / 2), 0.5)); else c.copy(g);
				const d = Math.max(0, dir.dot(glowDir));
				c.r += gc.r * Math.pow(d, 8) * 0.8; c.g += gc.g * Math.pow(d, 8) * 0.8; c.b += gc.b * Math.pow(d, 8) * 0.8;
				const k = (j * w + i) * 4; data[k] = c.r; data[k + 1] = c.g; data[k + 2] = c.b; data[k + 3] = 1;
			}
		}
		const t = new THREE.DataTexture(data, w, h, THREE.RGBAFormat, THREE.FloatType);
		t.mapping = THREE.EquirectangularReflectionMapping; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
		return t;
	}
	const pmrem = new THREE.PMREMGenerator(renderer);
	// ---------- sol real (posição por data, hora e local)
	const SITE = { lat: -7.077, lon: -41.467, tz: -3, north: 0 }; // north: graus, sentido horário, a partir da parede do fundo (−z)
	function solar(date, hour) {
		const r = Math.PI / 180;
		const start = new Date(date.getFullYear(), 0, 0);
		const n = Math.floor((date - start) / 864e5);
		const g = 2 * Math.PI / 365 * (n - 1 + (hour - 12) / 24);
		const eq = 229.18 * (0.000075 + 0.001868 * Math.cos(g) - 0.032077 * Math.sin(g) - 0.014615 * Math.cos(2 * g) - 0.040849 * Math.sin(2 * g));
		const dec = 0.006918 - 0.399912 * Math.cos(g) + 0.070257 * Math.sin(g) - 0.006758 * Math.cos(2 * g) + 0.000907 * Math.sin(2 * g) - 0.002697 * Math.cos(3 * g) + 0.00148 * Math.sin(3 * g);
		const tst = hour * 60 + eq + 4 * SITE.lon - 60 * SITE.tz;
		const ha = (tst / 4 - 180) * r, lat = SITE.lat * r;
		const cz = Math.sin(lat) * Math.sin(dec) + Math.cos(lat) * Math.cos(dec) * Math.cos(ha);
		const el = Math.PI / 2 - Math.acos(Math.max(-1, Math.min(1, cz)));
		const az = Math.atan2(Math.sin(ha), Math.cos(ha) * Math.sin(lat) - Math.tan(dec) * Math.cos(lat)) + Math.PI; // a partir do norte, horário
		return { el, az };
	}
	function sunDir(el, az) {
		const nr = SITE.north * Math.PI / 180;
		const N = new THREE.Vector3(Math.sin(nr), 0, -Math.cos(nr)), E = new THREE.Vector3(Math.cos(nr), 0, Math.sin(nr));
		return N.multiplyScalar(Math.cos(el) * Math.cos(az)).add(E.multiplyScalar(Math.cos(el) * Math.sin(az))).add(new THREE.Vector3(0, Math.sin(el), 0)).normalize();
	}
	const lerpC = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), Math.max(0, Math.min(1, t)));
	let envTex = null, envPM = null, sunState = { date: new Date(), hour: 9, lights: 'auto' };
	function setSun(o = {}) {
		Object.assign(sunState, o);
		const { el, az } = solar(sunState.date, sunState.hour);
		const deg = el * 180 / Math.PI;
		const d = sunDir(Math.max(el, 0.02), az);
		{ const big = houseG.visible, r = big ? 19 : 12; sun.target.position.set(LOTW / 2, 0, big ? 14.85 : 3.6); if (sc.right !== r) { sc.left = sc.bottom = -r; sc.right = sc.top = r; sc.updateProjectionMatrix(); } }
		sun.position.copy(sun.target.position).addScaledVector(d, 25);
		const day = Math.max(0, Math.min(1, deg / 12)), gold = Math.max(0, Math.min(1, deg / 25));
		sun.color.copy(lerpC(0xff9a4a, 0xfff1df, gold));
		sun.intensity = deg > 0 ? 0.6 + 3.0 * day : 0;
		const tw = Math.max(0, Math.min(1, (deg + 8) / 10)); // crepúsculo
		const top = lerpC(0x050812, lerpC(0x4b6fa8, 0x6f9ad6, gold).getHex(), tw);
		const hor = lerpC(0x1a2236, lerpC(0xf3b27a, 0xf1ece3, gold).getHex(), tw);
		const gnd = lerpC(0x0a0a0a, 0xc9bca8, tw);
		if (envTex) envTex.dispose(); if (envPM) envPM.dispose();
		envTex = skyTexture(top.getHex(), hor.getHex(), gnd.getHex(), d, deg > -2 ? lerpC(0xff9a4a, 0xfff3dc, gold).getHex() : 0x000000);
		envPM = pmrem.fromEquirectangular(envTex).texture;
		scene.background = envTex;
		scene.environment = rtOn ? envTex : envPM;
		const env = 0.25 + 1.1 * tw;
		scene.environmentIntensity = env * (rtOn ? 1.6 : 1); scene.backgroundIntensity = 1;
		const on = sunState.lights === 'on' || (sunState.lights === 'auto' && deg < 6);
		const led = on ? (deg < 0 ? 6 : 2.5) : 0;
		M.led.emissiveIntensity = led; M.bulb.emissiveIntensity = led * 1.5; pLight.intensity = led * 1.2; for (const l of addLights) l.intensity = led * (l.userData.k ?? (l.distance < 5 ? 0.6 : 1.2)) * (l.userData.pow || 1); for (const m of addGlows) m.emissiveIntensity = led * 1.5;
		for (const l of roomLights) l.intensity = on ? 4 : 2;
		renderer.toneMappingExposure = (deg < 0 ? 1.25 : 1.15) * (rtOn ? 1.7 : 1);
		if (pt && rtOn && pt.scene) { pt.updateEnvironment(); pt.updateLights(); pt.updateMaterials(); }
		dirty();
		const card = ['N', 'NE', 'L', 'SE', 'S', 'SO', 'O', 'NO'][Math.round(((az * 180 / Math.PI) % 360) / 45) % 8];
		ui.onSun && ui.onSun({ el: deg, az: az * 180 / Math.PI, card, up: deg > 0 });
	}

	// ---------- vistas
	const VIEWS = {
		mesa: { p: [5.6, 1.55, 4.6], t: [1.2, 1.1, 1.6] },
		bancada: { p: [3.2, 1.6, 1.6], t: [0.2, 1.15, 1.6] },
		quintal: { p: [5.3, 1.65, 6.05], t: [3.0, 1.15, 1.5] },
		planta: { p: [W / 2 + 1.2, 13, 3.6], t: [W / 2 + 1.2, 0, 3.4] },
		maquete: { p: [11.5, 7.5, 11.0], t: [4.8, 0.6, 2.6] }
	};
	let cut = false;
	function setCut(v) { cut = v; for (const o of cutaway) o.visible = !v && !o.userData.del; if (pt && rtOn) pt.setScene(scene, camera); dirty(); }
	Object.assign(VIEWS, {
		churrasqueira: { p: [2.6, 1.55, 3.4], t: [0.4, 1.2, 3.2] },
		poltronas: { p: [4.4, 1.3, 2.6], t: [4.4, 0.6, 0.3] },
		lavabo: { p: [6.95, 1.55, 1.45], t: [8.0, 1.15, 0.45] },
		lavanderia: { p: [9.1, 1.6, 3.0], t: [6.9, 1.0, 1.9] },
		deposito: { p: [9.45, 1.6, 1.55], t: [8.2, 0.9, 0.4] },
		telhado: { p: [4.8, 9, 14], t: [4.8, 2.5, 2] },
		portao: { p: [2.9, 1.55, 5.9], t: [-0.15, 1.05, 5.2] },
		corredor: { p: [0.5, 1.6, 6.2], t: [0.5, 1.3, 16] },
		tela: { p: [2.3, 1.25, 3.45], t: [6.5, 1.65, 1.9] },
		tela_p: { p: [1.7, 1.2, 3.45], t: [6.5, 1.55, 2.0] },
		corredor2: { p: [9.2, 1.6, 6.2], t: [9.2, 1.3, 16] },
		frente: { p: [8.6, 1.6, 29.3], t: [3.6, 1.7, 23.9] },
		frente_p: { p: [8.8, 1.6, 29.5], t: [4.2, 1.8, 23.9] },
		garagem: { p: [6.6, 1.6, 28.6], t: [6.6, 1.3, 20] },
		fachada: { p: [4.85, 1.6, 30 + 11], t: [4.85, 1.45, 30] },
		fachada_p: { p: [4.85, 1.65, 30 + 16.5], t: [4.85, 1.6, 30] },
		calcada: { p: [10.6, 1.6, 30.8], t: [3.0, 1.2, 29.8] }
	});
	let fly = null;
	function go(name, cutOverride) {
		const v = (camera.aspect < 0.9 && VIEWS[name + '_p']) || VIEWS[name]; if (!v) return;
		if ((name.startsWith('corredor') || ['fachada', 'calcada', 'frente', 'garagem'].includes(name)) && !houseG.visible) { houseG.visible = true; setSun({}); ui.onHouse && ui.onHouse(true); }
		if (rtOn) setRT(false);
		setCut(cutOverride ?? (name === 'planta' || name === 'maquete'));
		fly = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: new THREE.Vector3(...v.p), q1: new THREE.Vector3(...v.t) };
		if (camera.position.lengthSq() === 0) { fly.t0 = -1e9; }
		if (walk) setWalk(false);
		dirty();
	}
	function stepFly() {
		if (!fly) return;
		const k = Math.min(1, (performance.now() - fly.t0) / 900), e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
		camera.position.lerpVectors(fly.p0, fly.p1, e); controls.target.lerpVectors(fly.q0, fly.q1, e);
		need = true; if (k >= 1) fly = null;
	}

	// ---------- atalhos clicáveis sobre a maquete
	const HOTS = [
		['bancada', 'Bancada', [0.3, 1.25, 1.4]], ['churrasqueira', 'Churrasqueira', [0.4, 2.0, 3.25]], ['mesa', 'Mesa', [3.25, 1.05, 2.15]],
		['poltronas', 'Poltronas', [4.4, 1.0, 0.45]], ['tela', 'Tela / projetor', [6.4, 2.45, 2.2]], ['lavabo', 'Lavabo', [7.3, 2.0, 0.8]], ['deposito', 'Depósito', [8.85, 2.0, 0.8]],
		['lavanderia', 'Lavanderia', [7.8, 2.0, 2.7]], ['quintal', 'Quintal', [5.0, 1.2, 5.0]], ['portao', 'Portão', [0.05, 2.4, 5.25]], ['corredor', 'Corredor 1 m', [0.5, 1.6, PATIO + 1]], ['corredor2', 'Corredor 1 m', [9.2, 1.6, PATIO + 1]], ['frente', 'Área da frente', [3.0, 2.4, 26.6]], ['fachada', 'Fachada', [4.85, 3.3, 30.2]], ['telhado', 'Telhado', [4.8, 4.0, 2.0]]
	];
	const hotLayer = document.createElement('div'); hotLayer.className = 'hots'; el.appendChild(hotLayer);
	hotLayer.innerHTML = HOTS.map(([k, n]) => `<button class="hot" data-k="${k}">${n}</button>`).join('');
	const hotEls = [...hotLayer.children];
	hotLayer.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { go(b.dataset.k, ['telhado', 'quintal', 'portao', 'corredor', 'corredor2'].includes(b.dataset.k) ? false : undefined); ui.onView && ui.onView(b.dataset.k); } });
	let showHots = true;
	const hv = new THREE.Vector3();
	function placeHots() {
		hotLayer.style.display = showHots && !rtOn ? '' : 'none';
		if (!showHots || rtOn) return;
		const w = el.clientWidth, h = el.clientHeight;
		HOTS.forEach(([k, , pos], i) => {
			hv.set(...pos).project(camera);
			const street = houseG.visible && camera.position.z > PATIO + HD + 0.2;
			const vis = !(street && k !== 'fachada' && k !== 'frente') && !((k.startsWith('corredor') || k === 'fachada' || k === 'frente') && !houseG.visible) && hv.z < 1 && Math.abs(hv.x) < 1.05 && Math.abs(hv.y) < 1.05 && camera.position.distanceTo(new THREE.Vector3(...pos)) > 0.9;
			const b = hotEls[i]; b.style.display = vis ? '' : 'none';
			if (vis) b.style.transform = `translate(${(hv.x * 0.5 + 0.5) * w}px,${(-hv.y * 0.5 + 0.5) * h}px) translate(-50%,-50%)`;
		});
	}

	// ---------- modo andar (primeira pessoa): arrastar olha em volta, WASD/setas andam, duplo clique vai até o ponto
	let walk = false; const keys = {};
	function setWalk(on) {
		walk = on;
		if (on) {
			if (rtOn) setRT(false);
			fly = null;
			const dir = controls.target.clone().sub(camera.position); dir.y = 0; dir.normalize();
			if (camera.position.y > 3 || camera.position.y < 1) { camera.position.set(3.2, 1.6, 4.6); dir.set(-0.6, 0, -0.8).normalize(); }
			camera.position.y = 1.6;
			controls.target.copy(camera.position).addScaledVector(dir, 0.05);
			controls.enableZoom = false; controls.enablePan = false; controls.rotateSpeed = -0.35; controls.minDistance = 0.01; controls.maxDistance = 0.1;
			setCut(false);
		} else {
			controls.enableZoom = true; controls.enablePan = true; controls.rotateSpeed = 0.6; controls.minDistance = 0.5; controls.maxDistance = 25;
			const dir = controls.target.clone().sub(camera.position).normalize(); controls.target.copy(camera.position).addScaledVector(dir, 2.5);
		}
		controls.update(); ui.onWalk && ui.onWalk(on); dirty();
	}
	addEventListener('keydown', e => { if (!walk || e.target.closest?.('input,textarea')) return; const k = e.key.toLowerCase(); if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) { keys[k] = true; e.preventDefault(); } });
	addEventListener('keyup', e => { keys[e.key.toLowerCase()] = false; });
	const clock = new THREE.Clock();
	function stepWalk() {
		const dt = Math.min(clock.getDelta(), 0.05);
		if (!walk) return;
		const f = (keys.w || keys.arrowup ? 1 : 0) - (keys.s || keys.arrowdown ? 1 : 0), r = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
		if (!f && !r) return;
		const fw = controls.target.clone().sub(camera.position); fw.y = 0; fw.normalize();
		const rt = new THREE.Vector3(-fw.z, 0, fw.x);
		const mv = fw.multiplyScalar(f).add(rt.multiplyScalar(r)).normalize().multiplyScalar(1.6 * dt);
		camera.position.add(mv); controls.target.add(mv); need = true;
	}
	const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
	const pivot = new THREE.Mesh(new THREE.RingGeometry(0.07, 0.1, 32), new THREE.MeshBasicMaterial({ color: 0xe0864a, transparent: true, depthTest: false }));
	pivot.renderOrder = 10; pivot.visible = false; scene.add(pivot);
	let down = null, pivotT = 0;
	renderer.domElement.addEventListener('pointerdown', e => { down = [e.clientX, e.clientY, performance.now()]; });
	// ---------- modo Editar: clicar num item para remover, arrastar, subir/descer, girar, mudar tamanho e cor (guardado neste navegador)
	let editOn = false, sel = null;
	const selBox = new THREE.BoxHelper(undefined, 0xe0864a); selBox.visible = false; selBox.material.depthTest = false; selBox.renderOrder = 11; scene.add(selBox);
	const items = []; (function idx(o) { for (const c of o.children) { if (c === houseG) { idx(c); continue; } c.userData.eid = items.length; c.userData.home = { p: c.position.clone(), r: c.rotation.y, s: c.scale.x }; items.push(c); } })(root);
	const EK = 'maquete-edits-' + items.length;
	let edits = {}; try { edits = JSON.parse(localStorage.getItem(EK) || '{}'); } catch (e) { edits = {}; }

	// itens adicionados (catálogo, foto, modelo 3D): ficam num grupo próprio e guardados à parte
	const addG = new THREE.Group(); root.add(addG);
	const AK = 'maquete-added-v1';
	let added = []; try { added = JSON.parse(localStorage.getItem(AK) || '[]'); } catch (e) { added = []; }
	const saveAdded = () => { try { localStorage.setItem(AK, JSON.stringify(added))} catch (e) { ui.onError && ui.onError(new Error('Sem espaço no navegador para guardar este item.')); } };
	const recOf = o => o.userData.addId != null ? (added.find(a => a.id === o.userData.addId) || {}).e || {} : (edits[o.userData.eid] || {});
	const recFor = o => { if (o.userData.addId != null) { const a = added.find(a => a.id === o.userData.addId); return a.e || (a.e = {}); } return edits[o.userData.eid] || (edits[o.userData.eid] = {}); };

	// giro e escala em volta do centro do item (apoiado no chão, ou preso no teto se estiver no alto)
	const _b = new THREE.Box3(), _v = new THREE.Vector3();
	function pivotOf(o) {
		const h = o.userData.home;
		if (!h.c) {
			const keep = [o.position.clone(), o.rotation.y, o.scale.x, o.visible];
			o.position.copy(h.p); o.rotation.y = h.r; o.scale.setScalar(h.s); o.visible = true; o.updateMatrixWorld(true);
			_b.setFromObject(o);
			if (_b.isEmpty()) h.c = h.p.clone();
			else { const c = _b.getCenter(new THREE.Vector3()); h.c = new THREE.Vector3(c.x, _b.min.y > 1.2 ? _b.max.y : _b.min.y, c.z); }
			o.position.copy(keep[0]); o.rotation.y = keep[1]; o.scale.setScalar(keep[2]); o.visible = keep[3];
		}
		return h.c;
	}
	function applyEdit(o) {
		const e = recOf(o), h = o.userData.home, c = pivotOf(o);
		o.visible = !e.del && !(cut && cutaway.includes(o)); o.userData.del = !!e.del;
		const ry = e.ry || 0, s = e.sc || 1;
		_v.copy(h.p).sub(c).applyAxisAngle(THREE.Object3D.DEFAULT_UP, ry).multiplyScalar(s);
		o.position.copy(c).add(_v); o.position.x += e.dx || 0; o.position.y += e.dy || 0; o.position.z += e.dz || 0;
		o.rotation.y = h.r + ry; o.scale.setScalar(h.s * s);
		if (o.userData.hasLight && o.userData.addId != null) { setTempOn(o, e.temp || o.userData.baseTemp); setPowOn(o, e.pow || 1); }
		o.traverse(m => {
			if (!m.isMesh || m.userData.keepColor) return;
			if (e.color) { if (!m.userData.origMat) { m.userData.origMat = m.material; m.material = m.material.clone(); } m.material.color.set(e.color); if (m.material.map && !m.userData.keepMap) m.material.map = null; m.material.needsUpdate = true; }
			else if (m.userData.origMat) { m.material = m.userData.origMat; delete m.userData.origMat; }
		});
	}
	for (const o of items) if (edits[o.userData.eid]) applyEdit(o);
	const saveEdits = () => { try { localStorage.setItem(EK, JSON.stringify(edits)); } catch (e) {} };
	function itemOf(obj) { let o = obj; while (o.parent && o.parent !== root && o.parent !== houseG && o.parent !== addG) o = o.parent; return (o.userData.eid != null || o.userData.addId != null) ? o : null; }

	// ---- catálogo de itens prontos (medidas reais, em metros)
	const capture = fn => { const n = root.children.length; fn(); const g = new THREE.Group(); for (const c of root.children.slice(n)) g.add(c); return g; };
	function lampLight(g, y) {
		const l = new THREE.PointLight(0xffc27a, 0, 6, 2); l.position.set(0, y, 0); g.add(l); addLights.push(l);
		const b = new THREE.Mesh(new THREE.SphereGeometry(0.035, 12, 8), M.bulb); b.position.set(0, y, 0); g.add(b);
	}
	const cord = (g, len, x = 0) => { const c = cyl(0.004, 0.004, len, M.black, x, -len / 2, 0, 6, g); c.castShadow = false; return c; };
	function fabricTex(cols, stripe = 24) {
		const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
		for (let i = 0; i < 256; i += stripe) { g.fillStyle = cols[(i / stripe) % cols.length]; g.fillRect(0, i, 256, stripe); }
		g.globalAlpha = 0.08; for (let i = 0; i < 2000; i++) { g.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; g.fillRect(Math.random() * 256, Math.random() * 256, 2, 1); }
		const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; return t;
	}
	// janela genérica: largura w, altura h, cor do caixilho, folhas na horizontal e divisões na vertical (y = 0 no peitoril; frente para +z)
	function win(w, h, col, nx, ny, wood) {
		const g = new THREE.Group(), fm = wood ? std({ map: T_.wood, color: col, roughness: 0.5 }) : std({ color: col, roughness: 0.4, metalness: 0.3 }), f = 0.04;
		box(-w / 2, w / 2, 0, f, -0.04, 0.04, fm, 1, g); box(-w / 2, w / 2, h - f, h, -0.04, 0.04, fm, 1, g);
		box(-w / 2, -w / 2 + f, 0, h, -0.04, 0.04, fm, 1, g); box(w / 2 - f, w / 2, 0, h, -0.04, 0.04, fm, 1, g);
		for (let i = 1; i < nx; i++) { const x = -w / 2 + w * i / nx; box(x - 0.015, x + 0.015, 0, h, -0.03, 0.03, fm, 1, g); }
		for (let j = 1; j < ny; j++) { const y = h * j / ny; box(-w / 2, w / 2, y - 0.012, y + 0.012, -0.03, 0.03, fm, 1, g); }
		const gl = box(-w / 2 + f, w / 2 - f, f, h - f, -0.006, 0.006, M.glass, 1, g); gl.userData.keepColor = true; gl.castShadow = false;
		return g;
	}
	// pergolado genérico: largura w (x), fundo d (z a partir de 0, preso na parede), altura hh, réguas a cada passo
	function pergola(w, d, hh, mat, step) {
		const g = new THREE.Group();
		for (const x of [-w / 2, w / 2 - 0.11]) box(x, x + 0.11, 0, hh - 0.11, d - 0.11, d, mat, 1, g);
		box(-w / 2, w / 2, hh - 0.22, hh - 0.11, d - 0.11, d, mat, 1, g); box(-w / 2, w / 2, hh - 0.22, hh - 0.11, 0, 0.11, mat, 1, g);
		for (let x = -w / 2; x < w / 2 - 0.05; x += step) box(x, x + 0.11, hh - 0.11, hh, -0.05, d + 0.12, mat, 1, g);
		return g;
	}
	const CAT = {
		pend_cone: { n: 'Pendente cone preto', hang: true, b() { const g = new THREE.Group(); cord(g, 0.75); const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.2, 0.26, 40, 1, true), std({ color: 0x1b1b1b, roughness: 0.45, metalness: 0.6, side: THREE.DoubleSide })); sh.position.y = -0.88; sh.castShadow = true; g.add(sh); lampLight(g, -0.92); return g; } },
		pend_dome: { n: 'Pendente cúpula dourada', hang: true, b() { const g = new THREE.Group(); cord(g, 0.7); const sh = new THREE.Mesh(new THREE.SphereGeometry(0.24, 40, 16, 0, Math.PI * 2, 0, Math.PI / 2), std({ color: 0xb08d57, roughness: 0.3, metalness: 0.85, side: THREE.DoubleSide })); sh.position.y = -0.94; sh.castShadow = true; g.add(sh); lampLight(g, -0.82); return g; } },
		pend_rattan: { n: 'Pendente de palha (rattan)', hang: true, b() { const g = new THREE.Group(); cord(g, 0.6); const m = M.rattan.clone(); m.side = THREE.DoubleSide; m.map = M.rattan.map.clone(); m.map.repeat.set(6, 3); m.map.needsUpdate = true; const sh = new THREE.Mesh(new THREE.SphereGeometry(0.3, 40, 24, 0, Math.PI * 2, 0, Math.PI * 0.72), m); sh.position.y = -0.9; sh.castShadow = true; g.add(sh); lampLight(g, -0.9); return g; } },
		pend_trio: { n: 'Trio de globos de vidro', hang: true, b() { const g = new THREE.Group(); box(-0.45, 0.45, -0.03, 0, -0.04, 0.04, M.black, 1, g); const glass = phys({ color: 0xfff6e8, roughness: 0.15, transmission: 0.6, thickness: 0.05, transparent: true, opacity: 0.85 }); [[-0.35, 0.7], [0, 0.9], [0.35, 0.6]].forEach(([x, l]) => { cord(g, l, x); const s = new THREE.Mesh(new THREE.SphereGeometry(0.11, 32, 20), glass); s.position.set(x, -l - 0.1, 0); g.add(s); const lt = new THREE.PointLight(0xffc27a, 0, 4, 2); lt.position.copy(s.position); g.add(lt); addLights.push(lt); }); return g; } },
		pend_linear: { n: 'Pendente linear de LED 1,20 m', hang: true, b() { const g = new THREE.Group(); cord(g, 0.85, -0.5); cord(g, 0.85, 0.5); box(-0.6, 0.6, -0.9, -0.85, -0.03, 0.03, M.black, 1, g); const led = box(-0.58, 0.58, -0.902, -0.899, -0.02, 0.02, M.led, 1, g); led.castShadow = false; lampLight(g, -0.95); return g; } },
		lustre: { n: 'Lustre de cristal', hang: true, b() { const g = new THREE.Group(); cord(g, 0.45); const ring = new THREE.Mesh(new THREE.TorusGeometry(0.32, 0.012, 8, 48), std({ color: 0xd8c08a, metalness: 0.9, roughness: 0.25 })); ring.rotation.x = Math.PI / 2; ring.position.y = -0.5; g.add(ring); const cr = phys({ color: 0xffffff, roughness: 0.02, transmission: 0.9, thickness: 0.02, ior: 1.6 }); for (let i = 0; i < 28; i++) { const a = i / 28 * Math.PI * 2, r = 0.3 - (i % 2) * 0.12, d = new THREE.Mesh(new THREE.OctahedronGeometry(0.025), cr); d.scale.y = 1.8; d.position.set(Math.cos(a) * r, -0.58 - (i % 3) * 0.06, Math.sin(a) * r); g.add(d); } lampLight(g, -0.55); return g; } },
		rede: { n: 'Rede de dormir (no teto)', hang: true, b() {
			const g = new THREE.Group(), L = 2.3, Wd = 1.15;
			const geo = new THREE.PlaneGeometry(L, Wd, 40, 12); const p = geo.attributes.position;
			for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getY(i); const u = x / (L / 2), v = z / (Wd / 2); const narrow = 0.25 + 0.75 * Math.sqrt(Math.max(0, 1 - u * u)); p.setXYZ(i, x, -1.8 - 0.45 * (1 - u * u) + 0.28 * v * v * narrow, z * narrow); }
			geo.computeVertexNormals();
			const cloth = new THREE.Mesh(geo, std({ map: fabricTex(['#c9473a', '#e9b44c', '#2f6f73', '#f1e6d2', '#9c3d54']), roughness: 0.95, side: THREE.DoubleSide })); cloth.castShadow = true; cloth.receiveShadow = true; cloth.userData.keepMap = true; g.add(cloth);
			for (const sx of [-1, 1]) {
				const a = new THREE.Vector3(sx * L / 2, -1.8, 0), b = new THREE.Vector3(sx * (L / 2 + 0.55), -0.02, 0), mid = a.clone().add(b).multiplyScalar(0.5);
				const r = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, a.distanceTo(b), 6), std({ color: 0xe8dcc4, roughness: 1 })); r.position.copy(mid); r.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize()); g.add(r);
				box(b.x - 0.04, b.x + 0.04, -0.02, 0, -0.04, 0.04, M.steel, 1, g);
			}
			return g; } },
		tapete: { n: 'Tapete 2,00 × 1,40 m', b() { const c = document.createElement('canvas'); c.width = 512; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#d8ccb6'; x.fillRect(0, 0, 512, 360); x.strokeStyle = '#8a6a4a'; x.lineWidth = 14; x.strokeRect(24, 24, 464, 312); x.globalAlpha = 0.08; for (let i = 0; i < 6000; i++) { x.fillStyle = Math.random() < 0.5 ? '#000' : '#fff'; x.fillRect(Math.random() * 512, Math.random() * 360, 2, 2); } const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; const g = new THREE.Group(); const m = box(-1, 1, 0.001, 0.012, -0.7, 0.7, std({ map: t, roughness: 1 }), 1, g); m.userData.keepMap = true; m.castShadow = false; return g; } },
		planta: { n: 'Planta grande (ave-do-paraíso)', b: () => capture(() => birdOfParadise(0, 0, 1)) },
		figueira: { n: 'Figueira-lira', b: () => capture(() => fiddleLeaf(0, 0, 1)) },
		poltrona: { n: 'Poltrona de madeira', b: () => capture(() => armchair(0, 0, 0)) },
		cadeira: { n: 'Cadeira da mesa', b: () => capture(() => chair(0, 0, 0)) },
		puff: { n: 'Puff redondo', b() { const g = new THREE.Group(); const m = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.23, 0.4, 40), std({ color: 0xb9a588, roughness: 0.95 })); m.position.y = 0.2; m.castShadow = true; g.add(m); return g; } },
		jan_vert: { n: 'Janela vertical preta 0,80 × 1,80', y: 0.4, b: () => win(0.8, 1.8, 0x1e1e1e, 2, 2) },
		jan_4f: { n: 'Janela de correr 4 folhas 1,50 × 1,10', y: 1.0, b: () => win(1.5, 1.1, 0xf2f2f0, 4, 1) },
		jan_madeira: { n: 'Janela de madeira 1,20 × 1,10', y: 1.0, b: () => win(1.2, 1.1, 0x8a6a4a, 2, 1, true) },
		jan_basc: { n: 'Janela basculante 0,60 × 0,60', y: 1.5, b: () => win(0.6, 0.6, 0x2a2a2a, 1, 3) },
		jan_alta: { n: 'Janela alta estreita 0,30 × 1,20', y: 0.9, b: () => win(0.3, 1.2, 0x1e1e1e, 1, 2) },
		porta_piv: { n: 'Porta pivotante de madeira 1,10 × 2,40', b() { const g = new THREE.Group(); const m = box(-0.55, 0.55, 0, 2.4, -0.03, 0.03, std({ map: T_.wood, color: 0x9a7a5a, roughness: 0.5 }), 1, g); m.userData.keepMap = true; box(0.35, 0.38, 0.6, 1.8, 0.03, 0.08, M.black, 1, g); return g; } },
		perg_madeira: { n: 'Pergolado de madeira 3,70 × 2,00', b: () => pergola(3.71, 2.0, 3.29, std({ map: T_.wood, color: 0x8a6a50, roughness: 0.6 }), 0.26) },
		perg_metal: { n: 'Pergolado de metal preto 3,00 × 2,50', b: () => pergola(3.0, 2.5, 2.9, std({ color: 0x1e1e1e, roughness: 0.4, metalness: 0.6 }), 0.2) },
		perg_vidro: { n: 'Pergolado de madeira com vidro 3,70 × 2,00', b() { const g = pergola(3.71, 2.0, 3.29, std({ map: T_.wood, color: 0x8a6a50, roughness: 0.6 }), 0.5); const v = box(-1.85, 1.85, 3.3, 3.31, 0, 2.0, phys({ color: 0xffffff, roughness: 0.05, transmission: 0.9, thickness: 0.01 }), 1, g); v.userData.keepColor = true; return g; } },
		arandela: { n: 'Arandela preta de parede', y: 1.7, b() { const g = new THREE.Group(); box(-0.05, 0.05, 0, 0.18, 0, 0.1, M.black, 1, g); const b = box(-0.03, 0.03, -0.02, 0, 0.02, 0.08, M.bulb, 1, g); b.castShadow = false; lampLight(g, -0.1); return g; } },
		banqueta: { n: 'Banqueta alta', b() { const g = new THREE.Group(); cyl(0.19, 0.19, 0.04, M.chairWood, 0, 0.75, 0, 32, g); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, l = cyl(0.012, 0.012, 0.76, M.black, Math.cos(a) * 0.14, 0.37, Math.sin(a) * 0.14, 8, g); l.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12); } const r = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.008, 6, 32), M.black); r.rotation.x = Math.PI / 2; r.position.y = 0.28; g.add(r); return g; } }
	};

	// ---- luzes que dá para colocar clicando no teto, na parede ou no chão (funcionam com o botão Luzes)
	// origem: teto = superfície do teto (peça cresce para baixo); parede = face da parede (peça cresce para +z); chão = piso (para cima)
	const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
	function glow(t) { const m = std({ color: 0xffffff, emissive: TEMP[t || 'quente'], emissiveIntensity: 0 }); m.userData.glow = true; addGlows.push(m); return m; }
	function mkSpot(g, pos, dir, angle, k, dist = 7) {
		const l = new THREE.SpotLight(TEMP.quente, 0, dist, angle, 0.55, 2); l.position.copy(pos); l.target.position.copy(pos).add(dir);
		g.add(l, l.target); l.userData.k = k; addLights.push(l); return l;
	}
	function mkPoint(g, pos, k, dist = 6) { const l = new THREE.PointLight(TEMP.quente, 0, dist, 2); l.position.copy(pos); l.userData.k = k; g.add(l); addLights.push(l); return l; }
	const lensM = (m) => { m.castShadow = false; m.userData.keepColor = true; return m; };
	const LCAT = {
		spot: { n: 'Spot embutido', where: 'teto', b() { const g = new THREE.Group(); cyl(0.05, 0.05, 0.01, M.white, 0, -0.005, 0, 24, g); lensM(cyl(0.032, 0.032, 0.004, glow(), 0, -0.012, 0, 20, g)); mkSpot(g, V3(0, -0.03, 0), V3(0, -1, 0), 0.5, 4); return g; } },
		spot_dir: { n: 'Spot direcionável preto', where: 'teto', b() { const g = new THREE.Group(); cyl(0.012, 0.012, 0.08, M.black, 0, -0.04, 0, 8, g); const c = cyl(0.04, 0.04, 0.12, M.black, 0, -0.11, 0.02, 20, g); c.rotation.x = 0.45; lensM(cyl(0.03, 0.03, 0.004, glow(), 0, -0.16, 0.045, 16, g)).rotation.x = 0.45; mkSpot(g, V3(0, -0.17, 0.05), V3(0, -1, 0.5), 0.4, 5); return g; } },
		plafon: { n: 'Plafon LED redondo', where: 'teto', b() { const g = new THREE.Group(); cyl(0.16, 0.16, 0.03, M.white, 0, -0.015, 0, 40, g); lensM(cyl(0.14, 0.14, 0.004, glow(), 0, -0.032, 0, 40, g)); mkPoint(g, V3(0, -0.12, 0), 1.6, 6); return g; } },
		trilho: { n: 'Trilho com 3 spots', where: 'teto', b() { const g = new THREE.Group(); box(-0.6, 0.6, -0.035, 0, -0.02, 0.02, M.black, 1, g); for (const x of [-0.4, 0, 0.4]) { const c = cyl(0.035, 0.035, 0.11, M.black, x, -0.1, 0.02, 16, g); c.rotation.x = 0.35; lensM(cyl(0.027, 0.027, 0.004, glow(), x, -0.15, 0.04, 16, g)).rotation.x = 0.35; } mkSpot(g, V3(0, -0.16, 0.05), V3(0, -1, 0.35), 0.85, 7); return g; } },
		pend_cone: { n: 'Pendente cone preto', where: 'teto', b: () => CAT.pend_cone.b() },
		pend_dome: { n: 'Pendente cúpula dourada', where: 'teto', b: () => CAT.pend_dome.b() },
		pend_trio: { n: 'Trio de globos de vidro', where: 'teto', b: () => CAT.pend_trio.b() },
		lustre: { n: 'Lustre de cristal', where: 'teto', b: () => CAT.lustre.b() },
		arandela_ud: { n: 'Arandela cilíndrica (luz para cima e para baixo)', where: 'parede', b() { const g = new THREE.Group(); box(-0.03, 0.03, -0.03, 0.03, 0, 0.04, M.black, 1, g); cyl(0.045, 0.045, 0.22, M.black, 0, 0, 0.09, 24, g); lensM(cyl(0.035, 0.035, 0.004, glow(), 0, 0.111, 0.09, 16, g)); lensM(cyl(0.035, 0.035, 0.004, glow(), 0, -0.111, 0.09, 16, g)); mkSpot(g, V3(0, 0.12, 0.09), V3(0, 1, 0.08), 0.32, 2.5, 4); mkSpot(g, V3(0, -0.12, 0.09), V3(0, -1, 0.08), 0.32, 2.5, 4); return g; } },
		arandela: { n: 'Arandela preta (luz para baixo)', where: 'parede', b() { const g = new THREE.Group(); box(-0.06, 0.06, -0.1, 0.1, 0, 0.1, M.black, 1, g); lensM(box(-0.045, 0.045, -0.102, -0.1, 0.01, 0.09, glow(), 1, g)); mkSpot(g, V3(0, -0.11, 0.05), V3(0, -1, 0.2), 0.6, 2.5, 4); return g; } },
		refletor: { n: 'Refletor LED de parede', where: 'parede', b() { const g = new THREE.Group(); box(-0.02, 0.02, -0.02, 0.02, 0, 0.1, M.black, 1, g); const h = new THREE.Group(); h.position.set(0, 0, 0.12); h.rotation.x = 0.55; g.add(h); box(-0.11, 0.11, -0.08, 0.08, -0.025, 0.025, M.black, 1, h); lensM(box(-0.095, 0.095, -0.065, 0.065, 0.025, 0.028, glow(), 1, h)); mkSpot(g, V3(0, -0.02, 0.16), V3(0, -0.55, 1), 0.75, 7, 14); return g; } },
		balizador: { n: 'Balizador de parede (luz baixa)', where: 'parede', b() { const g = new THREE.Group(); box(-0.06, 0.06, -0.04, 0.04, 0, 0.012, M.black, 1, g); lensM(box(-0.045, 0.045, -0.03, -0.005, 0.012, 0.014, glow(), 1, g)); mkSpot(g, V3(0, -0.02, 0.03), V3(0, -0.45, 1), 0.9, 1, 3); return g; } },
		fita: { n: 'Fita de LED linear 1,00 m', where: 'parede', b() { const g = new THREE.Group(); box(-0.5, 0.5, -0.012, 0.012, 0, 0.015, M.steel, 1, g); lensM(box(-0.49, 0.49, -0.008, 0.008, 0.015, 0.017, glow(), 1, g)); mkPoint(g, V3(0, 0, 0.12), 0.7, 3); return g; } },
		espeto: { n: 'Espeto de jardim (ilumina planta ou parede)', where: 'chao', b() { const g = new THREE.Group(); cyl(0.008, 0.004, 0.2, M.black, 0, 0.1, 0, 6, g); const c = cyl(0.04, 0.035, 0.1, M.black, 0, 0.24, 0, 16, g); c.rotation.x = -0.35; lensM(cyl(0.03, 0.03, 0.004, glow(), 0, 0.29, -0.018, 16, g)).rotation.x = -0.35; mkSpot(g, V3(0, 0.3, -0.02), V3(0, 1, -0.35), 0.45, 3.5, 6); return g; } },
		poste: { n: 'Poste baixo de jardim 0,60 m', where: 'chao', b() { const g = new THREE.Group(); cyl(0.03, 0.03, 0.55, M.black, 0, 0.275, 0, 12, g); lensM(cyl(0.05, 0.05, 0.06, glow(), 0, 0.58, 0, 20, g)); cyl(0.065, 0.065, 0.015, M.black, 0, 0.62, 0, 20, g); mkPoint(g, V3(0, 0.55, 0), 0.7, 4); return g; } }
	};
	// cor da luz: troca a cor das lâmpadas e do brilho de um item; força: multiplica a intensidade
	function setTempOn(g, t) {
		g.traverse(o => {
			if (o.isLight) o.color.set(TEMP[t]);
			else if (o.isMesh && o.material === M.bulb) { o.material = glow(t); o.userData.keepColor = true; }
			else if (o.isMesh && o.material.userData && o.material.userData.glow) { o.material.emissive.set(TEMP[t]); o.userData.keepColor = true; }
		});
	}
	const setPowOn = (g, p) => g.traverse(o => { if (o.isLight) o.userData.pow = p; });
	function setHouseTemp(t) {
		houseTemp = t; try { localStorage.setItem('maquete-temp', t); } catch (e) {}
		M.led.emissive.set(TEMP[t]); M.bulb.emissive.set(TEMP[t]); pLight.color.set(TEMP[t]); for (const l of roomLights) l.color.set(TEMP[t]);
		if (pt && rtOn && pt.scene) { pt.updateLights(); pt.updateMaterials(); }
		need = true;
	}

	// modo "colocar luz": cada clique no teto/parede/chão coloca uma luz, até clicar em Terminar ou apertar Esc
	let placing = null;
	const WHERE = { teto: 'Clique no teto (por baixo) onde quer a luz.', parede: 'Clique na parede onde quer a luz.', chao: 'Clique no chão ou no jardim onde quer a luz.' };
	function placeLight(key, temp) {
		placing = key && LCAT[key] ? { key, temp: temp || houseTemp } : null;
		if (placing) { if (walk) setWalk(false); if (editOn) setEdit(false); if (rtOn) setRT(false); }
		renderer.domElement.style.cursor = placing ? 'crosshair' : '';
		ui.onPlacing && ui.onPlacing(placing ? LCAT[key].n + ': ' + WHERE[LCAT[key].where] + ' Pode colocar várias.' : null);
	}
	addEventListener('keydown', e => { if (placing && e.key === 'Escape') placeLight(null); });
	async function placeAt(e) {
		rayAt(e);
		const hit = ray.intersectObjects(root.children, true).find(h => { let o = h.object; while (o) { if (!o.visible) return false; o = o.parent; } return !h.object.isLine && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.3); });
		if (!hit || !hit.face) return;
		const n = hit.face.normal.clone().transformDirection(hit.object.matrixWorld).normalize(), where = LCAT[placing.key].where;
		const bad = where === 'teto' ? n.y > -0.5 : where === 'parede' ? Math.abs(n.y) > 0.5 : n.y < 0.5;
		if (bad) { ui.onPlacing && ui.onPlacing('Esse lugar não serve: ' + WHERE[where], true); return; }
		const p = hit.point.clone().addScaledVector(n, 0.003);
		const at = { x: +p.x.toFixed(3), y: +p.y.toFixed(3), z: +p.z.toFixed(3), r: where === 'parede' ? Math.atan2(n.x, n.z) : 0 };
		await addItem({ type: 'light', key: placing.key, temp: placing.temp, at });
		ui.onPlacing && ui.onPlacing(LCAT[placing.key].n + ' colocada. Clique em outro lugar para mais uma, ou em Terminar.');
	}

	// ---- itens a partir de arquivo: foto (recorte com fundo branco removido) ou modelo 3D .glb
	const IDB = (() => { let dbp = null; const db = () => dbp || (dbp = new Promise((res, rej) => { const r = indexedDB.open('maquete-files', 1); r.onupgradeneeded = () => r.result.createObjectStore('f'); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); }));
		return { put: (k, v) => db().then(d => new Promise((res, rej) => { const t = d.transaction('f', 'readwrite'); t.objectStore('f').put(v, k); t.oncomplete = res; t.onerror = () => rej(t.error); })),
			get: k => db().then(d => new Promise((res, rej) => { const r = d.transaction('f').objectStore('f').get(k); r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); })),
			del: k => db().then(d => new Promise(res => { const t = d.transaction('f', 'readwrite'); t.objectStore('f').delete(k); t.oncomplete = res; })) };
	})();
	async function cutout(blob, removeBg) {
		const img = await createImageBitmap(blob);
		const k = Math.min(1, 1024 / Math.max(img.width, img.height)), w = Math.round(img.width * k), h = Math.round(img.height * k);
		const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0, w, h);
		if (removeBg) {
			const d = x.getImageData(0, 0, w, h), p = d.data;
			// fundo = cor dos cantos; remove o que for parecido e ligado à borda (preenchimento a partir das bordas)
			const corners = [[0, 0], [w - 1, 0], [0, h - 1], [w - 1, h - 1]].map(([i, j]) => { const o = (j * w + i) * 4; return [p[o], p[o + 1], p[o + 2]]; });
			const bg = corners.reduce((a, b) => [a[0] + b[0] / 4, a[1] + b[1] / 4, a[2] + b[2] / 4], [0, 0, 0]);
			const near = o => Math.abs(p[o] - bg[0]) + Math.abs(p[o + 1] - bg[1]) + Math.abs(p[o + 2] - bg[2]) < 60;
			const seen = new Uint8Array(w * h), st = [];
			for (let i = 0; i < w; i++) st.push(i, (h - 1) * w + i); for (let j = 0; j < h; j++) st.push(j * w, j * w + w - 1);
			while (st.length) { const q = st.pop(); if (seen[q]) continue; seen[q] = 1; const o = q * 4; if (!near(o)) continue; p[o + 3] = 0; const i = q % w, j = (q / w) | 0; if (i > 0) st.push(q - 1); if (i < w - 1) st.push(q + 1); if (j > 0) st.push(q - w); if (j < h - 1) st.push(q + w); }
			x.putImageData(d, 0, 0);
		}
		return { c, aspect: h / w };
	}
	async function buildFile(rec) {
		const blob = await IDB.get(rec.file);
		if (!blob) throw new Error('Arquivo do item não encontrado neste navegador.');
		const g = new THREE.Group();
		if (rec.type === 'glb') {
			const { GLTFLoader } = await import('three/examples/jsm/loaders/GLTFLoader.js');
			const gl = await new GLTFLoader().parseAsync(await blob.arrayBuffer(), '');
			const m = gl.scene; m.traverse(o => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; } });
			const bb = new THREE.Box3().setFromObject(m), size = bb.getSize(new THREE.Vector3()), k = (rec.size || 1) / Math.max(size.x, size.y, size.z);
			m.scale.setScalar(k); bb.setFromObject(m); const ctr = bb.getCenter(new THREE.Vector3());
			m.position.set(-ctr.x, rec.hang ? -bb.max.y : -bb.min.y, -ctr.z); g.add(m);
		} else {
			const { c, aspect } = await cutout(blob, rec.bg !== false);
			const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
			const w = rec.size || 0.6, h = w * aspect;
			const geo = new THREE.PlaneGeometry(w, h); geo.translate(0, rec.hang ? -h / 2 : h / 2, 0);
			const m = new THREE.Mesh(geo, std({ map: t, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7 }));
			m.castShadow = true; m.userData.keepMap = true; m.userData.billboard = true; g.add(m);
			if (rec.hang) lampLight(g, -h * 0.6);
			if (rec.hang) cord(g, 0.001);
		}
		return g;
	}
	const billboards = [];
	async function spawn(rec) {
		const g = rec.type === 'cat' ? CAT[rec.key].b() : rec.type === 'light' ? LCAT[rec.key].b() : await buildFile(rec);
		{ let hl = false; g.traverse(o => { if (o.isLight) hl = true; }); g.userData.hasLight = hl; g.userData.baseTemp = rec.temp || 'quente'; }
		g.position.set(rec.x, rec.y, rec.z); g.rotation.y = rec.r || 0;
		g.userData.addId = rec.id; g.userData.home = { p: g.position.clone(), r: g.rotation.y, s: 1 };
		addG.add(g); applyEdit(g);
		g.traverse(o => { if (o.userData.billboard) billboards.push(o); });
		if (rec.replacePend) { const pe = edits[pend.userData.eid] || (edits[pend.userData.eid] = {}); pe.del = true; applyEdit(pend); saveEdits(); }
		setSun({}); shadowDirty = true; need = true;
		if (rtOn) setRT(false);
		return g;
	}
	// onde colocar: no chão à frente da câmera; itens de teto vão para o teto; "trocar o pendente" vai para o lugar do pendente da mesa
	function placeFor(hang, replacePend, baseY = 0) {
		if (replacePend) return { x: tx, y: H, z: tz };
		// o ponto para onde a câmera olha, mantido dentro do terreno
		const p = controls.target.clone();
		p.x = THREE.MathUtils.clamp(p.x, 0.4, LOTW - 0.4); p.z = THREE.MathUtils.clamp(p.z, 0.4, houseG.visible ? QF - 0.4 : PATIO - 0.4);
		return { x: +p.x.toFixed(2), y: hang ? H : baseY, z: +p.z.toFixed(2) };
	}
	let nextId = added.reduce((m, a) => Math.max(m, a.id), 0) + 1;
	async function addItem(spec) {
		snap();
		const hang = spec.type === 'cat' ? !!CAT[spec.key].hang : spec.type === 'light' ? LCAT[spec.key].where === 'teto' : !!spec.hang;
		const rec = { id: nextId++, type: spec.type, key: spec.key, size: spec.size, hang, bg: spec.bg, replacePend: !!spec.replacePend, name: spec.name || (spec.type === 'cat' ? CAT[spec.key].n : spec.type === 'light' ? LCAT[spec.key].n : spec.type === 'glb' ? 'Modelo 3D' : 'Foto'), temp: spec.temp, ...(spec.at || placeFor(hang, spec.replacePend, spec.type === 'cat' ? CAT[spec.key].y || 0 : 0)), r: spec.at ? spec.at.r : 0, e: {} };
		if (spec.blob) { rec.file = 'f' + rec.id + '-' + Date.now(); await IDB.put(rec.file, spec.blob); }
		const g = await spawn(rec);
		added.push(rec); saveAdded();
		if (spec.type !== 'light') { if (!editOn) setEdit(true); select(g); }
		ui.onEdits && ui.onEdits(countEdits());
		return rec.id;
	}
	const countEdits = () => Object.keys(edits).length + added.length;
	setTimeout(async () => { for (const r of added) { try { await spawn(r); } catch (e) { console.warn(e); } } ui.onEdits && ui.onEdits(countEdits()); }, 0);

	// ---- histórico: desfazer / refazer (até 60 passos nesta visita)
	const hist = [], redo = [];
	const state = () => JSON.stringify({ e: edits, a: added });
	function snap() { hist.push(state()); if (hist.length > 60) hist.shift(); redo.length = 0; ui.onHist && ui.onHist(hist.length, 0); }
	async function restore(str) {
		const st = JSON.parse(str); edits = st.e; added = st.a; saveEdits(); saveAdded();
		for (const o of items) applyEdit(o);
		for (const g of [...addG.children]) if (!added.some(a => a.id === g.userData.addId)) g.removeFromParent();
		for (const r of added) { const g = addG.children.find(c => c.userData.addId === r.id); if (g) applyEdit(g); else { try { await spawn(r); } catch (e) { console.warn(e); } } }
		nextId = added.reduce((m, a) => Math.max(m, a.id), nextId - 1) + 1;
		select(null); setSun({}); shadowDirty = true; need = true;
		ui.onEdits && ui.onEdits(countEdits()); ui.onHist && ui.onHist(hist.length, redo.length);
	}
	async function undo() { if (!hist.length) return; redo.push(state()); await restore(hist.pop()); }
	async function redoF() { if (!redo.length) return; hist.push(state()); await restore(redo.pop()); }
	async function resetAll() { snap(); await restore(JSON.stringify({ e: {}, a: [] })); }
	addEventListener('keydown', e => {
		if (!(e.ctrlKey || e.metaKey) || e.target.closest?.('input,textarea')) return;
		const k = e.key.toLowerCase();
		if (k === 'z' && !e.shiftKey) { e.preventDefault(); undo(); } else if (k === 'y' || (k === 'z' && e.shiftKey)) { e.preventDefault(); redoF(); }
	});

	// ---- barra de edição
	const bar = document.createElement('div'); bar.className = 'editbar'; bar.hidden = true; el.appendChild(bar);
	const SW = [['#eef0ee', 'Branco gelo'], ['#e5d8c4', 'Bala de coco'], ['#d9c7a6', 'Areia'], ['#cfcac0', 'Fendi'], ['#b9b6b0', 'Cinza'], ['#5a5a5a', 'Grafite'], ['#1f1f1f', 'Preto'], ['#9aa88a', 'Verde sálvia'], ['#b36a4a', 'Terracota'], ['#2f5d6b', 'Azul petróleo'], ['#8a6a4a', 'Madeira'], ['#d9a441', 'Mostarda']];
	bar.innerHTML = `<div class="eb-h"><button data-h="undo" disabled>↶ Desfazer</button><button data-h="redo" disabled>↷ Refazer</button></div><p class="eb-t">Clique num item da maquete, ou use Adicionar</p><div class="eb-r" hidden><button data-a="del">Remover</button><button data-a="ry">Girar 15°</button><button data-a="ry90">90°</button><button data-a="up">Subir</button><button data-a="dn">Descer</button><button data-a="big">Maior</button><button data-a="small">Menor</button><button data-a="mx-">◀</button><button data-a="mz-">▲</button><button data-a="mz">▼</button><button data-a="mx">▶</button><span class="eb-sw">${SW.map(([c, n]) => `<button data-c="${c}" style="background:${c}" title="${n}" aria-label="Cor ${n}"></button>`).join('')}<label class="eb-pick" title="Escolher qualquer cor">Outra cor<input type="color" value="#d9c7a6"></label></span><button data-a="reset">Voltar ao original</button><span class="eb-l" hidden>Luz: <button data-a="tq">Quente</button><button data-a="tn">Neutra</button><button data-a="tf">Fria</button><button data-a="pw+">Mais forte</button><button data-a="pw-">Mais fraca</button></span></div>`;
	const ebT = bar.querySelector('.eb-t'), ebR = bar.querySelector('.eb-r'), ebL = bar.querySelector('.eb-l');
	{ const prev = ui.onHist; ui.onHist = (h, r) => { bar.querySelector('[data-h=undo]').disabled = !h; bar.querySelector('[data-h=redo]').disabled = !r; prev && prev(h, r); }; }
	function select(o) {
		sel = o; ebR.hidden = !o; ebL.hidden = !(o && o.userData.hasLight && o.userData.addId != null);
		if (o) { selBox.setFromObject(o); selBox.visible = true; ebT.textContent = (o.userData.addId != null ? (added.find(a => a.id === o.userData.addId) || {}).name + ': ' : o.userData.name ? o.userData.name + ': ' : 'Item selecionado: ') + 'arraste para mover, ou use os botões'; }
		else { selBox.visible = false; ebT.textContent = 'Clique num item da maquete, ou use Adicionar'; }
		need = true;
	}
	const r2 = v => Math.round(v * 100) / 100;
	bar.addEventListener('pointerdown', ev => { if (sel && ev.target.closest('.eb-pick')) snap(); });
	bar.addEventListener('input', ev => {
		if (!sel || ev.target.type !== 'color') return;
		recFor(sel).color = ev.target.value; applyEdit(sel); saveEdits(); saveAdded(); shadowDirty = true; need = true;
		ui.onEdits && ui.onEdits(countEdits());
	});
	bar.addEventListener('click', async ev => {
		const b = ev.target.closest('button'); if (!b) return;
		if (b.dataset.h === 'undo') { undo(); return; } if (b.dataset.h === 'redo') { redoF(); return; }
		if (!sel) return;
		snap();
		const e = recFor(sel), a = b.dataset.a;
		if (b.dataset.c) e.color = b.dataset.c;
		else if (a === 'del') {
			if (sel.userData.addId != null) {
				const i = added.findIndex(x => x.id === sel.userData.addId), rec = added[i];
				if (rec && rec.replacePend && !added.some(x => x !== rec && x.replacePend)) { const pe = edits[pend.userData.eid]; if (pe) { delete pe.del; applyEdit(pend); saveEdits(); } }
				added.splice(i, 1); saveAdded(); sel.removeFromParent(); select(null); shadowDirty = true; ui.onEdits && ui.onEdits(countEdits()); return;
			}
			e.del = true;
		}
		else if (a === 'tq' || a === 'tn' || a === 'tf') e.temp = { tq: 'quente', tn: 'neutra', tf: 'fria' }[a];
		else if (a === 'pw+' || a === 'pw-') e.pow = r2(Math.min(4, Math.max(0.25, (e.pow || 1) * (a === 'pw+' ? 1.4 : 1 / 1.4))));
		else if (a === 'ry') e.ry = ((e.ry || 0) + Math.PI / 12) % (Math.PI * 2);
		else if (a === 'ry90') e.ry = ((e.ry || 0) + Math.PI / 2) % (Math.PI * 2);
		else if (a === 'up' || a === 'dn') e.dy = r2((e.dy || 0) + (a === 'up' ? 0.05 : -0.05));
		else if (a === 'big' || a === 'small') e.sc = r2(Math.min(4, Math.max(0.2, (e.sc || 1) * (a === 'big' ? 1.1 : 1 / 1.1))));
		else if (a === 'mx' || a === 'mx-') e.dx = r2((e.dx || 0) + (a === 'mx' ? 0.1 : -0.1));
		else if (a === 'mz' || a === 'mz-') e.dz = r2((e.dz || 0) + (a === 'mz' ? 0.1 : -0.1));
		else if (a === 'reset') { if (sel.userData.addId != null) { const rec = added.find(x => x.id === sel.userData.addId); rec.e = {}; } else delete edits[sel.userData.eid]; }
		applyEdit(sel); saveEdits(); saveAdded(); shadowDirty = true; if (e.temp || e.pow) setSun({});
		if (e.del) select(null); else select(sel);
		ui.onEdits && ui.onEdits(countEdits());
	});
	function setEdit(on) {
		editOn = on; bar.hidden = !on; if (!on) select(null);
		if (on && walk) setWalk(false);
		if (on && rtOn) setRT(false);
		ui.onEdit && ui.onEdit(on); need = true;
	}
	ui.onEdits && ui.onEdits(countEdits());

	// ---- arrastar o item selecionado pelo chão (ou pelo teto) com o dedo ou o mouse
	let drag = null; const dragPlane = new THREE.Plane(), _hit = new THREE.Vector3();
	function rayAt(e) { const r = renderer.domElement.getBoundingClientRect(); ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1); ray.setFromCamera(ndc, camera); }
	el.addEventListener('pointerdown', e => {
		if (!editOn || !sel || e.target !== renderer.domElement) return;
		rayAt(e);
		const hit = ray.intersectObject(sel, true)[0]; if (!hit) return;
		dragPlane.set(new THREE.Vector3(0, 1, 0), -hit.point.y);
		const rec = recFor(sel);
		snap(); drag = { start: hit.point.clone(), dx: rec.dx || 0, dz: rec.dz || 0, id: e.pointerId };
		controls.enabled = false;
	}, true);
	addEventListener('pointermove', e => {
		if (!drag || e.pointerId !== drag.id) return;
		rayAt(e); if (!ray.ray.intersectPlane(dragPlane, _hit)) return;
		const rec = recFor(sel); rec.dx = r2(drag.dx + _hit.x - drag.start.x); rec.dz = r2(drag.dz + _hit.z - drag.start.z);
		applyEdit(sel); selBox.setFromObject(sel); need = true;
	});
	addEventListener('pointerup', e => {
		if (!drag || e.pointerId !== drag.id) return;
		const rec = recFor(sel); if ((rec.dx || 0) === drag.dx && (rec.dz || 0) === drag.dz) { hist.pop(); ui.onHist && ui.onHist(hist.length, redo.length); }
		drag = null; saveEdits(); saveAdded(); shadowDirty = true; need = true;
		setTimeout(() => { controls.enabled = true; }, 0);
	});

	renderer.domElement.addEventListener('pointerup', e => {
		if (!down || walk || rtOn) return;
		if (placing) { const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null; if (moved <= 5) placeAt(e); return; }
		if (editOn) {
			const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]); down = null;
			if (moved > 5) return;
			const r = renderer.domElement.getBoundingClientRect();
			ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
			ray.setFromCamera(ndc, camera);
			const hit = ray.intersectObjects(root.children, true).find(h => { let o = h.object; while (o) { if (!o.visible) return false; o = o.parent; } return true; });
			select(hit ? itemOf(hit.object) : null);
			return;
		}
		const moved = Math.hypot(e.clientX - down[0], e.clientY - down[1]), dt = performance.now() - down[2]; down = null;
		if (moved > 5 || dt > 400) return;
		const r = renderer.domElement.getBoundingClientRect();
		ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(ndc, camera);
		const hit = ray.intersectObjects(root.children, true).find(h => h.object.visible);
		if (!hit) return;
		fly = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: camera.position.clone(), q1: hit.point.clone() };
		pivot.position.copy(hit.point); pivot.lookAt(camera.position); pivot.visible = true; pivot.material.opacity = 1; pivotT = performance.now(); need = true;
	});
	renderer.domElement.addEventListener('dblclick', e => {
		const r = renderer.domElement.getBoundingClientRect();
		ndc.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
		ray.setFromCamera(ndc, camera);
		const hit = ray.intersectObjects(root.children, true).find(h => h.object.visible);
		if (!hit) return;
		if (rtOn) setRT(false);
		if (walk) {
			const to = hit.point.clone(); to.y = 1.6;
			const back = to.clone().sub(camera.position); back.y = 0; const d = back.length();
			if (d > 0.4) to.copy(camera.position).addScaledVector(back.normalize(), d - 0.35);
			const look = controls.target.clone().sub(camera.position);
			fly = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: to, q1: to.clone().add(look) };
		} else {
			const off = camera.position.clone().sub(controls.target);
			fly = { t0: performance.now(), p0: camera.position.clone(), q0: controls.target.clone(), p1: hit.point.clone().add(off.multiplyScalar(0.6)), q1: hit.point.clone() };
		}
	});


	// ---------- acabamentos trocáveis
	const FIN = {
		parede: { off: () => M.tile.map = T_.tile_off, salvia: () => M.tile.map = T_.tile_salvia, terra: () => M.tile.map = T_.tile_terra },
		armario: { beige: () => M.cab.color.set(0xd9d2c5), branco: () => M.cab.color.set(0xf1f0ec), cinza: () => M.cab.color.set(0xa9a59d) },
		churrasqueira: { pedra: () => { for (const o of bbq.children) if (o.material === M.granite || o.material === M.stone) o.material = M.stone; }, granito: () => { for (const o of bbq.children) if (o.material === M.stone) o.material = M.granite; } },
		piso: { polido: () => { M.porc.roughness = 0.12; M.porc.clearcoat = 0.8; }, acetinado: () => { M.porc.roughness = 0.45; M.porc.clearcoat = 0.1; } }
	};
	function setFinish(k, v) { FIN[k][v](); for (const m of Object.values(M)) m.needsUpdate = true; if (pt && rtOn) pt.updateMaterials(); dirty(); }

	// ---------- render realista (path tracing)
	let pt = null, rtOn = false;
	const MAXS = 250;
	function setRT(on) {
		rtOn = on;
		if (on && !pt) {
			try {
				pt = new WebGLPathTracer(renderer);
				pt.tiles.set(2, 2); pt.bounces = 4; pt.filterGlossyFactor = 0.6; pt.minSamples = 1; pt.renderDelay = 0; pt.fadeDuration = 200;
				pt.dynamicLowRes = false; pt.renderScale = 0.75;
			} catch (e) { ui.onError && ui.onError(e); rtOn = false; return; }
		}
		if (pt) pt.pausePathTracing = false;
		setSun();
		if (rtOn) pt.setScene(scene, camera);
		ui.onRT && ui.onRT(rtOn);
		dirty();
	}
	// mexer na câmera cancela o render e volta para a maquete
	controls.addEventListener('start', () => { if (rtOn) setRT(false); });

	// ---------- laço
	let need = true;
	function dirty() { need = true; shadowDirty = true; if (pt && rtOn) pt.updateCamera(); }
	controls.addEventListener('change', () => { need = true; if (pt && rtOn) pt.updateCamera(); });
	function resize() {
		const w = el.clientWidth, h = el.clientHeight;
		renderer.setSize(w, h); composer.setSize(w, h); camera.aspect = w / h; camera.fov = camera.aspect < 0.9 ? 72 : 55; camera.updateProjectionMatrix();
		if (pt) pt.updateCamera(); need = true;
	}
	const composer = new EffectComposer(renderer);
	composer.addPass(new RenderPass(scene, camera));
	const ao = new GTAOPass(scene, camera, 512, 512);
	if (LOW) ao.enabled = false;
	ao.updateGtaoMaterial({ radius: 0.35, distanceExponent: 1.5, thickness: 1, scale: 1.2, samples: 16 });
	ao.blendIntensity = 0.9;
	composer.addPass(ao);
	composer.addPass(new OutputPass());
	const ro = new ResizeObserver(resize); ro.observe(el);
	function loop() {
		stepFly(); stepWalk(); stepProj();
		if (gateSt.v !== gateSt.want) { gateSt.v = gateSt.want ? Math.min(1, gateSt.v + 0.03) : Math.max(0, gateSt.v - 0.03); setGateAng(); need = true; shadowDirty = true; }
		if (pivot.visible) { const k = (performance.now() - pivotT) / 1500; pivot.material.opacity = Math.max(0, 1 - k); if (k >= 1) pivot.visible = false; need = true; }
		controls.update();
		placeHots();
		if (rtOn && pt) {
			if (pt.samples < MAXS) pt.renderSample(); else pt.pausePathTracing = true;
			ui.onSamples && ui.onSamples(Math.floor(pt.samples), MAXS);
		} else if (need) {
			if (shadowDirty) { renderer.shadowMap.needsUpdate = true; shadowDirty = false; }
			composer.render(); need = false;
		}
		requestAnimationFrame(loop);
	}
	setSun(); go('mesa'); resize(); loop();
	if (houseTemp !== 'quente') setHouseTemp(houseTemp);
	return { placeLight, lightCatalog: Object.entries(LCAT).map(([k, v]) => ({ key: k, name: v.n, where: v.where })), setHouseTemp, houseTemp: () => houseTemp, setEdit, clearEdits: resetAll, undo, redo: redoF, addItem, catalog: Object.entries(CAT).map(([k, v]) => ({ key: k, name: v.n, hang: !!v.hang })), setGate: on => { gateSt.want = on ? 1 : 0; need = true; }, setHouse: v => { houseG.visible = v; setSun({}); shadowDirty = true; if (pt && rtOn && pt.scene) setRT(false); need = true; }, setProjector: on => { proj.want = on ? 1 : 0; if (rtOn) setRT(false); need = true; }, go, key: (k, on) => { keys[k] = on; }, setWalk, setHots: v => { showHots = v; need = true; }, setSun, solar, SITE, setRT, setFinish, setCut, get cut() { return cut; }, snapshot: () => renderer.domElement.toDataURL('image/jpeg', 0.92) };
}
