import { COATS, COMPETITIONS, UPGRADES, MARE_NAMES, STALLION_NAMES } from './data.js';
import { GameEngine, horseFullName, MARKET_REFRESH_COST, FOALING_REST_DAYS, REST_COST } from './engine.js';
import { MAX_LISTINGS_PER_PLAYER, MAX_LISTING_PRICE } from './marketplace.js';
import { ShowJumpingGame } from './cso.js';
import { LOCI, visibleLoci, alleleLabel, horseCoatName, isGrey, greyStage, GREY_MAX } from './genetics.js';

// Génotype lisible, ex. « E/e · A/a » avec info-bulle par gène
function genotypeHtml(genes) {
  if (!genes) return '';
  return visibleLoci(genes).map((k) => {
    const pair = genes[k];
    const mutant = pair.includes(LOCI[k].alleles[0]) && !LOCI[k].always;
    return `<span class="gene-pill${mutant ? ' gene-pill-dilution' : ''}" data-tooltip="${LOCI[k].name}" tabindex="0">${alleleLabel(k, pair[0])}/${alleleLabel(k, pair[1])}</span>`;
  }).join('');
}

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

export class UIController {
  constructor(engine, renderer) {
    this.engine = engine;
    this.renderer = renderer;
    this.watchTouches();
    this.setupTooltipLongPress();
    this.activeTab = 'herd';
    this.selectedMareId = null;
    this.selectedStallionId = null;
    this.selectedCompHorseId = null;

    this.bindStaticEvents();
  }

