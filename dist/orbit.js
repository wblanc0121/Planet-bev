// The pour behind the order form. The photograph lies on a net that comes forward where the glass, the bottle and the counter
// stand, so they shift a little against the shelves as the pointer and the page move. The stream and the drink ripple.
import { addScene, between, calm, clamp, createLoop, glidesTo, machine, refused, unpack } from './voyage.js';

const lighting = {
  beer: [1.06, 1.12, .89],
  wine: [1.12, .76, 1.26],
  spirits: [1, 1, 1],
  cooler: [.87, 1.10, 1.22],
};
const COLUMNS = 96, ROWS = 54;
const FOCUS = .11;         // the camera looks at a point this far in front of the shelves
const PIXELS = 1.3e6;      // about as many as the photograph has. On computers a fifth of them lies outside the window.
const STEPS = 256;         // of the shade, down and across
const ALL = new Float32Array([-1, -1, 0, 0, 1, 3, -1, 0, 2, 1, -1, 3, 0, 0, -1]);    // three corners around a whole picture, its top first

const vertex = `#version 300 es
in vec3 aPlace;
in vec2 aPhoto;
uniform mat4 uCamera;
uniform sampler2D uShade;
out vec2 vPhoto;
out vec4 vShade;
out float vDepth;
invariant gl_Position;
void main() {
  gl_Position = uCamera * vec4(aPlace, 1.);
  // The shade stays where it is while the picture moves below it.
  vec2 at = gl_Position.xy / gl_Position.w * .5 + .5;
  vec4 down = texture(uShade, vec2(1. - at.y, .25)), across = texture(uShade, vec2(at.x, .75));
  vShade = vec4(across.rgb * down.a + down.rgb, across.a * down.a);
  vPhoto = aPhoto;
  vDepth = aPlace.z;
}`;

// Most of the picture only lies on the net. To multiply light means to stretch the colors of the screen, counted from a little
// below black.
const plain = `#version 300 es
precision highp float;
uniform sampler2D uImage;
uniform vec3 uTint;
in vec2 vPhoto;
in vec4 vShade;
out vec4 color;
void main() {
  vec3 seen = (texture(uImage, vec2(vPhoto.x, 1. - vPhoto.y)).rgb + .055) * uTint - .055;
  color = vec4(seen * vShade.a + vShade.rgb, 1.);
}`;

// What belongs to the places of the photograph comes as one gray picture with four parts: how much the front layer covers, where
// the whiskey falls, where it stands, and where one sees through the front layer, as in the empty glass. They are packed into the
// colors of one picture, so that one look is enough.
const pack = `#version 300 es
precision highp float;
uniform sampler2D uMaps;
in vec2 vPhoto;
out vec4 color;
float part(vec2 corner, vec2 size) {
  return texture(uMaps, (corner + clamp(vec2(vPhoto.x, 1. - vPhoto.y), .003, .997) * size) / vec2(950., 1035.)).r;
}
void main() {
  color = vec4(part(vec2(0., 414.), vec2(475., 207.)), part(vec2(475., 414.), vec2(475., 207.)), part(vec2(0., 621.), vec2(950., 414.)),
    part(vec2(0.), vec2(950., 414.)));
}`;

// Small waves that fit together at all edges: how steep they are across and down, how high, and plain grain. 128 x 128.
export const SIDE = 128;
function waves() {
  let seed = 11;
  const chance = () => (seed = seed * 16807 % 2147483647) / 2147483647;
  const around = Array.from({ length: SIDE }, (_, i) => Math.sin(2 * Math.PI * i / SIDE));
  const sums = [0, 1, 2].map(() => new Float32Array(SIDE * SIDE));
  for (let wave = 0; wave < 56; wave++) {
    const across = Math.round(24 * chance() - 12), down = Math.round(24 * chance() - 12), start = Math.floor(SIDE * chance());
    const steep = Math.hypot(across, down);
    if (steep < 2) continue;
    for (let y = 0, i = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++, i++) {
      const at = across * x + down * y + start + 40 * SIDE * SIDE, slope = around[at % SIDE] / steep;
      sums[0][i] += slope * across;
      sums[1][i] += slope * down;
      sums[2][i] += around[(at + SIDE / 4) % SIDE] * 4 / steep;
    }
  }
  const even = sums.map(sum => 42 / Math.sqrt(sum.reduce((all, value) => all + value * value, 0) / sum.length));
  return Uint8Array.from({ length: SIDE * SIDE * 4 }, (_, i) => i % 4 < 3 ? clamp(128 + sums[i % 4][i >> 2] * even[i % 4], 0, 255) : 256 * chance());
}

