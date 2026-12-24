// Focus-blur Pop-up Picker & Filter (exact Tensor Atlas bottom-thumb mobile & centered desktop modal).
import { icon } from "./icons.js";
import { haptic } from "./haptics.js";
import { esc, two } from "../engine/adapter.js";
import {
  DOMAIN_TAGS,
  POWER_TIERS,
  SPECIMEN_CATALOG,
  SPECIMEN_FAMILIES,
  SPECIMEN_SORTS,
  organizeSpecimens,
  specimenById,
} from "../data/kpu-catalog.js";

function formatSpecimenMetric(s, sort) {
  if (sort === "power") return s.powerW < 1 ? `${Math.round(s.powerW * 1000)} mW` : `${s.powerW.toFixed(1)} W`;
  if (sort === "endurance") return `${s.enduranceGain.toFixed(1)}×`;
  if (sort === "stages") return `${s.stages.length} stages`;
  return s.powerW < 1 ? `${Math.round(s.powerW * 1000)} mW` : `${s.powerW} W`;
}

export function attachMenus({
  state,
  onSelectSpecimen,
  onSelectStage,
  onPowerTier,
  onPickerSort,
  onPickerTag,
  onShareCopy,
}) {
  const el = document.querySelector("#popover");
  const backdrop = document.querySelector("#popover-backdrop");
  const appShell = document.querySelector("#app");
  let trigger = null;
  let dragState = null;

  function setFocusModal(active) {
    if (backdrop) {
      backdrop.hidden = !active;
      backdrop.style.opacity = "";
      backdrop.style.transition = "";
    }
    document.body.classList.toggle("has-model-focus", active);
    if (appShell) {
      appShell.inert = active;
      if (active) appShell.setAttribute("aria-hidden", "true");
      else appShell.removeAttribute("aria-hidden");
    }
    if (active) {
      el.setAttribute("role", "dialog");
      el.setAttribute("aria-modal", "true");
      el.setAttribute("aria-label", "Filter and choose KPU silicon specimen");
    } else {
      el.removeAttribute("role");
      el.removeAttribute("aria-modal");
      el.removeAttribute("aria-label");
      el.style.transform = "";
      el.style.transition = "";
      el.style.left = "";
      el.style.top = "";
    }
  }

  function close(focus = false) {
    if (!trigger) return;
    const prev = trigger;
    prev.setAttribute("aria-expanded", "false");
    trigger = null;
    dragState = null;
    el.hidden = true;
    el.classList.remove("is-models", "is-dragging");
    setFocusModal(false);
    if (focus) prev.focus({ preventScroll: true });
  }

  function place() {
    if (!trigger) return;
    if (el.classList.contains("is-models")) {
      el.style.left = "";
      el.style.top = "";
      return;
    }
    const r = trigger.getBoundingClientRect();
    const gap = 10;
    const maxL = window.innerWidth - el.offsetWidth - gap;
    el.style.left = Math.max(gap, Math.min(maxL, r.left)) + "px";
    const above = r.top > el.offsetHeight + gap;
    const top = above
      ? r.top - el.offsetHeight - gap
      : Math.min(r.bottom + gap, window.innerHeight - el.offsetHeight - gap);
    el.style.top = Math.max(gap, top) + "px";
  }

  function renderModelsContent() {
    const activeTierId = state.powerTier || "all";
    const activeSort = state.pickerSort || "family";
    const activeTag = state.pickerTag || "all";
    const organized = organizeSpecimens(SPECIMEN_CATALOG, {
      sort: activeSort,
      tag: activeTag,
      powerTier: activeTierId,
    });
    const exploredCount = state.exploredSpecs?.size || 1;
    const hasFilter = activeTag !== "all" || activeTierId !== "all";
    const metaNote = hasFilter ? ` · ${organized.length} shown` : "";

    const customHeader = `<div class="pop-head-wrap" data-pop-drag>
      <div class="pop-grab" aria-hidden="true"><i></i></div>
      <div class="pop-head-row">
        <span class="eyebrow">KPU Silicon &amp; Edge ASICs · ${exploredCount}/${SPECIMEN_CATALOG.length} explored${metaNote}</span>
        <button type="button" class="pop-close-btn pop-close-top" data-close-popover aria-label="Close specimen filter" title="Close (Esc)">${icon("X", 16)}</button>
      </div>
    </div>`;

    const sortBar =
      `<div class="pop-sort-bar" role="group" aria-label="Sort specimens by">` +
      SPECIMEN_SORTS.map(
        (s) =>
          `<button type="button" class="pop-mini-pill ${s.id === activeSort ? "active" : ""}" data-picker-sort="${s.id}" aria-pressed="${s.id === activeSort}">${s.label}</button>`,
      ).join("") +
      `</div>`;

    const tierBar =
      `<div class="pop-tier-bar" role="group" aria-label="Filter by power envelope">` +
      POWER_TIERS.map(
        (t) =>
          `<button type="button" class="pop-tier-btn ${t.id === activeTierId ? "active" : ""}" data-power-tier="${t.id}" aria-pressed="${t.id === activeTierId}">${t.label}</button>`,
      ).join("") +
      `</div>`;

    const tagBar =
      `<div class="pop-tag-bar" role="group" aria-label="Filter by mission domain">` +
      DOMAIN_TAGS.map(
        (tg) =>
          `<button type="button" class="pop-tag-btn ${tg.id === activeTag ? "active" : ""}" data-picker-tag="${tg.id}" aria-pressed="${tg.id === activeTag}">${tg.label}</button>`,
      ).join("") +
      `</div>`;

    const renderRow = (s, showMetric) => {
      const active = state.specId === s.id;
      const explored = state.exploredSpecs?.has(s.id);
      const metric = `<span class="pop-metric">${esc(formatSpecimenMetric(s, activeSort))}</span>`;
      const leadDot = showMetric
        ? `<i class="pop-fam-pip${explored ? " is-stamped" : ""}" style="background:${s.familyColor}" aria-hidden="true"></i>`
        : explored
          ? `<i class="stamp-dot" aria-hidden="true"></i>`
          : "";
      return `<button type="button" data-val="${s.id}" class="pop-spec-row ${active ? "active" : ""}${s.exceedsTier ? " is-dim" : ""}${s.isCrown ? " has-crown" : ""}" aria-pressed="${active}">
        <span>${leadDot}${esc(s.name)}${s.isCrown ? '<b class="crown-mark" title="Top efficiency in this power tier">◆</b>' : ""}<small>${esc(s.badge)}</small></span>
        <span class="pop-row-r">${metric}${active ? icon("Check", 15) : ""}</span>
      </button>`;
    };

    let rowsHtml = "";
    if (!organized.length) {
      rowsHtml = `<div class="pop-empty">No silicon specimens match this domain filter.</div>`;
    } else if (activeSort === "family") {
      rowsHtml = SPECIMEN_FAMILIES.map((fam) => {
        const items = organized.filter((s) => s.family === fam.id);
        if (!items.length) return "";
        return (
          `<div class="pop-fam-head"><i style="background:${fam.color}"></i><span>${esc(fam.name)}</span></div>` +
          items.map((s) => renderRow(s, false)).join("")
        );
      }).join("");
    } else {
      rowsHtml = organized.map((s) => renderRow(s, true)).join("");
    }

    const body =
      `<div class="pop-list" id="pop-model-list">${rowsHtml}</div>` +
      `<div class="pop-dock">` +
      `<div class="pop-controls">${sortBar}${tierBar}${tagBar}</div>` +
      `<div class="pop-dock-actions">` +
      `<button type="button" class="pop-max-btn" data-reset-filters>${icon("RotateCcw", 14)}<span>Reset filters</span></button>` +
      `<button type="button" class="pop-close-btn pop-close-dock" data-close-popover aria-label="Close specimen filter" title="Close (Esc)">${icon("X", 17)}</button>` +
      `</div></div>`;

    return customHeader + body;
  }

  function open(btn, { preserveFocus = false } = {}) {
    if (trigger === btn && !preserveFocus) return close(true);
    const kind = btn.dataset.popup;
    const isModels = kind === "models";
    if (!preserveFocus) close(false);
    trigger = btn;
    btn.setAttribute("aria-expanded", "true");
    el.classList.toggle("is-models", isModels);
    setFocusModal(isModels);

    if (kind === "models") {
      el.innerHTML = renderModelsContent();
    } else if (kind === "stages") {
      const spec = specimenById(state.specId);
      const rows = spec.stages
        .map((st) => {
          const active = state.view === "layer" && state.stage === st.index;
          return `<button type="button" data-stage="${st.index}" class="${active ? "active" : ""}" aria-pressed="${active}">
            <span><i class="pop-fam-pip" style="background:${st.color}"></i>S${two(st.index)} · ${esc(st.name)}<small>${esc(st.metric)}</small></span>
            ${active ? icon("Check", 15) : ""}
          </button>`;
        })
        .join("");
      el.innerHTML = `<span class="eyebrow">Jump to silicon stage</span>${rows}`;
    } else if (kind === "share") {
      const url = window.location.href;
      el.innerHTML = `<span class="eyebrow">Share this 3D view</span>
        <div class="pop-share-box">
          <code>${esc(url)}</code>
          <button type="button" class="pop-share-copy" data-copy-url>${icon("Share2", 14)}<span>Copy link</span></button>
        </div>`;
    }

    el.hidden = false;
    place();
    if (!preserveFocus) {
      el.querySelector("button")?.focus({ preventScroll: true });
    }
  }

  el.addEventListener("click", (e) => {
    const closeBtn = e.target.closest("[data-close-popover]");
    if (closeBtn) {
      haptic("micro");
      close(true);
      return;
    }
    const sortBtn = e.target.closest("[data-picker-sort]");
    if (sortBtn) {
      haptic("detent");
      onPickerSort?.(sortBtn.dataset.pickerSort);
      open(trigger, { preserveFocus: true });
      return;
    }
    const tierBtn = e.target.closest("[data-power-tier]");
    if (tierBtn) {
      haptic("detent");
      onPowerTier?.(tierBtn.dataset.powerTier);
      open(trigger, { preserveFocus: true });
      return;
    }
    const tagBtn = e.target.closest("[data-picker-tag]");
    if (tagBtn) {
      haptic("detent");
      onPickerTag?.(tagBtn.dataset.pickerTag);
      open(trigger, { preserveFocus: true });
      return;
    }
    const resetBtn = e.target.closest("[data-reset-filters]");
    if (resetBtn) {
      haptic("micro");
      onPickerSort?.("family");
      onPowerTier?.("all");
      onPickerTag?.("all");
      open(trigger, { preserveFocus: true });
      return;
    }
    const copyBtn = e.target.closest("[data-copy-url]");
    if (copyBtn) {
      haptic("confirm");
      onShareCopy?.();
      copyBtn.querySelector("span").textContent = "Copied!";
      setTimeout(() => close(false), 600);
      return;
    }
    const stageBtn = e.target.closest("button[data-stage]");
    if (stageBtn) {
      haptic("drillIn");
      const n = Number(stageBtn.dataset.stage);
      close(false);
      onSelectStage?.(n);
      return;
    }
    const specBtn = e.target.closest("button[data-val]");
    if (specBtn) {
      haptic("drillIn");
      const id = specBtn.dataset.val;
      close(false);
      onSelectSpecimen?.(id);
    }
  });

  // Mobile drag-down-to-dismiss on the pop-up header grab bar
  el.addEventListener("pointerdown", (e) => {
    if (!el.classList.contains("is-models") || window.innerWidth > 650) return;
    if (!e.target.closest("[data-pop-drag]")) return;
    dragState = { id: e.pointerId, y0: e.clientY, y: e.clientY, t0: performance.now() };
    el.classList.add("is-dragging");
    try {
      el.setPointerCapture(e.pointerId);
    } catch {}
  });
  el.addEventListener("pointermove", (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dy = Math.max(0, e.clientY - dragState.y0);
    dragState.y = e.clientY;
    el.style.transform = `translate3d(0, ${dy}px, 0)`;
    if (backdrop) backdrop.style.opacity = String(Math.max(0.15, 1 - dy / 340));
  });
  const endDrag = (e) => {
    if (!dragState || e.pointerId !== dragState.id) return;
    const dy = Math.max(0, dragState.y - dragState.y0);
    const dt = Math.max(16, performance.now() - dragState.t0);
    const vy = (dy / dt) * 1000;
    dragState = null;
    el.classList.remove("is-dragging");
    if (dy > 76 || vy > 520) {
      haptic("drillOut");
      close(false);
    } else {
      el.style.transition = "transform 180ms cubic-bezier(.2,.9,.3,1)";
      el.style.transform = "translate3d(0,0,0)";
      if (backdrop) backdrop.style.opacity = "";
      setTimeout(() => {
        el.style.transition = "";
      }, 200);
    }
  };
  el.addEventListener("pointerup", endDrag);
  el.addEventListener("pointercancel", endDrag);

  backdrop?.addEventListener("click", () => {
    haptic("micro");
    close(false);
  });

  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape" && trigger) {
      e.preventDefault();
      close(true);
    }
  });
  window.addEventListener("resize", () => {
    if (trigger) place();
  });
  document.addEventListener("pointerdown", (e) => {
    if (!trigger || el.classList.contains("is-models")) return;
    if (!el.contains(e.target) && !trigger.contains(e.target)) close(false);
  });

  return { open, close, isOpen: () => !!trigger };
}
