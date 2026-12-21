export const COATS = {
  alezan: {
    id: 'alezan',
    name: 'Alezan Doré',
    body: '#c97a4b',
    mane: '#e6a87c',
    pattern: 'solid',
    rarity: 'Commun',
    value: 120
  },
  bai: {
    id: 'bai',
    name: 'Bai Cerise',
    body: '#8b4533',
    mane: '#2d1e2f',
    pattern: 'solid',
    rarity: 'Commun',
    value: 130
  },
  palomino: {
    id: 'palomino',
    name: 'Palomino Miel',
    body: '#e6b85c',
    mane: '#fff8e7',
    pattern: 'solid',
    rarity: 'Rare',
    value: 220
  },
  gris: {
    id: 'gris',
    name: 'Gris Pommelé',
    body: '#cbd5e1',
    mane: '#94a3b8',
    pattern: 'dapple',
    rarity: 'Rare',
    value: 240
  },
  noir: {
    id: 'noir',
    name: 'Noir Ébène',
    body: '#332c3d',
    mane: '#1a1523',
    pattern: 'solid',
    rarity: 'Rare',
    value: 250
  },
  isabelle: {
    id: 'isabelle',
    name: 'Isabelle Perle',
    body: '#f3d5b5',
    mane: '#5c4033',
    pattern: 'solid',
    rarity: 'Épique',
    value: 380
  },
  pie_lavande: {
    id: 'pie_lavande',
    name: 'Pie Lavande',
    body: '#f8fafc',
    patch: '#c4b5fd',
    mane: '#a78bfa',
    pattern: 'pinto',
    rarity: 'Épique',
    value: 420
  },
  rose_poudre: {
    id: 'rose_poudre',
    name: 'Rose Poudré',
    body: '#fbcfe8',
    mane: '#fde68a',
    pattern: 'sparkle',
    rarity: 'Féerique',
    value: 680
  },
  nuit_etoilee: {
    id: 'nuit_etoilee',
    name: 'Nuit Étoilée',
    body: '#4338ca',
    mane: '#fcd34d',
    pattern: 'starry',
    rarity: 'Féerique',
    value: 750
  }
};

export const BREEDING_MUTATIONS = [
  { parents: ['alezan', 'bai'], child: 'palomino', chance: 0.25 },
  { parents: ['palomino', 'bai'], child: 'isabelle', chance: 0.28 },
  { parents: ['gris', 'noir'], child: 'pie_lavande', chance: 0.30 },
  { parents: ['palomino', 'gris'], child: 'rose_poudre', chance: 0.22 },
  { parents: ['isabelle', 'pie_lavande'], child: 'rose_poudre', chance: 0.35 },
  { parents: ['noir', 'pie_lavande'], child: 'nuit_etoilee', chance: 0.25 },
  { parents: ['rose_poudre', 'nuit_etoilee'], child: 'nuit_etoilee', chance: 0.40 }
];

export const MARKINGS = ['Aucune', 'Étoile au front', 'Liste blanche', 'Balzanes'];

export const MARE_NAMES = [
  'Pivoine', 'Perle', 'Étoile', 'Cerise', 'Fleur de Lys', 'Améthyste',
  'Miel', 'Rosée', 'Vanille', 'Opaline', 'Céleste', 'Mélodie',
  'Aurore', 'Dragée', 'Camélia', 'Lune'
];

export const STALLION_NAMES = [
  'Saphir', 'Zéphyr', 'Apollo', 'Rubis', 'Nuage', 'Prince',
  'Comète', 'Velours', 'Orphée', 'Solstice', 'Diamant', 'César',
  'Flocon', 'Pégase', 'Trésor', 'Aladin'
];

export const COMPETITIONS = [
  {
    id: 'beaute',
    name: 'Concours d\'Élégance 🌸',
    desc: 'Met en valeur la grâce, la robe et le bonheur du cheval.',
    stat: 'elegance',
    entryFee: 25,
    rewardCoins: 90,
    rewardRibbons: 1,
    minStat: 20
  },
  {
    id: 'galop',
    name: 'Grand Prix du Pré 💨',
    desc: 'Une course vive à travers les collines fleuries.',
    stat: 'speed',
    entryFee: 45,
    rewardCoins: 160,
    rewardRibbons: 2,
    minStat: 35
  },
  {
    id: 'feerique',
    name: 'Gala des Songes ✨',
    desc: 'Le prestigieux trophée combinant élégance et endurance.',
    stat: 'mixed',
    entryFee: 80,
    rewardCoins: 300,
    rewardRibbons: 4,
    minStat: 50
  }
];

export const UPGRADES = [
  {
    id: 'expand_stable',
    name: 'Agrandir l\'Écurie (+2 Boxes)',
    desc: 'Ajoute 2 nouveaux boxes fleuris pour accueillir plus de poulains.',
    baseCost: 220,
    maxLevel: 3,
    icon: '🏡'
  },
  {
    id: 'auto_groom',
    name: 'Palefrenier Féerique',
    desc: 'Nourrit et nettoie doucement vos chevaux automatiquement en continu.',
    baseCost: 300,
    maxLevel: 2,
    icon: '🪄'
  },
  {
    id: 'petal_fountain',
    name: 'Fontaine aux Pétales',
    desc: 'Maintient le bonheur du troupeau élevé et accélère la gestation.',
    baseCost: 260,
    maxLevel: 2,
    icon: '⛲'
  }
];