// Ripples run down the stream and through the drink, and light glints in them. What is solid stays where it is: the ice, the cut
// glass, and the rim in front of the stream.
const BUBBLES = 9;
export const whiskey = `
uniform vec4 uBubbles[${BUBBLES}];
uniform sampler2D uPlaces, uWaves, uStream;
uniform vec3 uTint, uDeep;
uniform float uTime, uFallen, uMotion, uPointer;
const vec2 PHOTO = vec2(1900., 828.);
vec3 toLight(vec3 c) { return mix(c / 12.92, pow((c + .055) / 1.055, vec3(2.4)), step(.04045, c)); }
vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(c, vec3(1. / 2.4)) - .055, step(.0031308, c)); }
// The middle of the stream at this height.
float falling(float y) {
  float height = clamp((.62 - y) / .54, 0., 1.);
  return .319 + .073 * mix(height, height * height, .37);
}
vec4 waves(vec2 place) { return textureLod(uWaves, place, 0.) - .5; }
// They bend what one sees through them, as real ones do: how far across and down, and how much brighter it gets.
// here: how much of the whiskey falls and how much stands at this place.
float falls = 0.;   // the first of them, which is needed again below
vec3 ripples(vec2 at, vec2 here) {
  falls = here.x * uMotion;
  vec2 point = at * PHOTO;
  vec3 bent = vec3(0.);
  if (falls > .004) {
    vec2 down = vec2(point.x - falling(at.y) * PHOTO.x, point.y);
    bent += here.x * smoothstep(2., 6., abs(point.y - 232.5)) * waves(vec2(down.x / 120., (down.y - uTime * 265.) / 420.)).rgb * vec3(2., 8., .8);
  }
  if (here.y * uMotion > .004) {
    vec4 both = waves((point + vec2(16., -10.) * uTime) / 430.) + waves((point + vec2(-13., 18.) * uTime) / 270.);
    // Rings run out from where the stream lands. One looks at them from low down, so they are flat.
    vec2 away = (point - vec2(618., 505.)) * vec2(1., 2.2);
    float far = length(away);
    bent += here.y * vec3(both.rg * 5., both.b * .45);
    if (far < 260.) {
      float ring = here.y * sin(far * .18 - uTime * 9. + both.r * 2.) * exp(-far / 80.) * min(far / 26., 1.);
      bent += ring * vec3(away / (far + 1.) * vec2(3., 2.2), .35);
    }
  }
  return bent * uMotion / vec3(PHOTO, 1.);
}
// What falls: the whiskey of the photograph itself, laid out straight, see art/pour/stream.py. Down that picture goes by the time
// it takes to fall, so everything in it grows faster and longer on its way. Both edges of the stream, the rim in front of it, and
// what the bottle and the drink hide stay as they are.
vec3 fall(vec3 seen) {
  vec2 point = vec2(vPhoto.x, 1. - vPhoto.y) * PHOTO;
  float fine = length(vec2(dFdx(point.x), dFdy(point.x)));
  if (falls < .02) return seen;
  // The mouth of the bottle and the drink take over softly.
  vec2 ends = smoothstep(vec2(78., -506.), vec2(118., -480.), vec2(point.y, -point.y));
  float there = min(uFallen * 25., 1.) * smoothstep(.45, .92, falls / max(ends.x * ends.y, .05))
    * smoothstep(2.2, 4.2, abs(point.y - 232.6)) * smoothstep(82., 122., point.y) * (1. - smoothstep(482., 507., point.y));
  if (there < .004) return seen;
  float up = (500. - point.y) / 400.;
  float middle = 615.31 + up * (59.8 + up * (107.94 + up * (91.08 * up - 153.44))), wide = 17.91 + up * (4.83 + up * (19.48 * up - 8.85));
  vec2 at = vec2((point.x - middle) / wide * .5 + .5, (sqrt(max(11025. + 147.32 * (point.y - 80.), 1.)) - 105.) / 73.66 - .278);
  float body = max(at.x - at.x * at.x, 0.);
  // On its way it still turns and bends a little.
  at += waves(vec2(at.x * .14, (at.y - uFallen * .84) * .3)).rg * vec2(.9 * body, .07) * min(uFallen, 1.);
  vec3 falling = textureLod(uStream, vec2(at.x, (at.y - uFallen) / 9.16), max(log2(fine * 2.1), 0.)).rgb;
  // Low down the light of the ice and of the drink shines through it, in the middle more than at its round edges.
  falling += smoothstep(360., 450., point.y) * 4. * body * vec3(.36, .145, .004) * (1. - falling);
  return mix(seen, falling, there);
}
// Bubbles that the stream brings along: a thin shell, bright where the light leaves it, and a small lamp in it.
vec4 nearer(vec4 near, vec2 point, vec4 one) {
  vec2 from = (point - one.xy) / one.z;
  float far = dot(from, from);
  return far < near.z ? vec4(from, far, one.w) : near;
}
vec3 foam(vec3 seen) {
  vec2 point = vec2(vPhoto.x, 1. - vPhoto.y) * PHOTO;
  // They keep to the edge of the drink and a little below it.
  if (uMotion == 0. || abs(point.x - 636.) > 109. || abs(point.y + .24 * point.x - 685.5) > 39.) return seen;
  vec4 near = vec4(0., 0., 1.8, 0.);
  ${Array.from({ length: BUBBLES }, (_, i) => `near = nearer(near, point, uBubbles[${i}]);`).join(' ')}
  if (near.w == 0.) return seen;
  float far = sqrt(near.z);
  float shell = smoothstep(.55, .9, far) * (1. - smoothstep(.95, 1.35, far)) * (.12 + .88 * smoothstep(-.2, 1., dot(near.xy, vec2(.45, .85))));
  float lamp = exp(-dot(near.xy + vec2(.35, .4), near.xy + vec2(.35, .4)) * 9.);
  return mix(seen, seen * (.75 + .3 * far) + shell * vec3(.68, .4, .14) + lamp * vec3(.95, .85, .66), near.w);
}
// The light of the category, and glints. Whiskey turns to amber where it darkens, not to green.
vec3 shine(vec3 seen, float gleam) {
  seen = foam(fall(seen));
  gleam *= smoothstep(.1, .7, seen.r);
  seen *= 1. + max(gleam, 0.) + min(gleam, 0.) * vec3(.5, .85, 1.2);
  vec2 p = vPhoto;
  float wet = smoothstep(.236, .252, p.x) * (1. - smoothstep(.461, .475, p.x)) * smoothstep(.14, .185, p.y) * (1. - smoothstep(.454, .497, p.y));
  if (wet < 1.) wet = max(wet, (1. - smoothstep(.006, .019, abs(p.x - falling(1. - p.y)))) * smoothstep(.37, .40, p.y) * (1. - smoothstep(.894, .925, p.y)));
  seen = (seen + .055) * mix(uTint, uDeep, wet) - .055;
  // The dark places of the glass get no glint, and most others none that one could see. The way to light and back takes time.
  if (wet * uMotion == 0. || seen.r < .247) return seen;
  float glint = .5 + .5 * sin(p.x * 66. - p.y * 34. + uTime * 1.4 + uPointer * .75);
  float square = glint * glint;
  glint *= uMotion * wet * square * square * square;
  if (glint < .003) return seen;
  vec3 light = toLight(max(seen, 0.));
  return toScreen(light + vec3(.068, .031, .009) * glint * smoothstep(.05, .65, light.r));
}`;

