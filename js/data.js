import { getCoat } from './genetics.js';

// Robes réalistes : la robe d'un cheval est déduite de son génotype (voir genetics.js).
// COATS['bai-cr1'] renvoie la fiche de la robe (nom, couleurs, rareté, valeur, explication).
export const COATS = new Proxy({}, {
  get: (_, id) => (typeof id === 'string' ? getCoat(id) : undefined),
  has: (_, id) => typeof id === 'string' && !!getCoat(id)
});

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
