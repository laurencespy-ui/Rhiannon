// Sprite de cheval réaliste, recoloré selon la robe et les marques blanches.
// L'image assets/horse-sprite.png encode des calques :
//   alpha 254 -> pixel fixe (contour, sabots, œil) : couleur d'origine conservée
//   alpha 255 -> pixel recolorable : R = ombrage (128 = 1.0), G = calque * 32
//   alpha 0   -> transparent

const LAYER = { BODY: 1, MANE: 2, POINTS: 3, BLAZE: 4, STAR: 5, SOCK: 6 };
const WHITE = [250, 250, 252];

function hexToRgb(hex) {
  const h = hex.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}

function lum([r, g, b]) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

function darken(c, f) {
  return c.map((v) => v * f);
}

// Pseudo-aléatoire déterministe (mêmes taches à chaque chargement)
function hash(x, y) {
  const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453;
  return s - Math.floor(s);
}

function shadeColor(c, shade) {
  if (shade <= 1) return [c[0] * shade, c[1] * shade, c[2] * shade];
  const k = Math.min(1, (shade - 1) * 0.6);
  return [c[0] + (255 - c[0]) * k, c[1] + (255 - c[1]) * k, c[2] + (255 - c[2]) * k];
}

function coatPalette(coat) {
  const body = hexToRgb(coat.body);
  const mane = hexToRgb(coat.mane);
  let points;
  if (coat.points) {
    points = hexToRgb(coat.points);
  } else if (coat.pattern === 'pinto' || coat.pattern === 'sparkle' || coat.pattern === 'starry') {
    points = darken(body, 0.82);
  } else if (lum(mane) < lum(body)) {
    points = mane; // bai, isabelle, noir... : extrémités foncées
  } else {
    points = darken(body, 0.85);
  }
  return { body, mane, points, patch: coat.patch ? hexToRgb(coat.patch) : null, dorsal: coat.dorsal ? hexToRgb(coat.dorsal) : null };
}

