// The sliding bar: a drink comes down the rails, stops in the ring, and leaves past the visitor.
// The finished pictures are the source. With a drink at rest the drawing equals their sum.
// 1 unit is 10 cm. Page coordinates start at the vanishing point, y runs down, 1 is the foot of a standing drink.
import { clamp, createLoop, ease, refused } from './voyage.js';

// Where each picture lies and which frames it holds. The camera itself (6.2 away, 1.6 up, .25 aside) also stands as plain
// numbers in the shader below and in cooler.css.
const BAR = {"hc": 1.6, "rest": 6.2, "x0": 0.25, "plates": {"tall": {"view": [-1.15, -0.75, 0.8, 2.4], "px": [1248, 2016]}, "wide": {"view": [-2.8, -0.75, 2.0, 1.9], "px": [2688, 1484]}}, "glass": {"body": [-0.33, -1.06, 0.33, 0.08], "floor": [-0.9, -1.12, 0.9, 1.12], "run": [-0.55, -1.06, 0.55, 1.0], "atlas": [1228, 1477], "frames": [[0.103, 67, 1163, 51, 95], [0.1162, 3, 1163, 58, 108], [0.13109, 547, 1130, 65, 122], [0.14789, 971, 1114, 73, 137], [0.16684, 455, 1130, 83, 155], [0.18822, 355, 1130, 93, 174], [0.21235, 859, 1114, 105, 197], [0.23956, 227, 1040, 119, 222], [0.27026, 1051, 917, 134, 251], [0.30489, 227, 751, 151, 283], [0.34397, 1051, 592, 170, 319], [0.38805, 659, 1114, 192, 360], [0.43777, 3, 751, 217, 406], [0.49388, 407, 666, 244, 458], [0.55717, 767, 592, 276, 516], [0.62857, 767, 3, 311, 583], [0.70912, 407, 3, 351, 657], [0.8, 3, 3, 396, 742]]}, "can": {"body": [-0.33, -1.06, 0.33, 0.08], "floor": [-0.9, -1.12, 0.9, 1.12], "run": [-0.55, -1.06, 0.55, 1.0], "atlas": [1228, 1477], "frames": [[0.103, 67, 1163, 51, 95], [0.1162, 3, 1163, 58, 108], [0.13109, 547, 1130, 65, 122], [0.14789, 971, 1114, 73, 137], [0.16684, 455, 1130, 83, 155], [0.18822, 355, 1130, 93, 174], [0.21235, 859, 1114, 105, 197], [0.23956, 227, 1040, 119, 222], [0.27026, 1051, 917, 134, 251], [0.30489, 227, 751, 151, 283], [0.34397, 1051, 592, 170, 319], [0.38805, 659, 1114, 192, 360], [0.43777, 3, 751, 217, 406], [0.49388, 407, 666, 244, 458], [0.55717, 767, 592, 276, 516], [0.62857, 767, 3, 311, 583], [0.70912, 407, 3, 351, 657], [0.8, 3, 3, 396, 742]]}};
// How the first drink fills its glass: half its width, its lowest point, its surface, the rim of the glass.
const [WIDTH, BOTTOM, SURFACE, RIM] = [.225, .085, .625, .91];
const float = n => n.toFixed(5);    // the drawing program takes no whole numbers
const FILES = {
  tall: ['./assets/cooler-bar-tall.webp', './assets/cooler-cold-tall.webp'],
  wide: ['./assets/cooler-bar-wide.webp', './assets/cooler-cold-wide.webp'],
  glass: ['./assets/cooler-glass.webp', './assets/cooler-glass-floor.webp', './assets/cooler-glass-glow.webp', './assets/cooler-glass-run.webp'],
  can: ['./assets/cooler-can.webp', './assets/cooler-can-floor.webp', './assets/cooler-can-glow.webp', './assets/cooler-can-run.webp'],
};
// Loads a group of pictures once and keeps them at hand, in case the graphics context gets lost.
const pictures = {};
const load = name => pictures[name] ||= Promise.all(FILES[name].map(async source => {
  const image = new Image();
  image.src = source;
  await image.decode();
  return image;
})).catch(error => { delete pictures[name]; throw error; });
// What the first drink needs, long before the scene asks for it.
export const travel = tall => [tall ? 'tall' : 'wide', 'glass'].forEach(name => load(name).catch(() => {}));

const SAMPLERS = ['uBar', 'uCold', 'uNoise', 'uBody0', 'uFloor0', 'uGlow0', 'uRun0', 'uBody1', 'uFloor1', 'uGlow1', 'uRun1'];

