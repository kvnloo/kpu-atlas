// Settings & Phone Accessibility Modal (Text scale, High contrast, Thumb-dock handedness,
// Comfort 52px touch targets, Tactile Sound & Haptics, 3D Labels, Reduce Motion, Gesture guide).
import { icon } from "./icons.js";
import { haptic, getSoundFeel, setSoundFeel, setHapticsEnabled } from "./haptics.js";

const PREFS_KEY = "kpu-atlas-a11y-v2";

export function loadPrefs() {
  const defaults = {
    textScale: "default", // default | large | xl
    contrast: "normal", // normal | high
    handedness: "center", // center | right | left
    touchSize: "standard", // standard | comfort
    labels: true,
    reduceMotion:
      typeof matchMedia !== "undefined" ? matchMedia("(prefers-reduced-motion: reduce)").matches : false,
    sound: getSoundFeel(),
    haptics: true,
    theme: "obsidian", // obsidian (#d7b986 gold rim) | cobalt
  };
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return defaults;
    return { ...defaults, ...JSON.parse(raw) };
  } catch {
    return defaults;
  }
}

export function applyPrefs(prefs, scene) {
  const root = document.documentElement;
  root.dataset.textScale = prefs.textScale || "default";
  root.dataset.contrast = prefs.contrast || "normal";
  root.dataset.handedness = prefs.handedness || "center";
  root.dataset.touchSize = prefs.touchSize || "standard";
  root.dataset.theme = prefs.theme || "obsidian";
  setSoundFeel(!!prefs.sound);
  setHapticsEnabled(!!prefs.haptics);
  if (scene) {
    scene.showLabels = !!prefs.labels;
    scene.reduce = !!prefs.reduceMotion;
    if (!prefs.labels) scene.labels?.el && (scene.labels.el.style.opacity = "0");
    else if (scene.labels?.el) scene.labels.el.style.opacity = "";
    scene.dirty = true;
    scene.cameraDirty = true;
  }
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {}
}

export function openSettingsModal({ prefs, scene, onPrefsChange, onReplayHints }) {
  const dialog = document.querySelector("#modal");
  if (!dialog) return;

  const seg = (group, opts, current) =>
    `<div class="seg-group" role="group" data-pref-group="${group}">` +
    opts
      .map(
        ([val, label]) =>
          `<button type="button" class="seg-btn ${current === val ? "active" : ""}" data-pref-key="${group}" data-pref-val="${val}" aria-pressed="${current === val}">${label}</button>`,
      )
      .join("") +
    `</div>`;

  const toggle = (key, title, desc, checked) =>
    `<label class="pref-toggle">
      <span><b>${title}</b><small>${desc}</small></span>
      <input type="checkbox" data-pref-bool="${key}" ${checked ? "checked" : ""} />
      <span class="switch-pill" aria-hidden="true"></span>
    </label>`;

  const render = () => {
    dialog.innerHTML = `
      <div class="modal-head">
        <div>
          <span class="eyebrow">Phone Accessibility &amp; Preferences</span>
          <h2>Display, Ergonomics &amp; Gestures</h2>
        </div>
        <button type="button" class="modal-close" data-close-modal aria-label="Close settings">${icon("X", 18)}</button>
      </div>

      <div class="modal-body">
        <section class="pref-section">
          <h3>Phone Accessibility</h3>
          <div class="pref-block">
            <span class="pref-lbl">Text scale</span>
            ${seg(
              "textScale",
              [
                ["default", "Default"],
                ["large", "Large (115%)"],
                ["xl", "XL (130%)"],
              ],
              prefs.textScale,
            )}
          </div>
          <div class="pref-block">
            <span class="pref-lbl">Bottom thumb-dock alignment</span>
            ${seg(
              "handedness",
              [
                ["left", "Left thumb"],
                ["center", "Centered"],
                ["right", "Right thumb"],
              ],
              prefs.handedness,
            )}
          </div>
          <div class="pref-block">
            <span class="pref-lbl">Tap target size</span>
            ${seg(
              "touchSize",
              [
                ["standard", "Standard (44px)"],
                ["comfort", "Comfort (52px)"],
              ],
              prefs.touchSize,
            )}
          </div>
          ${toggle(
            "contrast",
            "High contrast mode",
            "Crisper borders, stronger surface contrast, and brighter text for sunlit screens.",
            prefs.contrast === "high",
          )}
          ${toggle(
            "reduceMotion",
            "Reduce motion",
            "Skip spring overshoots and 3D camera glide animations.",
            !!prefs.reduceMotion,
          )}
        </section>

        <section class="pref-section">
          <h3>Sensory &amp; 3D Stage</h3>
          ${toggle(
            "sound",
            "Tactile micro-sound",
            "Sub-8ms Web Audio ticks on stage detents, sheet snaps, and matrix picks.",
            !!prefs.sound,
          )}
          ${toggle(
            "haptics",
            "Haptic feedback",
            "Android / iOS vibration ticks on hold-glide loupe and detents.",
            !!prefs.haptics,
          )}
          ${toggle(
            "labels",
            "3D spatial stage labels",
            "Show leader callouts anchored to active silicon plates.",
            !!prefs.labels,
          )}
          <div class="pref-block">
            <span class="pref-lbl">Glass accent palette</span>
            ${seg(
              "theme",
              [
                ["obsidian", "Living Night Gold"],
                ["cobalt", "Deep Teal Lab"],
              ],
              prefs.theme,
            )}
          </div>
        </section>

        <section class="pref-section">
          <h3>Touch Gestures &amp; Shortcuts</h3>
          <div class="gesture-grid">
            <div><b>1-finger drag</b><span>Orbit 3D silicon pipeline</span></div>
            <div><b>Hold 420ms &amp; glide</b><span>Tactile loupe peek across plates</span></div>
            <div><b>Tap stage / plate</b><span>Unfold internals &amp; inspect matrix</span></div>
            <div><b>2-finger pinch</b><span>Zoom, unfold &amp; 3D Bars &amp; Sinks</span></div>
            <div><b>Double-tap space</b><span>Glide camera smoothly home</span></div>
            <div><b>Swipe bottom sheet</b><span>Peek · Half · Full sheet detents</span></div>
          </div>
          <div class="modal-foot-actions">
            <button type="button" class="action-pill secondary" data-replay-hints>${icon("Sparkles", 14)}<span>Replay Discovery Coach</span></button>
          </div>
        </section>
      </div>
    `;
  };

  render();

  const onClick = (e) => {
    if (e.target.closest("[data-close-modal]") || e.target === dialog) {
      haptic("micro");
      dialog.close();
      return;
    }
    const segBtn = e.target.closest("[data-pref-key]");
    if (segBtn) {
      haptic("detent");
      prefs[segBtn.dataset.prefKey] = segBtn.dataset.prefVal;
      applyPrefs(prefs, scene);
      onPrefsChange?.(prefs);
      render();
      return;
    }
    if (e.target.closest("[data-replay-hints]")) {
      haptic("confirm");
      onReplayHints?.();
      dialog.close();
    }
  };
  const onChange = (e) => {
    const cb = e.target.closest("[data-pref-bool]");
    if (!cb) return;
    haptic("detent");
    const key = cb.dataset.prefBool;
    if (key === "contrast") prefs.contrast = cb.checked ? "high" : "normal";
    else prefs[key] = cb.checked;
    applyPrefs(prefs, scene);
    onPrefsChange?.(prefs);
  };

  dialog.onclick = onClick;
  dialog.onchange = onChange;
  if (!dialog.open) dialog.showModal();
}
