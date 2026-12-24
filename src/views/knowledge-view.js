// Mode 5: Curated KPU Research Knowledge Atlas (MIT native Canvas 2D constellation graph)
// Explores all 115 curated public KPU notes and papers linked by explicit [[wikilinks]].

import { sound } from '../lib/audio.js';

const SUBJECT_PALETTE = [
  '#d7b986', // gold
  '#5be9d6', // teal
  '#6cb8ff', // sky
  '#4fd69a', // mint
  '#ff8c66', // coral
  '#f2c14e', // amber
  '#93c5fd', // steel
  '#ff7ea8', // rose
];

const DEFAULT_ENTRY_ID = 'what-is-a-kpu';

const esc = (s) =>
  String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);

export function createKnowledgeView(container, { onNavigate }) {
  let mounted = false;
  let active = false;
  let data = null;
  let byId = new Map();
  let nodes = [];
  let nodeById = new Map();
  let subjectColors = new Map();
  let subjectCounts = [];
  let clusterCenters = [];

  let selectedId = DEFAULT_ENTRY_ID;
  let hoveredId = null;
  let activeSubject = 'ALL';
  let query = '';

  // Camera state (world coords centered at 0,0)
  let camX = 0;
  let camY = 0;
  let zoom = 0.88;
  let dragging = false;
  let dragMoved = false;
  let dragStartX = 0;
  let dragStartY = 0;
  let camStartX = 0;
  let camStartY = 0;

  let canvas = null;
  let readerEl = null;
  let searchEl = null;

  function buildLayout(kb) {
    byId = new Map(kb.items.map((it) => [it.id, it]));
    const groups = new Map();
    for (const it of kb.items) {
      if (!groups.has(it.subject)) groups.set(it.subject, []);
      groups.get(it.subject).push(it);
    }

    const subjects = [...groups.keys()].sort((a, b) => groups.get(b).length - groups.get(a).length);
    subjectColors = new Map();
    subjectCounts = subjects.map((s, idx) => {
      const color = SUBJECT_PALETTE[idx % SUBJECT_PALETTE.length];
      subjectColors.set(s, color);
      return { subject: s, count: groups.get(s).length, color };
    });

    nodes = [];
    nodeById = new Map();
    clusterCenters = [];

    const ringR = subjects.length > 1 ? 260 : 0;
    const goldenAngle = 2.399963229728653;

    subjects.forEach((subj, sIdx) => {
      const theta = (sIdx / Math.max(1, subjects.length)) * Math.PI * 2 - Math.PI / 2;
      const cx = Math.cos(theta) * ringR;
      const cy = Math.sin(theta) * ringR;
      const color = subjectColors.get(subj);
      clusterCenters.push({ subject: subj, x: cx, y: cy, color });

      const list = [...groups.get(subj)].sort((a, b) => b.degree - a.degree || a.name.localeCompare(b.name));
      list.forEach((item, idx) => {
        const dist = idx === 0 ? 0 : 28 + Math.sqrt(idx) * 32;
        const ang = idx * goldenAngle + sIdx * 0.7;
        const x = cx + Math.cos(ang) * dist;
        const y = cy + Math.sin(ang) * dist;
        const r = Math.min(12, 4.5 + Math.sqrt(item.degree || 1) * 1.45);
        const node = { id: item.id, item, x, y, r, color };
        nodes.push(node);
        nodeById.set(item.id, node);
      });
    });
  }

  function matchesFilter(item) {
    if (activeSubject !== 'ALL' && item.subject !== activeSubject) return false;
    if (query) {
      return item.searchText.includes(query);
    }
    return true;
  }

  function worldToScreen(wx, wy, w, h) {
    return {
      x: (wx - camX) * zoom + w / 2,
      y: (wy - camY) * zoom + h / 2,
    };
  }

  function screenToWorld(sx, sy, w, h) {
    return {
      x: (sx - w / 2) / zoom + camX,
      y: (sy - h / 2) / zoom + camY,
    };
  }

  function centerOnNode(id, targetZoom = null) {
    const node = nodeById.get(id);
    if (!node) return;
    camX = node.x;
    camY = node.y;
    if (targetZoom != null) zoom = targetZoom;
    drawGraph();
  }

  function fitGraph() {
    if (!canvas || !nodes.length) {
      camX = 0;
      camY = -20;
      zoom = 0.68;
      return;
    }
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, rect.width || 900);
    const h = Math.max(240, rect.height || 700);
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const n of nodes) {
      if (n.x < minX) minX = n.x;
      if (n.x > maxX) maxX = n.x;
      if (n.y < minY) minY = n.y;
      if (n.y > maxY) maxY = n.y;
    }
    const topToolbarH = w > 640 ? 112 : 126;
    const availW = Math.max(220, w - 120);
    const availH = Math.max(180, h - topToolbarH - 56);
    const spanX = Math.max(200, maxX - minX + 120);
    const spanY = Math.max(200, maxY - minY + 140);
    zoom = Math.max(0.42, Math.min(0.92, Math.min(availW / spanX, availH / spanY)));
    camX = (minX + maxX) / 2;
    // Shift camera slightly up in world coords so constellation sits cleanly below top toolbar
    camY = (minY + maxY) / 2 - (topToolbarH * 0.42) / zoom;
  }

  function resetCamera() {
    fitGraph();
    drawGraph();
  }

  function drawGraph() {
    if (!canvas || !data) return;
    const rect = canvas.getBoundingClientRect();
    const w = Math.max(300, Math.round(rect.width || 600));
    const h = Math.max(240, Math.round(rect.height || 500));
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    // Deep obsidian starfield backdrop
    ctx.fillStyle = '#070a11';
    ctx.fillRect(0, 0, w, h);

    // Subtle radial coordinate grid
    const center = worldToScreen(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.035)';
    ctx.lineWidth = 1;
    for (const rad of [140, 260, 390]) {
      ctx.beginPath();
      ctx.arc(center.x, center.y, rad * zoom, 0, Math.PI * 2);
      ctx.stroke();
    }

    const focusId = hoveredId || selectedId;
    const focusItem = byId.get(focusId);
    const focusNeighbors = new Set(focusItem ? focusItem.neighbors : []);

    // Draw edges
    for (let i = 0; i < data.edges.length; i++) {
      const e = data.edges[i];
      const na = nodeById.get(e.a);
      const nb = nodeById.get(e.b);
      if (!na || !nb) continue;
      const visA = matchesFilter(na.item);
      const visB = matchesFilter(nb.item);
      const incident = e.a === focusId || e.b === focusId;
      if (!incident && (!visA || !visB)) continue;

      const pa = worldToScreen(na.x, na.y, w, h);
      const pb = worldToScreen(nb.x, nb.y, w, h);
      ctx.beginPath();
      ctx.moveTo(pa.x, pa.y);
      ctx.lineTo(pb.x, pb.y);
      if (incident) {
        ctx.strokeStyle = 'rgba(91, 233, 214, 0.58)';
        ctx.lineWidth = 1.6;
      } else {
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.065)';
        ctx.lineWidth = 0.9;
      }
      ctx.stroke();
    }

    // Subject cluster titles
    ctx.font = '600 11px "IBM Plex Mono", monospace';
    ctx.textAlign = 'center';
    for (const c of clusterCenters) {
      if (activeSubject !== 'ALL' && activeSubject !== c.subject) continue;
      const p = worldToScreen(c.x, c.y - 108, w, h);
      ctx.fillStyle = c.color;
      ctx.globalAlpha = 0.72;
      ctx.fillText(c.subject.toUpperCase(), p.x, p.y);
    }
    ctx.globalAlpha = 1;

    // Nodes
    const labelQueue = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const vis = matchesFilter(n.item);
      const isSel = n.id === selectedId;
      const isHov = n.id === hoveredId;
      const isNbr = focusNeighbors.has(n.id);
      const p = worldToScreen(n.x, n.y, w, h);

      if (p.x < -30 || p.x > w + 30 || p.y < -30 || p.y > h + 30) continue;

      const rad = n.r * Math.max(0.75, Math.min(1.5, zoom));
      const alpha = isSel || isHov ? 1 : vis ? (isNbr ? 0.96 : 0.78) : 0.14;

      if (isSel || isHov) {
        ctx.beginPath();
        ctx.arc(p.x, p.y, rad + 7, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? 'rgba(215, 185, 134, 0.24)' : 'rgba(91, 233, 214, 0.22)';
        ctx.fill();
      }

      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(p.x, p.y, rad, 0, Math.PI * 2);
      ctx.fillStyle = isSel ? '#f2f5fa' : n.color;
      ctx.fill();

      if (isSel || isHov || isNbr) {
        ctx.lineWidth = isSel ? 2.2 : 1.4;
        ctx.strokeStyle = isSel ? '#d7b986' : '#5be9d6';
        ctx.stroke();
      }
      ctx.globalAlpha = 1;

      if (isSel || isHov || (isNbr && zoom > 0.7) || (vis && query && nodes.length <= 200) || (vis && n.item.degree >= 9 && zoom > 0.75)) {
        labelQueue.push({ n, p, isSel, isHov });
      }
    }

    // Draw crisp node labels on top
    ctx.font = '500 11.5px "Instrument Sans", sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    const maxLabels = 24;
    for (let i = 0; i < Math.min(labelQueue.length, maxLabels); i++) {
      const { n, p, isSel, isHov } = labelQueue[i];
      const text = n.item.name.length > 34 ? `${n.item.name.slice(0, 32)}…` : n.item.name;
      const lx = p.x + n.r + 7;
      const ly = p.y;
      const tw = ctx.measureText(text).width;
      ctx.fillStyle = isSel || isHov ? 'rgba(7, 10, 17, 0.92)' : 'rgba(7, 10, 17, 0.72)';
      ctx.beginPath();
      ctx.roundRect(lx - 4, ly - 9, tw + 8, 18, 5);
      ctx.fill();
      ctx.fillStyle = isSel ? '#d7b986' : isHov ? '#5be9d6' : '#dfe7f5';
      ctx.fillText(text, lx, ly);
    }
  }

  function findNodeAt(sx, sy) {
    if (!canvas) return null;
    const rect = canvas.getBoundingClientRect();
    const w = rect.width || 600;
    const h = rect.height || 500;
    let best = null;
    let bestDist = 18;
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const p = worldToScreen(n.x, n.y, w, h);
      const d = Math.hypot(p.x - sx, p.y - sy);
      if (d < Math.max(bestDist, n.r * zoom + 8)) {
        best = n;
        bestDist = d;
      }
    }
    return best;
  }

  function renderReader() {
    if (!readerEl || !data) return;
    const item = byId.get(selectedId) || data.items[0];
    if (!item) return;

    const matching = query
      ? data.items.filter((it) => matchesFilter(it)).slice(0, 10)
      : [];

    const subjectColor = subjectColors.get(item.subject) || '#d7b986';

    readerEl.innerHTML = `
      ${
        query
          ? `
        <div style="margin-bottom:18px;padding-bottom:14px;border-bottom:1px solid var(--line);">
          <div class="mono" style="font-size:12px;color:var(--teal);margin-bottom:6px;">
            ${matching.length} matching ${matching.length === 1 ? 'entry' : 'entries'} for “${esc(query)}”
          </div>
          <div class="kb-list-grid" style="margin-top:6px;">
            ${
              matching.length
                ? matching
                    .map(
                      (m) => `
                  <button type="button" class="kb-list-item" data-kb-id="${esc(m.id)}">
                    <strong>${esc(m.name)}</strong>
                    <small>${esc(m.subject)} · ${esc(m.sub)}</small>
                  </button>
                `,
                    )
                    .join('')
                : '<p style="font-size:13px;color:var(--mute);margin:4px 0 0;">No entries matched that query. Try “posit”, “credit”, “writeback”, or “robot”.</p>'
            }
          </div>
        </div>
      `
          : ''
      }

      <div style="display:flex;flex-wrap:wrap;align-items:center;gap:6px;">
        <span class="badge" style="border-color:${subjectColor};color:${subjectColor};">${esc(item.subject)}</span>
        <span class="badge">${esc(item.sub)}</span>
        ${item.date ? `<span class="badge">${esc(item.date)}</span>` : ''}
      </div>

      <h2>${esc(item.name)}</h2>
      <p class="kb-summary">${esc(item.def)}</p>

      <div style="display:flex;flex-wrap:wrap;gap:8px;margin-bottom:14px;">
        <button type="button" id="kb-center-btn" class="btn-ghost" style="min-height:36px;padding:0 12px;font-size:12.5px;">Center on graph</button>
        ${(item.links || [])
          .map(
            (l) =>
              `<a class="btn-ghost" style="min-height:36px;padding:0 12px;font-size:12.5px;" href="${esc(l.url)}" target="_blank" rel="noopener noreferrer">${esc(l.label)} ↗</a>`,
          )
          .join('')}
      </div>

      ${item.authors ? `<p style="font-size:12.5px;color:var(--mute);margin:0 0 12px;">Authors: ${esc(item.authors)}</p>` : ''}

      <div class="kb-body">${item.html}</div>

      <div style="margin-top:20px;padding-top:14px;border-top:1px solid var(--line);">
        <div class="mono" style="font-size:11.5px;color:var(--gold);margin-bottom:6px;">
          CONNECTED IN GRAPH (${item.neighbors.length})
        </div>
        <div class="kb-neighbor-list">
          ${item.neighbors
            .map((nid) => {
              const target = byId.get(nid);
              if (!target) return '';
              return `<button type="button" class="kb-chip" data-kb-id="${esc(nid)}">${esc(target.name)}</button>`;
            })
            .join('')}
        </div>
      </div>
    `;

    readerEl.querySelector('#kb-center-btn')?.addEventListener('click', () => {
      centerOnNode(item.id, Math.max(zoom, 1.05));
      sound.tick();
    });

    readerEl.querySelectorAll('[data-kb-id]').forEach((btn) => {
      btn.addEventListener('click', () => {
        selectEntry(btn.dataset.kbId, false);
      });
    });
  }

  function selectEntry(id, center = false) {
    if (!byId.has(id)) return;
    selectedId = id;
    sound.select();
    onNavigate('knowledge', id);
    renderReader();
    if (readerEl) readerEl.scrollTop = 0;
    if (center) {
      centerOnNode(id, Math.max(zoom, 0.95));
    } else {
      drawGraph();
    }
  }

  function renderShell() {
    if (!data) {
      container.innerHTML = `<div style="padding:28px;color:var(--ink-2);">Loading 115 curated KPU notes & papers…</div>`;
      return;
    }

    container.innerHTML = `
      <div class="kb-canvas-pane">
        <div class="kb-toolbar">
          <input type="search" id="kb-search" class="kb-search" value="${esc(query)}" placeholder="Search ${data.items.length} notes & papers…" aria-label="Search knowledge graph">
          <div class="kb-filters" role="group" aria-label="Filter by subject">
            <button type="button" class="kb-filter-btn" data-subj="ALL" aria-pressed="${activeSubject === 'ALL'}">All (${data.items.length})</button>
            ${subjectCounts
              .map(
                (s) => `
              <button type="button" class="kb-filter-btn" data-subj="${esc(s.subject)}" style="--c:${s.color}" aria-pressed="${activeSubject === s.subject}">
                ${esc(s.subject)} (${s.count})
              </button>
            `,
              )
              .join('')}
            <button type="button" id="kb-reset-cam" class="kb-filter-btn">Reset view</button>
          </div>
        </div>
        <canvas id="kb-canvas" aria-label="Interactive KPU Knowledge Constellation Graph"></canvas>
      </div>
      <aside class="kb-reader" id="kb-reader" aria-label="Selected knowledge entry"></aside>
    `;

    canvas = container.querySelector('#kb-canvas');
    readerEl = container.querySelector('#kb-reader');
    searchEl = container.querySelector('#kb-search');

    searchEl?.addEventListener('input', () => {
      query = searchEl.value.trim().toLowerCase();
      drawGraph();
      renderReader();
    });

    container.querySelectorAll('.kb-filter-btn[data-subj]').forEach((btn) => {
      btn.addEventListener('click', () => {
        activeSubject = btn.dataset.subj;
        container.querySelectorAll('.kb-filter-btn[data-subj]').forEach((b) => {
          b.setAttribute('aria-pressed', String(b.dataset.subj === activeSubject));
        });
        sound.tick();
        drawGraph();
        if (query) renderReader();
      });
    });

    container.querySelector('#kb-reset-cam')?.addEventListener('click', () => {
      resetCamera();
      sound.tick();
    });

    canvas.addEventListener('pointerdown', (e) => {
      dragging = true;
      dragMoved = false;
      dragStartX = e.clientX;
      dragStartY = e.clientY;
      camStartX = camX;
      camStartY = camY;
      canvas.setPointerCapture(e.pointerId);
    });

    canvas.addEventListener('pointermove', (e) => {
      const rect = canvas.getBoundingClientRect();
      const sx = e.clientX - rect.left;
      const sy = e.clientY - rect.top;
      if (dragging) {
        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;
        if (Math.hypot(dx, dy) > 4) dragMoved = true;
        camX = camStartX - dx / zoom;
        camY = camStartY - dy / zoom;
        drawGraph();
        return;
      }
      const hit = findNodeAt(sx, sy);
      const nextHov = hit ? hit.id : null;
      if (nextHov !== hoveredId) {
        hoveredId = nextHov;
        canvas.style.cursor = hoveredId ? 'pointer' : 'grab';
        drawGraph();
      }
    });

    canvas.addEventListener('pointerup', (e) => {
      if (!dragging) return;
      dragging = false;
      if (!dragMoved) {
        const rect = canvas.getBoundingClientRect();
        const hit = findNodeAt(e.clientX - rect.left, e.clientY - rect.top);
        if (hit) {
          selectEntry(hit.id, false);
        }
      }
    });

    canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const rect = canvas.getBoundingClientRect();
        const sx = e.clientX - rect.left;
        const sy = e.clientY - rect.top;
        const before = screenToWorld(sx, sy, rect.width, rect.height);
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        zoom = Math.max(0.35, Math.min(3.2, zoom * factor));
        const after = screenToWorld(sx, sy, rect.width, rect.height);
        camX += before.x - after.x;
        camY += before.y - after.y;
        drawGraph();
      },
      { passive: false },
    );

    window.addEventListener('resize', () => {
      if (active) drawGraph();
    });

    renderReader();
    fitGraph();
    drawGraph();
  }

  async function mount(sub = '') {
    mounted = true;
    if (sub) selectedId = sub;
    renderShell();
    try {
      const res = await fetch('./assets/kb.json');
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      data = await res.json();
      buildLayout(data);
      if (!byId.has(selectedId)) {
        selectedId = byId.has(DEFAULT_ENTRY_ID) ? DEFAULT_ENTRY_ID : data.items[0]?.id || '';
      }
      renderShell();
    } catch (err) {
      container.innerHTML = `<div style="padding:28px;">Unable to load knowledge graph: ${esc(err.message)}</div>`;
    }
  }

  function setSub(sub) {
    if (!sub || !byId.has(sub) || sub === selectedId) return;
    selectedId = sub;
    if (mounted && data) {
      renderReader();
      drawGraph();
    }
  }

  function setActive(isNowActive) {
    active = isNowActive;
    if (active && mounted && data) {
      requestAnimationFrame(() => {
        fitGraph();
        drawGraph();
      });
    }
  }

  return { mount, setSub, setActive };
}
