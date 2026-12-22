// Cold cooler glass: fog, frost and water in front of the shop's photos.
// Loaded only when the section comes close. Without it the photos stand still behind baked frost.
import { clamp, createLoop } from './voyage.js';

const HOLD = 14;           // seconds until a wipe has fogged over again
const LIVE = 360;          // most drops that can come and go at once

const head = `#version 300 es
precision highp float;
precision highp sampler2DArray;
`;
const noise = `
float hash(vec2 p) { vec3 v = fract(vec3(p.xyx) * .1031); v += dot(v, v.yzx + 33.33); return fract((v.x + v.y) * v.z); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(mix(hash(i), hash(i + vec2(1., 0.)), f.x), mix(hash(i + vec2(0., 1.)), hash(i + 1.), f.x), f.y);
}`;

// Every picture the size of the glass is read with q: 0 to 1, from the lower left corner.
const screen = `${head}
in vec2 aAt;
out vec2 q;
void main() { q = aAt * .5 + .5; gl_Position = vec4(aAt, 0., 1.); }`;

// The photos are small, so they are enlarged once, with care, instead of on every frame.
const placeShader = `${head}
uniform sampler2D uImage;
uniform vec2 uStage;
uniform vec4 uPlace;
in vec2 q;
out vec4 color;
float w(float x) {
  x = abs(x);
  const float a = -.62;
  return x < 1. ? ((a + 2.) * x - (a + 3.)) * x * x + 1. : x < 2. ? a * (((x - 5.) * x + 8.) * x - 4.) : 0.;
}
int fold(int t, int n) {
  t = t < 0 ? -1 - t : t;
  t = t % (2 * n);
  return t < n ? t : 2 * n - 1 - t;
}
void main() {
  ivec2 n = textureSize(uImage, 0);
  vec2 t = (vec2(q.x, 1. - q.y) * uStage - uPlace.xy) / uPlace.zw * vec2(n) - .5;
  vec2 f = fract(t);
  ivec2 i = ivec2(floor(t));
  vec3 sum = vec3(0.), lo = vec3(1.), hi = vec3(0.);
  for (int y = -1; y < 3; y++) for (int x = -1; x < 3; x++) {
    vec3 c = texelFetch(uImage, ivec2(fold(i.x + x, n.x), fold(i.y + y, n.y)), 0).rgb;
    sum += c * w(float(x) - f.x) * w(float(y) - f.y);
    if (x >= 0 && x < 2 && y >= 0 && y < 2) { lo = min(lo, c); hi = max(hi, c); }
  }
  color = vec4(clamp(sum, lo - .06, hi + .06), 1.);
}`;

const blurShader = `${head}
uniform sampler2DArray uFrom;
uniform float uLayer, uLevel;
uniform vec2 uStep;
in vec2 q;
out vec4 color;
void main() {
  vec3 sum = vec3(0.);
  float all = 0.;
  for (int i = -12; i <= 12; i++) {
    float x = float(i) / 12.;
    float w = exp(-4.5 * x * x);
    sum += w * textureLod(uFrom, vec3(q + uStep * x, uLayer), uLevel).rgb;
    all += w;
  }
  color = vec4(sum / all, 1.);
}`;

// Beside and below the drink the shop is out of focus. A hand that wipes there finds soft colour, no small print and nothing twice.
const farShader = `${head}
uniform sampler2DArray uFrom;
uniform float uLayer;
uniform vec2 uStage;
uniform vec4 uWindow;
in vec2 q;
out vec4 color;
void main() {
  vec2 p = vec2(q.x, 1. - q.y) * uStage;
  vec2 off = max(uWindow.xy - p, p - uWindow.zw);
  float away = smoothstep(-26., 12., max(off.x, off.y));
  vec3 c = texture(uFrom, vec3(q, uLayer)).rgb;
  c = mix(mix(vec3(dot(c, vec3(.3, .6, .1))), c, .5), vec3(.80, .88, .92), .18);
  color = vec4(c, 1.) * away;
}`;

// The three grey squares of the file become one picture: slope across, slope down, thickness.
const packShader = `${head}
uniform sampler2D uImage;
in vec2 q;
out vec4 color;
void main() {
  vec2 t = vec2(q.x, q.y / 3.);
  color = vec4(texture(uImage, t).r, texture(uImage, t + vec2(0., 1. / 3.)).r, texture(uImage, t + vec2(0., 2. / 3.)).r, 1.);
}`;

const dewVertex = `${head}
in vec2 aAt;
in vec4 aDrop;
out vec2 vTile;
flat out float vSmall;
void main() {
  vSmall = smoothstep(.0045, .0022, aDrop.z);
  vTile = (vec2(mod(aDrop.w, 4.), floor(aDrop.w / 4.)) + aAt * .5 + .5) / 4.;
  gl_Position = vec4((aDrop.xy + aAt * aDrop.z) * 2. - 1., 0., 1.);
}`;
const dewShader = `${head}
uniform sampler2D uDrops;
in vec2 vTile;
flat in float vSmall;
out vec4 color;
void main() {
  vec4 d = texture(uDrops, vTile);
  if (d.b < .02) discard;
  color = vec4(d.rgb, vSmall);
}`;

// Frost: a strip of baked crystals laid along an edge. It grows to the right of the way it is laid.
const iceVertex = `${head}
uniform vec2 uStage;
in vec2 aAt;
in vec4 aEdge;
in vec4 aCut;
out vec3 vOn;
flat out vec4 vCut;
void main() {
  vec2 on = aAt * .5 + .5, along = normalize(aEdge.zw);
  // What grows out of a corner leans away from it. A reach below 0 grows to the other side.
  vec2 up = vec2(-along.y, along.x) * aCut.z + along * abs(aCut.z) * (aCut.w > 1.5 ? .5 : 0.);
  vec2 p = aEdge.xy + aEdge.zw * on.x + up * on.y;
  vOn = vec3(on, length(aEdge.zw));
  vCut = aCut;
  gl_Position = vec4(p.x / uStage.x * 2. - 1., 1. - p.y / uStage.y * 2., 0., 1.);
}`;
const iceShader = `${head}${noise}
uniform sampler2D uStrip;
in vec3 vOn;
flat in vec4 vCut;
out vec4 color;
void main() {
  // vCut: where the strip starts, how much of it is used, how far it reaches, kind.
  // Kinds: 0 a low row along the whole edge, 1 tall plumes that fade to both ends, 2 tall in the corner and lower away from it.
  float x = vOn.x, ends = 1., tall;
  if (vCut.w < .5) tall = .45 + .85 * noise(vec2(x * vOn.z / 95., vCut.x * 40.)) * noise(vec2(x * vOn.z / 31., vCut.x * 70.)) + .25 * noise(vec2(x * vOn.z / 210., vCut.x * 90.));
  else {
    tall = vCut.w < 1.5 ? smoothstep(0., .4, x) * smoothstep(1., .6, x) : pow(1. - x, 1.4);
    ends = smoothstep(0., .22, tall);
    tall = mix(.2, 1., tall);
  }
  float depth = vOn.y / tall;
  if (depth > .985) discard;
  vec2 at = vec2(vCut.x + vCut.y * x, vCut.w < .5 ? 1. - depth * ${84 / 344} : ${252 / 344} * (1. - depth));
  float ice = texture(uStrip, at).a * ends;
  float near = (textureLod(uStrip, at, 2.5).a + textureLod(uStrip, at, 4.).a) * .5 * ends * smoothstep(1., .7, depth);
  // Right at the frame it is snow: thin in most places, heaped in some.
  if (vCut.w < .5) {
    vec2 on = vec2(x * vOn.z, vOn.y * vCut.z);
    float heap = .03 + .62 * pow(.55 * noise(vec2(on.x / 15., vCut.x * 50.)) + .45 * noise(vec2(on.x / 43., vCut.x * 80.)), 2.4);
    ice = max(ice, smoothstep(1., .15, vOn.y / heap + .9 * (noise(on / 1.6) - .5)));
    near *= smoothstep(.05, .3, vOn.y);
  }
  color = vec4(ice, near, step(.02, ice) * (1. - .85 * depth), 0.);
}`;