const vertex = `#version 300 es
in vec2 aPoint;
void main() { gl_Position = vec4(aPoint, 0., 1.); }`;
// Drawn once at the start: clouds that repeat without a seam. Red is torn into wisps, the others stay soft.
const cloudShader = `#version 300 es
precision highp float;
out vec4 color;
vec4 dice(vec2 p, float cells) {
  vec4 v = fract(mod(p, cells).xyxy * vec4(.1031, .1030, .0973, .1099) + cells * .0137);
  v += dot(v, v.wzxy + 33.33);
  return fract((v.xxyz + v.yzzw) * v.zywx);
}
vec4 cloud(vec2 p) {
  vec4 sum = vec4(0.);
  for (float cells = 4., share = .55; cells < 100.; cells *= 2., share *= .5) {
    vec2 i = floor(p * cells), f = p * cells - i;
    f = f * f * f * (f * (f * 6. - 15.) + 10.);
    sum += share * mix(mix(dice(i, cells), dice(i + vec2(1., 0.), cells), f.x), mix(dice(i + vec2(0., 1.), cells), dice(i + 1., cells), f.x), f.y);
  }
  return sum;
}
void main() {
  vec2 p = gl_FragCoord.xy / 512.;
  vec4 a = cloud(p), b = cloud(p + (a.xy - .5) * .5), c = cloud(p + (b.zw - .5) * .7);
  float thread = 1. - abs(c.x * 2. - 1.) * 3.;
  color = vec4(clamp(vec4(.55 * c.y + .45 * c.y * thread + .1, a.yzw * 1.4 - .2), 0., 1.));
}`;
// Cold air around the foot: a thin sheet rolls away over the wood and tears. It is looked through in slices, so it has a
// height. First what lies behind the drink, then what lies in front of it. Soft as it is, a third of the pixels each way
// shows all of it. The roots are kept, so that the faintest wisps have enough steps.
const FOG = 3;
const mistShader = `#version 300 es
precision highp float;
uniform sampler2D uNoise;
uniform vec4 uStage;                  // page coordinates: corner and size of a pixel of this layer
uniform vec2 uEye, uAir;              // step of the eye, how much mist and how bright the ring is
uniform float uTime;
layout(location = 0) out vec4 behind;
layout(location = 1) out vec4 before;
const float SLICES = 24.;
void main() {
  vec2 q = uStage.xy + gl_FragCoord.xy * uStage.zw;
  vec3 back = vec3(0.), front = vec3(0.);
  if (abs(q.y - 1.03) < .42 && abs(q.x - .156) < 1.35) {
    vec4 wisp = textureLod(uNoise, q * vec2(.5, 1.1) + uTime * vec2(-.008, -.011), .8);
    float grain = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(.06711056, .00583715))) + uTime * 37.08);
    for (float i = grain; i < SLICES; i++) {
      float share = i / SLICES, thick = sqrt(share), z = .46 * share * thick, d = 6.2 * (1. + uEye.y - z / 1.6) / q.y;
      vec2 at = vec2((q.x * d / 6.2 - uEye.x) * 1.6 - .25, 6.2 - d);
      float r = length(at), way = log(r) * .3183;
      if (r > 2.3 || r < .1) continue;
      // Round the foot and outward: this way the pattern grows as it drifts.
      vec2 flow = vec2(atan(at.x, at.y) * .3183 + way * .3 + uTime * .004, way - uTime * .04 - z * .2) + (wisp.gb - .5) * .12;
      float puff = textureLod(uNoise, flow, 2.5).g, thin = exp(-1.1 * max(r - .3, 0.));
      float high = .46 * thin * smoothstep(.55 - .5 * thin, .85 - .2 * thin, puff + (wisp.r - .5) * .4);
      float air = smoothstep(0., .2, high - z) * (1. - smoothstep(1., 2.3, r)) * smoothstep(.1, .3, r) * thick;
      // The can stands between the coolers and the mist before it. The lit ring warms what lies on it.
      float shade = at.y > 0. ? 1. - .55 * (1. - smoothstep(.1, .5, abs(at.x))) : 1.;
      vec3 light = vec3(.56, .76, 1.) * shade + vec3(1., .58, .28) * uAir.y * .7 * exp(-55. * (r - .72) * (r - .72) - z * 8.);
      if (at.y > 0.) front += light * air;
      else back += light * air;
    }
    back *= uAir.x * 2.1 / SLICES * (.5 + wisp.r);
    front *= uAir.x * 2.1 / SLICES * (.5 + wisp.b);
  }
  behind = vec4(sqrt(back), 1.);
  before = vec4(sqrt(front), 1.);
}`;
const fragment = `#version 300 es
precision highp float;
uniform sampler2D ${SAMPLERS.join(', ')}, uBehind, uBefore;
uniform vec4 uStage, uView;           // page coordinates: corner and size of a pixel, edges of the picture
uniform vec4 uBodyBox[2], uFloorBox[2], uRunBox[2];
uniform vec3 uFrom[2], uTo[2];        // foot and size of a drink when the shutter opens and closes
uniform vec4 uFar[2], uNear[2];       // the two neighbouring frames: scale and place in their picture
uniform vec4 uShare[2];               // of the nearer frame, of the pictures at rest, of the floor, of everything
uniform vec4 uSoft[2];                // detail to read: frames, body, floor. Then the lens blur
uniform vec4 uLean[2];                // liquid forward and sideways, rocking, light of the ring
uniform vec4 uLight;                  // coolers on, second drink, mist, life
uniform float uLit;                   // for how many seconds the first drink has stood in the lit ring
uniform vec4 uNative[2];              // size of the drink in both frames, detail of the plate under frames and floor
uniform vec4 uReach[2], uShape[2];    // outside of these edges nothing of a drink can be seen: with its mirror image, and alone
uniform vec2 uEye, uPlate;            // step of the eye, detail of the plates
uniform float uCall;                  // how near the light on the rails is
uniform bool uFilm;                   // something is wet
uniform float uTime, uSide, uWet[48]; // the bend of the way out, how wet the lane is
const vec2 FOOT = vec2(${float(BAR.x0 / BAR.hc)}, 1.);
out vec4 color;

bool beyond(vec2 p, vec4 edges) { return p.x < edges.x || p.y < edges.y || p.x > edges.z || p.y > edges.w; }
bool within(vec2 p, vec4 box, out vec2 at) {
  at = (p - box.xy) / (box.zw - box.xy);
  return at == clamp(at, 0., 1.);
}

// The inside of the glass leans, most at the surface, and the glass stands still. The mirror image follows.
vec2 lean(vec2 w, vec4 by) {
  float high = abs(w.y), side = w.x / ${float(WIDTH)};
  float much = smoothstep(${float(BOTTOM)}, ${float(SURFACE)}, high) * (1. - smoothstep(${float(SURFACE + .1)}, ${float(RIM)}, high)) * (1. - smoothstep(.95, 1.08, abs(side)));
  w.y -= sign(w.y) * much * (by.x * max(1. - side * side, 0.) + by.y * side);
  w.x -= by.z * high;
  return w;
}

vec3 plate(vec2 p, float detail, vec2 share) {
  vec2 at = (p - uView.xy) / (uView.zw - uView.xy);
  if (at != clamp(at, 0., 1.)) return vec3(.043, .016, .008);
  return min(textureLod(uBar, at, uPlate.x + detail).rgb * share.x + textureLod(uCold, at, uPlate.y + detail).rgb * share.y, 1.);
}
// Every picture of a drink brings the piece of bar around it. Away from its own place only what
// the drink does to the bar may move: its mirror image and its shadow, not the brass under them.
vec4 trace(sampler2D picture, vec4 map, float detail, vec2 from, vec2 own, vec2 look) {
  vec4 cut = textureLod(picture, (from / own.x - FOOT) * map.xy + map.zw, detail);
  vec3 there = plate(from, own.y, look), full = cut.rgb + there * (1. - cut.a);
  vec3 need = max((full - there) / max(1. - there, .05), (there - full) / max(there, .08));
  float much = clamp(max(max(need.r, need.g), max(need.b, smoothstep(.9, 1., cut.a))), 0., 1.);
  return vec4(full - there * (1. - much), much);
}
vec3 moved(sampler2D picture, vec4 map, float detail, vec2 w, vec2 own, vec2 look, float blur, vec3 here) {
  // One pixel of the picture. The drink itself is drawn later and often out of focus, so its sharp foot must not show here.
  float pixel = exp2(max(detail, 0.)) / (map.x * float(textureSize(picture, 0).x)), side = abs(w.x);
  float column = 1. - smoothstep(.22, .27, side - 2. * pixel);
  float gone = max(smoothstep(.24, .36, side), 1. - smoothstep(mix(-.3, -.03 - 2. * blur, column), mix(-.06, 0., column), w.y));
  if (gone >= 1.) return here;
  w.y = max(w.y, .052 * own.x * sqrt(max(1. - side * side * 21., 0.)) + 2. * pixel - .5 * (1. - column));
  vec2 from = (FOOT + w) * own.x, off = vec2(from.x / from.y * 1.6 - .25, 6.2 / from.y - 6.2);
  float r = length(off), zone = from.y > .5 ? 1. - smoothstep(.16, .2, abs(r - .77)) : 0.;
  vec4 c;
  if (zone > 0.) {
    // Cut out over the brass ring: the wood on both sides of it knows better.
    vec2 y = 6.2 / (6.2 + sign(off.y) * sqrt(max(vec2(.3249, .9409) - off.x * off.x, 0.)));
    c = trace(picture, map, detail + 1.5 * zone, vec2(from.x, y.y), own, look);
    float inner = (1. - smoothstep(.57, .97, r)) * (1. - smoothstep(.36, .54, abs(off.x)));
    if (inner > 0.) c = mix(c, trace(picture, map, detail + 1.5 * zone, vec2(from.x, y.x), own, look), inner);
  } else c = trace(picture, map, detail, from, own, look);
  return mix(c.rgb + here * (1. - c.a), here, gone);
}

// The can turns on its way, and the eye sees it less and less from above. Every picture of it is read where its label
// is now, so two neighbours never show the same word twice.
vec2 turned(vec2 w, float size, float now) {
  float front = sqrt(max(1. - w.x * w.x / .0339, 0.));
  w.x += .1284 * front * (pow(max(1. - now, 0.), 1.6) - pow(max(1. - size, 0.), 1.6));
  w.y += smoothstep(0., .12, -w.y) * (w.y + 1.) * .0475 * front * (size - now);
  return w;
}

vec3 drink(int n, sampler2D body, sampler2D under, sampler2D run, vec2 q, vec2 p, vec2 dice, vec2 look, vec3 here, out float solid) {
  vec4 share = uShare[n], soft = uSoft[n];
  solid = 0.;
  if (share.w <= 0. || beyond(q, uReach[n])) return here;
  vec2 on, w = lean((q - .5 * (uFrom[n].xy + uTo[n].xy)) * 2. / (uFrom[n].z + uTo[n].z), uLean[n]);
  // First what it does to the bar.
  vec3 far = here, rest = here;
  float blur = soft.w / uTo[n].z, rough = max(soft.x, 0.) + 1.5 * smoothstep(.2, .6, uTo[n].z);
  if (share.y < 1. && within(w, uRunBox[n], on)) {
    far = moved(run, uFar[n], rough, w, uNative[n].xz, look, blur, here);
    if (share.x > 0.) far = mix(far, moved(run, uNear[n], rough, w, uNative[n].yz, look, blur, here), share.x);
  }
  if (share.y > 0. && within(w, uFloorBox[n], on)) {
    vec2 size = 1. / (uFloorBox[n].zw - uFloorBox[n].xy), own = vec2(1., uNative[n].w);
    vec4 map = vec4(size, -uFloorBox[n].xy * size);
    float away = smoothstep(.002, .012, distance(p, FOOT + w) + .5 * abs(uTo[n].z - 1.));
    if (away < 1.) {
      vec4 cut = trace(under, map, soft.z, FOOT + w, own, look);
      rest = cut.rgb + here * (1. - cut.a);
    }
    if (away > 0.) rest = mix(rest, moved(under, map, soft.z, w, own, look, blur, here), away);
    rest = mix(here, rest, share.z);
  }
  vec3 c = mix(here, mix(far, rest, share.y), share.w);
  if (beyond(q, uShape[n])) return c;
  // Then the drink itself, several times while the shutter is open.
  bool still = uFrom[n] == uTo[n] && soft.w <= 0.;
  int looks = still ? 1 : 8;
  vec4 sum = vec4(0.);
  for (int i = 0; i < looks; i++) {
    vec3 at = mix(uFrom[n], uTo[n], (float(i) + dice.x) / 8.);
    float turn = (float(i) + dice.y) * 2.4;
    vec2 lens = soft.w * sqrt((mod(float(i) * 5., 8.) + .5) / 8.) * vec2(cos(turn), sin(turn));
    w = lean((q + lens - at.xy) / at.z, uLean[n]);
    // The picture at rest has the outline. The front of the foot is rounder in the near and flatter in the distance.
    vec2 now = vec2(w.x, w.y > 0. ? w.y / at.z : w.y);
    if (!within(n == 1 ? turned(now, 1., uTo[n].z) : now, uBodyBox[n], on)) continue;
    vec4 cut = textureLod(body, on, soft.y);
    if (share.y < 1.) {
      vec2 wa = n == 1 ? turned(w, uNative[n].x, uTo[n].z) : w, wb = n == 1 ? turned(w, uNative[n].y, uTo[n].z) : w;
      vec4 a = textureLod(run, wa * uFar[n].xy + uFar[n].zw, soft.x), b = share.x > 0. ? textureLod(run, wb * uNear[n].xy + uNear[n].zw, soft.x) : a;
      cut = mix(mix(a, b, share.x) * cut.a, cut, share.y);
    }
    sum += cut;
  }
  sum *= share.w / float(looks);
  if (n == 0 && uLight.w > 0. && sum.a > 0.) {
    // A slow glint wanders through the ice.
    float ice = smoothstep(${float(SURFACE - .03)}, ${float(SURFACE + .04)}, -w.y) * (1. - smoothstep(${float(RIM - .06)}, ${float(RIM)}, -w.y));
    sum.rgb += sum.rgb * sum.rgb * ice * uLight.w * .7 * smoothstep(.5, .8, textureLod(uNoise, w * 1.6 + uTime * vec2(.017, .023), 1.).b) * (sum.a - sum.rgb);
  }
  if (n == 0 && uLit > 0. && sum.a > 0.) {
    // The ring goes on under the drink, and its light climbs through it once.
    float high = -w.y, t = uLit, band = (high - .04 - .95 * t) / .16, under = (exp(-band * band) + .5 * smoothstep(.95 * t, 0., high)) * exp(-2.6 * t) * smoothstep(0., .16, t);
    sum.rgb += sum.rgb * vec3(1., .80, .52) * 1.7 * under * (sum.a - sum.rgb) * (1. - smoothstep(.66, .80, high));
  }
  solid = sum.a;
  return c * (1. - sum.a) + sum.rgb;
}
vec3 ring(int n, sampler2D glow, vec2 p) {
  vec2 on;
  return uLean[n].w > 0. && within(p - FOOT, uFloorBox[n], on) ? textureLod(glow, on, 0.).rgb * uLean[n].w : vec3(0.);
}

// The coolers come on door by door, first the one behind the rails. Some starters flicker before they catch.
float lamp(float door) {
  float turn = 2. * abs(door - 3.) - step(door, 2.5), since = uLight.x - .055 * turn, odd = step(.5, fract(turn * .37 + .55));
  return smoothstep(0., .03, since) * (.8 - .65 * odd * smoothstep(.045, .06, since) * (1. - smoothstep(.10, .12, since))) + .2 * smoothstep(.12, .3, since);
}
float doors(vec2 p) {
  float at = clamp((p.x + 1.03) / .3083, .5, 5.5), edge = floor(at + .5), wide = mix(.12, .5, smoothstep(.2, .55, abs(p.y + .05) + .1));
  return mix(lamp(edge - 1.), lamp(edge), smoothstep(-wide, wide, at - edge));
}

// A step of the eye moves near things more than far ones. Finds the point of the picture that is seen here.
vec2 seen(vec2 q) {
  if (uEye == vec2(0.)) return q;
  float y = q.y / (1. + uEye.y), side = abs(q.x - uEye.x * y);
  // Beside and behind the bar: the cooler far away, the shelves on the right, the lamps above.
  float room = max(.055, max(.1135 * q.x, -.32 * q.y * (1. - smoothstep(.15, .3, abs(q.x + .05 * q.y)))));
  // Over the edge of the bar one passes into the other, so the picture never tears.
  return q - uEye * mix(room, y, y > .0596 ? 1. - smoothstep(-.01, .07, side - 2.94 * y) : 0.);
}

// A wet foot leaves thin streaks on the wood. They catch more light than the varnish, and dry in patches.
vec3 film(vec2 p, vec3 c, vec2 look) {
  float cell = log(max(p.y, .001) / .13) * 15.;
  if (cell < 0. || cell >= 47.) return c;
  int i = int(cell);
  float wet = mix(uWet[i], uWet[i + 1], fract(cell)), u = 6.2 - 6.2 / p.y;
  float x = p.x / p.y * 1.6 - .25 - (u > 0. ? uSide * (length(vec2(u, .8)) - .8) : 0.), side = abs(x);
  if (wet < .01 || side > .3) return c;
  float detail = max(0., log2(317. * uStage.z / (p.y * p.y)));
  vec4 streak = textureLod(uNoise, vec2(x * 1.7, u * .035), max(0., detail - 1.5)), spot = textureLod(uNoise, vec2(x * .9 + .4, u * .13), detail);
  // The foot is a ring, so most of the water lies on both sides of the track.
  float much = (1. - smoothstep(.23, .3, side)) * (.35 + .65 * smoothstep(.08, .2, side)) * smoothstep(.4, .75, streak.g) * smoothstep(1. - wet, 1.35 - wet, spot.b + .2) * min(wet * 1.4, 1.) * smoothstep(.15, .5, p.y);
  vec2 up = vec2(p.x + (spot.a - .5) * .05, (spot.r - .5) * .1 - p.y * .6);
  return min(c + much * (c * .7 + (up.y > uView.y ? plate(up, 2.5, look) * .1 : vec3(0.))), 1.);
}

void main() {
  vec2 q = uStage.xy + gl_FragCoord.xy * uStage.zw, p = seen(q), look = mix(vec2(1.), vec2(.92, 1.25), uLight.y);
  vec3 c = plate(p, 0., uLight.x < 1. ? vec2(look.x, look.y * doors(p)) : look);
  // The lamps tremble in the varnish, by a hair.
  if (uLight.w > 0. && p.y > .06) c *= 1. + .12 * uLight.w * smoothstep(.06, .4, p.y) * (textureLod(uNoise, p * vec2(1.3, .5) + uTime * vec2(.012, -.017), 2.).b - .5);
  if (uFilm) c = film(p, c, look);
  // A light runs down the brass rails ahead of the drink.
  if (uCall > 0. && p.y > .06 && p.y < .92) {
    float beside = abs(abs(p.x / p.y * 1.6 - .25) - .565), behind = log(p.y / min(uCall, 1.));
    float tail = (behind > 0. ? exp(-behind * behind * 500.) : exp(behind * 3.2)) * (1. - smoothstep(1., 1.9, uCall)) * (1. - smoothstep(.87, .9, p.y)) * smoothstep(.06, .1, p.y);
    c = min(c + vec3(1., .67, .32) * tail * (.75 * (1. - smoothstep(.018, .05, beside)) + .16 * exp(-beside * 12.)), 1.);
  }

  // Another grain in every frame, so the eye sees none.
  vec2 dice = fract(52.9829189 * fract(vec2(dot(gl_FragCoord.xy, vec2(.06711056, .00583715)), dot(gl_FragCoord.xy, vec2(.00583715, .06711056)))) + uTime * 37.08);
  float solid, more;
  vec3 back = vec3(0.), front = back;
  if (uLight.z > 0.) {
    vec2 at = gl_FragCoord.xy / vec2(textureSize(uBehind, 0) * ${FOG});
    back = textureLod(uBehind, at, 0.).rgb;
    front = textureLod(uBefore, at, 0.).rgb;
    back *= back;
    front *= front;
  }
  // The can is always the one farther away.
  c = drink(1, uBody1, uFloor1, uRun1, q, p, dice, vec2(.92, 1.25), c, solid);
  c = min(c + ring(1, uGlow1, p), 1.);
  c += (back * (1. - solid) + front) * (1. - c);
  c = drink(0, uBody0, uFloor0, uRun0, q, p, dice, vec2(1.), c, more);
  c = min(c + ring(0, uGlow0, p), 1.);

  // Dark gradients would show steps without a little noise.
  vec2 noise = fract(sin(vec2(dot(gl_FragCoord.xy, vec2(12.9898, 78.233)), dot(gl_FragCoord.xy, vec2(39.346, 11.135)))) * 43758.5453);
  color = vec4(c + (noise.x + noise.y - 1.) / 255., 1.);
}`;

