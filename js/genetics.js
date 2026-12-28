// Génétique des robes
// Chaque cheval porte un génotype : pour chaque gène (locus), deux allèles,
// l'un hérité de la mère, l'autre du père. Un poulain reçoit au hasard
// un allèle de chaque parent pour chaque gène.
//
// Lecture de la robe par couches : base (Extension + Agouti), puis dilutions.
//
// En interne, chaque allèle est codé par UN caractère (majuscule = allèle muté/dominant,
// minuscule = allèle « normal »), et affiché avec sa notation usuelle (Cr, nd2, Ch...).

// Les fréquences (freq) servent aux chevaux tirés au hasard (marché, début de partie).
// Dilutions et panachures y sont volontairement très rares : on les obtient surtout par l'élevage.
export const LOCI = {
  E: {
    name: 'Extension',
    alleles: ['E', 'e'], // ordre : dominant d'abord
    labels: { E: 'E', e: 'e' },
    freq: { E: 0.55, e: 0.45 },
    always: true // toujours affiché
  },
  A: {
    name: 'Agouti',
    alleles: ['A', 'a'],
    labels: { A: 'A', a: 'a' },
    freq: { A: 0.6, a: 0.4 },
    always: true
  },
  Cr: {
    name: 'Crème (semi-dominant)',
    alleles: ['C', 'c'],
    labels: { C: 'Cr', c: 'n' },
    freq: { C: 0.006, c: 0.994 }
  },
  D: {
    name: 'Dun (dominant)',
    alleles: ['D', 'd'],
    labels: { D: 'D', d: 'nd2' },
    freq: { D: 0.005, d: 0.995 }
  },
  Ch: {
    name: 'Champagne (dominant)',
    alleles: ['H', 'h'],
    labels: { H: 'Ch', h: 'n' },
    freq: { H: 0.003, h: 0.997 }
  },
  Z: {
    name: 'Silver (dominant, agit sur le noir)',
    alleles: ['Z', 'z'],
    labels: { Z: 'Z', z: 'n' },
    freq: { Z: 0.004, z: 0.996 }
  },
  G: {
    name: 'Gris (dominant, blanchit avec l\'âge)',
    alleles: ['G', 'g'],
    labels: { G: 'G', g: 'g' },
    freq: { G: 0.07, g: 0.93 }
  },
  // ---- Panachures (taches blanches) ----
  TO: {
    name: 'Tobiano (dominant)',
    alleles: ['T', 't'],
    labels: { T: 'TO', t: 'n' },
    freq: { T: 0.005, t: 0.995 }
  },
  O: {
    name: 'Frame overo (dominant, létal en O/O)',
    alleles: ['O', 'o'],
    labels: { O: 'O', o: 'n' },
    freq: { O: 0.003, o: 0.997 }
  },
  SB1: {
    name: 'Sabino 1 (semi-dominant)',
    alleles: ['S', 's'],
    labels: { S: 'SB1', s: 'n' },
    freq: { S: 0.005, s: 0.995 }
  },
  SW: {
    name: 'Splashed White (dominant, expression variable)',
    alleles: ['W', 'w'],
    labels: { W: 'SW1', w: 'n' },
    freq: { W: 0.003, w: 0.997 }
  },
  LP: {
    name: 'Léopard (semi-dominant)',
    alleles: ['L', 'l'],
    labels: { L: 'LP', l: 'n' },
    freq: { L: 0.003, l: 0.997 }
  },
  PATN1: {
    name: 'PATN1 (modificateur du léopard)',
    alleles: ['P', 'p'],
    labels: { P: 'PATN1', p: 'n' },
    freq: { P: 0.03, p: 0.97 }
  }
};

const LOCUS_KEYS = Object.keys(LOCI);

// Range les deux allèles dans l'ordre (dominant d'abord) : 'eE' -> 'Ee'
function normalizePair(locus, a1, a2) {
  const order = LOCI[locus].alleles;
  return [a1, a2].sort((x, y) => order.indexOf(x) - order.indexOf(y)).join('');
}

