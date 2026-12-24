// Pure query model over real kpu-sim L-CA scene.json + activity.json traces.
// Zero DOM/Three.js dependencies so it can be unit-tested directly in Node.

export const LANE_GROUPS = [
  {
    id: 'compute',
    name: 'Compute arrays',
    short: '4× 64×64 INT8 systolic',
    color: '#d7b986',
    keys: ['node0.array', 'node1.array', 'node2.array', 'node3.array'],
    labels: ['Node 0', 'Node 1', 'Node 2', 'Node 3'],
  },
  {
    id: 'stream',
    name: 'L2 → L1 streams',
    short: 'Vector feed & drain',
    color: '#5be9d6',
    keys: ['node0.st', 'node1.st', 'node2.st', 'node3.st'],
    labels: ['Node 0', 'Node 1', 'Node 2', 'Node 3'],
  },
  {
    id: 'mesh',
    name: 'L3 & mesh hops',
    short: 'Neighbor block movers',
    color: '#6cb8ff',
    keys: ['node0.l3', 'node1.l3', 'node2.l3', 'node3.l3'],
    labels: ['L3 0', 'L3 1', 'L3 2', 'L3 3'],
  },
  {
    id: 'dram',
    name: 'Off-chip DRAM',
    short: 'LPDDR5 DMA engines',
    color: '#4fd69a',
    keys: ['dma0', 'dma1', 'dma2', 'dma3'],
    labels: ['DMA 0', 'DMA 1', 'DMA 2', 'DMA 3'],
  },
];

export const PART_CATALOG = {
  compute_tile: {
    title: 'Compute tile (64×64 array)',
    role: 'Transform & multiply',
    summary:
      'A square 64×64 INT8 systolic array paired with local L2 banks and L1 vector streamers. No instruction cache, no warp scheduler — tiles fire as soon as credits and operands arrive.',
    why: 'In this real 128×192 × 192×128 matmul, each array works for 633 cycles (16% of total runtime) and finishes by 1,351 ns. Keeping tiles resident and shrinking the writeback tail is where the real speedup lives.',
    lessonId: 'credit-flow',
    lessonLabel: 'Learn: Credit-Based Dataflow',
    noteId: 'static-data-path',
    noteLabel: 'Note: Static Data Path',
    color: '#d7b986',
  },
  l3_tile: {
    title: 'L3 tile & block movers',
    role: 'Hold & double-buffer',
    summary:
      'L3 holds operand tiles for reuse and double-buffering across neighbor hops. Four directional block movers (N/E/S/W) pass tiles strictly between adjacent nodes — no central crossbar.',
    why: 'Because each tile only talks to nearest neighbors, wire capacitance stays short and energy per bit drops dramatically compared to global crossbars or coherent L2/L3 tag lookups.',
    lessonId: 'memory-roles',
    lessonLabel: 'Learn: Hold / Feed / Transform',
    noteId: 'memory-roles',
    noteLabel: 'Note: Memory Roles',
    color: '#6cb8ff',
  },
  l2_bank: {
    title: 'L2 SRAM banks',
    role: 'Feed array rows',
    summary:
      'L2 banks match the exact 64-element row width of the compute array so reads stream out with zero format conversion or address-translation penalty.',
    why: 'Matching memory width directly to the compute array width eliminates scatter-gather shuffles and cuts SRAM access energy.',
    lessonId: 'memory-roles',
    lessonLabel: 'Learn: Hold / Feed / Transform',
    noteId: 'memory-roles',
    noteLabel: 'Note: Memory Roles',
    color: '#5be9d6',
  },
  l1_vector: {
    title: 'L1 vector streamers',
    role: 'Transform vector → stream',
    summary:
      'L1 sits directly at the array boundary, pacing skew-aligned input streams into the systolic mesh and draining accumulated outputs via the combiner.',
    why: 'Explicit credit backpressure between L1 and L2 prevents buffer overflow without global stalls or speculation.',
    lessonId: 'credit-flow',
    lessonLabel: 'Learn: Credit-Based Dataflow',
    noteId: 'combiner',
    noteLabel: 'Note: Combiner & Drain',
    color: '#5be9d6',
  },
  dma_engine: {
    title: 'LPDDR5 DMA engine',
    role: 'Off-chip ingress & writeback',
    summary:
      'Streams matrix tiles between external LPDDR5 memory controllers and edge L3 tiles. Notice how DMA writeback dominates the final 60% of this small matmul trace.',
    why: 'Moving a single word from off-chip DRAM costs 100×–1000× more energy than an on-chip MAC. Custom ASIC sizing aims to keep the mission stack on-chip.',
    lessonId: 'von-neumann',
    lessonLabel: 'Learn: The Energy Wall',
    noteId: 'run-writeback',
    noteLabel: 'Note: Why Writeback Dominates',
    color: '#4fd69a',
  },
  noc_port: {
    title: 'Edge NoC ring port',
    role: 'Perimeter injection',
    summary:
      'Eight perimeter ports connect off-chip memory controllers to the 2×2 mesh boundary without adding diagonal wires across the compute fabric.',
    why: 'Regular perimeter injection keeps routing deterministic and simplifies physical floorplanning across 2×2, 4×4, and larger meshes.',
    lessonId: 'credit-flow',
    lessonLabel: 'Learn: Credit-Based Dataflow',
    noteId: 'checkerboard',
    noteLabel: 'Note: Mesh Topology',
    color: '#6cb8ff',
  },
  io: {
    title: 'Host / Sensor I/O',
    role: 'External interface',
    summary:
      'PCIe / sensor ingress bridge feeding camera frames, IMU packets, or host descriptors directly into the static dataflow fabric.',
    why: 'On a battery-constrained drone or robot, direct sensor-to-L3 ingress avoids redundant host-CPU DRAM copies.',
    lessonId: 'custom-asic',
    lessonLabel: 'Learn: Stack-to-Silicon ASICs',
    noteId: 'what-is-a-kpu',
    noteLabel: 'Note: What Is a KPU?',
    color: '#d7b986',
  },
};

