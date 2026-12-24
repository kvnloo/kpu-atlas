import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { makeModel, mapMeshNameToInfo } from '../src/lib/sim-model.js';
import {
  computeEnergyBreakdown,
  encodePosit,
  decodePosit,
  encodeFP16,
  runQuireCancellationDemo,
  APPS_CATALOG,
  simulateApplication,
  BRANES_MEASURED_EVIDENCE,
  TRACE_SCORECARD_DATA,
} from '../src/lib/physics-models.js';
import { loadKnowledge } from '../tools/content.mjs';

const ROOT = new URL('..', import.meta.url);

test('sim-model parses real kpu-sim scene.json and activity.json faithfully', () => {
  const scene = JSON.parse(readFileSync(new URL('assets/scene.json', ROOT), 'utf8'));
  const activity = JSON.parse(readFileSync(new URL('assets/activity.json', ROOT), 'utf8'));
  const model = makeModel(scene, activity);

  assert.equal(model.summary.cycles, 3841);
  assert.equal(model.end, 3840625);
  assert.ok(model.summary.writebackTailPct >= 55, `Expected writeback tail >= 55%, got ${model.summary.writebackTailPct}%`);

  const pe0 = model.statsByKey['node0.array'];
  assert.equal(pe0.workCycles, 633);
  assert.equal(pe0.workPct, 16);

  const sample = model.sample(680000);
  assert.ok(sample.activePackets.length > 0, 'Expected active 3D packets at 680 ns');
  assert.ok(sample.groupStatus.compute.working > 0, 'Expected compute arrays working at 680 ns');

  assert.equal(mapMeshNameToInfo('PE cf[0]')?.partKey, 'node0.array');
  assert.equal(mapMeshNameToInfo('Bank l3[2]/bank[1]')?.partKey, 'node2.l3');
  assert.equal(mapMeshNameToInfo('Logic mc[0]/dma[0]')?.partKey, 'dma0');
});

test('physics-models energy wall shows KPU < Von Neumann and monotonic reuse gain', () => {
  const lowReuse = computeEnergyBreakdown({ precision: 'int8', reuseFactor: 2 });
  const highReuse = computeEnergyBreakdown({ precision: 'int8', reuseFactor: 32 });

  assert.ok(lowReuse.kpu.total < lowReuse.vonNeumann.total);
  assert.ok(highReuse.kpu.total < lowReuse.kpu.total, 'Higher spatial reuse must lower KPU pJ/MAC');
  assert.ok(highReuse.savingsRatio >= 3.0, `Expected >=3.0x savings at 32x reuse, got ${highReuse.savingsRatio}x`);
});

test('physics-models exact Posit<8,2> codec round-trips and preserves integer monotonicity', () => {
  assert.equal(encodePosit(0, 8, 2).bits, 0);
  assert.equal(decodePosit(0, 8, 2).value, 0);
  assert.equal(decodePosit(encodePosit(1.0, 8, 2).bits, 8, 2).value, 1.0);
  assert.equal(decodePosit(encodePosit(-0.5, 8, 2).bits, 8, 2).value, -0.5);

  const piEncoded = encodePosit(3.14159, 8, 2);
  assert.ok(Math.abs(piEncoded.value - 3.14159) < 0.25);

  let prev = 0;
  for (let code = 1; code < 128; code++) {
    const val = decodePosit(code, 8, 2).value;
    assert.ok(Number.isFinite(val) && val > prev, `Monotonicity broken at code ${code}: ${val} <= ${prev}`);
    prev = val;
  }

  const fp16 = encodeFP16(1.5);
  assert.equal(fp16.bitString.length, 16);
  assert.ok(Math.abs(fp16.value - 1.5) < 1e-6);
});

test('Quire super-accumulator avoids catastrophic cancellation where FP16 collapses', () => {
  const demo = runQuireCancellationDemo({ largeMag: 8192, smallDelta: 0.05, steps: 40 });
  assert.ok(demo.fp16ErrorPct > 50, `Expected FP16 cancellation > 50%, got ${demo.fp16ErrorPct}%`);
  assert.ok(demo.quireErrorPct < 1.0, `Expected Posit16+Quire error < 1%, got ${demo.quireErrorPct}%`);
});

test('Custom-ASIC application simulations produce valid physics outputs for all 4 domains', () => {
  for (const appId of Object.keys(APPS_CATALOG)) {
    const spec = APPS_CATALOG[appId];
    const sim = simulateApplication(appId, spec.presets[0]);
    const { kpu, gpu } = sim.platforms;
    assert.ok(Number.isFinite(kpu.totalW) && kpu.totalW > 0);
    assert.ok(Number.isFinite(gpu.totalW) && gpu.totalW > 0);
    assert.ok(kpu.runtimeMin > gpu.runtimeMin, `Expected KPU endurance > GPU for ${appId}`);
    assert.ok(sim.enduranceGainPct > 0);
    assert.ok(sim.rooflinePoints.length >= 3);
    if (appId === 'drone') {
      assert.ok(gpu.penaltyW > 1.0, 'Expected drone GPU heatsink hover-mass penalty > 1W');
    }
  }
  assert.equal(BRANES_MEASURED_EVIDENCE.matchedFp32Pairs, 76);
  assert.equal(TRACE_SCORECARD_DATA.totalCompleted, 527);
});

test('Curated knowledge base loads 115 items with zero broken links or orphans', () => {
  const kb = loadKnowledge(ROOT);
  assert.equal(kb.errors.length, 0, `Knowledge validation errors: ${kb.errors.join('; ')}`);
  assert.equal(kb.items.length, 115);
  assert.ok(kb.edges.length > 100);

  const ids = new Set(kb.items.map((x) => x.id));
  for (const requiredId of [
    'what-is-a-kpu',
    'credit-flow',
    'memory-roles',
    'static-data-path',
    'movement-first',
    'combiner',
    'posits-now',
    'two-phase-robots',
    'deadline-work',
    'run-writeback',
    'checkerboard',
  ]) {
    assert.ok(ids.has(requiredId), `Missing deep-linked note ID: ${requiredId}`);
  }
});

test('Repository source and content contain zero private identifiers or secrets', () => {
  const forbidden = [
    /hermes-agent/i,
    /kvnloo\/home/i,
    /kraj-gpu-credits/i,
    /BEGIN (RSA |EC |OPENSSH )?PRIVATE KEY/,
    /tailscale/i,
    /sk-ant-/i,
    /ghp_[A-Za-z0-9]{20,}/,
  ];

  function walk(dirPath) {
    for (const entry of readdirSync(dirPath)) {
      const full = join(dirPath, entry);
      const st = statSync(full);
      if (st.isDirectory()) {
        walk(full);
      } else if (/\.(md|js|mjs|html|css|json)$/.test(entry)) {
        const text = readFileSync(full, 'utf8');
        for (const pat of forbidden) {
          assert.ok(!pat.test(text), `Forbidden pattern ${pat} found in ${full}`);
        }
      }
    }
  }

  walk(new URL('src', ROOT).pathname);
  walk(new URL('content', ROOT).pathname);
});
