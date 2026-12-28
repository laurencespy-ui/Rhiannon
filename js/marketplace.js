// Marché entre joueurs (Firestore)
//
// Déroulé d'une vente :
//  1. Le vendeur met un cheval en vente à un prix libre : le cheval quitte son écurie
//     et part dans une annonce (statut « open »).
//  2. Un acheteur achète : une transaction passe l'annonce à « sold » (une seule fois,
//     même si deux joueurs cliquent en même temps). L'acheteur paie et reçoit le cheval.
//  3. Le vendeur, dès qu'il est connecté, voit l'annonce vendue : il encaisse le prix
//     et supprime l'annonce (transaction, donc encaissé une seule fois).
//  Le vendeur peut retirer une annonce encore ouverte : le cheval revient dans son écurie.
import {
  doc,
  addDoc,
  collection,
  query,
  where,
  limit,
  onSnapshot,
  runTransaction
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import { db } from './firebase-config.js';

export const MAX_LISTINGS_PER_PLAYER = 5;
export const MAX_LISTING_PRICE = 1000000;

export class MarketplaceService {
  constructor(engine) {
    this.engine = engine;
    this.user = null;
    this.listings = []; // annonces ouvertes de tous les joueurs
    this.mine = []; // mes annonces (ouvertes ou vendues)
    this.unsubs = [];
    this.listeners = new Set();
    this.cashing = new Set();
    this.displayCache = new Map();
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn();
  }

  start(user) {
    this.stop();
    const name = ((user.displayName || '').trim() || (user.email || '').split('@')[0] || 'Écurie').slice(0, 40);
    this.user = { uid: user.uid, name };
    const onErr = (err) => console.warn('Marché :', err?.message || err);

    this.unsubs.push(onSnapshot(query(collection(db, 'listings'), where('status', '==', 'open'), limit(80)), (snap) => {
      this.listings = snap.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => b.createdAt - a.createdAt);
      this.emit();
    }, onErr));

    this.unsubs.push(onSnapshot(query(collection(db, 'listings'), where('seller', '==', user.uid)), (snap) => {
      this.mine = snap.docs.map((d) => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt - a.createdAt);
      this.cashSales();
      this.emit();
    }, onErr));
  }

  stop() {
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.user = null;
    this.listings = [];
    this.mine = [];
    this.emit();
  }

  // Version vérifiée du cheval d'une annonce, pour l'affichage (mise en cache)
  displayHorse(listing) {
    let h = this.displayCache.get(listing.id);
    if (!h) {
      h = this.engine.sanitizeForeignHorse(listing.horse || {}, listing.sellerName, 'market');
      this.displayCache.set(listing.id, h);
    }
    return h;
  }

  openListingsCount() {
    return this.mine.filter((l) => l.status === 'open').length;
  }

  // ---- Vendre ----

  async listHorse(horseId, price) {
    if (!this.user) throw new Error('Vous devez être connecté(e).');
    const p = Math.floor(Number(price));
    if (!Number.isFinite(p) || p < 1) throw new Error('Choisissez un prix d\'au moins 1 Écu.');
    if (p > MAX_LISTING_PRICE) throw new Error('Le prix maximum est de 1 000 000 Écus.');
    if (this.openListingsCount() >= MAX_LISTINGS_PER_PLAYER) {
      throw new Error(`Vous avez déjà ${MAX_LISTINGS_PER_PLAYER} chevaux en vente. Retirez-en un d'abord.`);
    }
    const problem = this.engine.checkHorseGift(horseId);
    if (problem) throw new Error(problem);
    const horse = this.engine.exportHorseForGift(horseId);

    await addDoc(collection(db, 'listings'), {
      seller: this.user.uid,
      sellerName: this.user.name,
      horse,
      price: p,
      status: 'open',
      createdAt: Date.now()
    });
    this.engine.removeListedHorse(horseId);
  }

  // Retirer une annonce encore ouverte : le cheval revient
  async cancelListing(listingId) {
    const ref = doc(db, 'listings', listingId);
    const data = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Cette annonce n\'existe plus.');
      const d = snap.data();
      if (d.status !== 'open') throw new Error('Trop tard : ce cheval vient d\'être vendu !');
      tx.delete(ref);
      return d;
    });
    if (!this.engine.canReceiveHorse()) {
      // Écurie pleine : on remet quand même le cheval (le joueur fera de la place)
      this.engine.notify('toast', '🏡 Votre écurie est pleine, mais le cheval revient quand même.');
    }
    this.engine.restoreListedHorse(data.horse);
  }

  // Encaisser les ventes (au plus une fois chacune)
  async cashSales() {
    for (const l of this.mine) {
      if (l.status !== 'sold' || this.cashing.has(l.id)) continue;
      this.cashing.add(l.id);
      try {
        const ref = doc(db, 'listings', l.id);
        const data = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return null;
          const d = snap.data();
          if (d.status !== 'sold') return null;
          tx.delete(ref);
          return d;
        });
        if (data) {
          const horseName = data.horse?.affix ? `${data.horse.name} ${data.horse.affix}` : (data.horse?.name || 'votre cheval');
          this.engine.receiveSalePayment(data.price, horseName, data.buyerName || 'Un joueur');
        }
      } catch (err) {
        console.warn('Vente non encaissée :', err?.message || err);
        this.cashing.delete(l.id);
      }
    }
  }

  // ---- Acheter ----

  async buy(listingId) {
    if (!this.user) throw new Error('Vous devez être connecté(e).');
    const listing = this.listings.find((l) => l.id === listingId);
    if (!listing) throw new Error('Cette annonce n\'existe plus.');
    if (listing.seller === this.user.uid) throw new Error('C\'est votre propre annonce !');
    if (this.engine.state.coins < listing.price) throw new Error('Vous n\'avez pas assez d\'Écus.');
    if (!this.engine.canReceiveHorse()) throw new Error('Votre écurie est pleine ! Libérez un box d\'abord.');

    const ref = doc(db, 'listings', listingId);
    const data = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      if (!snap.exists()) throw new Error('Trop tard : cette annonce a été retirée.');
      const d = snap.data();
      if (d.status !== 'open') throw new Error('Trop tard : un autre joueur vient de l\'acheter !');
      tx.update(ref, { status: 'sold', buyer: this.user.uid, buyerName: this.user.name, soldAt: Date.now() });
      return d;
    });
    this.engine.receiveBoughtHorse(data.horse, data.price, data.sellerName || 'un joueur');
  }
}