// ---- Gris : blanchiment progressif ----
const IRON = [84, 88, 94]; // gris fer
const LIGHT = [236, 236, 232]; // gris clair
const lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const clamp01 = (v) => Math.max(0, Math.min(1, v));
const smooth = (e0, e1, v) => { const t = clamp01((v - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// Couleur grisée d'un pixel. level : 0..130 ; part : 'body' | 'mane' | 'points'
function greyify(c, level, part, x, y) {
  let t = level / 100;
  if (part === 'body') t += 0.12 * clamp01((150 - x) / 70) * clamp01((240 - y) / 70); // la tête grisonne en premier
  if (part === 'mane') t -= 0.18; // crins plus lents
  if (part === 'points') t -= 0.3; // bas des membres en dernier
  t = clamp01(t);
  // Teinte grise visée : gris fer au début, puis de plus en plus clair
  const target = lerp(IRON, LIGHT, smooth(0.28, 1, t));
  let out = lerp(c, target, smooth(0, 0.32, t));
  if (part === 'body') {
    // Pommelures : anneaux clairs sur fond plus sombre, surtout en phase « pommelé »
    const phase = Math.exp(-(((t - 0.56) / 0.2) ** 2));
    if (phase > 0.02 && y > 110) {
      const d = Math.sin(x * 0.19 + Math.sin(y * 0.07) * 1.6) * Math.sin(y * 0.21 + Math.sin(x * 0.05) * 1.4);
      if (d > 0.45) out = lerp(out, LIGHT, phase * 0.55);
      else if (d < -0.2) out = lerp(out, IRON, phase * 0.25);
    }
  }
  return out;
}

// ---- Panachures ----
const PATCH_WHITE = [247, 246, 243];

// Bruit doux (valeurs 0..1) pour des contours de taches naturels
function vnoise(x, y, seed) {
  const xi = Math.floor(x), yi = Math.floor(y);
  const fx = x - xi, fy = y - yi;
  const h = (a, b) => hash(a + seed * 0.731, b - seed * 0.419);
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const top = h(xi, yi) + (h(xi + 1, yi) - h(xi, yi)) * sx;
  const bot = h(xi, yi + 1) + (h(xi + 1, yi + 1) - h(xi, yi + 1)) * sx;
  return top + (bot - top) * sy;
}
const rnd = (seed, k) => hash(seed * 1.37 + k * 17.1, k * 3.3 - seed * 0.21);

// Ligne du dos (premier pixel du corps) pour chaque colonne du modèle
let geometryFor = null;
let geometryTop = null;
function bodyTop(src, width, height) {
  if (geometryFor === src) return geometryTop;
  const top = new Int16Array(width).fill(400);
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < Math.min(height, 262); y++) {
      const i = (y * width + x) * 4;
      if (src[i + 3] === 255 && Math.round(src[i + 1] / 32) === LAYER.BODY) { top[x] = y; break; }
    }
  }
  geometryFor = src;
  geometryTop = top;
  return top;
}

// Taches du léopard : ovales répartis sur une grille irrégulière
function inSpot(x, y, seed, sizeK = 1) {
  const cell = 13;
  const cx0 = Math.floor(x / cell), cy0 = Math.floor(y / cell);
  for (let j = -1; j <= 1; j++) {
    for (let i = -1; i <= 1; i++) {
      const cx = cx0 + i, cy = cy0 + j;
      const r = hash(cx * 7.1 + seed, cy * 3.7 - seed);
      if (r > 0.78) continue; // pas de tache dans cette case
      const px = (cx + 0.2 + hash(cx + 11, cy + seed) * 0.6) * cell;
      const py = (cy + 0.2 + hash(cx - seed, cy + 5) * 0.6) * cell;
      const rx = (3.6 + r * 4) * sizeK, ry = (2.8 + r * 2.6) * sizeK;
      if (((x - px) / rx) ** 2 + ((y - py) / ry) ** 2 < 1) return true;
    }
  }
  return false;
}

// 0 = couleur normale, 1 = blanc, 2 = tache colorée (léopard)
function whiteAt(w, x, y, seed, top) {
  const isHead = x < 100 && y < 200;
  const isLeg = y > 262;
  const torso = !isHead && !isLeg;
  const tY = top[x] < 400 ? top[x] : 150;
  let white = false;

  if (w.to) {
    // Tobiano : bande blanche qui passe par-dessus le dos, membres blancs, tête colorée
    if (isLeg && y > 266 + vnoise(x * 0.05, 3, seed) * 22) white = true;
    if (torso && x > 105) {
      const cx = 200 + (rnd(seed, 1) - 0.5) * 60;
      const hw = 30 + rnd(seed, 2) * 26;
      const wobble = (vnoise(y * 0.035, x * 0.01, seed + 3) - 0.5) * hw * 0.9;
      if (Math.abs(x + wobble - cx) < hw) white = true;
      // Poitrail blanc chez certains
      if (rnd(seed, 3) > 0.45 && x < 150 && y > 200 + vnoise(x * 0.06, 1, seed) * 30) white = true;
    }
  }
  if (w.o && !isLeg) {
    // Frame overo : taches horizontales sur les flancs et l'encolure, dos coloré
    if (y > tY + 26) {
      const n = (vnoise(x * 0.045, y * 0.07, seed + 7) - 0.5) * 0.9;
      const flank = 1 - (((x - 215) / 80) ** 2 + ((y - 214) / 28) ** 2) + n;
      const neck = 1 - (((x - 118) / 28) ** 2 + ((y - 182) / 34) ** 2) + n;
      if (flank > 0.12 || (neck > 0.2 && rnd(seed, 4) > 0.3)) white = true;
    }
    // Tête très blanche (« face chauve »)
    if (x < 62 && y > 18 && y < 175) white = true;
  }
  if (w.sb === 1) {
    // Sabino : balzanes hautes, bavures blanches sous le ventre, poils blancs mêlés
    if (isLeg && y > 286 + vnoise(x * 0.09, 2, seed) * 18) white = true;
    if (torso && x > 150 && x < 240 && y > 232 + vnoise(x * 0.09, 4, seed) * 26) white = true;
    if (torso && y > 196 && hash(x + seed, y - seed) < 0.09 * (y - 196) / 60) white = true;
  } else if (w.sb === 2) {
    // Deux copies : presque tout blanc, sauf quelques zones autour des oreilles
    const keep = y < 46 && x < 100 && vnoise(x * 0.08, y * 0.08, seed) > 0.35;
    if (!keep) white = true;
  }
  if (w.sw) {
    // Splashed white : bas du corps « plongé » dans le blanc, large liste
    if (!isHead && x > 80 && y > 236 + vnoise(x * 0.025, 8, seed) * 16) white = true;
    if (x < 56 && y > 22 && y < 175) white = true;
    if (x < 44 && y > 120) white = true; // menton
  }

  if (w.lp) {
    if (w.pt) {
      // Léopard (LP + PATN1) : corps blanc tacheté ; few spot (LP/LP) : très peu de taches
      const spot = inSpot(x, y, seed, w.lp === 1 ? 1 : 0.75);
      if (spot && (w.lp === 1 || hash(Math.floor(x / 13) + seed, Math.floor(y / 13)) < 0.28)) return 2;
      return 1;
    }
    // Couverture sur la croupe (tachetée avec un LP, unie en LP/LP : snowcap)
    const edge = (w.lp === 1 ? 228 : 196) + (vnoise(y * 0.05, 2, seed + 11) - 0.5) * 40;
    if (torso && x > edge && y < 236 + vnoise(x * 0.05, 9, seed) * 18) {
      if (w.lp === 1 && inSpot(x, y, seed)) return 2;
      return 1;
    }
  }
  return white ? 1 : 0;
}

// Recolore les pixels « src » (RGBA de la feuille de calques) dans « dst ».
export function recolorPixels(src, dst, width, height, coat, marking, greyLevel = 0, seed = 1) {
  const pal = coatPalette(coat);
  const wpat = coat.hasWhite ? coat.white : null;
  // Sabino, splashed white et overo donnent presque toujours une large liste
  const forcedBlaze = !!(wpat && (wpat.sb || wpat.sw || wpat.o));
  const blazeOn = marking === 'Liste blanche' || forcedBlaze;
  const starOn = marking === 'Liste blanche' || marking === 'Étoile au front' || forcedBlaze;
  const top = wpat ? bodyTop(src, width, height) : null;
  const socksOn = marking === 'Balzanes';
  const bodyMask = new Uint8Array(width * height);

  // Ligne du dos (premier pixel de corps de chaque colonne) pour la raie de mulet du Dun
  const topLine = new Int16Array(width).fill(-1);
  if (pal.dorsal) {
    for (let x = 150; x <= 306 && x < width; x++) {
      for (let y = 0; y < height; y++) {
        const i = (y * width + x) * 4;
        if (src[i + 3] === 255 && Math.round(src[i + 1] / 32) === LAYER.BODY) { topLine[x] = y; break; }
      }
    }
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      const a = src[i + 3];
      if (a === 0) { dst[i + 3] = 0; continue; }
      if (a === 254) {
        let r = src[i], g = src[i + 1], b = src[i + 2];
        // Yeux bleus (iris sombre autour du centre de l'œil)
        if (coat.blueEyes && x >= 54 && x <= 62 && y >= 65 && y <= 71 && r + g + b < 120 &&
            (x - 59) ** 2 + (y - 68) ** 2 > 3) {
          r = 92; g = 150; b = 214;
        }
        // Léopard : sabots rayés
        if (wpat && wpat.lp && y > 396 && r > 60 && (x % 6) < 2) {
          r = Math.min(255, r + 70); g = Math.min(255, g + 66); b = Math.min(255, b + 58);
        }
        dst[i] = r; dst[i + 1] = g; dst[i + 2] = b; dst[i + 3] = 255;
        continue;
      }
      const layer = Math.round(src[i + 1] / 32);
      const shade = src[i] / 128;
      let base;
      switch (layer) {
        case LAYER.MANE: base = pal.mane; break;
        case LAYER.POINTS: base = pal.points; break;
        case LAYER.BLAZE: base = blazeOn ? WHITE : pal.body; break;
        case LAYER.STAR: base = starOn ? WHITE : pal.body; break;
        case LAYER.SOCK: base = socksOn ? WHITE : pal.points; break;
        default: base = pal.body; bodyMask[y * width + x] = 1;
      }
      // Contour des oreilles de la couleur des extrémités (noir chez le bai)
      if (layer === LAYER.BODY && y < 17 && ((x >= 20 && x <= 44) || (x >= 54 && x <= 80))) base = pal.points;
      // Dun : raie de mulet sur le dos et zébrures sur le haut des membres
      if (pal.dorsal && (layer === LAYER.BODY || layer === LAYER.POINTS)) {
        if (topLine[x] >= 0 && y - topLine[x] <= 5 && layer === LAYER.BODY) base = pal.dorsal;
        else if (y > 268 && y < 330 && (y % 10) < 3) base = base.map((v, k) => v + (pal.dorsal[k] - v) * 0.55);
      }
      // Gris : on blanchit la couleur avant l'ombrage
      if (coat.grey && greyLevel > 0) {
        const isWhite = base === WHITE;
        if (!isWhite) {
          const part = layer === LAYER.MANE ? 'mane'
            : (layer === LAYER.POINTS || layer === LAYER.SOCK) ? 'points' : 'body';
          base = greyify(base, greyLevel, part, x, y);
          // Phase « truité » : petites mouchetures de la couleur d'origine
          if (greyLevel > 100 && part === 'body' && hash(x >> 1, y >> 1) < (greyLevel - 100) / 30 * 0.07) {
            base = lerp(pal.body, [0, 0, 0], 0.15);
          }
        }
        // Poulain gris : « lunettes » claires autour des yeux
        if (greyLevel < 30 && layer === LAYER.BODY && (x - 57) ** 2 + (y - 67) ** 2 < 15 ** 2) {
          base = lerp(base, LIGHT, 0.45 * (1 - greyLevel / 30));
        }
      }
      // Panachures : taches blanches par-dessus la robe (et le gris)
      if (wpat && layer !== LAYER.MANE) {
        const wv = whiteAt(wpat, x, y, seed, top);
        if (wv === 1) base = PATCH_WHITE; // 2 = tache du léopard : on garde la couleur
      }
      // Motifs de robe sur le corps
      if (layer === LAYER.BODY) {
        if (coat.pattern === 'dapple' && y > 120) {
          const d = Math.sin(x * 0.21) * Math.sin(y * 0.23) + Math.sin((x + y) * 0.11) * 0.45;
          if (d > 0.72) base = base.map((v) => v + (255 - v) * 0.55);
        } else if (coat.pattern === 'pinto' && pal.patch) {
          const inPatch =
            ((x - 235) / 62) ** 2 + ((y - 215) / 42) ** 2 < 1 ||
            ((x - 120) / 34) ** 2 + ((y - 165) / 48) ** 2 < 1 ||
            ((x - 300) / 30) ** 2 + ((y - 250) / 30) ** 2 < 1;
          if (inPatch) base = pal.patch;
        }
      }
      const c = shadeColor(base, shade);
      dst[i] = c[0]; dst[i + 1] = c[1]; dst[i + 2] = c[2]; dst[i + 3] = 255;
    }
  }

  // Étoiles dorées (Nuit Étoilée) ou paillettes (Rose Poudré)
  if (coat.pattern === 'starry' || coat.pattern === 'sparkle') {
    const col = coat.pattern === 'starry' ? [253, 224, 71] : [255, 255, 255];
    const step = 13;
    for (let gy = 0; gy < height; gy += step) {
      for (let gx = 0; gx < width; gx += step) {
        if (hash(gx, gy) > 0.32) continue;
        const cx = gx + Math.floor(hash(gy, gx) * step);
        const cy = gy + Math.floor(hash(gx + 7, gy + 3) * step);
        if (cx >= width || cy >= height || !bodyMask[cy * width + cx]) continue;
        for (let dy = -2; dy <= 2; dy++) {
          for (let dx = -2; dx <= 2; dx++) {
            if (Math.abs(dx) + Math.abs(dy) > 2) continue; // petite étoile en losange
            const px = cx + dx, py = cy + dy;
            if (px < 0 || py < 0 || px >= width || py >= height || !bodyMask[py * width + px]) continue;
            const j = (py * width + px) * 4;
            dst[j] = col[0]; dst[j + 1] = col[1]; dst[j + 2] = col[2];
          }
        }
      }
    }
  }
}

