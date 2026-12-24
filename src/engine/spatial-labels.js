import { Vector3 } from "three";
import { clamp, N, two } from "./adapter.js";
import { mix, windowed } from "./unfold.js";
import { icon } from "../ui/icons.js";

function labelButton(item) {
  const btn = document.createElement("button");
  btn.className = "annotation " + (item.side > 0 ? "above" : "below") + (item.token ? " word" : "");
  btn.style.setProperty("--tint", item.color);
  btn.dataset.part = item.id || item.target.id;
  btn.innerHTML = `<span class="callout">${item.token ? "" : "<i></i>"}${item.title}${item.subtitle ? " <b>" + item.subtitle + "</b>" : ""}</span>${item.token ? "<strong></strong>" : ""}<span class="leader"></span>`;
  return btn;
}

export class Labels {
  constructor(el, view) {
    this.el = el;
    this.view = view;
    this.banks = [];
  }
  mount(graph) {
    if (graph?.mode === "model") {
      this.el.innerHTML = "";
      this.banks = [];
      this.detail = null;
      this.stack = null;
      this.active = null;
      this.model = graph;
      for (const item of graph.labels || []) {
        this.el.append((item.element = labelButton(item)));
        if (item.id === "stack") this.stack = item;
      }
      if (!graph.staticLayout && (graph.layerCount || N)) {
        for (const side of [-1, 1]) {
          const element = labelButton({
            id: "bank",
            side: 1,
            title: "",
            color: side < 0 ? "#5be9d6" : "#d7b986",
          });
          element.classList.add("bank-label");
          element.hidden = true;
          this.banks.push({ element, side });
          this.el.append(element);
        }
      }
      return;
    }
    if (this.detail) for (const item of this.detail.labels || []) item.element?.remove();
    this.detail = graph;
    if (graph) {
      for (const item of graph.labels || []) {
        if (!item.element) item.element = labelButton(item);
        this.el.append(item.element);
      }
    }
  }
  token(_pass, customInput, customOutput) {
    if (!this.model) return;
    for (const label of this.model.labels || []) {
      if (!label.token) continue;
      const t = label.token === "input" ? customInput : customOutput;
      if (t == null) continue;
      const strong = label.element?.querySelector("strong");
      if (strong) strong.textContent = String(t);
      label.element?.setAttribute("aria-label", label.title + " " + String(t));
    }
  }
  mark(stage) {
    if (!this.stack) return;
    const btn = this.stack.element;
    const total = this.model?.layerCount || N;
    if (btn.dataset.active === String(stage) && btn.dataset.total === String(total)) return;
    btn.dataset.active = stage;
    btn.dataset.total = total;
    this.active = stage ? this.model.byId.get("layer-" + stage) : null;
    btn.style.setProperty("--tint", this.active?.color ?? "#d7b986");
    btn.querySelector(".callout").innerHTML = stage
      ? `<i></i> Stage ${two(stage)} <b>/ ${total}</b>`
      : `<i></i>Pipeline <b>× ${total}</b>`;
    this.view.cameraDirty = true;
  }
  avoid(card) {
    for (const { el, left, right, top, bottom } of this.boxes || []) {
      const blocked =
        card &&
        left < card.right + 8 &&
        right > card.left - 8 &&
        bottom > card.top - 3 &&
        top < card.bottom + 3;
      el.classList.toggle("obscured", !!blocked && !el.matches(":hover,:focus-visible"));
    }
  }
  chrome(view, w, h) {
    const key = `${w}x${h}:${Math.round(view.visH || 0)}`;
    if (this._chromeKey === key) return this._chrome;
    this._chromeKey = key;
    this._chrome = [];
    const host = view.el?.getBoundingClientRect?.();
    const foot = document.querySelector(".stage-foot");
    if (host && foot && foot.offsetParent) {
      const r = foot.getBoundingClientRect();
      if (r.width && r.height) {
        this._chrome.push({
          left: r.left - host.left,
          right: r.right - host.left,
          top: r.top - host.top,
          bottom: r.bottom - host.top,
        });
      }
    }
    return this._chrome;
  }
  position() {
    const view = this.view;
    if (!view.showLabels || !view.plan) return;
    const { w, h, focus, plan, open, solo } = view;
    const topMin = view.topSafe || 64;
    const visH = Math.max(topMin + 120, view.visH || h);
    const narrow = w < 650;
    const micro = w < 490;
    const boxes = (this.boxes = []);
    const fixed = this.chrome(view, w, h);
    const clear = 1 - clamp((view.terrainBlend || 0) * 1.6, 0, 1);
    const helpers = [
      [this.model, (1 - windowed(open, 0.018, 0.25)) * clear],
      [this.detail, windowed(open, 0.53, 0.94) * clear],
    ];
    const place = (el, point, side, width, size, length, opacity, bank = false) => {
      const { x, y } = point;
      width = Math.max(width, el.offsetWidth || 0);
      const px = clamp(x, width / 2 + 4, w - width / 2 - 4);
      const left = px - width / 2;
      const right = px + width / 2;
      const hit = (py) => (b) =>
        left < b.right + 4 && right > b.left - 4 && py - size / 2 < b.bottom + 5 && py + size / 2 > b.top - 5;
      const hits = (py) => boxes.some(hit(py)) || fixed.some(hit(py));
      let py = clamp(y - side * length, topMin + size / 2 + 4, visH - size / 2 - 8);
      if (bank && hits(py)) {
        side = -1;
        py = clamp(point.bottom + length, topMin + size / 2 + 4, visH - size / 2 - 8);
      }
      const anchor = bank && side < 0 ? point.bottom : y;
      if (bank) {
        el.classList.toggle("below", side < 0);
        el.classList.toggle("above", side > 0);
      }
      el.hidden = hits(py) || Math.abs(x - px) > 54 || (anchor - py) * side < size / 2;
      if (el.hidden) return;
      boxes.push({ el, left, top: py - size / 2, right, bottom: py + size / 2 });
      el.classList.remove("obscured");
      el.style.opacity = String(opacity);
      el.style.transform = `translate3d(${px.toFixed(1)}px,${py.toFixed(1)}px,0) translate(-50%,-50%)`;
      el.style.setProperty("--stem", Math.max(0, Math.abs(anchor - py) - size / 2 - 2) + "px");
    };
    for (const [graph, opacity] of helpers) {
      if (!graph) continue;
      const inner = graph === this.detail;
      const items = [...(graph.labels || [])].sort((a, b) => Number(!!b.token) - Number(!!a.token));
      for (const item of items) {
        const { target, element: el, side } = item;
        const omit = inner && narrow && ["mix", "collect"].includes(target.id);
        if (opacity < 0.015 || omit) {
          el.hidden = true;
          continue;
        }
        const active = !narrow && item === this.stack && this.active;
        const p = (active || target).pose;
        let x = p.x;
        if (item.x != null && !active) {
          x = inner ? mix(this.model.byId.get("layer-" + focus).x, plan.x(item.x), open) : item.x;
        }
        const point = view.screen(x, p.y + (side * p.h) / 2, p.z);
        const length = item.token && narrow ? 42 : (item.length || 30) * (micro ? 0.74 : narrow ? 0.84 : 1);
        const width = item.token ? (micro ? 76 : 112) : item.title.length * 7 + (item.subtitle ? 52 : 24);
        const size = (item.token ? 52 : 24) * (micro ? 0.84 : 1);
        place(el, point, side, width, size, length, opacity);
      }
    }
    const show = windowed(open, 0.6, 1) * (1 - windowed(solo, 0, 0.57)) * clear;
    const total = this.model?.layerCount || N;
    for (const { element: el, side } of this.banks) {
      const start = side < 0 ? 1 : focus + 1;
      const end = side < 0 ? focus - 1 : total;
      const neighbor = focus + side;
      if (start > end || show < 0.02 || !this.model.byId.get("layer-" + start)) {
        el.hidden = true;
        continue;
      }
      const a = this.model.byId.get("layer-" + start).pose;
      const b = this.model.byId.get("layer-" + end).pose;
      const slug = start === end ? `S${two(start)}` : `S${two(start)}–${two(end)}`;
      if (el.dataset.part !== "layer-" + neighbor) {
        el.dataset.part = "layer-" + neighbor;
        el.querySelector(".callout").innerHTML = icon("Layers", 13) + slug;
        el.setAttribute("aria-label", `Open stage ${neighbor}`);
      }
      const center = (a.x + b.x) / 2;
      const radius = Math.max(a.h, b.h) * 0.5;
      const point = view.screen(center, radius, 0);
      point.bottom = view.screen(center, -radius, 0).y;
      place(el, point, 1, micro ? 52 : 68, 21, micro ? 22 : 30, show, true);
    }
  }
}