export function sceneRectToWorld(rect, dieRect) {
  const dieCx = dieRect[0] + dieRect[2] * 0.5;
  const dieCy = dieRect[1] + dieRect[3] * 0.5;
  const cx = rect[0] + rect[2] * 0.5;
  const cy = rect[1] + rect[3] * 0.5;
  return {
    x: cx - dieCx,
    z: -(cy - dieCy),
  };
}

export function mapMeshNameToInfo(rawName) {
  if (!rawName) return null;
  const name = String(rawName).trim();

  // Compute tile / PE / Fabric
  let m = /^(?:PE |Fabric )?cf\[(\d+)\](?:\/(regs|l2\[\d+\]|l1\[\d+\]))?$/.exec(name);
  if (!m) m = /^Bank cf\[(\d+)\]\/(l2\[\d+\])$/.exec(name);
  if (m) {
    const idx = Number(m[1]);
    const sub = m[2] || '';
    if (sub.startsWith('l2')) {
      return {
        id: `cf[${idx}]/${sub}`,
        partKey: `node${idx}.l2`,
        nodeIndex: idx,
        group: 'stream',
        catalogKey: 'l2_bank',
        displayName: `Node ${idx} · L2 Bank`,
      };
    }
    if (sub.startsWith('l1')) {
      return {
        id: `cf[${idx}]/${sub}`,
        partKey: `node${idx}.st`,
        nodeIndex: idx,
        group: 'stream',
        catalogKey: 'l1_vector',
        displayName: `Node ${idx} · L1 Streamer`,
      };
    }
    return {
      id: `cf[${idx}]`,
      partKey: `node${idx}.array`,
      nodeIndex: idx,
      group: 'compute',
      catalogKey: 'compute_tile',
      displayName: `Node ${idx} · 64×64 Compute Tile`,
    };
  }

  // L3 tile, banks, block movers
  m = /^(?:Bank )?l3\[(\d+)\](?:\/(bank\[\d+\]|bm\[\d+\]))?$/.exec(name);
  if (m) {
    const idx = Number(m[1]);
    const sub = m[2] || '';
    const bmMap = ['bm_N', 'bm_E', 'bm_S', 'bm_W', 'bm_a', 'bm_b', 'bm_x', 'bm_c'];
    let partKey = `node${idx}.l3`;
    let displayName = `Node ${idx} · L3 Tile`;
    if (sub.startsWith('bm[')) {
      const bmIdx = Number(sub.slice(3, -1));
      partKey = `node${idx}.${bmMap[bmIdx] || 'l3'}`;
      displayName = `Node ${idx} · Block Mover ${bmIdx}`;
    } else if (sub.startsWith('bank[')) {
      displayName = `Node ${idx} · L3 Bank ${sub.slice(5, -1)}`;
    }
    return {
      id: sub ? `l3[${idx}]/${sub}` : `l3[${idx}]`,
      partKey,
      nodeIndex: idx,
      group: 'mesh',
      catalogKey: 'l3_tile',
      displayName,
    };
  }

  // DMA / Memory Controller / PHY
  m = /^(?:Logic )?mc\[(\d+)\](?:\/dma\[(\d+)\])?$/.exec(name);
  if (m) {
    const mc = Number(m[1]);
    const dma = m[2] != null ? Number(m[2]) : null;
    const dmaNum = dma != null ? mc * 2 + dma : null;
    return {
      id: dma != null ? `mc[${mc}]/dma[${dma}]` : `mc[${mc}]`,
      partKey: dmaNum != null ? `dma${dmaNum}` : `periphery.mc${mc}`,
      nodeIndex: null,
      group: 'dram',
      catalogKey: 'dma_engine',
      displayName: dmaNum != null ? `LPDDR5 DMA ${dmaNum}` : `Memory Controller ${mc}`,
    };
  }

  m = /^(?:Logic )?phy\[(\d+)\]$/.exec(name);
  if (m) {
    const idx = Number(m[1]);
    return {
      id: `phy[${idx}]`,
      partKey: `periphery.mc${idx}`,
      nodeIndex: null,
      group: 'dram',
      catalogKey: 'dma_engine',
      displayName: `LPDDR5 PHY ${idx}`,
    };
  }

  m = /^(?:Logic )?noc\/port\[(\d+)\]$/.exec(name);
  if (m) {
    const idx = Number(m[1]);
    return {
      id: `noc/port[${idx}]`,
      partKey: `periphery.port${idx}`,
      nodeIndex: null,
      group: 'mesh',
      catalogKey: 'noc_port',
      displayName: `Edge NoC Port ${idx}`,
    };
  }

  if (name === 'io' || name === 'Logic io') {
    return {
      id: 'io',
      partKey: 'periphery.mc1',
      nodeIndex: null,
      group: 'dram',
      catalogKey: 'io',
      displayName: 'Host & Sensor I/O',
    };
  }

  return null;
}