// ---- Partie navigateur ----
let sheet = null; // { data, width, height }
const cache = new Map();

export const horseSpriteReady = (typeof Image !== 'undefined')
  ? new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const c = document.createElement('canvas');
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        // Pas de lissage ni de prémultiplication qui altéreraient les codes de calques
        const cx = c.getContext('2d', { willReadFrequently: true });
        cx.drawImage(img, 0, 0);
        const d = cx.getImageData(0, 0, c.width, c.height);
        sheet = { data: d.data, width: c.width, height: c.height };
        resolve(true);
      };
      img.onerror = () => {
        console.warn('Sprite de cheval introuvable, dessin vectoriel utilisé.');
        resolve(false);
      };
      img.src = new URL('../assets/horse-sprite.png', import.meta.url).href;
    })
  : Promise.resolve(false);

// Niveau de gris arrondi (les sprites sont mis en cache par palier)
function greyKey(coat, greyLevel) {
  return coat.grey ? Math.round((greyLevel || 0) / 4) * 4 : 0;
}

export function getHorseSprite(coat, marking, greyLevel = 0, seed = 1) {
  if (!sheet) return null;
  const gk = greyKey(coat, greyLevel);
  const sk = coat.hasWhite ? seed : 0; // le motif des taches est propre à chaque cheval
  const key = `${coat.id}|${marking || ''}|${gk}|${sk}`;
  let canvas = cache.get(key);
  if (canvas) return canvas;
  canvas = document.createElement('canvas');
  canvas.width = sheet.width;
  canvas.height = sheet.height;
  const cx = canvas.getContext('2d');
  const out = cx.createImageData(sheet.width, sheet.height);
  recolorPixels(sheet.data, out.data, sheet.width, sheet.height, coat, marking, gk, sk);
  cx.putImageData(out, 0, 0);
  cache.set(key, canvas);
  if (cache.size > 120) cache.delete(cache.keys().next().value); // les gris changent souvent de palier
  return canvas;
}

