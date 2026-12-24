// KPU Atlas v2 Controller — Tensor Atlas WebGL2 Engine + Music Glide Spring Sheet
// + Focus-Blur Pop-up Filter + Phone Accessibility + Level-3 Component Heatmap & 3D Bars & Sinks.
import { SceneView } from "./engine/scene.js";
import { two } from "./engine/adapter.js";
import { SPECIMEN_CATALOG, specimenById } from "./data/kpu-catalog.js";
import { applyTraceSampleToGraph, buildSpecimenGraph, buildStageDetailGraph } from "./data/kpu-graphs.js";
import { makeModel } from "./lib/sim-model.js";
import { icon } from "./ui/icons.js";
import { getSoundFeel, haptic, onSoundChange, setSoundFeel } from "./ui/haptics.js";
import { createGlideSheet, flyDotToHeader } from "./ui/sheet.js";
import { attachMenus } from "./ui/menus.js";
import { LESSONS, renderLearnTab, renderMissionsTab, renderStageTab, renderTraceTab } from "./ui/panels.js";
import { applyPrefs, loadPrefs, openSettingsModal } from "./ui/dialogs.js";
import {
  dismissHints,
  hintsProgress,
  loadHintsState,
  markHintDone,
  resetHints,
  selectActiveHint,
} from "./ui/hints.js";

const APP_TO_SPEC = {
  drone: "drone-asic",
  glasses: "glasses-asic",
  rover: "rover-asic",
  cubesat: "cubesat-asic",
};