// Where the bubbles are after so many seconds, in points of the photograph: across, down, how large, and how clearly one sees them.
// Most drift away from the stream along the edge of the drink and burst. The others were dragged under and come up again.
function bubbles(seconds) {
  const all = new Float32Array(BUBBLES * 4), begun = clamp(seconds / 1.5);
  for (let i = 0; i < BUBBLES; i++) {
    const lasts = 2 + 2.4 * (i * .618 % 1), count = seconds / lasts + i * .377, turn = Math.floor(count), way = count - turn;
    const chance = k => { const value = Math.sin((turn * 7.13 + i) * 12.9898 + k * 78.233) * 43758.5453; return value - Math.floor(value); };
    const under = i % 5 > 2, shown = between(way, 0, .08) * (1 - between(way, .93, 1));
    const drift = (1 - Math.exp(-2.2 * way)) * (30 + 95 * chance(1)), side = chance(2) > .42 ? 1 : -.7;
    const x = under ? 600 + 50 * chance(3) + 4 * Math.sin(seconds * 3 + i) + 14 * way * side : 618 + side * (9 + drift);
    const edge = 514 - .15 * (x - 600 + 2 * Math.max(0, x - 700) - Math.max(0, 600 - x));
    const y = under ? edge + 13 + (22 + 24 * chance(4)) * (1 - way) ** 1.6 : edge - 5 + 9 * chance(4) + Math.sin(seconds * 2.3 + i * 2) * .8;
    all.set([x, y, (under ? 1.3 : 1.7) + 1.9 * chance(5) ** 2 + .5 * way, begun * shown * (under ? .55 : .9)], i * 4);
  }
  return all;
}

// Only these parts are drawn again while the page stands still.
const liquid = `#version 300 es
precision highp float;
uniform sampler2D uImage;
in vec2 vPhoto;
in vec4 vShade;
out vec4 color;
${whiskey}
void main() {
  vec2 at = vec2(vPhoto.x, 1. - vPhoto.y);
  vec3 bent = ripples(at, texture(uPlaces, at).rg);
  color = vec4(shine(texture(uImage, at + bent.xy).rgb, bent.z) * vShade.a + vShade.rgb, 1.);
}`;

// How far each place of the photograph comes forward. All places are measured from the lower left of order-pour.webp.
function depth(x, y) {
  const glass = between(x, .212, .249) * (1 - between(x, .466, .508)) * between(y, .085, .15) * (1 - between(y, .691, .738));
  const round = 1 - Math.min(1, ((x - .36) / .135) ** 2);
  const edge = .84 + .37 * (x - .39);
  const bottle = between(x, .34, .4) * (1 - between(x, .59, .66)) * between(y, edge, edge + .04);
  const counter = .5 * (1 - between(y, 0, .36));
  return Math.max(counter, bottle * .64, glass * (.58 + .24 * round));
}
// Whether a cell of the net holds a part of the stream or of the drink, as the program above has them.
function middle(y) {
  const height = clamp((y - .38) / .54);
  return .319 + .073 * (.63 * height + .37 * height * height);
}
const isWet = (left, right, low, high) => right > .236 && left < .475 && high > .14 && low < .497
  || high > .37 && low < .925 && right > middle(low) - .022 && left < middle(high) + .022;