// ---- Découpage en morceaux articulés (coordonnées du sprite 385×430) ----
// Le cheval regarde vers la gauche : un angle positif fait avancer un sabot.
const FORE_CUT = 252;
const HIND_CUT = 248;

const POLY = {
  neck: [[0, 0], [160, 0], [158, 140], [152, 150], [72, 238], [0, 238]],
  neckPiece: [[0, 0], [160, 0], [158, 140], [150, 154], [178, 186], [100, 246], [0, 246]],
  tail: [[296, 148], [330, 148], [384, 262], [388, 292], [343, 292], [326, 252], [322, 214], [319, 180]],
  tailPiece: [[288, 140], [332, 140], [388, 262], [392, 296], [340, 296], [318, 252], [312, 214], [306, 180]],
  farFore: [[52, 0], [113, 0], [113, 440], [48, 440]],
  nearFore: [[113, 0], [172, 0], [176, 440], [113, 440]],
  farHind: [[218, 0], [283, 0], [283, 248], [295, 330], [300, 440], [220, 440]],
  nearHind: [[283, 0], [342, 0], [342, 294], [360, 320], [366, 440], [300, 440], [295, 330], [283, 248]]
};

export const RIG = {
  width: 385,
  height: 430,
  // pivots : hanche/épaule (hip) et genou/jarret (knee)
  legs: {
    farHind: { cut: HIND_CUT, knee: 316, hip: [255, HIND_CUT], kneeP: [262, 316], phase: 0 },
    farFore: { cut: FORE_CUT, knee: 330, hip: [90, FORE_CUT], kneeP: [88, 330], phase: Math.PI },
    nearHind: { cut: HIND_CUT, knee: 318, hip: [306, HIND_CUT], kneeP: [326, 318], phase: Math.PI },
    nearFore: { cut: FORE_CUT, knee: 332, hip: [136, FORE_CUT], kneeP: [140, 332], phase: 0 }
  },
  neckPivot: [140, 168],
  neckCut: [[152, 150], [72, 238]],
  tailPivot: [306, 156]
};