// One touch of the hand. Many of them along a line make a stroke.
const stampVertex = `${head}
uniform vec2 uStage;
in vec2 aAt;
in vec4 aStamp;
in vec4 aMore;
out vec2 vOn;
flat out vec4 vMore;
flat out vec2 vHand;
void main() {
  vec2 c = vec2(cos(aStamp.z), sin(aStamp.z));
  vHand = vec2(c.x, aStamp.w);
  vec2 p = aStamp.xy + (c * aAt.x + vec2(-c.y, c.x) * aAt.y) * aStamp.w;
  vOn = aAt;
  vMore = aMore;
  gl_Position = vec4(p.x / uStage.x * 2. - 1., 1. - p.y / uStage.y * 2., 0., 1.);
}`;
const stampShader = `${head}${noise}
uniform float uFilm;
in vec2 vOn;
flat in vec4 vMore;
flat in vec2 vHand;
out vec4 color;
void main() {
  // vMore: time, way walked (in half widths), softness of the rim, seed. vHand: how level it moves, half width in pixels
  float v = vOn.y, s = vMore.y + vOn.x, seed = vMore.w, side = sign(v) * 17.;
  // A trail is only a few pixels wide and stays smooth.
  float broad = step(vMore.z, .5);
  float rag = .13 * noise(vec2(s * mix(.12, .9, broad) + side, seed)) + broad * (.08 * noise(vec2(s * 2.9 - side, seed + 7.)) + .045 * noise(vec2(s * 9., side + seed)));
  float edge = 1. - rag - length(vOn);
  if (edge < .002) discard;
  float cover = smoothstep(0., vMore.z, edge) * max(broad, smoothstep(1., 8., s));

  // Streaks run with the hand. They are stronger towards its sides.
  float fine = noise(vec2(v * (abs(uFilm - .5) > 1. ? 5. : 21.) + seed * 9., s * .37)), wide = noise(vec2(v * 4.6 + seed * 3., s * .15 + 40.));
  float lines = broad * smoothstep(.55, .95, fine) * smoothstep(.45, .95, wide * .8 + .5 * v * v);
  // In a small window they would be as fine as the print on a can, so there they are faint.
  if (abs(uFilm - .5) < 1.) { float near = smoothstep(20., 100., vHand.y); lines *= near; fine *= near; }
  if (uFilm > .5) {
    float line = mix(.55 * (1. - v * v), lines * .55 + .07 * fine, broad);
    // A finger pushes a bead of water aside, more of it to the lower side.
    float brim = 1. - rag - abs(v);
    if (uFilm > 1.5) line = line * .3 + broad * smoothstep(0., .2, brim) * smoothstep(.52, .22, brim) * (.3 + .7 * noise(vec2(s * .8 + side, seed + 3.))) * (.6 + .4 * vHand.x * sign(v));
    color = vec4(vec2(line) * cover, 0., cover);
    return;
  }
  float clean = cover * (1. - .50 * lines - .22 * smoothstep(.55, .95, wide));
  // The rim of a stroke clears a little later than its middle, so it stays soft while the hand is still moving.
  color = uFilm < -.5 ? vec4(clean, clean, clean * broad, clean) : vec4(vMore.x * .8 + .2 * (1. - cover), 1. - cover, 1., clean);
}`;

// Water the hand has pushed aside: a round bead along the rim, broken, and heavier where it hangs.
const rimShader = `${head}${noise}
uniform sampler2D uWipe;
uniform vec2 uStage;
in vec2 q;
out vec4 color;
float cover(vec2 off) { return 1. - texture(uWipe, q + off / uStage).g; }
void main() {
  vec2 p = vec2(q.x, 1. - q.y) * uStage;
  vec2 slope = vec2(cover(vec2(2., 0.)) - cover(vec2(-2., 0.)), cover(vec2(0., -2.)) - cover(vec2(0., 2.))) / 4.;
  float steep = length(slope), here = cover(vec2(0.));
  if (steep < .01 || here < .01) discard;
  // Only where the rim points down and there is fog below it.
  float hangs = smoothstep(.05, .85, -slope.y / steep) * smoothstep(.01, .03, steep) * smoothstep(.3, .05, cover(vec2(0., -16.)));
  float water = hangs * (.16 + .84 * smoothstep(.25, .85, .6 * noise(p * vec2(.019, .03)) + .4 * noise(p * .1 + 9.)));
  // The way to the middle of the bead, 1 at its edge. Above it the glass has run clear.
  float far = (here - .42) / steep / mix(.8, 5., water);
  color = vec4(vec2(sqrt(max(0., 1. - far * far)) * mix(.1, .75, water)), smoothstep(-1.05, -.55, far) * smoothstep(.1, .45, water), 0.);
}`;

// Folds the water into the picture of the wipe as slopes: time, slope across, slope down, clean.
const foldShader = `${head}
uniform sampler2D uWipe, uFilm;
in vec2 q;
out vec4 color;
void main() {
  vec4 w = texture(uWipe, q);
  vec2 d = 1. / vec2(textureSize(uFilm, 0));
  vec2 slope = vec2(texture(uFilm, q + vec2(d.x, 0.)).r - texture(uFilm, q - vec2(d.x, 0.)).r, texture(uFilm, q - vec2(0., d.y)).r - texture(uFilm, q + vec2(0., d.y)).r);
  color = vec4(w.r, clamp(slope * 1.1 + .5, 0., 1.), max(w.a, texture(uFilm, q).b));
}`;

// Fog is never even. Its thickness is kept with the ice.
const cloudShader = `${head}${noise}
uniform vec2 uStage;
in vec2 q;
out vec4 color;
void main() {
  vec2 p = vec2(q.x, 1. - q.y) * uStage;
  vec2 turn = vec2(noise(p * .006), noise(p * .006 + 31.)) * 3.;
  color = vec4(.5 * noise(p * vec2(.011, .007) + turn) + .3 * noise(p * vec2(.031, .019) + turn) + .2 * noise(p * vec2(.09, .06)));
}`;

const flatShader = `${head}
uniform vec4 uTone;
out vec4 color;
void main() { color = uTone; }`;