// The shade over the picture is written in the styles: one gradient from top to bottom, and below it one from left to right.
// As a layer of its own it costs the browser as much as the whole picture, drawn along with the picture next to nothing.
// The first row is the way down, the second the way across: the color, and how much is left of the picture.
function readShade(element) {
  const shade = new Uint8Array(STEPS * 8).map((_, i) => i % 4 < 3 ? 0 : 255);
  for (const layer of getComputedStyle(element, '::after').backgroundImage.split('linear-gradient').slice(1)) {
    const stops = [...layer.matchAll(/rgba?\(([^)]+)\)(?: ([\d.]+)%)?/g)].map(([, color, place], i, all) => {
      const [red, green, blue, cover = 1] = color.split(/[ ,/]+/).map(Number);
      return [place ? place / 100 : i / (all.length - 1), red * cover, green * cover, blue * cover, 255 - 255 * cover];
    });
    for (let i = 0; i < STEPS; i++) {
      const at = (i + .5) / STEPS, next = stops.findIndex(([place]) => place > at);
      const to = stops.at(next), from = stops[next - 1] || to, share = clamp((at - from[0]) / (to[0] - from[0] || 1));
      shade.set(from.map((value, k) => Math.round(value + (to[k] - value) * share)).slice(1), 4 * (layer.startsWith('(90deg') ? i + STEPS : i));
    }
  }
  return shade;
}

export const picture = name => unpack(new URL(`./assets/${name}.webp`, import.meta.url).href);
// Browsers that can, translate programs beside the page. Asking for the result too early would hold it up.
export async function translated(gl, programs) {
  const parallel = gl.getExtension('KHR_parallel_shader_compile');
  while (parallel && !gl.isContextLost() && programs.some(one => !gl.getProgramParameter(one, parallel.COMPLETION_STATUS_KHR))) {
    await new Promise(done => setTimeout(done, 30));
  }
}

