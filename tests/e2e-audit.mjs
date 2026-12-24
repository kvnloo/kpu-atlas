// Real-Chrome Playwright E2E visual & interaction audit across desktop, tablet, and mobile.
import http from 'node:http';
import { readFileSync, existsSync, mkdirSync } from 'node:fs';
import { extname, join, resolve } from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';

const ROOT = resolve(new URL('..', import.meta.url).pathname);
const DIST = join(ROOT, 'dist');
const SHOTS = join(ROOT, 'e2e-shots');
mkdirSync(SHOTS, { recursive: true });

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
};

function startServer() {
  return new Promise((resolveServer) => {
    const server = http.createServer((req, res) => {
      const cleanPath = (req.url || '/').split('?')[0];
      const rel = cleanPath === '/' ? 'index.html' : cleanPath.replace(/^\/+/, '');
      const filePath = join(DIST, rel);
      if (!filePath.startsWith(DIST) || !existsSync(filePath)) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      res.writeHead(200, { 'Content-Type': MIME[extname(filePath)] || 'application/octet-stream' });
      res.end(readFileSync(filePath));
    });
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      resolveServer({ server, baseUrl: `http://127.0.0.1:${port}` });
    });
  });
}

async function checkNoOverflow(page, label) {
  const { scrollW, innerW } = await page.evaluate(() => ({
    scrollW: document.documentElement.scrollWidth,
    innerW: window.innerWidth,
  }));
  assert.ok(scrollW <= innerW + 1, `${label}: horizontal overflow detected (${scrollW}px > ${innerW}px)`);
}

