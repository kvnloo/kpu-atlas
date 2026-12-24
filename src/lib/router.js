// Hash-based deep-link router for KPU Atlas.
// Supported routes:
//   #chip
//   #learn/<lessonId>
//   #apps/<appId>
//   #traces/<pairIdx>
//   #knowledge/<itemId>

const VALID_MODES = new Set(['chip', 'learn', 'apps', 'traces', 'knowledge']);

export function parseHash(hashStr = window.location.hash) {
  const clean = String(hashStr || '').replace(/^#\/?/, '').trim();
  if (!clean) return { mode: 'chip', sub: '' };
  const [rawMode, ...rest] = clean.split('/');
  const mode = VALID_MODES.has(rawMode) ? rawMode : 'chip';
  const sub = decodeURIComponent(rest.join('/') || '');
  return { mode, sub };
}

export function formatHash(mode, sub = '') {
  const safeMode = VALID_MODES.has(mode) ? mode : 'chip';
  return sub ? `#${safeMode}/${encodeURIComponent(sub)}` : `#${safeMode}`;
}

export function navigate(mode, sub = '') {
  const next = formatHash(mode, sub);
  if (window.location.hash !== next) {
    window.location.hash = next;
  }
}

export function onRouteChange(handler) {
  const fire = () => handler(parseHash(window.location.hash));
  window.addEventListener('hashchange', fire);
  fire();
  return () => window.removeEventListener('hashchange', fire);
}
