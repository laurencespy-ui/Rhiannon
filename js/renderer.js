import { COATS } from './data.js';
import { getHorseRig, RIG } from './horseSprite.js';
import { horseFullName } from './engine.js';

export class SceneRenderer {
  constructor(canvas, engine) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.engine = engine;
    this.viewMode = 'pasture'; // 'pasture' | 'stables'
    this.time = 0;

    // Ambient particles (petals & butterflies)
    this.petals = Array.from({ length: 18 }, () => ({
      x: Math.random() * 960,
      y: Math.random() * 460,
      vx: -10 - Math.random() * 14,
      vy: 14 + Math.random() * 14,
      size: 3 + Math.random() * 3,
      rot: Math.random() * Math.PI * 2
    }));

    this.butterflies = Array.from({ length: 5 }, (_, i) => ({
      x: 150 + i * 160,
      y: 220 + Math.random() * 120,
      phase: Math.random() * Math.PI * 2,
      color: i % 2 === 0 ? '#f472b6' : '#c084fc'
    }));

    this.hitboxes = []; // { horseId, x, y, r }
  }

  setView(mode) {
    this.viewMode = mode;
  }

  update(dt) {
    this.time += dt;
    for (const p of this.petals) {
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += dt * 1.5;
      if (p.y > 460 || p.x < -10) {
        p.x = 200 + Math.random() * 820;
        p.y = -10;
      }
    }
  }

  render() {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);
    this.hitboxes = [];

    if (this.viewMode === 'pasture') {
      this.drawPasture(ctx);
    } else {
      this.drawStables(ctx);
    }
  }

  getSkyColors(minutes) {
    // 0..1440
    if (minutes >= 360 && minutes < 540) {
      // Sunrise
      return ['#fde2e4', '#fbcfe8', '#fef3c7'];
    } else if (minutes >= 540 && minutes < 1050) {
      // Day
      return ['#bae6fd', '#e0f2fe', '#fce7f3'];
    } else if (minutes >= 1050 && minutes < 1230) {
      // Sunset
      return ['#f9a8d4', '#ddd6fe', '#fde68a'];
    }
    // Starry night
    return ['#312e81', '#4c1d95', '#831843'];
  }

  drawPasture(ctx) {
    const state = this.engine.state;
    const skyColors = this.getSkyColors(state.timeMinutes);
    const skyGrad = ctx.createLinearGradient(0, 0, 0, 230);
    skyGrad.addColorStop(0, skyColors[0]);
    skyGrad.addColorStop(0.6, skyColors[1]);
    skyGrad.addColorStop(1, skyColors[2]);
    ctx.fillStyle = skyGrad;
    ctx.fillRect(0, 0, 960, 240);

    // Sun or Moon
    const isNight = state.timeMinutes < 360 || state.timeMinutes >= 1230;
    ctx.save();
    ctx.fillStyle = isNight ? '#fef9c3' : '#fde047';
    ctx.shadowColor = isNight ? '#fef08a' : '#fbbf24';
    ctx.shadowBlur = 24;
    ctx.beginPath();
    ctx.arc(820, 68, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Drifting clouds
    ctx.fillStyle = isNight ? 'rgba(255,255,255,0.22)' : 'rgba(255,255,255,0.82)';
    for (let i = 0; i < 4; i++) {
      const cx = ((this.time * (8 + i * 2) + i * 240) % 1080) - 60;
      const cy = 48 + (i % 2) * 28;
      this.drawCloud(ctx, cx, cy, 0.8 + (i % 2) * 0.25);
    }

    // Distant pastel hills
    ctx.fillStyle = '#bbf7d0';
    ctx.beginPath();
    ctx.moveTo(0, 210);
    ctx.quadraticCurveTo(220, 145, 480, 195);
    ctx.quadraticCurveTo(730, 235, 960, 170);
    ctx.lineTo(960, 250);
    ctx.lineTo(0, 250);
    ctx.closePath();
    ctx.fill();

    // Main meadow
    const meadowGrad = ctx.createLinearGradient(0, 185, 0, 460);
    meadowGrad.addColorStop(0, '#86efac');
    meadowGrad.addColorStop(1, '#4ade80');
    ctx.fillStyle = meadowGrad;
    ctx.fillRect(0, 195, 960, 265);

    // White wooden fence
    this.drawFence(ctx, 195);

    // Cherry blossom trees
    this.drawSakuraTree(ctx, 105, 195, 1.0);
    this.drawSakuraTree(ctx, 845, 198, 0.9);

    // Optional Petal Fountain
    if ((state.upgrades.petal_fountain || 0) > 0) {
      this.drawFountain(ctx, 480, 248);
    }

    // Wildflowers
    const flowerColors = ['#f472b6', '#fef08a', '#ffffff', '#c084fc'];
    for (let i = 0; i < 28; i++) {
      const fx = (i * 97 + 30) % 920 + 20;
      const fy = 225 + ((i * 53) % 210);
      ctx.fillStyle = flowerColors[i % flowerColors.length];
      ctx.beginPath();
      ctx.arc(fx, fy, 3.2, 0, Math.PI * 2);
      ctx.fill();
    }

    // Horses sorted by Y for depth
    const sorted = [...state.horses].sort((a, b) => a.y - b.y);
    for (const horse of sorted) {
      const isSelected = horse.id === state.selectedHorseId;
      const isMoving = horse.grazingTimer <= 0;
      this.drawHorse(ctx, horse, horse.x, horse.y, {
        scale: horse.isFoal ? 0.68 : 1.0,
        dir: horse.dir,
        walking: isMoving,
        grazing: !isMoving,
        selected: isSelected
      });
      const hs = horse.isFoal ? 0.68 : 1.0;
      this.hitboxes.push({ horseId: horse.id, x: horse.x, y: horse.y - 52 * hs, r: 50 * hs });
    }

    // Butterflies
    for (const b of this.butterflies) {
      const bx = b.x + Math.sin(this.time * 1.1 + b.phase) * 38;
      const by = b.y + Math.cos(this.time * 1.7 + b.phase) * 16;
      const wing = Math.abs(Math.sin(this.time * 10 + b.phase)) * 5 + 2;
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.ellipse(bx - 3, by, wing, 4, -0.3, 0, Math.PI * 2);
      ctx.ellipse(bx + 3, by, wing, 4, 0.3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Falling sakura petals
    ctx.fillStyle = 'rgba(251, 207, 232, 0.88)';
    for (const p of this.petals) {
      ctx.save();
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.beginPath();
      ctx.ellipse(0, 0, p.size, p.size * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  drawCloud(ctx, x, y, s) {
    ctx.beginPath();
    ctx.arc(x, y, 18 * s, 0, Math.PI * 2);
    ctx.arc(x + 16 * s, y - 6 * s, 22 * s, 0, Math.PI * 2);
    ctx.arc(x + 36 * s, y, 16 * s, 0, Math.PI * 2);
    ctx.fill();
  }

  drawFence(ctx, y) {
    ctx.fillStyle = '#fff5f7';
    ctx.strokeStyle = '#fbcfe8';
    ctx.lineWidth = 1.5;
    ctx.fillRect(0, y - 18, 960, 5);
    ctx.fillRect(0, y - 7, 960, 5);
    for (let x = 20; x < 960; x += 64) {
      ctx.fillRect(x, y - 28, 7, 32);
      ctx.strokeRect(x, y - 28, 7, 32);
    }
  }

  drawSakuraTree(ctx, x, y, s) {
    ctx.save();
    ctx.translate(x, y);
    ctx.scale(s, s);
    // Trunk
    ctx.fillStyle = '#8b5e3c';
    ctx.beginPath();
    ctx.moveTo(-10, 0);
    ctx.lineTo(-6, -68);
    ctx.lineTo(8, -68);
    ctx.lineTo(12, 0);
    ctx.closePath();
    ctx.fill();

    // Blossoms
    const puffs = [
      [0, -90, 42, '#f9a8d4'],
      [-32, -74, 30, '#fbcfe8'],
      [34, -76, 32, '#fbcfe8'],
      [-10, -110, 32, '#fce7f3'],
      [18, -104, 28, '#f472b6']
    ];
    for (const [px, py, pr, col] of puffs) {
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(px, py, pr, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  drawFountain(ctx, x, y) {
    ctx.save();
    ctx.translate(x, y);
    ctx.fillStyle = '#f8fafc';
    ctx.strokeStyle = '#fbcfe8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 8, 34, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#bae6fd';
    ctx.beginPath();
    ctx.ellipse(0, 6, 26, 8, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = '#fce7f3';
    ctx.fillRect(-5, -18, 10, 24);
    // Water sparkle
    const splash = Math.sin(this.time * 6) * 3;
    ctx.fillStyle = '#e0f2fe';
    ctx.beginPath();
    ctx.arc(0, -22 + splash * 0.4, 7, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  drawStables(ctx) {
    const state = this.engine.state;
    // Cozy pastel barn background
    const wallGrad = ctx.createLinearGradient(0, 0, 0, 460);
    wallGrad.addColorStop(0, '#fff1f2');
    wallGrad.addColorStop(1, '#fce7f3');
    ctx.fillStyle = wallGrad;
    ctx.fillRect(0, 0, 960, 460);

    // Wooden rafters at top
    ctx.fillStyle = '#d6a27e';
    ctx.fillRect(0, 0, 960, 26);
    for (let x = 80; x < 960; x += 160) {
      ctx.fillRect(x, 0, 14, 52);
    }

    // Floor
    ctx.fillStyle = '#f3e8ff';
    ctx.fillRect(0, 420, 960, 40);

    // Disposition qui s'adapte au nombre de boxes pour que tout tienne dans le cadre.
    // Chaque box est dessiné à une taille de référence puis mis à l'échelle.
    const maxBoxes = state.maxBoxes;
    const MARGIN = 20;
    const TOP = 40;
    const BOTTOM = 418;
    let best = null;
    for (let cols = 2; cols <= 8; cols++) {
      const rows = Math.ceil(maxBoxes / cols);
      const W0 = 212;
      const H0 = rows === 1 ? 300 : 172;
      const gap = 16;
      const kW = (960 - 2 * MARGIN - (cols - 1) * gap) / (cols * W0);
      const kH = (BOTTOM - TOP - (rows - 1) * gap) / (rows * H0);
      const k = Math.min(kW, kH, 1.25);
      if (!best || k > best.k + 0.001) best = { cols, rows, W0, H0, gap, k };
    }
    const { cols, rows, W0, H0, gap, k } = best;
    const boxW = W0 * k;
    const boxH = H0 * k;
    const startX = (960 - cols * boxW - (cols - 1) * gap) / 2;
    const startY = TOP + (BOTTOM - TOP - rows * boxH - (rows - 1) * gap) / 2;

    for (let i = 0; i < maxBoxes; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bx = startX + col * (boxW + gap);
      const by = startY + row * (boxH + gap);
      const horse = state.horses[i] || null;
      const isSelected = horse && horse.id === state.selectedHorseId;

      ctx.save();
      ctx.translate(bx, by);
      ctx.scale(k, k);

      // Box frame
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = isSelected ? '#ec4899' : '#e2b49a';
      ctx.lineWidth = isSelected ? 3.5 : 2;
      this.roundRect(ctx, 0, 0, W0, H0, 14, true, true);

      // Arched window
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(W0 / 2, 34, 18, Math.PI, 0);
      ctx.lineTo(W0 / 2 + 18, 54);
      ctx.lineTo(W0 / 2 - 18, 54);
      ctx.closePath();
      ctx.fill();

      // Straw bedding
      const cleanRatio = horse ? horse.cleanliness / 100 : 1;
      ctx.fillStyle = cleanRatio > 0.45 ? '#fde68a' : '#d6b88d';
      ctx.fillRect(10, H0 - 36, W0 - 20, 26);

      // Wooden half-door
      ctx.fillStyle = '#e6b89c';
      ctx.fillRect(8, H0 - 58, W0 - 16, 22);
      ctx.strokeStyle = '#c89678';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(8, H0 - 58, W0 - 16, 22);

      // Nameplate (largeur et taille adaptées au nom complet, affixe compris)
      const plate = horse ? horseFullName(horse) : `Box ${i + 1} (Libre)`;
      let fontPx = 12;
      ctx.font = `bold ${fontPx}px Nunito, sans-serif`;
      while (ctx.measureText(plate).width > W0 - 28 && fontPx > 8) {
        fontPx -= 1;
        ctx.font = `bold ${fontPx}px Nunito, sans-serif`;
      }
      const plateW = Math.max(104, Math.min(W0 - 12, ctx.measureText(plate).width + 18));
      ctx.fillStyle = '#fff';
      this.roundRect(ctx, W0 / 2 - plateW / 2, 6, plateW, 22, 10, true, false);
      ctx.fillStyle = '#be185d';
      ctx.textAlign = 'center';
      ctx.fillText(plate, W0 / 2, 21);

      if (horse) {
        this.drawHorse(ctx, horse, W0 / 2, H0 - 42, {
          scale: horse.isFoal ? 0.62 : rows === 1 ? 0.92 : 0.74,
          dir: 1,
          walking: false,
          grazing: false,
          selected: isSelected,
          hideLabel: true
        });
      } else {
        ctx.fillStyle = '#a78bfa';
        ctx.font = 'bold 13px Nunito, sans-serif';
        ctx.fillText('✨ Place disponible', W0 / 2, H0 / 2 + 8);
      }
      ctx.restore();

      if (horse) {
        // Zone de clic : tout le box (plus facile à toucher sur téléphone)
        this.hitboxes.push({ horseId: horse.id, x: bx + boxW / 2, y: by + boxH / 2, w: boxW, h: boxH });
      }
    }
  }

  drawHorse(ctx, horse, x, y, opts) {
    const coat = COATS[horse.coatId] || COATS.alezan;
    const rig = getHorseRig(coat, horse.marking, horse.greyLevel, horse.patternSeed);
    if (!rig) {
      // Le sprite n'est pas encore chargé : ancien dessin en attendant
      this.drawHorseVector(ctx, horse, x, y, opts);
      return;
    }

    const s = (opts.scale || 1) * 0.92;
    const dir = opts.dir || 1;
    const off = horse.animOffset || 0;
    const drawW = 112 * s;
    const k = drawW / RIG.width; // taille d'un pixel du sprite à l'écran
    const drawH = RIG.height * k;

    ctx.save();
    ctx.translate(x, y);

    // Selection halo
    if (opts.selected) {
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 3 * s, 44 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(74, 44, 64, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 40 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    // ---- Pose de la marionnette ----
    const t = this.time;
    const walkP = t * 7 + off;
    const pose = { bob: 0, tilt: 0, neck: 0, tail: 0, legs: {} };

    if (opts.walking) {
      pose.bob = -Math.abs(Math.cos(walkP)) * 6;
      pose.neck = Math.sin(walkP * 2) * 0.03;
      pose.tail = Math.sin(walkP) * 0.1;
      for (const [name, leg] of Object.entries(RIG.legs)) {
        const ph = walkP + leg.phase;
        const isFore = name.endsWith('Fore');
        const swing = Math.sin(ph) * (isFore ? 0.3 : 0.24);
        // la jambe se plie quand elle revient vers l'avant (pied levé)
        const lift = Math.max(0, Math.cos(ph));
        pose.legs[name] = { hip: swing, knee: -lift * (isFore ? 0.75 : 0.5) };
      }
    } else if (opts.grazing) {
      // Encolure baissée + petits coups de dents
      pose.neck = -0.95 + Math.sin(t * 5 + off) * 0.04 + Math.sin(t * 0.7 + off) * 0.05;
      pose.tilt = -0.04;
      pose.tail = Math.sin(t * 1.3 + off) * 0.12;
    } else {
      // Au repos : respiration, tête qui bouge un peu, coup de queue
      pose.bob = Math.sin(t * 2.2 + off) * 0.8;
      pose.neck = Math.sin(t * 0.9 + off) * 0.05;
      const swish = Math.max(0, Math.sin(t * 0.8 + off * 3));
      pose.tail = Math.sin(t * 6 + off) * 0.18 * swish * swish;
    }

    const P = rig.parts;
    const drawPart = (part) => ctx.drawImage(part.canvas, part.x, part.y);
    const rotAround = ([px, py], a, fn) => {
      ctx.save();
      ctx.translate(px, py);
      ctx.rotate(a);
      ctx.translate(-px, -py);
      fn();
      ctx.restore();
    };
    const drawLeg = (name) => {
      const leg = RIG.legs[name];
      const lp = pose.legs[name] || { hip: 0, knee: 0 };
      rotAround(leg.hip, lp.hip, () => {
        rotAround(leg.kneeP, lp.knee, () => drawPart(P[name + 'Lower']));
        drawPart(P[name + 'Upper']);
      });
    };

    ctx.save();
    ctx.translate(0, 4 * s);
    // Le modèle regarde vers la gauche : on le retourne quand dir = 1 (vers la droite)
    ctx.scale(dir === 1 ? -k : k, k);
    ctx.translate(0, pose.bob);
    ctx.rotate(pose.tilt);
    ctx.translate(-RIG.width / 2, -RIG.height);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    rotAround(RIG.tailPivot, pose.tail, () => drawPart(P.tail));
    drawLeg('farHind');
    drawLeg('farFore');
    drawLeg('nearHind');
    drawLeg('nearFore');
    drawPart(P.body);
    rotAround(RIG.neckPivot, pose.neck, () => drawPart(P.neck));
    ctx.restore();

    // Nameplate & pregnant icon
    if (!opts.hideLabel) {
      ctx.font = 'bold 11px Nunito, sans-serif';
      ctx.textAlign = 'center';
      const label = horse.pregnant ? `💕 ${horseFullName(horse)}` : horseFullName(horse);
      const tw = ctx.measureText(label).width + 12;
      const ly = -drawH - 14;
      ctx.fillStyle = opts.selected ? '#ec4899' : 'rgba(255,255,255,0.88)';
      this.roundRect(ctx, -tw / 2, ly, tw, 17, 8, true, false);
      ctx.fillStyle = opts.selected ? '#ffffff' : '#4a2c40';
      ctx.fillText(label, 0, ly + 12);
    }

    ctx.restore();
  }

  drawHorseVector(ctx, horse, x, y, opts) {
    const coat = COATS[horse.coatId] || COATS.alezan;
    const s = (opts.scale || 1) * 0.92;
    const dir = opts.dir || 1;
    const walkPhase = opts.walking ? Math.sin(this.time * 6.5 + horse.animOffset) : 0;
    const headBob = opts.grazing ? 8 : Math.sin(this.time * 2.2 + horse.animOffset) * 1.3;
    const softEdge = 'rgba(92, 52, 46, 0.22)';

    ctx.save();
    ctx.translate(x, y);

    // Selection halo
    if (opts.selected) {
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.ellipse(0, 3 * s, 38 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(74, 44, 64, 0.14)';
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 34 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(dir * s, s);

    // 1. Flowing Tail (soft, layered locks, no harsh outline)
    const tailWave = Math.sin(this.time * 3 + horse.animOffset) * 3.5;
    ctx.fillStyle = coat.mane;
    ctx.beginPath();
    ctx.moveTo(-30, -54);
    ctx.bezierCurveTo(-48, -52 + tailWave, -56, -24 + tailWave, -44, -7);
    ctx.quadraticCurveTo(-39, -15, -36, -6);
    ctx.bezierCurveTo(-32, -22, -33, -40, -25, -48);
    ctx.closePath();
    ctx.fill();

    // 2. Far-side legs (softly shaded)
    const swing = walkPhase * 7;
    this.drawSmoothLeg(ctx, -23, -38, -26 - swing * 0.6, 0, coat.body, true, true, horse.marking === 'Balzanes');
    this.drawSmoothLeg(ctx, 20, -38, 18 + swing * 0.6, 0, coat.body, false, true, horse.marking === 'Balzanes');

    // 3. Unified Body + Neck + Head Silhouette (seamless curves, no boxy seams)
    ctx.save();
    if (opts.grazing) {
      // Slightly tilt body/neck forward when grazing
    }

    const bodyGrad = ctx.createLinearGradient(0, -96, 0, -30);
    bodyGrad.addColorStop(0, coat.body);
    bodyGrad.addColorStop(1, coat.body);

    ctx.beginPath();
    // Start at croup -> back -> withers -> arched neck crest -> poll -> forehead -> muzzle -> chin -> throat -> chest -> belly -> hindquarters
    ctx.moveTo(-30, -52);
    ctx.bezierCurveTo(-24, -64, -8, -62, 2, -60); // croup & back
    ctx.bezierCurveTo(10, -59, 17, -63, 21, -60); // withers
    if (opts.grazing) {
      // Grazing: neck bends down gracefully
      ctx.bezierCurveTo(30, -52, 42, -34, 48, -16);
      ctx.lineTo(54, -4); // muzzle near grass
      ctx.bezierCurveTo(50, 2, 42, 0, 38, -8);
      ctx.bezierCurveTo(34, -20, 28, -32, 28, -36);
    } else {
      const hb = headBob * 0.4;
      ctx.bezierCurveTo(25, -72 + hb, 31, -86 + hb, 36, -94 + hb); // arched neck crest
      ctx.lineTo(53, -89 + hb); // nose bridge
      ctx.bezierCurveTo(61, -86 + hb, 63, -80 + hb, 59, -75 + hb); // muzzle tip
      ctx.bezierCurveTo(54, -73 + hb, 47, -75 + hb, 43, -78 + hb); // chin
      ctx.bezierCurveTo(38, -77 + hb, 39, -62 + hb, 32, -46); // throatlatch to chest
    }
    ctx.bezierCurveTo(34, -39, 30, -34, 24, -34); // chest bottom
    ctx.bezierCurveTo(10, -31, -12, -32, -26, -37); // belly
    ctx.bezierCurveTo(-34, -40, -35, -47, -30, -52); // hindquarters
    ctx.closePath();

    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Clip patterns & soft volume shading inside unified silhouette
    ctx.save();
    ctx.clip();

    // Soft belly & underside shading
    ctx.fillStyle = 'rgba(74, 34, 24, 0.14)';
    ctx.beginPath();
    ctx.ellipse(-2, -31, 36, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    // Soft top highlight along back & neck
    ctx.fillStyle = 'rgba(255, 255, 255, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, -61, 24, 5, 0, 0, Math.PI * 2);
    ctx.fill();

    if (coat.pattern === 'dapple') {
      ctx.fillStyle = 'rgba(255,255,255,0.42)';
      for (const [dx, dy, dr] of [[-12, -48, 4.5], [2, -45, 4], [-4, -54, 3.5], [14, -48, 4]]) {
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (coat.pattern === 'pinto') {
      ctx.fillStyle = coat.patch;
      ctx.beginPath();
      ctx.ellipse(-10, -49, 13, 10, 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(14, -44, 10, 8, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (coat.pattern === 'starry') {
      ctx.fillStyle = '#fde047';
      for (const [sx, sy] of [[-14, -50], [0, -52], [12, -44], [-4, -42]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 2.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    if (!opts.grazing) {
      const hb = headBob * 0.4;
      // Soft lighter muzzle tip
      ctx.fillStyle = 'rgba(255, 242, 232, 0.35)';
      ctx.beginPath();
      ctx.ellipse(58, -79 + hb, 7, 6, 0, 0, Math.PI * 2);
      ctx.fill();

      // Head markings
      if (horse.marking === 'Étoile au front') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.ellipse(44, -90 + hb, 2.4, 3.1, 0.3, 0, Math.PI * 2);
        ctx.fill();
      } else if (horse.marking === 'Liste blanche') {
        ctx.fillStyle = '#ffffff';
        ctx.beginPath();
        ctx.moveTo(44, -92 + hb);
        ctx.lineTo(58, -83 + hb);
        ctx.lineTo(56, -80 + hb);
        ctx.lineTo(42, -89 + hb);
        ctx.closePath();
        ctx.fill();
      }
    }
    ctx.restore();

    // Very subtle soft edge on unified body (re-trace body path cleanly? No, skip harsh stroke!)
    ctx.strokeStyle = softEdge;
    ctx.lineWidth = 0.9;
    ctx.stroke();
    ctx.restore();

    // 4. Near-side legs (seamless blend at shoulder/hip)
    this.drawSmoothLeg(ctx, -17, -38, -19 + swing * 0.6, 2, coat.body, true, false, horse.marking === 'Balzanes');
    this.drawSmoothLeg(ctx, 25, -38, 27 - swing * 0.6, 2, coat.body, false, false, horse.marking === 'Balzanes');

    // 5. Mane, Ears, Forelock & Face Details
    if (!opts.grazing) {
      const hb = headBob * 0.4;

      // Flowing Mane along neck crest
      ctx.fillStyle = coat.mane;
      ctx.beginPath();
      ctx.moveTo(35, -94 + hb);
      ctx.quadraticCurveTo(25, -88 + hb, 24, -81 + hb);
      ctx.quadraticCurveTo(19, -74 + hb, 20, -68 + hb);
      ctx.quadraticCurveTo(15, -62 + hb, 16, -55);
      ctx.quadraticCurveTo(22, -60, 26, -72 + hb);
      ctx.quadraticCurveTo(31, -83 + hb, 37, -90 + hb);
      ctx.closePath();
      ctx.fill();

      // Pointed Ears
      ctx.fillStyle = coat.body;
      ctx.beginPath();
      ctx.moveTo(38, -93 + hb);
      ctx.lineTo(41, -104 + hb);
      ctx.lineTo(45, -93 + hb);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(33, -92 + hb);
      ctx.lineTo(35, -104 + hb);
      ctx.lineTo(39, -93 + hb);
      ctx.closePath();
      ctx.fill();

      // Forelock
      ctx.fillStyle = coat.mane;
      ctx.beginPath();
      ctx.moveTo(37, -94 + hb);
      ctx.quadraticCurveTo(46, -97 + hb, 48, -88 + hb);
      ctx.lineTo(44, -90 + hb);
      ctx.lineTo(42, -87 + hb);
      ctx.quadraticCurveTo(39, -90 + hb, 37, -92 + hb);
      ctx.closePath();
      ctx.fill();

      // Expressive Eye + Eyelash + Soft Cheek
      ctx.fillStyle = '#2d1e2f';
      ctx.beginPath();
      ctx.ellipse(45, -88 + hb, 2.3, 2.6, -0.15, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(45.7, -88.8 + hb, 0.9, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = '#3b242c';
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(43, -90 + hb);
      ctx.lineTo(41.5, -91.2 + hb);
      ctx.stroke();

      ctx.fillStyle = 'rgba(244, 114, 182, 0.28)';
      ctx.beginPath();
      ctx.ellipse(47, -82 + hb, 3.2, 2.0, 0, 0, Math.PI * 2);
      ctx.fill();

      // Soft Nostril
      ctx.fillStyle = 'rgba(74, 44, 64, 0.45)';
      ctx.beginPath();
      ctx.ellipse(58, -81 + hb, 1.4, 0.9, -0.4, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();

    // Nameplate & pregnant icon
    if (!opts.hideLabel) {
      ctx.font = 'bold 11px Nunito, sans-serif';
      ctx.textAlign = 'center';
      const label = horse.pregnant ? `💕 ${horseFullName(horse)}` : horseFullName(horse);
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = opts.selected ? '#ec4899' : 'rgba(255,255,255,0.88)';
      this.roundRect(ctx, -tw / 2, -108 * s, tw, 17, 8, true, false);
      ctx.fillStyle = opts.selected ? '#ffffff' : '#4a2c40';
      ctx.fillText(label, 0, -96 * s);
    }

    ctx.restore();
  }

  drawSmoothLeg(ctx, x1, y1, x2, y2, bodyCol, isHind, isFar, hasSocks) {
    ctx.save();
    const midX = isHind ? x1 - 4.2 : x1 + 1.8;
    const midY = (y1 + y2) * 0.52;

    ctx.beginPath();
    ctx.moveTo(x1 - 4.2, y1);
    ctx.lineTo(midX - 2.3, midY);
    ctx.lineTo(x2 - 2.0, y2 - 3);
    ctx.lineTo(x2 + 2.0, y2 - 3);
    ctx.lineTo(midX + 2.3, midY);
    ctx.lineTo(x1 + 4.2, y1);
    ctx.closePath();

    ctx.fillStyle = bodyCol;
    ctx.fill();

    // Optional Balzanes (white socks) + far-leg shade
    ctx.save();
    ctx.clip();
    if (hasSocks) {
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(x2 - 6, y2 - 14, 14, 12);
    }
    if (isFar) {
      ctx.fillStyle = 'rgba(74, 34, 24, 0.18)';
      ctx.fillRect(Math.min(x1, x2) - 10, y1 - 2, 24, y2 - y1 + 4);
    }
    ctx.restore();

    // Hoof (soft dark grey-brown, no harsh ink)
    ctx.fillStyle = '#5c4b51';
    ctx.beginPath();
    ctx.moveTo(x2 - 2.2, y2 - 3);
    ctx.lineTo(x2 + 2.2, y2 - 3);
    ctx.lineTo(x2 + 3.1, y2 + 1.5);
    ctx.lineTo(x2 - 2.4, y2 + 1.5);
    ctx.closePath();
    ctx.fill();

    ctx.restore();
  }

  roundRect(ctx, x, y, w, h, r, fill, stroke) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
    if (fill) ctx.fill();
    if (stroke) ctx.stroke();
  }

  findHorseAt(canvasX, canvasY) {
    for (let i = this.hitboxes.length - 1; i >= 0; i--) {
      const hb = this.hitboxes[i];
      const dx = canvasX - hb.x;
      const dy = canvasY - hb.y;
      // Zone rectangulaire (box de l'écurie) ou ronde (cheval au pré)
      if (hb.w ? Math.abs(dx) <= hb.w / 2 && Math.abs(dy) <= hb.h / 2 : dx * dx + dy * dy <= hb.r * hb.r) {
        return hb.horseId;
      }
    }
    return null;
  }
}