function parseHash() {
  const out = {};
  const raw = (location.hash || "").replace(/^#/, "");
  if (!raw) return out;
  for (const part of raw.split("&")) {
    const [k, v] = part.split("=");
    if (k && v != null) out[decodeURIComponent(k)] = decodeURIComponent(v);
  }
  return out;
}

function writeHash(state) {
  const params = new URLSearchParams();
  params.set("spec", state.specId);
  if (state.view === "layer") params.set("stage", String(state.stage));
  if (state.partId) params.set("part", state.partId);
  if (state.tab && state.tab !== "stage") params.set("tab", state.tab);
  const next = "#" + params.toString();
  if (location.hash !== next) history.replaceState(null, "", next);
}

const initialHash = parseHash();
const initialSpec = specimenById(initialHash.spec || "kpu-t256");

const state = {
  specId: initialSpec.id,
  view: initialHash.stage ? "layer" : "model",
  stage: Math.max(1, Math.min(initialSpec.stages.length, Number(initialHash.stage) || 1)),
  partId: initialHash.part || null,
  probeCell: null,
  solo: false,
  tab: ["stage", "trace", "missions", "learn"].includes(initialHash.tab) ? initialHash.tab : "stage",
  powerTier: "all",
  pickerSort: "family",
  pickerTag: "all",
  exploredSpecs: new Set([initialSpec.id]),
  tracePs: 420000,
  tracePlaying: false,
  traceSpeed: 1,
  missionApp: initialSpec.appId || "drone",
  missionPreset: 0,
  missionOverrides: {},
  energyPrecision: "posit8",
  energyReuse: 32,
  positValue: 0.375,
  activeNoteId: null,
  kbQuery: "",
  kbCategory: "all",
  focusMode: false,
  hasOrbited: false,
};

let simModel = null;
let kbData = { items: [], edges: [] };
let hintsState = loadHintsState();
const prefs = loadPrefs();

// DOM references
const appEl = document.querySelector("#app");
const viewportEl = document.querySelector("#viewport");
const stageFootEl = document.querySelector("#stage-foot");
const hintEl = document.querySelector("#first-time-hint");
const sheetEl = document.querySelector("#sheet");
const sheetChromeEl = document.querySelector("#sheet-chrome");
const sheetGrabEl = document.querySelector("#sheet-grab");
const sheetHeadEl = document.querySelector("#sheet-head");
const sheetBodyEl = document.querySelector("#sheet-body");
const sheetKickerEl = document.querySelector("#sheet-kicker");
const sheetTitleEl = document.querySelector("#sheet-title");
const sheetSnapBtn = document.querySelector("#sheet-snap-btn");
const depthReelEl = document.querySelector("#depth-reel");
const navCrumbEl = document.querySelector("#nav-crumb");
const stageBackBtn = document.querySelector("#stage-back");
const stagePillDot = document.querySelector("#stage-pill-dot");
const stagePillLabel = document.querySelector("#stage-pill-label");
const stagePillMeta = document.querySelector("#stage-pill-meta");
const stageContextPill = document.querySelector("#stage-context-pill");
const btnShare = document.querySelector("#btn-share");
const btnSound = document.querySelector("#btn-sound");
const btnSettings = document.querySelector("#btn-settings");
const btnFilter = document.querySelector("#btn-filter");
const btnZoomOut = document.querySelector("#btn-zoom-out");
const btnZoomIn = document.querySelector("#btn-zoom-in");
const btnCenter = document.querySelector("#btn-center");
const btnTerrain = document.querySelector("#btn-terrain");
const btnFullscreen = document.querySelector("#btn-fullscreen");
const btnBrandHome = document.querySelector("#btn-brand-home");

function hydrateStaticIcons() {
  if (btnShare) btnShare.innerHTML = icon("Share2", 17);
  if (btnSettings) btnSettings.innerHTML = icon("SlidersHorizontal", 17);
  if (btnFilter) btnFilter.innerHTML = `${icon("Filter", 16)}<span>ASICs</span>`;
  if (btnZoomOut) btnZoomOut.innerHTML = icon("Minus", 17);
  if (btnZoomIn) btnZoomIn.innerHTML = icon("Plus", 17);
  if (btnCenter) btnCenter.innerHTML = icon("Crosshair", 17);
  if (btnTerrain) btnTerrain.innerHTML = icon("Mountain", 17);
  if (btnFullscreen) btnFullscreen.innerHTML = icon("Maximize2", 17);
  if (stageBackBtn) stageBackBtn.innerHTML = `${icon("ArrowLeft", 15)}<span>Back</span>`;
  syncSoundButton();
}

function syncSoundButton() {
  if (!btnSound) return;
  const on = getSoundFeel();
  btnSound.setAttribute("aria-pressed", String(on));
  btnSound.innerHTML = icon(on ? "Volume2" : "VolumeX", 17);
}

const scene = new SceneView(viewportEl, handleSceneSelect);
scene.terrainProvenance = () => {
  const spec = specimenById(state.specId);
  return spec.provenance.toLowerCase().includes("kpu-sim")
    ? "Real kpu-sim trace"
    : `${spec.shortName} Posit8 matrix`;
};
applyPrefs(prefs, scene);

const isDesktop = () => window.innerWidth >= 1024;

const glideSheet = createGlideSheet({
  sheetEl,
  chromeEl: sheetChromeEl,
  grabEl: sheetGrabEl,
  headerEl: sheetHeadEl,
  bodyEl: sheetBodyEl,
  viewportEl,
  isReduced: () => !!prefs.reduceMotion,
  onOcclusion(occ, settle) {
    if (isDesktop() || state.focusMode) {
      scene.setBottomOcclusion(0, settle);
      return;
    }
    document.documentElement.style.setProperty("--sheet-occ", `${Math.round(occ)}px`);
    scene.setBottomOcclusion(occ, settle);
  },
  onSnapChange(snap) {
    syncSnapButton(snap);
    if (snap === "half" || snap === "full") completeHint("sheet");
    updateHintUI();
  },
});

function syncSnapButton(snap = glideSheet.snap) {
  if (!sheetSnapBtn) return;
  sheetSnapBtn.innerHTML = icon(snap === "peek" ? "ChevronUp" : "ChevronDown", 17);
}

function completeHint(stepId) {
  const res = markHintDone(hintsState, stepId);
  hintsState = res.state;
  if (res.changed) updateHintUI();
}

function updateHintUI() {
  if (!hintEl) return;
  const isTouch = matchMedia("(pointer: coarse)").matches || window.innerWidth <= 850;
  const step = selectActiveHint(hintsState, {
    view: state.view,
    sheetSnap: isDesktop() ? "peek" : glideSheet.snap,
    hasPart: !!state.partId,
    isTouch,
  });
  if (!step || state.focusMode) {
    hintEl.hidden = true;
    return;
  }
  const prog = hintsProgress(hintsState);
  hintEl.hidden = false;
  hintEl.innerHTML = `
    <span class="hint-badge">${prog.completed + 1}/${prog.total}</span>
    <span class="hint-copy">${step.text}</span>
    ${step.actionLabel ? `<button type="button" class="hint-act" data-hint-action="${step.actionKind}">${step.actionLabel}</button>` : ""}
    <button type="button" class="hint-dismiss" data-dismiss-hint aria-label="Dismiss guide">${icon("X", 14)}</button>
  `;
}

hintEl?.addEventListener("click", (e) => {
  if (e.target.closest("[data-dismiss-hint]")) {
    haptic("micro");
    hintsState = dismissHints(hintsState);
    updateHintUI();
    return;
  }
  const actBtn = e.target.closest("[data-hint-action]");
  if (actBtn) {
    haptic("drillIn");
    const kind = actBtn.dataset.hintAction;
    if (kind === "unfold") openStage(2);
    else if (kind === "component") {
      const first = scene.detail?.plates?.find((p) => p.id !== "mix" && p.id !== "collect") || scene.detail?.plates?.[0];
      if (first) selectPart(first.id);
    } else if (kind === "sheet") glideSheet.to("half");
    else if (kind === "models") btnFilter?.click();
  }
});

scene.onOrbit = () => {
  if (!state.hasOrbited) {
    state.hasOrbited = true;
    completeHint("orbit");
  }
};

scene.onEmptyTap = () => {
  if (state.partId) {
    clearPartSelection();
  } else if (!isDesktop() && glideSheet.snap !== "peek") {
    glideSheet.to("peek");
  }
};

function loadSpecimen(specId, { instant = false, targetStage = null, targetPart = null } = {}) {
  const spec = specimenById(specId);
  const changed = spec.id !== state.specId;
  state.specId = spec.id;
  state.exploredSpecs.add(spec.id);
  if (spec.appId) state.missionApp = spec.appId;
  state.view = targetStage ? "layer" : "model";
  state.stage = targetStage ? Math.max(1, Math.min(spec.stages.length, targetStage)) : 1;
  state.partId = targetPart || null;
  state.probeCell = null;
  state.solo = false;

  const modelGraph = buildSpecimenGraph(spec.id);
  scene.setGraph(modelGraph, {
    detailFactory: (layerNum) => buildStageDetailGraph(spec.id, layerNum),
    instant,
  });
  scene.set(state.view, null, state.stage, false, false);
  if (state.partId && state.view === "layer") {
    scene.setSelected(state.partId);
    scene.focusPart(state.partId);
  }
  if (changed && state.exploredSpecs.size >= 2) completeHint("models");
  syncTraceToScene();
  renderAllUI();
}

function openStage(stageNum, { partId = null, autoSheet = true } = {}) {
  const spec = specimenById(state.specId);
  const n = Math.max(1, Math.min(spec.stages.length, Number(stageNum) || 1));
  state.view = "layer";
  state.stage = n;
  state.partId = partId;
  state.probeCell = null;
  scene.set("layer", null, n, false, false);
  if (partId) {
    scene.setSelected(partId);
    scene.focusPart(partId);
    completeHint("component");
  } else {
    scene.setSelected(null);
  }
  completeHint("unfold");
  if (autoSheet && !isDesktop() && glideSheet.snap === "peek" && partId) {
    glideSheet.to("half");
  }
  renderAllUI();
}

function closeStage() {
  state.view = "model";
  state.partId = null;
  state.probeCell = null;
  state.solo = false;
  scene.isolate(false);
  scene.setSelected(null);
  scene.set("model", null, state.stage, false, false);
  renderAllUI();
}

function selectPart(partId, { glide = true } = {}) {
  if (!partId || state.view !== "layer") return;
  const part = scene.detail?.byId?.get(partId);
  if (!part) return;
  state.partId = partId;
  state.probeCell = null;
  state.tab = "stage";
  scene.setSelected(partId);
  scene.focusPart(partId);
  completeHint("component");
  if (glide && sheetEl) {
    const pt = scene.screenOf(partId);
    if (pt) flyDotToHeader(pt, pt.color, sheetHeadEl, !!prefs.reduceMotion);
  }
  if (!isDesktop() && glideSheet.snap === "peek") {
    glideSheet.to("half");
  }
  renderAllUI();
}

function clearPartSelection() {
  if (!state.partId) return;
  if (scene.isTerrainActive()) scene.setTerrainMode(false);
  state.partId = null;
  state.probeCell = null;
  scene.setSelected(null);
  scene.reset(false);
  renderAllUI();
}

function toggleTerrain(force = null) {
  if (state.view !== "layer") {
    // Auto-unfold primary compute stage & pick primary matrix plate so the bottom 3D button ALWAYS works!
    const spec = specimenById(state.specId);
    const stageIdx = Math.min(4, spec.stages.length);
    openStage(stageIdx, { autoSheet: false });
    const firstMatrix = scene.detail?.plates?.find((p) => p.id === "pe-weights" || p.id === "pe-array") || scene.detail?.plates?.[1];
    if (firstMatrix) {
      state.partId = firstMatrix.id;
      scene.setSelected(firstMatrix.id);
    }
  } else if (!state.partId) {
    const firstMatrix = scene.detail?.plates?.find((p) => p.id !== "mix" && p.id !== "collect") || scene.detail?.plates?.[0];
    if (firstMatrix) {
      state.partId = firstMatrix.id;
      scene.setSelected(firstMatrix.id);
    }
  }
  const next = force === null ? !scene.isTerrainActive() : !!force;
  scene.setTerrainMode(next);
  haptic(next ? "drillIn" : "drillOut");
  renderAllUI();
}

function handleSceneSelect(id) {
  if (!id) return;
  if (id === "overview") {
    haptic("drillOut");
    closeStage();
    return;
  }
  if (id.startsWith("layer-")) {
    const n = Number(id.slice(6));
    if (n) {
      haptic("drillIn");
      openStage(n);
    }
    return;
  }
  if (id === "input" || id === "output" || id === "stack") {
    haptic("detent");
    if (state.view === "layer") closeStage();
    else openStage(id === "output" ? specimenById(state.specId).stages.length : 1);
    return;
  }
  if (state.view === "layer" && scene.detail?.byId?.has(id)) {
    haptic("drillIn");
    selectPart(id);
  }
}

const menus = attachMenus({
  state,
  onSelectSpecimen(id) {
    loadSpecimen(id, { instant: false });
  },
  onSelectStage(n) {
    openStage(n);
  },
  onPowerTier(tier) {
    state.powerTier = tier;
    syncFilterBadge();
  },
  onPickerSort(sort) {
    state.pickerSort = sort;
  },
  onPickerTag(tag) {
    state.pickerTag = tag;
    syncFilterBadge();
  },
  onShareCopy() {
    navigator.clipboard?.writeText(window.location.href).catch(() => {});
  },
});

function syncFilterBadge() {
  const hasFilter = state.powerTier !== "all" || state.pickerTag !== "all";
  btnFilter?.classList.toggle("has-filter", hasFilter);
}

function renderDepthReel() {
  const spec = specimenById(state.specId);
  const overviewActive = state.view === "model";
  const chips = [
    `<button type="button" class="reel-chip ${overviewActive ? "active" : ""}" data-reel-overview role="tab" aria-selected="${overviewActive}">
      <i style="--tone:${spec.familyColor}"></i><span>Overview</span>
    </button>`,
    ...spec.stages.map((st) => {
      const active = state.view === "layer" && state.stage === st.index;
      return `<button type="button" class="reel-chip ${active ? "active" : ""}" data-reel-stage="${st.index}" role="tab" aria-selected="${active}">
        <i style="--tone:${st.color}"></i><span>S${two(st.index)} ${st.short}</span>
      </button>`;
    }),
  ];
  depthReelEl.innerHTML = chips.join("");
}

function renderChrome() {
  const spec = specimenById(state.specId);
  const stageObj = spec.stages[(state.stage || 1) - 1] || spec.stages[0];
  const selPart = state.view === "layer" && state.partId ? scene.detail?.byId?.get(state.partId) : null;

  stagePillDot.style.background = spec.familyColor;
  stagePillDot.style.boxShadow = `0 0 10px ${spec.familyColor}`;
  stagePillLabel.textContent = spec.shortName;
  stagePillMeta.textContent = spec.powerW < 1 ? `${Math.round(spec.powerW * 1000)} mW` : `${spec.powerW} W`;

  if (state.view === "layer") {
    stageBackBtn.hidden = false;
    stageContextPill.hidden = false;
    stageContextPill.textContent = selPart
      ? `S${two(stageObj.index)} · ${selPart.short}`
      : `Stage ${two(stageObj.index)} · ${stageObj.short}`;
  } else {
    stageBackBtn.hidden = true;
    stageContextPill.hidden = false;
    stageContextPill.textContent = `${spec.stages.length} Stages ▾`;
  }

  if (navCrumbEl) {
    const parts = [`<span>${spec.name}</span>`];
    if (state.view === "layer") {
      parts.push(`<span class="nav-crumb-sep">›</span><span>Stage ${two(stageObj.index)} · ${stageObj.name}</span>`);
    }
    if (selPart) {
      parts.push(`<span class="nav-crumb-sep">›</span><span class="nav-crumb-active">${selPart.label}</span>`);
    }
    navCrumbEl.innerHTML = parts.join("");
  }

  if (selPart) {
    sheetKickerEl.textContent = `${spec.shortName} · Stage ${two(stageObj.index)} · Component`;
    sheetTitleEl.textContent = selPart.label;
  } else if (state.view === "layer") {
    sheetKickerEl.textContent = `${spec.shortName} · Stage ${two(stageObj.index)} / ${two(spec.stages.length)}`;
    sheetTitleEl.textContent = stageObj.name;
  } else {
    const cleanProv = spec.provenance.toLowerCase().includes("kpu-sim")
      ? "Real kpu-sim trace"
      : "Custom ASIC physics";
    sheetKickerEl.textContent = `${spec.familyLabel} · ${cleanProv}`;
    sheetTitleEl.textContent = spec.name;
  }

  for (const tabBtn of document.querySelectorAll(".sheet-tab")) {
    const active = tabBtn.dataset.tab === state.tab;
    tabBtn.classList.toggle("active", active);
    tabBtn.setAttribute("aria-selected", String(active));
  }

  const terrainActive = scene.isTerrainActive();
  btnTerrain?.setAttribute("aria-pressed", String(terrainActive));
  btnFullscreen?.setAttribute("aria-pressed", String(state.focusMode));
  if (btnFullscreen) btnFullscreen.innerHTML = icon(state.focusMode ? "Minimize2" : "Maximize2", 17);
  syncFilterBadge();
  syncSnapButton();
  renderDepthReel();
  updateHintUI();
}

function renderActiveTab() {
  if (!sheetBodyEl) return;
  if (state.tab === "stage") renderStageTab(sheetBodyEl, state, scene);
  else if (state.tab === "trace") renderTraceTab(sheetBodyEl, state, simModel);
  else if (state.tab === "missions") renderMissionsTab(sheetBodyEl, state);
  else if (state.tab === "learn") renderLearnTab(sheetBodyEl, state, kbData);
}

function renderAllUI() {
  renderChrome();
  renderActiveTab();
  writeHash(state);
}

function syncTraceToScene() {
  if (!simModel) return;
  const sample = simModel.sample(state.tracePs);
  if (scene.model) applyTraceSampleToGraph(scene.model, sample);
  if (scene.detail) applyTraceSampleToGraph(scene.detail, sample);
  scene.refreshWeights();
}

// ── Wire Global Buttons & Popovers ──
document.addEventListener("click", (e) => {
  const popTrigger = e.target.closest("[data-popup]");
  if (popTrigger) {
    haptic("detent");
    menus.open(popTrigger);
    return;
  }
});

btnBrandHome?.addEventListener("click", () => {
  haptic("micro");
  if (state.view === "layer") closeStage();
  scene.reset(false);
});

stageBackBtn?.addEventListener("click", () => {
  haptic("drillOut");
  if (state.partId) clearPartSelection();
  else closeStage();
});

btnSound?.addEventListener("click", () => {
  const next = !getSoundFeel();
  setSoundFeel(next);
  prefs.sound = next;
  applyPrefs(prefs, scene);
  if (next) haptic("confirm");
  syncSoundButton();
});
onSoundChange(syncSoundButton);

btnSettings?.addEventListener("click", () => {
  haptic("detent");
  openSettingsModal({
    prefs,
    scene,
    onPrefsChange() {
      syncSoundButton();
      glideSheet.measure(true);
    },
    onReplayHints() {
      hintsState = resetHints();
      updateHintUI();
    },
  });
});

btnZoomIn?.addEventListener("click", () => {
  haptic("micro");
  scene.zoom(1.16);
});

btnZoomOut?.addEventListener("click", () => {
  haptic("micro");
  scene.zoom(0.86);
});

btnCenter?.addEventListener("click", () => {
  haptic("detent");
  if (scene.isTerrainActive()) scene.setTerrainMode(false);
  scene.reset(false);
  renderChrome();
});

btnTerrain?.addEventListener("click", () => toggleTerrain());

btnFullscreen?.addEventListener("click", () => {
  haptic("detent");
  state.focusMode = !state.focusMode;
  document.body.classList.toggle("focus-mode", state.focusMode);
  if (state.focusMode) {
    scene.setBottomOcclusion(0, true);
  } else {
    glideSheet.measure(true);
  }
  scene.resize(true);
  renderChrome();
});

sheetSnapBtn?.addEventListener("click", () => {
  haptic("touch");
  const next = glideSheet.snap === "peek" ? "half" : glideSheet.snap === "half" ? "full" : "peek";
  glideSheet.to(next);
});

depthReelEl?.addEventListener("click", (e) => {
  const ov = e.target.closest("[data-reel-overview]");
  if (ov) {
    haptic("drillOut");
    closeStage();
    return;
  }
  const st = e.target.closest("[data-reel-stage]");
  if (st) {
    haptic("drillIn");
    openStage(Number(st.dataset.reelStage));
  }
});

document.querySelector("#sheet-tabs")?.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-tab]");
  if (!btn) return;
  haptic("detent");
  state.tab = btn.dataset.tab;
  if (!isDesktop() && glideSheet.snap === "peek") glideSheet.to("half");
  renderAllUI();
});