export class HoverLabel {
  constructor(el, view) {
    this.el = el;
    this.view = view;
    this.screenPoint = new Vector3();
  }
  hide() {
    this.id = null;
    this.el.hidden = true;
    this.el.removeAttribute("data-part");
    this.view.labels.avoid(null);
  }
  show(id) {
    const now = performance.now();
    const fresh = !this.id || now - this.shownAt > 180;
    this.id = id;
    this.shownAt = now;
    this.refresh(fresh);
  }
  refresh(fresh = false) {
    if (!this.id) return;
    const v = this.view;
    const id = this.id === "stack" && v.current ? "layer-" + v.current : this.id;
    const expanded = v.detail && id === "layer-" + v.focus;
    const primary = expanded ? v.detail.byId.get("mix") : v.model.byId.get(id);
    const part = primary || v.detail?.byId.get(id) || v.model.byId.get("layer-1");
    if (!part) return this.hide();
    this.target = part;
    const detail = part.explain || {
      eyebrow: part.layer ? `Stage ${two(part.layer)}` : "Silicon stage",
      meta: part.rows && part.cols ? `${part.rows}×${part.cols} matrix` : "Dataflow unit",
      title: part.label || part.id,
      body: "Tap to unfold this hardware stage and inspect live weights, PE activity, and 3D Bars & Sinks.",
      stat: "Tap to inspect internals",
      weights: part.rows && part.cols ? part.rows * part.cols : 0,
    };
    const card = this.el;
    card.dataset.part = id;
    card.style.setProperty("--tone", part.color || "#5be9d6");
    card.classList.toggle("instant", v.reduce);
    if (fresh || !this.panel) {
      card.innerHTML = `<svg class="tether" aria-hidden="true">
          <path pathLength="1"></path><circle r="7" class="pin-halo"></circle><circle r="3" class="pin"></circle>
        </svg>
        <div class="tip-card">
          <div class="tip-meta"><span></span><span></span></div>
          <strong></strong><p></p>
          <div class="tip-fact"></div>
        </div>`;
      this.panel = card.querySelector(".tip-card");
      this.path = card.querySelector("path");
      this.pins = card.querySelectorAll("circle");
    }
    const field = (s) => this.panel.querySelector(s);
    field(".tip-meta span:first-child").textContent = detail.eyebrow || "";
    field(".tip-meta span:last-child").textContent = detail.meta || "";
    field("strong").textContent = detail.title || "";
    field("p").textContent = detail.body || "";
    const stat = field(".tip-fact");
    stat.innerHTML = icon(detail.weights ? "Grid2x2" : "Activity", 14);
    stat.append(detail.stat || "");
    card.hidden = false;
    this.cardW = this.panel.offsetWidth || 240;
    this.cardH = this.panel.offsetHeight || 110;
    this.position();
  }
  position() {
    if (!this.id || !this.panel) return;
    const { w, h, scale, camera, labels } = this.view;
    const visH = Math.max(150, this.view.visH || h);
    const pose = this.target.pose;
    const center = this.view.screen(pose.x, pose.y, pose.z);
    const card = this.panel;
    const width = this.cardW || 240;
    const height = this.cardH || 110;
    const side = center.x >= w / 2 ? -1 : 1;
    const sideRoom = (side > 0 ? w - center.x : center.x) - width;
    const horizontal = sideRoom >= 40;
    const below = !horizontal && center.y < visH / 2;
    const up = horizontal || below ? 1 : -1;
    const anchor = new Vector3(pose.x, pose.y + up * pose.h * 0.43, pose.z);
    const pxPerDepth = this.view.screen(pose.x, pose.y, pose.z + 1).x - center.x;
    if (Math.abs(pxPerDepth) > 0.001) {
      const dz = (clamp(center.x, 14, w - 14) - center.x) / pxPerDepth;
      anchor.z += clamp(dz, -pose.d * 0.49, pose.d * 0.49);
    }
    const topY = this.view.screen(anchor.x, anchor.y, anchor.z).y;
    const pxPerHeight = this.view.screen(pose.x, pose.y + 1, pose.z).y - center.y;
    const dy = (clamp(topY, 16, visH - 16) - topY) / pxPerHeight;
    anchor.y = clamp(anchor.y + dy, pose.y - pose.h * 0.49, pose.y + pose.h * 0.49);
    const pin = this.view.screen(anchor.x, anchor.y, anchor.z);
    const reach = horizontal ? Math.min(74, Math.max(26, sideRoom * 0.53)) : 0;
    const endpoint = anchor
      .clone()
      .addScaledVector(
        this.screenPoint.setFromMatrixColumn(camera.matrixWorld, 0),
        horizontal ? (side * (reach + width / 2)) / scale : 0,
      );
    const lift = horizontal ? 44 : (below ? -1 : 1) * (height / 2 + 40);
    endpoint.addScaledVector(this.screenPoint.setFromMatrixColumn(camera.matrixWorld, 1), lift / scale);
    const pos = this.view.screen(endpoint.x, endpoint.y, endpoint.z);
    const x = clamp(pos.x - width / 2, 7, w - width - 7);
    const y = clamp(pos.y - height / 2, 7, Math.max(7, visH - height - 10));
    const endX = horizontal ? (side > 0 ? x : x + width) : clamp(pin.x, x + 16, x + width - 16);
    const endY = horizontal ? y + height * 0.54 : below ? y : y + height;
    const midX = horizontal ? mix(pin.x, endX, 0.48) : endX;
    const midY = horizontal ? endY : mix(pin.y, endY, 0.5);
    this.path.setAttribute("d", `M ${pin.x} ${pin.y} L ${midX} ${midY} L ${endX} ${endY}`);
    for (const c of this.pins) {
      c.setAttribute("cx", pin.x);
      c.setAttribute("cy", pin.y);
    }
    card.style.left = x + "px";
    card.style.top = y + "px";
    card.style.transformOrigin = `${endX - x}px ${endY - y}px`;
    card.style.setProperty("--fly", pin.x - endX + "px");
    card.style.setProperty("--rise", pin.y - endY + "px");
    card.style.setProperty("--tilt", side * 19 + "deg");
    labels.avoid({ left: x, right: x + width, top: y, bottom: y + height });
  }
}
