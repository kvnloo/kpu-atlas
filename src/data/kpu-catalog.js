// Catalog of 3D interactive KPU silicon specimens & custom edge ASIC missions.
// Pure ES module (Node-testable).

export const SPECIMEN_FAMILIES = Object.freeze([
  { id: "reference", name: "Reference Silicon & Comparisons", color: "#d7b986" },
  { id: "edge", name: "Battery-Constrained Edge ASICs", color: "#5be9d6" },
  { id: "robotics", name: "Real-Time Robotics & Autonomy", color: "#6cb8ff" },
  { id: "space", name: "Power-Starved Orbital Compute", color: "#f6ad55" },
]);

export const POWER_TIERS = Object.freeze([
  { id: "all", label: "All power", maxW: null },
  { id: "2w", label: "≤ 2.5 W", maxW: 2.5 },
  { id: "10w", label: "≤ 12 W", maxW: 12.0 },
  { id: "45w", label: "≤ 50 W", maxW: 50.0 },
]);

export const DOMAIN_TAGS = Object.freeze([
  { id: "all", label: "All" },
  { id: "reference", label: "kpu-sim" },
  { id: "aerial", label: "Drone" },
  { id: "wearable", label: "AR Glasses" },
  { id: "robotics", label: "Rover" },
  { id: "space", label: "CubeSat" },
  { id: "compare", label: "KPU vs GPU" },
]);

export const SPECIMEN_SORTS = Object.freeze([
  { id: "family", label: "Family" },
  { id: "power", label: "Watts ↑" },
  { id: "endurance", label: "Gain ↓" },
  { id: "stages", label: "Stages" },
]);

