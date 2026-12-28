// Mini-jeu de CSO (concours de saut d'obstacles) en vue à la première personne.
//
// Le joueur voit ses mains et l'avant du cheval (aux couleurs de sa robe).
// Il doit suivre le bon tracé (10 obstacles numérotés, plan affiché avant le départ
// puis en incrustation) en choisissant le bon couloir, et sauter au bon moment.
//  - Barre tombée : 4 points
//  - Refus (on passe à côté de l'obstacle) : 4 points, on se représente ; 2 refus = éliminé
//  - Erreur de parcours (mauvais obstacle sauté) : éliminé
//  - Dépassement du temps accordé : 1 point par seconde commencée
import { getCoat } from './genetics.js';
import { horseDisplayColors } from './horseSprite.js';

const LANES = [-1.9, 0, 1.9];
const IDEAL_Z = 3.2; // distance idéale de l'obstacle au moment de l'appel (impulsion), comme en vrai : bien avant la barre
const APPROACH = 11; // distance de départ de chaque abord
const TURN_TIME = 1.1;
const PASS_Z = 0.35; // distance à laquelle on franchit l'obstacle
const RAIL_COLORS = [['#ef4444', '#ffffff'], ['#3b82f6', '#ffffff'], ['#22c55e', '#fde047'], ['#ec4899', '#ffffff'], ['#a855f7', '#fde68a']];

// Plans de parcours (positions dans la carrière, de 0 à 1)
const LAYOUTS = [
  [[0.2, 0.75], [0.2, 0.4], [0.42, 0.18], [0.7, 0.2], [0.82, 0.45], [0.6, 0.55], [0.4, 0.55], [0.55, 0.82], [0.8, 0.78], [0.5, 0.35]],
  [[0.25, 0.2], [0.55, 0.2], [0.82, 0.3], [0.7, 0.55], [0.45, 0.45], [0.2, 0.55], [0.28, 0.82], [0.58, 0.78], [0.82, 0.8], [0.6, 0.4]],
  [[0.18, 0.3], [0.4, 0.22], [0.65, 0.3], [0.85, 0.5], [0.65, 0.7], [0.42, 0.78], [0.2, 0.68], [0.35, 0.5], [0.6, 0.5], [0.82, 0.2]]
];

const rand = (a, b) => a + Math.random() * (b - a);
const pick = (arr) => arr[Math.floor(Math.random() * arr.length)];

export class ShowJumpingGame {
  constructor({ horse, profile, onFinish, confirm }) {
    this.horse = horse;
    this.confirm = confirm; // modale de confirmation du jeu
    this.coat = getCoat(horse.coatId) || getCoat('alezan');
    this.colors = horseDisplayColors(this.coat, horse.greyLevel || 0);
    this.onFinish = onFinish;
    // Le cheval : plus il est rapide, plus le parcours va vite ; plus il est doué, plus la fenêtre d'appel est large
    this.speed = 4.4 + (profile.speed / 100) * 1.4;
    this.window = 0.4 + (profile.skill / 100) * 0.4;
    // Durée du saut : le sommet de la courbe tombe pile au-dessus de la barre
    this.jumpTime = (2 * (IDEAL_Z - PASS_Z)) / this.speed;
    this.buildCourse();
  }

  // ---------------------------------------------------------------
  // Parcours
  // ---------------------------------------------------------------
  buildCourse() {
    const layout = pick(LAYOUTS);
    const flip = Math.random() < 0.5;
    this.points = layout.map(([x, y]) => [flip ? 1 - x : x, y]);
    this.start = [this.points[0][0], 0.95];
    this.finish = [flip ? 0.12 : 0.88, 0.92];
    this.obstacles = this.points.map((p, i) => {
      const type = pick(['droit', 'droit', 'oxer', 'oxer', 'triple']);
      const lane = Math.floor(Math.random() * 3);
      // Leurres : d'autres obstacles du parcours visibles dans les couloirs voisins
      const decoys = [];
      if (i > 0 && Math.random() < 0.65) {
        const freeLanes = [0, 1, 2].filter((l) => l !== lane);
        const nDecoys = Math.random() < 0.3 ? 2 : 1;
        const candidates = Array.from({ length: 10 }, (_, k) => k).filter((k) => k !== i);
        for (let d = 0; d < nDecoys && freeLanes.length; d++) {
          const l = freeLanes.splice(Math.floor(Math.random() * freeLanes.length), 1)[0];
          const n = candidates.splice(Math.floor(Math.random() * candidates.length), 1)[0];
          decoys.push({ lane: l, number: n + 1, type: pick(['droit', 'oxer']), colors: pick(RAIL_COLORS) });
        }
      }
      // Sens du virage pour rejoindre cet obstacle (d'après le plan)
      const prev = i === 0 ? this.start : this.points[i - 1];
      const prev2 = i <= 1 ? [prev[0], prev[1] + 0.1] : this.points[i - 2];
      const h1 = [prev[0] - prev2[0], prev[1] - prev2[1]];
      const h2 = [p[0] - prev[0], p[1] - prev[1]];
      const cross = h1[0] * h2[1] - h1[1] * h2[0];
      return { number: i + 1, type, lane, decoys, colors: pick(RAIL_COLORS), turn: cross > 0 ? 'droite' : 'gauche' };
    });
    const ridingTime = (10 * APPROACH + 8) / this.speed + 10 * TURN_TIME;
    this.timeAllowed = Math.ceil(ridingTime + 7);
  }