async function main() {
  const { server, baseUrl } = await startServer();
  const executablePath = existsSync('/usr/bin/google-chrome') ? '/usr/bin/google-chrome' : undefined;
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: [
      '--no-sandbox',
      '--disable-setuid-sandbox',
      '--use-gl=angle',
      '--use-angle=swiftshader',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
    ],
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];

  try {
    // ------------------------------------------------------------------
    // 1. DESKTOP (1440x900) FULL INTERACTION AUDIT
    // ------------------------------------------------------------------
    const deskCtx = await browser.newContext({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
    const page = await deskCtx.newPage();
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('response', (res) => {
      if (res.status() >= 400 && res.url().startsWith(baseUrl)) {
        failedRequests.push(`${res.status()} ${res.url()}`);
      }
    });

    // Mode 1: 3D Chip
    await page.goto(`${baseUrl}/#chip`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => Boolean(window.__kpu) && document.querySelector('.chip-load')?.hidden === true, {
      timeout: 25000,
    });
    await page.waitForTimeout(700);
    await checkNoOverflow(page, 'desktop #chip');

    // Click Lift layers
    const explodeBtn = page.locator('#btn-lift');
    await explodeBtn.click();
    await page.waitForTimeout(450);
    assert.equal(await explodeBtn.getAttribute('aria-pressed'), 'true');
    await explodeBtn.click();
    await page.waitForTimeout(350);

    // Open first timeline lane & assert zero overlap between .glane-head and .glane-canvas-box
    const firstHead = page.locator('.glane-head').first();
    await firstHead.click();
    await page.waitForTimeout(250);
    const laneOverlap = await page.evaluate(() => {
      const head = document.querySelector('.glane.is-open .glane-head')?.getBoundingClientRect();
      const box = document.querySelector('.glane.is-open .glane-canvas-box')?.getBoundingClientRect();
      if (!head || !box) return { ok: false, reason: 'missing lane elements' };
      return { ok: head.bottom <= box.top + 1.5, headBottom: head.bottom, boxTop: box.top };
    });
    assert.ok(laneOverlap.ok, `Timeline lane header overlaps bar canvas: ${JSON.stringify(laneOverlap)}`);

    // Inspect a 3D chip part & verify educational inspector renders
    const chipState = await page.evaluate(() => {
      window.__kpu.setTimeNs(680);
      window.__kpu.selectPart('PE cf[0]');
      return window.__kpu.getState();
    });
    console.log('Chip 3D state:', JSON.stringify(chipState));
    assert.equal(chipState.webglAvailable, true, 'Expected live WebGL 3D renderer on desktop Chrome');
    await page.waitForTimeout(350);
    const partVisible = await page.locator('.part-card').isVisible();
    assert.ok(partVisible, 'Part inspector card should be visible after selecting PE cf[0]');

    await page.screenshot({ path: join(SHOTS, 'chip-desk.png') });

    // Mode 2: Learn
    await page.goto(`${baseUrl}/#learn/von-neumann`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lesson-grid');
    await page.waitForTimeout(300);
    await checkNoOverflow(page, 'desktop #learn/von-neumann');

    // Test Credit-Flow lesson stepper
    await page.locator('button[data-lesson="credit-flow"]').click();
    await page.waitForSelector('#pipe-step');
    await page.locator('#pipe-step').click();
    await page.waitForTimeout(150);

    // Test Posits & Quire lab and screenshot it (rich visual showcase)
    await page.locator('button[data-lesson="posits-quire"]').click();
    await page.waitForSelector('.bit-strip');
    await page.waitForTimeout(250);
    await checkNoOverflow(page, 'desktop #learn/posits-quire');
    await page.screenshot({ path: join(SHOTS, 'learn-desk.png') });

    // Mode 3: Applications (Drone flagship)
    await page.goto(`${baseUrl}/#apps/drone`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.compare-cards');
    await page.waitForTimeout(250);
    await checkNoOverflow(page, 'desktop #apps/drone');
    const cardCount = await page.locator('.arch-card').count();
    assert.equal(cardCount, 3, 'Expected 3 architecture comparison cards');
    await page.locator('#view-apps .preset-chip').nth(1).click();
    await page.waitForTimeout(200);
    await page.screenshot({ path: join(SHOTS, 'apps-drone-desk.png') });

    // Mode 4: Real Traces Comparator
    await page.goto(`${baseUrl}/#traces/0`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.trace-canvas');
    await page.waitForTimeout(600);
    await checkNoOverflow(page, 'desktop #traces/0');
    assert.equal(await page.locator('.trace-canvas').count(), 2);
    await page.locator('#view-traces button[data-pair="1"]').click();
    await page.waitForTimeout(400);
    await page.screenshot({ path: join(SHOTS, 'traces-desk.png') });

    // Mode 5: Knowledge Atlas
    await page.goto(`${baseUrl}/#knowledge/what-is-a-kpu`, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('#kb-canvas');
    await page.waitForSelector('.kb-body');
    await page.waitForTimeout(400);
    await checkNoOverflow(page, 'desktop #knowledge');
    await page.fill('#kb-search', 'posit');
    await page.waitForTimeout(250);
    const matchCount = await page.locator('.kb-list-item').count();
    assert.ok(matchCount > 0, 'Expected knowledge search for "posit" to return matches');
    await page.fill('#kb-search', '');
    await page.waitForTimeout(200);
    // Click first wikilink inside reader body
    const firstWiki = page.locator('.kb-body .wikilink').first();
    const targetId = await firstWiki.getAttribute('data-kb-id');
    await firstWiki.click();
    await page.waitForTimeout(300);
    assert.ok(page.url().includes(targetId), `Expected URL hash to navigate to ${targetId}, got ${page.url()}`);
    await page.screenshot({ path: join(SHOTS, 'knowledge-desk.png') });

    await deskCtx.close();

    // ------------------------------------------------------------------
    // 2. TABLET (768x1024) OVERFLOW CHECK ACROSS ALL 5 MODES
    // ------------------------------------------------------------------
    const tabCtx = await browser.newContext({ viewport: { width: 768, height: 1024 }, deviceScaleFactor: 1 });
    const tabPage = await tabCtx.newPage();
    tabPage.on('pageerror', (err) => pageErrors.push(`tablet: ${err.message}`));
    for (const hash of ['#chip', '#learn/von-neumann', '#apps/drone', '#traces/0', '#knowledge/what-is-a-kpu']) {
      await tabPage.goto(`${baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' });
      await tabPage.waitForTimeout(550);
      await checkNoOverflow(tabPage, `tablet ${hash}`);
    }
    await tabCtx.close();

    // ------------------------------------------------------------------
    // 3. MOBILE (390x844) AUDIT & SCREENSHOTS
    // ------------------------------------------------------------------
    const mobCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
    const mobPage = await mobCtx.newPage();
    mobPage.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(`mobile: ${msg.text()}`);
    });
    mobPage.on('pageerror', (err) => pageErrors.push(`mobile: ${err.message}`));

    await mobPage.goto(`${baseUrl}/#chip`, { waitUntil: 'domcontentloaded' });
    await mobPage.waitForFunction(() => Boolean(window.__kpu) && document.querySelector('.chip-load')?.hidden === true, {
      timeout: 25000,
    });
    await mobPage.waitForTimeout(600);
    await checkNoOverflow(mobPage, 'mobile #chip');
    await mobPage.screenshot({ path: join(SHOTS, 'chip-mobile.png') });

    await mobPage.goto(`${baseUrl}/#apps/drone`, { waitUntil: 'domcontentloaded' });
    await mobPage.waitForSelector('.compare-cards');
    await mobPage.waitForTimeout(300);
    await checkNoOverflow(mobPage, 'mobile #apps/drone');
    await mobPage.screenshot({ path: join(SHOTS, 'apps-drone-mobile.png') });

    for (const hash of ['#learn/von-neumann', '#traces/0', '#knowledge/what-is-a-kpu']) {
      await mobPage.goto(`${baseUrl}/${hash}`, { waitUntil: 'domcontentloaded' });
      await mobPage.waitForTimeout(450);
      await checkNoOverflow(mobPage, `mobile ${hash}`);
    }
    await mobCtx.close();

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join('\n')}`);
    assert.equal(pageErrors.length, 0, `Page errors: ${pageErrors.join('\n')}`);
    assert.equal(failedRequests.length, 0, `Failed local requests: ${failedRequests.join('\n')}`);

    console.log('E2E audit passed cleanly across 1440×900, 768×1024, and 390×844.');
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