// Without WebGL 2 there is no scene, and the still picture stays.
export function startOrbit({ stage, canvas, category, moving }) {
  const photo = stage.querySelector('img');
  const section = stage.closest('section') || stage, ticket = section.querySelector('.order-body') || section;
  const gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, preserveDrawingBuffer: true, powerPreference: 'low-power' });
  if (!gl) return null;

  let programs = [];       // for what rests, for what ripples, and the one that packs the places
  let net = {}, buffer;
  let ready = false;       // the photograph is on the graphics chip
  let marked = false;      // and so is where the whiskey is
  let stale = true;        // everything has to be drawn, not only what ripples
  let aspect = 1, time = 0, fallen = 0, waited = 0, passed = 0;   // passed: the frames since the last drawing
  let aim = [0, 0], light = lighting[category] || lighting.spirits;
  let shown = [0, 0, 0, ...light];   // the pointer across and up, the scroll and the light, as they are drawn now
  let trip = null, flight = null;    // the camera's way down to the glass, see flight.js, and the same once the chip has it
  let maps = null, enlivening = null;        // the picture that says where the whiskey is, and the programs that wait for it
  let away = true, fresh = false;    // out of sight, and not drawn since then
  let flies = false;                 // only once the part was out of sight with the flight ready, or it would change before one's eyes
  let before = scrollY, now = before;        // where the page stood one step ago, and where it stands
  let spot = [.5, .5], words = [0, false];   // where the flight begins in the picture, and how far the words reach over it
  let pace = 0, dense = true, fine = 1;      // seconds between two drawings of the flight, whether every frame gets one, how fine they are
  let every = false, whole = false;          // the last drawing was one of a row without a gap, and no pause came after it
  let still = 0;                             // seconds since something moved here

  function translate(source) {
    const program = gl.createProgram();
    for (const [kind, text] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, source]]) {
      const shader = gl.createShader(kind);
      gl.shaderSource(shader, text);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.bindAttribLocation(program, 0, 'aPlace');
    gl.bindAttribLocation(program, 1, 'aPhoto');
    gl.linkProgram(program);
    return { program };
  }
  // Every corner has a place in the room and a point of the photograph.
  function pin(corners) {
    const made = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, made);
    gl.bufferData(gl.ARRAY_BUFFER, corners, gl.STATIC_DRAW);
    for (const [name, size, start] of [[0, 3, 0], [1, 2, 12]]) {
      gl.enableVertexAttribArray(name);
      gl.vertexAttribPointer(name, size, gl.FLOAT, false, 20, start);
    }
    return made;
  }
  function setup() {
    for (const unit of [gl.TEXTURE7, gl.TEXTURE6, gl.TEXTURE5, gl.TEXTURE1, gl.TEXTURE0]) {
      gl.activeTexture(unit);
      gl.bindTexture(gl.TEXTURE_2D, gl.createTexture());
      if (unit === gl.TEXTURE6) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, SIDE, SIDE, 0, gl.RGBA, gl.UNSIGNED_BYTE, waves());
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      for (const name of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, name, unit === gl.TEXTURE6 || unit === gl.TEXTURE7 && name === gl.TEXTURE_WRAP_T ? gl.REPEAT : gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    }
    buffer = pin(ALL);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.enable(gl.SCISSOR_TEST);
    for (const one of programs) {
      if (!gl.getProgramParameter(one.program, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(one.program));
      gl.useProgram(one.program);
      one.at = Object.fromEntries(['uCamera', 'uShade', 'uMaps', 'uPlaces', 'uWaves', 'uStream', 'uBubbles[0]', 'uTint', 'uDeep', 'uTime', 'uFallen', 'uMotion', 'uPointer']
        .map(name => [name, gl.getUniformLocation(one.program, name)]));
      for (const [name, unit] of [['uShade', 1], ['uMaps', 4], ['uPlaces', 5], ['uWaves', 6]]) gl.uniform1i(one.at[name], unit);
      gl.uniformMatrix4fv(one.at.uCamera, false, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]);
      // The first use of a program takes many times longer than every other one, even for a single dot.
      gl.scissor(0, 0, 1, 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
    }
  }

  // Lies so that a camera straight in front of it sees the photograph in its usual place.
  function weave() {
    const shape = photo.naturalWidth / photo.naturalHeight, wide = Math.min(1, aspect / shape), high = Math.min(1, shape / aspect);
    // The still picture and the moving one share one framing, set by object-position in the styles.
    const anchor = parseFloat(getComputedStyle(photo).objectPosition) / 100;
    const line = COLUMNS + 1, points = new Float32Array(line * (ROWS + 1) * 5), still = [], wet = [];
    const low = [9, 9, 9], top = [-9, -9, -9];
    for (let row = 0, i = 0; row <= ROWS; row++) for (let column = 0; column <= COLUMNS; column++, i += 5) {
      const across = 1.055 * (column / COLUMNS - .5), up = 1.055 * (row / ROWS - .5);
      const x = (across + .5 - anchor) * wide + anchor, y = up * high + .5, forward = depth(x, y), size = 2 - forward / 2;
      points[i] = across * size * aspect;
      points[i + 1] = up * size;
      points[i + 2] = forward - FOCUS;
      points[i + 3] = x;
      points[i + 4] = y;
    }
    for (let row = 0; row < ROWS; row++) for (let column = 0; column < COLUMNS; column++) {
      const a = row * line + column, b = a + 1, c = b + line, d = a + line;
      const moves = isWet(points[a * 5 + 3], points[c * 5 + 3], points[a * 5 + 4], points[c * 5 + 4]);
      (moves ? wet : still).push(a, b, c, a, c, d);
      if (moves) for (const corner of [a, b, c, d]) for (let k = 0; k < 3; k++) {
        low[k] = Math.min(low[k], points[corner * 5 + k]);
        top[k] = Math.max(top[k], points[corner * 5 + k]);
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array([...wet, ...still]), gl.STATIC_DRAW);
    net = { wet: wet.length, still: still.length, box: [low, top], frame: { wide, high, anchor } };
  }

  function resize() {
    const width = stage.clientWidth, height = stage.clientHeight;
    if (!ready || !width || !height || gl.isContextLost()) return;
    aspect = width / height;
    measure();
    weave();
    gl.activeTexture(gl.TEXTURE1);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, STEPS, 2, 0, gl.RGBA, gl.UNSIGNED_BYTE, readShade(stage));
    words = spell();
    fill();
    stage.classList.add('has-scene');
    // Another window shows another part of the picture, also while nobody scrolls.
    fresh = true;
    loop.queue();
  }

  function measure() {
    const width = stage.clientWidth, height = stage.clientHeight;
    const ratio = Math.min(devicePixelRatio || 1, width > 720 ? 1.4 : 2, Math.sqrt(PIXELS / (width * height))) * fine;
    canvas.width = Math.round(width * ratio);
    canvas.height = Math.round(height * ratio);
    gl.viewport(0, 0, canvas.width, canvas.height);
  }
  // A canvas with a new size is empty, so all of it is drawn at once.
  function fill() {
    stale = true;
    return render([0, 0, canvas.width, canvas.height]);
  }

  // How far the words of this part of the page reach over the picture: from the left, or from above on phones.
  function spell() {
    const box = stage.getBoundingClientRect(), above = innerWidth <= 720;
    const ends = [...section.querySelectorAll('.order-heading > *')].map(part => {
      const range = document.createRange();
      range.selectNodeContents(part.firstChild);   // only what is written, because the boxes are wider
      const { right, bottom } = range.getBoundingClientRect();
      return above ? (bottom - box.top) / box.height : (right - box.left) / box.width;
    });
    return [Math.max(0, ...ends), above];
  }

  // Looks from x, y and z at the point in front of the shelves. The columns of a matrix, without near and far.
  function camera(x, y, z) {
    const flat = Math.hypot(x, z), far = Math.hypot(flat, y), wide = 4 / aspect / flat, high = 4 / flat / far;
    return [z * wide, -x * y * high, 0, -x / far, 0, flat * flat * high, 0, -y / far, -x * wide, -y * z * high, 0, -z / far, 0, 0, 0, far];
  }
  // The part of the canvas in which something ripples: left, bottom, right, top.
  function around(view) {
    const sides = [1, 1, -1, -1];
    for (let corner = 0; corner < 8; corner++) {
      const [x, y, z] = [0, 1, 2].map(k => net.box[corner >> k & 1][k]);
      const [across, up, , far] = [0, 1, 2, 3].map(k => view[k] * x + view[k + 4] * y + view[k + 8] * z + view[k + 12]);
      [across, up].forEach((value, k) => {
        sides[k] = Math.min(sides[k], value / far);
        sides[k + 2] = Math.max(sides[k + 2], value / far);
      });
    }
    return sides.map((side, k) => (side + 1) / 2 * [canvas.width, canvas.height][k % 2]);
  }

  // How far the glass moves over the canvas with the pointer.
  function lean(across, up) {
    const { wide, high, anchor } = net.frame, forward = depth(.36, .432), size = 2 - forward / 2;
    const [x, y, z] = [((.36 - anchor) / wide + anchor - .5) * size * aspect, (.432 - .5) / high * size, forward - FOCUS];
    const [moved, still] = [[across, up], [0, 0]].map(([a, u]) => {
      const view = camera(.135 * a, .072 * u, 4 - FOCUS), far = view[3] * x + view[7] * y + view[11] * z + view[15];
      return [0, 1].map(k => (view[k] * x + view[4 + k] * y + view[8 + k] * z + view[12 + k]) / far);
    });
    return [0, 1].map(k => moved[k] - still[k]);
  }

  // Draws inside a part of the canvas and says whether something in it ripples.
  function render(part) {
    // After a flight the picture follows the scroll only once it leaves, or it would creep on after the landing.
    const [across, up, scroll] = moving ? [shown[0], shown[1], flies ? Math.max(0, shown[2] - .1) : shown[2]] : [0, 0, 0];
    // Push in on the falling stream before pulling back to show the glass.
    const push = .36 * Math.max(0, -scroll) + .12 * Math.abs(scroll);
    const rest = camera(.135 * across + .035 * scroll, .072 * up + .12 * scroll, 4 - FOCUS - push);
    const tint = share => shown.slice(3).map(value => (1 + (value - 1) * share) ** (1 / 2.4));
    const paint = ({ program, at }, first, count, [left, bottom, right, top], view = rest) => {
      gl.useProgram(program);
      gl.uniformMatrix4fv(at.uCamera, false, view);
      gl.uniform3fv(at.uTint, tint(.24));
      gl.uniform3fv(at.uDeep, tint(.79));
      gl.uniform1f(at.uTime, time);
      gl.uniform1f(at.uFallen, fallen);
      if (at.uStream) {   // here, so that the flight has them as well
        gl.uniform1i(at.uStream, 7);
        gl.uniform4fv(at['uBubbles[0]'], bubbles(fallen));
      }
      gl.uniform1f(at.uMotion, Number(moving));
      gl.uniform1f(at.uPointer, across);
      if (at.uNear) flight.tell(at, canvas.width / net.frame.wide / photo.naturalWidth, words);
      gl.scissor(left, bottom, right - left, top - bottom);
      gl.drawElements(gl.TRIANGLES, count, gl.UNSIGNED_SHORT, first * 2);
    };
    if (flight?.at < 1) {
      const view = flight.look({ ...net.frame, middle: spot, size: stage.clientHeight / net.frame.high / photo.naturalHeight });
      // What the pointer had moved in front does not jump back when the camera takes off. It glides back along with it.
      const [x, y] = lean(across, up), ahead = view.map((value, i) => value + (i % 4 < 2 ? [x, y][i % 4] * view[i - i % 4 + 3] : 0));
      flight.draw((one, { array, count }, isAhead) => {
        gl.bindVertexArray(array);
        paint(one, 0, count, part, isAhead ? ahead : view);
      });
      gl.bindVertexArray(null);
      return stale = true;
    }
    const inner = around(rest).map((side, k) => k < 2 ? Math.max(part[k], Math.floor(side)) : Math.min(part[k], Math.ceil(side)));
    const wet = inner[2] > inner[0] && inner[3] > inner[1];
    if (stale) paint(programs[0], net.wet, net.still, part);
    if (wet) paint(programs[1], 0, net.wet, inner);
    stale = false;
    return wet;
  }

  // Out of sight the camera goes to where the next visit begins: up at the bottle for those who come from above, and at rest for
  // everybody else, also while motion is off.
  function takeOff(fromAbove) {
    flies = !!flight;
    flight?.jump(moving && fromAbove && !passes() ? 0 : 1);
    aim = [0, 0];
    dense = stale = fresh = true;
    if (flight) calm().then(prepaint);
  }
  // On phones and upright tablets the ticket lies below the picture, so a link to the ticket leaves only a strip of the picture.
  const passes = () => innerWidth <= 1023 && glidesTo() === ticket;
  // The first picture of a visit is made before anybody sees it. The page can glide faster than a slow computer draws.
  function prepaint() {
    if (!away || !fresh || !ready || gl.isContextLost()) return;
    aimAt(stage.getBoundingClientRect());
    render([0, 0, canvas.width, canvas.height]);
    fresh = false;
  }
  // The camera waits at the bottle until the picture fills about half the window, and lands a little before it is in its place, so
  // that small steps of the page beside the form no longer move it. Neither does a form that grows with every item, because only
  // the upper part of the picture counts.
  function fly(box, start, time) {
    if (!flies) return;
    const { top, height } = box, middle = (top + Math.min(height, innerHeight) / 2) / innerHeight, free = aimAt(box);
    if (top < 0 && free < innerHeight * .2) flight.jump(1);
    else flight.move(clamp(Math.max((.88 - middle) / .22, (.26 - start / innerHeight) / .15)), time);
    if (flight.at < 1) aim = [0, 0];
    // A computer that cannot keep up draws fewer pictures, and then a coarser flight, not a jerky one.
    pace = flight.at < 1 && flight.moves ? pace + (time - pace) * .2 : 0;
    if (pace > .024) dense = false;
  }
  // How fine a drawing has to be. A slow computer gets fewer dots while something moves, from the first step on, and all of them
  // again once it stands still, also where the camera waits half-way because nobody scrolls on.
  function enough() {
    if (flight?.at < 1 && flight.moves) {
      still = 0;
      return pace > .05 || machine.slow ? .6 : fine;
    }
    // What was coarser stays so until then, so that the picture changes only once.
    return still > .2 ? 1 : machine.slow ? Math.min(fine, .7) : fine;
  }
  // Close up, the whiskey stands where the words and the ticket leave room, in the middle of what the window shows of the picture.
  // Says how high that is.
  function aimAt({ left, top, bottom, width, height }) {
    const upper = Math.max(top, 70), lower = Math.min(bottom, innerHeight, innerWidth > 1023 ? bottom : ticket.getBoundingClientRect().top);
    const across = innerWidth > 1023 ? .41 : innerWidth > 720 ? .66 : .5;
    spot = [(innerWidth * across - left) / width, clamp(((upper + lower) / 2 - top) / height, .1, .9)];
    return lower - upper;
  }
  // Says whether everything had to be drawn for that. The net stays as it is.
  function refine(share) {
    if (share === fine || !ready || gl.isContextLost()) return false;
    fine = share;
    measure();
    fill();
    return true;
  }

  const loop = createLoop(stage, step => {
    if (!ready || gl.isContextLost()) return false;
    const frame = section.getBoundingClientRect(), box = stage.getBoundingClientRect();
    const top = Math.max(box.top, frame.top), bottom = Math.min(box.bottom, frame.bottom), seen = Math.min(bottom, innerHeight) - Math.max(top, 0);
    const scroll = clamp((innerHeight - 2 * frame.top - frame.height) / (innerHeight + frame.height), -1, 1), way = Math.abs(scroll - shown[2]);
    // Once the page has gone past, what is left above belongs to the picture at rest.
    if (flies && flight.at < 1 && top < 0 && seen < innerHeight * .2) {
      flight.jump(1);
      fresh = stale = true;
    }
    // While less than a tenth of the window shows the pour, the last drawing stays, as long as it was made for about this place.
    if (seen <= 0 || seen < innerHeight / 10 && way < .05 && !fresh) return false;
    waited += step;
    still += step;
    whole &&= step > 0;
    const goal = [...aim, scroll, ...light];
    const arrived = () => goal.every((value, i) => value === shown[i]);
    if (!arrived()) {
      stale = true;
      still = 0;
    }
    // 30 drawings a second are plenty for the whiskey, also while the camera waits on its way for the next step of the page.
    // While one scrolls, all of the page has to be drawn anew, so the pour takes part in every second frame at most, also where
    // frames come slowly. The pointer moves nothing but this picture, so it gets every frame of an ordinary screen.
    passed++;
    // The camera in flight gets every frame, too, as long as the computer keeps up. A screen may have only 30 frames a second.
    // On a computer that has proven itself the whiskey and the scroll get every frame as well, up to about 100 a second. Faster screens
    // get every second one.
    const flying = flight?.at < 1, quick = machine.quick || (flying ? flight.moves && dense : stale && !way);
    if (moving && step && (waited < (machine.quick ? .0095 : quick ? .012 : .031) || way && !quick && passed < 2 && !(flying && pace < .04))) return true;
    // A drawing that was held back says nothing about the computer.
    if (every && quick && whole) machine.tell(waited * 1000);
    [every, whole] = [quick, true];
    const share = moving ? 1 - Math.exp(-waited * 7) : 1;
    shown = shown.map((value, i) => i === 2 || Math.abs(goal[i] - value) < .002 ? goal[i] : value + (goal[i] - value) * share);
    if (moving) {
      time += waited;
      if (marked) fallen += waited * Math.min(1, .15 + fallen * 2);   // from the photograph it gets going gently
      fly(box, frame.top, waited);
    }
    waited = passed = 0;
    fresh = false;
    if (moving && refine(enough())) return true;
    // Only what is in the window, and a little more: the browser scrolls ahead of the script, and the stage moves in its section.
    const wide = canvas.width / box.width, high = canvas.height / box.height;
    return render(moving ? [
      flying ? 0 : Math.floor(Math.max(0, -box.left) * wide),
      Math.floor(Math.max(0, box.bottom - Math.min(bottom + 15, innerHeight + 120)) * high),
      flying ? canvas.width : Math.ceil((Math.min(box.right, innerWidth) - box.left) * wide),
      Math.ceil((box.bottom - Math.max(box.top, top - 15, -120)) * high),
    ] : [0, 0, canvas.width, canvas.height]) || !arrived() || fine < 1;
  });
  const above = () => stage.getBoundingClientRect().top > 0;
  new IntersectionObserver(entries => {
    const { isIntersecting, boundingClientRect: box } = entries.at(-1);
    // A link can lead right past this part, so what counts is where the page stood one step ago.
    const fromAbove = before + innerHeight / 2 < box.top + scrollY + box.height / 2;
    if (away && isIntersecting && flight && flight.at !== Number(!(moving && fromAbove))) takeOff(fromAbove);
    away = !isIntersecting;
    if (away) takeOff(box.top > 0);
  }).observe(stage);
  new IntersectionObserver(entries => { if (entries.at(-1).isIntersecting) prepaint(); }, { rootMargin: '400px 0px' }).observe(stage);
  addEventListener('click', () => {
    if (!away || !flies || !passes()) return;
    takeOff(false);
    prepaint();
  });
  // Until the camera has landed, the other parts of the page wait with their preparations. Where it stops on its way, because nobody
  // scrolls on, they need not wait. A link that leads to it announces the flight.
  addScene({ get busy() { return flies && flight.moves && (loop.visible || section.contains(glidesTo())); } });

  section.addEventListener('pointermove', event => {
    if (!moving || event.pointerType === 'touch' || flight?.at < 1) return;
    const rect = section.getBoundingClientRect();
    aim = [2 * (event.clientX - rect.left) / rect.width - 1, 1 - 2 * (event.clientY - rect.top) / rect.height];
    loop.queue();
  });
  section.addEventListener('pointerleave', () => { aim = [0, 0]; if (moving) loop.queue(); });
  addEventListener('scroll', () => {
    [before, now] = [now, scrollY];
    if (moving || stale) loop.queue();
  }, { passive: true });
  new ResizeObserver(resize).observe(stage);
  // Another window can bring this part into sight without a scroll and without another size.
  addEventListener('resize', () => {
    fresh = true;
    loop.queue();
  });
  canvas.addEventListener('webglcontextlost', event => {
    event.preventDefault();
    ready = marked = flies = false;
    flight = null;
    fine = 1;
    stage.classList.remove('has-scene', 'has-flight');
  });
  canvas.addEventListener('webglcontextrestored', begin);

  // Each step holds up the page, so each waits for a calm moment. A chip that is taken away in between starts all of it anew
  // when it comes back.
  async function begin() {
    try {
      const mine = programs = [plain, liquid, pack].map(translate);
      const isGone = async () => { await calm(); return mine !== programs || gl.isContextLost(); };
      await translated(gl, mine.map(one => one.program));
      if (await isGone()) return;
      setup();
      photo.loading = 'eager';
      if (!photo.complete || !photo.naturalWidth) await new Promise(done => photo.addEventListener('load', done, { once: true }));
      const seen = await unpack(photo.currentSrc, photo);
      for (let tries = 0; ; tries++) {
        if (await isGone() || tries > 50) return;
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, seen);
        if (!refused(gl)) break;
        await new Promise(done => setTimeout(done, 60));
      }
      if (await isGone()) return;
      ready = true;
      resize();
      loop.queue();
      await enliven();
    } catch (error) {
      console.warn('Planet Beverage is using the static order backdrop.', error);
    }
  }
  // What moves comes after the photograph, and only while motion is on: first where the whiskey is, then the flight. Until then, and
  // if anything goes wrong, the glass simply stands there.
  async function enliven() {
    if (!ready || enlivening === programs) return;
    const mine = enlivening = programs;
    const isGone = async () => { await calm(); return mine !== programs || gl.isContextLost(); };
    try {
      while (moving && (!marked || trip && !flight)) {
        if (!marked) marked = await mark(isGone);
        else if (await trip.prepare(gl, translate, isGone)) board();
        else break;
        if (mine !== programs || !marked) break;
      }
    } catch (error) {
      console.warn('The glass stands still.', error);
      trip = null;
    }
    if (mine === enlivening) enlivening = null;
  }
  async function mark(isGone) {
    maps ||= Promise.all(['order-pour-maps', 'order-stream'].map(picture));
    const [image, stream] = await maps, { width: wide, height: high } = image, target = gl.createFramebuffer(), raw = gl.createTexture();
    for (let tries = 0; ; tries++) {
      if (await isGone() || tries > 50) return false;
      gl.activeTexture(gl.TEXTURE4);
      gl.bindTexture(gl.TEXTURE_2D, raw);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image);
      if (!refused(gl)) break;
      await new Promise(done => setTimeout(done, 60));
    }
    for (let tries = 0; ; tries++) {
      if (await isGone() || tries > 50) return false;
      gl.activeTexture(gl.TEXTURE7);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, stream);
      if (!refused(gl)) break;
      await new Promise(done => setTimeout(done, 60));
    }
    gl.generateMipmap(gl.TEXTURE_2D);
    fallen = 0;
    // The net of the scene lies in the same buffer, so the picture for the places is drawn from one of its own.
    const places = [wide, Math.round(high * .4)], sheet = gl.createVertexArray();
    gl.activeTexture(gl.TEXTURE5);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, ...places, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, target);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, gl.getParameter(gl.TEXTURE_BINDING_2D), 0);
    gl.viewport(0, 0, ...places);
    gl.scissor(0, 0, ...places);
    gl.useProgram(programs[2].program);
    gl.bindVertexArray(sheet);
    pin(ALL);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    gl.bindVertexArray(null);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.deleteFramebuffer(target);
    gl.deleteTexture(raw);
    loop.queue();
    return true;
  }
  function board() {
    flight = trip;
    stage.classList.add('has-flight');
    flight.jump(1);
    if (away) takeOff(above());
    stale = true;
    loop.queue();
  }
  loop.run(moving);
  begin();

  return {
    setMotion(enabled) {
      moving = enabled;
      fallen = 0;   // the whiskey falls on from where it stands in the photograph
      takeOff(away && above());
      flies &&= away;
      refine(1);
      loop.run(enabled);
      enliven();
    },
    setFlight(way) {
      trip = way;
      enliven();
    },
    setCategory(key) {
      light = lighting[key] || lighting.spirits;
      stale = true;
      loop.queue();
    },
  };
}
