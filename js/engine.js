import { randomGenotype, randomGenotypeForCoat, phenotype, inherit, predictCoats, sanitizeGenes, migrateHorse, isGrey, greyRate, greyStage, randomGreySpeed, GREY_MAX, horseCoatName, isLethal } from './genetics.js';
import { COATS, MARKINGS, MARE_NAMES, STALLION_NAMES, COMPETITIONS, UPGRADES } from './data.js';
import { db } from './firebase-config.js';
import { doc, getDoc, setDoc } from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';

const SAVE_KEY = 'haras_des_songes_v1';

let nextId = 1;

function randomFrom(arr) {
  return arr[Math.floor(Math.random() * arr.length)];
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

export function createHorse({
  name,
  gender,
  coatId,
  genes,
  isFoal = false,
  parents = null,
  stats = null
} = {}) {
  const g = gender || (Math.random() < 0.5 ? 'Jument' : 'Étalon');
  const defaultName = g === 'Jument' ? randomFrom(MARE_NAMES) : randomFrom(STALLION_NAMES);
  // Le génotype décide de la robe ; sans génotype, on en tire un (au besoin pour une robe donnée)
  const g2 = sanitizeGenes(genes) || (coatId ? randomGenotypeForCoat(coatId) : randomGenotype());
  if (isLethal(g2)) g2.O = 'Oo'; // un cheval vivant ne peut pas être O/O
  const coat = COATS[phenotype(g2)] || COATS.alezan;

  const baseBonus = coat.rarity === 'Féerique' ? 22 : coat.rarity === 'Épique' ? 14 : coat.rarity === 'Rare' ? 8 : 0;

  return {
    id: nextId++,
    name: name || defaultName,
    gender: g,
    coatId: coat.id,
    genes: g2,
    // Gris : niveau de blanchiment (0 = robe d'origine) et vitesse propre au cheval
    greyLevel: 0,
    greySpeed: isGrey(g2) ? randomGreySpeed() : 1,
    // Graine du dessin des taches blanches (chaque cheval a son propre motif)
    patternSeed: Math.floor(Math.random() * 100000) + 1,
    marking: randomFrom(MARKINGS),
    isFoal,
    ageProgress: isFoal ? 0 : 100, // 0..100 -> adult at 100
    parents, // { motherName, fatherName }
    pregnant: false,
    gestationProgress: 0, // 0..100
    pendingFoal: null,
    hunger: 85,
    energy: 90,
    happiness: 88,
    cleanliness: 92,
    stats: stats || {
      elegance: Math.round(25 + Math.random() * 25 + baseBonus),
      speed: Math.round(25 + Math.random() * 25 + baseBonus),
      gentleness: Math.round(30 + Math.random() * 25 + baseBonus),
      stamina: Math.round(25 + Math.random() * 25 + baseBonus)
    },
    ribbons: 0,
    // Position & animation state for pasture view
    x: 120 + Math.random() * 700,
    y: 230 + Math.random() * 170,
    vx: (Math.random() < 0.5 ? 1 : -1) * (14 + Math.random() * 18),
    vy: (Math.random() - 0.5) * 10,
    dir: Math.random() < 0.5 ? 1 : -1,
    animOffset: Math.random() * Math.PI * 2,
    grazingTimer: Math.random() * 4
  };
}

// Nom complet d'un cheval : son nom suivi de l'affixe de l'élevage où il est né
export function horseFullName(horse) {
  return horse?.affix ? `${horse.name} ${horse.affix}` : (horse?.name || '');
}

// Nettoie un affixe saisi par le joueur ; '' pour aucun, null s'il n'est pas valable
export function cleanAffix(value) {
  const t = String(value ?? '').replace(/[<>&"'`]/g, (c) => (c === "'" ? '’' : '')).replace(/\s+/g, ' ').trim();
  if (!t) return '';
  return t.length >= 2 && t.length <= 24 ? t : null;
}

// Prix pour renouveler les annonces du marché avant le lendemain
export const MARKET_REFRESH_COST = 50;

// Jours de repos après un poulinage avant de pouvoir participer à un concours
export const FOALING_REST_DAYS = 2;

// Prix du bouton « Repos pour tous »
export const REST_ALL_COST = 100;

// Prix du repos d'un seul cheval et du brossage de tout le troupeau
export const REST_COST = 5;
export const GROOM_ALL_COST = 50;
export const FEED_ALL_COST = 100;

// Tirage selon une loi normale (moyenne 0, écart-type 1) : la « forme du jour »
function gaussian() {
  let u = 0;
  while (u === 0) u = Math.random();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * Math.random());
}

export class GameEngine {
  constructor() {
    this.uid = null;
    this.saveKey = SAVE_KEY;
    this.cloudSaveTimer = null;
    this.state = this.createInitialState();
    this.listeners = new Set();
    this.marketPool = [];
    this.refreshMarket({ keep: false }); // annonces provisoires, remplacées au chargement de la partie
  }

  async setUser(uid) {
    this.uid = uid || null;
    this.saveKey = uid ? `${SAVE_KEY}_${uid}` : SAVE_KEY;

    let loaded = false;
    if (this.uid) {
      loaded = await this.loadFromCloud();
    }
    if (!loaded) {
      loaded = this.load();
    }
    if (!loaded) {
      this.state = this.createInitialState();
      this.refreshMarket();
      this.save();
    } else if (!this.loadMarket()) {
      this.refreshMarket();
    }
    this.notify('reset');
  }

  createInitialState() {
    nextId = 1;
    // Une jument alezane et un étalon bai porteurs de « e » et « a » :
    // leurs poulains peuvent naître alezans, bais ou noirs.
    const starterMare = createHorse({ name: 'Pivoine', gender: 'Jument', genes: { E: 'ee', A: 'Aa' } });
    const starterStallion = createHorse({ name: 'Saphir', gender: 'Étalon', genes: { E: 'Ee', A: 'Aa' } });
    const starterFoal = createHorse({
      name: 'Rosée',
      gender: 'Jument',
      genes: inherit(starterMare.genes, starterStallion.genes),
      isFoal: true,
      parents: { motherName: 'Pivoine', fatherName: 'Saphir' }
    });

    return {
      coins: 350,
      ribbons: 0,
      day: 1,
      timeMinutes: 9 * 60, // 09:00
      speed: 1,
      maxBoxes: 4,
      upgrades: {
        expand_stable: 0,
        auto_groom: 0,
        petal_fountain: 0
      },
      horses: [starterMare, starterStallion, starterFoal],
      selectedHorseId: starterMare.id
    };
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  notify(event = 'update', payload = null) {
    for (const fn of this.listeners) {
      fn(event, payload, this.state);
    }
  }

  save() {
    try {
      localStorage.setItem(this.saveKey, JSON.stringify({
        nextId,
        state: this.state
      }));
    } catch {
      // Ignore storage quota errors
    }

    if (this.uid) {
      clearTimeout(this.cloudSaveTimer);
      this.cloudSaveTimer = setTimeout(() => this.saveToCloud(), 800);
    }
  }

  async saveToCloud() {
    if (!this.uid) return;
    try {
      const payload = {
        coins: Number(this.state.coins) || 0,
        ribbons: Math.floor(this.state.ribbons) || 0,
        day: Math.max(1, Math.floor(this.state.day) || 1),
        timeMinutes: clamp(Number(this.state.timeMinutes) || 0, 0, 1439.99),
        speed: this.state.speed === 0 ? 0 : 1,
        maxBoxes: clamp(Math.floor(this.state.maxBoxes) || 4, 4, 20),
        upgrades: this.state.upgrades || {},
        horses: (this.state.horses || []).slice(0, 20),
        selectedHorseId: this.state.selectedHorseId ?? null,
        nextId: Math.max(1, Math.floor(nextId) || 1),
        updatedAt: Date.now(),
        affix: this.state.affix || ''
      };
      await setDoc(doc(db, 'stables', this.uid), payload);
    } catch (err) {
      console.warn('Firestore save skipped:', err?.message || err);
    }
  }

  async loadFromCloud() {
    if (!this.uid) return false;
    try {
      const snap = await getDoc(doc(db, 'stables', this.uid));
      if (!snap.exists()) return false;
      const data = snap.data();
      if (data && Array.isArray(data.horses)) {
        nextId = data.nextId || 20;
        this.state = {
          coins: data.coins ?? 350,
          ribbons: data.ribbons ?? 0,
          day: data.day ?? 1,
          timeMinutes: data.timeMinutes ?? 9 * 60,
          speed: data.speed === 0 ? 0 : 1,
          maxBoxes: data.maxBoxes ?? 4,
          upgrades: data.upgrades ?? { expand_stable: 0, auto_groom: 0, petal_fountain: 0 },
          horses: data.horses,
          selectedHorseId: data.selectedHorseId ?? data.horses[0]?.id ?? null,
          affix: typeof data.affix === 'string' ? data.affix : ''
        };
        this.state.horses.forEach(migrateHorse);
        localStorage.setItem(this.saveKey, JSON.stringify({ nextId, state: this.state }));
        return true;
      }
    } catch (err) {
      console.warn('Firestore load skipped:', err?.message || err);
    }
    return false;
  }

  load() {
    try {
      const raw = localStorage.getItem(this.saveKey);
      if (!raw) return false;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.state && Array.isArray(parsed.state.horses)) {
        nextId = parsed.nextId || 20;
        this.state = parsed.state;
        this.state.horses.forEach(migrateHorse);
        return true;
      }
    } catch {
      return false;
    }
    return false;
  }

  reset() {
    localStorage.removeItem(this.saveKey);
    this.state = this.createInitialState();
    this.refreshMarket();
    this.notify('reset');
  }

  refreshMarket({ keep = true } = {}) {
    this.marketPool = Array.from({ length: 4 }, () => {
      const horse = createHorse({}); // génotype tiré au hasard dans la population
      // Un cheval gris du marché a déjà plus ou moins blanchi selon son âge
      if (isGrey(horse.genes)) horse.greyLevel = Math.round(Math.random() * GREY_MAX);
      const coat = COATS[horse.coatId];
      horse.price = Math.round(coat.value * (0.9 + Math.random() * 0.25));
      return horse;
    });
    if (keep) this.saveMarket();
  }

  // Les annonces sont gardées d'une visite à l'autre (sinon recharger la page les renouvellerait gratuitement)
  saveMarket() {
    try {
      localStorage.setItem(`${this.saveKey}_market`, JSON.stringify(this.marketPool));
    } catch (e) { /* stockage indisponible */ }
  }

  loadMarket() {
    try {
      const pool = JSON.parse(localStorage.getItem(`${this.saveKey}_market`) || 'null');
      if (Array.isArray(pool) && pool.length) {
        pool.forEach(migrateHorse);
        this.marketPool = pool;
        return true;
      }
    } catch (e) { /* annonces illisibles : on en tire de nouvelles */ }
    return false;
  }

  // Renouvellement demandé par le joueur : payant
  buyMarketRefresh() {
    if (this.state.coins < MARKET_REFRESH_COST) {
      this.notify('toast', `🪙 Il faut ${MARKET_REFRESH_COST} Écus pour renouveler les annonces.`);
      return false;
    }
    this.state.coins -= MARKET_REFRESH_COST;
    this.refreshMarket();
    this.notify('toast', `🛍️ Nouvelles annonces au marché ! (−${MARKET_REFRESH_COST} Écus)`);
    this.save();
    this.notify('update');
    return true;
  }

  tick(dtSeconds) {
    if (this.state.speed === 0) return;
    // Plus d'accélération du temps : le jeu tourne en pause ou à vitesse normale
    if (this.state.speed !== 1) this.state.speed = 1;
    const simDt = dtSeconds;

    // Time progression: 1 real second at 1x = 4 game minutes
    this.state.timeMinutes += simDt * 4;
    if (this.state.timeMinutes >= 24 * 60) {
      this.state.timeMinutes -= 24 * 60;
      this.state.day += 1;
      this.notify('toast', `☀️ Jour ${this.state.day} se lève sur le Haras !`);
      // Chaque matin, de nouvelles annonces arrivent gratuitement au marché
      this.refreshMarket();
      this.notify('update');
    }

    const groomLevel = this.state.upgrades.auto_groom || 0;
    const fountainLevel = this.state.upgrades.petal_fountain || 0;

    for (const horse of this.state.horses) {
      // Needs decay gently
      horse.hunger = clamp(horse.hunger - simDt * 0.45, 0, 100);
      horse.energy = clamp(horse.energy - simDt * 0.30, 0, 100);
      horse.happiness = clamp(horse.happiness - simDt * 0.32, 0, 100);
      horse.cleanliness = clamp(horse.cleanliness - simDt * 0.35, 0, 100);

      // Auto-care upgrades
      if (groomLevel > 0) {
        horse.hunger = clamp(horse.hunger + simDt * 0.42 * groomLevel, 0, 100);
        horse.cleanliness = clamp(horse.cleanliness + simDt * 0.40 * groomLevel, 0, 100);
      }
      if (fountainLevel > 0) {
        horse.happiness = clamp(horse.happiness + simDt * 0.38 * fountainLevel, 0, 100);
      }

      // Gris : la robe blanchit avec l'âge (dès la naissance, à un rythme propre au cheval)
      if (isGrey(horse.genes) && (horse.greyLevel || 0) < GREY_MAX) {
        const before = greyStage(horse.greyLevel || 0).id;
        horse.greyLevel = Math.min(GREY_MAX, (horse.greyLevel || 0) + simDt * greyRate(horse));
        const after = greyStage(horse.greyLevel);
        if (after.id !== before) {
          this.notify('toast', `🤍 ${horseFullName(horse)} grisonne : ${after.name.toLowerCase()} !`);
        }
      }

      // Foal growth (~60s at 1x)
      if (horse.isFoal) {
        horse.ageProgress += simDt * 1.7;
        if (horse.ageProgress >= 100) {
          horse.ageProgress = 100;
          horse.isFoal = false;
          this.notify('toast', `✨ ${horseFullName(horse)} a bien grandi et est maintenant adulte !`);
        }
      }

      // Gestation (~45s at 1x, faster with fountain)
      if (horse.pregnant && horse.pendingFoal) {
        const speedMult = 1 + fountainLevel * 0.25;
        horse.gestationProgress += simDt * 2.25 * speedMult;
        if (horse.gestationProgress >= 100) {
          this.giveBirth(horse);
        }
      }

      // Pasture movement
      this.updateHorseMovement(horse, dtSeconds);
    }
  }

  updateHorseMovement(horse, dt) {
    if (horse.grazingTimer > 0) {
      horse.grazingTimer -= dt;
      if (horse.grazingTimer <= 0) {
        horse.vx = (Math.random() < 0.5 ? 1 : -1) * (14 + Math.random() * 20);
        horse.vy = (Math.random() - 0.5) * 12;
        horse.dir = horse.vx >= 0 ? 1 : -1;
      }
      return;
    }

    horse.x += horse.vx * dt;
    horse.y += horse.vy * dt;

    if (horse.x < 75) { horse.x = 75; horse.vx = Math.abs(horse.vx); horse.dir = 1; }
    if (horse.x > 885) { horse.x = 885; horse.vx = -Math.abs(horse.vx); horse.dir = -1; }
    if (horse.y < 215) { horse.y = 215; horse.vy = Math.abs(horse.vy); }
    if (horse.y > 410) { horse.y = 410; horse.vy = -Math.abs(horse.vy); }

    if (Math.random() < dt * 0.22) {
      horse.grazingTimer = 2.5 + Math.random() * 3.5;
    }
  }

  // Affixe de l'élevage. applyToExisting : liste d'id de chevaux à mettre à jour aussi.
  setAffix(affix, applyToIds = []) {
    const clean = cleanAffix(affix);
    if (clean === null) return false;
    this.state.affix = clean;
    for (const id of applyToIds) {
      const h = this.getHorse(id);
      if (h) { h.affix = clean; h.bredHere = true; }
    }
    this.save();
    this.notify('update');
    return true;
  }

  // Chevaux nés chez nous (ou probablement nés chez nous pour les sauvegardes anciennes)
  homeBredHorses() {
    return this.state.horses.filter((h) => h.bredHere || (h.bredHere === undefined && h.parents && !h.giftedFrom));
  }

  // Nettoie un nom saisi par le joueur ; renvoie null s'il n'est pas valable
  static cleanHorseName(name) {
    const t = String(name ?? '').replace(/[<>&"'`]/g, '').replace(/\s+/g, ' ').trim();
    return t.length >= 2 && t.length <= 20 ? t : null;
  }

  renameHorse(horseId, name) {
    const horse = this.getHorse(horseId);
    const clean = GameEngine.cleanHorseName(name);
    if (!horse || !clean) return false;
    horse.name = clean;
    this.save();
    this.notify('update');
    return true;
  }

  getHorse(id) {
    return this.state.horses.find(h => h.id === id) || null;
  }

  careHorse(horseId, action) {
    const horse = this.getHorse(horseId);
    if (!horse) return false;

    if (action === 'feed') {
      if (this.state.coins < 5) {
        this.notify('toast', '🪙 Pas assez d\'Écus pour acheter des friandises (5 Écus).');
        return false;
      }
      this.state.coins -= 5;
      horse.hunger = clamp(horse.hunger + 35, 0, 100);
      horse.happiness = clamp(horse.happiness + 10, 0, 100);
      this.notify('effect', { horseId, symbol: '🥕' });
    } else if (action === 'pet') {
      horse.happiness = clamp(horse.happiness + 25, 0, 100);
      this.notify('effect', { horseId, symbol: '💖' });
    } else if (action === 'clean') {
      horse.cleanliness = 100;
      horse.happiness = clamp(horse.happiness + 12, 0, 100);
      this.notify('effect', { horseId, symbol: '✨' });
    } else if (action === 'rest') {
      if (this.state.coins < REST_COST) {
        this.notify('toast', `🪙 Pas assez d'Écus pour le repos (${REST_COST} Écus).`);
        return false;
      }
      this.state.coins -= REST_COST;
      horse.energy = clamp(horse.energy + 40, 0, 100);
      this.notify('effect', { horseId, symbol: '💤' });
    } else if (action === 'train') {
      if (horse.lastTrainingDay === this.state.day) {
        this.notify('toast', `🌟 ${horseFullName(horse)} s'est déjà entraîné(e) aujourd'hui. Revenez demain !`);
        return false;
      }
      if (horse.energy < 25 || horse.hunger < 25) {
        this.notify('toast', `🐴 ${horse.name} est trop fatigué(e) ou a faim pour s'entraîner !`);
        return false;
      }
      horse.energy = clamp(horse.energy - 22, 0, 100);
      horse.hunger = clamp(horse.hunger - 15, 0, 100);
      horse.stats.elegance = Math.min(100, horse.stats.elegance + 2);
      horse.stats.speed = Math.min(100, horse.stats.speed + 2);
      horse.stats.stamina = Math.min(100, horse.stats.stamina + 2);
      horse.lastTrainingDay = this.state.day; // une séance par jour et par cheval
      this.notify('effect', { horseId, symbol: '🌟' });
    }

    this.save();
    this.notify('update');
    return true;
  }

  // Brossage de tout le troupeau, pour un prix fixe
  groomAll() {
    if (this.state.horses.every((h) => h.cleanliness >= 100)) {
      this.notify('toast', '✨ Tous vos chevaux sont déjà tout propres !');
      return;
    }
    if (this.state.coins < GROOM_ALL_COST) {
      this.notify('toast', `🪙 Il faut ${GROOM_ALL_COST} Écus pour brosser tout le troupeau.`);
      return;
    }
    this.state.coins -= GROOM_ALL_COST;
    for (const h of this.state.horses) {
      h.cleanliness = 100;
      h.happiness = clamp(h.happiness + 12, 0, 100);
      this.notify('effect', { horseId: h.id, symbol: '✨' });
    }
    this.notify('toast', `✨ Tout le troupeau brille ! (−${GROOM_ALL_COST} Écus)`);
    this.save();
    this.notify('update');
  }

  // Repos pour tout le troupeau : toute l'énergie revient, pour un prix fixe
  restAll() {
    if (this.state.horses.every((h) => h.energy >= 100)) {
      this.notify('toast', '💤 Tous vos chevaux sont déjà en pleine forme !');
      return;
    }
    if (this.state.coins < REST_ALL_COST) {
      this.notify('toast', `🪙 Il faut ${REST_ALL_COST} Écus pour mettre tout le troupeau au repos.`);
      return;
    }
    this.state.coins -= REST_ALL_COST;
    for (const h of this.state.horses) {
      h.energy = 100;
      this.notify('effect', { horseId: h.id, symbol: '💤' });
    }
    this.notify('toast', `💤 Tout le troupeau s'est bien reposé ! (−${REST_ALL_COST} Écus)`);
    this.save();
    this.notify('update');
  }

  // Nourrir tout le troupeau, pour un prix fixe
  careAll() {
    if (this.state.horses.every((h) => h.hunger >= 100)) {
      this.notify('toast', '🥕 Tous vos chevaux ont déjà le ventre plein !');
      return;
    }
    if (this.state.coins < FEED_ALL_COST) {
      this.notify('toast', `🪙 Il faut ${FEED_ALL_COST} Écus pour nourrir tout le troupeau.`);
      return;
    }
    this.state.coins -= FEED_ALL_COST;
    for (const h of this.state.horses) {
      h.hunger = 100;
      h.happiness = clamp(h.happiness + 10, 0, 100);
      this.notify('effect', { horseId: h.id, symbol: '🥕' });
    }
    this.notify('toast', `🥕 Tout le troupeau s'est régalé ! (−${FEED_ALL_COST} Écus)`);
    this.save();
    this.notify('update');
  }

  predictCoatProbabilities(mare, stallion) {
    return predictCoats(mare.genes, stallion.genes);
  }

  breed(mareId, stallionId) {
    const mare = this.getHorse(mareId);
    const stallion = this.getHorse(stallionId);
    if (!mare || !stallion) return false;

    if (mare.isFoal || stallion.isFoal) {
      this.notify('toast', '🍼 Les poulains doivent devenir adultes avant de se reproduire.');
      return false;
    }
    if (mare.pregnant) {
      this.notify('toast', `💕 ${mare.name} attend déjà un poulain !`);
      return false;
    }
    if (this.state.horses.length >= this.state.maxBoxes) {
      this.notify('toast', '🏡 L\'écurie est pleine ! Agrandissez-la ou vendez un cheval.');
      return false;
    }
    if (this.state.coins < 40) {
      this.notify('toast', '🪙 La saillie et les soins prénataux coûtent 40 Écus.');
      return false;
    }

    this.state.coins -= 40;
    // Le génotype du poulain est fixé dès la conception : la moitié vient de chaque parent
    const foalGenes = inherit(mare.genes, stallion.genes);

    const avgStat = (key) => Math.min(100, Math.round((mare.stats[key] + stallion.stats[key]) / 2 + 2 + Math.random() * 6));
    mare.pregnant = true;
    mare.gestationProgress = 0;
    mare.pendingFoal = {
      genes: foalGenes,
      parents: { motherName: horseFullName(mare), fatherName: horseFullName(stallion) },
      stats: {
        elegance: avgStat('elegance'),
        speed: avgStat('speed'),
        gentleness: avgStat('gentleness'),
        stamina: avgStat('stamina')
      }
    };

    this.notify('toast', `💕 Merveilleux ! ${mare.name} attend un poulain de ${stallion.name} !`);
    this.save();
    this.notify('update');
    return true;
  }

  giveBirth(mare) {
    if (this.state.horses.length >= this.state.maxBoxes) {
      mare.gestationProgress = 99;
      return;
    }
    const info = mare.pendingFoal;
    mare.lastFoalingDay = this.state.day; // repos obligatoire avant de reconcourir

    // Frame overo O/O : syndrome du poulain blanc létal, le poulain ne survit pas
    if (isLethal(info.genes)) {
      mare.pregnant = false;
      mare.gestationProgress = 0;
      mare.pendingFoal = null;
      this.notify('lethal', { mareName: mare.name, fatherName: info.parents?.fatherName || '?' });
      this.save();
      this.notify('update');
      return;
    }

    const foal = createHorse({
      genes: info.genes,
      isFoal: true,
      parents: info.parents,
      stats: info.stats
    });
    // Né dans notre élevage : il porte notre affixe (fixé à la naissance, comme un nom enregistré)
    foal.bredHere = true;
    foal.affix = this.state.affix || '';
    // Place foal near mother
    foal.x = clamp(mare.x + 35, 80, 870);
    foal.y = clamp(mare.y + 15, 220, 405);

    this.state.horses.push(foal);
    mare.pregnant = false;
    mare.gestationProgress = 0;
    mare.pendingFoal = null;

    const coatName = horseCoatName(foal);
    this.notify('toast', `🎀 Carnet rose ! Un poulain (${coatName}) vient de naître !`);
    this.notify('effect', { horseId: foal.id, symbol: '🎀' });
    this.save();
    this.notify('update');
    this.notify('birth', { horseId: foal.id });
  }

  // Raison pour laquelle un cheval ne peut pas participer à ce concours (ou null s'il le peut)
  competitionBlock(horse, comp) {
    if (horse.isFoal && comp.id !== 'beaute') {
      return '🍼 Les poulains ne participent qu\'aux concours d\'élégance.';
    }
    if (horse.lastCompetitionDay === this.state.day) {
      return `📅 ${horseFullName(horse)} a déjà concouru aujourd'hui. Revenez demain !`;
    }
    if (typeof horse.lastFoalingDay === 'number' && this.state.day - horse.lastFoalingDay < FOALING_REST_DAYS) {
      const left = FOALING_REST_DAYS - (this.state.day - horse.lastFoalingDay);
      return `🍼 ${horseFullName(horse)} a pouliné récemment : encore ${left} jour${left > 1 ? 's' : ''} de repos.`;
    }
    if (horse.energy < 30) {
      return `💤 ${horseFullName(horse)} manque d'énergie pour concourir.`;
    }
    return null;
  }

  // ---- CSO (mini-jeu) ----

  // Qualités utiles au saut : vitesse, endurance et élégance (respect des barres)
  jumpingProfile(horse) {
    const s = horse.stats;
    return {
      speed: s.speed,
      skill: Math.round((s.speed + s.stamina + s.elegance) / 3)
    };
  }

  // Début d'un parcours : mêmes conditions que les autres concours (payé et compté dès le départ)
  startShowJumping(horseId) {
    const horse = this.getHorse(horseId);
    const comp = COMPETITIONS.find((c) => c.id === 'cso');
    if (!horse || !comp) return false;
    const blocked = this.competitionBlock(horse, comp);
    if (blocked) {
      this.notify('toast', blocked);
      return false;
    }
    if (this.state.coins < comp.entryFee) {
      this.notify('toast', `🪙 Frais d'inscription insuffisants (${comp.entryFee} Écus).`);
      return false;
    }
    this.state.coins -= comp.entryFee;
    horse.energy = clamp(horse.energy - 30, 0, 100);
    horse.lastCompetitionDay = this.state.day;
    this.save();
    this.notify('update');
    return true;
  }

  // Fin du parcours : classement face aux concurrents (pénalités puis temps)
  finishShowJumping(horseId, result) {
    const horse = this.getHorse(horseId);
    const comp = COMPETITIONS.find((c) => c.id === 'cso');
    if (!horse || !comp) return null;

    const allowed = result.timeAllowed;
    const rivals = Array.from({ length: comp.rivals + 1 }, (_, i) => {
      const level = i === comp.rivals ? comp.favoriteLevel + gaussian() * 6 : comp.fieldLevel + gaussian() * 10;
      const pRail = clamp(0.2 - (level - 50) * 0.006, 0.02, 0.4);
      let faults = 0;
      for (let k = 0; k < 10; k++) if (Math.random() < pRail) faults += 4;
      const time = allowed * (0.9 + Math.random() * 0.14) - (level - 60) * 0.05;
      if (time > allowed) faults += Math.ceil(time - allowed);
      return { eliminated: Math.random() < 0.05, faults, time };
    });
    const me = { eliminated: !!result.eliminated, faults: result.faults, time: result.time, me: true };
    const all = [...rivals, me].sort((a, b) =>
      (a.eliminated - b.eliminated) || (a.faults - b.faults) || (a.time - b.time));
    const place = me.eliminated ? null : all.indexOf(me) + 1;
    const total = all.length;
    horse.lastCompetitionPlace = place;

    let prize = 0;
    let ribbons = 0;
    if (place === 1) { prize = comp.rewardCoins; ribbons = comp.rewardRibbons; }
    else if (place === 2) prize = Math.round(comp.rewardCoins * 0.35);
    else if (place === 3) prize = Math.round(comp.rewardCoins * 0.15);
    this.state.coins += prize;
    this.state.ribbons += ribbons;
    horse.ribbons += ribbons;
    if (place === 1) this.notify('effect', { horseId: horse.id, symbol: '🏆' });
    this.save();
    this.notify('update');
    return { place, total, prize, ribbons };
  }

  // Chances estimées (en %) de terminer 1er, pour informer le joueur
  estimateWinChance(horse, comp, samples = 1500) {
    if (comp.type === 'minigame') return null; // dépend du pilotage du joueur
    const scoreBase = comp.stat === 'mixed'
      ? (horse.stats.elegance + horse.stats.stamina) / 2
      : horse.stats[comp.stat];
    const moodBonus = (horse.happiness + horse.cleanliness) / 25;
    let wins = 0;
    for (let s = 0; s < samples; s++) {
      if (Math.random() < 0.05) continue;
      const mine = scoreBase * 0.8 + moodBonus + gaussian() * 12;
      let beaten = false;
      for (let r = 0; r < comp.rivals && !beaten; r++) beaten = comp.fieldLevel + gaussian() * 11 > mine;
      if (!beaten && comp.favoriteLevel + gaussian() * 12 > mine) beaten = true;
      if (!beaten) wins++;
    }
    return Math.round((wins / samples) * 100);
  }

  enterCompetition(horseId, compId) {
    const horse = this.getHorse(horseId);
    const comp = COMPETITIONS.find(c => c.id === compId);
    if (!horse || !comp) return;

    if (comp.type === 'minigame') return; // se lance depuis l'interface (startShowJumping)
    const blocked = this.competitionBlock(horse, comp);
    if (blocked) {
      this.notify('toast', blocked);
      return;
    }
    if (this.state.coins < comp.entryFee) {
      this.notify('toast', `🪙 Frais d'inscription insuffisants (${comp.entryFee} Écus).`);
      return;
    }

    this.state.coins -= comp.entryFee;
    horse.energy = clamp(horse.energy - 30, 0, 100);
    horse.lastCompetitionDay = this.state.day; // un seul concours par jour et par cheval

    // Performance du jour : qualité du cheval + humeur + forme (aléatoire)
    const scoreBase = comp.stat === 'mixed'
      ? (horse.stats.elegance + horse.stats.stamina) / 2
      : horse.stats[comp.stat];
    const moodBonus = (horse.happiness + horse.cleanliness) / 25; // jusqu'à +8
    const incident = Math.random() < 0.05; // faute, refus, écart... ça arrive même aux meilleurs
    const mine = incident ? -Infinity : scoreBase * 0.8 + moodBonus + gaussian() * 12;

    // Les concurrents : un peloton et un favori, chacun avec sa forme du jour
    const rivals = Array.from({ length: comp.rivals }, () => comp.fieldLevel + gaussian() * 11);
    rivals.push(comp.favoriteLevel + gaussian() * 12);
    const place = 1 + rivals.filter((r) => r > mine).length;
    const total = rivals.length + 1;
    horse.lastCompetitionPlace = place;

    const name = horseFullName(horse);
    if (place === 1) {
      this.state.coins += comp.rewardCoins;
      this.state.ribbons += comp.rewardRibbons;
      horse.ribbons += comp.rewardRibbons;
      this.notify('toast', `🥇 Victoire ! ${name} termine 1er sur ${total} et remporte ${comp.rewardCoins} Écus et ${comp.rewardRibbons} ruban(s) !`);
      this.notify('effect', { horseId: horse.id, symbol: '🏆' });
    } else if (place <= 3) {
      const prize = Math.round(comp.rewardCoins * (place === 2 ? 0.35 : 0.15));
      this.state.coins += prize;
      this.notify('toast', `${place === 2 ? '🥈' : '🥉'} ${name} termine ${place}e sur ${total} : ${prize} Écus de prix !`);
      this.notify('effect', { horseId: horse.id, symbol: place === 2 ? '🥈' : '🥉' });
    } else {
      // À partir de la 4e place : aucun gain
      const mishap = comp.stat === 'elegance'
        ? ['a boudé devant le jury', 'a refusé de trotter en main', 's\'est roulé(e) dans la poussière juste avant de passer']
        : ['a refusé un obstacle', 'a fait un écart dans la ligne droite', 'a perdu un fer en plein parcours'];
      this.notify('toast', incident
        ? `😅 Pas de chance : ${name} ${mishap[Math.floor(Math.random() * mishap.length)]}. Ce sera pour une prochaine fois !`
        : `🌸 ${name} termine ${place}e sur ${total}. Pas de prix cette fois-ci.`);
    }

    this.save();
    this.notify('update');
  }

  buyMarketHorse(index) {
    const candidate = this.marketPool[index];
    if (!candidate) return;
    if (this.state.horses.length >= this.state.maxBoxes) {
      this.notify('toast', '🏡 Plus de box disponible ! Agrandissez l\'écurie.');
      return;
    }
    if (this.state.coins < candidate.price) {
      this.notify('toast', '🪙 Pas assez d\'Écus pour accueillir ce cheval.');
      return;
    }

    this.state.coins -= candidate.price;
    const newHorse = createHorse({
      name: candidate.name,
      gender: candidate.gender,
      genes: candidate.genes,
      stats: candidate.stats
    });
    newHorse.marking = candidate.marking;
    newHorse.greyLevel = candidate.greyLevel || 0;
    newHorse.patternSeed = candidate.patternSeed || newHorse.patternSeed;
    this.state.horses.push(newHorse);
    this.state.selectedHorseId = newHorse.id;
    this.marketPool.splice(index, 1);
    this.saveMarket();

    this.notify('toast', `🐴 Bienvenue à ${newHorse.name} dans votre haras !`);
    this.save();
    this.notify('update');
  }

  sellHorse(horseId) {
    if (this.state.horses.length <= 1) {
      this.notify('toast', '🐴 Vous devez garder au moins un cheval dans votre écurie !');
      return;
    }
    const idx = this.state.horses.findIndex(h => h.id === horseId);
    if (idx === -1) return;
    const horse = this.state.horses[idx];
    const value = this.getHorseValue(horse);

    this.state.coins += value;
    this.state.horses.splice(idx, 1);
    if (this.state.selectedHorseId === horseId) {
      this.state.selectedHorseId = this.state.horses[0]?.id || null;
    }

    this.notify('toast', `🪙 ${horseFullName(horse)} a rejoint un autre haras pour ${value} Écus.`);
    this.save();
    this.notify('update');
  }

  // ---- Cadeaux entre amis ----

  // Vérifie qu'un cheval peut être offert ; renvoie un message d'erreur ou null
  checkHorseGift(horseId) {
    const horse = this.getHorse(horseId);
    if (!horse) return 'Ce cheval est introuvable.';
    if (this.state.horses.length <= 1) return 'Vous devez garder au moins un cheval dans votre écurie !';
    return null;
  }

  // Copie du cheval à envoyer (sans l'état d'animation propre à ce pré)
  exportHorseForGift(horseId) {
    const horse = this.getHorse(horseId);
    if (!horse) return null;
    const { x, y, vx, vy, dir, animOffset, grazingTimer, lastCompetitionDay, lastFoalingDay, lastTrainingDay, ...data } = horse;
    // Chaque joueur a son propre compteur de jours : on transmet des durées, pas des dates
    data.competedToday = lastCompetitionDay === this.state.day;
    data.trainedToday = lastTrainingDay === this.state.day;
    if (typeof lastFoalingDay === 'number') data.daysSinceFoaling = Math.max(0, this.state.day - lastFoalingDay);
    return JSON.parse(JSON.stringify(data));
  }

  // Retire le cheval une fois le cadeau bien envoyé
  removeGiftedHorse(horseId, friendName) {
    const idx = this.state.horses.findIndex(h => h.id === horseId);
    if (idx === -1) return;
    const horse = this.state.horses[idx];
    this.state.horses.splice(idx, 1);
    if (this.state.selectedHorseId === horseId) {
      this.state.selectedHorseId = this.state.horses[0]?.id || null;
    }
    this.notify('toast', `🎁 ${horseFullName(horse)} part rejoindre l'écurie de ${friendName} !`);
    this.save();
    this.notify('update');
  }

  spendGiftCoins(amount, friendName) {
    this.state.coins = Math.max(0, this.state.coins - amount);
    this.notify('toast', `🎁 Vous avez offert ${amount} Écus à ${friendName} !`);
    this.save();
    this.notify('update');
  }

  canReceiveHorse() {
    return this.state.horses.length < this.state.maxBoxes;
  }

  receiveGiftCoins(amount, fromName) {
    this.state.coins += amount;
    this.notify('toast', `💌 ${fromName} vous offre ${amount} Écus !`);
    this.save();
    this.notify('update');
  }

  // Cheval venu d'un autre joueur (cadeau ou achat) : on ne garde que des valeurs sûres.
  // Renvoie un nouveau cheval prêt à être ajouté (sans l'ajouter).
  sanitizeForeignHorse(data, fromName, origin = 'gift') {
    const cleanName = (v, fallback) => {
      const t = String(v ?? '').replace(/[<>&"'`]/g, '').trim().slice(0, 30);
      return t || fallback;
    };
    const num = (v, min, max, d) => (Number.isFinite(Number(v)) ? clamp(Number(v), min, max) : d);
    const gender = data.gender === 'Étalon' ? 'Étalon' : 'Jument';
    // Génotype vérifié ; un cheval d'une ancienne version reçoit un génotype selon sa robe
    const genes = sanitizeGenes(data.genes) || migrateHorse({ coatId: data.coatId }).genes;
    const fresh = createHorse({ gender, genes });
    const st = data.stats || {};
    const pregnant = gender === 'Jument' && data.pregnant === true && !!data.pendingFoal;
    const pf = data.pendingFoal || {};
    const horse = {
      ...fresh,
      name: cleanName(data.name, fresh.name),
      marking: MARKINGS.includes(data.marking) ? data.marking : fresh.marking,
      isFoal: data.isFoal === true,
      ageProgress: num(data.ageProgress, 0, 100, 100),
      parents: data.parents ? {
        motherName: cleanName(data.parents.motherName, '?'),
        fatherName: cleanName(data.parents.fatherName, '?')
      } : null,
      pregnant,
      gestationProgress: pregnant ? num(data.gestationProgress, 0, 100, 0) : 0,
      pendingFoal: pregnant ? {
        genes: sanitizeGenes(pf.genes) || inherit(genes, randomGenotype()),
        parents: {
          motherName: cleanName(pf.parents?.motherName, '?'),
          fatherName: cleanName(pf.parents?.fatherName, '?')
        },
        stats: {
          elegance: num(pf.stats?.elegance, 0, 100, 40),
          speed: num(pf.stats?.speed, 0, 100, 40),
          gentleness: num(pf.stats?.gentleness, 0, 100, 40),
          stamina: num(pf.stats?.stamina, 0, 100, 40)
        }
      } : null,
      hunger: num(data.hunger, 0, 100, 80),
      energy: num(data.energy, 0, 100, 80),
      happiness: num(data.happiness, 0, 100, 80),
      cleanliness: num(data.cleanliness, 0, 100, 80),
      stats: {
        elegance: num(st.elegance, 0, 100, fresh.stats.elegance),
        speed: num(st.speed, 0, 100, fresh.stats.speed),
        gentleness: num(st.gentleness, 0, 100, fresh.stats.gentleness),
        stamina: num(st.stamina, 0, 100, fresh.stats.stamina)
      },
      ribbons: Math.floor(num(data.ribbons, 0, 9999, 0)),
      affix: cleanAffix(data.affix) || '',
      bredHere: false,
      giftedFrom: origin === 'gift' ? cleanName(fromName, '?') : undefined,
      boughtFrom: origin === 'market' ? cleanName(fromName, '?') : undefined,
      // Repos imposés conservés quand le cheval change d'écurie (ou revient d'une annonce retirée)
      lastCompetitionDay: data.competedToday === true ? this.state.day : undefined,
      lastTrainingDay: data.trainedToday === true ? this.state.day : undefined,
      lastFoalingDay: Number.isFinite(Number(data.daysSinceFoaling))
        ? this.state.day - clamp(Math.floor(Number(data.daysSinceFoaling)), 0, 9999)
        : undefined,
      greyLevel: num(data.greyLevel, 0, GREY_MAX, 0),
      patternSeed: Math.floor(num(data.patternSeed, 1, 100000, fresh.patternSeed)),
      greySpeed: num(data.greySpeed, 0.5, 1.5, fresh.greySpeed)
    };
    // Pas de champ « undefined » dans la sauvegarde en ligne
    Object.keys(horse).forEach((k) => horse[k] === undefined && delete horse[k]);
    return horse;
  }

  receiveGiftHorse(data, fromName) {
    const horse = this.sanitizeForeignHorse(data, fromName, 'gift');
    this.state.horses.push(horse);
    this.notify('toast', `💌 ${fromName} vous offre ${horseFullName(horse)} ! Bienvenue dans votre haras.`);
    this.notify('effect', { horseId: horse.id, symbol: '🎁' });
    this.save();
    this.notify('update');
  }

  // ---- Marché entre joueurs ----

  // Retire le cheval de l'écurie quand il est mis en vente (il est « en dépôt » sur le marché)
  removeListedHorse(horseId) {
    const idx = this.state.horses.findIndex((h) => h.id === horseId);
    if (idx === -1) return;
    const horse = this.state.horses[idx];
    this.state.horses.splice(idx, 1);
    if (this.state.selectedHorseId === horseId) this.state.selectedHorseId = this.state.horses[0]?.id || null;
    this.notify('toast', `🌍 ${horseFullName(horse)} est en vente au marché des joueurs.`);
    this.save();
    this.notify('update');
  }

  // Annonce retirée : le cheval revient à l'écurie
  restoreListedHorse(data) {
    const horse = this.sanitizeForeignHorse(data, '', 'own');
    horse.bredHere = data.bredHere === true;
    this.state.horses.push(horse);
    this.notify('toast', `🏡 ${horseFullName(horse)} revient dans votre écurie.`);
    this.save();
    this.notify('update');
  }

  // Achat validé sur le marché des joueurs
  receiveBoughtHorse(data, price, sellerName) {
    const horse = this.sanitizeForeignHorse(data, sellerName, 'market');
    this.state.coins = Math.max(0, this.state.coins - price);
    this.state.horses.push(horse);
    this.notify('toast', `🛍️ Vous avez acheté ${horseFullName(horse)} à ${sellerName} pour ${price} Écus !`);
    this.notify('effect', { horseId: horse.id, symbol: '🛍️' });
    this.save();
    this.notify('update');
  }

  // Un de nos chevaux a été vendu : on encaisse
  receiveSalePayment(price, horseName, buyerName) {
    this.state.coins += price;
    this.notify('toast', `🪙 ${buyerName} a acheté ${horseName} : +${price} Écus !`);
    this.save();
    this.notify('update');
  }

  getHorseValue(horse) {
    const coat = COATS[horse.coatId] || COATS.alezan;
    const statAvg = (horse.stats.elegance + horse.stats.speed + horse.stats.gentleness + horse.stats.stamina) / 4;
    const ageMult = horse.isFoal ? 0.65 : 1;
    return Math.round((coat.value + statAvg * 2 + horse.ribbons * 25) * ageMult);
  }

  buyUpgrade(upgradeId) {
    const upg = UPGRADES.find(u => u.id === upgradeId);
    if (!upg) return;
    const level = this.state.upgrades[upgradeId] || 0;
    if (level >= upg.maxLevel) return;

    const cost = Math.round(upg.baseCost * Math.pow(1.6, level));
    if (this.state.coins < cost) {
      this.notify('toast', `🪙 Il vous manque des Écus (${cost} requis).`);
      return;
    }

    this.state.coins -= cost;
    this.state.upgrades[upgradeId] = level + 1;
    if (upgradeId === 'expand_stable') {
      this.state.maxBoxes += 2;
    }

    this.notify('toast', `✨ Amélioration débloquée : ${upg.name} !`);
    this.save();
    this.notify('update');
  }
}