export const SPECIMEN_CATALOG = Object.freeze([
  {
    id: "kpu-t256",
    name: "KPU-T256 Reference Die",
    shortName: "KPU-T256",
    family: "reference",
    familyLabel: "Reference Silicon",
    familyColor: "#d7b986",
    tag: "reference",
    powerW: 12.0,
    enduranceGain: 4.8,
    latencyLabel: "3,841 cyc · 3,841 ns",
    badge: "Real kpu-sim trace · 4× 64×64 INT8 systolic · 12 W",
    summary:
      "Direct 3D X-ray of the real L-CA kpu-sim 128×192 × 192×128 matmul trace. Data streams from LPDDR5 DMA through L3 neighbor mesh into 4 credit-driven 64×64 systolic tiles with zero instruction fetch.",
    inputLabel: "LPDDR5 A+B Tiles",
    outputLabel: "C Matrix Writeback",
    provenance: "[REAL kpu-sim L-CA TRACE]",
    appId: null,
    crownTiers: ["all", "10w"],
    metrics: [
      { label: "Array active", value: "633 cyc", sub: "16% of 3,841 cyc" },
      { label: "Writeback tail", value: "70%", sub: "LPDDR5 drain window" },
      { label: "Control tax", value: "0.04 pJ", sub: "vs 1.45 pJ GPU warp" },
    ],
    stages: [
      {
        index: 1,
        name: "LPDDR5 DMA Ingress",
        short: "DMA",
        color: "#4fd69a",
        role: "Off-chip burst fetch",
        metric: "38 pJ/byte · 4 DMA engines",
        noteId: "movement-first",
        summary:
          "Four LPDDR5 DMA engines burst-fetch matrix tiles A & B into L3 scratchpad banks without CPU cache-line tags or write-allocate thrash.",
        why: "Off-chip DRAM movement dominates modern AI energy by ~600× over an INT8 MAC. Static prefetching hides latency and maximizes tile reuse.",
      },
      {
        index: 2,
        name: "L3 Tile & Mesh Mover",
        short: "L3 Mesh",
        color: "#6cb8ff",
        role: "2D neighbor block movers",
        metric: "4 L3 banks · credit-flow",
        noteId: "credit-flow",
        summary:
          "Explicit block movers shuttle tiles across the 2×2 L3 mesh using hardware backpressure credits rather than coherence directories.",
        why: "Credit-based flow control guarantees zero dropped tiles and deterministic cycle arrival without dynamic cache snooping.",
      },
      {
        index: 3,
        name: "L2 → L1 Vector Streamers",
        short: "Streamers",
        color: "#5be9d6",
        role: "Width-matched operand feed",
        metric: "0.14 pJ SRAM · tagless",
        noteId: "memory-roles",
        summary:
          "Double-buffered L2 scratchpads feed skewed operand wavefronts into L1 edge registers synchronized to the systolic array clock.",
        why: "Separating L2 staging from L1 streaming decouples block-mover jitter from the systolic compute front.",
      },
      {
        index: 4,
        name: "4× 64×64 Systolic Arrays",
        short: "Systolic PE",
        color: "#d7b986",
        role: "Weight-stationary INT8 MACs",
        metric: "16,384 PEs · 633 active cyc",
        noteId: "what-is-a-kpu",
        summary:
          "Four square 64×64 INT8 systolic arrays execute fused multiply-accumulate waves as operands arrive — zero instruction cache, zero warp scheduler.",
        why: "In the real 3,841-cycle kpu-sim run, all four arrays complete compute by 1,351 ns; shrinking the writeback tail is the primary speedup lever.",
      },
      {
        index: 5,
        name: "Posit<8,2> & Quire Combiner",
        short: "Quire",
        color: "#f6ad55",
        role: "Exact fused accumulation",
        metric: "Zero catastrophic cancellation",
        noteId: "posits-now",
        summary:
          "Partial sums drain into fixed-width Quire super-accumulators, eliminating intermediate rounding error before final Posit<8,2> or INT8 requantization.",
        why: "Tapered precision keeps high resolution around [-2, +2] where neural weights cluster while preventing FP16 sum collapse.",
      },
      {
        index: 6,
        name: "Static Writeback Drain",
        short: "Writeback",
        color: "#ff8ca1",
        role: "C-tile serialization",
        metric: "70% trace tail · bottleneck",
        noteId: "run-writeback",
        summary:
          "Finished C tiles drain back through L2/L3 banks to LPDDR5 DMA engines, exposing the 70% writeback tail measured in kpu-sim.",
        why: "Seeing the 70% writeback tail in 3D makes clear why operator fusion (keeping C on-chip for the next layer) beats raw peak TOPS.",
      },
    ],
  },
  {
    id: "drone-asic",
    name: "Edge Drone Autonomy ASIC",
    shortName: "Drone ASIC",
    family: "edge",
    familyLabel: "Battery-Constrained Edge",
    familyColor: "#5be9d6",
    tag: "aerial",
    powerW: 2.4,
    enduranceGain: 2.9,
    latencyLabel: "6.4 ms · 120 Hz VIO+MPC",
    badge: "2.4 W · Stereo VIO + Depth + MPC · +68% flight time",
    summary:
      "Custom KPU ASIC compiled specifically for an autonomous quadrotor stack. Eliminates the GPU heatsink hover-mass penalty (~180 g = ~4.6 W extra rotor thrust) by fusing stereo VIO, depth, and MPC in static on-chip SRAM.",
    inputLabel: "Stereo 120Hz IMU",
    outputLabel: "4-Rotor ESC PWM",
    provenance: "[ANALYTICAL + HOROWITZ 7nm MODEL]",
    appId: "drone",
    crownTiers: ["all", "2w"],
    metrics: [
      { label: "Total compute", value: "2.4 W", sub: "vs 14.8 W edge GPU" },
      { label: "Heatsink saved", value: "180 g", sub: "4.6 W hover penalty cut" },
      { label: "Loop deadline", value: "6.4 ms", sub: "Zero cache jitter" },
    ],
    stages: [
      {
        index: 1,
        name: "MIPI Stereo + IMU Ingest",
        short: "Sensor DMA",
        color: "#4fd69a",
        role: "Zero-copy frame line-buffer",
        metric: "120 FPS · zero DRAM hop",
        noteId: "static-data-path",
        summary:
          "Global-shutter stereo camera lines stream straight into L2 line-buffers alongside 1 kHz IMU gyro packets without touching off-chip DRAM.",
        why: "Eliminating frame-buffer round-trips to LPDDR5 saves ~1.8 W immediately on a 250g-1kg quadrotor.",
      },
      {
        index: 2,
        name: "Optical Flow & VIO Pyramid",
        short: "VIO Stage",
        color: "#6cb8ff",
        role: "Fixed-graph feature pyramid",
        metric: "48×48 tile SRAM resident",
        noteId: "movement-first",
        summary:
          "Dedicated corner extraction and sparse Lucas-Kanade descriptors run on a hard-wired spatial dataflow graph with guaranteed cycle timing.",
        why: "Compiling the exact VIO graph into silicon removes warp divergence and OS scheduling tails during aggressive maneuvers.",
      },
      {
        index: 3,
        name: "Depth Cost-Volume Streamer",
        short: "Depth Stream",
        color: "#5be9d6",
        role: "Disparity sweep registers",
        metric: "64 disparity planes on-chip",
        noteId: "memory-roles",
        summary:
          "Ring-buffered L1 shift registers sweep left/right rectified patches across 64 disparities in a single pass.",
        why: "Each pixel is fetched once from SRAM and reused 64× across disparity correlations, crushing memory bandwidth.",
      },
      {
        index: 4,
        name: "Occupancy & Tracker Array",
        short: "64×64 Core",
        color: "#d7b986",
        role: "Fused INT8/Posit8 perception",
        metric: "1.1 W active · 94% on-chip",
        noteId: "what-is-a-kpu",
        summary:
          "A single 64×64 weight-stationary KPU array fuses obstacle detection and dynamic object velocity directly over the depth features.",
        why: "Right-sizing silicon to the drone stack's exact 8M-parameter model eliminates dark silicon leakage and active cooling fans.",
      },
      {
        index: 5,
        name: "Posit Quire Kalman & MPC",
        short: "Quire MPC",
        color: "#f6ad55",
        role: "Exact state estimation",
        metric: "Zero drift cancellation",
        noteId: "posits-now",
        summary:
          "12-state Extended Kalman Filter and receding-horizon Model Predictive Control accumulate tiny gyro deltas in a Quire without FP16 underflow.",
        why: "Prevents attitude estimation drift during fast flips while burning 10× less energy than a double-precision CPU fallback.",
      },
      {
        index: 6,
        name: "Deterministic ESC Output",
        short: "Actuator",
        color: "#ff8ca1",
        role: "Hard-deadline motor mix",
        metric: "< 80 µs jitter bound",
        noteId: "deadline-work",
        summary:
          "Compiled control torques exit directly to DShot ESC timers on an exact cycle boundary every 8.33 ms.",
        why: "Static scheduling means obstacle avoidance never misses a control frame because of a background cache miss.",
      },
    ],
  },
  {
    id: "glasses-asic",
    name: "AR Glasses Neural Co-Processor",
    shortName: "AR Glasses",
    family: "edge",
    familyLabel: "Battery-Constrained Edge",
    familyColor: "#5be9d6",
    tag: "wearable",
    powerW: 0.45,
    enduranceGain: 4.2,
    latencyLabel: "4.1 ms · 450 mW temple cap",
    badge: "450 mW · 39°C skin ceiling · 6-DoF SLAM + Gaze + Speech",
    summary:
      "Ultra-low-power custom ASIC engineered for smart glasses temples where every milliwatt heats skin. Keeps SLAM, hand tracking, and always-on speech 100% resident in tagless SRAM.",
    inputLabel: "Gaze + Mic + Event Cam",
    outputLabel: "6-DoF Pose + HUD",
    provenance: "[ANALYTICAL + HOROWITZ 7nm MODEL]",
    appId: "glasses",
    crownTiers: ["2w"],
    metrics: [
      { label: "Thermal cap", value: "450 mW", sub: "≤ 39°C skin limit" },
      { label: "DRAM wakes", value: "0 / sec", sub: "100% SRAM resident" },
      { label: "All-day battery", value: "8.4 hr", sub: "vs 2.0 hr mobile SoC" },
    ],
    stages: [
      {
        index: 1,
        name: "Event-Camera & Gaze Wake",
        short: "Event Wake",
        color: "#4fd69a",
        role: "Sparse spike gating",
        metric: "18 mW idle floor",
        noteId: "movement-first",
        summary:
          "Only changed pixels and saccade triggers clock the downstream dataflow gates, keeping static scenes near zero dynamic power.",
        why: "Wearable silicon spends 80% of waking hours watching slowly changing scenes; event gating saves the battery.",
      },
      {
        index: 2,
        name: "Micro-L2 SRAM Weight Vault",
        short: "SRAM Vault",
        color: "#6cb8ff",
        role: "Zero-DRAM model storage",
        metric: "6 MB ultra-low-leak SRAM",
        noteId: "memory-roles",
        summary:
          "All Posit<8,2> weights for 6-DoF SLAM, hand landmarks, and keyword spotting live permanently in banked on-chip SRAM.",
        why: "Avoiding LPDDR5 package I/O eliminates both 38 pJ/byte transport cost and board area in narrow temple arms.",
      },
      {
        index: 3,
        name: "32×32 Systolic Eye/Hand Core",
        short: "32×32 Core",
        color: "#d7b986",
        role: "Fused vision + speech MACs",
        metric: "190 mW active compute",
        noteId: "what-is-a-kpu",
        summary:
          "Compact 32×32 systolic tile time-multiplexes gaze vector, hand pinch, and Whisper-tiny encoder blocks on a deterministic schedule.",
        why: "No GPU command processor or L1/L2 coherence fabric means 85% of temple silicon area is pure arithmetic and weights.",
      },
      {
        index: 4,
        name: "Posit<8,2> Attention & Audio",
        short: "Posit Core",
        color: "#f6ad55",
        role: "High-dynamic-range softmax",
        metric: "4-bit/8-bit tapered precision",
        noteId: "posits-now",
        summary:
          "Quire accumulation stabilizes speech attention and photometric SLAM residuals at 8-bit width without FP16 power overhead.",
        why: "Cutting operand width from 16-bit to Posit<8,2> halves SRAM footprint and energy per bit simultaneously.",
      },
      {
        index: 5,
        name: "Micro-OLED Warp Compositor",
        short: "HUD Out",
        color: "#ff8ca1",
        role: "Late-latch reprojection",
        metric: "4.1 ms motion-to-photon",
        noteId: "deadline-work",
        summary:
          "Applies final 6-DoF pose warp straight to the waveguide display buffer with zero OS frame drops.",
        why: "Sub-5ms deterministic reprojection prevents AR nausea while staying inside a 450 mW total envelope.",
      },
    ],
  },
  {
    id: "rover-asic",
    name: "Autonomous Ground Rover ASIC",
    shortName: "Rover ASIC",
    family: "robotics",
    familyLabel: "Real-Time Robotics",
    familyColor: "#6cb8ff",
    tag: "robotics",
    powerW: 8.5,
    enduranceGain: 2.6,
    latencyLabel: "11.2 ms · 20 ms hard cap",
    badge: "8.5 W · LiDAR BEV + Local Planner · Zero tail jitter",
    summary:
      "Fanless sealed-enclosure KPU ASIC for delivery and inspection rovers. Runs multi-sensor LiDAR Bird-Eye-View fusion and trajectory planning with provable 20 ms worst-case latency.",
    inputLabel: "LiDAR + 4× RGB",
    outputLabel: "Drive & Brake Path",
    provenance: "[ANALYTICAL + BRANES EVIDENCE]",
    appId: "rover",
    crownTiers: ["10w"],
    metrics: [
      { label: "Sealed TDP", value: "8.5 W", sub: "Passive IP67 chassis" },
      { label: "Worst-case p99", value: "11.2 ms", sub: "Zero GC / cache spikes" },
      { label: "Shift runtime", value: "14.2 hr", sub: "vs 5.4 hr GPU rig" },
    ],
    stages: [
      {
        index: 1,
        name: "LiDAR Point-Cloud Voxelizer",
        short: "Voxel DMA",
        color: "#4fd69a",
        role: "Streaming pillar scatter",
        metric: "300K pts/frame · static DMA",
        noteId: "two-phase-robots",
        summary:
          "Streams spinning LiDAR returns directly into L3 BEV pillar buckets without random host-memory scatter stalls.",
        why: "Two-phase robotic pipelines fail when perception stalls starve the local safety planner.",
      },
      {
        index: 2,
        name: "Multi-Cam BEV Mesh Router",
        short: "BEV Mesh",
        color: "#6cb8ff",
        role: "Cross-tile spatial projection",
        metric: "4× cameras fused in L3",
        noteId: "credit-flow",
        summary:
          "Block movers align four surround RGB feature maps with LiDAR pillars over deterministic mesh credit links.",
        why: "Static routing maps spatial coordinates directly to silicon neighbors, cutting interconnect hops.",
      },
      {
        index: 3,
        name: "Temporal History Streamer",
        short: "Temporal L2",
        color: "#5be9d6",
        role: "Ring-buffered BEV memory",
        metric: "8 frames resident on-chip",
        noteId: "memory-roles",
        summary:
          "Keeps the past 8 Bird-Eye-View grids resident in L2 scratchpad to estimate pedestrian and cyclist velocity vectors.",
        why: "Avoids streaming 8× historical BEV tensors back and forth across off-chip LPDDR5 every cycle.",
      },
      {
        index: 4,
        name: "Dual 64×64 BEV Systolic Core",
        short: "BEV Core",
        color: "#d7b986",
        role: "Fused backbone + occupancy",
        metric: "8,192 INT8 PEs · 84% util",
        noteId: "what-is-a-kpu",
        summary:
          "Runs fused convolutions and deformable cross-attention directly on resident BEV grids with stationary weights.",
        why: "Sustained 84% utilization under passive IP67 cooling without thermal throttling on hot asphalt.",
      },
      {
        index: 5,
        name: "Quire Costmap & Safety Gate",
        short: "Safety Quire",
        color: "#f6ad55",
        role: "Exact collision rollout",
        metric: "128 trajectory rollouts",
        noteId: "deadline-work",
        summary:
          "Evaluates 128 candidate steering trajectories with exact Quire cost accumulation and hard braking invariants.",
        why: "Hardware-enforced deadline isolation guarantees emergency braking triggers even under dense crowd clutter.",
      },
      {
        index: 6,
        name: "CAN-FD Drive Controller",
        short: "CAN-FD Out",
        color: "#ff8ca1",
        role: "Steering & wheel torque",
        metric: "50 Hz locked cadence",
        noteId: "two-phase-robots",
        summary:
          "Dispatches verified Ackermann steering and torque setpoints directly to motor inverters over CAN-FD.",
        why: "Closes the perception-to-actuation loop in 11.2 ms with zero Linux scheduler jitter.",
      },
    ],
  },
  {
    id: "cubesat-asic",
    name: "Orbital CubeSat Vision ASIC",
    shortName: "CubeSat ASIC",
    family: "space",
    familyLabel: "Orbital Compute",
    familyColor: "#f6ad55",
    tag: "space",
    powerW: 1.8,
    enduranceGain: 3.4,
    latencyLabel: "18 ms · 1.8 W solar cap",
    badge: "1.8 W · 3U Solar Cap · On-orbit cloud triage & SAR",
    summary:
      "Custom KPU ASIC sized for a 3U CubeSat 1.8 W average orbital payload budget. Filters 70% cloud-occluded imagery on-orbit before precious X-band downlink windows.",
    inputLabel: "Pushbroom Multispectral",
    outputLabel: "Prioritized X-Band Tiles",
    provenance: "[ANALYTICAL + POSIT-2022 MODEL]",
    appId: "cubesat",
    crownTiers: ["2w"],
    metrics: [
      { label: "Solar envelope", value: "1.8 W", sub: "3U orbital average" },
      { label: "Downlink saved", value: "3.4×", sub: "Cloud tiles dropped on-chip" },
      { label: "Dynamic range", value: "Posit<8,2>", sub: "Sun-glint + shadow safe" },
    ],
    stages: [
      {
        index: 1,
        name: "Pushbroom Line Ingest",
        short: "Line DMA",
        color: "#4fd69a",
        role: "12-band radiometric stream",
        metric: "7.5 km/s nadir sweep",
        noteId: "static-data-path",
        summary:
          "Captures 12 spectral bands row-by-row straight into TMR-protected L2 line buffers with zero frame drop.",
        why: "Pushbroom orbital geometry naturally matches 1D-to-2D systolic streaming with minimal buffering.",
      },
      {
        index: 2,
        name: "Radiometric Posit Encoder",
        short: "Posit Map",
        color: "#f6ad55",
        role: "Wide-dynamic-range norm",
        metric: "Glint + nightside safe",
        noteId: "posits-now",
        summary:
          "Maps raw 14-bit sensor counts into tapered Posit<8,2> values that preserve both bright cloud tops and dark ocean ships.",
        why: "Eliminates saturation clipping common in linear INT8 quantization of orbital Earth imagery.",
      },
      {
        index: 3,
        name: "Cloud-Mask Systolic Tile",
        short: "32×32 Array",
        color: "#d7b986",
        role: "Real-time cloud & wildfire AI",
        metric: "0.72 W sustained",
        noteId: "what-is-a-kpu",
        summary:
          "Runs a fused U-Net encoder/decoder to classify cloud cover, ships, and thermal hotspots as the swath passes beneath the satellite.",
        why: "Dropping cloudy frames on-orbit multiplies effective science throughput without upgrading radio power.",
      },
      {
        index: 4,
        name: "Quire Checksum & Scrub",
        short: "Quire TMR",
        color: "#5be9d6",
        role: "SEU-resilient accumulation",
        metric: "Deterministic bit-exact",
        noteId: "combiner",
        summary:
          "Exact Quire accumulation allows deterministic bit-level voting across redundant lanes to catch cosmic-ray bit flips.",
        why: "Floating-point non-associativity makes space lockstep checks noisy; Quire sums are bit-exact.",
      },
      {
        index: 5,
        name: "CCSDS Downlink Packer",
        short: "X-Band Out",
        color: "#ff8ca1",
        role: "Priority tile queue",
        metric: "3.4× effective bandwidth",
        noteId: "movement-first",
        summary:
          "Writes only high-value cloud-free anomaly tiles to flash for the next 8-minute ground station pass.",
        why: "Compute on-orbit is 100× cheaper in joules per bit than transmitting cloudy pixels to Earth.",
      },
    ],
  },
  {
    id: "kpu-compare",
    name: "KPU vs GPU Energy Wall",
    shortName: "KPU vs GPU",
    family: "reference",
    familyLabel: "Architecture Comparison",
    familyColor: "#d7b986",
    tag: "compare",
    powerW: 45.0,
    enduranceGain: 4.1,
    latencyLabel: "4.1× lower pJ/MAC @ 32× reuse",
    badge: "Side-by-side · Static dataflow vs Von Neumann warp tax",
    summary:
      "Every stage compares where joules actually go on a Von Neumann GPU (instruction fetch, warp scheduling, tag-checked caches, DRAM misses) against a statically scheduled KPU dataflow fabric.",
    inputLabel: "Same 128×192 Matmul",
    outputLabel: "4.1× Lower Energy/Op",
    provenance: "[PUBLISHED HOROWITZ ISSCC 2014 → 7nm]",
    appId: null,
    crownTiers: ["45w"],
    metrics: [
      { label: "Von Neumann", value: "4.59 pJ/op", sub: "32% control + 55% DRAM" },
      { label: "KPU Dataflow", value: "1.11 pJ/op", sub: "3.6% control + 76% DRAM" },
      { label: "Net savings", value: "4.1×", sub: "At 32× spatial reuse" },
    ],
    stages: [
      {
        index: 1,
        name: "Instruction & Warp Tax",
        short: "Control Tax",
        color: "#ff8ca1",
        role: "1.45 pJ GPU vs 0.04 pJ KPU",
        metric: "36× lower control energy",
        noteId: "static-data-path",
        summary:
          "GPUs pay ~1.45 pJ/MAC amortizing I-cache, scoreboards, and warp schedulers. KPUs compile the data path statically into credit counters (~0.04 pJ/MAC).",
        why: "When the neural graph is known ahead of time, spending silicon to rediscover parallelism every cycle wastes battery.",
      },
      {
        index: 2,
        name: "DRAM Miss vs Explicit DMA",
        short: "DRAM Wall",
        color: "#4fd69a",
        role: "38 pJ/B LPDDR5 discipline",
        metric: "3.0× less off-chip traffic",
        noteId: "movement-first",
        summary:
          "Cache-line write-allocate and eviction thrash cut GPU effective reuse in half. KPU explicit block movers schedule exact tile lifecycles.",
        why: "Memory movement is the real enemy — compute is nearly free at 0.06 pJ per INT8 MAC.",
      },
      {
        index: 3,
        name: "Tagless Scratchpad vs L1/L2",
        short: "SRAM Access",
        color: "#5be9d6",
        role: "0.14 pJ vs 0.55 pJ SRAM",
        metric: "3.9× cheaper local memory",
        noteId: "memory-roles",
        summary:
          "Tag-array lookups and banked crossbar arbitration multiply GPU SRAM access cost. KPU L2/L1 scratchpads stream directly in width-matched lines.",
        why: "Replacing associative caches with compiler-scheduled scratchpads shrinks both area and energy.",
      },
      {
        index: 4,
        name: "Systolic Reuse vs Register File",
        short: "Spatial Reuse",
        color: "#d7b986",
        role: "Neighbor-to-neighbor hops",
        metric: "64× operand reuse in flight",
        noteId: "what-is-a-kpu",
        summary:
          "Operands enter the systolic edge once and pass directly PE-to-PE across 64 multipliers without touching a giant multi-ported register file.",
        why: "A single 256 KB GPU register file burns more power than the FP/INT arithmetic units it feeds.",
      },
      {
        index: 5,
        name: "Posit<8,2> vs FP16 Precision",
        short: "Precision",
        color: "#f6ad55",
        role: "Half the bytes, exact sums",
        metric: "1 B/elem + Quire accuracy",
        noteId: "posits-now",
        summary:
          "Posit<8,2> delivers higher accuracy near zero than FP16 at half the memory footprint, while Quire stops accumulation drift.",
        why: "Halving operand width cuts DRAM and SRAM energy in half automatically.",
      },
      {
        index: 6,
        name: "Tail Latency & Thermal Mass",
        short: "System Gain",
        color: "#6cb8ff",
        role: "System-level battery win",
        metric: "No fan · no throttling",
        noteId: "deadline-work",
        summary:
          "Lower chip watts cascade into lighter heatsinks, smaller batteries, and passive cooling — compounding endurance on drones and glasses.",
        why: "On a flying robot, saving 180 g of aluminum heatsink saves more flight power than the chip itself draws.",
      },
    ],
  },
]);

export function specimenById(id) {
  return SPECIMEN_CATALOG.find((s) => s.id === id) || SPECIMEN_CATALOG[0];
}

export function organizeSpecimens(
  catalog = SPECIMEN_CATALOG,
  { sort = "family", tag = "all", powerTier = "all" } = {},
) {
  const tier = POWER_TIERS.find((t) => t.id === powerTier) || POWER_TIERS[0];
  const list = catalog.filter((s) => (tag === "all" ? true : s.tag === tag));
  const sorted = [...list];
  if (sort === "power") {
    sorted.sort((a, b) => a.powerW - b.powerW);
  } else if (sort === "endurance") {
    sorted.sort((a, b) => b.enduranceGain - a.enduranceGain);
  } else if (sort === "stages") {
    sorted.sort((a, b) => b.stages.length - a.stages.length || a.powerW - b.powerW);
  }
  return sorted.map((s) => ({
    ...s,
    exceedsTier: tier.maxW != null && s.powerW > tier.maxW,
    isCrown: s.crownTiers.includes(tier.id),
  }));
}