  // ---------------------------------------------------------------
  // Interface
  // ---------------------------------------------------------------
  open() {
    this.root = document.createElement('div');
    this.root.className = 'cso-overlay';
    this.root.innerHTML = `
      <canvas class="cso-canvas"></canvas>
      <div class="cso-hud hidden">
        <div class="cso-hud-left">
          <div class="cso-chip" data-hud="obstacle"></div>
          <div class="cso-chip" data-hud="time"></div>
          <div class="cso-chip" data-hud="faults"></div>
        </div>
        <button class="cso-quit" aria-label="Abandonner" data-tooltip="Abandonner le parcours" data-tooltip-align="right">✕</button>
      </div>
      <div class="cso-message hidden"></div>
      <div class="cso-controls hidden">
        <button class="cso-btn cso-left" aria-label="Couloir de gauche">◀</button>
        <button class="cso-btn cso-jump" aria-label="Sauter">SAUTER</button>
        <button class="cso-btn cso-right" aria-label="Couloir de droite">▶</button>
      </div>
      <div class="cso-panel"></div>
    `;
    document.body.appendChild(this.root);
    this.canvas = this.root.querySelector('.cso-canvas');
    this.ctx = this.canvas.getContext('2d');
    this.panel = this.root.querySelector('.cso-panel');
    this.hud = this.root.querySelector('.cso-hud');
    this.msgEl = this.root.querySelector('.cso-message');
    this.controls = this.root.querySelector('.cso-controls');

    this.resize = () => {
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      this.W = window.innerWidth;
      this.H = window.innerHeight;
      this.canvas.width = this.W * dpr;
      this.canvas.height = this.H * dpr;
      this.canvas.style.width = `${this.W}px`;
      this.canvas.style.height = `${this.H}px`;
      this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      if (this.phase === 'plan') this.drawPlan();
    };
    window.addEventListener('resize', this.resize);
    this.resize();

    // Commandes
    this.onKey = (e) => {
      if (this.phase !== 'ride') return;
      const k = e.key.toLowerCase();
      if (['arrowleft', 'q', 'a'].includes(k)) { this.steer(-1); e.preventDefault(); }
      else if (['arrowright', 'd'].includes(k)) { this.steer(1); e.preventDefault(); }
      else if ([' ', 'arrowup', 'z', 'w', 'enter'].includes(k)) { this.jump(); e.preventDefault(); }
    };
    document.addEventListener('keydown', this.onKey);
    const tap = (el, fn) => el.addEventListener('pointerdown', (e) => { e.preventDefault(); fn(); });
    tap(this.root.querySelector('.cso-left'), () => this.steer(-1));
    tap(this.root.querySelector('.cso-right'), () => this.steer(1));
    tap(this.root.querySelector('.cso-jump'), () => this.jump());
    // Glisser à gauche / à droite sur l'écran, toucher pour sauter
    let sx = null;
    this.canvas.addEventListener('pointerdown', (e) => { sx = e.clientX; });
    this.canvas.addEventListener('pointerup', (e) => {
      if (sx === null || this.phase !== 'ride') return;
      const dx = e.clientX - sx;
      sx = null;
      if (Math.abs(dx) > 40) this.steer(dx > 0 ? 1 : -1);
      else this.jump();
    });
    this.root.querySelector('.cso-quit').addEventListener('click', () => this.askQuit());
    // Onglet caché : pause (le chrono s'arrête aussi)
    this.onVisibility = () => { this.hiddenPause = document.hidden; this.last = performance.now(); };
    document.addEventListener('visibilitychange', this.onVisibility);

    this.showPlan();
  }

