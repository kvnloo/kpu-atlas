// Deliberately work in display RGB throughout this unlit scene. Surface light,
// travelling pulses and the three bloom scales are composed in the last pass.
export const plateVertex = /* glsl */ `
  varying vec2 vUV;
  varying vec3 normalView;
  varying vec3 local;
  void main() {
    vUV = uv;
    local = position;
    normalView = normalMatrix * normal;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
export const plateFragment = /* glsl */ `
  uniform vec3 tint;
  uniform float intensity, highlight, energy, time, side;
  uniform vec2 cells;
  uniform sampler2D grid;
  varying vec2 vUV;
  varying vec3 normalView;
  varying vec3 local;
  void main() {
    vec2 uv = vUV;
    vec2 edge = min(uv, 1. - uv) / max(fwidth(uv), vec2(.00001));
    float dist = min(edge.x, edge.y);
    float outline = 1. - smoothstep(.0, 1.25, dist);
    if (side > .5) {
      vec2 longEdge = abs(local.z) > .499 ? vec2(1., 0.) : vec2(0., 1.);
      // Chassis edge: polished bevel catches top light; Fresnel brightens grazing sides.
      float sideFres = pow(1. - clamp(abs(normalize(normalView).z), 0., 1.), 2.);
      float shine = (.40 + .40 * abs(normalView.y)) + .08 * sin(uv.y * 46.) + .14 * sideFres;
      gl_FragColor = vec4(tint * (shine + energy * .47 + highlight * .5) + vec3(.1*outline),
        min(.99, (.70 + .25*outline)*intensity + .15*highlight));
      return;
    }
    vec2 pixel = uv * cells;
    vec2 index = floor(pixel);
    vec2 f = fract(pixel) - .5;
    vec4 datum = texture2D(grid, (index + .5) / cells);
    float strength = datum.r;
    float channel = datum.g;
    float rand = datum.b;
    float activeCell = datum.a;
    vec2 fw = min(fwidth(pixel), vec2(.9));
    float d = length(f * vec2(.93, 1.));
    float aa = max(fw.x, fw.y);
    float speck = 1. - smoothstep(.22 - aa*.34, .24 + aa*.43, d);
    float hot = smoothstep(.55, .97, strength);
    float glow = (.54 - d) * .52;
    float flicker = .90 + .1 * sin(time * 2.7 + rand * 82.);
    float light = (.15 + .83 * pow(strength, 1.6)) * flicker;
    float row = smoothstep(.48, .49, abs(f.y));
    float column = smoothstep(.47, .5, abs(f.x));
    float edgeLight = .16 * exp(-dist*.15);
    // Obsidian-glass chassis: top-lit body gradient, recessed cell wells (a
    // shadow lip on each cell's lower edge reads as micro-grid optical depth).
    float lip = smoothstep(.36, .48, -f.y) * (1. - row) * .5;
    vec3 c = tint * (.075 + .12*strength + .06*channel + .03*(column+row) + edgeLight) * mix(.58, .9, uv.y);
    c *= 1. - lip * .55;
    c += tint * (speck + max(0., glow)) * light * 1.1;
    // Beveled rim: a second, softer band inside the hairline, brighter on the
    // lit (upper) edge, plus a Fresnel lift where the sheet turns from the eye.
    float bevel = (smoothstep(9., 2.2, dist) - outline) * (.55 + .45 * uv.y);
    float fres = pow(1. - clamp(abs(normalize(normalView).z), 0., 1.), 2.5);
    c += mix(tint, vec3(.86, .93, 1.), .3) * max(0., bevel) * (.46 + .3 * fres);
    c += tint * fres * .1;
    // One slow diagonal glass reflection across the face.
    float streak = exp(-pow((uv.x * .8 + uv.y - .95) * 6., 2.));
    c += vec3(.62, .74, .86) * streak * .035;
    c += vec3(.5) * speck * hot * hot;
    c += (tint + .18) * outline * .91;
    c += (energy*.27 + highlight*.34) * (tint * (.44+speck) + vec3(.5*outline));
    c += activeCell * (.32+speck) * vec3(1., .86, .54);
    float alpha = (.7 + .14*strength + .16*outline) * intensity + .26 * highlight;
    gl_FragColor = vec4(c, min(.99, alpha));
  }
