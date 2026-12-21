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
      this.hitboxes.push({ horseId: horse.id, x: horse.x, y: horse.y - 24, r: 38 });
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
          scale: horse.isFoal ? 0.62 : rows === 1 ? 0.96 : 0.78,
          dir: 1,
          walking: false,
          grazing: false,
          selected: isSelected,
          hideLabel: true
        });
        this.hitboxes.push({ horseId: horse.id, x: hx, y: hy - 22, r: 44 });
      } else {
        ctx.fillStyle = '#a78bfa';
        ctx.font = 'bold 13px Nunito, sans-serif';
        ctx.fillText('✨ Place disponible', bx + boxW / 2, by + boxH / 2 + 8);
      }
    }
  }

  drawHorse(ctx, horse, x, y, opts) {
    const coat = COATS[horse.coatId] || COATS.alezan;
    const s = opts.scale || 1;
    const dir = opts.dir || 1;
    const walkPhase = opts.walking ? Math.sin(this.time * 7 + horse.animOffset) : 0;
    const headBob = opts.grazing ? 14 : Math.sin(this.time * 2.5 + horse.animOffset) * 1.5;

    ctx.save();
    ctx.translate(x, y);

    // Selection glow
    if (opts.selected) {
      ctx.strokeStyle = '#ec4899';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.ellipse(0, 4 * s, 32 * s, 10 * s, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Shadow
    ctx.fillStyle = 'rgba(74, 44, 64, 0.16)';
    ctx.beginPath();
    ctx.ellipse(0, 4 * s, 26 * s, 7 * s, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.scale(dir * s, s);

    // Tail
    const tailWave = Math.sin(this.time * 3.5 + horse.animOffset) * 4;
    ctx.fillStyle = coat.mane;
    ctx.beginPath();
    ctx.moveTo(-22, -26);
    ctx.quadraticCurveTo(-38, -22 + tailWave, -34, -4 + tailWave * 0.5);
    ctx.quadraticCurveTo(-26, -12, -20, -20);
    ctx.fill();

    // Legs (4)
    const legSwing = walkPhase * 7;
    const legs = [
      { lx: -15, swing: legSwing },
      { lx: -8, swing: -legSwing },
      { lx: 10, swing: -legSwing },
      { lx: 17, swing: legSwing }
    ];
    for (const l of legs) {
      ctx.strokeStyle = coat.body;
      ctx.lineWidth = 5.5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(l.lx, -16);
      ctx.lineTo(l.lx + l.swing * 0.45, 0);
      ctx.stroke();

      // Balzanes (white socks)
      if (horse.marking === 'Balzanes') {
        ctx.strokeStyle = '#ffffff';
        ctx.lineWidth = 5.6;
        ctx.beginPath();
        ctx.moveTo(l.lx + l.swing * 0.3, -5);
        ctx.lineTo(l.lx + l.swing * 0.45, 0);
        ctx.stroke();
      }
      // Hoof
      ctx.fillStyle = '#4a2c40';
      ctx.beginPath();
      ctx.arc(l.lx + l.swing * 0.45, 1, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Body
    ctx.fillStyle = coat.body;
    ctx.beginPath();
    ctx.ellipse(0, -22, 24, 14, 0, 0, Math.PI * 2);
    ctx.fill();

    // Coat patterns
    if (coat.pattern === 'dapple') {
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      for (const [dx, dy, dr] of [[-8, -24, 4], [4, -20, 3.5], [-2, -28, 3]]) {
        ctx.beginPath();
        ctx.arc(dx, dy, dr, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (coat.pattern === 'pinto') {
      ctx.fillStyle = coat.patch;
      ctx.beginPath();
      ctx.ellipse(-6, -24, 10, 8, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.ellipse(10, -18, 7, 6, -0.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (coat.pattern === 'starry') {
      ctx.fillStyle = '#fde047';
      for (const [sx, sy] of [[-10, -24], [2, -26], [10, -19], [-2, -17]]) {
        ctx.beginPath();
        ctx.arc(sx, sy, 1.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Neck & Head
    ctx.save();
    ctx.translate(18, -26 + headBob * 0.5);
    ctx.rotate(opts.grazing ? 0.65 : 0);

    // Neck
    ctx.fillStyle = coat.body;
    ctx.beginPath();
    ctx.moveTo(-6, 6);
    ctx.lineTo(4, -18);
    ctx.lineTo(14, -14);
    ctx.lineTo(6, 10);
    ctx.closePath();
    ctx.fill();

    // Mane on neck
    ctx.fillStyle = coat.mane;
    ctx.beginPath();
    ctx.moveTo(2, -18);
    ctx.quadraticCurveTo(-8, -10, -5, 4);
    ctx.lineTo(1, 2);
    ctx.closePath();
    ctx.fill();

    // Head
    ctx.fillStyle = coat.body;
    ctx.beginPath();
    ctx.ellipse(14, -18, 12, 7.5, 0.35, 0, Math.PI * 2);
    ctx.fill();

    // Ears
    ctx.beginPath();
    ctx.moveTo(6, -24);
    ctx.lineTo(8, -32);
    ctx.lineTo(12, -24);
    ctx.fill();

    // Forelock
    ctx.fillStyle = coat.mane;
    ctx.beginPath();
    ctx.arc(11, -24, 4.5, 0, Math.PI * 2);
    ctx.fill();

    // Marking on head
    if (horse.marking === 'Étoile au front') {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.arc(14, -21, 2.2, 0, Math.PI * 2);
      ctx.fill();
    } else if (horse.marking === 'Liste blanche') {
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(13, -22);
      ctx.lineTo(22, -15);
      ctx.stroke();
    }

    // Eye & blush
    ctx.fillStyle = '#2d1e2f';
    ctx.beginPath();
    ctx.arc(15, -19, 2.1, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(15.6, -19.6, 0.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = 'rgba(244, 114, 182, 0.45)';
    ctx.beginPath();
    ctx.arc(18, -16, 2.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
    ctx.restore();

    // Nameplate & pregnant icon
    if (!opts.hideLabel) {
      ctx.font = 'bold 11px Nunito, sans-serif';
      ctx.textAlign = 'center';
      const label = horse.pregnant ? `💕 ${horse.name}` : horse.name;
      const tw = ctx.measureText(label).width + 12;
      ctx.fillStyle = opts.selected ? '#ec4899' : 'rgba(255,255,255,0.85)';
      this.roundRect(ctx, -tw / 2, -62 * s, tw, 17, 8, true, false);
      ctx.fillStyle = opts.selected ? '#ffffff' : '#4a2c40';
      ctx.fillText(label, 0, -50 * s);
    }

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
