import { GameEngine } from './engine.js';
import { SceneRenderer } from './renderer.js';
import { UIController } from './ui.js';

const canvas = document.getElementById('game-canvas');
const engine = new GameEngine();
engine.load();

const renderer = new SceneRenderer(canvas, engine);
const ui = new UIController(engine, renderer);

engine.subscribe((event, payload) => {
  if (event === 'toast') {
    ui.showToast(payload);
  } else if (event === 'effect') {
    ui.spawnEffect(payload.horseId, payload.symbol);
  } else if (event === 'update' || event === 'reset') {
    ui.renderAll();
  }
});

ui.renderAll();

let lastTime = performance.now();
let uiSyncTimer = 0;

function loop(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  engine.tick(dt);
  renderer.update(dt);
  renderer.render();

  uiSyncTimer += dt;
  if (uiSyncTimer >= 0.5) {
    uiSyncTimer = 0;
    ui.renderHUD();
    ui.renderInspector();
    if (ui.activeTab === 'herd' || ui.activeTab === 'breeding') {
      ui.renderActiveTab();
    }
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