const shared = `
uniform sampler2DArray uScene, uSoft, uGlow;
uniform sampler2D uWipe, uTouch, uIce, uDew;
uniform vec2 uStage;
uniform float uPass, uFog, uSecond, uGrow;
uniform vec4 uQuiet[3];
// How far the nearest words are, in pixels.
float gapTo(vec2 p) {
  float gap = 9999.;
  for (int i = 0; i < 3; i++) gap = min(gap, length(max(max(uQuiet[i].xy - p, p - uQuiet[i].zw), 0.)));
  return gap;
}
float quiet(float gap) { return 1. - smoothstep(4., 44., gap); }
vec3 look(sampler2DArray s, vec2 q) {
  if (uSecond <= 0.) return texture(s, vec3(q, 0.)).rgb;
  if (uSecond >= 1.) return texture(s, vec3(q, 1.)).rgb;
  return mix(texture(s, vec3(q, 0.)).rgb, texture(s, vec3(q, 1.)).rgb, uSecond);
}
// How far the hand has wiped the glass here. The fog comes back from the rims and the thick patches.
float wiped(vec4 w, float cloud) {
  return w.a * smoothstep(w.r, w.r + .1, uPass * 1.1) * (1. - smoothstep(0., 1., uFog * 2. - (1.3 - .6 * cloud) * w.a));
}`;

const glassShader = `${head}${noise}${shared}
in vec2 q;
out vec4 color;
void main() {
  vec2 p = vec2(q.x, 1. - q.y) * uStage;
  vec4 ice = texture(uIce, q), wipe = texture(uWipe, q), dew = texture(uDew, p / 420.);
  // Around the words the fog stays. It ends there as unevenly as fog does.
  float cloud = ice.a, gap = gapTo(p), hush = quiet(gap * (.1 + 1.9 * cloud)), calm = 1. - smoothstep(6., 6. + max(.18 * uStage.x, 130.), gap);
  vec2 mark = texture(uTouch, q).rb;
  float hand = mark.x;

  float own = smoothstep(.04, .55, hand), open = max(wiped(wipe, cloud), own);
  vec2 film = (wipe.gb * 2. - 1.) * smoothstep(.0, .5, open);
  if (hand > .01) {
    vec2 d = 1.2 / vec2(textureSize(uTouch, 0));
    film = mix(film, vec2(texture(uTouch, q + vec2(d.x, 0.)).g - texture(uTouch, q - vec2(d.x, 0.)).g, texture(uTouch, q - vec2(0., d.y)).g - texture(uTouch, q + vec2(0., d.y)).g), smoothstep(.0, .4, hand));
  }

  float grown = smoothstep(0., .14, ice.b - 1. + uGrow);
  float frost = ice.r * grown, halo = smoothstep(.0, .5, ice.g * grown) * (1. - .75 * hush);
  open *= 1. - .9 * hush;

  float fog = 1. - open, thin = 4. * fog * open;
  float mist = smoothstep(.05, .92, fog + (cloud - .5) * .3 * thin) * (.97 + .025 * calm);

  vec2 slope = dew.rg * 2. - 1.;
  vec2 bend = vec2(film.x, -film.y) * 7. / uStage;
  vec3 sharp = look(uScene, q + bend);
  vec3 soft = look(uSoft, q - slope * vec2(.014, -.014) + bend);
  vec3 glow = look(uGlow, q);
  // The photos were taken against bright lamps. This gives the drinks their light back.
  sharp = mix(sharp, sharp * sharp * (3. - 2. * sharp), .3);
  sharp += .42 * sharp * (1. - sharp);
  // A single drip is too narrow to show a colour. It looks like water.
  float lone = 1. - smoothstep(.2, .5, max(wiped(textureLod(uWipe, q, 5.), .5), mark.y));
  sharp = max(mix(vec3(dot(sharp, vec3(.3, .6, .1))) * vec3(1. - .05 * lone, 1., 1. + .04 * lone), sharp, 1.16 - .96 * lone), 0.);
  sharp += (film.y * .30 + film.x * .10) * (.22 + sharp);

  float strip = exp(-p.y / (uStage.y * .16)), grain = dew.b - .42;
  vec3 cold = mix(vec3(.856, .918, .940), vec3(.930, .968, .984), strip);
  vec3 veil = mix(cold, vec3(.926, .963, .979), calm) + (mix(glow, soft, .22) - .46) * mix(.46, .035, calm) + (cloud - .5) * mix(.10, .03, calm);
  veil += (dot(slope, vec2(-.3, -.8)) * .10 + grain * .035) * (1. - .65 * hush);
  veil += (hash(gl_FragCoord.xy) - .5) * .014;

  vec3 c = mix(mix(sharp, soft, smoothstep(.04, .5, fog)), veil, mist);
  // Fog is made of tiny drops. Where it thins out they part, and each one is a clear bead.
  float bead = smoothstep(.0, .3, dew.b - 1.02 + fog * 1.5) * smoothstep(.03, .2, fog) * (1. - mist);
  vec3 lens = soft * (1. - .62 * smoothstep(.35, .95, length(slope)) * (.4 + .6 * slope.y)) + .16 * mist;
  lens += .55 * smoothstep(.34, .08, length(slope - vec2(-.2, -.42)));
  c = mix(c, lens, bead);

  // Ice draws the mist out of the glass around it, so its blades stand on something darker.
  c = mix(c, mix(soft, veil, .45), halo * .75 * smoothstep(.2, .9, fog));
  vec3 blade = mix(vec3(.72, .84, .91), vec3(1.), smoothstep(.2, .95, frost)) - dFdy(frost) * .3 - dFdx(frost) * .1;
  c = mix(c, blade, clamp(frost * 1.2, 0., 1.));
  color = vec4(c, 1.);
}`;

const waterVertex = `${head}${shared}
in vec2 aAt;
in vec4 aDrop;
in vec4 aLife;
out vec2 vTile;
flat out vec4 vDrop;
flat out vec2 vKind;
void main() {
  // aLife: kind, time, stretch. Kinds: 0 sits on fog, 1 stays behind a wipe, 2 gathers along its lower rim, 3 is live.
  vec2 at = vec2(aDrop.x / uStage.x, 1. - aDrop.y / uStage.y);
  float size = 1., show = 1.;
  if (aLife.x > 2.5) show = aLife.y;
  else {
    float clear = wiped(textureLod(uWipe, at, 0.), textureLod(uIce, at, 0.).a), dry = 1. - smoothstep(.05, .4, textureLod(uTouch, at, 0.).r);
    if (aLife.x < .5) size = dry * (1. - smoothstep(.12, .45, clear));
    else if (aLife.x < 1.5) size = dry * smoothstep(.35, .8, clear);
    else size = dry * smoothstep(0., .08, uPass - aLife.y * .73 - .07) * (1. - smoothstep(.1, .9, uFog));
  }
  show *= 1. - .85 * quiet(gapTo(aDrop.xy));
  float shape = floor(aDrop.w), r = aDrop.z * size, flip = fract(aDrop.w) > .25 ? -1. : 1.;
  vTile = (vec2(mod(shape, 4.), floor(shape / 4.)) + vec2(aAt.x * flip, aAt.y) * .5 + .5) / 4.;
  vDrop = vec4(at, r, show);
  // Tiny drops on fog are hardly more than light.
  vKind = vec2(flip, abs(aLife.x - 1.) < .5 ? 0. : (aLife.x < .5 ? .88 : .66) * smoothstep(4., 1.1, r));
  // The last four shapes are drops on their way down. Their round foot sits on the spot.
  vec2 on = shape < 11.5 ? aAt * 1.22 : (aAt - vec2(0., .42)) * vec2(2.1, 2.1);
  vec2 p = aDrop.xy + on * r * vec2(1., aLife.z);
  gl_Position = r * show < .12 ? vec4(2., 2., 2., 1.) : vec4(p.x / uStage.x * 2. - 1., 1. - p.y / uStage.y * 2., 0., 1.);
}`;
const waterShader = `${head}${shared}
uniform sampler2D uDrops;
uniform float uDpr, uLevels;
in vec2 vTile;
flat in vec4 vDrop;
flat in vec2 vKind;
out vec4 color;
void main() {
  vec4 t = texture(uDrops, vTile);
  vec2 n = (t.rg * 2. - 1.) * vec2(vKind.x, 1.);
  float cover = smoothstep(.02, .02 + clamp(1.6 / (vDrop.z * uDpr), .02, .5), t.b);
  if (cover < .01) discard;
  float len = length(n);
  // A drop is a strong little lens: the whole scene, small and upside down.
  float reach = .34 * (1. + .5 * len * len);
  vec2 at = vDrop.xy + vec2(-n.x, n.y) * reach * vec2(1., uStage.x / uStage.y);
  vec3 c = textureLod(uScene, vec3(at, step(.5, uSecond)), clamp(log2(reach * uStage.x / max(vDrop.z, .5)) - .35, 0., uLevels)).rgb;
  c = mix(vec3(dot(c, vec3(.3, .6, .1))) * vec3(.96, 1., 1.03), c, .5);
  c = mix(pow(c, vec3(.88)) * 1.08, vec3(.80, .87, .90), vKind.y);
  c *= 1. - .78 * smoothstep(.52, .95, len) * (.30 + .70 * smoothstep(-.2, .8, n.y)) * (1. - .85 * vKind.y);
  c += .34 * smoothstep(.25, .62, n.y) * smoothstep(.86, .60, len) * vec3(.93, .98, 1.);
  c += .95 * smoothstep(.20, .07, length((n - vec2(-.24, -.52)) * vec2(.62, 1.25)));
  color = vec4(c, 1.) * cover * vDrop.w;
}`;

