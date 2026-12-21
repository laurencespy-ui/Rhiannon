import { GameEngine } from './engine.js';
import { SceneRenderer } from './renderer.js';
import { UIController } from './ui.js';
import { registerStable, loginStable, logoutStable, subscribeAuth } from './auth.js';

const canvas = document.getElementById('game-canvas');
const engine = new GameEngine();
const renderer = new SceneRenderer(canvas, engine);
const ui = new UIController(engine, renderer);

let isAuthenticated = false;

engine.subscribe((event, payload) => {
  if (event === 'toast') {
    ui.showToast(payload);
  } else if (event === 'effect') {
    ui.spawnEffect(payload.horseId, payload.symbol);
  } else if (event === 'update' || event === 'reset') {
    ui.renderAll();
  }
});

// Auth UI wiring
const authScreen = document.getElementById('auth-screen');
const appShell = document.getElementById('app-shell');
const authForm = document.getElementById('auth-form');
const authTabLogin = document.getElementById('auth-tab-login');
const authTabRegister = document.getElementById('auth-tab-register');
const authSubmit = document.getElementById('auth-submit');
const authError = document.getElementById('auth-error');
const stableInput = document.getElementById('auth-stable-name');
const passwordInput = document.getElementById('auth-password');

let authMode = 'login'; // 'login' | 'register'

function setAuthMode(mode) {
  authMode = mode;
  authError.classList.add('hidden');
  if (mode === 'login') {
    authTabLogin.classList.add('active');
    authTabRegister.classList.remove('active');
    authSubmit.textContent = '✨ Entrer dans mon écurie';
    passwordInput.autocomplete = 'current-password';
  } else {
    authTabRegister.classList.add('active');
    authTabLogin.classList.remove('active');
    authSubmit.textContent = '🌸 Créer mon écurie';
    passwordInput.autocomplete = 'new-password';
  }
}

authTabLogin.addEventListener('click', () => setAuthMode('login'));
authTabRegister.addEventListener('click', () => setAuthMode('register'));

authForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  authError.classList.add('hidden');
  authSubmit.disabled = true;

  try {
    if (authMode === 'login') {
      await loginStable(stableInput.value, passwordInput.value);
    } else {
      const user = await registerStable(stableInput.value, passwordInput.value);
      document.getElementById('hud-stable-title').textContent = user.displayName || stableInput.value.trim();
    }
    passwordInput.value = '';
  } catch (err) {
    authError.textContent = err.message;
    authError.classList.remove('hidden');
  } finally {
    authSubmit.disabled = false;
  }
});

document.getElementById('btn-logout').addEventListener('click', async () => {
  await logoutStable();
  ui.showToast('👋 Vous êtes déconnecté(e) de votre écurie.');
});

subscribeAuth(async (user) => {
  if (user) {
    isAuthenticated = true;
    authScreen.classList.add('hidden');
    appShell.classList.remove('hidden');
    const stableTitle = user.displayName || 'Mon Écurie';
    document.getElementById('hud-stable-title').textContent = stableTitle;
    document.getElementById('hud-stable-subtitle').textContent = 'Haras des Songes • Élevage Féerique';
    await engine.setUser(user.uid);
    ui.renderAll();
  } else {
    isAuthenticated = false;
    appShell.classList.add('hidden');
    authScreen.classList.remove('hidden');
  }
});

let lastTime = performance.now();
let uiSyncTimer = 0;

function loop(now) {
  const dt = Math.min(0.1, (now - lastTime) / 1000);
  lastTime = now;

  if (isAuthenticated) {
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
  }

  requestAnimationFrame(loop);
}

requestAnimationFrame(loop);