export function findSegmentAt(segments, tPs) {
  if (!segments || !segments.length) return null;
  let lo = 0;
  let hi = segments.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const seg = segments[mid];
    if (tPs < seg[0]) {
      hi = mid - 1;
    } else if (tPs >= seg[1]) {
      lo = mid + 1;
    } else {
      return seg;
    }
  }
  return null;
}

export function makeModel(scene, activity) {
  const end = Math.max(scene.end || 0, activity.end || 0, 1);
  const cycles = scene.cycles || Math.round(end / 1000);
  const causes = activity.causes || ['no credit', 'no data', 'arbitration', 'bank busy', 'held'];
  const dieRect = scene.parts?.die?.rect || [0, 0, 10.66, 5.86];

  // Precompute world anchor points for every scene part
  const partCoords = {};
  for (const [key, val] of Object.entries(scene.parts || {})) {
    if (val?.rect) {
      partCoords[key] = sceneRectToWorld(val.rect, dieRect);
    }
  }

  // Precompute per-part statistics from real activity segments
  const statsByKey = {};
  for (const [key, segs] of Object.entries(activity.parts || {})) {
    let workCycles = 0;
    let waitCycles = 0;
    const waitByCause = new Array(causes.length).fill(0);
    for (const seg of segs) {
      const state = seg[2];
      const causeIdx = seg[3];
      const cyc = seg[4] || 0;
      if (state === 1) {
        workCycles += cyc;
      } else if (state === 2) {
        waitCycles += cyc;
        if (causeIdx >= 0 && causeIdx < waitByCause.length) {
          waitByCause[causeIdx] += cyc;
        }
      }
    }
    let topCauseIdx = -1;
    let topCauseCycles = 0;
    for (let i = 0; i < waitByCause.length; i++) {
      if (waitByCause[i] > topCauseCycles) {
        topCauseCycles = waitByCause[i];
        topCauseIdx = i;
      }
    }
    statsByKey[key] = {
      key,
      workCycles,
      waitCycles,
      idleCycles: Math.max(0, cycles - workCycles - waitCycles),
      workPct: Math.round((workCycles / cycles) * 100),
      waitPct: Math.round((waitCycles / cycles) * 100),
      topCause: topCauseIdx >= 0 ? causes[topCauseIdx] : null,
      segments: segs,
    };
  }

  // Compute exact stage boundaries from real trace events
  const streamEvents = (scene.events || []).filter((e) => e.kind === 'STREAM');
  const drainEvents = (scene.events || []).filter((e) => e.kind === 'DRAIN');
  const firstStream = streamEvents.length ? Math.min(...streamEvents.map((e) => e.start)) : 442000;
  const lastStream = streamEvents.length ? Math.max(...streamEvents.map((e) => e.end)) : 1351000;
  const lastDrain = drainEvents.length ? Math.max(...drainEvents.map((e) => e.end)) : 1663000;

  const stages = [
    {
      id: 'load',
      label: 'Load tiles',
      start: 0,
      end: firstStream,
      headline: 'DRAM streams initial A & B tiles into L3',
      detail: 'Credits flow upstream; DMA engines pull 64×64 tiles into edge L3 banks before compute starts.',
    },
    {
      id: 'compute',
      label: 'Compute',
      start: firstStream,
      end: lastStream,
      headline: 'Four 64×64 arrays multiply while mesh hops overlap',
      detail: 'L3 feeds L2, L1 skews vectors into systolic arrays, and neighbor block movers forward tiles east/south.',
    },
    {
      id: 'drain',
      label: 'Drain',
      start: lastStream,
      end: lastDrain,
      headline: 'Arrays finish at 1,351 ns — accumulators drain to L2',
      detail: 'Every multiply-accumulate is already done; the combiner flushes C tiles out of the compute fabric.',
    },
    {
      id: 'writeback',
      label: 'Writeback',
      start: lastDrain,
      end,
      headline: 'Final 60% is mesh drain and DRAM writeback',
      detail: 'C tiles hop north across L3 and stream back through LPDDR5 DMA — why tile sizing beats raw peak TOPS.',
    },
  ];

  // Enrich events with world coordinates for 3D packet flow
  const packets = (scene.events || [])
    .map((ev) => {
      const pFrom = partCoords[ev.from];
      const pTo = partCoords[ev.to];
      if (!pFrom || !pTo) return null;
      return {
        ...ev,
        fromPos: pFrom,
        toPos: pTo,
        isSameTile: ev.from === ev.to,
      };
    })
    .filter(Boolean);

  function stageAt(tPs) {
    const clamped = Math.max(0, Math.min(end, tPs));
    for (let i = 0; i < stages.length; i++) {
      if (clamped < stages[i].end || i === stages.length - 1) {
        return { index: i, ...stages[i] };
      }
    }
    return { index: 0, ...stages[0] };
  }

  function partStateAt(partKey, tPs) {
    const segs = activity.parts?.[partKey];
    const seg = findSegmentAt(segs, tPs);
    if (!seg) return { state: 0, label: 'idle', cause: null };
    if (seg[2] === 1) return { state: 1, label: 'working', cause: null };
    if (seg[2] === 2) {
      const cause = causes[seg[3]] || 'waiting';
      return { state: 2, label: `waiting (${cause})`, cause };
    }
    return { state: 0, label: 'idle', cause: null };
  }

  function sample(tPs) {
    const t = Math.max(0, Math.min(end, tPs));
    const stage = stageAt(t);

    const groupStatus = {};
    for (const grp of LANE_GROUPS) {
      let working = 0;
      let waiting = 0;
      const nodes = grp.keys.map((k) => {
        const st = partStateAt(k, t);
        if (st.state === 1) working++;
        else if (st.state === 2) waiting++;
        return { key: k, ...st };
      });
      groupStatus[grp.id] = { working, waiting, total: grp.keys.length, nodes };
    }

    const activePackets = [];
    for (let i = 0; i < packets.length; i++) {
      const ev = packets[i];
      if (t >= ev.start && t <= ev.end) {
        const span = Math.max(1, ev.end - ev.start);
        activePackets.push({
          ...ev,
          u: (t - ev.start) / span,
        });
      }
    }

    return {
      tPs: t,
      tNs: Math.round(t / 1000),
      frac: t / end,
      stage,
      groupStatus,
      activePackets,
    };
  }

  // Summary metrics for verification & UI callouts
  const arrayBusyCycles = LANE_GROUPS[0].keys.map((k) => statsByKey[k]?.workCycles || 0);
  const avgArrayBusyCycles = Math.round(
    arrayBusyCycles.reduce((a, b) => a + b, 0) / Math.max(1, arrayBusyCycles.length),
  );
  const writebackPct = Math.round(((end - lastStream) / end) * 100);

  return {
    end,
    cycles,
    causes,
    stages,
    groups: LANE_GROUPS,
    partCoords,
    statsByKey,
    packets,
    summary: {
      shape: '128×192 × 192×128',
      precision: 'INT8 (64×64 arrays)',
      totalNs: Math.round(end / 1000),
      cycles,
      avgArrayBusyCycles,
      avgArrayBusyPct: Math.round((avgArrayBusyCycles / cycles) * 100),
      arraysDoneNs: Math.round(lastStream / 1000),
      writebackTailPct: writebackPct,
    },
    stageAt,
    partStateAt,
    sample,
  };
}