  bindStaticEvents() {
    // Speed buttons
    document.querySelectorAll('.speed-btn').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.speed-btn').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.engine.state.speed = Number(btn.dataset.speed);
      });
    });

    // View switcher
    const btnPasture = document.getElementById('view-pasture');
    const btnStables = document.getElementById('view-stables');
    btnPasture.addEventListener('click', () => {
      btnPasture.classList.add('active');
      btnStables.classList.remove('active');
      this.renderer.setView('pasture');
    });
    btnStables.addEventListener('click', () => {
      btnStables.classList.add('active');
      btnPasture.classList.remove('active');
      this.renderer.setView('stables');
    });

    // Care all
    document.getElementById('btn-care-all').addEventListener('click', () => {
      this.engine.careAll();
    });

    // Repos pour tous
    document.getElementById('btn-rest-all').addEventListener('click', () => {
      this.engine.restAll();
    });

    // Brosser tout le monde
    document.getElementById('btn-groom-all').addEventListener('click', () => {
      this.engine.groomAll();
    });

    // Reset
    document.getElementById('btn-reset').addEventListener('click', () => {
      this.confirmModal({
        icon: '🌸',
        title: 'Nouvelle partie ?',
        message: 'Tous vos chevaux, vos Écus et vos rubans seront perdus. Voulez-vous vraiment recommencer ?',
        confirmLabel: 'Recommencer',
        cancelLabel: 'Garder ma partie',
        danger: true
      }).then((ok) => {
        if (!ok) return;
        this.engine.reset();
        this.showToast('🌸 Nouvelle aventure commencée !');
      });
    });

    // Tabs
    document.querySelectorAll('.dock-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        document.querySelectorAll('.dock-tab').forEach(t => t.classList.remove('active'));
        document.querySelectorAll('.tab-pane').forEach(p => p.classList.remove('active'));
        tab.classList.add('active');
        this.activeTab = tab.dataset.tab;
        document.getElementById(`tab-${this.activeTab}`).classList.add('active');
        this.renderActiveTab();
      });
    });

    // Astuce déjà comprise lors d'une visite précédente
    try {
      if (localStorage.getItem('rhiannon-hint-seen')) document.querySelector('.canvas-hint')?.classList.add('hidden');
    } catch (e) { /* stockage indisponible */ }

    // Canvas click
    const canvas = this.renderer.canvas;
    canvas.addEventListener('click', (e) => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = canvas.width / rect.width;
      const scaleY = canvas.height / rect.height;
      const cx = (e.clientX - rect.left) * scaleX;
      const cy = (e.clientY - rect.top) * scaleY;
      const horseId = this.renderer.findHorseAt(cx, cy);
      if (horseId) {
        this.hideCanvasHint();
        this.engine.state.selectedHorseId = horseId;
        this.renderInspector();
        this.renderActiveTab();
      }
    });
  }

  // L'astuce « Cliquez sur un cheval… » disparaît dès qu'on a cliqué une fois sur un cheval
  hideCanvasHint() {
    document.querySelector('.canvas-hint')?.classList.add('hidden');
    try { localStorage.setItem('rhiannon-hint-seen', '1'); } catch (e) { /* stockage indisponible */ }
  }

  // Modale aux couleurs du jeu (remplace confirm()).
  // Options utiles :
  //   bodyHtml   : contenu supplémentaire (champs de formulaire...)
  //   getValue   : (card) => ({ value }) ou ({ error }) pour lire le formulaire
  //   onConfirm  : async (value) => ... ; une erreur levée s'affiche dans la modale
  // Renvoie une promesse : la valeur (ou true) si confirmé, false sinon.
  confirmModal({
    icon = '🌸', title, message = '', bodyHtml = '',
    confirmLabel = 'Confirmer', cancelLabel = 'Annuler', danger = false,
    getValue = null, onConfirm = null
  }) {
    if (this._modalClose) this._modalClose(false);

    const overlay = document.createElement('div');
    overlay.className = 'modal-overlay';
    overlay.innerHTML = `
      <div class="modal-card" role="alertdialog" aria-modal="true" aria-labelledby="modal-title" aria-describedby="modal-message">
        <div class="modal-icon">${icon}</div>
        <h3 class="modal-title" id="modal-title"></h3>
        ${message ? `<p class="modal-message" id="modal-message">${message}</p>` : ''}
        ${bodyHtml ? `<div class="modal-body">${bodyHtml}</div>` : ''}
        <p class="modal-error hidden" role="alert"></p>
        <div class="modal-actions">
          <button type="button" class="modal-btn modal-btn-cancel"></button>
          <button type="button" class="modal-btn ${danger ? 'modal-btn-danger' : 'modal-btn-confirm'}"></button>
        </div>
      </div>
    `;
    const card = overlay.querySelector('.modal-card');
    overlay.querySelector('.modal-title').textContent = title;
    const errorEl = overlay.querySelector('.modal-error');
    const [btnCancel, btnOk] = overlay.querySelectorAll('.modal-btn');
    btnCancel.textContent = cancelLabel;
    btnOk.textContent = confirmLabel;

    const previousFocus = document.activeElement;
    document.body.appendChild(overlay);
    requestAnimationFrame(() => overlay.classList.add('open'));

    return new Promise((resolve) => {
      let busy = false;
      const showError = (msg) => {
        errorEl.textContent = msg;
        errorEl.classList.remove('hidden');
      };
      const close = (result) => {
        this._modalClose = null;
        document.removeEventListener('keydown', onKey, true);
        overlay.classList.remove('open');
        overlay.classList.add('closing');
        setTimeout(() => overlay.remove(), 180);
        if (previousFocus && previousFocus.focus && document.contains(previousFocus)) previousFocus.focus();
        resolve(result);
      };
      const confirm = async () => {
        if (busy) return;
        let value = true;
        if (getValue) {
          const r = getValue(card);
          if (r.error) { showError(r.error); return; }
          value = r.value;
        }
        if (onConfirm) {
          busy = true;
          btnOk.disabled = btnCancel.disabled = true;
          const label = btnOk.textContent;
          btnOk.textContent = '…';
          try {
            await onConfirm(value);
          } catch (err) {
            busy = false;
            btnOk.disabled = btnCancel.disabled = false;
            btnOk.textContent = label;
            showError(err?.message || 'Une erreur est survenue. Réessayez.');
            return;
          }
        }
        close(value);
      };
      const onKey = (e) => {
        if (busy) return;
        if (e.key === 'Escape') { e.preventDefault(); close(false); }
        else if (e.key === 'Enter' && e.target.matches?.('.modal-card input')) { e.preventDefault(); confirm(); }
        else if (e.key === 'Tab') {
          // Garder le focus dans la modale
          const items = [...card.querySelectorAll('input, select, button:not(:disabled)')];
          if (!items.length) return;
          const idx = items.indexOf(document.activeElement);
          e.preventDefault();
          const next = e.shiftKey ? (idx <= 0 ? items.length - 1 : idx - 1) : (idx + 1) % items.length;
          items[next].focus();
        }
      };
      this._modalClose = close;
      btnCancel.addEventListener('click', () => { if (!busy) close(false); });
      btnOk.addEventListener('click', confirm);
      overlay.addEventListener('click', (e) => { if (e.target === overlay && !busy) close(false); });
      document.addEventListener('keydown', onKey, true);
      card.addEventListener('input', () => errorEl.classList.add('hidden'));
      // Focus : premier champ s'il y en a un ; sinon « Annuler » pour une action irréversible
      const firstField = card.querySelector('input, select');
      (firstField || (danger ? btnCancel : btnOk)).focus();
    });
  }

  // ---- Info-bulles sur téléphone ----
  // Un appui long (0,45 s) sur un élément à info-bulle l'affiche, sans déclencher le bouton.
  setupTooltipLongPress() {
    let timer = null;
    let shownOn = null;
    let suppressClick = false;
    const hide = () => {
      document.querySelectorAll('.tooltip-visible').forEach((el) => el.classList.remove('tooltip-visible'));
    };
    document.addEventListener('touchstart', (e) => {
      const el = e.target.closest?.('[data-tooltip]');
      clearTimeout(timer);
      hide();
      suppressClick = false;
      if (!el) return;
      timer = setTimeout(() => {
        el.classList.add('tooltip-visible');
        shownOn = el;
        suppressClick = true;
        clearTimeout(this._tooltipHide);
        this._tooltipHide = setTimeout(hide, 2200);
      }, 450);
    }, { passive: true });
    ['touchend', 'touchcancel', 'touchmove'].forEach((ev) => document.addEventListener(ev, () => clearTimeout(timer), { passive: true }));
    // Après un appui long, le « clic » qui suit est ignoré (on voulait juste lire l'info-bulle)
    document.addEventListener('click', (e) => {
      if (suppressClick && shownOn && shownOn.contains(e.target)) {
        e.preventDefault();
        e.stopPropagation();
      }
      suppressClick = false;
    }, true);
    // Pas de menu « copier/partager » d'iOS sur un appui long
    document.addEventListener('contextmenu', (e) => {
      if (e.target.closest?.('[data-tooltip]')) e.preventDefault();
    });
  }

  // ---- Mobile : ne pas redessiner sous le doigt ----
  // Sur iPhone, si un bouton est remplacé entre le moment où l'on pose le doigt
  // et celui où on le lève, l'appui est perdu. On suit donc les appuis en cours.
  watchTouches() {
    this._pressing = false;
    this._deferred = false;
    const down = () => {
      this._pressing = true;
      clearTimeout(this._releaseTimer);
    };
    const up = () => {
      clearTimeout(this._releaseTimer);
      // On attend que le « click » du navigateur soit passé avant de redessiner
      this._releaseTimer = setTimeout(() => {
        this._pressing = false;
        if (this._deferred) {
          this._deferred = false;
          this.periodicRefresh();
        }
      }, 450);
    };
    const opts = { capture: true, passive: true };
    ['pointerdown', 'touchstart', 'mousedown'].forEach((ev) => document.addEventListener(ev, down, opts));
    ['pointerup', 'pointercancel', 'touchend', 'touchcancel', 'mouseup'].forEach((ev) => document.addEventListener(ev, up, opts));
  }

  // Rafraîchissement automatique (jauges, fiche, onglet ouvert) toutes les demi-secondes.
  // Pendant un appui, il est reporté : les boutons restent en place sous le doigt.
  periodicRefresh() {
    if (this._pressing) {
      this._deferred = true;
      return;
    }
    this.renderHUD();
    this.renderInspector();
    if (this.activeTab === 'herd' || this.activeTab === 'breeding') {
      this.renderActiveTab();
    }
  }

  // Remplace le contenu seulement s'il a changé : sinon les boutons seraient
  // recréés toutes les demi-secondes et un clic pourrait se perdre.
  setHtml(el, html) {
    if (el._lastHtml === html) return false;
    el._lastHtml = html;
    el.innerHTML = html;
    return true;
  }

  renderAll() {
    this.renderHUD();
    this.renderInspector();
    this.renderActiveTab();
  }

  renderHUD() {
    const s = this.engine.state;
    document.getElementById('hud-coins').textContent = Math.floor(s.coins);
    document.getElementById('hud-ribbons').textContent = s.ribbons;
    document.getElementById('hud-capacity').textContent = `${s.horses.length} / ${s.maxBoxes}`;
    document.getElementById('hud-day').textContent = `Jour ${s.day}`;

    const hrs = Math.floor(s.timeMinutes / 60).toString().padStart(2, '0');
    const mins = Math.floor(s.timeMinutes % 60).toString().padStart(2, '0');
    document.getElementById('hud-clock').textContent = `${hrs}:${mins}`;

    const isNight = s.timeMinutes < 360 || s.timeMinutes >= 1230;
    document.getElementById('hud-time-icon').textContent = isNight ? '🌙' : '☀️';

    const pregnantCount = s.horses.filter(h => h.pregnant).length;
    const badge = document.getElementById('badge-pregnant');
    if (pregnantCount > 0) {
      badge.textContent = pregnantCount;
      badge.classList.remove('hidden');
    } else {
      badge.classList.add('hidden');
    }
  }

  renderInspector() {
    const s = this.engine.state;
    const horse = this.engine.getHorse(s.selectedHorseId);
    const emptyEl = document.getElementById('inspector-empty');
    const contentEl = document.getElementById('inspector-content');

    if (!horse) {
      emptyEl.classList.remove('hidden');
      contentEl.classList.add('hidden');
      return;
    }

    emptyEl.classList.add('hidden');
    contentEl.classList.remove('hidden');
    const coat = COATS[horse.coatId] || COATS.alezan;
    const ageLabel = horse.isFoal ? `Poulain (${Math.floor(horse.ageProgress)}%)` : 'Adulte';
    const sellPrice = this.engine.getHorseValue(horse);

    if (!this.setHtml(contentEl, `
      <div class="horse-header-card">
        <div class="horse-avatar-badge" style="background: ${coat.body}; color: #fff;">
          ${horse.isFoal ? '🍼' : '🐴'}
        </div>
        <div>
          <div class="horse-title-row">
            <h3>${escapeHtml(horse.name)}${horse.affix ? ` <span class="affix-name">${escapeHtml(horse.affix)}</span>` : ''}</h3>
            ${horse.isFoal ? `<button class="rename-btn" id="btn-rename-horse" data-tooltip="Choisir le nom du poulain" aria-label="Choisir le nom du poulain">✏️</button>` : ''}
            <span class="rarity-tag rarity-${coat.rarity}">${coat.rarity}</span>
          </div>
          <div class="horse-meta">${horse.gender} • ${ageLabel}</div>
          <div class="horse-meta">Robe : ${horseCoatName(horse)} • ${horse.marking}</div>
          <div class="horse-meta genes-row" title="${escapeHtml(coat.desc || '')}">🧬 ${genotypeHtml(horse.genes)}</div>
          ${isGrey(horse.genes) ? `<div class="horse-meta grey-row" data-tooltip="Le gène Gris fait blanchir la robe avec l'âge">🤍 ${greyStage(horse.greyLevel || 0).name} <span class="grey-bar"><span style="width:${Math.round(Math.min(100, (horse.greyLevel || 0) / GREY_MAX * 100))}%"></span></span></div>` : ''}
        </div>
      </div>

      ${horse.pregnant ? `
        <div class="pedigree-box" style="margin-bottom: 10px; background: #fce7f3;">
          💕 <strong>Gestation en cours :</strong> ${Math.floor(horse.gestationProgress)}%
        </div>
      ` : ''}

      <div class="gauges-list">
        ${this.renderGauge('🥕 Faim', horse.hunger, 'fill-hunger')}
        ${this.renderGauge('⚡ Énergie', horse.energy, 'fill-energy')}
        ${this.renderGauge('💖 Bonheur', horse.happiness, 'fill-happiness')}
        ${this.renderGauge('✨ Propreté', horse.cleanliness, 'fill-clean')}
      </div>

      <div class="stats-grid">
        <div class="mini-stat"><span>🌸 Élégance</span><strong>${horse.stats.elegance}</strong></div>
        <div class="mini-stat"><span>💨 Vitesse</span><strong>${horse.stats.speed}</strong></div>
        <div class="mini-stat"><span>🤍 Douceur</span><strong>${horse.stats.gentleness}</strong></div>
        <div class="mini-stat"><span>🛡️ Endurance</span><strong>${horse.stats.stamina}</strong></div>
      </div>

      <div class="care-actions">
        <button class="action-btn" data-care="feed">🥕 Nourrir (5 🪙)</button>
        <button class="action-btn" data-care="pet">💖 Caresser</button>
        <button class="action-btn" data-care="clean">✨ Brosser</button>
        <button class="action-btn" data-care="rest">💤 Repos (${REST_COST} 🪙)</button>
        ${horse.lastTrainingDay === this.engine.state.day
          ? `<button class="action-btn" disabled style="grid-column: span 2;">🌟 Déjà entraîné(e) aujourd'hui</button>`
          : `<button class="action-btn" data-care="train" style="grid-column: span 2;" data-tooltip="Une séance par jour">🌟 Entraîner (+2 stats)</button>`}
      </div>

      <div class="pedigree-box" style="margin-bottom: 10px;">
        <strong>Pedigree :</strong> ${horse.parents ? `${horse.parents.motherName} × ${horse.parents.fatherName}` : 'Lignée Fondatrice'}
        <br/>🎀 Rubans : ${horse.ribbons}
      </div>

      <div class="sell-row">
        <button class="btn-danger-soft" id="btn-sell-horse" data-tooltip="Vente immédiate au prix du haras">
          🪙 Vendre (${sellPrice} Écus)
        </button>
        <button class="btn-soft" id="btn-list-horse" data-tooltip="Fixez votre prix : les autres joueurs pourront l'acheter" data-tooltip-align="right">
          🌍 Vendre aux joueurs
        </button>
      </div>
    `)) return;

    contentEl.querySelector('#btn-rename-horse')?.addEventListener('click', () => {
      this.promptFoalName(horse.id, false);
    });

    contentEl.querySelectorAll('[data-care]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.engine.careHorse(horse.id, btn.dataset.care);
      });
    });

    document.getElementById('btn-list-horse').addEventListener('click', () => this.openListHorse(horse));

    document.getElementById('btn-sell-horse').addEventListener('click', () => {
      this.confirmModal({
        icon: '🪙',
        title: `Vendre ${horseFullName(horse)} ?`,
        message: `${escapeHtml(horseFullName(horse))} quittera votre écurie pour rejoindre une nouvelle famille. Vous recevrez <strong>${sellPrice} Écus</strong>.`,
        confirmLabel: `Vendre 🪙`,
        cancelLabel: 'Garder',
        danger: true
      }).then((ok) => {
        if (ok) this.engine.sellHorse(horse.id);
      });
    });
  }

  renderGauge(label, value, cls) {
    const pct = Math.round(value);
    return `
      <div class="gauge-item">
        <label><span>${label}</span><span>${pct}%</span></label>
        <div class="progress-track"><div class="progress-fill ${cls}" style="width: ${pct}%"></div></div>
      </div>
    `;
  }

  renderActiveTab() {
    // Ne pas redessiner l'onglet pendant qu'un menu déroulant est ouvert :
    // le redessin le refermerait aussitôt.
    const focused = document.activeElement;
    if (focused && focused.tagName === 'SELECT' && focused.closest('.tab-pane.active')) return;

    if (this.activeTab === 'herd') this.renderHerdTab();
    else if (this.activeTab === 'breeding') this.renderBreedingTab();
    else if (this.activeTab === 'competitions') this.renderCompetitionsTab();
    else if (this.activeTab === 'market') this.renderMarketTab();
    else if (this.activeTab === 'friends') this.renderFriendsTab();
  }

  // Naissance d'un poulain O/O (Frame overo létal)
  showLethalBirth({ mareName, fatherName }) {
    const show = () => this.confirmModal({
      icon: '🕊️',
      title: 'Un poulain non viable',
      message: `Le poulain de ${escapeHtml(mareName)} et ${escapeHtml(fatherName)} est né tout blanc et n'a pas survécu. ` +
        `Ses deux parents lui ont transmis l'allèle <strong>Frame overo (O)</strong> : en O/O, c'est le syndrome du poulain blanc létal (OLWS). ` +
        `Pour l'éviter, ne croisez jamais deux porteurs O/n.`,
      confirmLabel: 'J\'ai compris',
      cancelLabel: 'Fermer'
    });
    if (this._modalClose) setTimeout(() => this.showLethalBirth({ mareName, fatherName }), 900);
    else show();
  }

  // ---- Marché entre joueurs ----

  setMarketplace(market) {
    this.market = market;
    market.subscribe(() => {
      if (this.activeTab === 'market') this.renderMarketTab();
    });
  }

  listingCardHtml(l, mine) {
    const h = this.market.displayHorse(l);
    const coat = COATS[h.coatId] || COATS.alezan;
    const age = h.isFoal ? 'Poulain' : 'Adulte';
    return `
      <div class="entity-card listing-card${mine ? ' listing-mine' : ''}">
        <div style="display:flex; justify-content:space-between; align-items:center; gap:6px;">
          <strong>${h.gender === 'Jument' ? '♀' : '♂'} ${escapeHtml(horseFullName(h))}</strong>
          <span class="rarity-tag rarity-${coat.rarity}">${coat.rarity}</span>
        </div>
        <div style="font-size:0.82rem; color:var(--text-muted); font-weight:700;">${age} • ${escapeHtml(horseCoatName(h))}${h.pregnant ? ' • 💕 pleine' : ''}</div>
        <div class="genes-row" title="${escapeHtml(coat.desc || '')}">🧬 ${genotypeHtml(h.genes)}</div>
        <div style="font-size:0.78rem; font-weight:700;">🌸 ${h.stats.elegance} • 💨 ${h.stats.speed} • 🤍 ${h.stats.gentleness} • 🛡️ ${h.stats.stamina}${h.ribbons ? ` • 🎀 ${h.ribbons}` : ''}</div>
        <div class="listing-seller">${mine ? '🏷️ Votre annonce' : `🏡 Vendu par ${escapeHtml(l.sellerName)}`}</div>
        ${mine
          ? `<button class="btn-danger-soft" data-cancel-listing="${escapeHtml(l.id)}">Retirer (${l.price} 🪙)</button>`
          : `<button class="btn-primary" data-buy-listing="${escapeHtml(l.id)}">Acheter (${l.price} 🪙)</button>`}
      </div>
    `;
  }

  playersMarketHtml() {
    const m = this.market;
    if (!m || !m.user) return '';
    const mine = m.mine.filter((l) => l.status === 'open');
    const others = m.listings.filter((l) => l.seller !== m.user.uid);
    return `
      <div class="players-market">
        <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px; gap:8px; flex-wrap:wrap;">
          <h4 style="color:var(--pink-deep);">🌍 Marché des joueurs</h4>
          <span class="friends-hint" style="margin:0;">Pour vendre : ouvrez la fiche d'un cheval → « 🌍 Vendre aux joueurs »</span>
        </div>
        ${mine.length ? `
          <h5 class="market-subtitle">Mes annonces (${mine.length}/${MAX_LISTINGS_PER_PLAYER})</h5>
          <div class="cards-grid" style="margin-bottom:14px;">${mine.map((l) => this.listingCardHtml(l, true)).join('')}</div>
        ` : ''}
        <h5 class="market-subtitle">Chevaux proposés par les autres joueurs</h5>
        ${others.length
          ? `<div class="cards-grid">${others.map((l) => this.listingCardHtml(l, false)).join('')}</div>`
          : `<div class="friends-empty" style="padding:20px;">Aucun cheval en vente pour l'instant. Soyez le premier à en proposer un !</div>`}
      </div>
    `;
  }

  bindPlayersMarket(el) {
    const m = this.market;
    if (!m) return;
    el.querySelectorAll('[data-buy-listing]').forEach((btn) => btn.addEventListener('click', () => {
      const l = m.listings.find((x) => x.id === btn.dataset.buyListing);
      if (!l) return;
      const h = m.displayHorse(l);
      this.confirmModal({
        icon: '🛍️',
        title: `Acheter ${horseFullName(h)} ?`,
        message: `${escapeHtml(horseFullName(h))} (${escapeHtml(horseCoatName(h))}) est vendu par <strong>${escapeHtml(l.sellerName)}</strong> pour <strong>${l.price} Écus</strong>. Vous avez ${Math.floor(this.engine.state.coins)} Écus.`,
        confirmLabel: `Acheter (${l.price} 🪙)`,
        cancelLabel: 'Annuler',
        onConfirm: () => m.buy(l.id)
      });
    }));
    el.querySelectorAll('[data-cancel-listing]').forEach((btn) => btn.addEventListener('click', () => {
      const l = m.mine.find((x) => x.id === btn.dataset.cancelListing);
      if (!l) return;
      this.confirmModal({
        icon: '🏡',
        title: `Retirer ${l.horse?.name || 'ce cheval'} de la vente ?`,
        message: 'Le cheval reviendra dans votre écurie.',
        confirmLabel: 'Retirer',
        cancelLabel: 'Laisser en vente',
        onConfirm: () => m.cancelListing(l.id)
      });
    }));
  }

  openListHorse(horse) {
    const m = this.market;
    if (!m || !m.user) {
      this.showToast('🌍 Le marché des joueurs n\'est pas disponible pour le moment.');
      return;
    }
    const suggested = this.engine.getHorseValue(horse);
    this.confirmModal({
      icon: '🌍',
      title: `Vendre ${horseFullName(horse)} aux joueurs`,
      message: `Fixez librement votre prix. ${escapeHtml(horseFullName(horse))} quittera votre écurie et sera visible par tous les joueurs. ` +
        `Vous serez payé dès qu'il sera acheté, même si vous n'êtes pas connecté. Vous pouvez retirer l'annonce tant qu'il n'est pas vendu.`,
      bodyHtml: `
        <label class="modal-label">Prix de vente (le haras vous en donnerait ${suggested} Écus)</label>
        <input class="select-input modal-input" type="number" min="1" max="${MAX_LISTING_PRICE}" step="1" inputmode="numeric" value="${suggested}" />
        <div class="modal-chips">
          ${[1, 1.5, 2, 3].map((f) => `<button type="button" class="modal-chip" data-price="${Math.round(suggested * f)}">${Math.round(suggested * f)} 🪙</button>`).join('')}
        </div>
      `,
      confirmLabel: 'Mettre en vente 🌍',
      getValue: (card) => {
        const p = Math.floor(Number(card.querySelector('.modal-input').value));
        if (!Number.isFinite(p) || p < 1) return { error: 'Choisissez un prix d\'au moins 1 Écu.' };
        if (p > MAX_LISTING_PRICE) return { error: 'Le prix maximum est de 1 000 000 Écus.' };
        return { value: p };
      },
      onConfirm: (price) => m.listHorse(horse.id, price)
    });
    const card = document.querySelector('.modal-overlay:last-child .modal-card');
    card?.querySelectorAll('[data-price]').forEach((chip) => chip.addEventListener('click', () => {
      const input = card.querySelector('.modal-input');
      input.value = chip.dataset.price;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }));
  }

  // ---- Affixe d'élevage ----
  openAffixModal() {
    const current = this.engine.state.affix || '';
    this.confirmModal({
      icon: '🏷️',
      title: current ? 'Modifier mon affixe' : 'Choisir mon affixe',
      message: 'L\'affixe se place après le nom des poulains nés dans votre élevage, par exemple « Pivoine <em>des Lilas</em> ». Laissez vide pour ne plus en mettre.',
      bodyHtml: `
        <input class="select-input modal-input" type="text" maxlength="24" value="${escapeHtml(current)}" placeholder="ex. des Lilas, du Soleil, d’Avalon" />
        <p class="affix-preview"></p>
      `,
      confirmLabel: 'Enregistrer',
      getValue: (card) => {
        const raw = card.querySelector('.modal-input').value;
        const clean = raw.trim() ? raw.replace(/[<>&"`]/g, '').replace(/'/g, '’').replace(/\s+/g, ' ').trim() : '';
        if (clean && (clean.length < 2 || clean.length > 24)) return { error: 'L\'affixe doit faire entre 2 et 24 caractères.' };
        return { value: clean || '' };
      }
    }).then((affix) => {
      if (affix === false || affix === undefined) return;
      affix = affix === true ? '' : affix;
      if (affix === current) return;
      // Chevaux déjà nés chez nous : faut-il leur donner aussi le nouvel affixe ?
      const born = this.engine.homeBredHorses().filter((h) => (h.affix || '') !== affix);
      if (!born.length) {
        this.engine.setAffix(affix, []);
        this.showToast(affix ? `🏷️ Affixe enregistré : « ${affix} »` : '🏷️ Affixe retiré');
        return;
      }
      const list = born.slice(0, 6).map((h) => escapeHtml(h.name)).join(', ') + (born.length > 6 ? '…' : '');
      setTimeout(() => this.confirmModal({
        icon: '🐴',
        title: affix ? 'Et vos chevaux déjà nés ?' : 'Retirer l\'affixe existant ?',
        message: affix
          ? `${born.length} cheval${born.length > 1 ? 'aux sont nés' : ' est né'} dans votre élevage (${list}). Voulez-vous ${born.length > 1 ? 'leur' : 'lui'} donner aussi l'affixe « ${escapeHtml(affix)} » ?`
          : `Voulez-vous aussi retirer l'affixe des ${born.length} cheva${born.length > 1 ? 'ux' : 'l'} déjà né${born.length > 1 ? 's' : ''} chez vous (${list}) ?`,
        confirmLabel: affix ? 'Oui, à tous' : 'Oui, le retirer',
        cancelLabel: 'Seulement les futurs poulains'
      }).then((all) => {
        this.engine.setAffix(affix, all ? born.map((h) => h.id) : []);
        this.showToast(affix ? `🏷️ Affixe enregistré : « ${affix} »` : '🏷️ Affixe retiré');
      }), 250);
    });
    // Aperçu en direct
    const card = document.querySelector('.modal-overlay:last-child .modal-card');
    const input = card?.querySelector('.modal-input');
    const preview = card?.querySelector('.affix-preview');
    const update = () => {
      const v = input.value.trim();
      preview.innerHTML = v ? `Aperçu : <strong>Pivoine ${escapeHtml(v.replace(/'/g, '’'))}</strong>` : 'Aucun affixe';
    };
    input?.addEventListener('input', update);
    update();
  }

  // ---- Nom des poulains ----

  // Ouvre la fenêtre pour nommer un poulain (à la naissance ou plus tard).
  // Si une autre fenêtre est ouverte, on attend qu'elle se ferme.
  promptFoalName(horseId, isBirth) {
    if (this._modalClose) {
      this.nameQueue = this.nameQueue || [];
      if (!this.nameQueue.some((q) => q.horseId === horseId)) this.nameQueue.push({ horseId, isBirth });
      clearTimeout(this._nameQueueTimer);
      this._nameQueueTimer = setTimeout(() => this.flushNameQueue(), 800);
      return;
    }
    const horse = this.engine.getHorse(horseId);
    if (!horse) return this.flushNameQueue();

    const pool = horse.gender === 'Jument' ? MARE_NAMES : STALLION_NAMES;
    const taken = new Set(this.engine.state.horses.map((h) => h.name));
    const ideas = pool.filter((n) => !taken.has(n)).sort(() => Math.random() - 0.5).slice(0, 4);
    const coat = COATS[horse.coatId] || COATS.alezan;
    const who = horse.gender === 'Jument' ? 'une pouliche' : 'un poulain';
    const parentsTxt = horse.parents
      ? ` ${horse.gender === 'Jument' ? 'Fille' : 'Fils'} de ${escapeHtml(horse.parents.motherName)} et ${escapeHtml(horse.parents.fatherName)}.`
      : '';

    this.confirmModal({
      icon: '🎀',
      title: isBirth ? `C'est ${who} !` : `Renommer ${horse.name}`,
      message: `${isBirth ? 'Une naissance dans votre haras !' : ''} Robe ${escapeHtml(horseCoatName(horse))}.${parentsTxt} Comment voulez-vous l'appeler ?`,
      bodyHtml: `
        <input class="select-input modal-input" type="text" maxlength="20" value="${escapeHtml(horse.name)}" placeholder="Nom du poulain" />
        ${horse.affix ? `<p class="affix-preview">Suivi de votre affixe : <strong>… ${escapeHtml(horse.affix)}</strong></p>` : ''}
        ${ideas.length ? `<div class="modal-chips">${ideas.map((n) => `<button type="button" class="modal-chip" data-name="${escapeHtml(n)}">${escapeHtml(n)}</button>`).join('')}</div>` : ''}
      `,
      confirmLabel: 'Choisir ce nom 🎀',
      cancelLabel: isBirth ? 'Plus tard' : 'Annuler',
      getValue: (card) => {
        const name = GameEngine.cleanHorseName(card.querySelector('.modal-input').value);
        if (!name) return { error: 'Le nom doit faire entre 2 et 20 caractères.' };
        return { value: name };
      },
      onConfirm: (name) => {
        this.engine.renameHorse(horseId, name);
        this.showToast(`🎀 Bienvenue à ${horseFullName({ ...horse, name })} !`);
      }
    }).then(() => this.flushNameQueue());

    const card = document.querySelector('.modal-overlay:last-child .modal-card');
    const input = card?.querySelector('.modal-input');
    input?.select();
    card?.querySelectorAll('[data-name]').forEach((chip) => chip.addEventListener('click', () => {
      input.value = chip.dataset.name;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }));
  }

  flushNameQueue() {
    if (!this.nameQueue?.length) return;
    if (this._modalClose) {
      clearTimeout(this._nameQueueTimer);
      this._nameQueueTimer = setTimeout(() => this.flushNameQueue(), 800);
      return;
    }
    const next = this.nameQueue.shift();
    setTimeout(() => this.promptFoalName(next.horseId, next.isBirth), 250);
  }

  // ---- Amis & cadeaux ----

  setSocial(social) {
    this.social = social;
    this.friendInput = '';
    this.friendFeedback = null; // { ok, text }
    social.subscribe(() => {
      const badge = document.getElementById('badge-friends');
      const n = social.incoming.length;
      if (badge) {
        badge.textContent = n;
        badge.classList.toggle('hidden', n === 0);
      }
      if (this.activeTab === 'friends') this.renderFriendsTab();
    });
  }

  renderFriendsTab() {
    const el = document.getElementById('tab-friends');
    const social = this.social;
    if (!el || !social) return;
    const fb = this.friendFeedback;
    const typing = document.activeElement?.id === 'friend-name';
    const dateFr = (t) => new Date(t).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' });

    if (!this.setHtml(el, `
      <div class="friends-layout">
        <div class="friends-side">
          <div class="breeding-box">
            <h4>💌 Inviter un ami</h4>
            <p class="friends-hint">Saisissez le nom de son écurie. Il recevra une demande d'ami à accepter.</p>
            <form id="friend-form" class="friend-form" autocomplete="off">
              <input id="friend-name" class="select-input" type="text" maxlength="40"
                     placeholder="Nom d'écurie de votre ami" value="${escapeHtml(this.friendInput)}" />
              <button type="submit" class="btn-primary">Envoyer</button>
            </form>
            ${fb ? `<p class="friend-feedback ${fb.ok ? 'ok' : 'err'}">${escapeHtml(fb.text)}</p>` : ''}
          </div>

          ${social.incoming.length ? `
            <div class="breeding-box">
              <h4>🌷 Demandes reçues</h4>
              ${social.incoming.map((r) => `
                <div class="friend-row">
                  <span class="friend-name">${escapeHtml(r.fromName)}</span>
                  <div class="friend-actions">
                    <button class="btn-primary btn-small" data-accept="${escapeHtml(r.id)}">Accepter</button>
                    <button class="btn-danger-soft" data-decline="${escapeHtml(r.id)}">Refuser</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}

          ${social.outgoing.length ? `
            <div class="breeding-box">
              <h4>⏳ Demandes envoyées</h4>
              ${social.outgoing.map((r) => `
                <div class="friend-row">
                  <span class="friend-name">${escapeHtml(r.toName)}</span>
                  <div class="friend-actions">
                    <span class="friend-pending">En attente</span>
                    <button class="btn-danger-soft" data-cancel="${escapeHtml(r.id)}">Annuler</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : ''}
        </div>

        <div class="friends-main">
          <h4 class="friends-title">🤝 Mes amis (${social.friends.length})</h4>
          ${social.friends.length ? `
            <div class="cards-grid">
              ${social.friends.map((f) => `
                <div class="entity-card friend-card">
                  <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
                    <strong style="font-size:1.05rem; color: var(--pink-deep);">🏡 ${escapeHtml(f.name)}</strong>
                    <button class="friend-remove" data-remove="${escapeHtml(f.uid)}" data-tooltip="Retirer de mes amis" data-tooltip-align="right" aria-label="Retirer de mes amis">✕</button>
                  </div>
                  <div style="font-size:0.8rem; color: var(--text-muted); font-weight:700;">Amis depuis le ${dateFr(f.since)}</div>
                  <div class="friend-gift-btns">
                    <button class="btn-primary btn-small" data-gift-coins="${escapeHtml(f.uid)}">🪙 Offrir des Écus</button>
                    <button class="btn-primary btn-small" data-gift-horse="${escapeHtml(f.uid)}">🐴 Offrir un cheval</button>
                  </div>
                </div>
              `).join('')}
            </div>
          ` : `
            <div class="friends-empty">
              <div style="font-size:2.2rem;">🌸</div>
              <p>Vous n'avez pas encore d'amis dans le jeu.<br>Invitez-en un avec le nom de son écurie !</p>
            </div>
          `}
        </div>
      </div>
    `)) return;

    const input = el.querySelector('#friend-name');
    input.addEventListener('input', () => { this.friendInput = input.value; });
    if (typing) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }

    el.querySelector('#friend-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const btn = e.target.querySelector('button');
      btn.disabled = true;
      try {
        const res = await social.sendFriendRequest(input.value);
        this.friendInput = '';
        this.friendFeedback = {
          ok: true,
          text: res.accepted
            ? `🎉 ${res.name} vous avait déjà invité(e) : vous êtes maintenant amis !`
            : `💌 Demande envoyée à ${res.name} !`
        };
      } catch (err) {
        this.friendFeedback = { ok: false, text: err.message || 'Impossible d\'envoyer la demande.' };
      }
      btn.disabled = false;
      this.renderFriendsTab();
      if (this.friendFeedback && !this.friendFeedback.ok) el.querySelector('#friend-name')?.focus();
    });

    const run = async (fn, errMsg) => {
      try { await fn(); } catch (err) { console.warn(err); this.showToast(errMsg); }
    };
    el.querySelectorAll('[data-accept]').forEach((b) => b.addEventListener('click', () => {
      const req = social.incoming.find((r) => r.id === b.dataset.accept);
      if (!req) return;
      b.disabled = true;
      run(async () => {
        await social.acceptRequest(req);
        this.showToast(`🤝 ${req.fromName} et vous êtes maintenant amis !`);
      }, '😕 Impossible d\'accepter la demande. Réessayez.');
    }));
    el.querySelectorAll('[data-decline]').forEach((b) => b.addEventListener('click', () => {
      const req = social.incoming.find((r) => r.id === b.dataset.decline);
      if (req) run(() => social.declineRequest(req), '😕 Impossible de refuser la demande.');
    }));
    el.querySelectorAll('[data-cancel]').forEach((b) => b.addEventListener('click', () => {
      const req = social.outgoing.find((r) => r.id === b.dataset.cancel);
      if (req) run(() => social.declineRequest(req), '😕 Impossible d\'annuler la demande.');
    }));
    el.querySelectorAll('[data-remove]').forEach((b) => b.addEventListener('click', () => {
      const friend = social.friends.find((f) => f.uid === b.dataset.remove);
      if (!friend) return;
      this.confirmModal({
        icon: '💔',
        title: `Retirer ${friend.name} ?`,
        message: `${escapeHtml(friend.name)} ne fera plus partie de vos amis, et vous ne pourrez plus vous offrir de cadeaux.`,
        confirmLabel: 'Retirer',
        cancelLabel: 'Garder',
        danger: true,
        onConfirm: () => social.removeFriend(friend.uid)
      });
    }));
    el.querySelectorAll('[data-gift-coins]').forEach((b) => b.addEventListener('click', () => {
      const friend = social.friends.find((f) => f.uid === b.dataset.giftCoins);
      if (friend) this.openCoinsGift(friend);
    }));
    el.querySelectorAll('[data-gift-horse]').forEach((b) => b.addEventListener('click', () => {
      const friend = social.friends.find((f) => f.uid === b.dataset.giftHorse);
      if (friend) this.openHorseGift(friend);
    }));
  }

  openCoinsGift(friend) {
    const coins = Math.floor(this.engine.state.coins);
    const suggestions = [25, 50, 100, 250].filter((v) => v <= coins);
    this.confirmModal({
      icon: '🪙',
      title: `Offrir des Écus à ${friend.name}`,
      message: `Vous avez <strong>${coins} Écus</strong>. Combien voulez-vous offrir ?`,
      bodyHtml: `
        <input class="select-input modal-input" type="number" min="1" max="${coins}" step="1" inputmode="numeric" placeholder="Montant" />
        ${suggestions.length ? `<div class="modal-chips">${suggestions.map((v) => `<button type="button" class="modal-chip" data-amount="${v}">${v} 🪙</button>`).join('')}</div>` : ''}
      `,
      confirmLabel: 'Offrir 🎁',
      getValue: (card) => {
        const n = Math.floor(Number(card.querySelector('.modal-input').value));
        if (!Number.isFinite(n) || n < 1) return { error: 'Choisissez un montant d\'au moins 1 Écu.' };
        if (n > Math.floor(this.engine.state.coins)) return { error: 'Vous n\'avez pas assez d\'Écus.' };
        return { value: n };
      },
      onConfirm: (amount) => this.social.sendCoins(friend, amount)
    });
    // Boutons de montant rapide
    const card = document.querySelector('.modal-overlay:last-child .modal-card');
    card?.querySelectorAll('[data-amount]').forEach((chip) => chip.addEventListener('click', () => {
      const input = card.querySelector('.modal-input');
      input.value = chip.dataset.amount;
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.focus();
    }));
  }

  openHorseGift(friend) {
    const horses = this.engine.state.horses;
    if (horses.length <= 1) {
      this.showToast('🐴 Vous devez garder au moins un cheval dans votre écurie !');
      return;
    }
    this.confirmModal({
      icon: '🐴',
      title: `Offrir un cheval à ${friend.name}`,
      message: `Le cheval quittera votre écurie pour rejoindre celle de ${escapeHtml(friend.name)}. Ce cadeau est définitif.`,
      bodyHtml: `
        <select class="select-input modal-input">
          ${horses.map((h) => `<option value="${h.id}" ${h.id === this.engine.state.selectedHorseId ? 'selected' : ''}>${h.isFoal ? '🍼' : '🐴'} ${escapeHtml(horseFullName(h))} — ${escapeHtml(horseCoatName(h))}${h.pregnant ? ' 💕' : ''}</option>`).join('')}
        </select>
      `,
      confirmLabel: 'Offrir 🎁',
      danger: true,
      getValue: (card) => ({ value: Number(card.querySelector('.modal-input').value) }),
      onConfirm: (horseId) => this.social.sendHorse(friend, horseId)
    });
  }

  renderHerdTab() {
    const el = document.getElementById('tab-herd');
    const s = this.engine.state;
    if (!this.setHtml(el, `<div class="cards-grid">
      ${s.horses.map(h => {
        const coat = COATS[h.coatId] || COATS.alezan;
        const selected = h.id === s.selectedHorseId ? 'selected' : '';
        return `
          <div class="entity-card ${selected}" data-select-horse="${h.id}" style="cursor: pointer;">
            <div style="display:flex; justify-content:space-between; align-items:center;">
              <strong style="font-size:1.05rem; color: var(--pink-deep);">${h.isFoal ? '🍼' : '🐴'} ${escapeHtml(horseFullName(h))}</strong>
              <span class="rarity-tag rarity-${coat.rarity}">${coat.rarity}</span>
            </div>
            <div style="font-size:0.82rem; color: var(--text-muted); font-weight:700;">
              ${h.gender} • ${horseCoatName(h)}
            </div>
            <div style="display:flex; gap:8px; font-size:0.78rem; font-weight:800;">
              <span>🥕 ${Math.round(h.hunger)}%</span>
              <span>💖 ${Math.round(h.happiness)}%</span>
              <span>⚡ ${Math.round(h.energy)}%</span>
              <span>✨ ${Math.round(h.cleanliness)}%</span>
            </div>
            ${h.pregnant ? `<div style="font-size:0.78rem; color:#be185d; font-weight:800;">💕 Gestation : ${Math.floor(h.gestationProgress)}%</div>` : ''}
          </div>
        `;
      }).join('')}
    </div>`)) return;

    el.querySelectorAll('[data-select-horse]').forEach(card => {
      card.addEventListener('click', () => {
        this.engine.state.selectedHorseId = Number(card.dataset.selectHorse);
        this.renderInspector();
        this.renderHerdTab();
      });
    });
  }

  renderBreedingTab() {
    const el = document.getElementById('tab-breeding');
    const horses = this.engine.state.horses;
    const mares = horses.filter(h => h.gender === 'Jument' && !h.isFoal && !h.pregnant);
    const stallions = horses.filter(h => h.gender === 'Étalon' && !h.isFoal);
    const pregnantMares = horses.filter(h => h.pregnant);

    if (!this.selectedMareId || !mares.some(m => m.id === this.selectedMareId)) {
      this.selectedMareId = mares[0]?.id || null;
    }
    if (!this.selectedStallionId || !stallions.some(s => s.id === this.selectedStallionId)) {
      this.selectedStallionId = stallions[0]?.id || null;
    }

    const mare = this.engine.getHorse(this.selectedMareId);
    const stallion = this.engine.getHorse(this.selectedStallionId);

    let predictionHtml = '<p style="font-size:0.85rem; color:var(--text-muted);">Sélectionnez une jument et un étalon adultes pour voir les probabilités génétiques.</p>';
    if (mare && stallion) {
      const probs = this.engine.predictCoatProbabilities(mare, stallion);
      const lethalP = probs.letal || 0;
      delete probs.letal;
      const sorted = Object.entries(probs).sort((x, y) => y[1] - x[1]);
      const shown = sorted.slice(0, 8);
      const rest = sorted.slice(8).reduce((sum, [, p]) => sum + p, 0);
      predictionHtml = shown.map(([cId, p]) => {
        const coat = COATS[cId];
        return `
          <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; font-size:0.85rem;">
            <span title="${escapeHtml(coat.desc || '')}"><span style="display:inline-block;width:12px;height:12px;border-radius:50%;background:${coat.body};border:1px solid #ccc;margin-right:6px;"></span>${coat.name} (${coat.rarity})</span>
            <strong>${Math.round(p * 1000) / 10}%</strong>
          </div>
        `;
      }).join('');
      if (lethalP > 0) {
        predictionHtml = `<div class="lethal-warning">⚠️ <strong>${Math.round(lethalP * 100)}% de risque de poulain non viable</strong> : les deux parents portent Frame overo (O/n). Un poulain O/O meurt peu après la naissance.</div>` + predictionHtml;
      }
      if (rest > 0) {
        predictionHtml += `<div style="font-size:0.8rem; color:var(--text-muted); font-weight:700; margin-bottom:6px;">+ ${sorted.length - 8} autres robes rares (${Math.round(rest * 1000) / 10}%)</div>`;
      }
    }

    if (!this.setHtml(el, `
      <div class="affix-bar">
        <div class="affix-info">
          <strong>🏷️ Affixe de mon élevage</strong>
          <span>${this.engine.state.affix
            ? `Les poulains nés chez vous s'appellent « <em>Nom</em> ${escapeHtml(this.engine.state.affix)} ».`
            : 'Choisissez un affixe : il se placera après le nom de chaque poulain né dans votre élevage.'}</span>
        </div>
        <button type="button" id="btn-affix" class="btn-soft">${this.engine.state.affix ? '✏️ Modifier' : '✨ Choisir mon affixe'}</button>
      </div>
      <div class="breeding-layout">
        <div class="breeding-box">
          <h4>🌸 Choisir la Jument</h4>
          ${mares.length ? `
            <select id="select-mare" class="select-input">
              ${mares.map(m => `<option value="${m.id}" ${m.id === this.selectedMareId ? 'selected' : ''}>${escapeHtml(horseFullName(m))} — ${horseCoatName(m)}</option>`).join('')}
            </select>
            ${mare ? `<div style="font-size:0.82rem; font-weight:700;">Élégance ${mare.stats.elegance} • Vitesse ${mare.stats.speed}</div>
            <div class="genes-row">🧬 ${genotypeHtml(mare.genes)}</div>` : ''}
          ` : '<p style="font-size:0.84rem; color:var(--text-muted);">Aucune jument adulte disponible.</p>'}
        </div>

        <div class="breeding-box">
          <h4>👑 Choisir l'Étalon</h4>
          ${stallions.length ? `
            <select id="select-stallion" class="select-input">
              ${stallions.map(st => `<option value="${st.id}" ${st.id === this.selectedStallionId ? 'selected' : ''}>${escapeHtml(horseFullName(st))} — ${horseCoatName(st)}</option>`).join('')}
            </select>
            ${stallion ? `<div style="font-size:0.82rem; font-weight:700;">Élégance ${stallion.stats.elegance} • Vitesse ${stallion.stats.speed}</div>
            <div class="genes-row">🧬 ${genotypeHtml(stallion.genes)}</div>` : ''}
          ` : '<p style="font-size:0.84rem; color:var(--text-muted);">Aucun étalon adulte disponible.</p>'}
        </div>

        <div class="breeding-box">
          <h4>🔮 Robes Prédites</h4>
          ${predictionHtml}
          <button id="btn-breed" class="btn-primary" style="width:100%; margin-top:10px;" ${!(mare && stallion) ? 'disabled' : ''}>
            💕 Lancer la reproduction (40 🪙)
          </button>
        </div>
      </div>

      ${pregnantMares.length ? `
        <div style="margin-top:14px;">
          <h4 style="color:var(--pink-deep); margin-bottom:8px;">🍼 Gestations en cours</h4>
          <div class="cards-grid">
            ${pregnantMares.map(pm => `
              <div class="entity-card">
                <strong>💕 ${escapeHtml(horseFullName(pm))}</strong>
                <div class="progress-track"><div class="progress-fill fill-happiness" style="width:${Math.floor(pm.gestationProgress)}%"></div></div>
                <span style="font-size:0.8rem; font-weight:700;">Avancement : ${Math.floor(pm.gestationProgress)}%</span>
              </div>
            `).join('')}
          </div>
        </div>
      ` : ''}
    `)) return;

    const selM = document.getElementById('select-mare');
    if (selM) selM.addEventListener('change', (e) => {
      this.selectedMareId = Number(e.target.value);
      this.renderBreedingTab();
    });

    const selS = document.getElementById('select-stallion');
    if (selS) selS.addEventListener('change', (e) => {
      this.selectedStallionId = Number(e.target.value);
      this.renderBreedingTab();
    });

    document.getElementById('btn-affix')?.addEventListener('click', () => this.openAffixModal());

    const btnBreed = document.getElementById('btn-breed');
    if (btnBreed) btnBreed.addEventListener('click', () => {
      this.engine.breed(this.selectedMareId, this.selectedStallionId);
    });
  }

  renderCompetitionsTab() {
    const el = document.getElementById('tab-competitions');
    const horses = this.engine.state.horses;
    if (!this.selectedCompHorseId || !horses.some(h => h.id === this.selectedCompHorseId)) {
      // Par défaut : un cheval qui peut encore concourir aujourd'hui
      const free = horses.find(h => COMPETITIONS.some(c => !this.engine.competitionBlock(h, c)));
      this.selectedCompHorseId = (free || horses[0])?.id || null;
    }
    const horse = this.engine.getHorse(this.selectedCompHorseId);
    // Chances estimées, recalculées seulement quand le cheval ou ses qualités changent
    // (sinon le pourcentage bougerait à chaque rafraîchissement)
    const chanceKey = horse ? `${horse.id}|${JSON.stringify(horse.stats)}|${Math.round((horse.happiness + horse.cleanliness) / 10)}` : '';
    if (this._chanceKey !== chanceKey) {
      this._chanceKey = chanceKey;
      this._chances = {};
      if (horse) COMPETITIONS.forEach((c) => { this._chances[c.id] = this.engine.estimateWinChance(horse, c, 3000); });
    }
    const chances = this._chances || {};
    const statusOf = (h) => {
      if (h.lastCompetitionDay === this.engine.state.day) return ' — déjà concouru aujourd\'hui';
      if (typeof h.lastFoalingDay === 'number' && this.engine.state.day - h.lastFoalingDay < FOALING_REST_DAYS) return ' — repos après poulinage';
      return '';
    };

    if (!this.setHtml(el, `
      <div style="margin-bottom:6px; display:flex; align-items:center; gap:12px; flex-wrap:wrap;">
        <strong>Cheval inscrit :</strong>
        ${horses.length ? `
          <select id="select-comp-horse" class="select-input" style="width:auto; margin:0;">
            ${horses.map(h => `<option value="${h.id}" ${h.id === this.selectedCompHorseId ? 'selected' : ''}>${h.isFoal ? '🍼 ' : ''}${escapeHtml(horseFullName(h))} (Énergie ${Math.round(h.energy)}%)${statusOf(h)}</option>`).join('')}
          </select>
        ` : '<span style="color:var(--text-muted);">Aucun cheval disponible.</span>'}
      </div>
      <p class="friends-hint" style="margin-bottom:12px;">Le cheval affronte d'autres concurrents : sa forme du jour, ses qualités et son humeur décident du classement. Un concours par cheval et par jour. Les poulains ne participent qu'aux concours d'élégance ; une jument doit se reposer ${FOALING_REST_DAYS} jours après avoir pouliné.</p>
      <div class="cards-grid">
        ${COMPETITIONS.map(c => {
          const block = horse ? this.engine.competitionBlock(horse, c) : 'Aucun cheval disponible.';
          return `
          <div class="entity-card">
            <strong style="color:var(--pink-deep); font-size:1.05rem;">${c.name}</strong>
            <p style="font-size:0.82rem; color:var(--text-muted);">${c.desc}</p>
            <div style="font-size:0.82rem; font-weight:700;">
              🥇 ${c.rewardCoins} 🪙 + ${c.rewardRibbons} 🎀 • 🥈 ${Math.round(c.rewardCoins * 0.35)} 🪙 • 🥉 ${Math.round(c.rewardCoins * 0.15)} 🪙
            </div>
            <div class="comp-field">👥 ${c.rivals + 1} concurrents${c.id === 'beaute' ? ' • 🍼 ouvert aux poulains' : ''}</div>
            ${c.type === 'minigame' ? `<div class="comp-chance mid">🎮 Le résultat dépend de votre pilotage</div>` : ''}
            ${horse && c.type !== 'minigame' && !(horse.isFoal && c.id !== 'beaute') ? (() => {
              const pct = chances[c.id];
              const cls = pct >= 50 ? 'good' : pct >= 20 ? 'mid' : 'low';
              return `<div class="comp-chance ${cls}">🎯 Chances de victoire de ${escapeHtml(horse.name)} : ${pct < 1 ? 'moins de 1' : '~' + pct}&nbsp;%</div>`;
            })() : ''}
            <button class="btn-primary" data-comp="${c.id}" ${block ? 'disabled' : ''}>
              Participer (${c.entryFee} 🪙)
            </button>
            ${block ? `<div class="comp-block">${escapeHtml(block)}</div>` : ''}
          </div>
        `;
        }).join('')}
      </div>
    `)) return;

    const sel = document.getElementById('select-comp-horse');
    if (sel) sel.addEventListener('change', (e) => {
      this.selectedCompHorseId = Number(e.target.value);
      this.renderCompetitionsTab();
    });

    el.querySelectorAll('[data-comp]').forEach(btn => {
      btn.addEventListener('click', () => {
        if (btn.dataset.comp === 'cso') this.startShowJumping(this.selectedCompHorseId);
        else this.engine.enterCompetition(this.selectedCompHorseId, btn.dataset.comp);
      });
    });
  }

  // Concours de CSO : mini-jeu en plein écran
  startShowJumping(horseId) {
    const horse = this.engine.getHorse(horseId);
    if (!horse) return;
    const comp = COMPETITIONS.find((c) => c.id === 'cso');
    const blocked = this.engine.competitionBlock(horse, comp);
    if (blocked) { this.showToast(blocked); return; }
    if (this.engine.state.coins < comp.entryFee) { this.showToast(`🪙 Frais d'inscription insuffisants (${comp.entryFee} Écus).`); return; }
    this.confirmModal({
      icon: '🏇',
      title: `CSO avec ${horseFullName(horse)} ?`,
      message: `Inscription : <strong>${comp.entryFee} Écus</strong>. Vous allez piloter vous-même le parcours de 10 obstacles. ` +
        `Un abandon compte comme une élimination, et ${escapeHtml(horse.name)} ne pourra plus concourir aujourd'hui.`,
      confirmLabel: 'S\'inscrire et partir',
      cancelLabel: 'Pas maintenant'
    }).then((ok) => {
      if (!ok || !this.engine.startShowJumping(horseId)) return;
      const game = new ShowJumpingGame({
        horse,
        profile: this.engine.jumpingProfile(horse),
        onFinish: (result) => this.engine.finishShowJumping(horseId, result),
        confirm: (opts) => this.confirmModal(opts)
      });
      game.open();
    });
  }

  renderMarketTab() {
    const el = document.getElementById('tab-market');
    const s = this.engine.state;

    if (!this.setHtml(el, `
      <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:10px;">
        <h4 style="color:var(--pink-deep);">🐴 Chevaux à adopter</h4>
        <button id="btn-refresh-market" class="btn-soft" data-tooltip="Nouvelles annonces gratuites chaque matin" ${this.engine.state.coins < MARKET_REFRESH_COST ? 'disabled' : ''}>🔄 Renouveler les annonces (${MARKET_REFRESH_COST} 🪙)</button>
      </div>
      <div class="cards-grid" style="margin-bottom:18px;">
        ${this.engine.marketPool.map((m, idx) => {
          const coat = COATS[m.coatId];
          return `
            <div class="entity-card">
              <div style="display:flex; justify-content:space-between; align-items:center;">
                <strong>${m.name} (${m.gender})</strong>
                <span class="rarity-tag rarity-${coat.rarity}">${coat.rarity}</span>
              </div>
              <div style="font-size:0.82rem; color:var(--text-muted); font-weight:700;">Robe : ${horseCoatName(m)}</div>
              <div class="genes-row" title="${escapeHtml(coat.desc || '')}">🧬 ${genotypeHtml(m.genes)}</div>
              <div style="font-size:0.78rem; font-weight:700;">🌸 ${m.stats.elegance} • 💨 ${m.stats.speed} • 🛡️ ${m.stats.stamina}</div>
              <button class="btn-primary" data-buy-horse="${idx}">Adopter (${m.price} 🪙)</button>
            </div>
          `;
        }).join('')}
      </div>

      ${this.playersMarketHtml()}

      <h4 style="color:var(--pink-deep); margin-bottom:10px;">✨ Améliorations du Haras</h4>
      <div class="cards-grid">
        ${UPGRADES.map(u => {
          const lvl = s.upgrades[u.id] || 0;
          const maxed = lvl >= u.maxLevel;
          const cost = Math.round(u.baseCost * Math.pow(1.6, lvl));
          return `
            <div class="entity-card">
              <strong>${u.icon} ${u.name} (Niv. ${lvl}/${u.maxLevel})</strong>
              <p style="font-size:0.82rem; color:var(--text-muted);">${u.desc}</p>
              <button class="btn-primary" data-buy-upgrade="${u.id}" ${maxed ? 'disabled' : ''}>
                ${maxed ? '✅ Niveau Max' : `Améliorer (${cost} 🪙)`}
              </button>
            </div>
          `;
        }).join('')}
      </div>
    `)) return;

    this.bindPlayersMarket(el);

    document.getElementById('btn-refresh-market').addEventListener('click', () => {
      if (this.engine.buyMarketRefresh()) this.renderMarketTab();
    });

    el.querySelectorAll('[data-buy-horse]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.engine.buyMarketHorse(Number(btn.dataset.buyHorse));
      });
    });

    el.querySelectorAll('[data-buy-upgrade]').forEach(btn => {
      btn.addEventListener('click', () => {
        this.engine.buyUpgrade(btn.dataset.buyUpgrade);
      });
    });
  }

  spawnEffect(horseId, symbol) {
    const hb = this.renderer.hitboxes.find(h => h.horseId === horseId);
    if (!hb) return;
    const container = document.getElementById('floating-effects');
    const canvas = this.renderer.canvas;
    const leftPct = (hb.x / canvas.width) * 100;
    const topPct = ((hb.y - 20) / canvas.height) * 100;

    const span = document.createElement('span');
    span.className = 'float-particle';
    span.textContent = symbol;
    span.style.left = `${leftPct}%`;
    span.style.top = `${topPct}%`;
    container.appendChild(span);
    setTimeout(() => span.remove(), 1400);
  }

  showToast(msg) {
    const container = document.getElementById('toast-container');
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    container.appendChild(toast);
    setTimeout(() => toast.remove(), 3800);
  }
}