const slots = ['aAt', 'aDrop', 'aLife', 'aEdge', 'aCut', 'aStamp', 'aMore'];
function build(gl, vertex, fragment) {
  const program = gl.createProgram();
  for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  slots.forEach((name, i) => gl.bindAttribLocation(program, i, name));
  gl.linkProgram(program);
  return { program, at: {} };
}
function check(gl, { program, at }) {
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const log = (gl.getAttachedShaders(program) || []).map(shader => gl.getShaderInfoLog(shader)).join('');
    throw new Error(log || gl.getProgramInfoLog(program) || 'The glass shader did not start.');
  }
  for (let i = 0; i < gl.getProgramParameter(program, gl.ACTIVE_UNIFORMS); i++) {
    const name = gl.getActiveUniform(program, i).name.replace('[0]', '');
    at[name] = gl.getUniformLocation(program, name);
  }
}

// The glass is made while the visitor still scrolls above it. After every step the page gets its turn.
const rest = () => new Promise(done => setTimeout(done));

// The same drops on every visit.
function dice(seed) {
  return () => {
    seed = seed + 0x6d2b79f5 | 0;
    let t = Math.imul(seed ^ seed >>> 15, 1 | seed);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  };
}

// Places drops so that none touch, large ones first. pick() proposes one: x, y, radius.
function scatter(count, wide, high, wrap, pick, random) {
  const cell = 14, columns = Math.ceil(wide / cell), rows = Math.ceil(high / cell);
  const grid = Array.from({ length: columns * rows }, () => []), drops = [];
  for (let i = 0; i < count; i++) {
    const drop = pick(i / count), [x, y, r] = drop;
    if (!(r > 0)) continue;
    const reach = Math.ceil((r + 9) / cell), cx = Math.floor(x / cell), cy = Math.floor(y / cell);
    let free = true;
    for (let v = cy - reach; v <= cy + reach && free; v++) for (let u = cx - reach; u <= cx + reach && free; u++) {
      if (!wrap && (u < 0 || v < 0 || u >= columns || v >= rows)) continue;
      for (const other of grid[(v + rows) % rows * columns + (u + columns) % columns]) {
        let dx = Math.abs(other[0] - x), dy = Math.abs(other[1] - y);
        if (wrap) { dx = Math.min(dx, wide - dx); dy = Math.min(dy, high - dy); }
        if (dx * dx + dy * dy < (r + other[2]) ** 2 * .92) { free = false; break; }
      }
    }
    if (!free) continue;
    grid[clamp(cy, 0, rows - 1) * columns + clamp(cx, 0, columns - 1)].push(drop);
    drops.push(drop);
  }
  return drops;
}