// ── Delegated Sheet Body Events (Stage, Trace, Missions, Learn) ──
sheetBodyEl?.addEventListener("click", (e) => {
  const openStageBtn = e.target.closest("[data-open-stage]");
  if (openStageBtn) {
    haptic("drillIn");
    openStage(Number(openStageBtn.dataset.openStage));
    return;
  }
  if (e.target.closest("[data-close-stage]")) {
    haptic("drillOut");
    closeStage();
    return;
  }
  if (e.target.closest("[data-clear-part]")) {
    haptic("drillOut");
    clearPartSelection();
    return;
  }
  const pickPartBtn = e.target.closest("[data-pick-part]");
  if (pickPartBtn) {
    haptic("drillIn");
    selectPart(pickPartBtn.dataset.pickPart);
    return;
  }
  if (e.target.closest("[data-toggle-terrain]")) {
    toggleTerrain();
    return;
  }
  if (e.target.closest("[data-toggle-solo]")) {
    haptic("detent");
    state.solo = !state.solo;
    scene.isolate(state.solo);
    renderActiveTab();
    return;
  }
  const noteBtn = e.target.closest("[data-open-note], a.wikilink");
  if (noteBtn) {
    e.preventDefault();
    haptic("detent");
    const nid = noteBtn.dataset.openNote || noteBtn.dataset.note || noteBtn.getAttribute("href")?.replace(/^#/, "");
    if (nid) {
      state.activeNoteId = nid;
      state.tab = "learn";
      if (!isDesktop() && glideSheet.snap === "peek") glideSheet.to("half");
      renderAllUI();
    }
    return;
  }
  if (e.target.closest("[data-close-note]")) {
    haptic("micro");
    state.activeNoteId = null;
    renderActiveTab();
    return;
  }
  if (e.target.closest("[data-trace-play]")) {
    haptic("detent");
    state.tracePlaying = !state.tracePlaying;
    renderActiveTab();
    return;
  }
  const stepBtn = e.target.closest("[data-trace-step]");
  if (stepBtn) {
    haptic("micro");
    const maxPs = simModel?.end || 3840625;
    state.tracePs = Math.max(0, Math.min(maxPs, state.tracePs + Number(stepBtn.dataset.traceStep) * 120000));
    syncTraceToScene();
    renderActiveTab();
    return;
  }
  const seekBtn = e.target.closest("[data-trace-seek]");
  if (seekBtn) {
    haptic("detent");
    state.tracePs = Number(seekBtn.dataset.traceSeek);
    syncTraceToScene();
    renderActiveTab();
    return;
  }
  const spdBtn = e.target.closest("[data-trace-speed]");
  if (spdBtn) {
    haptic("micro");
    state.traceSpeed = Number(spdBtn.dataset.traceSpeed);
    renderActiveTab();
    return;
  }
  const missionBtn = e.target.closest("[data-mission-app]");
  if (missionBtn) {
    haptic("detent");
    state.missionApp = missionBtn.dataset.missionApp;
    renderActiveTab();
    return;
  }
  const syncMissionBtn = e.target.closest("[data-sync-mission-3d]");
  if (syncMissionBtn) {
    haptic("drillIn");
    const specId = APP_TO_SPEC[syncMissionBtn.dataset.syncMission3d] || "drone-asic";
    loadSpecimen(specId, { instant: false });
    return;
  }
  const lessonBtn = e.target.closest("[data-lesson-3d]");
  if (lessonBtn) {
    haptic("drillIn");
    const lesson = LESSONS.find((l) => l.id === lessonBtn.dataset.lesson3d);
    if (lesson) {
      state.tab = "stage";
      loadSpecimen(lesson.specId, { targetStage: lesson.stage, targetPart: lesson.part });
    }
    return;
  }
  const catBtn = e.target.closest("[data-kb-cat]");
  if (catBtn) {
    haptic("micro");
    state.kbCategory = catBtn.dataset.kbCat;
    renderActiveTab();
  }
});

sheetBodyEl?.addEventListener("input", (e) => {
  if (e.target.id === "trace-scrubber") {
    state.tracePs = Number(e.target.value);
    syncTraceToScene();
    renderActiveTab();
    return;
  }
  if (e.target.dataset.missionSlider) {
    const key = e.target.dataset.missionSlider;
    state.missionOverrides[state.missionApp] = {
      ...(state.missionOverrides[state.missionApp] || {}),
      [key]: Number(e.target.value),
    };
    renderActiveTab();
    return;
  }
  if (e.target.hasAttribute("data-energy-reuse")) {
    state.energyReuse = Number(e.target.value);
    renderActiveTab();
    return;
  }
  if (e.target.hasAttribute("data-posit-slider")) {
    state.positValue = Number(e.target.value);
    renderActiveTab();
    return;
  }
  if (e.target.id === "kb-search-input") {
    state.kbQuery = e.target.value;
    renderActiveTab();
    const input = sheetBodyEl.querySelector("#kb-search-input");
    if (input) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  }
});

// ── Keyboard Shortcuts ──
window.addEventListener("keydown", (e) => {
  if (e.target.matches("input, textarea") || document.querySelector("#modal")?.open) return;
  if (e.key === "Escape") {
    if (state.focusMode) {
      state.focusMode = false;
      document.body.classList.remove("focus-mode");
      glideSheet.measure(true);
      renderChrome();
    } else if (state.partId) {
      clearPartSelection();
    } else if (state.view === "layer") {
      closeStage();
    }
  } else if (e.key >= "1" && e.key <= "6") {
    const n = Number(e.key);
    const spec = specimenById(state.specId);
    if (n <= spec.stages.length) openStage(n);
  } else if (e.key === "r" || e.key === "R") {
    scene.reset(false);
  } else if (e.key === "t" || e.key === "T") {
    toggleTerrain();
  } else if (e.key === "f" || e.key === "F") {
    btnFullscreen?.click();
  } else if (e.key === "m" || e.key === "M") {
    btnFilter?.click();
  } else if (e.key === ",") {
    btnSettings?.click();
  } else if (e.key === " ") {
    e.preventDefault();
    state.tracePlaying = !state.tracePlaying;
    if (state.tab === "trace") renderActiveTab();
  }
});

// ── Async Real Data Hydration (kpu-sim scene/activity + 115-note knowledge base) ──
async function hydrateAssets() {
  fetch("./assets/kb.json")
    .then((r) => (r.ok ? r.json() : null))
    .then((kbRes) => {
      if (kbRes) {
        kbData = kbRes;
        if (state.tab === "learn") renderActiveTab();
      }
    })
    .catch((err) => console.warn("KB hydration note:", err));

  try {
    const [sceneRes, actRes] = await Promise.all([
      fetch("./assets/scene.json").then((r) => (r.ok ? r.json() : null)),
      fetch("./assets/activity.json").then((r) => (r.ok ? r.json() : null)),
    ]);
    if (sceneRes && actRes) {
      simModel = makeModel(sceneRes, actRes);
      syncTraceToScene();
      if (state.tab === "trace") renderActiveTab();
    }
  } catch (err) {
    console.warn("Trace hydration note:", err);
  }
}

// ── Main 60 FPS Render & Spring Loop ──
let lastNow = performance.now();
let lastTraceUiSync = 0;
let lastTerrainActive = false;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
  lastNow = now;

  if (state.tracePlaying && simModel) {
    const maxPs = simModel.end || 3840625;
    state.tracePs = (state.tracePs + dt * 520000 * state.traceSpeed) % maxPs;
    if (now - lastTraceUiSync > 90) {
      lastTraceUiSync = now;
      syncTraceToScene();
      if (state.tab === "trace") renderActiveTab();
    }
  }

  glideSheet.tick(dt);
  scene.tick(dt, now, true, state.tracePlaying ? 1.25 : 0.72);
  const tNow = scene.isTerrainActive();
  if (tNow !== lastTerrainActive) {
    lastTerrainActive = tNow;
    btnTerrain?.setAttribute("aria-pressed", String(tNow));
    const panelToggle = sheetBodyEl?.querySelector("[data-toggle-terrain]");
    if (panelToggle) panelToggle.classList.toggle("active", tNow);
  }
  requestAnimationFrame(frame);
}

// ── Boot ──
hydrateStaticIcons();
loadSpecimen(state.specId, {
  instant: true,
  targetStage: state.view === "layer" ? state.stage : null,
  targetPart: state.partId,
});
glideSheet.measure(true);
hydrateAssets();
requestAnimationFrame(frame);

// Expose deterministic inspection handle for E2E verification
window.__kpuAtlas = {
  getState: () => ({
    ...state,
    exploredSpecs: [...state.exploredSpecs],
    sheetSnap: glideSheet.snap,
    backend: viewportEl.querySelector("canvas")?.dataset?.backend || "unknown",
    terrainActive: scene.isTerrainActive(),
    specCount: SPECIMEN_CATALOG.length,
    kbCount: kbData.items?.length || 0,
  }),
  selectSpecimen: (id) => loadSpecimen(id, { instant: true }),
  openStage: (n) => openStage(n, { autoSheet: false }),
  selectPart: (id) => selectPart(id, { glide: false }),
  toggleTerrain: (on) => toggleTerrain(on),
  setTab: (t) => {
    state.tab = t;
    renderAllUI();
  },
  snapSheet: (s) => glideSheet.to(s, 0, { silent: true }),
};
