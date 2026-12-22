// Amis & cadeaux entre joueurs (Firestore)
import {
  doc,
  getDoc,
  setDoc,
  deleteDoc,
  addDoc,
  collection,
  query,
  where,
  onSnapshot,
  writeBatch,
  runTransaction
} from 'https://www.gstatic.com/firebasejs/11.1.0/firebase-firestore.js';
import { db } from './firebase-config.js';
import { stableNameToEmail } from './auth.js';

function nameToSlug(name) {
  return stableNameToEmail(name).replace(/@.*$/, '');
}

export class SocialService {
  constructor(engine) {
    this.engine = engine;
    this.user = null; // { uid, name }
    this.friends = []; // { uid, name, since }
    this.incoming = []; // demandes reçues
    this.outgoing = []; // demandes envoyées
    this.unsubs = [];
    this.listeners = new Set();
    this.claiming = new Set();
    this.fullStableWarned = new Set();
    this.pendingGifts = [];
  }

  subscribe(fn) {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  emit() {
    for (const fn of this.listeners) fn();
  }

  async start(user) {
    this.stop();
    const session = (this.session = {});
    // L'adresse de connexion contient déjà le nom d'écurie normalisé (unique)
    const slug = (user.email || '').split('@')[0] || nameToSlug(user.displayName || '');
    const name = (user.displayName || '').trim() || slug;
    this.user = { uid: user.uid, name: name.slice(0, 40) || 'Écurie' };

    // S'inscrire dans l'annuaire pour que les amis puissent nous trouver
    if (slug) {
      try {
        await setDoc(doc(db, 'playerNames', slug), { uid: user.uid, name: this.user.name });
      } catch (err) {
        console.warn('Annuaire indisponible :', err?.message || err);
      }
    }

    // Une autre connexion a pu démarrer pendant l'attente
    if (this.session !== session) return;

    const uid = user.uid;
    const onErr = (err) => console.warn('Amis :', err?.message || err);

    this.unsubs.push(onSnapshot(collection(db, 'friends', uid, 'list'), (snap) => {
      this.friends = snap.docs
        .map((d) => ({ uid: d.id, ...d.data() }))
        .sort((a, b) => a.name.localeCompare(b.name, 'fr'));
      this.emit();
    }, onErr));

    this.unsubs.push(onSnapshot(query(collection(db, 'friendRequests'), where('to', '==', uid)), (snap) => {
      this.incoming = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.emit();
    }, onErr));

    this.unsubs.push(onSnapshot(query(collection(db, 'friendRequests'), where('from', '==', uid)), (snap) => {
      this.outgoing = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.emit();
    }, onErr));

    this.unsubs.push(onSnapshot(query(collection(db, 'gifts'), where('to', '==', uid)), (snap) => {
      this.pendingGifts = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
      this.claimGifts();
    }, onErr));
  }

  stop() {
    this.session = null;
    this.unsubs.forEach((u) => u());
    this.unsubs = [];
    this.user = null;
    this.friends = [];
    this.incoming = [];
    this.outgoing = [];
    this.pendingGifts = [];
    this.emit();
  }

  isFriend(uid) {
    return this.friends.some((f) => f.uid === uid);
  }

  // ---- Demandes d'ami ----

  async sendFriendRequest(stableName) {
    if (!this.user) throw new Error('Vous devez être connecté(e).');
    const slug = nameToSlug(stableName || '');
    if (!slug) throw new Error('Saisissez le nom d\'écurie de votre ami(e).');

    const snap = await getDoc(doc(db, 'playerNames', slug));
    if (!snap.exists()) throw new Error(`Aucune écurie ne s'appelle « ${stableName.trim()} ».`);
    const target = snap.data();

    if (target.uid === this.user.uid) throw new Error('C\'est votre propre écurie ! 😄');
    if (this.isFriend(target.uid)) throw new Error(`${target.name} fait déjà partie de vos amis.`);
    if (this.outgoing.some((r) => r.to === target.uid)) throw new Error(`Vous avez déjà envoyé une demande à ${target.name}.`);

    // Si cette personne nous a déjà invité(e), on accepte directement
    const reverse = this.incoming.find((r) => r.from === target.uid);
    if (reverse) {
      await this.acceptRequest(reverse);
      return { accepted: true, name: target.name };
    }

    await setDoc(doc(db, 'friendRequests', `${this.user.uid}_${target.uid}`), {
      from: this.user.uid,
      fromName: this.user.name,
      to: target.uid,
      toName: target.name,
      createdAt: Date.now()
    });
    return { accepted: false, name: target.name };
  }

  async acceptRequest(req) {
    const now = Date.now();
    const batch = writeBatch(db);
    batch.set(doc(db, 'friends', this.user.uid, 'list', req.from), { name: req.fromName, since: now });
    batch.set(doc(db, 'friends', req.from, 'list', this.user.uid), { name: this.user.name, since: now });
    batch.delete(doc(db, 'friendRequests', req.id));
    await batch.commit();
  }

  async declineRequest(req) {
    await deleteDoc(doc(db, 'friendRequests', req.id));
  }

  async removeFriend(friendUid) {
    const batch = writeBatch(db);
    batch.delete(doc(db, 'friends', this.user.uid, 'list', friendUid));
    batch.delete(doc(db, 'friends', friendUid, 'list', this.user.uid));
    await batch.commit();
  }

  // ---- Cadeaux ----

  async sendCoins(friend, amount) {
    const n = Math.floor(Number(amount));
    if (!Number.isFinite(n) || n < 1) throw new Error('Choisissez un montant d\'au moins 1 Écu.');
    if (n > this.engine.state.coins) throw new Error('Vous n\'avez pas assez d\'Écus.');
    if (n > 100000) throw new Error('Le montant maximum est de 100 000 Écus.');

    await addDoc(collection(db, 'gifts'), {
      from: this.user.uid,
      fromName: this.user.name,
      to: friend.uid,
      type: 'coins',
      amount: n,
      horse: null,
      createdAt: Date.now()
    });
    this.engine.spendGiftCoins(n, friend.name);
  }

  async sendHorse(friend, horseId) {
    const problem = this.engine.checkHorseGift(horseId);
    if (problem) throw new Error(problem);
    const horse = this.engine.exportHorseForGift(horseId);

    await addDoc(collection(db, 'gifts'), {
      from: this.user.uid,
      fromName: this.user.name,
      to: friend.uid,
      type: 'horse',
      amount: 0,
      horse,
      createdAt: Date.now()
    });
    this.engine.removeGiftedHorse(horseId, friend.name);
  }

  // Récupère les cadeaux reçus (une seule fois chacun, même avec plusieurs onglets ouverts)
  async claimGifts() {
    for (const gift of this.pendingGifts) {
      if (this.claiming.has(gift.id)) continue;

      if (gift.type === 'horse' && !this.engine.canReceiveHorse()) {
        if (!this.fullStableWarned.has(gift.id)) {
          this.fullStableWarned.add(gift.id);
          this.engine.notify('toast', `🎁 ${gift.fromName} vous offre un cheval, mais votre écurie est pleine ! Libérez un box pour l'accueillir.`);
        }
        continue;
      }

      this.claiming.add(gift.id);
      try {
        const ref = doc(db, 'gifts', gift.id);
        const data = await runTransaction(db, async (tx) => {
          const snap = await tx.get(ref);
          if (!snap.exists()) return null;
          const giftData = snap.data();
          tx.delete(ref);
          return giftData;
        });
        if (data) {
          if (data.type === 'coins') this.engine.receiveGiftCoins(data.amount, data.fromName);
          else if (data.type === 'horse' && data.horse) this.engine.receiveGiftHorse(data.horse, data.fromName);
        }
      } catch (err) {
        console.warn('Cadeau non récupéré :', err?.message || err);
        this.claiming.delete(gift.id);
      }
    }
  }

  // À appeler quand un box se libère, pour accueillir un cheval en attente
  retryPendingGifts() {
    if (this.pendingGifts.length) this.claimGifts();
  }
}
