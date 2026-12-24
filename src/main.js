// KPU Atlas entry point: orchestrates 5 views, hash routing, tactile sound, and shareable deep links.

import { createChipView } from './views/chip-view.js';
import { createLearnView } from './views/learn-view.js';
import { createAppsView } from './views/apps-view.js';
import { createTracesView } from './views/traces-view.js';
import { createKnowledgeView } from './views/knowledge-view.js';
import { sound } from './lib/audio.js';
import { onRouteChange, navigate } from './lib/router.js';

const toastEl = document.getElementById('toast');
let toastTimer = null;

function showToast(msg) {
  if (!toastEl) return;
  toastEl.textContent = msg;
  toastEl.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => {
    toastEl.hidden = true;
  }, 2200);
}

const navButtons = [...document.querySelectorAll('.mode-btn[data-nav]')];
const viewEls = {
  chip: document.getElementById('view-chip'),
  learn: document.getElementById('view-learn'),
  apps: document.getElementById('view-apps'),
  traces: document.getElementById('view-traces'),
  knowledge: document.getElementById('view-knowledge'),
};

const ctx = {
  onNavigate: (mode, sub = '') => navigate(mode, sub),
};

const views = {
  chip: createChipView(viewEls.chip, ctx),
  learn: createLearnView(viewEls.learn, ctx),
  apps: createAppsView(viewEls.apps, ctx),
  traces: createTracesView(viewEls.traces, ctx),
  knowledge: createKnowledgeView(viewEls.knowledge, ctx),
};

const mountedViews = new Set();
let currentMode = null;

function activateRoute({ mode, sub }) {
  const nextMode = views[mode] ? mode : 'chip';
  document.body.dataset.mode = nextMode;

  navButtons.forEach((btn) => {
    const isNow = btn.dataset.nav === nextMode;
    if (isNow) btn.setAttribute('aria-current', 'page');
    else btn.removeAttribute('aria-current');
  });

  for (const key of Object.keys(viewEls)) {
    const el = viewEls[key];
    const isNow = key === nextMode;
    el.hidden = !isNow;
    el.classList.toggle('is-active', isNow);
  }

  for (const key of Object.keys(views)) {
    if (key !== nextMode && mountedViews.has(key)) {
      views[key].setActive?.(false);
    }
  }

  if (!mountedViews.has(nextMode)) {
    mountedViews.add(nextMode);
    views[nextMode].mount(sub);
  } else if (sub) {
    views[nextMode].setSub?.(sub);
  }

  views[nextMode].setActive?.(true);

  if (currentMode !== nextMode && nextMode !== 'chip' && nextMode !== 'knowledge') {
    window.scrollTo({ top: 0, behavior: 'auto' });
  }
  currentMode = nextMode;
}

navButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    sound.switchMode();
    navigate(btn.dataset.nav);
  });
});

// Sound toggle
const soundBtn = document.getElementById('sound-btn');
if (soundBtn) {
  soundBtn.setAttribute('aria-pressed', String(sound.isEnabled()));
  soundBtn.addEventListener('click', () => {
    const on = sound.toggle();
    soundBtn.setAttribute('aria-pressed', String(on));
    showToast(on ? 'Tactile audio on' : 'Tactile audio muted');
  });
}

// Share link button
const shareBtn = document.getElementById('share-btn');
if (shareBtn) {
  shareBtn.addEventListener('click', async () => {
    const url = window.location.href;
    sound.tick();
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        showToast('Copied deep link to clipboard');
      } else {
        showToast(url);
      }
    } catch {
      showToast(url);
    }
  });
}

window.__kpuAtlas = { navigate };

onRouteChange(activateRoute);
