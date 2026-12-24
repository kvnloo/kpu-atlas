// Real-Chrome Playwright E2E + high-res multi-viewport screenshot audit for KPU Atlas v2.
import http from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { chromium } from 'playwright-core';

const ROOT = new URL('..', import.meta.url).pathname;
const DIST = join(ROOT, 'dist');
const SHOTS = join(ROOT, 'screenshots');
mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
};

function startServer() {
  return new Promise((resolve) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const full = join(DIST, rel);
      if (!existsSync(full) || statSync(full).isDirectory()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[extname(full)] || 'application/octet-stream' });
      createReadStream(full).pipe(res);
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolve({ server, url: `http://127.0.0.1:${port}/` });
    });
  });
}

function assert(cond, msg) {
  if (!cond) throw new Error(`E2E ASSERTION FAILED: ${msg}`);
}

async function run() {
  const { server, url } = await startServer();
  const browser = await chromium.launch({
    executablePath: existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined,
    headless: true,
    args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist', '--mute-audio'],
  });

  const errors = [];
  const attachErrorListeners = (page, label) => {
    page.on('console', (msg) => {
      if (msg.type() === 'error') errors.push(`[${label} console.error] ${msg.text()}`);
    });
    page.on('pageerror', (err) => errors.push(`[${label} pageerror] ${err.message}`));
    page.on('response', (res) => {
      if (res.status() >= 400 && !res.url().includes('favicon.ico')) {
        errors.push(`[${label} HTTP ${res.status()}] ${res.url()}`);
      }
    });
  };

  try {
    // ── 1. MOBILE (390×844 @ 2x) ──
    const mobCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      hasTouch: true,
      isMobile: true,
    });
    const mob = await mobCtx.newPage();
    attachErrorListeners(mob, 'mobile');
    await mob.goto(url, { waitUntil: 'networkidle' });
    await mob.waitForFunction(() => window.__kpuAtlas?.getState()?.kbCount === 115, { timeout: 10000 });
    await mob.waitForTimeout(700);

    const mobBoot = await mob.evaluate(() => {
      const st = window.__kpuAtlas.getState();
      const navButtons = [...document.querySelectorAll('.navbar button')].filter((b) => b.offsetParent !== null).length;
      const dockRect = document.querySelector('#thumb-dock').getBoundingClientRect();
      const sheetRect = document.querySelector('#sheet').getBoundingClientRect();
      const overflow = document.documentElement.scrollWidth > window.innerWidth + 1;
      const hintVisible = !document.querySelector('#first-time-hint').hidden;
      const minDockTap = Math.min(
        ...[...document.querySelectorAll('#thumb-dock .dock-btn')].map((b) => Math.min(b.getBoundingClientRect().width, b.getBoundingClientRect().height)),
      );
      return {
        st,
        navButtons,
        dockBottom: Math.round(dockRect.bottom),
        sheetTop: Math.round(sheetRect.top),
        overflow,
        hintVisible,
        minDockTap: Math.round(minDockTap),
      };
    });
    console.log('Mobile boot:', JSON.stringify(mobBoot));
    assert(mobBoot.st.backend === 'webgl2', `Expected webgl2, got ${mobBoot.st.backend}`);
    assert(mobBoot.st.kbCount === 115, `Expected 115 KB items, got ${mobBoot.st.kbCount}`);
    assert(!mobBoot.overflow, 'Mobile horizontal overflow detected');
    assert(mobBoot.navButtons <= 3, `Too many navbar buttons on mobile: ${mobBoot.navButtons}`);
    assert(mobBoot.minDockTap >= 44, `Dock button smaller than 44px: ${mobBoot.minDockTap}px`);
    assert(mobBoot.dockBottom <= mobBoot.sheetTop + 2, `Bottom dock overlaps sheet (${mobBoot.dockBottom} > ${mobBoot.sheetTop})`);
    await mob.screenshot({ path: join(SHOTS, 'mobile-landing.png') });

    // Open Focus-Blur Pop-up Filter from bottom dock
    await mob.click('#btn-filter');
    await mob.waitForTimeout(350);
    const filterCheck = await mob.evaluate(() => ({
      focusClass: document.body.classList.contains('has-model-focus'),
      popVisible: !document.querySelector('#popover').hidden,
      rows: document.querySelectorAll('.pop-spec-row').length,
      dockVisible: !!document.querySelector('.pop-dock')?.getBoundingClientRect().height,
    }));
    console.log('Mobile filter:', JSON.stringify(filterCheck));
    assert(filterCheck.focusClass && filterCheck.popVisible && filterCheck.rows === 6 && filterCheck.dockVisible, 'Focus-blur filter popup failed');
    await mob.screenshot({ path: join(SHOTS, 'mobile-filter.png') });

    // Filter to Drone & select Drone ASIC
    await mob.click('[data-picker-tag="aerial"]');
    await mob.waitForTimeout(200);
    const aerialCount = await mob.locator('.pop-spec-row').count();
    assert(aerialCount === 1, `Expected 1 drone specimen after filter, got ${aerialCount}`);
    await mob.click('.pop-spec-row[data-val="drone-asic"]');
    await mob.waitForTimeout(550);

    // Unfold Stage 04 via depth reel & expand sheet to half
    await mob.click('[data-reel-stage="4"]');
    await mob.waitForTimeout(750);
    await mob.evaluate(() => window.__kpuAtlas.snapSheet('half'));
    await mob.waitForTimeout(450);
    await mob.screenshot({ path: join(SHOTS, 'mobile-unfold.png') });

    // Level-3 Component Deep-Dive + Interactive Heatmap + 3D Bars & Sinks
    await mob.click('[data-pick-part="pe-weights"]');
    await mob.waitForTimeout(600);
    const hasHeatmap = await mob.locator('#comp-heatmap').isVisible();
    assert(hasHeatmap, 'Level-3 component heatmap not visible');
    // Tap inside the heatmap to probe a cell
    const hmBox = await mob.locator('#comp-heatmap').boundingBox();
    await mob.mouse.click(hmBox.x + hmBox.width * 0.35, hmBox.y + hmBox.height * 0.42);
    await mob.waitForTimeout(150);
    const probeText = await mob.locator('#comp-probe-readout').textContent();
    assert(probeText.includes('Posit8'), `Expected Posit8 cell readout, got: ${probeText}`);

    // Toggle 3D Bars & Sinks + collapse sheet to peek so 3D bars shine clearly!
    await mob.click('[data-toggle-terrain]');
    await mob.evaluate(() => window.__kpuAtlas.snapSheet('peek'));
    await mob.waitForFunction(() => window.__kpuAtlas.getState().terrainActive, { timeout: 8000 });
    await mob.waitForTimeout(450);
    const terrainActive = await mob.evaluate(() => window.__kpuAtlas.getState().terrainActive);
    assert(terrainActive, '3D Bars & Sinks did not activate');
    await mob.screenshot({ path: join(SHOTS, 'mobile-component-3d.png') });

    // Verify Trace, Missions, and Learn tabs on mobile
    await mob.evaluate(() => window.__kpuAtlas.snapSheet('half'));
    await mob.click('.sheet-tab[data-tab="trace"]');
    await mob.waitForTimeout(250);
    assert((await mob.locator('.trace-clock').textContent()).includes('ns'), 'Trace clock missing');
    await mob.click('.sheet-tab[data-tab="missions"]');
    await mob.waitForTimeout(250);
    assert((await mob.locator('.posit-readout').textContent()).includes('Posit<8,2>'), 'Posit lab missing');
    await mob.click('.sheet-tab[data-tab="learn"]');
    await mob.waitForTimeout(250);
    await mob.fill('#kb-search-input', 'writeback');
    await mob.waitForTimeout(200);
    const searchHits = await mob.locator('[data-open-note]').count();
    assert(searchHits >= 1, 'Knowledge search returned zero results for writeback');

    // Open Settings & Phone Accessibility modal + test Large / High contrast / Right thumb / Comfort 52px
    await mob.click('#btn-settings');
    await mob.waitForTimeout(300);
    await mob.click('[data-pref-key="textScale"][data-pref-val="large"]');
    await mob.click('[data-pref-key="handedness"][data-pref-val="right"]');
    await mob.click('[data-pref-key="touchSize"][data-pref-val="comfort"]');
    await mob.waitForTimeout(250);
    const a11yCheck = await mob.evaluate(() => ({
      textScale: document.documentElement.dataset.textScale,
      handedness: document.documentElement.dataset.handedness,
      touchSize: document.documentElement.dataset.touchSize,
    }));
    console.log('Mobile a11y:', JSON.stringify(a11yCheck));
    assert(
      a11yCheck.textScale === 'large' && a11yCheck.handedness === 'right' && a11yCheck.touchSize === 'comfort',
      'Phone accessibility prefs failed to apply',
    );
    await mob.screenshot({ path: join(SHOTS, 'mobile-a11y.png') });

    // ── 2. TABLET (768×1024) ──
    const tabCtx = await browser.newContext({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 2, hasTouch: true });
    const tab = await tabCtx.newPage();
    await mobCtx.close();
    attachErrorListeners(tab, 'tablet');
    await tab.goto(url, { waitUntil: 'networkidle' });
    await tab.waitForTimeout(600);
    await tab.evaluate(() => {
      window.__kpuAtlas.openStage(4);
      window.__kpuAtlas.snapSheet('half');
    });
    await tab.waitForTimeout(700);
    const tabOverflow = await tab.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    assert(!tabOverflow, 'Tablet horizontal overflow detected');
    await tab.screenshot({ path: join(SHOTS, 'tablet-unfold.png') });

    // ── 3. DESKTOP (1440×900) ──
    const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
    const desk = await deskCtx.newPage();
    await tabCtx.close();
    attachErrorListeners(desk, 'desktop');
    await desk.goto(url, { waitUntil: 'networkidle' });
    await desk.waitForTimeout(700);
    const deskCheck = await desk.evaluate(() => ({
      backend: window.__kpuAtlas.getState().backend,
      overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
      sheetWidth: Math.round(document.querySelector('#sheet').getBoundingClientRect().width),
      stageWidth: Math.round(document.querySelector('.stage').getBoundingClientRect().width),
    }));
    console.log('Desktop boot:', JSON.stringify(deskCheck));
    assert(deskCheck.backend === 'webgl2' && !deskCheck.overflow && deskCheck.sheetWidth >= 380 && deskCheck.stageWidth >= 900, 'Desktop layout invalid');
    await desk.screenshot({ path: join(SHOTS, 'desktop-landing.png') });

    // Unfold stage 4, select Weights W0, and trigger 3D Bars & Sinks
    await desk.click('[data-reel-stage="4"]');
    await desk.waitForTimeout(750);
    await desk.click('[data-pick-part="pe-weights"]');
    await desk.waitForTimeout(600);
    await desk.click('[data-toggle-terrain]');
    await desk.waitForFunction(() => window.__kpuAtlas.getState().terrainActive, { timeout: 8000 });
    await desk.waitForTimeout(450);
    const deskTerrain = await desk.evaluate(() => window.__kpuAtlas.getState().terrainActive);
    assert(deskTerrain, 'Desktop 3D Bars & Sinks did not activate');
    await desk.screenshot({ path: join(SHOTS, 'desktop-component-3d.png') });
    await deskCtx.close();

    assert(errors.length === 0, `Runtime errors detected:\n${errors.join('\n')}`);
    console.log('ALL E2E AUDIT ASSERTIONS PASSED (Mobile 390x844, Tablet 768x1024, Desktop 1440x900)!');
  } finally {
    await browser.close();
    server.close();
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