export async function startGlass({ canvas, photos, lost, ready }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const load = async source => {
    const image = new Image();
    image.src = source;
    await image.decode();
    return image;
  };
  const [strip, drops] = await Promise.all([load('./assets/cooler-ice.webp'), load('./assets/cooler-drops.webp'),
    ...photos.map(photo => { photo.loading = 'eager'; return photo.decode(); })]);

  let kit, size, picture, wanted, turn = 0, broken = false, dirty = true, waited = 0, owed = 0, wet = 0, spring = 1.5;
  let live = [], trails = [];
  const state = { pass: 0, fog: 0, second: 0, grow: 1 };
  const chance = dice(77);

  // ---- small tools ----
  const levels = (w, h) => Math.floor(Math.log2(Math.max(w, h))) + 1;
  function texture(target, wide, high, { layers = 0, mips = 1, wrap = gl.CLAMP_TO_EDGE } = {}) {
    wide = Math.max(1, Math.round(wide));
    high = Math.max(1, Math.round(high));
    const id = gl.createTexture(), count = mips === true ? levels(wide, high) : mips;
    gl.bindTexture(target, id);
    if (layers) gl.texStorage3D(target, count, gl.RGBA8, wide, high, layers);
    else gl.texStorage2D(target, count, gl.RGBA8, wide, high);
    gl.texParameteri(target, gl.TEXTURE_MIN_FILTER, count > 1 ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(target, gl.TEXTURE_WRAP_S, wrap);
    gl.texParameteri(target, gl.TEXTURE_WRAP_T, layers ? gl.CLAMP_TO_EDGE : wrap);
    return { target, id, wide, high, layers, mips: count };
  }
  function fromImage(image, options) {
    const made = texture(gl.TEXTURE_2D, image.naturalWidth, image.naturalHeight, options);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, image);
    return finish(made);
  }
  function finish(made) {
    if (made.mips > 1) {
      gl.bindTexture(made.target, made.id);
      gl.generateMipmap(made.target);
    }
    return made;
  }
  function into(made, layer = 0, clear) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, kit.frame);
    if (made.layers) gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, made.id, 0, layer);
    else gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, made.id, 0);
    gl.viewport(0, 0, made.wide, made.high);
    if (clear) { gl.clearColor(...clear); gl.clear(gl.COLOR_BUFFER_BIT); }
  }
  function use(tool, values) {
    gl.useProgram(tool.program);
    let unit = 0;
    for (const [name, value] of Object.entries(values)) {
      const at = tool.at[name];
      if (!at) continue;
      if (value.target) {
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(value.target, value.id);
        gl.uniform1i(at, unit++);
      } else if (value.length === 2) gl.uniform2fv(at, value);
      else if (value.length) gl.uniform4fv(at, value);
      else gl.uniform1f(at, value);
    }
  }
  function cover() {
    gl.bindVertexArray(kit.whole);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // A square drawn once for every group of eight (or four) numbers in a list.
  function crowd(first, groups = 2) {
    const array = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(array);
    gl.bindBuffer(gl.ARRAY_BUFFER, kit.square);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    for (let i = 0; i < groups; i++) {
      gl.enableVertexAttribArray(first + i);
      gl.vertexAttribPointer(first + i, 4, gl.FLOAT, false, groups * 16, i * 16);
      gl.vertexAttribDivisor(first + i, 1);
    }
    let count = 0;
    return {
      fill(numbers, how = gl.STATIC_DRAW) {
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), how);
        count = numbers.length / groups / 4;
        return this;
      },
      draw() {
        gl.bindVertexArray(array);
        if (count) gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, count);
      },
    };
  }
  function blend(rgb, alpha = rgb) {
    if (!rgb) return gl.disable(gl.BLEND);
    gl.enable(gl.BLEND);
    gl.blendEquationSeparate(rgb, alpha);
    gl.blendFunc(gl.ONE, rgb === gl.FUNC_ADD ? gl.ONE_MINUS_SRC_ALPHA : gl.ONE);
  }

  // ---- once ----
  async function prepare() {
    kit = { frame: gl.createFramebuffer(), square: gl.createBuffer(), whole: gl.createVertexArray() };
    const tools = [['place', screen, placeShader], ['blur', screen, blurShader], ['far', screen, farShader], ['pack', screen, packShader],
      ['dew', dewVertex, dewShader], ['ice', iceVertex, iceShader], ['stamp', stampVertex, stampShader], ['rim', screen, rimShader], ['fold', screen, foldShader], ['cloud', screen, cloudShader],
      ['flat', screen, flatShader], ['glass', screen, glassShader], ['water', waterVertex, waterShader]];
    for (const [name, vertex, fragment] of tools) kit[name] = build(gl, vertex, fragment);
    // They compile side by side. Asking for one before it is done would hold up the page.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    for (const [name] of tools) {
      do await rest(); while (parallel && !gl.isContextLost() && !gl.getProgramParameter(kit[name].program, parallel.COMPLETION_STATUS_KHR));
      check(gl, kit[name]);
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, kit.square);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
    gl.bindVertexArray(kit.whole);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    Object.assign(kit, { specks: crowd(1, 1), sheets: crowd(3), stamps: crowd(5), still: crowd(1), moving: crowd(1) });
    kit.strip = fromImage(strip, { wrap: gl.REPEAT, mips: true });
    await rest();
    kit.photos = [];
    for (const photo of photos) { kit.photos.push(fromImage(photo)); await rest(); }
    blend(0);
    const raw = fromImage(drops);
    kit.drops = texture(gl.TEXTURE_2D, 512, 512, { mips: 8 });
    into(kit.drops);
    use(kit.pack, { uImage: raw });
    cover();
    finish(kit.drops);
    gl.deleteTexture(raw.id);
    await rest();

    // Condensation: thousands of tiny drops that never touch, on a square that repeats without a seam.
    const random = dice(5), side = 840, list = [];
    for (const [x, y, r] of scatter(16000, side, side, true, share => [random() * side, random() * side,
      share < .02 ? 4 + 3 * random() : share < .12 ? 2.4 + 1.8 * random() : 1.1 + 1.5 * random()], random)) {
      const shape = Math.floor(random() * 9), R = r * 1.2 / side;
      for (const u of [-1, 0, 1]) for (const v of [-1, 0, 1]) {
        const X = x / side + u, Y = y / side + v;
        if (X > -R && X < 1 + R && Y > -R && Y < 1 + R) list.push(X, Y, R, shape);
      }
    }
    kit.dewMap = texture(gl.TEXTURE_2D, 1024, 1024, { wrap: gl.REPEAT, mips: true });
    into(kit.dewMap, 0, [.5, .5, 0, 1]);
    use(kit.dew, { uDrops: kit.drops });
    kit.specks.fill(list).draw();
    finish(kit.dewMap);
    kit.done = true;
    await rest();
  }

  // ---- strokes ----
  // Turns a few points into even touches: x, y, angle, half width, time, way walked, softness, seed.
  function stroke(points, half, seed, soft = .2) {
    const line = [], last = points.length - 1, touches = [];
    for (let i = 0; i < last; i++) {
      const [a, b, c, d] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(last, i + 2)]];
      for (let k = 0; k < 20; k++) {
        const t = k / 20, t2 = t * t, t3 = t2 * t;
        line.push([0, 1].map(n => .5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t2 + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t3)));
      }
    }
    line.push(points[last]);
    let walked = 0, next = 0;
    for (let i = 1; i < line.length; i++) {
      const [x0, y0] = line[i - 1], [x1, y1] = line[i], far = Math.hypot(x1 - x0, y1 - y0);
      for (; next <= walked + far; next += half * .12) {
        const t = (next - walked) / (far || 1);
        touches.push([x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, Math.atan2(y1 - y0, x1 - x0), half, 0, next / half, soft, seed]);
      }
      walked += far;
    }
    for (const touch of touches) touch[4] = touch[5] * half / walked;
    return touches;
  }
  // Two ways to wipe a window without lifting the hand: level from top to bottom, then steep from side to side.
  function gestures(size) {
    const { x, y, wide, high } = size.window, random = dice(9), some = (from, to) => from + (to - from) * random();
    const left = x < 4, right = x + wide > size.wide - 4, half = clamp(high * .165, 46, 124);
    const west = () => left ? -half * some(.7, 1.1) : x + half * some(.95, 1.9), east = () => right ? size.wide + half * some(.7, 1.1) : x + wide - half * some(.95, 1.9);
    const level = [], rows = Math.max(3, Math.round((high - half * 2) / (half * 1.18)) + 1);
    for (let i = 0; i < rows; i++) {
      const at = y + half * .95 + (high - half * 1.95) * i / (rows - 1), tilt = half * some(.10, .34), bow = half * some(.10, .34);
      // Where the glass is wiped from edge to edge the first stroke is an arc, as an arm makes it.
      const arc = i || !left ? 0 : half, [from, to] = [west(), east()];
      const line = [[from, at + tilt + arc * .75], [from + (to - from) * .36, at - bow + arc * .3], [from + (to - from) * .72, at - bow - tilt * .5 + arc * .25], [to, at - tilt + arc * .45]];
      level.push(...(i % 2 ? line : line.reverse()));
    }
    const steep = [], lean = Math.min(high * .22, wide * .2), from = left ? -half * .3 : x + half * .98 + lean * .5, to = right ? size.wide + half * .5 : x + wide - half * 1.1;
    const columns = Math.max(4, Math.round((to - from) / (half * 1.12)) + 1);
    for (let i = 0; i < columns; i++) {
      const at = from + (to - from) * i / (columns - 1), top = y + half * some(.9, 1.35), low = y + high - half * some(.85, 1.45), bow = half * some(.05, .3);
      const line = [[at + lean * .5, top], [at + lean * .22 + bow, top + (low - top) * .33], [at - lean * .14 + bow, top + (low - top) * .67], [at - lean * .5, low]];
      steep.push(...(i % 2 ? line.reverse() : line));
    }
    return [stroke(level, half, 3), stroke(steep, half, 40)].map(touches => touches.map(touch => { touch[4] *= .88; return touch; }));
  }

  // Which touch came last at each spot, on a coarse grid. Tells where water gathers and which beads survive.
  function survey(size, touches) {
    const { wide, high } = size, cell = 4, columns = Math.ceil(wide / cell), rows = Math.ceil(high / cell), map = new Float32Array(columns * rows);
    for (const [x, y, , half, time] of touches) {
      const r = half * .76;
      for (let v = Math.max(0, Math.floor((y - r) / cell)); v <= Math.min(rows - 1, (y + r) / cell); v++) {
        for (let u = Math.max(0, Math.floor((x - r) / cell)); u <= Math.min(columns - 1, (x + r) / cell); u++) {
          if ((u * cell - x) ** 2 + (v * cell - y) ** 2 < r * r) map[v * columns + u] = Math.max(map[v * columns + u], time + .001);
        }
      }
    }
    const rim = [];
    for (let u = 0; u < columns; u++) for (let v = 0; v < rows - 1; v++) {
      const here = map[v * columns + u];
      if (here && !map[(v + 1) * columns + u] && u * cell > 14 && u * cell < wide - 14) rim.push([u * cell, v * cell + cell * .5, here]);
    }
    return { rim, last: (x, y) => map[clamp(Math.floor(y / cell), 0, rows - 1) * columns + clamp(Math.floor(x / cell), 0, columns - 1)] };
  }

  const calm = (size, x, y, room) => size.quiet.some(([l, t, r, b]) => x > l - room && x < r + room && y > t - room && y < b + room);
  const outline = (random, from, count) => from + Math.floor(random() * count) + (random() < .5 ? .5 : 0);

  // Water that has run down: a narrow clear trail with a drop at its foot. Most hang from the rim of a wipe, a few are alone on the fog.
  function runs(size, { rim, last }, seed) {
    const { wide, high } = size, random = dice(seed), feet = [], lines = [];
    function run(x, y, end, r, time, thin = 0) {
      const points = [[x, y - 2]];
      while (y < end) {
        y += 7 + 13 * random();
        x += (random() - .5) * 4.4;
        if (y > high - 14 || last(x, y + 6) || calm(size, x, y, 8)) break;
        points.push([x, y]);
      }
      if (points.length < 3 || last(x, y + 6)) return;
      [x, y] = points.at(-1);
      const late = Math.min(.98, time + .06);
      for (const touch of stroke(points, r, 60 + feet.length * 3, .55)) {
        const down = touch[4];
        touch[3] *= .6 + .4 * down;
        touch[4] = time + (late - time) * down;
        // Its upper end has begun to fog over again.
        touch[6] = 2.1 - 1.5 * down + thin;
        lines.push(touch);
      }
      feet.push([x, y, r, late]);
    }
    const near = (x, room) => feet.some(foot => Math.abs(foot[0] - x) < room);
    for (let tries = 0, most = clamp(Math.round(wide / 150), 4, 11); tries < 160 && feet.length < most && rim.length; tries++) {
      const [x, y, time] = rim[Math.floor(random() * rim.length)], heavy = random() ** 1.8;
      // They come in groups.
      if (Math.sin(x * .013 + seed) * Math.sin(x * .031 + seed * 2) < -.05 || near(x, 11 + 14 * random()) || calm(size, x, y + 10, 3)) continue;
      run(x, y, y + 8 + high * .05 * random() + high * .34 * heavy * random(), 1.7 + 2.5 * heavy, Math.min(.90, time + .03));
    }
    for (let tries = 0, most = feet.length + Math.round(wide * high / 160000); tries < 60 && feet.length < most; tries++) {
      const x = 18 + (wide - 36) * random(), y = high * (.06 + .7 * random());
      if (last(x, y) || calm(size, x, y, 12) || near(x, 16)) continue;
      run(x, y, y + high * (.05 + .3 * random() ** 1.6), 1.9 + 2.6 * random(), .02, 1.1);
    }
    return { feet, lines };
  }

  // Everything that stays on the glass: x, y, radius, shape, kind, time, stretch, spare.
  function sprinkle(size, touches, { rim, last }, { feet, lines }, seed) {
    const { wide, high } = size, random = dice(seed), list = [];
    const wave = (x, y) => .5 + .5 * Math.sin(x * .017 + 1.7 * Math.sin(y * .011 + seed)) * Math.sin(y * .014 + 1.3 * Math.sin(x * .009));
    for (const [x, y, r] of scatter(wide * high / 380, wide, high, false, share => {
      const x = 12 + (wide - 24) * random(), y = random() * high;
      if (calm(size, x, y, 10) || random() > wave(x, y) ** 2 * (.3 + .9 * y / high)) return [x, y, 0];
      return [x, y, share < .04 ? 4 + 3.4 * random() : share < .22 ? 2 + 1.8 * random() : .7 + 1.1 * random()];
    }, random)) list.push(x, y, r, outline(random, 0, 12), 0, 0, 1 + .12 * random(), 0);

    // The hand leaves thin lines of water that break up into beads.
    for (let i = 0; i < touches.length; i += 9) {
      if (random() > .5) continue;
      const v = (random() * 2 - 1) * .8, long = 10 + random() * 26, turn = random() * 6, drift = (random() - .5) * .012;
      for (let k = i; k < Math.min(touches.length, i + long); k++) {
        const [x, y, angle, half, time] = touches[k], off = (v + drift * (k - i) + .05 * Math.sin(k * .3 + turn)) * half;
        const X = x - Math.sin(angle) * off, Y = y + Math.cos(angle) * off + (random() - .5) * 2;
        if (random() < .45 || X < 0 || X > wide || Y > high || Math.abs(last(X, Y) - time) > .06) continue;
        list.push(X, Y, random() < .05 ? 1.7 + 1.5 * random() : .4 + .8 * random() ** 2, outline(random, 0, 9), 1, 0, 1, 0);
      }
    }
    for (const [x, y, , half, time] of lines) if (random() < half * .016) list.push(x + (random() - .5) * half, y, .4 + .8 * random() ** 2, outline(random, 0, 9), 2, time, 1, 0);
    // Beads hang along the lower rim, in groups.
    for (const [x, y, time] of rim) {
      const many = .5 + .5 * Math.sin(x * .061 + seed) * Math.sin(x * .023 + y * .02);
      if (random() > .16 + .7 * many * many) continue;
      const big = random() < .10, r = big ? 3.3 + 3 * random() : .8 + 2 * random() ** 1.6;
      list.push(x + (random() - .5) * 5, y + (random() - .5) * 4 + r * .7, r, outline(random, 0, 12), 2, time + .02, big ? 1.2 : 1.05, 0);
    }
    for (const [x, y, r, time] of feet) list.push(x, y, r * 1.2, outline(random, 12, 4), 2, time, 1.1, 0);
    return list;
  }

  // Frost along the edges: start, direction and length; then cut of the strip, reach and kind.
  function sheets({ wide, high }) {
    const list = [];
    const lay = (x, y, X, Y, reach, from, kind) => {
      list.push(x, y, X - x, Y - y, from, Math.hypot(X - x, Y - y) / Math.abs(reach) * (kind ? 252 : 84) / 1536, reach, kind);
    };
    const small = clamp(wide * .034, 24, 48), tall = clamp(wide * .17, 84, 230), far = clamp(wide * .42, 210, 640);
    lay(wide, high, 0, high, small, .57, 0);
    lay(0, high, 0, 0, small, .31, 0);
    lay(wide, 0, wide, high, small, .77, 0);
    lay(0, 0, wide, 0, small * 1.4, .13, 0);
    lay(wide + 10, high, wide - far, high, tall * .8, .36, 2);
    lay(wide, high + 10, wide, high - far * .8, -tall * .8, .05, 2);
    lay(wide, high * .12, wide, high * .62, tall * .5, .62, 1);
    lay(0, high + 10, 0, high - far * .7, tall * .45, .60, 2);
    return list;
  }

  // ---- everything that depends on the size of the glass ----
  // It is made next to the one in use, and takes its place when it is finished.
  async function compose() {
    const mine = ++turn, plan = wanted, { wide, high, dpr, places, window: pane } = plan, W = wide * dpr, H = high * dpr, stage = [wide, high], flat = gl.TEXTURE_2D, both = gl.TEXTURE_2D_ARRAY;
    const detail = Math.min(dpr, 1.5);
    const next = {
      scene: texture(both, W, H, { layers: 2, mips: true }),
      soft: texture(both, wide / 2, high / 2, { layers: 2 }),
      glow: texture(both, wide / 8, high / 8, { layers: 2 }),
      ice: texture(flat, W, H),
      wipes: [0, 1].map(() => texture(flat, wide * detail, high * detail, { mips: 6 })),
      touch: texture(flat, wide / 2, high / 2),
      rims: [], water: [], poured: -1,
    };
    const spare = [texture(both, wide / 2, high / 2, { layers: 2 }), texture(both, wide / 8, high / 8, { layers: 2 }), texture(flat, wide * detail, high * detail), texture(flat, wide * detail, high * detail),
      texture(both, wide / 4, high / 4, { layers: 2 }), texture(both, wide / 4, high / 4, { layers: 2 })];
    const drop = list => list.flat().forEach(made => made?.id && gl.deleteTexture(made.id));
    // Has a newer size been asked for while the page had its turn?
    const stale = async () => {
      await rest();
      if (mine === turn && !broken) return false;
      drop([...Object.values(next), ...spare]);
      return true;
    };

    for (const layer of [0, 1]) {
      blend(0);
      into(next.scene, layer);
      use(kit.place, { uImage: kit.photos[layer], uStage: stage, uPlace: places[layer] });
      cover();
      if (await stale()) return;
    }
    blend(0);
    finish(next.scene);
    for (const [from, by, to, reach, level] of [[next.scene, spare[0], next.soft, 11, 1], [next.soft, spare[1], next.glow, 90, 0], [next.soft, spare[4], spare[5], 46, 0]]) {
      for (const layer of [0, 1]) {
        into(by, layer);
        use(kit.blur, { uFrom: from, uLayer: layer, uLevel: level, uStep: [reach / wide, 0] });
        cover();
        into(to, layer);
        use(kit.blur, { uFrom: by, uLayer: layer, uLevel: 0, uStep: [0, reach / high] });
        cover();
      }
    }
    if (await stale()) return;
    blend(gl.FUNC_ADD);
    // A window that runs to the edge of the screen stays sharp up to there.
    const right = pane.x + pane.wide, near = [pane.x < 4 ? -99 : pane.x, pane.y, right > wide - 4 ? wide + 99 : right, pane.y + pane.high];
    for (const to of [next.scene, next.soft]) for (const layer of [0, 1]) {
      into(to, layer);
      use(kit.far, { uFrom: spare[5], uLayer: layer, uStage: stage, uWindow: near });
      cover();
    }
    blend(0);
    finish(next.scene);

    // The ice, and in its alpha the unevenness of the fog.
    into(next.ice, 0, [0, 0, 0, 0]);
    gl.colorMask(false, false, false, true);
    use(kit.cloud, { uStage: stage });
    cover();
    gl.colorMask(true, true, true, false);
    blend(gl.MAX);
    use(kit.ice, { uStrip: kit.strip, uStage: stage });
    kit.sheets.fill(sheets(plan)).draw();
    gl.colorMask(true, true, true, true);
    if (await stale()) return;

    for (const [i, touches] of gestures(plan).entries()) {
      const map = survey(plan, touches), stream = runs(plan, map, 12 + i * 5);
      kit.stamps.fill([...touches, ...stream.lines].flat());
      blend(gl.MIN, gl.MAX);
      into(spare[2], 0, [1, 1, 1, 0]);
      use(kit.stamp, { uStage: stage, uFilm: 0 });
      kit.stamps.draw();
      blend(gl.FUNC_ADD);
      into(spare[3], 0, [0, 0, 0, 1]);
      use(kit.stamp, { uStage: stage, uFilm: 1 });
      kit.stamps.draw();
      gl.blendFunc(gl.ONE, gl.ONE);
      use(kit.rim, { uWipe: spare[2], uStage: stage });
      cover();
      blend(0);
      into(next.wipes[i]);
      use(kit.fold, { uWipe: spare[2], uFilm: spare[3] });
      cover();
      finish(next.wipes[i]);
      if (await stale()) return;
      next.rims[i] = map.rim;
      next.water[i] = sprinkle(plan, touches, map, stream, 40 + i * 9);
      if (await stale()) return;
    }
    into(next.touch, 0, [0, 0, 0, 0]);
    drop([...spare, ...Object.values(picture || {})]);
    picture = next;
    size = plan;
    canvas.width = Math.round(W);
    canvas.height = Math.round(H);
    live = [];
    trails = [];
    wet = 0;
    draw();
    ready();
    loop.queue();
  }

  // ---- drops that move ----
  function add(x, y, r, falls = 0) {
    if (live.length >= LIVE) live.splice(live.findIndex(drop => !drop.falls), 1);
    const shape = falls ? 12 + Math.floor(chance() * 4) : Math.floor(chance() * 10);
    live.push({ x, y, r, falls, speed: 0, age: 0, way: 0, rest: falls ? .2 + chance() : 0, until: 7 + 6 * chance(), shape: shape + (chance() < .5 ? .5 : 0), next: 8 + 14 * chance(), sway: chance() * 6 });
  }
  function flow(step) {
    const falling = live.filter(drop => drop.falls), most = clamp(size.wide / 170, 3, 8);
    spring -= step;
    if (spring < 0) {
      spring = 1.6 + 2.6 * chance();
      const second = state.second >= .5 ? 1 : 0, rim = picture.rims[second].filter(([, , time]) => time * .73 + .1 < state.pass);
      if (falling.length < most * .6 && rim.length && state.fog < .2) {
        const [x, y] = rim[Math.floor(chance() * rim.length)];
        add(x, y, 3.2 + 2.4 * chance(), 1);
      }
    }
    for (const drop of live) {
      drop.age += step;
      if (!drop.falls) continue;
      if (drop.rest > 0) { drop.rest -= step; drop.speed *= Math.exp(-step * 9); }
      else {
        const pull = clamp((drop.r - 1.7) * 24, 6, 120) * (.55 + .45 * Math.sin(drop.age * 1.7 + drop.sway));
        drop.speed += (pull - drop.speed) * Math.min(1, step * 2.6);
        if (chance() < step * .45) drop.rest = .5 + 2.4 * chance() ** 2;
      }
      const fall = drop.speed * step, y = drop.y;
      drop.y += fall;
      drop.x += Math.sin(drop.y * .045 + drop.sway) * fall * .07;
      drop.next -= fall;
      for (let at = 0; at < fall; at += drop.r * .35) trails.push([drop.x, y + at - drop.r * .5, Math.PI / 2, drop.r * .85, 0, (drop.way + at) / drop.r, 1.3, drop.sway]);
      drop.way += fall;
      if (drop.next < 0) {
        drop.next = 9 + 22 * chance();
        const r = .5 + 1.1 * chance() ** 2;
        add(drop.x + (chance() - .5) * drop.r * .7, drop.y - drop.r * 1.6, r);
        drop.r = Math.cbrt(Math.max(1, drop.r ** 3 - r ** 3 * 1.8));
      }
      for (const other of live) {
        if (other === drop || other.gone || other.age < .6 || Math.abs(other.x - drop.x) > drop.r + other.r || Math.abs(other.y - drop.y) > drop.r + other.r) continue;
        other.gone = true;
        drop.r = Math.min(7.5, Math.cbrt(drop.r ** 3 + other.r ** 3));
        drop.rest = Math.min(drop.rest, .1);
      }
      if (drop.r < 2) Object.assign(drop, { falls: 0, age: 2, shape: drop.shape - 6 });
    }
    live = live.filter(drop => !drop.gone && drop.y < size.high + 20 && (drop.falls || drop.age < drop.until));
  }

  // ---- the visitor's hand ----
  const fingers = new Map();
  function touch(x, y, id, half) {
    if (!picture) return;
    const last = fingers.get(id);
    if (!last) {
      const seed = 100 + chance() * 50;
      fingers.set(id, { x, y, far: 0, seed, bead: 0, angle: 0, line: .3 });
      // A tap leaves a print.
      if (id !== 'mouse') trails.push([x, y, 0, half * .8, 0, 0, .3, seed]);
      return loop.queue();
    }
    const dx = x - last.x, dy = y - last.y, far = Math.hypot(dx, dy);
    if (far < 2) return;
    const angle = Math.atan2(dy, dx), turn = last.far ? Math.atan2(Math.sin(angle - last.angle), Math.cos(angle - last.angle)) : 0;
    const start = last.far ? last.angle : angle, count = Math.ceil(far / (half * .14));
    for (let i = 1; i <= count; i++) {
      const t = i / count;
      trails.push([last.x + dx * t, last.y + dy * t, start + turn * t, half, 0, (last.far + far * t) / half, .3, last.seed]);
    }
    for (const drop of live) if (Math.hypot(drop.x - x, drop.y - y) < half * .8) drop.gone = true;
    // The hand pushes water to its lower side.
    for (last.bead -= far; last.bead < 0; last.bead += 7 + 9 * chance()) {
      const t = chance(), side = Math.cos(angle) >= 0 ? 1 : -1, v = half * (.93 + .16 * chance());
      const away = Math.abs(Math.sin(angle)) > .8 && chance() < .5 ? -side : side;
      const r = chance() < .16 ? 2.6 + 1.8 * chance() : .8 + 1.5 * chance();
      add(last.x + dx * t - Math.sin(angle) * v * away, last.y + dy * t + Math.cos(angle) * v * away + 1.5, r, r > 3.2 && live.filter(drop => drop.falls).length < clamp(size.wide / 110, 4, 9) ? 1 : 0);
    }
    // And leaves short lines of beads behind.
    for (let way = 0, v = 0; way < far; way += 3) {
      if (chance() < .12) v = last.line = (chance() * 2 - 1) * .8;
      else v = last.line;
      if (chance() < .3) add(last.x + dx * way / far - Math.sin(angle) * v * half, last.y + dy * way / far + Math.cos(angle) * v * half + chance() * 2 - 1, .4 + .8 * chance() ** 2);
    }
    Object.assign(last, { x, y, angle, far: last.far + far });
    loop.queue();
  }

  // ---- every frame ----
  function draw() {
    const { wide, high, dpr, quiet } = size, second = state.second >= .5 ? 1 : 0;
    if (trails.length) {
      kit.stamps.fill(trails.flat(), gl.DYNAMIC_DRAW);
      into(picture.touch);
      // Red keeps the clear glass, green the water left on it, blue whether a hand has been there or only a drop.
      for (const film of [-1, 2]) {
        gl.colorMask(film < 0, film > 0, film < 0, false);
        blend(film < 0 ? gl.MAX : gl.FUNC_ADD);
        use(kit.stamp, { uStage: [wide, high], uFilm: film });
        kit.stamps.draw();
      }
      gl.colorMask(true, true, true, true);
      trails = [];
      wet = HOLD;
    }
    const areas = new Float32Array(12).fill(-9999);
    quiet.slice(0, 3).forEach((box, i) => areas.set(box, i * 4));
    const values = {
      uScene: picture.scene, uSoft: picture.soft, uGlow: picture.glow, uWipe: picture.wipes[second], uTouch: picture.touch, uIce: picture.ice, uDew: kit.dewMap, uDrops: kit.drops,
      uStage: [wide, high], uDpr: dpr, uPass: state.pass, uFog: state.fog, uSecond: state.second, uGrow: state.grow, uQuiet: areas, uLevels: picture.scene.mips - 1,
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    blend(0);
    use(kit.glass, values);
    cover();
    if (picture.poured !== second) {
      kit.still.fill(picture.water[second]);
      picture.poured = second;
    }
    blend(gl.FUNC_ADD);
    use(kit.water, values);
    kit.still.draw();
    if (live.length) {
      const list = [];
      for (const drop of live) {
        const swell = Math.min(1, .35 + drop.age * 2.2), fade = drop.falls ? 1 : clamp((drop.until - drop.age) / 1.5);
        list.push(drop.x, drop.y, drop.r * swell, drop.shape, 3, fade, 1 + Math.min(.5, drop.speed * .006), 0);
      }
      kit.moving.fill(list, gl.DYNAMIC_DRAW).draw();
    }
    blend(0);
    dirty = false;
    waited = 0;
  }
  function fade(step) {
    // The fog closes in a little on every frame. Eight bits only hold whole steps, so the rest is carried over.
    if (wet <= 0) return;
    wet -= step;
    owed += step * 255 / HOLD;
    const whole = Math.floor(owed);
    if (!whole) return;
    owed -= whole;
    into(picture.touch);
    gl.enable(gl.BLEND);
    gl.blendEquation(gl.FUNC_REVERSE_SUBTRACT);
    gl.blendFunc(gl.ONE, gl.ONE);
    use(kit.flat, { uTone: [whole / 255, 0, whole / 255, 0] });
    cover();
    blend(0);
  }

  const loop = createLoop(canvas, step => {
    if (broken || !picture) return false;
    waited += step;
    const busy = dirty || trails.length;
    // Slow drops look the same at half the rate, and the phone stays cool.
    if (!busy && waited < .030) return true;
    flow(waited);
    fade(waited);
    draw();
    return true;
  });

  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    broken = true;
    lost();
  });
  // If it does not come back, the still glass simply stays.
  canvas.addEventListener('webglcontextrestored', () => {
    picture = null;
    broken = false;
    prepare().then(() => wanted && compose()).catch(lost);
  });

  await prepare();
  return {
    resize(next) {
      wanted = next;
      if (kit.done && !broken) compose().catch(lost);
    },
    set(next) {
      if (Object.keys(next).every(name => state[name] === next[name])) return;
      Object.assign(state, next);
      dirty = true;
      loop.queue();
    },
    touch,
    lift: id => fingers.delete(id),
    run: on => loop.run(on),
  };
}