  close() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener('resize', this.resize);
    document.removeEventListener('keydown', this.onKey);
    document.removeEventListener('visibilitychange', this.onVisibility);
    this.root.remove();
  }

  showPlan() {
    this.phase = 'plan';
    this.panel.className = 'cso-panel cso-plan';
    this.panel.innerHTML = `
      <div class="cso-card">
        <h3>🏇 Reconnaissance du parcours</h3>
        <p class="cso-sub">${escapeHtml(this.horse.name)} • ${escapeHtml(this.coat.name)} • Temps accordé : <strong>${this.timeAllowed} s</strong></p>
        <canvas class="cso-map"></canvas>
        <ul class="cso-rules">
          <li>Sautez les obstacles <strong>dans l'ordre de 1 à 10</strong>. Sauter un autre obstacle = <strong>élimination</strong>.</li>
          <li>Changez de couloir avec <kbd>◀</kbd> <kbd>▶</kbd> (flèches du clavier ou boutons) pour vous placer face au bon numéro.</li>
          <li>Sautez avec <kbd>Espace</kbd> ou le bouton <strong>SAUTER</strong>, au bon moment : trop tôt ou trop tard, la barre tombe (4 points).</li>
          <li>Passer à côté de l'obstacle = refus (4 points). Deux refus = élimination.</li>
        </ul>
        <button class="btn-primary cso-go">Je suis prêt(e) : départ ! 🏁</button>
      </div>
    `;
    this.drawPlan();
    this.panel.querySelector('.cso-go').addEventListener('click', () => this.countdown());
    this.drawScene(0); // décor en arrière-plan
  }

  drawPlan() {
    const c = this.panel.querySelector('.cso-map');
    if (!c) return;
    const w = Math.min(520, this.W - 60);
    const h = Math.round(w * 0.62);
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    c.width = w * dpr; c.height = h * dpr;
    c.style.width = `${w}px`; c.style.height = `${h}px`;
    const x = c.getContext('2d');
    x.setTransform(dpr, 0, 0, dpr, 0, 0);
    this.drawMap(x, 0, 0, w, h, -1, true);
  }

  // Plan de la carrière. highlight = index de l'obstacle à sauter (-1 : aucun)
  drawMap(x, ox, oy, w, h, highlight, big) {
    const P = (p) => [ox + 10 + p[0] * (w - 20), oy + 10 + p[1] * (h - 20)];
    x.save();
    x.fillStyle = '#f3e0bf';
    x.strokeStyle = '#ffffff';
    x.lineWidth = big ? 4 : 2;
    roundRect(x, ox + 2, oy + 2, w - 4, h - 4, big ? 14 : 8);
    x.fill();
    x.stroke();
    // Tracé
    const route = [this.start, ...this.points, this.finish].map(P);
    x.setLineDash(big ? [7, 6] : [4, 4]);
    x.strokeStyle = 'rgba(190, 24, 93, 0.55)';
    x.lineWidth = big ? 2.5 : 1.5;
    x.beginPath();
    route.forEach(([px, py], i) => (i ? x.lineTo(px, py) : x.moveTo(px, py)));
    x.stroke();
    x.setLineDash([]);
    // Départ / arrivée
    const [sx, sy] = P(this.start);
    const [fx, fy] = P(this.finish);
    x.font = `bold ${big ? 12 : 8}px Nunito, sans-serif`;
    x.textAlign = 'center';
    x.fillStyle = '#16a34a';
    x.fillText('DÉPART', sx, sy + (big ? 4 : 3));
    x.fillStyle = '#dc2626';
    x.fillText('ARRIVÉE', fx, fy + (big ? 4 : 3));
    // Obstacles
    this.points.forEach((p, i) => {
      const [px, py] = P(p);
      const done = highlight > i;
      const next = highlight === i;
      const r = big ? 13 : 7;
      if (next) {
        x.fillStyle = 'rgba(236, 72, 153, 0.25)';
        x.beginPath(); x.arc(px, py, r * 1.9, 0, Math.PI * 2); x.fill();
      }
      x.fillStyle = done ? '#9ca3af' : next ? '#ec4899' : '#ffffff';
      x.strokeStyle = '#be185d';
      x.lineWidth = big ? 2 : 1.2;
      x.beginPath(); x.arc(px, py, r, 0, Math.PI * 2); x.fill(); x.stroke();
      x.fillStyle = next ? '#ffffff' : '#831843';
      x.font = `bold ${big ? 13 : 8}px Nunito, sans-serif`;
      x.fillText(String(i + 1), px, py + (big ? 4.5 : 3));
    });
    x.restore();
  }

  countdown() {
    this.phase = 'countdown';
    this.panel.className = 'cso-panel hidden';
    this.hud.classList.remove('hidden');
    this.controls.classList.remove('hidden');
    // État du parcours
    this.index = 0; // obstacle visé
    this.z = APPROACH;
    this.dist = 0;
    this.lane = 1;
    this.camX = LANES[1];
    this.faults = 0;
    this.refusals = 0;
    this.elapsed = 0;
    this.jumpT = -1;
    this.pressed = null;
    this.turnT = 0;
    this.gallop = 0;
    this.knocked = [];
    let n = 3;
    this.flash(String(n), 900);
    const iv = setInterval(() => {
      n -= 1;
      if (n > 0) this.flash(String(n), 900);
      else {
        clearInterval(iv);
        this.flash('Partez ! 🏁', 900);
        this.phase = 'ride';
        this.last = performance.now();
        this.loop();
      }
    }, 900);
    this.drawScene(0);
  }

  flash(text, ms = 1100, cls = '') {
    this.msgEl.textContent = text;
    this.msgEl.className = `cso-message ${cls}`;
    clearTimeout(this.msgTimer);
    this.msgTimer = setTimeout(() => this.msgEl.classList.add('hidden'), ms);
  }

  steer(dir) {
    if (this.phase !== 'ride') return;
    this.lane = Math.max(0, Math.min(2, this.lane + dir));
  }

  jump() {
    if (this.phase !== 'ride' || this.turnT > 0 || this.jumpT >= 0 || this.index >= 10) return;
    // Trop loin : le cheval ne répond pas encore
    if (this.z > IDEAL_Z + this.window * 2.4) return;
    if (this.pressed) return;
    this.pressed = { d: this.z - IDEAL_Z };
    this.jumpT = 0;
  }

  askQuit() {
    if (this.phase === 'done') return;
    const prev = this.phase;
    this.phase = 'paused';
    const resume = () => {
      this.phase = prev;
      this.last = performance.now();
      if (prev === 'ride') this.loop();
    };
    if (prev === 'plan') {
      // Pas encore parti : abandonner = éliminé aussi (l'inscription est déjà payée)
    }
    Promise.resolve(this.confirm
      ? this.confirm({
        icon: '🏳️',
        title: 'Abandonner le parcours ?',
        message: 'Vous serez éliminé(e) et l\'inscription ne sera pas remboursée.',
        confirmLabel: 'Abandonner',
        cancelLabel: 'Continuer',
        danger: true
      })
      : false).then((ok) => (ok ? this.end(true, 'Abandon') : resume()));
  }

  // ---------------------------------------------------------------
  // Boucle de jeu
  // ---------------------------------------------------------------
  loop() {
    cancelAnimationFrame(this.raf);
    const step = (now) => {
      if (this.phase !== 'ride') return;
      const dt = this.hiddenPause ? 0 : Math.min(0.05, (now - this.last) / 1000);
      this.last = now;
      this.update(dt);
      this.drawScene(dt);
      this.updateHud();
      if (this.phase === 'ride') this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  update(dt) {
    this.elapsed += dt;
    this.gallop += dt * this.speed * 2.1;
    this.camX += (LANES[this.lane] - this.camX) * Math.min(1, dt * 7);
    if (this.jumpT >= 0) {
      this.jumpT += dt;
      if (this.jumpT > this.jumpTime) this.jumpT = -1;
    }

    if (this.turnT > 0) {
      this.turnT -= dt;
      this.dist += this.speed * dt;
      if (this.turnT <= 0) {
        this.turnT = 0;
        this.z = APPROACH;
        this.pressed = null;
      }
      return;
    }

    this.z -= this.speed * dt;
    this.dist += this.speed * dt;

    if (this.index >= 10) {
      // Ligne d'arrivée
      if (this.z <= 0.3) this.end(false);
      return;
    }

    if (this.z <= PASS_Z) this.passObstacle();
  }

  passObstacle() {
    const ob = this.obstacles[this.index];
    const myLane = this.lane;
    const decoy = ob.decoys.find((d) => d.lane === myLane);
    if (myLane !== ob.lane) {
      if (decoy) {
        this.end(true, `Erreur de parcours : vous avez sauté le n°${decoy.number} au lieu du n°${ob.number}.`);
        return;
      }
      // Refus : on se représente devant le même obstacle
      this.refusals += 1;
      this.faults += 4;
      if (this.refusals >= 2) {
        this.end(true, 'Deuxième refus : élimination.');
        return;
      }
      this.flash(`🚫 Refus ! +4 — Représentez-vous au n°${ob.number}`, 1600, 'bad');
      this.z = APPROACH;
      this.pressed = null;
      this.jumpT = -1;
      return;
    }
    // Bon obstacle : qualité de l'appel
    let rail = false;
    let label;
    if (!this.pressed) {
      rail = true;
      label = 'Appel manqué : barre ! +4';
      this.jumpT = this.jumpTime * 0.35; // le cheval saute tant bien que mal, trop près
    } else {
      const off = Math.abs(this.pressed.d);
      if (off <= this.window) rail = false;
      else if (off <= this.window * 2.2) rail = Math.random() < (off - this.window) / (this.window * 1.2);
      else rail = true;
      label = rail ? (this.pressed.d > 0 ? 'Trop tôt : barre ! +4' : 'Trop tard : barre ! +4') : null;
    }
    if (rail) {
      this.faults += 4;
      this.knocked.push(this.index);
      this.flash(`💥 ${label}`, 1300, 'bad');
    } else {
      this.flash(off3(this.pressed.d, this.window) ? '✨ Parfait !' : '✔ Sans faute', 900, 'good');
    }
    this.index += 1;
    if (this.index >= 10) {
      this.z = 8; // vers l'arrivée
      this.pressed = null;
      this.turnT = TURN_TIME * 0.6;
      return;
    }
    this.turnT = TURN_TIME;
    const next = this.obstacles[this.index];
    setTimeout(() => {
      if (this.phase === 'ride') this.flash(next.turn === 'droite' ? `↪ Virage à droite vers le n°${next.number}` : `↩ Virage à gauche vers le n°${next.number}`, 1100, 'info');
    }, 700);
  }

  updateHud() {
    const n = Math.min(10, this.index + 1);
    this.hud.querySelector('[data-hud="obstacle"]').textContent = this.index >= 10 ? '🏁 Arrivée' : `🎯 Obstacle ${n} / 10`;
    const t = this.elapsed;
    const over = t > this.timeAllowed;
    this.hud.querySelector('[data-hud="time"]').innerHTML = `⏱️ <span class="${over ? 'cso-over' : ''}">${t.toFixed(1)} s</span> / ${this.timeAllowed} s`;
    this.hud.querySelector('[data-hud="faults"]').textContent = `⚠️ ${this.faults} pt${this.faults > 1 ? 's' : ''}`;
  }

  end(eliminated, reason = '') {
    if (this.phase === 'done') return;
    this.phase = 'done';
    cancelAnimationFrame(this.raf);
    this.controls.classList.add('hidden');
    const timeFaults = eliminated ? 0 : Math.max(0, Math.ceil(this.elapsed - this.timeAllowed));
    const faults = this.faults + timeFaults;
    const outcome = this.onFinish({ eliminated, faults, time: this.elapsed, timeAllowed: this.timeAllowed }) || {};
    const placeTxt = eliminated ? 'Éliminé(e)' : `${outcome.place}${outcome.place === 1 ? 'er' : 'e'} sur ${outcome.total}`;
    const medal = eliminated ? '😢' : outcome.place === 1 ? '🥇' : outcome.place === 2 ? '🥈' : outcome.place === 3 ? '🥉' : '🎗️';
    this.panel.className = 'cso-panel cso-plan';
    this.panel.innerHTML = `
      <div class="cso-card">
        <div class="cso-medal">${medal}</div>
        <h3>${eliminated ? 'Éliminé(e)' : faults === 0 ? 'Sans faute !' : 'Parcours terminé'}</h3>
        ${reason ? `<p class="cso-sub">${escapeHtml(reason)}</p>` : ''}
        <div class="cso-results">
          <div><span>Pénalités</span><strong>${eliminated ? '—' : faults}</strong></div>
          <div><span>Temps</span><strong>${this.elapsed.toFixed(2)} s</strong></div>
          <div><span>Classement</span><strong>${placeTxt}</strong></div>
          <div><span>Gain</span><strong>${outcome.prize ? `${outcome.prize} 🪙${outcome.ribbons ? ` + ${outcome.ribbons} 🎀` : ''}` : '—'}</strong></div>
        </div>
        ${!eliminated && timeFaults ? `<p class="cso-sub">Dont ${timeFaults} point${timeFaults > 1 ? 's' : ''} de dépassement du temps accordé.</p>` : ''}
        <button class="btn-primary cso-close">Retour au haras</button>
      </div>
    `;
    this.panel.querySelector('.cso-close').addEventListener('click', () => this.close());
  }

  // ---------------------------------------------------------------
  // Dessin de la scène
  // ---------------------------------------------------------------
  drawScene() {
    const { ctx: x, W, H } = this;
    if (!W) return;
    // Focale adaptée à l'écran : sur un téléphone en hauteur, les 3 couloirs restent visibles
    const f = Math.min(H * 0.9, W * 0.95);
    const horizon = H * 0.4;
    const jumpP = this.jumpT >= 0 ? Math.sin(Math.PI * Math.min(1, this.jumpT / this.jumpTime)) : 0;
    const camH = 1.5 + jumpP * 0.95;
    const camX = this.camX ?? 0;
    const turnShift = this.turnT > 0 ? (1 - this.turnT / TURN_TIME) * W * 0.9 * (this.obstacles[this.index]?.turn === 'gauche' ? 1 : -1) : 0;
    const proj = (wx, wy, wz) => [W / 2 + ((wx - camX) * f) / wz, horizon + ((camH - wy) * f) / wz];

    // Ciel
    const sky = x.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#bfdbfe');
    sky.addColorStop(1, '#fce7f3');
    x.fillStyle = sky;
    x.fillRect(0, 0, W, horizon + 2);
    // Tribunes et public
    const shift = (-camX * 18 + turnShift + (this.dist || 0) * 2) % 120;
    x.fillStyle = '#c4b5fd';
    x.fillRect(0, horizon - H * 0.09, W, H * 0.09);
    for (let i = -2; i < W / 60 + 2; i++) {
      const bx = i * 60 + shift;
      x.fillStyle = i % 2 ? '#a78bfa' : '#f9a8d4';
      x.fillRect(bx, horizon - H * 0.12, 54, H * 0.03);
      for (let k = 0; k < 6; k++) {
        x.fillStyle = ['#f472b6', '#60a5fa', '#fbbf24', '#34d399', '#f87171', '#ffffff'][(i * 7 + k) % 6 < 0 ? 0 : (i * 7 + k) % 6];
        x.beginPath();
        x.arc(bx + 6 + k * 9, horizon - H * 0.065 + ((k + i) % 2) * 6, 3.2, 0, Math.PI * 2);
        x.fill();
      }
    }
    // Sol (sable)
    const sand = x.createLinearGradient(0, horizon, 0, H);
    sand.addColorStop(0, '#e8cfa1');
    sand.addColorStop(1, '#d4a76a');
    x.fillStyle = sand;
    x.fillRect(0, horizon, W, H - horizon);
    // Traces de herse qui défilent
    x.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    x.lineWidth = 1;
    const off = (this.dist || 0) % 1.5;
    for (let k = 0; k < 18; k++) {
      const z = 1 + k * 1.5 - off;
      if (z < 0.6) continue;
      const y = proj(0, 0, z)[1];
      x.beginPath(); x.moveTo(0, y); x.lineTo(W, y); x.stroke();
    }
    // Lices de la carrière
    for (const side of [-6, 6]) {
      for (let k = 0; k < 14; k++) {
        const z = 1 + k * 2.5 - ((this.dist || 0) % 2.5);
        if (z < 0.6) continue;
        const [px, py] = proj(side, 0, z);
        const [, py2] = proj(side, 0.8, z);
        x.fillStyle = '#ffffff';
        x.fillRect(px - 2.5 * (6 / z), py2, 5 * (6 / z), py - py2);
      }
      const [ax, ay] = proj(side, 0.75, 1);
      const [bx, by] = proj(side, 0.75, 40);
      x.strokeStyle = '#ffffff';
      x.lineWidth = 3;
      x.beginPath(); x.moveTo(ax, ay); x.lineTo(bx, by); x.stroke();
    }

    // Obstacles de l'abord en cours
    if (this.phase !== 'plan' && this.turnT <= 0 && this.index < 10 && this.obstacles) {
      const ob = this.obstacles[this.index];
      const items = [{ lane: ob.lane, number: ob.number, type: ob.type, colors: ob.colors }, ...ob.decoys];
      items.sort((a, b) => Math.abs(LANES[b.lane] - camX) - Math.abs(LANES[a.lane] - camX));
      for (const it of items) this.drawObstacle(x, proj, LANES[it.lane], this.z, it, f);
    } else if (this.phase !== 'plan' && this.index >= 10 && this.turnT <= 0) {
      this.drawFinish(x, proj, this.z);
    }

    // Avant du cheval et mains
    this.drawHorse(x, W, H, jumpP);
  }

  drawObstacle(x, proj, wx, z, it, f) {
    if (z < 0.4) return;
    const depths = it.type === 'oxer' ? [z + 0.55, z] : it.type === 'triple' ? [z + 0.8, z + 0.4, z] : [z];
    const heights = it.type === 'triple' ? [1.15, 0.9, 0.65] : [1.05, 1.05];
    depths.forEach((d, j) => {
      const top = heights[j] ?? 1.05;
      const s = f / d;
      // Ombre
      const [gx, gy] = proj(wx, 0, d);
      x.fillStyle = 'rgba(120, 80, 40, 0.18)';
      x.beginPath(); x.ellipse(gx, gy, 0.95 * s, 0.05 * s, 0, 0, Math.PI * 2); x.fill();
      // Chandeliers
      for (const side of [-0.95, 0.95]) {
        const [px, py] = proj(wx + side, 0, d);
        const [, ty] = proj(wx + side, 1.35, d);
        const pw = Math.max(2, 0.09 * s);
        x.fillStyle = '#ffffff';
        x.fillRect(px - pw / 2, ty, pw, py - ty);
        x.fillStyle = it.colors[0];
        for (let b = 0; b < 4; b++) x.fillRect(px - pw / 2, ty + ((py - ty) * (b * 2 + 1)) / 8, pw, (py - ty) / 8);
      }
      // Barres
      const rails = j === depths.length - 1 ? [top, top * 0.66, top * 0.33] : [top];
      rails.forEach((h) => {
        const [lx, ly] = proj(wx - 0.95, h, d);
        const [rx] = proj(wx + 0.95, h, d);
        const rh = Math.max(2, 0.07 * s);
        const segs = 6;
        for (let k = 0; k < segs; k++) {
          x.fillStyle = it.colors[k % 2];
          x.fillRect(lx + ((rx - lx) * k) / segs, ly - rh / 2, (rx - lx) / segs + 0.5, rh);
        }
      });
    });
    // Plaque du numéro
    const [nx, ny] = proj(wx - 0.95, 1.55, z);
    const s = f / z;
    const bw = Math.max(14, 0.42 * s);
    x.fillStyle = '#ffffff';
    x.strokeStyle = '#be185d';
    x.lineWidth = Math.max(1, s * 0.015);
    roundRect(x, nx - bw / 2, ny - bw * 0.75, bw, bw * 0.75, bw * 0.15);
    x.fill(); x.stroke();
    x.fillStyle = '#be185d';
    x.font = `900 ${Math.round(bw * 0.52)}px Nunito, sans-serif`;
    x.textAlign = 'center';
    x.fillText(String(it.number), nx, ny - bw * 0.18);
  }

  drawFinish(x, proj, z) {
    if (z < 0.4) return;
    for (const side of [-3.2, 3.2]) {
      const [px, py] = proj(side, 0, z);
      const [, ty] = proj(side, 2.2, z);
      x.fillStyle = '#ffffff';
      x.fillRect(px - 3, ty, 6, py - ty);
      x.fillStyle = side < 0 ? '#ef4444' : '#ffffff';
      x.fillRect(px + (side < 0 ? 3 : -3 - 26), ty, 26, 18);
    }
    const [ax, ay] = proj(-3.2, 2.1, z);
    const [bx] = proj(3.2, 2.1, z);
    x.fillStyle = 'rgba(236, 72, 153, 0.9)';
    x.fillRect(ax, ay, bx - ax, Math.max(10, (bx - ax) * 0.06));
    x.fillStyle = '#ffffff';
    x.font = `900 ${Math.max(10, (bx - ax) * 0.05)}px Nunito, sans-serif`;
    x.textAlign = 'center';
    x.fillText('ARRIVÉE', (ax + bx) / 2, ay + Math.max(9, (bx - ax) * 0.05));
  }

  drawMane(x, cx, topY, H, unit, baseW, topW, jumpP) {
    const c = this.colors;
    const base = parseRgb(c.mane);
    const mix = (k, to) => `rgb(${base.map((v) => Math.round(v + (to - v) * k)).join(',')})`;
    const light = mix(0.4, 255);
    const deep = mix(0.3, 0);
    const t0 = this.gallop || 0;
    // Ligne de crête : du toupet vers le garrot, légèrement à droite du milieu
    const crest = (t) => [cx + topW * 0.15 + t * baseW * 0.12, topY + unit * 0.02 + t * (H - topY + 8)];
    const drawLock = (t, len, w, ang, col1, col2, alpha) => {
      const [bx, by] = crest(t);
      const tipX = bx + Math.cos(ang) * len;
      const tipY = by + Math.sin(ang) * len;
      // Mèche en S : deux points de contrôle qui ondulent
      const sw = Math.sin(t0 * 2.2 + t * 9) * len * 0.12;
      const g = x.createLinearGradient(bx, by, tipX, tipY);
      g.addColorStop(0, col1);
      g.addColorStop(1, col2);
      x.globalAlpha = alpha;
      x.fillStyle = g;
      x.beginPath();
      x.moveTo(bx - w * 0.6, by);
      x.bezierCurveTo(
        bx + Math.cos(ang - 0.6) * len * 0.35 + sw, by + Math.sin(ang - 0.6) * len * 0.35,
        bx + Math.cos(ang + 0.15) * len * 0.75 - sw, by + Math.sin(ang + 0.15) * len * 0.75,
        tipX, tipY
      );
      x.bezierCurveTo(
        bx + Math.cos(ang + 0.4) * len * 0.7 - sw, by + Math.sin(ang + 0.4) * len * 0.7 + w * 0.4,
        bx + Math.cos(ang + 0.1) * len * 0.3 + sw, by + Math.sin(ang + 0.1) * len * 0.3 + w,
        bx + w * 0.4, by + w * 1.1
      );
      x.closePath();
      x.fill();
      x.globalAlpha = 1;
    };
    const N = 16;
    for (const layer of [0, 1]) {
      for (let i = N - 1; i >= 0; i--) {
        const t = (i + layer * 0.5) / N;
        // Plus longues vers le garrot, plus courtes vers la nuque
        const len = unit * (0.07 + t * 0.1) * (layer ? 1 : 1.12);
        const w = unit * (0.028 + t * 0.03);
        // Au galop les mèches ondulent ; au saut elles se soulèvent et volent vers l'arrière
        const wave = Math.sin(t0 * 1.6 - i * 0.7 + layer) * (0.1 + jumpP * 0.3);
        const ang = 0.85 - jumpP * 0.9 + wave - layer * 0.08;
        if (layer === 0) drawLock(t, len, w, ang, deep, c.mane, 1);
        else drawLock(t, len, w * 0.8, ang, c.mane, light, 1);
      }
    }
    // Reflets fins
    x.strokeStyle = 'rgba(255,255,255,0.28)';
    x.lineWidth = Math.max(1, unit * 0.003);
    x.lineCap = 'round';
    for (let i = 0; i < 10; i++) {
      const t = (i + 0.3) / 10;
      const [bx, by] = crest(t);
      const ang = 0.8 - jumpP * 0.9 + Math.sin(t0 * 1.6 - i) * 0.1;
      const len = unit * (0.05 + t * 0.07);
      x.beginPath();
      x.moveTo(bx + 2, by + 2);
      x.quadraticCurveTo(bx + Math.cos(ang - 0.3) * len * 0.6, by + Math.sin(ang - 0.3) * len * 0.6, bx + Math.cos(ang) * len, by + Math.sin(ang) * len);
      x.stroke();
    }
  }

  // Encolure, tête, oreilles et crinière vues depuis la selle, plus les mains et les rênes
  drawHorse(x, W, H, jumpP) {
    const c = this.colors;
    const wpat = c.white || {};
    const cx = W / 2;
    const unit = Math.min(W, H * 1.2);
    const bob = Math.sin(this.gallop || 0) * unit * 0.012 * (1 - jumpP);
    const dip = jumpP * unit * 0.035; // l'encolure s'allonge vers le bas au-dessus de l'obstacle
    const topY = H * 0.685 + bob + dip; // tête bien relevée
    const baseW = unit * 0.21;
    const topW = unit * 0.075;

    // Encolure
    x.save();
    x.beginPath();
    x.moveTo(cx - baseW, H + 4);
    x.bezierCurveTo(cx - baseW * 0.8, H * 0.86, cx - topW * 1.3, topY + unit * 0.06, cx - topW, topY);
    x.lineTo(cx + topW, topY);
    x.bezierCurveTo(cx + topW * 1.3, topY + unit * 0.06, cx + baseW * 0.8, H * 0.86, cx + baseW, H + 4);
    x.closePath();
    const g = x.createLinearGradient(cx - baseW, 0, cx + baseW, 0);
    g.addColorStop(0, c.bodyDark);
    g.addColorStop(0.35, c.body);
    g.addColorStop(0.55, c.bodyLight);
    g.addColorStop(1, c.bodyDark);
    x.fillStyle = g;
    x.fill();
    x.clip();
    // Panachures visibles sur l'encolure
    const whiteFill = 'rgba(248, 247, 243, 0.97)';
    if (wpat.sb === 2 || (wpat.lp && wpat.pt)) {
      x.fillStyle = whiteFill;
      x.fillRect(0, 0, W, H);
    }
    if (wpat.to) {
      x.fillStyle = whiteFill;
      x.beginPath();
      x.ellipse(cx - baseW * 0.15, H * 1.02, baseW * 0.85, unit * 0.16, 0.1, 0, Math.PI * 2);
      x.fill();
    }
    if (wpat.o) {
      x.fillStyle = whiteFill;
      x.beginPath();
      x.ellipse(cx + baseW * 0.55, H * 0.9, baseW * 0.35, unit * 0.09, -0.4, 0, Math.PI * 2);
      x.fill();
    }
    if (wpat.lp) {
      // Taches du léopard (ou d'une robe à couverture : quelques-unes seulement)
      const n = wpat.pt ? (wpat.lp === 1 ? 26 : 6) : 0;
      x.fillStyle = c.body;
      for (let i = 0; i < n; i++) {
        const sx = cx + Math.sin(i * 12.9898) * baseW * 0.8;
        const sy = topY + ((Math.sin(i * 78.233) + 1) / 2) * (H - topY);
        x.beginPath();
        x.ellipse(sx, sy, unit * 0.018, unit * 0.012, i, 0, Math.PI * 2);
        x.fill();
      }
    }
    if (wpat.sb === 1) {
      x.fillStyle = 'rgba(255,255,255,0.55)';
      for (let i = 0; i < 40; i++) {
        const sx = cx + Math.sin(i * 3.7) * baseW * 0.9;
        const sy = H * 0.8 + ((Math.sin(i * 9.1) + 1) / 2) * H * 0.2;
        x.fillRect(sx, sy, 2, 3);
      }
    }
    x.restore();

    // Crinière : des mèches qui tombent sur le côté droit de l'encolure,
    // ondulent au galop et volent au-dessus de l'obstacle
    this.drawMane(x, cx, topY, H, unit, baseW, topW, jumpP);
    if (c.dorsal) {
      x.strokeStyle = c.dorsal;
      x.lineWidth = unit * 0.01;
      x.beginPath(); x.moveTo(cx, topY + 4); x.lineTo(cx + baseW * 0.05, H); x.stroke();
    }

    // Nuque, toupet et oreilles
    const earT = Math.sin((this.gallop || 0) * 0.5) * 0.06;
    for (const side of [-1, 1]) {
      x.save();
      x.translate(cx + side * topW * 0.62, topY + unit * 0.005);
      x.rotate(side * (0.18 + earT));
      const ew = unit * 0.028;
      const eh = unit * 0.08;
      x.beginPath();
      x.moveTo(-ew, 0);
      x.quadraticCurveTo(-ew * 0.9, -eh * 0.7, 0, -eh);
      x.quadraticCurveTo(ew * 0.9, -eh * 0.7, ew, 0);
      x.closePath();
      x.fillStyle = c.body;
      x.fill();
      // Pointe de l'oreille (noire chez le bai)
      x.beginPath();
      x.moveTo(-ew * 0.35, -eh * 0.78);
      x.quadraticCurveTo(0, -eh * 1.02, ew * 0.35, -eh * 0.78);
      x.quadraticCurveTo(0, -eh * 0.86, -ew * 0.35, -eh * 0.78);
      x.fillStyle = c.points;
      x.fill();
      x.beginPath();
      x.moveTo(-ew * 0.45, -eh * 0.1);
      x.quadraticCurveTo(0, -eh * 0.75, ew * 0.45, -eh * 0.1);
      x.fillStyle = 'rgba(0,0,0,0.22)';
      x.fill();
      x.restore();
    }
    // Toupet entre les oreilles (quelques mèches qui bougent aussi)
    x.fillStyle = c.mane;
    for (let k = -2; k <= 2; k++) {
      const sway = Math.sin((this.gallop || 0) * 1.9 + k) * unit * 0.004 - jumpP * unit * 0.01;
      x.beginPath();
      x.ellipse(cx + k * topW * 0.16, topY + unit * 0.004 + sway, topW * 0.13, unit * 0.02, k * 0.25, 0, Math.PI * 2);
      x.fill();
    }
    // Têtière du filet
    x.strokeStyle = '#5b3a29';
    x.lineWidth = unit * 0.01;
    x.beginPath();
    x.moveTo(cx - topW * 0.95, topY + unit * 0.03);
    x.quadraticCurveTo(cx, topY - unit * 0.012, cx + topW * 0.95, topY + unit * 0.03);
    x.stroke();

    // Mains (gants) et rênes
    const handY = H * 0.93 - jumpP * unit * 0.04 + bob * 0.5;
    const handDX = unit * 0.15 - jumpP * unit * 0.02;
    x.strokeStyle = '#6b4226';
    x.lineWidth = unit * 0.012;
    for (const side of [-1, 1]) {
      x.beginPath();
      x.moveTo(cx + side * handDX, handY);
      x.quadraticCurveTo(cx + side * topW * 1.4, (handY + topY) / 2, cx + side * topW * 0.98, topY + unit * 0.04);
      x.stroke();
    }
    for (const side of [-1, 1]) {
      // Manche de la veste
      x.fillStyle = '#1e3a8a';
      x.beginPath();
      x.moveTo(cx + side * (handDX + unit * 0.02), handY + unit * 0.02);
      x.lineTo(cx + side * (handDX + unit * 0.2), H + 5);
      x.lineTo(cx + side * (handDX - unit * 0.06), H + 5);
      x.closePath();
      x.fill();
      // Poing ganté
      x.fillStyle = '#2b2b33';
      x.beginPath();
      x.ellipse(cx + side * handDX, handY, unit * 0.042, unit * 0.034, side * 0.4, 0, Math.PI * 2);
      x.fill();
      x.fillStyle = 'rgba(255,255,255,0.18)';
      x.beginPath();
      x.ellipse(cx + side * handDX - side * unit * 0.012, handY - unit * 0.012, unit * 0.016, unit * 0.009, side * 0.4, 0, Math.PI * 2);
      x.fill();
    }

    // Mini-plan en incrustation
    if (this.phase === 'ride' || this.phase === 'countdown' || this.phase === 'paused') {
      const mw = Math.min(190, W * 0.34);
      const mh = mw * 0.66;
      x.save();
      x.globalAlpha = 0.92;
      this.drawMap(x, W - mw - 10, 56, mw, mh, this.index ?? 0, false);
      x.restore();
    }
  }
}

function parseRgb(css) {
  const m = String(css).match(/\d+/g) || [120, 80, 50];
  return m.slice(0, 3).map(Number);
}

function off3(d, w) {
  return d !== undefined && Math.abs(d) <= w * 0.35;
}

function roundRect(x, px, py, w, h, r) {
  x.beginPath();
  x.moveTo(px + r, py);
  x.arcTo(px + w, py, px + w, py + h, r);
  x.arcTo(px + w, py + h, px, py + h, r);
  x.arcTo(px, py + h, px, py, r);
  x.arcTo(px, py, px + w, py, r);
  x.closePath();
}

function escapeHtml(v) {
  return String(v ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
