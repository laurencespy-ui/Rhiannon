import { COATS } from './data.js';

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
      this.hitboxes.push({ horseId: horse.id, x: horse.x, y: horse.y - 36, r: 44 });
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

    const maxBoxes = state.maxBoxes;
    const cols = maxBoxes <= 4 ? 4 : maxBoxes <= 6 ? 3 : 4;
    const rows = Math.ceil(maxBoxes / cols);
    const boxW = cols === 3 ? 270 : 212;
    const boxH = rows === 1 ? 310 : 172;
    const startX = (960 - cols * boxW - (cols - 1) * 18) / 2;
    const startY = rows === 1 ? 82 : 56;

    for (let i = 0; i < maxBoxes; i++) {
      const col = i % cols;
      const row = Math.floor(i / cols);
      const bx = startX + col * (boxW + 18);
      const by = startY + row * (boxH + 18);
      const horse = state.horses[i] || null;
      const isSelected = horse && horse.id === state.selectedHorseId;

      // Box frame
      ctx.fillStyle = '#fffbeb';
      ctx.strokeStyle = isSelected ? '#ec4899' : '#e2b49a';
      ctx.lineWidth = isSelected ? 3.5 : 2;
      this.roundRect(ctx, bx, by, boxW, boxH, 14, true, true);

      // Arched window
      ctx.fillStyle = '#e0f2fe';
      ctx.beginPath();
      ctx.arc(bx + boxW / 2, by + 34, 18, Math.PI, 0);
      ctx.lineTo(bx + boxW / 2 + 18, by + 54);
      ctx.lineTo(bx + boxW / 2 - 18, by + 54);
      ctx.closePath();
      ctx.fill();

      // Straw bedding
      const cleanRatio = horse ? horse.cleanliness / 100 : 1;
      ctx.fillStyle = cleanRatio > 0.45 ? '#fde68a' : '#d6b88d';
      ctx.fillRect(bx + 10, by + boxH - 36, boxW - 20, 26);

      // Wooden half-door
      ctx.fillStyle = '#e6b89c';
      ctx.fillRect(bx + 8, by + boxH - 58, boxW - 16, 22);
      ctx.strokeStyle = '#c89678';
      ctx.lineWidth = 1.5;
      ctx.strokeRect(bx + 8, by + boxH - 58, boxW - 16, 22);

      // Nameplate
      ctx.fillStyle = '#fff';
      this.roundRect(ctx, bx + boxW / 2 - 52, by + 6, 104, 22, 10, true, false);
      ctx.fillStyle = '#be185d';
      ctx.font = 'bold 12px Nunito, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(horse ? horse.name : `Box ${i + 1} (Libre)`, bx + boxW / 2, by + 21);

      if (horse) {
        const hx = bx + boxW / 2;
        const hy = by + boxH - 42;
        this.drawHorse(ctx, horse, hx, hy, {
          scale: horse.isFoal ? 0.62 : rows === 1 ? 0.92 : 0.74,
          dir: 1,
          walking: false,
          grazing: false,
          selected: isSelected,
          hideLabel: true
        });
        this.hitboxes.push({ horseId: horse.id, x: hx, y: hy - 32, r: 46 });
      } else {
        ctx.fillStyle = '#a78bfa';
        ctx.font = 'bold 13px Nunito, sans-serif';
        ctx.fillText('✨ Place disponible', bx + boxW / 2, by + boxH / 2 + 8);
      }
    }
  }

  drawHorse(ctx, horse, x, y, opts) {
    const coat = COATS[horse.coatId] || COATS.alezan;
    const s = (opts.scale || 1) * 0.88;
    const dir = opts.dir || 1;
    const walkPhase = opts.walking ? Math.sin(this.time * 6.5 + horse.animOffset) : 0;
    const headBob = opts.grazing ? 10 : Math.sin(this.time * 2.2 + horse.animOffset) * 1.4;
    const ink = '#23181e';

    ctx.save();
    ctx.translate(x, y);

    // Selection halo
    if (opts.selected) {
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.ellipse(0, 3 * s, 38 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Ground shadow
    ctx.fillStyle = 'rgba(74, 44, 64, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 3 * s, 34 * s, 8 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(dir * s, s);

    // 1. Flowing Tail (tapered locks with outline)
    const tailWave = Math.sin(this.time * 3 + horse.animOffset) * 3.5;
    ctx.fillStyle = coat.mane;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.7;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(-30, -54);
    ctx.bezierCurveTo(-48, -52 + tailWave, -55, -24 + tailWave, -44, -8);
    ctx.lineTo(-40, -14);
    ctx.lineTo(-37, -7);
    ctx.bezierCurveTo(-33, -22, -33, -40, -26, -48);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 2. Far-side legs (slightly darker cel-shaded)
    const swing = walkPhase * 7;
    this.drawVectorLeg(ctx, -23, -38, -26 - swing * 0.6, 0, coat.body, ink, true, true, horse.marking === 'Balzanes');
    this.drawVectorLeg(ctx, 21, -38, 19 + swing * 0.6, 0, coat.body, ink, false, true, horse.marking === 'Balzanes');

    // 3. Body (sleek equine barrel, withers, chest, hindquarters)
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(-30, -52);
    ctx.bezierCurveTo(-24, -64, -8, -62, 2, -60);
    ctx.bezierCurveTo(12, -59, 20, -64, 26, -60);
    ctx.bezierCurveTo(35, -54, 36, -40, 27, -34);
    ctx.bezierCurveTo(12, -31, -12, -32, -26, -37);
    ctx.bezierCurveTo(-34, -40, -35, -47, -30, -52);
    ctx.closePath();

    ctx.fillStyle = coat.body;
    ctx.fill();

    // Clip patterns & belly cel-shading inside body
    ctx.save();
    ctx.clip();

    // Belly shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.13)';
    ctx.beginPath();
    ctx.ellipse(-2, -32, 34, 9, 0, 0, Math.PI * 2);
    ctx.fill();

    if (coat.pattern === 'dapple') {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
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
    ctx.restore();

    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Subtle anatomical shoulder & flank lines
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(18, -52);
    ctx.quadraticCurveTo(22, -42, 26, -36);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-18, -42);
    ctx.quadraticCurveTo(-22, -39, -25, -36);
    ctx.stroke();
    ctx.restore();

    // 4. Near-side legs
    this.drawVectorLeg(ctx, -17, -38, -19 + swing * 0.6, 2, coat.body, ink, true, false, horse.marking === 'Balzanes');
    this.drawVectorLeg(ctx, 25, -38, 27 - swing * 0.6, 2, coat.body, ink, false, false, horse.marking === 'Balzanes');

    // 5. Neck, Mane & Sculpted Head
    ctx.save();
    ctx.translate(20, -52 + headBob * 0.4);
    ctx.rotate(opts.grazing ? 0.85 : 0);

    // Neck
    ctx.fillStyle = coat.body;
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-6, 8);
    ctx.bezierCurveTo(0, -14, 7, -32, 16, -42);
    ctx.lineTo(27, -33);
    ctx.bezierCurveTo(20, -15, 14, 2, 9, 14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Neck muscle line
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(15, -31);
    ctx.quadraticCurveTo(10, -14, 6, 4);
    ctx.stroke();

    // Layered Mane along neck crest
    ctx.fillStyle = coat.mane;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(14, -42);
    ctx.quadraticCurveTo(4, -36, 3, -30);
    ctx.quadraticCurveTo(-1, -24, 0, -18);
    ctx.quadraticCurveTo(-5, -12, -4, -4);
    ctx.quadraticCurveTo(2, -10, 6, -22);
    ctx.quadraticCurveTo(10, -32, 16, -38);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Head
    ctx.save();
    ctx.translate(20, -37);

    ctx.fillStyle = coat.body;
    ctx.lineWidth = 1.9;
    ctx.beginPath();
    ctx.moveTo(-6, -8); // poll
    ctx.lineTo(13, -2); // bridge of nose
    ctx.bezierCurveTo(21, 1, 24, 7, 20, 12); // muzzle tip
    ctx.bezierCurveTo(15, 14, 8, 12, 2, 9); // chin
    ctx.bezierCurveTo(-4, 9, -9, 5, -8, -3); // cheek
    ctx.closePath();
    ctx.fill();

    // Lighter soft muzzle tip
    ctx.save();
    ctx.clip();
    ctx.fillStyle = 'rgba(255, 240, 230, 0.35)';
    ctx.beginPath();
    ctx.ellipse(19, 8, 7, 6, 0, 0, Math.PI * 2);
    ctx.fill();

    // Head markings (Étoile / Liste blanche)
    if (horse.marking === 'Étoile au front') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(4, -3, 2.5, 3.2, 0.3, 0, Math.PI * 2);
      ctx.fill();
    } else if (horse.marking === 'Liste blanche') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.moveTo(4, -5);
      ctx.lineTo(18, 4);
      ctx.lineTo(16, 7);
      ctx.lineTo(2, -2);
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();

    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.9;
    ctx.stroke();

    // Cheekbone curve
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.arc(-2, 2, 5.5, -0.3, 1.4);
    ctx.stroke();

    // Pointed Ears (back + front)
    ctx.fillStyle = coat.body;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-2, -7);
    ctx.lineTo(1, -18);
    ctx.lineTo(5, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(-7, -6);
    ctx.lineTo(-5, -18);
    ctx.lineTo(-1, -7);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Forelock (tufts)
    ctx.fillStyle = coat.mane;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-3, -8);
    ctx.quadraticCurveTo(6, -11, 8, -2);
    ctx.lineTo(4, -4);
    ctx.lineTo(2, -1);
    ctx.quadraticCurveTo(-1, -4, -3, -6);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Expressive Eye + Eyelash
    ctx.fillStyle = '#1e141a';
    ctx.beginPath();
    ctx.ellipse(5, -1, 2.3, 2.6, -0.15, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(5.7, -1.8, 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(3, -3);
    ctx.lineTo(1.5, -4.2);
    ctx.stroke();

    // Nostril & Smile
    ctx.fillStyle = 'rgba(35, 24, 30, 0.7)';
    ctx.beginPath();
    ctx.ellipse(18, 6, 1.5, 1.0, -0.4, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();
    ctx.restore();

    // Nameplate & pregnant icon
    if (!opts.hideLabel) {
      ctx.font = 'bold 11px Nunito, sans-serif';
      ctx.textAlign = 'center';
      const label = horse.pregnant ? `💕 ${horse.name}` : horse.name;
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = opts.selected ? '#ec4899' : 'rgba(255,255,255,0.88)';
      this.roundRect(ctx, -tw / 2, -96 * s, tw, 17, 8, true, false);
      ctx.fillStyle = opts.selected ? '#ffffff' : '#4a2c40';
      ctx.fillText(label, 0, -84 * s);
    }

    ctx.restore();
  }

  drawVectorLeg(ctx, x1, y1, x2, y2, bodyCol, ink, isHind, isFar, hasSocks) {
    ctx.save();
    const midX = isHind ? x1 - 4.5 : x1 + 2;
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
      ctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
      ctx.fillRect(Math.min(x1, x2) - 10, y1 - 2, 24, y2 - y1 + 4);
    }
    ctx.restore();

    ctx.strokeStyle = ink;
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Hoof
    ctx.fillStyle = '#4b5563';
    ctx.beginPath();
    ctx.moveTo(x2 - 2.2, y2 - 3);
    ctx.lineTo(x2 + 2.2, y2 - 3);
    ctx.lineTo(x2 + 3.2, y2 + 1.5);
    ctx.lineTo(x2 - 2.4, y2 + 1.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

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
      if (dx * dx + dy * dy <= hb.r * hb.r) {
        return hb.horseId;
      }
    }
    return null;
  }
}