`

export const wireVertex = /* glsl */ `
  attribute vec4 color;
  attribute float moment;
  uniform float phase, playing, density, quiet;
  varying vec4 vColor;
  void main() {
    float current = playing * exp(-pow(abs(moment - phase)*23., 2.));
    vColor = vec4(color.rgb + .18 * current, color.a * density * (1. + current * 1.75) * quiet);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
export const wireFragment = /* glsl */ `
  varying vec4 vColor;
  void main() { gl_FragColor = vColor; }
`

export const dotVertex = /* glsl */ `
  attribute vec4 color;
  attribute vec3 control1, control2, end;
  attribute vec3 finish;
  attribute vec4 motion;
  attribute vec2 rangeT;
  uniform float time, phase, playing, pScale, quiet;
  varying vec4 vColor;
  varying float isHalo;
  void main() {
    vec3 p = position;
    float power = color.a * quiet;
    vec3 shade = color.rgb;
    float size = motion.x;
    if (motion.y > 0.) {
      float t = fract(motion.z + time * motion.y);
      float u = 1. - t;
      p = u*u*u*position + 3.*u*u*t*control1 + 3.*t*t*u*control2 + t*t*t*end;
      float m = mix(rangeT.x, rangeT.y, t);
      float flash = playing * exp(-pow(abs(m-phase)*20., 2.));
      power *= (.64 + .34*sin(t*3.14159) + .8*flash);
      size *= 1. + .45*flash;
      shade = mix(shade, finish, t);
    } else {
      power *= .92+.08*sin(time * 1.9 + motion.z * 6.28);
    }
    isHalo = motion.w;
    vColor = vec4(shade, power);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
    gl_PointSize = max(1., size * pScale);
  }
`
export const dotFragment = /* glsl */ `
  varying vec4 vColor;
  varying float isHalo;
  void main() {
    float r = length(gl_PointCoord-.5)*2.;
    if (r > 1.) discard;
    vec3 c = vColor.rgb;
    float a;
    if (isHalo > .5) {
      a = max(0., exp(-5.*r*r)-.007);
    } else {
      a = 1.-smoothstep(.22, 1., r);
      c += vec3(.48)*(1.-smoothstep(.0, .5, r));
    }
    gl_FragColor = vec4(c, a*vColor.a);
  }
`
// Bars & Sinks: the deepest X-ray layer. Each instance is one tensor cell.
// In the plate's own frame the lift runs along the plate normal (+x), rows
// along y and columns along z. As uBlend rises the plate hinges back onto a
// horizontal zero-plane (Rz 90deg, then a small yaw so rows run across the
// screen): bars rise up, sinks hang below. Opaque + depth-tested.
export const terrainFrame = /* glsl */ `
  uniform vec3 uCenter;
  uniform float uYaw, uBlend;
  vec3 terrainRot(vec3 q) {
    float a = 1.5707963 * uBlend, ca = cos(a), sa = sin(a);
    q = vec3(q.x * ca - q.y * sa, q.x * sa + q.y * ca, q.z);
    float b = uYaw * uBlend, cb = cos(b), sb = sin(b);
    return vec3(q.x * cb + q.z * sb, q.y, -q.x * sb + q.z * cb);
  }
`
export const terrainVertex = /* glsl */ `
  ${terrainFrame}
  attribute vec2 aCell;
  attribute float aValue, aHot, aIndex;
  uniform vec2 uSpan, uCellSize;
  uniform float uHeight, uHoverIndex, uPeakIndex;
  varying vec3 vNormal;
  varying float vValue, vHot, vTip, vHover, vAlong, vPeak;
  void main() {
    // Height contrast (matches gl.js shapeLift): peaks tower, the field calms.
    float lift = sign(aValue) * pow(abs(aValue), 1.5) * uHeight * uBlend;
    float along = position.x + .5;
    vec3 q = vec3(
      along * (abs(lift) < .0004 ? sign(aValue + 1e-5) * .0004 : lift),
      aCell.x * uSpan.x + position.y * uCellSize.x * mix(.35, 1., uBlend),
      aCell.y * uSpan.y + position.z * uCellSize.y * mix(.35, 1., uBlend));
    vec3 p = uCenter + terrainRot(q);
    vec3 n = normal;
    n.x *= aValue < 0. ? -1. : 1.;
    vNormal = normalize(normalMatrix * terrainRot(n));
    vValue = aValue;
    vHot = aHot;
    vTip = step(.5, abs(normal.x)) * step(0., position.x);
    vAlong = along;
    vHover = 1. - step(.5, abs(aIndex - uHoverIndex));
    vPeak = 1. - step(.5, abs(aIndex - uPeakIndex));
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.);
  }
`
export const terrainFragment = /* glsl */ `
  uniform float uBlend, uIntensity;
  varying vec3 vNormal;
  varying float vValue, vHot, vTip, vHover, vAlong, vPeak;
  void main() {
    float m = abs(vValue);
    vec3 mint = vec3(.30, .86, .70), cyan = vec3(.26, .70, .92);
    vec3 violet = vec3(.52, .38, .92), amber = vec3(.94, .62, .26);
    // Sinks warm from violet toward a rose-amber floor as they deepen.
    vec3 sinkTip = mix(violet, vec3(.86, .46, .52), .55);
    vec3 base = vValue >= 0. ? mix(mint, cyan, smoothstep(.2, .9, m)) : mix(violet, sinkTip, vAlong * smoothstep(.15, .8, m));
    base = mix(base, amber, vHot * .85);
    vec3 L = normalize(vec3(-.35, .75, .55));
    float lambert = max(dot(normalize(vNormal), L), 0.);
    float shade = .20 + .48 * lambert + .16 * vTip;
    // Sinks fade only slightly with depth so the below-zero half stays legible.
    float depthFade = vValue < 0. ? mix(1., .8, vAlong) : mix(.7, 1., vAlong);
    vec3 c = base * shade * depthFade * (.42 + .58 * m);
    // Emissive crown: tall bars / deep sinks glow at the tip (m^2), so the
    // peaks pop out of the field without lifting the whole carpet.
    float crown = smoothstep(.55, 1., vAlong) * m * m;
    c += base * crown * (.55 + .45 * vHot) * uBlend;
    c += vHover * vec3(.20, .18, .14);
    // Focal point: the named peak burns hot amber-white toward its crown so the
    // eye lands where the callout's leader points (bloom carries the halo).
    vec3 hot = mix(vec3(.98, .70, .34), vec3(1., .93, .80), vAlong);
    c = mix(c, hot * (.55 + .4 * vAlong), vPeak * uBlend);
    gl_FragColor = vec4(min(c, vec3(.9)) * uIntensity, 1.);
  }
`
// The luminous hairline zero-plane under the terrain: a cell grid plus a
// brighter rim, additive, in the same hinged frame as the bars.
export const zeroPlaneVertex = /* glsl */ `
  ${terrainFrame}
  uniform vec2 uSpan;
  varying vec2 vUV;
  void main() {
    vUV = uv;
    vec3 q = vec3(0., position.x * uSpan.x, -position.y * uSpan.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(uCenter + terrainRot(q), 1.);
  }
`
export const zeroPlaneFragment = /* glsl */ `
  uniform vec2 uCells;
  uniform float uBlend, uIntensity;
  varying vec2 vUV;
  // The quad is 1.4x the footprint (gl.js PlaneGeometry), so a soft horizon glow can spill
  // past the hairline rim. f = footprint uv (0..1 inside the tensor).
  void main() {
    vec2 f = (vUV - .5) * 1.4 + .5;
    vec2 inside2 = step(vec2(0.), f) * step(f, vec2(1.));
    float inside = inside2.x * inside2.y;
    vec2 g = f * uCells;
    vec2 fg = fract(g);
    vec2 px = min(fg, 1. - fg) / max(fwidth(g), vec2(1e-5));
    float line = (1. - smoothstep(0., 1.1, min(px.x, px.y))) * inside;
    // Signed distance (in footprint uv) to the rim: <0 inside, >0 outside.
    vec2 q = abs(f - .5) - .5;
    float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
    float rimPx = abs(sd) / max(fwidth(sd), 1e-5);
    float rim = 1. - smoothstep(0., 1.4, rimPx);
    // Horizon sheet: cyan->violet across the diagonal, brightest mid-field.
    vec2 d = f - .5;
    vec3 cyan = vec3(.28, .80, .98), violet = vec3(.56, .40, .98);
    vec3 tint = mix(cyan, violet, smoothstep(-.55, .55, d.y - d.x));
    float sheet = inside * (.07 + .09 * (1. - smoothstep(0., .75, length(d))));
    float glow = exp(-max(sd, 0.) * 26.) * (1. - inside) * .32 + exp(sd * 22.) * inside * .16;
    vec3 c = tint * (sheet + .13 * line + glow) + vec3(.62, .92, 1.) * rim * .9;
    gl_FragColor = vec4(c * uIntensity * smoothstep(.35, .95, uBlend), 1.);
  }
`
// Scale-lens planets: unit spheres in a pixel-space ortho camera. Surfaces are
// fully procedural (value-noise fBm), so the lens makes zero texture requests.
export const planetVertex = /* glsl */ `
  uniform float spin, tilt;
  varying vec3 vN, vP;
  void main() {
    float c = cos(spin), s = sin(spin);
    vec3 p = position;
    vP = vec3(c * p.x + s * p.z, p.y, -s * p.x + c * p.z);
    float ct = cos(tilt), st = sin(tilt);
    vP = vec3(vP.x, ct * vP.y - st * vP.z, st * vP.y + ct * vP.z);
    vN = normalize(normalMatrix * normal);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
export const planetFragment = /* glsl */ `
  uniform vec3 colA, colB;
  uniform float kind, seed, alpha, hover;
  varying vec3 vN, vP;
  float h3(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
  float vnoise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(mix(h3(i), h3(i + vec3(1,0,0)), f.x), mix(h3(i + vec3(0,1,0)), h3(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h3(i + vec3(0,0,1)), h3(i + vec3(1,0,1)), f.x), mix(h3(i + vec3(0,1,1)), h3(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  float fbm(vec3 p) {
    float a = .5, s = 0.;
    for (int i = 0; i < 4; i++) { s += a * vnoise(p); p *= 2.03; a *= .5; }
    return s;
  }
  void main() {
    vec3 n = normalize(vN);
    vec3 P = vP + seed * 7.3;
    vec3 L = normalize(vec3(-.55, .5, .67));
    float lam = max(dot(n, L), 0.);
    float rim = pow(1. - max(n.z, 0.), 2.6);
    float lat = vP.y;
    vec3 albedo;
    float atmo = .0;
    if (kind < .5) {
      // Rocky / moon: mottled regolith + soft crater pits.
      float f = fbm(P * 3.2);
      float pits = smoothstep(.62, .7, vnoise(P * 9.)) * .35;
      albedo = mix(colB * .35 + .08, mix(colA, vec3(.62), .55), f) * (1. - pits);
    } else if (kind < 1.5) {
      // Terrestrial: ocean + continents + thin cloud deck.
      float land = smoothstep(.5, .54, fbm(P * 2.4));
      vec3 ocean = mix(vec3(.05, .16, .34), colB * .5, .25);
      vec3 ground = mix(vec3(.24, .42, .22), colA * .6, .35) * (.8 + .4 * fbm(P * 8.));
      albedo = mix(ocean, ground, land);
      float cloud = smoothstep(.55, .75, fbm(P * 3.1 + vec3(3.)));
      albedo = mix(albedo, vec3(.82, .86, .9), cloud * .55);
      atmo = .5;
    } else if (kind < 2.5) {
      // Ice giant: soft cool banding.
      float band = sin(lat * 7. + fbm(P * 2.) * 2.2);
      albedo = mix(colB, colA, .5 + .3 * band) * (.85 + .2 * fbm(P * 5.));
      atmo = .7;
    } else if (kind < 3.5) {
      // Gas giant: turbulent belts and zones + one storm oval.
      float t = fbm(vec3(P.x * 1.4, lat * 9., P.z * 1.4));
      float band = sin(lat * 15. + t * 4.);
      albedo = mix(colB, colA, .5 + .45 * band);
      vec2 so = vec2(atan(vP.z, vP.x) - 1.1, lat + .32);
      albedo = mix(albedo, colB * 1.25, smoothstep(.16, .08, length(so * vec2(.55, 1.6))) * .8);
      atmo = .45;
    } else {
      // Solar: self-lit granulation with limb darkening (no terminator).
      // Granules (fine cells) over supergranulation, a few dark spot groups
      // and bright faculae near the limb, so the star has a surface to read.
      float g = fbm(P * 5.5);
      float cells = fbm(P * 16. + g * 1.5);
      float spot = smoothstep(.70, .78, vnoise(P * 2.6 + vec3(9.))) * smoothstep(.55, .2, abs(lat));
      vec3 sun = mix(colB * .82, colA, .30 + .48 * g + .34 * (cells - .5));
      sun = mix(sun, colB * .38, spot * .75);
      float limb = .45 + .55 * pow(max(n.z, 0.), .5);
      float fac = smoothstep(.62, .8, cells) * (1. - limb) * .5;
      vec3 c = sun * limb * .78 + colA * (rim * .16 + fac * .3);
      c += hover * .06;
      gl_FragColor = vec4(min(c, vec3(.84)), alpha);
      return;
    }
    vec3 c = albedo * (.07 + .86 * lam);
    c += mix(colA, vec3(.7, .85, 1.), .4) * rim * atmo * (.25 + .75 * lam) * .55;
    c += hover * vec3(.05, .07, .08);
    gl_FragColor = vec4(min(c, vec3(.8)), alpha);
  }
`
export const ringFragment = /* glsl */ `
  uniform vec3 colA, colB;
  uniform float alpha;
  varying vec2 vUv;
  void main() {
    float r = vUv.x;
    float bands = .55 + .45 * sin(r * 70.) * sin(r * 23. + 1.3);
    float a = smoothstep(0., .08, r) * smoothstep(1., .85, r) * bands;
    gl_FragColor = vec4(mix(colB, colA, r) * .5, a * .3 * alpha);
  }
`
export const ringVertex = /* glsl */ `
  attribute float ringT;
  varying vec2 vUv;
  void main() {
    vUv = vec2(ringT, 0.);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
  }
`
export const screenVertex = /* glsl */ `
  varying vec2 coord;
  void main() {
    coord = uv;
    gl_Position = vec4(position.xy, 0., 1.);
  }
`
export const reduceFragment = /* glsl */ `
  varying vec2 coord;
  uniform sampler2D source;
  uniform vec2 pixel;
  uniform float first;
  vec3 tap(vec2 offset) {
    vec3 c = texture2D(source, coord+offset*pixel).rgb;
    return mix(c, c*c, first);
  }
  void main() {
    vec3 c = tap(vec2(0.))*.2;
    c += (tap(vec2(-1., -1.))+tap(vec2(1., -1.))+tap(vec2(-1.,1.))+tap(vec2(1.,1.)))*.13;
    c += (tap(vec2(2.,0.))+tap(vec2(-2.,0.))+tap(vec2(0.,-2.))+tap(vec2(0.,2.)))*.07;
    gl_FragColor = vec4(c, 1.);
  }
`
export const compositeFragment = /* glsl */ `
  varying vec2 coord;
  uniform sampler2D sharp, blur1, blur2, blur3;
  uniform vec2 focusCenter;
  void main() {
    vec3 c = texture2D(sharp,coord).rgb;
    vec3 glow = texture2D(blur1,coord).rgb*.38
              + texture2D(blur2,coord).rgb*.58
              + texture2D(blur3,coord).rgb*.82;
    vec2 centered = coord - focusCenter;
    float veil = 1. - dot(centered, centered) * .36;
    vec3 o = (c + glow * (1.-.68*c)) * veil;
    // Hue-preserving highlight shoulder: identity below .85, C1-smooth roll-off
    // that asymptotes at .962 (245/255), so additive pile-ups never clip white.
    float m = max(max(o.r, o.g), o.b);
    if (m > .85) o *= (.85 + .112 * (1. - exp(-(m - .85) / .112))) / m;
    gl_FragColor = vec4(o, 1.);
  }
`