function pickAllele(locus) {
  const { alleles, freq } = LOCI[locus];
  let r = Math.random();
  for (const al of alleles) {
    r -= freq[al];
    if (r <= 0) return al;
  }
  return alleles[alleles.length - 1];
}

// Nombre de copies de l'allèle muté (0, 1 ou 2)
function count(genes, locus) {
  const mutant = LOCI[locus].alleles[0];
  return [...genes[locus]].filter((a) => a === mutant).length;
}

// Génotype tiré au hasard dans la population (chevaux du marché, de départ...)
export function randomGenotype() {
  const g = {};
  for (const k of LOCUS_KEYS) g[k] = normalizePair(k, pickAllele(k), pickAllele(k));
  if (g.O === 'OO') g.O = 'Oo'; // un O/O ne survit pas : il n'existe pas d'adulte O/O
  return g;
}

export function isLethal(genes) {
  return !!genes && genes.O === 'OO';
}

// ---------------------------------------------------------------
// Robe visible (phénotype)
// ---------------------------------------------------------------

function baseOf(genes) {
  if (genes.E === 'ee') return 'alezan';
  if (genes.A === 'aa') return 'noir';
  return 'bai';
}

// Identifiant de robe, ex. « bai-cr1-d » (isabelle dun)
export function phenotype(genes) {
  const base = baseOf(genes);
  const cr = count(genes, 'Cr');
  const d = count(genes, 'D') > 0;
  const ch = count(genes, 'Ch') > 0;
  // Silver n'agit que sur le pigment noir : invisible sur un alezan
  const z = count(genes, 'Z') > 0 && base !== 'alezan';
  const g = count(genes, 'G') > 0;
  // O/O : poulain non viable (syndrome du poulain blanc létal)
  if (genes.O === 'OO') return 'letal';
  const to = count(genes, 'TO') > 0;
  const o = count(genes, 'O') > 0;
  const sb = count(genes, 'SB1');
  const sw = count(genes, 'SW') > 0;
  const lp = count(genes, 'LP');
  const pt = lp > 0 && count(genes, 'PATN1') > 0; // PATN1 n'a d'effet qu'avec LP
  return [base, cr ? `cr${cr}` : '', d ? 'd' : '', ch ? 'ch' : '', z ? 'z' : '', g ? 'g' : '',
    to ? 'to' : '', o ? 'o' : '', sb ? `sb${sb}` : '', sw ? 'sw' : '', lp ? `lp${lp}` : '', pt ? 'pt' : '']
    .filter(Boolean).join('-');
}

function parseCoatId(id) {
  const parts = String(id).split('-');
  const base = parts[0];
  if (!['alezan', 'bai', 'noir'].includes(base)) return null;
  const f = { base, cr: 0, d: false, ch: false, z: false, g: false, to: false, o: false, sb: 0, sw: false, lp: 0, pt: false };
  for (const p of parts.slice(1)) {
    if (p === 'cr1') f.cr = 1;
    else if (p === 'cr2') f.cr = 2;
    else if (p === 'd') f.d = true;
    else if (p === 'ch') f.ch = true;
    else if (p === 'z' && base !== 'alezan') f.z = true;
    else if (p === 'g') f.g = true;
    else if (p === 'to') f.to = true;
    else if (p === 'o') f.o = true;
    else if (p === 'sb1') f.sb = 1;
    else if (p === 'sb2') f.sb = 2;
    else if (p === 'sw') f.sw = true;
    else if (p === 'lp1') f.lp = 1;
    else if (p === 'lp2') f.lp = 2;
    else if (p === 'pt') f.pt = true;
    else return null;
  }
  return f;
}