function polyPath(cx, pts, ox, oy) {
  cx.beginPath();
  pts.forEach(([x, y], i) => (i ? cx.lineTo(x - ox, y - oy) : cx.moveTo(x - ox, y - oy)));
  cx.closePath();
}

function bboxOf(pts, yMin = -Infinity, yMax = Infinity) {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  return {
    x: Math.max(0, Math.floor(Math.min(...xs))),
    y: Math.max(0, Math.floor(Math.max(Math.min(...ys), yMin))),
    x2: Math.min(RIG.width, Math.ceil(Math.max(...xs))),
    y2: Math.min(RIG.height, Math.ceil(Math.min(Math.max(...ys), yMax)))
  };
}

// Extrait un morceau : polygone ∩ bande horizontale [yMin, yMax]
function cutPiece(full, pts, yMin = -Infinity, yMax = Infinity) {
  const b = bboxOf(pts, yMin, yMax);
  const c = document.createElement('canvas');
  c.width = Math.max(1, b.x2 - b.x);
  c.height = Math.max(1, b.y2 - b.y);
  const cx = c.getContext('2d');
  polyPath(cx, pts, b.x, b.y);
  cx.clip();
  cx.drawImage(full, -b.x, -b.y);
  return { canvas: c, x: b.x, y: b.y };
}