const STEP = 1 / 240;                 // seconds of one step of the movement
// For both drinks: how far from the ring each sets off and how long it takes. The first one shows the length of the bar,
// the second one comes from nearby and quickly, because by then the visitor is already scrolling on.
const FROM = [38, 16], TIME = [1.3, .65];
const DRAG = FROM.map((from, i) => 2 * from / TIME[i] ** 2);    // so this is what friction takes from its speed every second
const OUT = 4.1, BACK = .75;          // where it is past the visitor, and how long it takes back from there
const PUSH = 140, CRUISE = 14;        // the hand that sends it on: its strength, well above DRAG, and how fast it gets
const HALT = 240;                     // and the hand that stops a drink nobody waits for any more

export async function startBar({ canvas, tall, wanted, pause, lost, ready }) {
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'low-power' });
  if (!gl) return null;
  const wet = new Float32Array(48), light = { coolers: 0, second: 0, mist: 0, life: 0 };
  const eye = { x: 0, y: 0, goalX: 0, goalY: 0, speed: 0 };
  const drinks = ['glass', 'can'].map(name => {
    const { run, frames } = BAR[name];
    // Pixels per unit of the frames, from all of them, because every one is rounded.
    const fine = frames.reduce((sum, f) => sum + f[3] + f[4], 0) / frames.reduce((sum, f) => sum + f[0] * (run[2] - run[0] + run[3] - run[1]), 0);
    return { name, fine, here: false };
  });
  let at = {}, fog = null, textures = [], broad = [], due = [], stage = null, shape = '', side = .3, unit = 1;
  let want = 0, before = 0, drawn = 0, owed = 0, time = 0;
  let call = 9, lead = 1;              // seconds since a drink set off, and how long the light ahead of it takes to the ring
  let share = 1, gap = 0, late = 0;    // how many pixels a slow device gets, seconds between two pictures, how long it has been behind
  let on = false, awake = false, shown = false, queued = false, resting = false, final = 0;

  function compile(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    return shader;
  }
  async function link(source) {
    const program = gl.createProgram(), parts = [compile(gl.VERTEX_SHADER, vertex), compile(gl.FRAGMENT_SHADER, source)];
    parts.forEach(part => gl.attachShader(program, part));
    gl.bindAttribLocation(program, 0, 'aPoint');
    gl.linkProgram(program);
    // Browsers that can, translate beside the page. Asking too early would hold up the scrolling.
    const parallel = gl.getExtension('KHR_parallel_shader_compile');
    while (parallel && !gl.isContextLost() && !gl.getProgramParameter(program, parallel.COMPLETION_STATUS_KHR)) await new Promise(done => setTimeout(done, 30));
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(parts[1]) || gl.getProgramInfoLog(program));
    parts.forEach(part => gl.deleteShader(part));
    gl.useProgram(program);
    return program;
  }
  // Until a picture is here, an empty one of the same kind takes its place: its sides are no powers of two either. In
  // WebKit another kind of picture means that the program is translated once more, in the middle of the scene.
  const EMPTY = 3;
  function texture(slot, image, size = EMPTY) {
    gl.deleteTexture(textures[slot] || null);
    gl.activeTexture(gl.TEXTURE0 + slot);
    gl.bindTexture(gl.TEXTURE_2D, textures[slot] = gl.createTexture());
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (image) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, size, size, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    if (image && refused(gl)) return false;
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, size > EMPTY ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    broad[slot] = image?.naturalWidth || size;
    return true;
  }
  async function prepare() {
    const clouds = await link(cloudShader), air = await link(mistShader), program = await link(fragment);
    // From here on the page is held up, and by now somebody may be swiping.
    await pause();
    const buffer = gl.createBuffer(), frame = gl.createFramebuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    SAMPLERS.forEach((name, slot) => texture(slot, null, name === 'uNoise' ? 512 : EMPTY));
    gl.useProgram(clouds);
    gl.bindFramebuffer(gl.FRAMEBUFFER, frame);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures[2], 0);
    gl.viewport(0, 0, 512, 512);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.deleteFramebuffer(frame);
    gl.deleteProgram(clouds);
    gl.activeTexture(gl.TEXTURE2);
    gl.generateMipmap(gl.TEXTURE_2D);
    const places = of => Object.fromEntries(Array.from({ length: gl.getProgramParameter(of, gl.ACTIVE_UNIFORMS) }, (_, i) => {
      const name = gl.getActiveUniform(of, i).name.replace('[0]', '');
      return [name, gl.getUniformLocation(of, name)];
    }));
    gl.useProgram(air);
    fog = { program, air, at: places(air), frame: gl.createFramebuffer(), size: '' };
    gl.uniform1i(fog.at.uNoise, 2);
    veil();
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(program);
    at = places(program);
    [...SAMPLERS, 'uBehind', 'uBefore'].forEach((name, slot) => gl.uniform1i(at[name], slot));
    for (const [name, box] of [['uBodyBox', 'body'], ['uFloorBox', 'floor'], ['uRunBox', 'run']]) gl.uniform4fv(at[name], drinks.flatMap(drink => BAR[drink.name][box]));
    // The first run of a program takes many times longer than every other one, even for a single dot.
    gl.viewport(0, 0, 1, 1);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.flush();
  }

  // From here on the drawing goes to the layer of the mist.
  function veil() {
    const size = [canvas.width, canvas.height].map(length => Math.ceil(length / FOG));
    gl.bindFramebuffer(gl.FRAMEBUFFER, fog.frame);
    gl.viewport(0, 0, ...size);
    if (fog.size === String(size)) return;
    fog.size = String(size);
    [SAMPLERS.length, SAMPLERS.length + 1].forEach((slot, i) => {
      gl.deleteTexture(textures[slot] || null);
      gl.activeTexture(gl.TEXTURE0 + slot);
      gl.bindTexture(gl.TEXTURE_2D, textures[slot] = gl.createTexture());
      gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, ...size);
      for (const filter of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, filter, gl.LINEAR);
      for (const way of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, way, gl.CLAMP_TO_EDGE);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, textures[slot], 0);
    });
    gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
  }

  const plates = () => (stage?.tall ?? tall()) ? 'tall' : 'wide';
  // Hands a group to the graphics chip, one picture at a time, so that the page keeps moving. Whoever only glides past the bar on the
  // way to another part is not disturbed there.
  async function fill(name, gently) {
    const images = await load(name), slot = { glass: 3, can: 7 }[name] ?? 0;
    if (!slot && name !== plates()) return;
    due.push(...images.map((image, i) => {
      let tries = 0;
      return function hand() {
        if (!texture(slot + i, image) && tries++ < 50) return due.unshift(hand);
        if (i < images.length - 1) return;
        if (slot) drinks.find(drink => drink.name === name).here = true;
        else shape = name;
      };
    }));
    while (due.length && (!gently || !on)) {
      await pause();
      if (!gently || !on) due.shift()?.();
    }
  }
  function finish() {
    while (due.length) due.shift()();
  }

  // Where a drink is after u units on its way: straight down the rails, then past the visitor and out to the right.
  function spot(u) {
    const near = BAR.rest / (BAR.rest - u), x = BAR.x0 + (u > 0 ? side * (Math.hypot(u, .8) - .8) : 0);
    return [(x / BAR.hc + eye.x) * near, near * (1 + eye.y), near];
  }
  const cell = u => clamp(Math.floor(Math.log(BAR.rest / (BAR.rest - u) / .13) * 15), 0, 47);

  // One step of a drink. Its speed always follows the curve on which even friction stops it at its goal.
  function move(drink, index, dt) {
    const home = want === index + 1, right = want > index + 1, other = drinks[1 - index], from = -FROM[index], slow = DRAG[index];
    if (drink.away) {
      drink.place = drink.was = right || (home && drink.place > 0) ? OUT : from;
      // The can may follow close behind the glass. The glass comes back only once the can has made room.
      const clear = other.away || (index ? other.place > from + 2 : drink.place > 0 && other.place < -.8);
      if (!home || !drink.here || !clear || (drink.place < 0 && light.coolers < .25)) return 0;
      drink.away = false;
      if (drink.place < 0) { call = 0; lead = .85 * TIME[index]; }
      drink.speed = drink.place < 0 ? -2 * from / TIME[index] : -2 * OUT / BACK;
    }
    if (!home) drink.aim = drink.easy = 0;
    else if (drink.aim && drink.place < drink.aim + .02) drink.aim = 0;
    const way = (home ? drink.aim : right ? OUT : from) - drink.place;
    const drag = drink.easy && !drink.aim ? 14 : drink.place > 0 ? 2 * OUT / BACK ** 2 : slow;
    let best = home ? Math.sign(way) * Math.sqrt(2 * drag * Math.abs(way)) : right ? CRUISE + Math.sqrt(2 * slow * Math.max(0, -drink.place)) : 2 * from / TIME[index];
    // The can is always the one behind. Neither may run into the other.
    const room = Math.sqrt(2 * slow * Math.max(0, Math.abs(drink.place - other.place) - 1.2));
    if (!other.away) best = index ? Math.min(best, other.speed + room) : Math.max(best, other.speed - room);
    const push = (home || right ? PUSH : drink.speed > 0 ? HALT : slow) * dt, last = drink.speed;
    drink.speed += clamp(best - last, -push, push);
    drink.was = drink.place;
    if (home && !drink.aim && Math.abs(way) < .003 && Math.abs(drink.speed) < .5) drink.place = drink.speed = drink.easy = 0;
    else drink.place += drink.speed * dt;
    // The track ends under the drink, never in front of it.
    const left = cell(drink.was), now = cell(drink.place);
    if (left !== now) wet.fill(1, Math.min(left, now + 1), Math.max(left + 1, now));
    if (right ? drink.place >= OUT : !home && drink.place <= from) { drink.away = true; drink.speed = 0; }
    return (drink.speed - last) / dt;
  }

  // The drink that stands in the ring, and how much cold mist drifts around it.
  const stands = () => drinks.findIndex((drink, index) => want === index + 1 && !drink.away && Math.abs(drink.place) < .12);
  const mist = () => [0, .3, 1][stands() + 1];

  function advance(dt) {
    // All slow drifts repeat after this time.
    time = (time + dt) % 1000;
    // The head follows a pointer slowly, and the scroll closely.
    eye.speed += (9 * (eye.goalX - eye.x) - 6 * eye.speed) * dt;
    eye.x += eye.speed * dt;
    eye.y += (eye.goalY - eye.y) * Math.min(1, 14 * dt);
    light.coolers = clamp(light.coolers + (want || awake || !drinks.every(drink => drink.away) ? dt : -2 * dt));
    light.second = clamp(light.second + (want === 2 ? dt : -dt) / .8);
    // A device with fewer pixels shows the drink sharp only when all is at rest. So there everything calms down sooner.
    const soon = share < 1 && drinks.some(drink => drink.lit > .3);
    light.mist += clamp(mist() - light.mist, -2 * dt, soon ? 4 * dt : dt);
    light.life = clamp(light.life + dt / 2);
    call = Math.min(9, call + dt);
    for (let i = 0; i < 48; i++) wet[i] *= 1 - dt / 1.3;
    drinks.forEach((drink, index) => {
      const pull = move(drink, index, dt), forward = Math.tanh(-pull / 45);
      // The drink in the glass swings forward and a little sideways. The can only rocks, by a hair.
      for (const [i, goal, pace, calm] of index ? [[2, forward * .008, 34, .12]] : [[0, forward * .16, 12.6, .18], [1, forward * .05, 13.5, .18]]) {
        drink.swing[i] += (pace * pace * (goal - drink.lean[i]) - 2 * calm * pace * drink.swing[i]) * dt;
        drink.lean[i] += drink.swing[i] * dt;
        if (soon) for (const part of [drink.swing, drink.lean]) part[i] *= Math.exp(-9 * dt);
        if (!goal && Math.abs(drink.lean[i]) + Math.abs(drink.swing[i]) / pace < 1e-4) drink.lean[i] = drink.swing[i] = 0;
        // However often it is pushed, nothing spills.
        if (Math.abs(drink.lean[i]) > .19) { drink.lean[i] = Math.sign(drink.lean[i]) * .19; drink.swing[i] = 0; }
      }
      const lit = stands() === index, quick = lit ? 14 : 26;
      drink.lit = lit ? Math.min(drink.lit + dt, 600) : 0;
      drink.surge += (quick * quick * (lit - drink.glow) - 2 * (lit ? .5 : 1) * quick * drink.surge) * dt;
      drink.glow = Math.max(0, drink.glow + drink.surge * dt);
    });
  }

  // Everything at once where it would come to rest, and exactly as in the pictures.
  function settle() {
    finish();
    Object.assign(light, { coolers: want ? 1 : 0, second: want === 2 ? 1 : 0, mist: 0, life: 0 });
    Object.assign(eye, { x: 0, y: on ? eye.goalY : 0, speed: 0 });
    wet.fill(0);
    drinks.forEach((drink, index) => {
      const home = want === index + 1 && drink.here, place = home ? 0 : want > index + 1 ? OUT : -FROM[index];
      Object.assign(drink, { away: !home, place, was: place, speed: 0, aim: 0, easy: false, lean: [0, 0, 0], swing: [0, 0, 0], glow: home ? 1 : 0, surge: 0, lit: home ? 3 : 0 });
    });
  }

  function render() {
    const part = owed / STEP, { view } = BAR.plates[shape], dense = slot => broad[slot] / (view[2] - view[0]);
    const each = { uFrom: [], uTo: [], uFar: [], uNear: [], uShare: [], uSoft: [], uLean: [], uNative: [], uReach: [], uShape: [] };
    drinks.forEach((drink, index) => {
      const { run, atlas, frames, body, floor } = BAR[drink.name], { fine } = drink, last = frames.length - 1, end = frames[last][0];
      const u = drink.was + (drink.place - drink.was) * part, to = spot(u), from = spot(u - drink.speed / 60), near = to[2];
      const next = frames.findIndex(frame => frame[0] > near), b = frames[next < 0 ? last : next], a = frames[next < 0 ? last : Math.max(0, next - 1)];
      const inAtlas = ([size, x, y]) => [size * fine / atlas[0], size * fine / atlas[1], (x - run[0] * size * fine) / atlas[0], (y - run[1] * size * fine) / atlas[1]];
      // The eye follows a drink on its way here, so it is only a little out of focus. Once past the ring it blurs fast.
      // A blurred picture needs less detail.
      const lens = near < 1 ? .0085 * (1 - near) : .025 * (near - 1), blur = Math.max(1, Math.hypot(to[0] - from[0], to[1] - from[1]) * unit / 8, lens * unit * 1.5);
      const detail = density => Math.log2(density / near / unit * blur), rest = [body, floor].map((box, i) => broad[(index ? 7 : 3) + i] / (box[2] - box[0]));
      // With room for the lens, for a drink that leans and for a can that turns.
      const edges = (side, up, down) => [[-side, 0], [-up, 1], [side, 0], [down, 1]].map(([way, axis], i) =>
        (i < 2 ? Math.min : Math.max)(from[axis] + way * from[2], to[axis] + way * to[2]) + (i < 2 ? -1 : 1) * (lens + .01));
      each.uReach.push(...edges(1, 1.25, 1.25));
      each.uShape.push(...edges(.55, 1.25, .25));
      each.uFrom.push(...from);
      each.uTo.push(...to);
      each.uFar.push(...inAtlas(a));
      each.uNear.push(...inAtlas(b));
      // The clear part of the glass does not show what is behind it. So the can stays unseen until the glass has made room.
      const free = index && !drinks[0].away ? ease((drinks[0].place - .8) / .6) : 1;
      each.uShare.push(a === b ? 0 : (near - a[0]) / (b[0] - a[0]), ease((near - end) / (1 - end)), 1 - ease((near - 1.5) / .7), drink.away ? 0 : ease((near - BAR.rest / (BAR.rest + FROM[index])) / .025) * free);
      each.uSoft.push(detail(a[0] * fine), detail(rest[0]) - .4, detail(rest[1]) - .4, lens > .001 ? lens : 0);
      each.uNative.push(a[0], b[0], Math.max(0, Math.log2(dense(0) / fine)), Math.max(0, Math.log2(dense(0) / rest[1])));
      each.uLean.push(drink.lean[0] * .21, drink.lean[1] * .21, drink.lean[2], drink.glow * (1 - ease(Math.abs(u) / .4)) * (1 + .045 * light.life * Math.sin(time * Math.PI / 4)));
    });
    const { wide, high, x, y, s } = stage, corner = [-x / s, (high - y) / s], pixel = [wide / canvas.width / s, -high / canvas.height / s];
    if (light.mist > 0) {
      gl.useProgram(fog.air);
      veil();
      gl.uniform4f(fog.at.uStage, ...corner, ...pixel.map(length => length * FOG));
      gl.uniform2f(fog.at.uEye, eye.x, eye.y);
      gl.uniform2f(fog.at.uAir, light.mist, Math.max(each.uLean[3], each.uLean[7]));
      gl.uniform1f(fog.at.uTime, time);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, canvas.width, canvas.height);
      gl.useProgram(fog.program);
    }
    gl.uniform4f(at.uStage, ...corner, ...pixel);
    for (const [name, values] of Object.entries(each)) gl[`uniform${values.length / 2}fv`](at[name], values);
    gl.uniform4f(at.uLight, light.coolers, ease(light.second), light.mist, light.life);
    gl.uniform2f(at.uEye, eye.x, eye.y);
    gl.uniform1f(at.uLit, drinks[0].lit);
    gl.uniform4fv(at.uView, view);
    gl.uniform2f(at.uPlate, Math.log2(dense(0) / unit) - .4, Math.log2(dense(1) / unit) - .4);
    gl.uniform1f(at.uTime, time);
    gl.uniform1f(at.uCall, call < 1.6 * lead ? .12 + .88 * Math.pow(call / lead, 1.7) : 0);
    gl.uniform1i(at.uFilm, wet.some(n => n >= .01));
    gl.uniform1f(at.uSide, side);
    gl.uniform1fv(at.uWet, wet);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  function fit() {
    if (!stage || gl.isContextLost()) return;
    const { wide, high, dpr, x, s } = stage;
    // Never more than four million pixels, and fewer in motion on a device that cannot keep up.
    const scale = Math.min(dpr, Math.sqrt(4e6 / wide / high)) * (resting ? 1 : share), size = [wide, high].map(length => Math.max(1, Math.round(length * scale)));
    if (canvas.width !== size[0]) canvas.width = size[0];
    if (canvas.height !== size[1]) canvas.height = size[1];
    gl.viewport(0, 0, ...size);
    unit = s * size[0] / wide;
    // The way out ends where the drink has left the stage, however wide that is.
    const near = BAR.rest / (BAR.rest - OUT);
    side = Math.max(.1, (((wide - x) / s + .15) / near + .3) * BAR.hc - BAR.x0) / (Math.hypot(OUT, .8) - .8);
  }
  // Draws right after the page has said everything it wants to say, also while the stage is out of sight.
  function paint() {
    if (queued) return;
    queued = true;
    Promise.resolve().then(() => {
      queued = false;
      // It never begins without the drink that should stand there.
      if (!stage || !shape || (!shown && want && !drinks[want - 1].here) || gl.isContextLost()) return;
      render();
      if (!shown) { shown = true; ready?.(); }
    });
  }
  function hide() {
    if (shown) { shown = false; lost?.(); }
  }

  function draw(step, now) {
    if (!stage || !shape || gl.isContextLost()) return false;
    // Real time, so a drink takes as long on a slow phone as on a fast one.
    const passed = on && step && before ? Math.min(now - before, 5) : 0;
    before = now;
    for (owed += passed; owed >= STEP; owed -= STEP) advance(STEP);
    const calm = drinks.every((drink, index) => drink.away ? want !== index + 1 : !drink.speed && !drink.place) && Math.abs(eye.speed) < .001 && Math.abs(eye.goalY - eye.y) < .001;
    if (due.length && (calm || want === 2)) due.shift()();
    // A device that cannot keep up gets fewer pixels. Once all has come to rest it draws one sharp picture and pauses.
    gap += (passed - gap) * .2;
    late = passed > .04 && passed < 3 ? late + passed : Math.max(0, late - passed);
    if (late > .8) { share = Math.max(.35, share * Math.sqrt(Math.min(1, .03 / gap))); late = drawn = 0; fit(); }
    const done = share < 1 && calm && !due.length && light.coolers === 1 && [0, 1].includes(light.second) && Math.abs(light.mist - mist()) < .001 && drinks.every(drink => drink.lean.every(n => !n));
    if (done !== resting) { resting = done; drawn = 0; fit(); final = 2; }
    if (done) {
      // Some WebKit browsers show the first picture in a new size only together with the next one. So the last one is drawn twice.
      if (final) { final -= 1; render(); return; }
      before = 0;
      return false;
    }
    // Thirty pictures a second are enough as long as everything stands.
    if (calm && now - drawn < .03) return;
    drawn = now;
    render();
  }
  function onLost(event) {
    event.preventDefault();
    due = [];
    at = {};
    fog = null;
    shape = '';
    drinks.forEach(drink => { drink.here = false; });
    hide();
  }
  async function onRestored() {
    try {
      textures = [];
      await prepare();
      await Promise.all([fill(plates()), fill('glass')]);
      fit();
      settle();
      paint();
      second();
    } catch { /* The page keeps its still pictures. */ }
  }
  // The other drink comes after everything the first one needs. Until then the page shows its still picture.
  function second() {
    fill('can', true).then(() => {
      if (want === 2 && (!on || !shown)) { settle(); paint(); }
    }, () => {});
  }

  settle();
  // Once the bar comes near, the pictures travel, also while the graphics chip still gets its program.
  wanted.then(() => travel(plates() === 'tall'));
  // The graphics chip can be taken away during the wait. Then the scene starts anew at once, not only on arrival.
  const gone = new Promise(done => canvas.addEventListener('webglcontextlost', done, { once: true }));
  const check = () => { if (gl.isContextLost()) throw new Error('The graphics chip was taken away.'); };
  try {
    await prepare();
    await Promise.race([wanted, gone]);
    check();
    await Promise.all([fill(plates()), fill('glass')]);
    check();
  } catch (error) {
    console.warn('The bar stays still.', error);
    return null;
  }
  const loop = createLoop(canvas, draw);
  canvas.addEventListener('webglcontextlost', onLost);
  canvas.addEventListener('webglcontextrestored', onRestored);
  second();

  return {
    // Is a drink on its way, and can it be seen?
    get busy() { return on && loop.visible && drinks.some(drink => !drink.away && (drink.speed || drink.place)); },
    place(next) {
      stage = next;
      fit();
      if (plates() !== shape) {
        // Turned from upright to wide: the page shows its own picture until the other bar is here.
        shape = '';
        hide();
        fill(plates()).then(() => { settle(); paint(); }, () => {});
      }
      paint();
    },
    show(n, { now = false } = {}) {
      want = n;
      if (now) settle();
      if (n === 2 && !drinks[1].here && !due.length) hide();
      else if (now || !shown) paint();
      loop.queue();
    },
    // The coolers at the far end go on when the stage comes into sight. Later the head sinks a little with the scroll.
    enter(t, track = 0) { eye.goalY = .22 * (1 - ease(t)) - .08 * track; awake = t > .3; if (on) loop.queue(); },
    // The picture moves against the pointer, as if one leaned over to look.
    point(x) { eye.goalX = x === null ? 0 : -.1 * clamp(x, -1, 1); if (on) loop.queue(); },
    tap(x, y) {
      const drink = drinks[want - 1];
      if (!on || !stage || !drink || drink.away || Math.abs(drink.place) > .7) return false;
      const [footX, footY, near] = spot(drink.place), across = ((x - stage.x) / stage.s - footX) / near, up = (footY - (y - stage.y) / stage.s) / near;
      if (Math.abs(across) > .28 || up < -.08 || up > 1.02) return false;
      drink.aim = -.6;
      drink.easy = true;
      loop.queue();
      return true;
    },
    run(next) {
      if (next && !on) { before = 0; resting = false; }
      on = next;
      loop.run(on);
    },
  };
}