// --- petites fonctions de couleur ---
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const toHex = (rgb) => '#' + rgb.map((v) => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => toHex(hex(a).map((v, i) => v + (hex(b)[i] - v) * t));

// Couleur du pigment roux (phéomélanine) et du pigment noir (eumélanine) selon les dilutions
function pigments({ cr, ch, z }) {
  let red = '#a85a2e';
  let black = '#1e1612';
  if (ch) {
    red = '#d4a565'; // champagne : roux -> doré
    black = '#7b5d45'; // noir -> brun-bronze
  }
  if (cr === 1) {
    red = ch ? '#e6c88f' : '#d9ab55'; // une copie : le roux devient doré
    black = ch ? '#8c7058' : '#352a24'; // le noir change à peine (smoky)
  } else if (cr === 2) {
    red = '#efe3c8'; // deux copies : crème / ivoire
    black = '#d6c09c';
  }
  return { red, black, flaxen: z ? '#e4d8c3' : null, chocolate: z ? (cr === 2 ? '#d8c6a6' : ch ? '#8f7058' : '#5b3f2e') : null };
}

// Nom français de la robe
function coatName(f) {
  const { base, cr, d, ch, z } = f;
  let name;
  if (cr === 2) name = { alezan: 'Crémello', bai: 'Perlino', noir: 'Smoky cream' }[base];
  else if (cr === 1) name = { alezan: 'Palomino', bai: 'Isabelle', noir: 'Smoky black' }[base];
  else if (ch) name = { alezan: 'Champagne or', bai: 'Champagne ambre', noir: 'Champagne classique' }[base];
  else name = { alezan: 'Alezan', bai: 'Bai', noir: 'Noir' }[base];

  if (ch && cr) name += ' champagne';
  if (d) name = base === 'noir' && !cr && !ch ? 'Souris (grullo)' : `${name} dun`;
  if (z) name += ' silver';
  // Panachures
  const marks = [];
  if (f.to && f.o) marks.push('tovero');
  else if (f.to) marks.push('tobiano');
  else if (f.o) marks.push('overo');
  if (f.sb === 1) marks.push('sabino');
  if (f.sw) marks.push('splashed white');
  if (f.lp) marks.push(f.lp === 1 ? (f.pt ? 'léopard' : 'à couverture') : (f.pt ? 'few spot' : 'snowcap'));
  if (marks.length) name += ' ' + marks.join(' ');
  if (f.sb === 2) name = `Sabino blanc (base ${name.charAt(0).toLowerCase()}${name.slice(1)})`;
  // Gris : le cheval naît de la couleur de sa base puis blanchit (voir greyStage)
  if (f.g) name = `Gris (base ${name.charAt(0).toLowerCase()}${name.slice(1)})`;
  return name;
}

// Explication génétique de la robe
function coatDesc(f) {
  const lines = [];
  lines.push({
    alezan: 'Base alezan (ee) : aucun pigment noir.',
    bai: 'Base bai (E_ A_) : noir limité aux crins, au bas des membres et au contour des oreilles.',
    noir: 'Base noire (E_ aa) : noir sur tout le corps.'
  }[f.base]);
  if (f.cr === 1) lines.push('Une copie de Crème : le roux devient doré, le noir change à peine.');
  if (f.cr === 2) lines.push('Deux copies de Crème : robe crème/ivoire, peau rose et yeux bleus.');
  if (f.d) lines.push('Dun : corps éclairci, extrémités foncées, raie de mulet et zébrures aux membres.');
  if (f.ch) lines.push('Champagne : pigments éclaircis vers des tons dorés/bronzés, peau rose mouchetée.');
  if (f.z) lines.push('Silver : le noir des crins devient lin/argenté, le noir du corps devient chocolat.');
  if (f.g) lines.push('Gris : naît coloré puis blanchit avec l\'âge (gris fer, pommelé, clair, truité). Peau foncée ; prédisposition aux mélanomes chez les gris âgés.');
  if (f.to) lines.push('Tobiano : dos et membres blancs, tête généralement colorée, contours nets.');
  if (f.o) lines.push('Frame overo : taches blanches horizontales sur les flancs, dos coloré, tête très blanche. Porteur O/n : ne jamais croiser avec un autre porteur (O/O = poulain blanc létal).');
  if (f.sb === 1) lines.push('Sabino : balzanes hautes, bavures blanches vers le ventre, poils blancs mêlés, large liste.');
  if (f.sb === 2) lines.push('Sabino 1 en double copie : robe presque entièrement blanche.');
  if (f.sw) lines.push('Splashed white : large liste, bas du corps « plongé » dans le blanc, yeux bleus fréquents. Les sujets très blancs peuvent être sourds.');
  if (f.lp) {
    lines.push(f.pt
      ? (f.lp === 1 ? 'Léopard (LP + PATN1) : corps blanc couvert de taches.' : 'Few spot (LP/LP + PATN1) : presque blanc, très peu de taches.')
      : (f.lp === 1 ? 'Complexe léopard sans PATN1 : couverture blanche tachetée sur la croupe.' : 'Snowcap (LP/LP) : couverture blanche sans taches sur la croupe.'));
    lines.push('Signes du léopard : sclère visible, sabots rayés.' + (f.lp === 2 ? ' LP/LP : cécité nocturne congénitale (CSNB).' : ''));
  }
  return lines.join(' ');
}

const coatCache = new Map();

// Fiche complète d'une robe à partir de son identifiant (ou null si inconnu)
export const LETHAL_COAT = {
  id: 'letal',
  name: 'Poulain non viable (O/O)',
  body: '#f5f5f4',
  mane: '#f5f5f4',
  points: '#f5f5f4',
  pattern: 'solid',
  rarity: 'Commun',
  value: 0,
  lethal: true,
  desc: 'Deux copies de Frame overo (O/O) : syndrome du poulain blanc létal (OLWS). Le poulain naît blanc et ne survit pas.'
};

export function getCoat(id) {
  if (id === 'letal') return LETHAL_COAT;
  if (coatCache.has(id)) return coatCache.get(id);
  const f = parseCoatId(id);
  if (!f) return null;
  const pg = pigments(f);

  // Couleurs : corps, crins, bas des membres
  let body;
  let mane;
  let points;
  if (f.base === 'alezan') {
    body = pg.red;
    mane = mix(pg.red, '#f3e6c8', f.cr === 1 ? 0.7 : 0.25); // palomino : crins presque blancs
    points = mix(pg.red, '#000000', 0.12);
  } else if (f.base === 'bai') {
    // Corps bai = roux assombri ; plus clair quand le roux est dilué
    body = mix(pg.red, '#2a1208', f.cr === 2 ? 0.08 : f.cr === 1 || f.ch ? 0.12 : 0.4);
    mane = pg.flaxen || pg.black;
    points = pg.chocolate || pg.black;
  } else {
    body = pg.chocolate || pg.black;
    mane = pg.flaxen || mix(pg.black, '#000000', 0.25);
    points = pg.chocolate || mix(pg.black, '#000000', 0.15);
  }
  if (f.d) {
    // Dun : corps éclairci, extrémités gardées foncées
    body = f.base === 'noir' && !f.cr && !f.ch ? '#857a70' : mix(body, '#eadbc0', 0.35);
    if (f.base === 'alezan') {
      mane = mix(mane, '#5a2a14', 0.35);
      points = mix(points, '#5a2a14', 0.3);
    }
  }

  // Score de rareté : chaque gène rare ajoute des points
  const score = 120 + (f.base === 'noir' ? 40 : f.base === 'bai' ? 10 : 0) +
    (f.cr === 1 ? 90 : f.cr === 2 ? 160 : 0) + (f.d ? 80 : 0) + (f.ch ? 130 : 0) + (f.z ? 110 : 0) + (f.g ? 70 : 0) +
    (f.to ? 90 : 0) + (f.o ? 100 : 0) + (f.sb === 1 ? 50 : f.sb === 2 ? 120 : 0) + (f.sw ? 80 : 0) +
    (f.lp === 1 ? (f.pt ? 170 : 110) : f.lp === 2 ? (f.pt ? 150 : 120) : 0);
  const rarity = score >= 420 ? 'Féerique' : score >= 300 ? 'Épique' : score >= 190 ? 'Rare' : 'Commun';
  // Prix : il grimpe de plus en plus vite avec la rareté (au carré du score)
  const value = Math.round(120 * (score / 120) ** 2 / 5) * 5;

  const coat = {
    id,
    name: coatName(f),
    body,
    mane,
    points,
    pattern: f.d ? 'dun' : 'solid',
    dorsal: f.d ? mix(points, '#000000', 0.1) : null,
    grey: f.g,
    // Panachures (dessinées par horseSprite.js)
    white: { to: f.to, o: f.o, sb: f.sb, sw: f.sw, lp: f.lp, pt: f.pt },
    hasWhite: f.to || f.o || f.sb > 0 || f.sw || f.lp > 0,
    // Yeux bleus : double crème, splashed white, overo très marqué
    blueEyes: f.cr === 2 || f.sw || f.o,
    rarity,
    value,
    desc: coatDesc(f)
  };
  coatCache.set(id, coat);
  return coat;
}

// Génotype au hasard qui donne une robe précise (tirage selon la population)
export function randomGenotypeForCoat(coatId) {
  if (!parseCoatId(coatId)) return randomGenotype();
  for (let i = 0; i < 4000; i++) {
    const g = randomGenotype();
    if (phenotype(g) === coatId) return g;
  }
  // Robe très rare : on construit directement un génotype qui la donne
  const f = parseCoatId(coatId);
  return {
    E: f.base === 'alezan' ? 'ee' : 'Ee',
    A: f.base === 'noir' ? 'aa' : 'Aa',
    Cr: f.cr === 2 ? 'CC' : f.cr === 1 ? 'Cc' : 'cc',
    D: f.d ? 'Dd' : 'dd',
    Ch: f.ch ? 'Hh' : 'hh',
    Z: f.z ? 'Zz' : 'zz',
    G: f.g ? 'Gg' : 'gg',
    TO: f.to ? 'Tt' : 'tt',
    O: f.o ? 'Oo' : 'oo',
    SB1: f.sb === 2 ? 'SS' : f.sb === 1 ? 'Ss' : 'ss',
    SW: f.sw ? 'Ww' : 'ww',
    LP: f.lp === 2 ? 'LL' : f.lp === 1 ? 'Ll' : 'll',
    PATN1: f.pt ? 'Pp' : 'pp'
  };
}

// Poulain : un allèle au hasard de la mère et un du père, pour chaque gène
export function inherit(motherGenes, fatherGenes) {
  const g = {};
  for (const k of LOCUS_KEYS) {
    const fromMother = motherGenes[k][Math.random() < 0.5 ? 0 : 1];
    const fromFather = fatherGenes[k][Math.random() < 0.5 ? 0 : 1];
    g[k] = normalizePair(k, fromMother, fromFather);
  }
  return g;
}

// Probabilités exactes des robes du poulain (échiquier de Punnett, tous gènes combinés)
export function predictCoats(motherGenes, fatherGenes) {
  const perLocus = LOCUS_KEYS.map((k) => {
    const dist = {};
    for (const a of motherGenes[k]) {
      for (const b of fatherGenes[k]) {
        const pair = normalizePair(k, a, b);
        dist[pair] = (dist[pair] || 0) + 0.25;
      }
    }
    return Object.entries(dist).map(([pair, p]) => ({ k, pair, p }));
  });
  let combos = [{ genes: {}, p: 1 }];
  for (const options of perLocus) {
    const next = [];
    for (const c of combos) {
      for (const o of options) next.push({ genes: { ...c.genes, [o.k]: o.pair }, p: c.p * o.p });
    }
    combos = next;
  }
  const coats = {};
  for (const c of combos) {
    const coat = phenotype(c.genes);
    coats[coat] = (coats[coat] || 0) + c.p;
  }
  return coats;
}

// Vérifie un génotype venu de l'extérieur (sauvegarde, cadeau d'un ami).
// Un gène absent (cheval créé avant l'ajout de ce gène) reçoit deux allèles « normaux ».
export function sanitizeGenes(genes) {
  if (!genes || typeof genes !== 'object') return null;
  const g = {};
  for (const k of LOCUS_KEYS) {
    const v = genes[k];
    if (v === undefined) {
      if (LOCI[k].always) return null; // les gènes de base sont obligatoires
      const normal = LOCI[k].alleles[1];
      g[k] = normal + normal;
      continue;
    }
    if (typeof v !== 'string' || v.length !== 2) return null;
    const [a1, a2] = v;
    if (!LOCI[k].alleles.includes(a1) || !LOCI[k].alleles.includes(a2)) return null;
    g[k] = normalizePair(k, a1, a2);
  }
  return g;
}

// Gènes à afficher pour un cheval : la base, plus chaque dilution dont il porte au moins une copie
// (même invisible, comme Silver sur un alezan : il peut la transmettre)
export function visibleLoci(genes) {
  return LOCUS_KEYS.filter((k) => LOCI[k].always || count(genes, k) > 0);
}

export function alleleLabel(locus, allele) {
  return LOCI[locus].labels[allele] || allele;
}

// Affichage texte : « E/e · A/a · Cr/n »
export function formatGenotype(genes) {
  return visibleLoci(genes).map((k) => `${alleleLabel(k, genes[k][0])}/${alleleLabel(k, genes[k][1])}`).join(' · ');
}

// Ancienne robe (avant la génétique) -> robe réaliste équivalente
const LEGACY_COAT = {
  alezan: 'alezan',
  palomino: 'alezan-cr1',
  bai: 'bai',
  isabelle: 'bai-cr1',
  noir: 'noir'
};

// Ajoute (ou complète) le génotype d'un cheval et recalcule sa robe
export function migrateHorse(horse) {
  let genes = sanitizeGenes(horse.genes);
  if (!genes) {
    const target = LEGACY_COAT[horse.coatId] || (parseCoatId(horse.coatId) ? horse.coatId : null);
    genes = target ? randomGenotypeForCoat(target) : randomGenotype();
  }
  // Un adulte ne peut pas être O/O (non viable) : on corrige un éventuel génotype invalide
  if (genes.O === 'OO') genes.O = 'Oo';
  horse.genes = genes;
  horse.coatId = phenotype(genes);
  if (typeof horse.patternSeed !== 'number') horse.patternSeed = Math.floor(Math.random() * 100000) + 1;
  if (isGrey(genes)) {
    if (typeof horse.greySpeed !== 'number') horse.greySpeed = randomGreySpeed();
    if (typeof horse.greyLevel !== 'number') horse.greyLevel = 0;
  }

  if (horse.pendingFoal) {
    let fg = sanitizeGenes(horse.pendingFoal.genes);
    // Gestation commencée avant la génétique : on ne connaît pas le génotype du père
    if (!fg) fg = inherit(genes, randomGenotype());
    horse.pendingFoal.genes = fg;
    delete horse.pendingFoal.coatId;
  }
  return horse;
}

// ---------------------------------------------------------------
// Gris : blanchiment progressif avec l'âge
// ---------------------------------------------------------------
// greyLevel va de 0 (robe d'origine) à 130 (gris truité). 100 = gris clair.

export const GREY_MAX = 130;

export function isGrey(genes) {
  return !!genes && count(genes, 'G') > 0;
}

// Vitesse de grisonnement (niveau gagné par seconde de jeu) : plus rapide avec deux copies,
// et variable d'un cheval à l'autre (fond polygénique)
export function greyRate(horse) {
  if (!isGrey(horse.genes)) return 0;
  const copies = count(horse.genes, 'G');
  return (0.32 / 3) * (copies === 2 ? 1.5 : 1) * (horse.greySpeed || 1);
}

// Vitesse propre à chaque cheval (0,7 à 1,35)
export function randomGreySpeed() {
  return Math.round((0.7 + Math.random() * 0.65) * 100) / 100;
}

export function greyStage(level) {
  if (level < 12) return { id: 'colore', name: 'Poulain coloré' };
  if (level < 40) return { id: 'fer', name: 'Gris fer' };
  if (level < 72) return { id: 'pommele', name: 'Gris pommelé' };
  if (level < 100) return { id: 'clair', name: 'Gris clair' };
  return { id: 'truite', name: 'Gris truité' };
}

// Nom affiché de la robe d'un cheval précis (tient compte de son stade de gris)
export function horseCoatName(horse) {
  const coat = getCoat(horse.coatId) || getCoat('alezan');
  if (!coat.grey) return coat.name;
  const level = horse.greyLevel || 0;
  const baseName = coat.name.replace(/^Gris \(base (.*)\)$/, '$1');
  if (level < 12) return `${baseName.charAt(0).toUpperCase()}${baseName.slice(1)} (grisonnera)`;
  return `${greyStage(level).name} (base ${baseName})`;
}