const rigCache = new Map();

export function getHorseRig(coat, marking, greyLevel = 0, seed = 1) {
  const full = getHorseSprite(coat, marking, greyLevel, seed);
  if (!full) return null;
  const key = `${coat.id}|${marking || ''}|${greyKey(coat, greyLevel)}|${coat.hasWhite ? seed : 0}`;
  let rig = rigCache.get(key);
  if (rig) return rig;

  const parts = {};
  for (const [name, leg] of Object.entries(RIG.legs)) {
    parts[name + 'Upper'] = cutPiece(full, POLY[name], leg.cut - 16, leg.knee + 1);
    parts[name + 'Lower'] = cutPiece(full, POLY[name], leg.knee - 8, RIG.height);
  }
  parts.neck = cutPiece(full, POLY.neckPiece);
  {
    // Fondu de la base de l'encolure sur le corps, pour masquer l'articulation
    const n = parts.neck;
    const nx = n.canvas.getContext('2d');
    const [[ax, ay], [bx2, by2]] = RIG.neckCut;
    let ux = by2 - ay, uy = -(bx2 - ax); // normale vers le corps
    const len = Math.hypot(ux, uy); ux /= len; uy /= len;
    if (ux < 0) { ux = -ux; uy = -uy; }
    const g = nx.createLinearGradient(ax - n.x, ay - n.y, ax - n.x + ux * 26, ay - n.y + uy * 26);
    g.addColorStop(0, 'rgba(0,0,0,1)');
    g.addColorStop(1, 'rgba(0,0,0,0)');
    nx.globalCompositeOperation = 'destination-in';
    nx.fillStyle = g;
    nx.fillRect(0, 0, n.canvas.width, n.canvas.height);
  }
  parts.tail = cutPiece(full, POLY.tailPiece);

  // Corps = tout le reste
  const body = document.createElement('canvas');
  body.width = full.width;
  body.height = full.height;
  const bx = body.getContext('2d');
  bx.drawImage(full, 0, 0);
  bx.globalCompositeOperation = 'destination-out';
  polyPath(bx, POLY.neck, 0, 0); bx.fill();
  polyPath(bx, POLY.tail, 0, 0); bx.fill();
  for (const [name, leg] of Object.entries(RIG.legs)) {
    bx.save();
    bx.beginPath();
    bx.rect(0, leg.cut, RIG.width, RIG.height);
    bx.clip();
    polyPath(bx, POLY[name], 0, 0);
    bx.fill();
    bx.restore();
  }
  parts.body = { canvas: body, x: 0, y: 0 };

  rig = { parts };
  rigCache.set(key, rig);
  if (rigCache.size > 120) rigCache.delete(rigCache.keys().next().value);
  return rig;
}

// Couleurs principales d'une robe (corps, crins, extrémités), grisonnement compris.
// Sert aux vues où le cheval n'est pas dessiné à partir du modèle (mini-jeu CSO).
export function horseDisplayColors(coat, greyLevel = 0) {
  const pal = coatPalette(coat);
  const g = (c, part) => (coat.grey && greyLevel > 0 ? greyify(c, greyLevel, part, 300, 300) : c);
  const css = (c) => `rgb(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')})`;
  const body = g(pal.body, 'body');
  const mane = g(pal.mane, 'mane');
  const points = g(pal.points, 'points');
  const dark = body.map((v) => v * 0.78);
  return {
    body: css(body),
    bodyDark: css(dark),
    bodyLight: css(body.map((v) => v + (255 - v) * 0.18)),
    mane: css(mane),
    points: css(points),
    dorsal: pal.dorsal ? css(g(pal.dorsal, 'mane')) : null,
    white: coat.white || {},
    blueEyes: !!coat.blueEyes
  };
}
